export function rememberOverview(project) {
  const {repo, native} = project;
  if (!native.statusReady) return false;
  const branch = repo.branch || (repo.detached != null ? 'Detached HEAD' : '');
  const tracking = repo.tracking[branch];
  const next = {branch, files:repo.changes.length, ahead:tracking?.ahead, behind:tracking?.behind};
  if (native.summary && Object.keys(next).every(key => next[key] === native.summary[key])) return false;
  native.summary = next;
  return true;
}

// Opening the menu never starts a background scan of inactive or closed repositories.
export function projectOverview(projects, state, icon, esc, query = '') {
  const byId = new Map(projects.map(item => [item.id, item]));
  const open = new Set(state.openProjects);
  const needle = query.trim().toLowerCase();
  const matches = ids => ids.flatMap(id => {
    const project = byId.get(id);
    if (!project) return [];
    const {repo, native} = project;
    const cached = native && !native.snapshot.version ? native.summary : null;
    const branch = native && !native.snapshot.version ? (typeof cached?.branch === 'string' ? cached.branch : '') : repo.branch || (repo.detached != null ? 'Detached HEAD' : '');
    const ready = !native || native.statusReady;
    if (!`${project.name} ${project.path} ${branch}`.toLowerCase().includes(needle)) return [];
    const files = ready ? repo.changes.length : Number.isSafeInteger(cached?.files) ? cached.files : null;
    const savedTracking = Number.isSafeInteger(cached?.ahead) && Number.isSafeInteger(cached?.behind) ? cached : null;
    const tracking = ready && branch ? repo.tracking[branch] : savedTracking;
    return [{project, branch, files, tracking}];
  });
  const active = matches([...open]);
  const recent = matches(state.age.filter(id => !open.has(id)));
  const group = (title, rows) => {
    if (!rows.length) return '';
    const items = rows.map(({project, branch, files, tracking}) => {
      const {id, name, path} = project;
      const current = id === state.project;
      const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const initials = (parts.length > 1 ? parts.map(p => Array.from(p)[0]) : Array.from(name)).slice(0, 2).join('').toUpperCase();
      const changed = files === null ? '—' : files ? files + (files === 1 ? ' file' : ' files') : 'Clean';
      const sync = tracking ? [
        tracking.ahead ? `<span class="ahead" title="Outgoing">↑${tracking.ahead}</span>` : '',
        tracking.behind ? `<span class="behind" title="Incoming">↓${tracking.behind}</span>` : '',
      ].join('') || icon('check','sm') : '—';
      return `<button type="button" class="pop-item project-option${current ? ' current' : ''}" data-action="project:${esc(id)}"
        aria-current="${current}" title="${esc(path)}">
        <span class="project-initials" aria-hidden="true">${esc(initials)}</span>
        <span class="project-text"><span class="project-name"><b class="ellipsis">${esc(name)}</b>
          ${state.pin.has(id) ? icon('star','xs') : ''}${current ? '<span class="badge">Current</span>' : ''}</span>
          <small class="ellipsis">${esc(path)}</small></span>
        <span class="project-branch" title="${esc(branch)}">${branch ? icon('branch','xs') : ''}<code class="ellipsis">${esc(branch) || '—'}</code></span>
        <span class="project-files${files === 0 ? ' plus' : ''}">${changed}</span>
        <span class="project-sync">${sync}</span></button>`;
    }).join('');
    return `<div class="project-columns"><span>${title} · ${rows.length}</span><span>Branch</span><span>Changes</span><span>Sync</span></div>${items}`;
  };
  const content = group('Open projects', active) + group('Recent projects', recent);
  if (!content) return '<div class="pop-heading" role="status">No matching projects</div>';
  const known = active.filter(row => row.files !== null);
  const count = known.reduce((total, row) => total + row.files, 0);
  return content + `<div class="project-summary">Last known status · ${active.length} open · ${count} local ${count === 1 ? 'change' : 'changes'}${active.length > known.length ? ' · '+(active.length-known.length)+' not loaded' : ''}</div>`;
}
