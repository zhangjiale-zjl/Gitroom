// Keep paths and reviewed tips in the caller's plan. The dialog only needs branch names.
export function deletionDialogs({ $, icon, esc, operationDialog }) {
  const tag = text => `<span class="badge">${esc(text)}</span>`;
  const name = text => `<code>${esc(text)}</code>`;
  const forceOption = '<label class="deletion-force"><input type="checkbox" name="forceLocal">Force delete unmerged branches</label>';
  const list = rows => `<div class="deletion-list">${rows}</div>`;
  const submitButton = () => $('dialog').querySelector('button[type=submit]');

  function branchRow({ ref, label, kept, tree, locals }) {
    const remote = ref.startsWith('remote:');
    if (kept) return `<div class="deletion-row kept">${icon('branch','sm')}${name(label)}${tag('Kept')}</div>`;
    if (tree) {
      return `<label class="deletion-row">
        <input type="checkbox" name="removeWorktree" value="${esc(ref)}" ${tree.locked?'disabled':''}
          aria-label="Delete ${esc(label)} and its worktree">
        ${name(label)}${tag(tree.locked?'Locked':'Worktree')}</label>`;
    }
    const parent = `<div class="deletion-row">${icon(remote?'cloud':'branch','sm')}${name(label)}${tag(remote?'Remote':'Local')}</div>`;
    const children = locals.map(({ name: local, worktree, blocked }) => {
      const badge = blocked || (worktree ? 'Local + Worktree' : 'Local');
      return `<label class="deletion-row linked-local">
        <input type="checkbox" name="localBranch" data-ref="${esc(ref)}" value="${esc(local)}" ${blocked?'disabled':''}
          ${worktree?'data-with-worktree':''} aria-label="Also delete local branch ${esc(local)}${worktree?' and its worktree':''}">
        ${name(local)}${tag(badge)}</label>`;
    }).join('');
    return parent + children;
  }

  function branches(rows) {
    const multiple = rows.length > 1;
    const title = multiple ? 'Delete branches' : rows[0].ref.startsWith('remote:') ? 'Delete remote branch' : 'Delete local branch';
    const local = rows.some(row => !row.kept && row.ref.startsWith('local:'));
    const tools = '<div class="deletion-tools"><span role="status"></span><button type="button" class="btn" id="select-all-deletions">Select all</button></div>';
    operationDialog('branch-delete', title, 'branch',
      tools + list(rows.map(branchRow).join('')) + (local ? forceOption : ''), 'Delete');
    const form = $('operation-form'), submit = submitButton();
    const toggle = $('select-all-deletions');
    const options = [...form.querySelectorAll('.deletion-list input:enabled')];
    const fixed = rows.filter(row => !row.kept && !row.tree).length;
    toggle.hidden = !options.length || (!multiple && options.length === 1);
    toggle.parentElement.hidden = !multiple && toggle.hidden;
    function update() {
      const selected = options.filter(option => option.checked);
      const linked = selected.filter(option => option.hasAttribute('data-with-worktree')).length;
      const trees = linked + selected.filter(option => option.name === 'removeWorktree').length;
      const count = fixed + selected.length;
      toggle.textContent = selected.length === options.length ? 'Clear all' : 'Select all';
      toggle.previousElementSibling.textContent = count + (count === 1 ? ' branch' : ' branches') +
        (trees ? ' · ' + trees + (trees === 1 ? ' worktree' : ' worktrees') : '');
      submit.disabled = !count;
      submit.textContent = linked ? (trees === 1 ? 'Delete branches and worktree' : 'Delete branches and worktrees')
        : trees && !multiple ? 'Delete both' : 'Delete';
    }
    toggle.onclick = () => {
      const check = options.some(option => !option.checked);
      for (const option of options) option.checked = check;
      update();
    };
    form.addEventListener('change', update);
    update();
  }

  function worktree(branch, canDelete) {
    const row = `<div class="deletion-row">${icon('branch','sm')}${name(branch || 'Detached HEAD')}${tag('Worktree')}</div>`;
    const options = canDelete ? `<label class="deletion-option"><input type="checkbox" name="deleteLocal">Also delete local branch</label>${forceOption}` : '';
    operationDialog('worktree-remove', 'Remove worktree', 'worktrees', row + options, 'Remove');
    if (!canDelete) return;
    const { deleteLocal, forceLocal } = $('operation-form').elements;
    const submit = submitButton();
    function update() {
      forceLocal.disabled = !deleteLocal.checked;
      forceLocal.parentElement.hidden = !deleteLocal.checked;
      if (!deleteLocal.checked) forceLocal.checked = false;
      submit.textContent = deleteLocal.checked ? 'Remove and delete branch' : 'Remove';
    }
    deleteLocal.onchange = update;
    update();
  }

  function checkout({branch,reason}, folder, open, confirm) {
    const row = `<div class="deletion-row">${icon('branch','sm')}${name(branch)}${tag(reason || 'Worktree')}</div>`;
    const option = `<label class="deletion-option">
      <input type="checkbox" name="removeWorktree" ${reason?'disabled':''}>
      <span>Remove worktree <code>${esc(folder)}</code> and its files</span></label>`;
    operationDialog('worktree-checkout', 'Switch branch', 'branch', row + option, 'Remove and switch');
    const form = $('operation-form'), submit = submitButton();
    const toggle = form.elements.removeWorktree;
    const other = form.ownerDocument.createElement('button');
    other.className = 'btn open-checkout';
    other.type = 'button';
    other.textContent = 'Open worktree';
    other.onclick = open;
    submit.parentElement.prepend(other);
    submit.disabled = true;
    toggle.onchange = () => { submit.disabled = !toggle.checked || toggle.disabled; };
    form.onsubmit = event => {
      event.preventDefault();
      event.stopPropagation();
      if (toggle.checked && !toggle.disabled && !reason) confirm();
    };
  }

  return { branches, worktree, checkout };
}
