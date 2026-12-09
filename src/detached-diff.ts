import { Window as NativeWindow } from '@tauri-apps/api/window';

type Bounds = { x: number; y: number; width: number; height: number };
const readyMessage = 'gitroom-diff-ready';
const openingTimeout = 8000;
let nextWindow = 0;

export async function openDetachedDiff(bounds: Bounds, signal: AbortSignal) {
  const url = new URL('./diff-window.html', location.href);
  const instance = ++nextWindow;
  const label = `diff-preview-${instance}`;
  url.searchParams.set('instance', String(instance));
  const features = `popup,left=${Math.round(screenX + bounds.x)},top=${Math.round(screenY + bounds.y)},` +
    `width=${Math.round(bounds.width)},height=${Math.round(bounds.height)}`;
  const lifetime = new AbortController();
  let popup: Window | null = null;
  let timeout: number | undefined;

  return new Promise<Window>((resolve, reject) => {
    signal.throwIfAborted();
    signal.addEventListener('abort', () => reject(signal.reason), {signal:lifetime.signal});
    window.addEventListener('message', event => {
      if (event.origin === url.origin && event.source === popup && event.data === readyMessage && popup) {
        resolve(popup);
      }
    }, {signal:lifetime.signal});
    timeout = window.setTimeout(() => reject(new Error('The Diff window did not become ready.')), openingTimeout);
    popup = window.open(url.href, label, features);
    if (!popup) reject(new Error('Could not open the Diff window.'));
  }).then(async view => {
    const handle = await NativeWindow.getByLabel(label);
    signal.throwIfAborted();
    if (!handle || view.closed) throw new Error('The Diff window is unavailable.');
    return {view, handle};
  }).catch(async error => {
    const handle = await NativeWindow.getByLabel(label).catch(() => null);
    if (handle) await handle.destroy().catch(console.error);
    else popup?.close();
    throw error;
  }).finally(() => {
    window.clearTimeout(timeout);
    lifetime.abort();
  });
}
