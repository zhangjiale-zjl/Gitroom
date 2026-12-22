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

  function checkout({branch,reason,current,incoming}, folder, open, confirm) {
    const move = incoming?.changes || 0;
    const ask = !reason && current?.changes > 0;
    const badge = move ? move + (move === 1 ? ' change' : ' changes') : 'Worktree';
    const row = `<div class="deletion-row">${icon('branch','sm')}${name(branch)}${tag(reason || badge)}</div>`;
    const choices = ask ? `<div class="checkout-choice" role="radiogroup" aria-label="Current changes">
      <span>Current changes ${tag(current.changes)}</span>
      <label><input type="radio" name="currentChoice" value="stash">Stash</label>
      <label><input type="radio" name="currentChoice" value="discard">Discard</label>
    </div>
    <label class="checkout-risk" hidden><input type="checkbox" name="confirmDiscard" disabled>
      Discard current edits and untracked files</label>` : '';
    const ignored = !reason && incoming?.ignored ? `<label class="checkout-risk">
      <input type="checkbox" name="removeIgnored">Delete ignored items in this worktree (${esc(incoming.ignored)})</label>` : '';
    const option = `<label class="deletion-option">
      <input type="checkbox" name="removeWorktree" ${reason?'disabled':''}>
      <span>${move?'Move changes here and remove':'Remove worktree'} <code>${esc(folder)}</code>${move?'':' and its files'}</span></label>`;
    operationDialog('worktree-checkout', 'Switch branch', 'branch', row + option + ignored + choices, 'Remove and switch');
    const form = $('operation-form'), submit = submitButton();
    const {removeWorktree, currentChoice, confirmDiscard, removeIgnored} = form.elements;
    const other = form.ownerDocument.createElement('button');
    other.className = 'btn open-checkout';
    other.type = 'button';
    other.textContent = 'Open worktree';
    other.onclick = open;
    submit.parentElement.prepend(other);
    function update() {
      const choice = currentChoice?.value;
      const discard = choice === 'discard';
      if (confirmDiscard) {
        confirmDiscard.disabled = !discard;
        confirmDiscard.parentElement.hidden = !discard;
        if (!discard || !removeWorktree.checked) confirmDiscard.checked = false;
      }
      submit.textContent = discard ? 'Discard and switch' : move ? 'Move and switch' : 'Remove and switch';
      submit.disabled = Boolean(reason || !removeWorktree.checked || (ask && !choice) ||
        (discard && !confirmDiscard.checked) || (removeIgnored && !removeIgnored.checked));
    }
    form.onchange = update;
    update();
    form.onsubmit = event => {
      event.preventDefault();
      event.stopPropagation();
      update();
      if (!submit.disabled) confirm({
        currentChoice:currentChoice?.value || null,
        confirmDiscard:Boolean(confirmDiscard?.checked),
        removeIgnored:Boolean(removeIgnored?.checked),
      });
    };
  }

  return { branches, worktree, checkout };
}
