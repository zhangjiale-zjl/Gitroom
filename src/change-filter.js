const formatCount = new Intl.NumberFormat('en-US').format;

export function newChangeFilter(query = '', scope = 'all') {
  const term = query.trim().replaceAll('\\', '/').replace(/^\.\//, '').toLowerCase();
  const active = Boolean(term) || scope !== 'all';
  const results = new WeakMap();
  return {
    query, scope, term, active,
    // Filtering opens the matching directories without changing the saved tree layout.
    collapsed: {index: [], working: []},
    entries(source) {
      if (!active) return source;
      if (results.has(source)) return results.get(source);
      const matches = source.filter(({side, item: [kind, path]}) => {
        // An added entry in the index is already tracked.
        const untracked = side === 'working' && kind === 'A';
        return (scope === 'all' || untracked === (scope === 'untracked')) &&
          (!term || path.toLowerCase().includes(term));
      });
      results.set(source, matches);
      return matches;
    },
  };
}

export function changePathLabel(path, start, end, term, escape, folder = false) {
  const format = value => escape(folder ? value.replaceAll('/', ' / ') : value);
  if (!term) return format(path.slice(start, end));
  const lower = path.toLowerCase();
  let result = '', cursor = start;
  // A match may span a folder label and the file name on the next row.
  for (let at = lower.indexOf(term); at >= 0 && at < end; at = lower.indexOf(term, at + term.length)) {
    const from = Math.max(at, start);
    const to = Math.min(at + term.length, end);
    if (to <= from) continue;
    result += format(path.slice(cursor, from)) + '<mark>' + format(path.slice(from, to)) + '</mark>';
    cursor = to;
  }
  return result + format(path.slice(cursor, end));
}

export function changeFilterBar(filter, icon, escape) {
  return `<div class="change-filter-bar">
    <div class="search change-search">
      ${icon('search','sm')}
      <input id="change-search" type="search" placeholder="Find path…" autocomplete="off"
        aria-label="Filter changes by path" aria-describedby="change-matches" value="${escape(filter.query)}">
      <output id="change-matches" for="change-search" aria-label="Matching paths"></output>
      <button type="button" class="icon-btn" data-action="clear-change-search" aria-label="Clear path" title="Clear path">${icon('close','xs')}</button>
    </div>
    <div class="segment change-scope" role="group" aria-label="File tracking">
      ${['All', 'Tracked', 'Untracked'].map(label => `<button type="button" data-action="change-scope:${label.toLowerCase()}">${label}</button>`).join('')}
    </div>
  </div>`;
}

export function changeFilterStatus(panel, filter, entries, total, staged, commitNote) {
  const paths = filter.active ? new Set(entries.map(entry => entry.item[1])).size : total;
  const visibleStaged = filter.active ? entries.filter(entry => entry.side === 'index').length : staged;
  const hiddenStaged = staged - visibleStaged;
  const count = panel.querySelector('#change-matches');
  count.textContent = `${formatCount(paths)} / ${formatCount(total)}`;
  count.hidden = !filter.active;
  panel.querySelector('[data-action="clear-change-search"]').hidden = !filter.query;
  for (const button of panel.querySelectorAll('.change-scope button')) {
    button.setAttribute('aria-pressed', button.dataset.action === 'change-scope:' + filter.scope);
  }
  panel.querySelector('.change-hidden').hidden = !filter.active;
  panel.querySelector('#change-hidden-count').textContent = `${formatCount(total - paths)} hidden`;
  panel.querySelector('#change-no-results').hidden = !filter.active || Boolean(paths);
  panel.querySelector('.change-footer').hidden = !filter.active && !staged;
  commitNote.hidden = !filter.active;
  commitNote.toggleAttribute('data-hidden', hiddenStaged > 0);
  commitNote.textContent = hiddenStaged
    ? `Commit includes ${formatCount(hiddenStaged)} hidden staged ${hiddenStaged === 1 ? 'file' : 'files'}.`
    : 'Commit includes all staged files.';
}
