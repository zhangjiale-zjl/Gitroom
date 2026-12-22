import { Channel, invoke as invokeTauri, isTauri } from '@tauri-apps/api/core';
import { editor } from './vscode/bridge';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type { ThemeMode } from './theme';

export type Project = { id: string; name: string; path: string };
export type GitAuthor = { name: string; email: string };
export type File = [kind: string, path: string, added: number, removed: number];
type Line = [before: number, after: number, marker: string, text: string];
export type Entry = { item: File; hunks: { lines: Line[]; token?: string }[] };
export type Branch = { name: string; oid: string; remote: string | null; upstream: string | null; ahead: number; behind: number };
type Remote = { name: string; url: string; branches: Record<string, string> };
export type Stash = { id: string; name: string; oid: string };
type Worktree = { path: string; branch: string; main: boolean; locked: boolean; missing: boolean };
export type Snapshot = {
  version: number; logKey: string; head: string | null; branch: string | null; unborn: boolean;
  branches: Branch[]; remotes: Remote[]; tags: Record<string, string>;
  changes: {
    path: string; index: string | null; working: string | null; unmerged: boolean;
    indexTotals: [number, number] | null; workingTotals: [number, number] | null;
  }[];
  stash: Stash[]; worktrees: Worktree[];
};
export type Commit = { oid: string; message: string; body: string; author: string; authorEmail: string; authored: number; committed: number; parents: string[] };
type Page = { rows: Commit[]; more: boolean; nextOffset: number };
type Annotation = {
  text: string;
  commits: Record<string, { author: string; time: number; summary: string }>;
  ranges: {
    oid: string; start: number; count: number; original: number;
    previous?: { revision: string; path: string };
  }[];
};
export type Output = { stream: 'command' | 'stdout' | 'stderr' | 'exit'; text: string; exit: number | null };
export type ClosePreferences = { action: 'background' | 'quit'; remember: boolean };
export type WindowDialogRequest = {
  id: number; purpose: 'close' | 'settings'; preferences: ClosePreferences; error: string | null;
};

type CheckoutReview = { changes: number; nested: number; ignored: number; layout: string; stamp: string; ignoredStamp: string };
export type Action =
  | { kind: 'stage' | 'unstage'; path?: string }
  | { kind: 'hunk'; path: string; side: 'index' | 'working'; token: string; version: number }
  | { kind: 'discard'; path: string; untracked: boolean }
  | { kind: 'commit'; message: string }
  | { kind: 'checkout'; branch: string }
  | { kind: 'checkoutWithWorktree'; branch: string; path: string; tip: string; source: string; sourceBranch: string | null;
      current: CheckoutReview; incoming: CheckoutReview; currentChoice: 'stash' | 'discard' | null;
      confirmDiscard: boolean; removeIgnored: boolean }
  | { kind: 'checkoutRevision' | 'revert' | 'merge' | 'rebase'; oid: string }
  | { kind: 'trackBranch'; branch: string; remote: string }
  | { kind: 'newBranch'; branch: string; start?: string }
  | { kind: 'renameBranch'; old: string; branch: string }
  | { kind: 'deleteBranch'; branch: string; remote?: string; localBranches?: { name: string; tip: string; worktree?: string }[]; forceTip?: string }
  | { kind: 'deleteBranchWithWorktree'; branch: string; path: string; tip: string; force: boolean }
  | { kind: 'branchBatch'; actions: Action[] }
  | { kind: 'fetch'; remote?: string; prune: boolean }
  | { kind: 'pull'; remote?: string; branch?: string }
  | { kind: 'push'; remote: string; branch: string; target: string; setUpstream: boolean; skipHooks?: boolean; sourceTip?: string; lease?: string }
  | { kind: 'updateBranch'; remote: string; branch: string; upstream: string }
  | { kind: 'remoteAdd'; name: string; url: string }
  | { kind: 'remoteEdit'; old: string; name: string; url: string }
  | { kind: 'remoteRemove'; name: string }
  | { kind: 'stashSave'; message: string }
  | { kind: 'stash'; operation: string; index: number; oid: string; branch?: string }
  | { kind: 'cherryPick'; oids: string[] }
  | { kind: 'tag'; name: string; oid: string }
  | { kind: 'console'; command: string };

export function invoke<T>(method: string, params: Record<string, unknown> = {}) {
  return editor ? editor.request<T>(method, params) : invokeTauri<T>(method, params);
}

export const native = {
  active: Boolean(editor) || isTauri(),
  embedded: Boolean(editor),
  onOpen: editor?.onOpen,
  openTerminal: (id: string) => invoke<void>('terminal_open', { id }),
  copy: (value: string) => editor ? editor.request<void>('write_clipboard', { value }) : navigator.clipboard.writeText(value),
  openSettings: () => invoke<void>('open_settings'),
  pendingWindowDialog: () => invoke<WindowDialogRequest | null>('pending_window_dialog'),
  onWindowDialog: (show: (dialog: WindowDialogRequest) => void) =>
    listen<WindowDialogRequest>('window-dialog', ({ payload }) => show(payload),
      { target: { kind: 'WebviewWindow', label: 'main' } }),
  answerWindowDialog: (id: number, preferences: ClosePreferences | null, keepOpen = false) =>
    invoke<void>('answer_window_dialog', { id, preferences, keepOpen }),
  saveTheme: (theme: ThemeMode) => invoke<void>('save_preferences', { theme }),
  chooseFolder: () => editor ? editor.request<string | null>('choose_folder') : open({ directory: true, multiple: false }),
  open: (path: string) => invoke<Project>('open_repository', { path }),
  openInExplorer: (id: string, worktree?: string) => invoke<void>('open_repository_folder', { id, worktree }),
  status: (id: string) => invoke<Snapshot>('repository_status', { id }),
  branches: (id: string, previous: number) => invoke<[Snapshot, boolean]>('repository_branches', { id, previous }),
  initialLog: (id: string, limit: number) =>
    invoke<[Snapshot, Page]>('repository_initial_log', { id, limit }),
  author: (id: string) => invoke<GitAuthor | null>('repository_author', { id }),
  log: (id: string, version: number, offset: number, limit: number) =>
    invoke<Page>('repository_log', { id, version, offset, limit }),
  trackedPaths: (id: string) => invoke<string[]>('tracked_paths', { id }),
  pathHistory: (id: string, path: string, revisions: string[]) =>
    invoke<string[]>('path_history', { id, path, revisions }),
  annotate: (id: string, revision: string, path: string) =>
    invoke<Annotation>('annotate_file', { id, revision, path }),
  files: (id: string, revision: string, stash = false) =>
    invoke<File[]>('revision_files', { id, revision, stash }),
  diff: (id: string, version: number, side: string, revision: string | null, path: string) =>
    invoke<Entry | null>('repository_diff', { id, version, side, revision, path }),
  revisionImagePreview: (id: string, revision: string, path: string, stash: boolean) =>
    invoke<ArrayBuffer>('revision_image_preview', { id, revision, path, stash }),
  localImagePreview: (id: string, version: number, side: 'index' | 'working', path: string, rename: boolean) =>
    invoke<ArrayBuffer>('local_image_preview', { id, version, side, path, rename }),
  action: (id: string, action: Action, receive: (event: Output) => void) => {
    if (editor) return editor.request<number>('repository_action', { id, action }, receive);
    const output = new Channel<Output>();
    output.onmessage = receive;
    return invoke<number>('repository_action', { id, action, output });
  },
  listen: (changed: (id: string, version: number, worktreeVersion: number, configChanged: boolean) => void, warning: (message: string) => void) => {
    if (editor) return editor.listen(changed, warning);
    void listen<{ id: string; version: number; worktreeVersion: number; configChanged: boolean }>('repository-invalidated', ({ payload }) =>
      changed(payload.id, payload.version, payload.worktreeVersion, payload.configChanged));
    void listen<string>('repository-warning', ({ payload }) => warning(payload));
  },
  load: () => invoke<Record<string, unknown> | null>('load_preferences'),
  save: (preferences: Record<string, unknown>) => invoke<void>('save_preferences', { preferences }),
};
