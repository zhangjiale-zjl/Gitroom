import type { Output } from '../native';

type Changed = (id: string, version: number, worktreeVersion: number, configChanged: boolean) => void;
type Pending = { resolve(value: unknown): void; reject(error: Error): void; output?: (value: Output) => void };
declare function acquireVsCodeApi(): { postMessage(message: object): void };

function createBridge() {
  const api = acquireVsCodeApi();
  let next = 0;
  const pending = new Map<number, Pending>();
  let onChange: Changed | undefined;
  let onWarning: ((message: string) => void) | undefined;
  let open: ((directory: string) => void) | undefined;

  function request<T>(method: string, params: object = {}, output?: (event: Output) => void) {
    const seq = ++next;
    return new Promise<T>((resolve, reject) => {
      pending.set(seq, { resolve: value => resolve(value as T), reject, output });
      api.postMessage({ seq, method, params });
    });
  }

  window.addEventListener('message', event => {
    const { seq, kind, data } = event.data ?? {};
    if (kind === 'changed') return onChange?.(data.id, data.version, data.worktreeVersion, data.configChanged);
    if (kind === 'warning') return onWarning?.(data);
    if (kind === 'open') return open?.(data);
    if (kind === 'theme') {
      document.dispatchEvent(new CustomEvent('gitroom-theme', { detail: data }));
      return;
    }
    const job = pending.get(seq);
    if (!job) return;
    if (kind === 'output') return job.output?.(data);
    pending.delete(seq);
    if (kind === 'result') job.resolve(data);
    else job.reject(new Error(data));
  });

  return {
    request,
    listen(change: Changed, warning: (message: string) => void) {
      onChange = change;
      onWarning = warning;
    },
    onOpen(fn: (directory: string) => void) {
      open = fn;
      void request('ready').catch(console.error);
      return () => { if (open === fn) open = undefined; };
    },
  };
}

export const editor = import.meta.env.MODE === 'vscode' ? createBridge() : undefined;
