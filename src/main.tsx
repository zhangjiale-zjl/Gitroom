import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import workspace from './workspace.html?raw';
import './workspace.css';

function Workspace() {
  const [failure, setFailure] = useState('');
  useEffect(() => {
    void import('./workspace.js')
      .then(({ initializeWorkspace }) => initializeWorkspace())
      .catch((error: unknown) => setFailure(String(error)));
  }, []);
  if (failure) return <main role="alert">Gitroom could not open. {failure}</main>;
  return <div className="desktop-root" dangerouslySetInnerHTML={{ __html: workspace }} />;
}

createRoot(document.getElementById('root')!).render(<Workspace />);
