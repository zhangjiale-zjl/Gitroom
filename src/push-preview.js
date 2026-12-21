import './push-preview.css';

const shortHash = 8;

export function renderPushPreview(root, review, { compare, current, submit, icon, esc, counts, groupedPaths, unifiedPatch }) {
  const { branch, remote, target, sourceTip, lease } = review;
  const tip = (name, oid) => `<code class="ellipsis" title="${esc(name)} · ${esc(oid)}">${esc(name)} ${esc(oid.slice(0, shortHash))}</code>`;
  const tab = (id, title, selected) => `<button type="button" id="${id}-tab" aria-controls="${id}"
    role="tab" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">${title} <span></span></button>`;
  root.innerHTML = `<div class="push-toolbar">
      <div class="push-tabs" role="tablist" aria-label="Push preview">
        ${tab('push-commits','Commits',false)}${tab('push-files','Files',true)}
      </div>
      <div class="push-balance" role="status">Checking commits…</div>
    </div>
    <div class="push-range">${tip(remote+'/'+target,lease)}${icon('right','xs')}${tip(branch,sourceTip)}</div>
    <section role="tabpanel" id="push-files" aria-labelledby="push-files-tab">
      <div id="push-files-list" tabindex="0">Checking files…</div>
      <div id="push-file-view" hidden></div>
    </section>
    <section role="tabpanel" id="push-commits" aria-labelledby="push-commits-tab" hidden tabindex="0">Checking commits…</section>`;
  const find = selector => root.querySelector(selector);
  const tabs = [...root.querySelectorAll('[role=tab]')];
  function selectTab(target) {
    for (const tab of tabs) {
      const selected = tab === target;
      tab.setAttribute('aria-selected', selected);
      tab.tabIndex = selected ? 0 : -1;
      find('#' + tab.getAttribute('aria-controls')).hidden = !selected;
    }
    target.focus();
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      selectTab(event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs.find(other => other !== tab));
    });
  }

  const list = find('#push-files-list');
  const view = find('#push-file-view');
  function openFile(button) {
    const path = button.title;
    list.hidden = true;
    view.hidden = false;
    view.innerHTML = `<div class="push-file-heading">
      <button type="button" class="btn" id="push-file-back">${icon('left','sm')} Files</button>
      <code class="ellipsis" title="${esc(path)}">${esc(path)}</code>
    </div><pre id="push-file-diff" tabindex="0" aria-label="File diff">Loading Diff…</pre>`;
    const patch = find('#push-file-diff');
    const back = find('#push-file-back');
    back.addEventListener('click', () => {
      view.replaceChildren();
      view.hidden = true;
      list.hidden = false;
      button.focus();
    });
    back.focus();
    compare({kind:'file', path}).then(entry => {
      if (!current() || !patch.isConnected) return;
      patch.textContent = entry?.hunks.some(hunk => hunk.lines.length) ? unifiedPatch([entry]) : 'No textual changes.';
    }, () => {
      if (current() && patch.isConnected) patch.textContent = 'File diff unavailable. Check the target and refresh.';
    });
  }
  list.addEventListener('click', event => {
    const file = event.target.closest('.push-file');
    if (file && current()) openFile(file);
  });
  view.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      find('#push-file-back').click();
    }
  });

  const bar = (added, removed) => added || removed ?
    `<span class="push-bar" aria-hidden="true"><i style="flex:${added}"></i><i style="flex:${removed}"></i></span>` :
    '<span class="push-bar"></span>';
  function showFiles(files) {
    if (!current()) return;
    find('#push-files-tab span').textContent = files.length;
    if (!files.length) {
      list.textContent = 'No file differences between these tips.';
      return;
    }
    let plus = 0, minus = 0;
    const folders = new Set();
    for (const [,path,added,removed] of files) {
      plus += added;
      minus += removed;
      if (path.includes('/')) folders.add(path.slice(0, path.lastIndexOf('/')));
    }
    const total = files.length + (files.length === 1 ? ' file' : ' files');
    const directories = folders.size ? ` · ${folders.size} ${folders.size === 1 ? 'directory' : 'directories'}` : '';
    list.innerHTML = groupedPaths(files, file => file[1], ([kind,path,added,removed], name) =>
      `<button class="push-file" type="button" title="${esc(path)}" aria-label="Open diff for ${esc(path)}">
        <span class="status-letter">${esc(kind)}</span><code class="ellipsis">${esc(name)}</code>
        ${counts(added,removed)}${bar(added,removed)}</button>`, ([,,added,removed]) => [added,removed]) +
      `<div id="push-total">${icon('changes','sm')}${total}${directories}${counts(plus,minus)}${bar(plus,minus)}</div>`;
  }
  function showHistory([incoming,outgoing]) {
    if (!current()) return;
    const history = (label, {total, commits}) => !total ? '' : `<h4>${label} · ${total}</h4>
      <ul class="comparison-list">${commits.map(([oid,message]) =>
        `<li><code title="${esc(oid)}">${esc(oid.slice(0,shortHash))}</code>${esc(message)}</li>`).join('')}</ul>
      ${total > commits.length ? `<small>Showing the latest ${commits.length} commits.</small>` : ''}`;
    find('#push-commits-tab span').textContent = outgoing.total;
    find('.push-balance').innerHTML = `<span class="plus">${outgoing.total} outgoing</span>
      <span class="${incoming.total ? 'minus' : ''}">${incoming.total} remote-only</span>`;
    find('#push-commits').innerHTML = history('Outgoing',outgoing) + history('Remote only',incoming) ||
      'No commits to push.';
    if (outgoing.total) submit.textContent = `Push ${outgoing.total} ${outgoing.total === 1 ? 'commit' : 'commits'}`;
  }
  if (lease === sourceTip) {
    const empty = {total:0, commits:[]};
    showFiles([]);
    showHistory([empty,empty]);
    return;
  }
  compare({kind:'files'}).then(showFiles, () => {
    if (current()) list.textContent = 'File comparison unavailable. Check the target and refresh.';
  });
  compare({kind:'history'}).then(showHistory, () => {
    if (!current()) return;
    find('.push-balance').textContent = find('#push-commits').textContent = 'Commit preview unavailable.';
  });
}
