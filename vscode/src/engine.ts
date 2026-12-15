import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import * as path from 'node:path';

type Response = { seq: number; kind: 'output' | 'result' | 'binary' | 'error' | 'warning' | 'changed'; data: unknown };
type Pending = {
  resolve(value: unknown): void;
  reject(error: Error): void;
  output?(value: unknown): void;
};
const maxErrorLength = 2048;

function engineEnvironment() {
  const env = { ...process.env };
  // Electron may omit empty environment entries. Git requires a paired value for every numbered key.
  for (const key of Object.keys(env)) {
    const index = /^GIT_CONFIG_KEY_(\d+)$/i.exec(key)?.[1];
    if (index) env['GIT_CONFIG_VALUE_' + index] ??= '';
  }
  return env;
}

export class Engine {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private next = 0;
  private stopped?: Error;
  private closing = false;

  constructor(program: string, private notify: (kind: string, data: unknown) => void) {
    this.child = spawn(program, [], {
      cwd: path.dirname(program), env: engineEnvironment(), windowsHide: true, stdio: 'pipe',
    });
    let stderr = '';
    this.child.stderr.setEncoding('utf8').on('data', text => {
      stderr = (stderr + text).slice(-maxErrorLength);
    });
    this.child.on('error', err => this.stop(err));
    this.child.stdin.on('error', err => this.stop(err));
    this.child.on('close', code => {
      this.stop(new Error(stderr.trim() || 'Gitroom engine stopped (' + code + '). Reopen Gitroom to reconnect.'));
    });
    const lines = createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    lines.on('line', line => {
      void Promise.resolve(line).then(JSON.parse).then(reply => this.receive(reply), () =>
        this.stop(new Error('Invalid response from the Gitroom engine.')));
    });
  }

  private receive({ seq, kind, data }: Response) {
    if (kind === 'changed' || kind === 'warning') {
      this.notify(kind, data);
      return;
    }
    const pending = this.pending.get(seq);
    if (!pending) return;
    if (kind === 'output') {
      pending.output?.(data);
      return;
    }
    this.pending.delete(seq);
    if (kind === 'binary' && typeof data === 'string') {
      const bytes = Buffer.from(data, 'base64');
      pending.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    } else if (kind === 'result') pending.resolve(data);
    else pending.reject(new Error(String(data)));
  }

  private stop(error: Error) {
    if (this.stopped) return;
    this.stopped = error;
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
    if (!this.closing) this.notify('warning', error.message);
    this.dispose();
  }

  request<T>(method: string, params: object, output?: (value: unknown) => void): Promise<T> {
    if (this.stopped || this.closing) return Promise.reject(this.stopped ?? new Error('Gitroom closed.'));
    const seq = ++this.next;
    return new Promise<T>((resolve, reject) => {
      const line = JSON.stringify({ seq, method, params }) + '\n';
      this.pending.set(seq, { resolve: value => resolve(value as T), reject, output });
      this.child.stdin.write(line);
    });
  }

  dispose() {
    if (this.closing) return;
    this.closing = true;
    this.child.stdin.end();
  }
}
