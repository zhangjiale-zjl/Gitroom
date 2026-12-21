import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { native } from './native';
import brand from './gitroom.png?inline';
import { flushDesktopSession } from './desktop-session';

function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const appWindow = getCurrentWindow();
    let active = true;
    let timer: number;
    async function sync() {
      const value = await appWindow.isMaximized();
      if (active) setMaximized(value);
    }
    const resized = appWindow.onResized(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void sync().catch(console.error), 60);
    });
    void resized.then(sync).catch(console.error);
    return () => {
      active = false;
      window.clearTimeout(timer);
      void resized.then(unlisten => unlisten()).catch(console.error);
    };
  }, []);

  const zoomLabel = maximized ? 'Restore window' : 'Maximize window';
  return <div className="window-controls" role="group" aria-label="Window controls">
    <button type="button" title="Minimize window" aria-label="Minimize window"
      onClick={() => void getCurrentWindow().minimize().catch(console.error)}>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6.5h10" /></svg>
    </button>
    <button type="button" title={zoomLabel} aria-label={zoomLabel}
      onClick={() => void getCurrentWindow().toggleMaximize().catch(console.error)}>
      <svg viewBox="0 0 12 12" aria-hidden="true">
        {maximized ? <path d="M3.5 3.5v-2h7v7h-2m-7-5h7v7h-7z" /> : <rect x="1.5" y="1.5" width="9" height="9" />}
      </svg>
    </button>
    <button type="button" className="window-close-button" title="Close window" aria-label="Close window"
      onClick={() => void flushDesktopSession().then(() => getCurrentWindow().close()).catch(console.error)}>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="m1.5 1.5 9 9m0-9-9 9" /></svg>
    </button>
  </div>;
}

export function Titlebar({ projects }: { projects: boolean }) {
  return <header className="topbar" data-tauri-drag-region={native.active && !native.embedded ? 'deep' : undefined}>
    {projects ? <>
      <button type="button" className="brand" data-action="brand" aria-label="Gitroom · Current project options"
        aria-haspopup="menu" aria-expanded="false" aria-controls="popover">
        <img className="brand-mark" id="brand-icon" src={brand} alt="" /><span className="brand-name">Gitroom</span>
        <span id="brand-menu-indicator" aria-hidden="true" />
      </button>
      <div className="project-strip" id="project-strip" aria-label="Project switching">
        <div className="project-tabs" id="project-tabs" role="tablist" aria-label="Open projects" />
        <button type="button" className="icon-btn" id="project-add" data-action="projects" aria-haspopup="true"
          aria-expanded="false" aria-label="Open another project" title="Open another project" />
      </div>
      <div className="top-actions" id="top-actions" aria-label="Repository actions" />
    </> : <span className="launcher-window-title"><img className="brand-mark" src={brand} alt="" />Gitroom</span>}
    {native.active && !native.embedded && <WindowControls />}
  </header>;
}
