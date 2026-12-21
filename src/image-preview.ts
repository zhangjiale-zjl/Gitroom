import { native } from './native';

type Source =
  | { kind: 'revision' | 'stash'; revision: string }
  | { kind: 'index' | 'working'; version: number; rename: boolean };
type Target = { id: string; path: string; source: Source; before?: string; after: string };
type Scale = 'fit' | 'original';
type ImageSide =
  | { state: 'missing' }
  | { state: 'unavailable'; path: string; reason: string }
  | { state: 'ready'; path: string; mime: string; size: number };
type PreviewSide = {
  metadata: ImageSide;
  bytes?: Uint8Array<ArrayBuffer>;
};
type View = { key: string; target: Target; root: HTMLDivElement; phase: 'idle' | 'queued' | 'started' };

const HEADER_LENGTH_BYTES = 4;
const KIB = 1024;
const MIB = KIB * KIB;
const DISPLAY_DECIMALS = 1;

function fileSize(bytes: number) {
  if (bytes < KIB) return bytes + ' B';
  return bytes < MIB ? (bytes / KIB).toFixed(DISPLAY_DECIMALS) + ' KiB'
    : (bytes / MIB).toFixed(DISPLAY_DECIMALS) + ' MiB';
}
const INVALID_RESPONSE = 'Invalid image preview response.';

function unpackImagePreview(response: ArrayBuffer) {
  const headerLength = new DataView(response).getUint32(0, true);
  let offset = HEADER_LENGTH_BYTES + headerLength;
  const header = new Uint8Array(response, HEADER_LENGTH_BYTES, headerLength);
  const sides: ImageSide[] = JSON.parse(new TextDecoder().decode(header));
  if (!Array.isArray(sides) || sides.length !== 2) throw new Error(INVALID_RESPONSE);
  const preview = sides.map((metadata): PreviewSide => {
    if (metadata.state !== 'ready') return { metadata };
    const { size } = metadata;
    if (!Number.isSafeInteger(size) || size <= 0 || size > response.byteLength - offset) {
      throw new Error(INVALID_RESPONSE);
    }
    const bytes = new Uint8Array(response, offset, size);
    offset += size;
    return { metadata, bytes };
  });
  if (offset !== response.byteLength) throw new Error(INVALID_RESPONSE);
  return preview;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function message(text: string) {
  const node = element('div', 'image-message', text);
  node.setAttribute('role', 'status');
  return node;
}

function imagePane(side: ImageSide, label: string, versionLabel: string | undefined, selectedPath: string) {
  const pane = element('section', 'image-pane');
  pane.setAttribute('aria-label', `${label} image`);
  const caption = element('div', 'image-caption');
  const size = element('span', 'image-dimensions');
  caption.append(element('span', '', label), element('code', '', versionLabel ?? ''), size);
  if (side.state !== 'missing') {
    caption.title = side.path;
    if (side.path !== selectedPath) {
      const name = element('span', 'image-source ellipsis', side.path.split('/').at(-1));
      caption.insertBefore(name, size);
    }
  }
  const viewport = element('div', 'image-viewport');
  const status = side.state === 'missing' ? 'File does not exist in this version.' :
    side.state === 'unavailable' ? side.reason : 'Decoding image…';
  viewport.append(message(status));
  pane.append(caption, viewport);
  if (side.state === 'ready') {
    const footer = element('div', 'image-size', label + ' · ' + fileSize(side.size));
    footer.append(element('span', '', side.mime.slice(side.mime.indexOf('/') + 1).toUpperCase()));
    pane.append(footer);
  }
  return { pane, viewport, size };
}

export class ImagePreview {
  private current?: View;
  private busy = false;

  constructor(private readonly splitter: () => HTMLElement, private readonly onLayout: () => void) {}

  get scale() {
    return this.current?.root.dataset.imageScale ?? 'fit';
  }

  setScale(scale: Scale) {
    if (this.current) this.current.root.dataset.imageScale = scale;
  }

  clear() {
    const view = this.current;
    this.current = undefined;
    if (!view) return;
    for (const canvas of view.root.querySelectorAll('canvas')) {
      canvas.width = 0;
      canvas.height = 0;
    }
    view.root.replaceChildren();
    view.root.remove();
  }

  show(target: Target, requested: boolean) {
    let view = this.current;
    const key = JSON.stringify([target.id, target.path, target.source]);
    if (!view || view.key !== key) {
      this.clear();
      const root = element('div', 'diff-columns image-columns');
      root.dataset.imageScale = 'fit';
      const button = element('button', 'btn', 'Preview image');
      button.type = 'button';
      button.dataset.action = 'image-preview';
      const prompt = element('div', 'image-message');
      prompt.append(button);
      root.append(prompt);
      this.current = view = { key, target, root, phase: 'idle' };
    }
    if (requested && view.phase === 'idle') {
      view.phase = 'queued';
      view.root.replaceChildren(message('Reading image…'));
      this.start();
    }
    return view.root;
  }

  private start() {
    const view = this.current;
    if (this.busy || view?.phase !== 'queued') return;
    this.busy = true;
    view.phase = 'started';
    // Keep one request in flight and skip files left behind during rapid navigation.
    void this.load(view).catch(() => {
      if (this.current === view) {
        view.root.replaceChildren(message('Could not load this image preview.'));
      }
    }).finally(() => {
      this.busy = false;
      this.start();
    });
  }

  private async load(view: View) {
    const { id, path, source } = view.target;
    const response = await ('revision' in source ?
      native.revisionImagePreview(id, source.revision, path, source.kind === 'stash') :
      native.localImagePreview(id, source.version, source.kind, path, source.rename));
    if (this.current !== view) return;
    const [before, after] = unpackImagePreview(response);
    const left = imagePane(before.metadata, 'Before', view.target.before, path);
    const right = imagePane(after.metadata, 'After', view.target.after, path);
    view.root.replaceChildren(left.pane, right.pane, this.splitter());
    this.onLayout();
    await this.decode(view, before, left);
    if (this.current === view) await this.decode(view, after, right);
  }

  private async decode(view: View, side: PreviewSide, area: ReturnType<typeof imagePane>) {
    const { metadata, bytes } = side;
    if (metadata.state !== 'ready' || !bytes) return;
    const bitmap = await createImageBitmap(new Blob([bytes], { type: metadata.mime })).catch(() => null);
    if (this.current !== view) {
      bitmap?.close();
      return;
    }
    if (!bitmap) {
      area.viewport.replaceChildren(message('Could not decode this image.'));
      return;
    }
    const canvas = element('canvas', 'image-canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const bitmapRenderer = canvas.getContext('bitmaprenderer');
    if (bitmapRenderer) bitmapRenderer.transferFromImageBitmap(bitmap);
    else canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    const stage = element('div', 'image-stage');
    stage.append(canvas);
    area.size.textContent = `${canvas.width} × ${canvas.height}`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${metadata.path}, ${area.size.textContent} pixels`);
    area.viewport.replaceChildren(stage);
  }
}
