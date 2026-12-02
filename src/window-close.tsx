import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { native, type CloseDialogRequest, type ClosePreferences } from './native';

function CloseDialog({ request, onDone }: { request: CloseDialogRequest; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preferences, setPreferences] = useState(request.preferences);
  const [error, setError] = useState(request.error);
  const settings = request.purpose === 'settings';

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLInputElement>('input[type=radio]:checked')?.focus();
    return () => element.close();
  }, []);

  async function answer(choice: ClosePreferences | null) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await native.answerWindowClose(request.id, choice);
      onDone();
    } catch (cause) {
      setError(String(cause));
      setBusy(false);
      submitting.current = false;
    }
  }

  return <dialog ref={dialog} className="dialog window-close-dialog" aria-labelledby="window-close-title"
    onKeyDown={event => event.stopPropagation()}
    onCancel={event => { event.preventDefault(); void answer(null); }}>
    <form onSubmit={event => { event.preventDefault(); void answer(preferences); }}>
      <header className="window-close-head">
        <h2 id="window-close-title">{settings ? 'Window close behavior' : 'Close Gitroom'}</h2>
        <button type="button" className="icon-btn" aria-label="Dismiss" disabled={busy} onClick={() => void answer(null)}>
          <svg className="icon sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </header>
      <div className="window-close-body">
        <fieldset disabled={busy}>
          <legend>When the main window closes</legend>
          {([
            ['background', 'Run in background', 'Keep repositories and terminals open in the system tray.'],
            ['quit', 'Quit Gitroom', 'End this session and close its terminals.'],
          ] as const).map(([action, label, description]) => <label className="close-option" key={action}>
            <input type="radio" name="close-action" value={action} checked={preferences.action === action}
              aria-labelledby={'close-label-' + action} aria-describedby={'close-hint-' + action}
              onChange={() => setPreferences({ ...preferences, action })} />
            <span id={'close-label-' + action}>{label}</span>
            <small id={'close-hint-' + action}>{description}</small>
          </label>)}
        </fieldset>
        <label className="close-remember">
          <input type="checkbox" checked={preferences.remember} disabled={busy} aria-describedby="close-remember-hint"
            onChange={event => setPreferences({ ...preferences, remember: event.target.checked })} />
          Use this choice by default
        </label>
        <small className="close-remember-hint" id="close-remember-hint">
          {settings ? 'Clear to ask each time you close the window.' : 'Change this later in Gitroom → Window close behavior.'}
        </small>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-foot window-close-foot">
        <button className="btn" type="button" disabled={busy} onClick={() => void answer(null)}>Cancel</button>
        <button className="btn primary" type="submit" disabled={busy}>
          {settings ? 'Save' : preferences.action === 'quit' ? 'Quit Gitroom' : 'Hide to tray'}
        </button>
      </footer>
    </form>
  </dialog>;
}

export function WindowClose() {
  const [request, setRequest] = useState<CloseDialogRequest | null>(null);
  const lastShown = useRef(0);
  useEffect(() => {
    let active = true;
    const show = (next: CloseDialogRequest | null) => {
      if (active && next && next.id > lastShown.current) {
        lastShown.current = next.id;
        setRequest(next);
      }
    };
    const subscription = native.onWindowCloseDialog(show);
    void subscription.then(() => native.pendingWindowClose()).then(show).catch(console.error);
    return () => { active = false; void subscription.then(unlisten => unlisten()); };
  }, []);
  return request && <CloseDialog key={request.id} request={request}
    onDone={() => setRequest(current => current?.id === request.id ? null : current)} />;
}
