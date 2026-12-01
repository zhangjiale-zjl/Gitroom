import { Channel, invoke } from '@tauri-apps/api/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

type Packet = { kind: 'data'; bytes: number[] } | { kind: 'exit'; code: number };
export class InteractiveTerminal {
  private term = new Terminal({
    scrollback: 2000,
    fontSize: 13,
    cursorBlink: true,
    allowProposedApi: false,
  });
  private fit = new FitAddon();
  private element = document.createElement('div');
  private observer = new ResizeObserver(() => this.resize());
  private session = crypto.randomUUID();
  private ready = false;
  private closed = false;
  private exited = false;
  private opened: Promise<void> | undefined;
  constructor(private id: string) {
    this.element.className = 'interactive-terminal';
    this.term.loadAddon(this.fit);
    this.term.onData((text) => {
      if (this.ready) void this.control({ kind: 'input', text }).catch((e) => this.fail(e));
    });
    this.term.onResize(({ cols, rows }) => {
      if (this.ready) void this.control({ kind: 'resize', cols, rows }).catch((e) => this.fail(e));
    });
  }
  mount(container: HTMLElement) {
    container.replaceChildren(this.element);
    if (!this.opened) {
      this.term.open(this.element);
      this.observer.observe(this.element);
      this.fit.fit();
      const output = new Channel<Packet>();
      output.onmessage = (event) => {
        if (this.closed) return;
        if (event.kind === 'exit') {
          this.ready = false;
          this.exited = true;
          this.element.dataset.exitCode = String(event.code);
          this.element.setAttribute('aria-label', 'Terminal exited with code ' + event.code);
          this.term.writeln('\r\n[exit ' + event.code + ']');
        } else {
          this.term.write(Uint8Array.from(event.bytes), () => {
            void this.control({ kind: 'ack', bytes: event.bytes.length }).catch(() => {});
          });
        }
      };
      this.opened = invoke<void>('terminal_open', {
        id: this.id,
        session: this.session,
        output,
        cols: this.term.cols,
        rows: this.term.rows,
      })
        .then(() => {
          this.ready = !this.closed && !this.exited;
          this.resize();
        })
        .catch((error) => this.fail(error));
    }
    this.resize();
    this.term.focus();
  }
  private resize() {
    if (this.element.isConnected && this.element.clientHeight && this.element.clientWidth)
      this.fit.fit();
  }
  private control(control: object) {
    return invoke<void>('terminal_control', { id: this.id, session: this.session, control });
  }
  private fail(error: unknown) {
    if (!this.closed && !this.exited) this.term.writeln('\r\n' + String(error));
  }
  close() {
    this.closed = true;
    this.ready = false;
    this.observer.disconnect();
    this.term.dispose();
    void this.opened?.then(() => this.control({ kind: 'close' })).catch(() => {});
  }
}
