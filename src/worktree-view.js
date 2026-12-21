const summaryPageSize = 60;
const summaryHashLength = 8;

function totalsFor(change) {
  let added = 0, removed = 0;
  for (const side of ['index','working']) {
    if (!change[side]) continue;
    const pair = change[side+'Totals'];
    if (!pair) return null;
    added += pair[0];
    removed += pair[1];
  }
  return [added,removed];
}

// Render a bounded page, retaining totals for the whole worktree, including both index and workdir.
export function displayTreeSummary(panel, data, {esc, icon, counts}) {
  const {branch,head,subject,reason,changes} = data;
  const branchLabel = branch || (head ? 'Detached HEAD' : 'No commits');
  let added = 0, removed = 0, complete = true;
  for (const file of changes) {
    const pair = totalsFor(file);
    if (!pair) complete = false;
    else { added += pair[0]; removed += pair[1]; }
  }
  const unavailable = '<span title="Line counts unavailable">—</span>';
  panel.innerHTML = `<section class="tree-revision">
      <div class="tree-line"><span class="ref head">${icon('branch','xs')}<span>${esc(branchLabel)}</span></span>
        <code class="tree-oid" title="${esc(head)}">${esc(head?.slice(0,summaryHashLength))}</code></div>
      ${subject ? '<p>'+esc(subject)+'</p>' : ''}
      ${reason ? '<p class="tree-reason">'+icon('info','sm')+esc(reason)+'</p>' : ''}
    </section>
    <div class="tree-line tree-local"><strong>Local changes</strong><span class="badge">${changes.length}</span>
      <span class="spacer"></span><span title="Staged and unstaged line counts combined">${complete ? counts(added,removed) : unavailable}</span></div>
    <div class="tree-file-list"></div>`;
  const list = panel.querySelector('.tree-file-list');
  if (!changes.length) {
    list.innerHTML = '<p class="plus">Clean working tree</p>';
    return;
  }
  let shown = 0;
  function more() {
    const batch = changes.slice(shown, shown+summaryPageSize);
    const html = batch.map(file => {
      const lines = totalsFor(file);
      const status = [file.index,file.working].filter(Boolean).join('·');
      const total = lines && lines[0]+lines[1];
      const meter = total ? `<span class="tree-meter" aria-hidden="true"><i style="flex:${lines[0]}"></i><i style="flex:${lines[1]}"></i></span>` : '';
      return `<div class="tree-line tree-file"><code class="tree-kind">${esc(status)}</code>
        <code class="ellipsis" title="${esc(file.path)}">${esc(file.path)}</code>
        <span class="spacer"></span>${lines ? counts(...lines) : unavailable}${meter}</div>`;
    }).join('');
    list.insertAdjacentHTML('beforeend',html);
    shown += batch.length;
    if (shown < changes.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn tree-more';
      button.textContent = 'Show more · '+(changes.length-shown)+' remaining';
      button.onclick = () => {button.remove();more();};
      list.append(button);
    }
  }
  more();
}
