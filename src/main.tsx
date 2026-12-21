import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { native } from './native';
import { WindowDialogs } from './window-close';
import { Titlebar } from './titlebar';
import { openInSession, restoreDesktopSession, type DesktopSession } from './desktop-session';
import { applyThemeMode } from './theme';
import workspace from './workspace.html?raw';
import './workspace.css';
import './workspace-accents.css';
import './settings.css';
import './recent-projects.css';
import './project-tabs.css';
import './task-notifications.css';

function Workspace({ session }: { session?: DesktopSession }) {
  const [failure, setFailure] = useState('');
  useEffect(() => {
    void import('./workspace.js')
      .then(({ initializeWorkspace }) => initializeWorkspace(session))
      .catch((error: unknown) => setFailure(String(error)));
  }, [session]);
  if (failure) return <main role="alert">Gitroom could not open. {failure}</main>;
  return <div className="desktop-root" dangerouslySetInnerHTML={{ __html: workspace }} />;
}

function RepositoryLauncher({ session, onOpen }: {
  session: DesktopSession;
  onOpen: (next: DesktopSession) => void;
}) {
  const [byPath, setByPath] = useState(false);
  const [path, setPath] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const opening = useRef(false);
  useEffect(() => native.onOpen?.(directory => void openRepository(directory)), [session]);
  const recent = session.age.flatMap(id => session.nativeProjects.filter(project => project.id === id));

  async function openRepository(input?: string) {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError('');
    try {
      const directory = input ?? await native.chooseFolder();
      if (!directory) return;
      const next = openInSession(session, await native.open(directory));
      await native.save(next);
      onOpen(next);
    } catch (cause) {
      setError(String(cause));
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }

  return <main className="repository-launcher" aria-labelledby="launcher-title">
    <section>
      <h1 id="launcher-title">Open a Git repository</h1>
      <div className="button-group">
        <button className="btn primary" disabled={busy} onClick={() => void openRepository()}>Choose directory…</button>
        <button className="btn" disabled={busy} aria-expanded={byPath}
          onClick={() => { setByPath(!byPath); setError(''); }}>Open by path…</button>
      </div>
      {byPath && <form onSubmit={event => { event.preventDefault(); void openRepository(path.trim()); }}>
        <label className="dialog-label">Repository path
          <input autoFocus required value={path} onChange={event => setPath(event.target.value)} />
        </label>
        <button className="btn primary" disabled={busy || !path.trim()} type="submit">Open repository</button>
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {recent.length > 0 && <section className="launcher-recent" aria-label="Recent projects">
        <h2>Recent projects</h2>
        {recent.map(project => <button className="pop-item project-option" disabled={busy}
          key={project.id} onClick={() => void openRepository(project.path)}>
          <span className="project-text"><b>{project.name}</b><small>{project.path}</small></span>
        </button>)}
      </section>}
      <button className="btn launcher-settings" onClick={() => void native.openSettings().catch(cause => setError(String(cause)))}>
        Settings…
      </button>
    </section>
  </main>;
}

function Desktop() {
  const [session, setSession] = useState<DesktopSession>();
  const [error, setError] = useState('');
  useEffect(() => {
    async function restore() {
      const saved = await native.load();
      const next = restoreDesktopSession(saved);
      applyThemeMode(next.theme);
      if (saved && (native.embedded || JSON.stringify(saved) !== JSON.stringify(next))) await native.save(next);
      setSession(next);
    }
    void restore().catch(cause => setError(String(cause)));
  }, []);
  return <>
    <Titlebar projects={Boolean(session?.project)} />
    {error && <main role="alert">Could not load project history. {error}</main>}
    {session && (session.project
      ? <Workspace session={session} />
      : <RepositoryLauncher session={session} onOpen={setSession} />)}
    {!native.embedded && (session || error) && <WindowDialogs />}
  </>;
}

createRoot(document.getElementById('root')!).render(native.active
  ? <Desktop />
  : <><Titlebar projects /><Workspace /></>);
