import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import * as path from 'node:path';
import { Engine } from './engine';

type Project = { id: string; path: string; name: string };
type Request = { seq: number; method: string; params: Record<string, unknown> };
type Preferences = { nativeProjects?: Project[]; project?: string; open?: string[]; age?: string[] };
const sessionKey = 'gitroom.session';
const approvedKey = 'gitroom.approvedFolders';
const repoMethods = new Set([
  'repository_status', 'repository_branches', 'repository_initial_log', 'repository_author',
  'repository_log', 'tracked_paths', 'path_history', 'annotate_file', 'revision_files', 'repository_diff',
  'revision_image_preview', 'local_image_preview', 'repository_action', 'workspace_tool',
]);
const keyFor = (directory: string) => path.resolve(directory).toLowerCase();
const theme = () => vscode.workspace.getConfiguration('gitroom').get<string>('theme', 'system');

function editorHtml(webview: vscode.Webview, media: vscode.Uri) {
  const nonce = randomBytes(18).toString('base64');
  const asset = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, name));
  const csp = [
    "default-src 'none'", "img-src blob: data:", "font-src " + webview.cspSource,
    "style-src " + webview.cspSource + " 'unsafe-inline'",
    "script-src " + webview.cspSource + " 'nonce-" + nonce + "'",
  ].join('; ');
  return `<!doctype html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="${asset('style.css')}">
<title>Gitroom</title></head>
<body><div id="root"></div>
<script type="module" nonce="${nonce}" src="${asset('main.js')}"></script>
</body></html>`;
}

async function pickFolder() {
  const folders = await vscode.window.showOpenDialog({
    title: 'Open a Git repository in Gitroom', openLabel: 'Open in Gitroom',
    canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
  });
  return folders?.[0];
}

class GitroomEditor {
  private readonly panel: vscode.WebviewPanel;
  private readonly engine: Engine;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly folders = new Set<string>();
  private readonly opened = new Map<string, Project>();
  private ready = false;
  private closed = false;
  private pendingFolder?: string;
  private initialFolder?: string;

  constructor(private context: vscode.ExtensionContext, folder: vscode.Uri | undefined, onClose: () => void) {
    const dist = vscode.Uri.joinPath(context.extensionUri, 'dist');
    const media = vscode.Uri.joinPath(dist, 'media');
    const icon = vscode.Uri.joinPath(dist, 'gitroom.png');
    for (const approved of context.workspaceState.get<string[]>(approvedKey, [])) this.folders.add(approved);
    this.initialFolder = folder?.fsPath;
    if (folder) this.folders.add(keyFor(folder.fsPath));
    this.panel = vscode.window.createWebviewPanel('gitroom.workspace', 'Gitroom', vscode.ViewColumn.Active, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media],
    });
    this.panel.iconPath = icon;
    this.engine = new Engine(vscode.Uri.joinPath(dist, 'gitroom-engine.exe').fsPath,
      (kind, data) => this.post({ kind, data }));
    this.panel.onDidDispose(() => {
      this.closed = true;
      this.engine.dispose();
      for (const disposable of this.disposables) disposable.dispose();
      onClose();
    });
    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((message: Request) => {
        if (!message || !Number.isSafeInteger(message.seq) || message.seq <= 0 ||
            typeof message.method !== 'string' || !message.params || typeof message.params !== 'object') return;
        const { seq } = message;
        void this.request(message).then(
          data => this.post({ seq, kind: 'result', data }),
          reason => this.post({ seq, kind: 'error', data: reason instanceof Error ? reason.message : String(reason) }),
        );
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('gitroom.theme')) this.post({ kind: 'theme', data: theme() });
      }),
    );
    this.panel.webview.html = editorHtml(this.panel.webview, media);
  }

  private post(message: object) {
    if (!this.closed) void this.panel.webview.postMessage(message);
  }

  reveal(folder?: vscode.Uri) {
    this.panel.reveal(this.panel.viewColumn);
    if (!folder) return;
    this.folders.add(keyFor(folder.fsPath));
    if (this.ready) this.post({ kind: 'open', data: folder.fsPath });
    else this.pendingFolder = folder.fsPath;
  }

  private async open(directory: string) {
    if (!path.isAbsolute(directory)) throw new Error('Choose an absolute repository path.');
    const key = keyFor(directory);
    if (!this.folders.has(key) && !vscode.workspace.getWorkspaceFolder(vscode.Uri.file(directory))) {
      const confirm = 'Open Repository';
      const answer = await vscode.window.showWarningMessage(
        'Open a repository outside this workspace?', { modal: true, detail: directory }, confirm);
      if (answer !== confirm) throw new Error('Repository opening cancelled.');
    }
    const project = await this.engine.request<Project>('open_repository', { path: directory });
    this.opened.set(project.id, project);
    const root = keyFor(project.path);
    this.folders.add(root);
    const approved = this.context.workspaceState.get<string[]>(approvedKey, []);
    if (!approved.includes(root)) await this.context.workspaceState.update(approvedKey, [...approved, root]);
    return project;
  }

  private async load() {
    const saved = this.context.workspaceState.get<Preferences>(sessionKey, {});
    const session = { ...saved, theme: theme() };
    const last = saved.nativeProjects?.find(item => item.id === saved.project)?.path;
    const roots = vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file') ?? [];
    const active = vscode.window.activeTextEditor?.document.uri;
    const current = active && vscode.workspace.getWorkspaceFolder(active);
    const candidates = this.initialFolder ? [this.initialFolder] :
      [last, current?.uri.fsPath, ...roots.map(folder => folder.uri.fsPath)];
    for (const directory of new Set(candidates)) {
      if (!directory) continue;
      const project = await this.open(directory).catch(reason => {
        if (directory === this.initialFolder) void vscode.window.showErrorMessage(String(reason));
        return undefined;
      });
      if (!project) continue;
      return {
        ...session, project: project.id,
        nativeProjects: [...(saved.nativeProjects ?? []).filter(item => item.id !== project.id), project],
        open: [...new Set([...(saved.open ?? []), project.id])],
        age: [project.id, ...(saved.age ?? []).filter(id => id !== project.id)],
      };
    }
    return { ...session, project: null, open: [] };
  }

  private async request({ seq, method, params }: Request): Promise<unknown> {
    if (!vscode.workspace.isTrusted) throw new Error('Gitroom requires a trusted workspace.');
    switch (method) {
      case 'ready':
        this.ready = true;
        if (this.pendingFolder) this.post({ kind: 'open', data: this.pendingFolder });
        this.pendingFolder = undefined;
        return;
      case 'load_preferences': return this.load();
      case 'save_preferences':
        if (params.preferences && typeof params.preferences === 'object') {
          await this.context.workspaceState.update(sessionKey, params.preferences);
        }
        return;
      case 'open_settings':
        await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:zhangjiale-zjl.gitroom');
        return;
      case 'choose_folder': {
        const uri = await pickFolder();
        if (!uri || uri.scheme !== 'file') return null;
        this.folders.add(keyFor(uri.fsPath));
        return uri.fsPath;
      }
      case 'open_repository': return this.open(String(params.path));
      case 'write_clipboard': return vscode.env.clipboard.writeText(String(params.value));
    }
    const project = this.opened.get(String(params.id));
    if (!project) throw new Error('Open this repository first.');
    if (method === 'open_repository_folder') {
      const folder = await this.engine.request<string>(method, params);
      if (!await vscode.env.openExternal(vscode.Uri.file(folder))) throw new Error('Could not open repository folder.');
      return;
    }
    if (method === 'terminal_open') {
      vscode.window.createTerminal({ name: 'Gitroom · ' + project.name, cwd: project.path }).show();
      return;
    }
    if (!repoMethods.has(method)) throw new Error('Unknown Gitroom command.');
    return this.engine.request(method, params, data => this.post({ seq, kind: 'output', data }));
  }

  dispose() { this.panel.dispose(); }
}

function folderFrom(source: unknown): vscode.Uri | undefined {
  if (source instanceof vscode.Uri) return source;
  if (source && typeof source === 'object' && 'rootUri' in source && source.rootUri instanceof vscode.Uri) {
    return source.rootUri;
  }
}

export function activate(context: vscode.ExtensionContext) {
  let editor: GitroomEditor | undefined;
  function open(folder?: vscode.Uri) {
    if (!vscode.workspace.isTrusted || vscode.env.remoteName || (folder && folder.scheme !== 'file')) {
      void vscode.window.showWarningMessage('Open a trusted local folder to use Gitroom.');
      return;
    }
    if (editor) editor.reveal(folder);
    else editor = new GitroomEditor(context, folder, () => { editor = undefined; });
  }
  context.subscriptions.push(
    vscode.commands.registerCommand('gitroom.open', source => open(folderFrom(source))),
    vscode.commands.registerCommand('gitroom.openRepository', async source => {
      const folder = folderFrom(source) ?? await pickFolder();
      if (folder) open(folder);
    }),
    { dispose: () => editor?.dispose() },
  );
}
