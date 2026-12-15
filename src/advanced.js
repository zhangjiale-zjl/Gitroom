import { invoke } from '@tauri-apps/api/core';
import { directoryOptions, directorySections } from './directory-tree';

export const workspaceTool = (id, request) => invoke('workspace_tool', { id, request });

export function advancedWorkspace({
  project,
  state,
  entry,
  tree,
  commit,
  selectedCommits,
  switchView,
  modal,
  form,
  close,
  toast,
  refresh,
  record,
  esc,
  button,
  icon,
  directoryButtons,
  field,
}) {
  let activeForm,
    merge,
    sequence;
  const view = () => project().native.advanced || { lists: {}, shelves: [], operation: '' };
  const action = (id, label) => button(id, '', label);
  const select = (name, label, values) =>
    '<label class="dialog-label">' +
    esc(label) +
    '<select name="' +
    name +
    '">' +
    values
      .map(([value, text]) => '<option value="' + esc(value) + '">' + esc(text) + '</option>')
      .join('') +
    '</select></label>';
  const read = (request) => workspaceTool(project().id, request);
  function dialog(key, title, fields, submit, run, description = '') {
    activeForm = { key, project: project(), run };
    form(key, title, 'git', fields, submit, description);
  }
  const mutations = new Map();
  async function enqueueMutation(origin, run) {
    const previous = mutations.get(origin.id) || Promise.resolve();
    const next = previous.catch(() => {}).then(run);
    mutations.set(origin.id, next);
    try { return await next; }
    finally { if (mutations.get(origin.id) === next) mutations.delete(origin.id); }
  }
  function mutate(request, origin = project()) {
    return enqueueMutation(origin, () => runMutation(request, origin));
  }
  async function runMutation(request, origin) {
    const content = document.getElementById('dialog-body');
    content?.setAttribute('aria-busy', 'true');
    try {
      const value = await workspaceTool(origin.id, request);
      if (project() === origin) record(request.op, typeof value === 'string' ? value : 'Completed');
      return value;
    } catch (error) {
      if (project() === origin) record(request.op, String(error), 1);
      throw error;
    } finally {
      try {
        await refresh(origin);
      } finally {
        content?.removeAttribute('aria-busy');
      }
    }
  }
  const paths = () => project().native.snapshot.changes.map((item) => item.path);
  const pathSections = (items, pathFor, leaf) => directorySections(items, pathFor, leaf, esc, icon('folder', 'sm'), directoryButtons);
  const listedPaths = files => pathSections(files,path=>path,(path,name)=>
    `<div class="path-label" title="${esc(path)}">${esc(name)}</div>`);
  function checklist(selected = []) {
    const checked = new Set(selected);
    return (
      '<fieldset><legend>Changed files</legend>' +
      pathSections(paths(),path=>path,(path,name)=>
        `<label class="file-choice" title="${esc(path)}">
          <input type="checkbox" name="paths" value="${esc(path)}" aria-label="${esc(path)}"${checked.has(path)?' checked':''}>
          <span class="ellipsis">${esc(name)}</span></label>`) +
      '</fieldset>'
    );
  }
  function lists() {
    const groups = Object.entries(view().lists);
    const body = groups
      .map(
        ([name, files]) =>
          '<section class="change-group"><strong>' +
          esc(name) +
          '</strong>' +
          listedPaths(files) +
          '<div class="button-group">' +
          action('list-move:' + name, 'Assign files…') +
          action('list-commit:' + name, 'Commit list…') +
          action('list-rename:' + name, 'Rename…') +
          action('list-delete:' + name, 'Delete…') +
          '</div></section>',
      )
      .join('');
    modal(
      'Changelists',
      'changes',
      body || '<p>No changelists in this worktree.</p>',
      action('list-create', 'New changelist…') + action('list-unassign', 'Unassign files…'),
    );
  }
  async function modules() {
    const current = project(),
      items = await read({ op: 'modules' });
    if (project() !== current) return;
    const body = pathSections(items,item=>item.path,(item,name)=>
          '<section class="change-group"><strong title="' + esc(item.path) + '">' +
          esc(name) +
          '</strong><p>' +
          esc(item.url || '') +
          '</p><p>Index <code>' +
          esc(item.expected || '—') +
          '</code></p><p>Worktree <code>' +
          esc(item.actual || 'Uninitialized') +
          '</code>' +
          (item.dirty ? ' · Modified' : '') +
          '</p><div class="button-group">' +
          action('module-update:' + item.path, 'Initialize / Update') +
          action('module-sync:' + item.path, 'Sync URL') +
          '</div></section>');
    modal('Submodules', 'layers', body || '<p>No submodules in this worktree.</p>');
  }
  function conflicts(text) {
    const found = [];
    const markers =
      /^<{7,} [^\r\n]*\r?\n([\s\S]*?)(?:^\|{7,} [^\r\n]*\r?\n[\s\S]*?)?^={7,}\r?\n([\s\S]*?)^>{7,} [^\r\n]*(?:\r?\n|$)/gm;
    for (const match of text.matchAll(markers))
      found.push({
        start: match.index,
        end: match.index + match[0].length,
        ours: match[1],
        theirs: match[2],
      });
    return found;
  }
  function conflictChoices() {
    const result = document.querySelector('#merge-result'),
      choices = document.querySelector('#merge-choices');
    if (!result || !choices) return;
    choices.innerHTML = conflicts(result.value)
      .map(
        (_, i) =>
          '<div class="button-group">Conflict ' +
          (i + 1) +
          ' ' +
          action('merge-choice:ours:' + i, 'Use ours') +
          action('merge-choice:theirs:' + i, 'Use theirs') +
          '</div>',
      )
      .join('');
  }
  async function mergeEditor(path) {
    const origin = project(),
      data = await read({ op: 'conflict', path });
    if (origin !== project()) return;
    merge = { ...data, path };
    const panes = ['base', 'ours', 'theirs']
      .map(
        (side) =>
          '<section><strong>' +
          side +
          '</strong><pre>' +
          esc(data[side] ?? '(deleted)') +
          '</pre></section>',
      )
      .join('');
    dialog(
      'resolve-file',
      'Resolve conflict · ' + path,
      '<div class="merge-panes">' +
        panes +
        '</div><div id="merge-choices"></div><label class="dialog-label">Result<textarea id="merge-result" name="result" rows="9">' +
        esc(data.result) +
        '</textarea></label>' +
        (data.ours === null || data.theirs === null
          ? '<label><input type="checkbox" name="deleted"> Keep deletion</label>'
          : ''),
      'Save and stage',
      async (data) => {
        if (!data.has('deleted') && conflicts(data.get('result')).length)
          throw Error('Resolve the remaining conflict markers first.');
        await mutate({
          op: 'resolve',
          path,
          token: merge.token,
          result: data.get('result'),
          deleted: data.has('deleted'),
        });
      },
    );
    document.getElementById('merge-result').addEventListener('input', conflictChoices);
    conflictChoices();
  }
  function rebaseEditor() {
    const fields = sequence.steps
      .map(
        (step, i) =>
          '<section class="rebase-step"><div class="button-group"><code>' +
          esc(step.oid.slice(0, 8)) +
          '</code>' +
          select(
            'action-' + i,
            'Action',
            ['pick', 'reword', 'squash', 'fixup', 'drop'].map((v) => [v, v]),
          ) +
          action('step-up:' + i, '↑') +
          action('step-down:' + i, '↓') +
          '</div><textarea aria-label="Commit message" name="message-' +
          i +
          '">' +
          esc(step.message) +
          '</textarea></section>',
      )
      .join('');
    dialog(
      'apply-sequence',
      'Interactive rebase',
      fields,
      'Start rebase',
      async () => {
        syncSteps();
        try {
          await mutate({ op: 'rebase', ...sequence });
        } catch (error) {
          if (view().operation !== 'rebase') throw error;
          close();
          switchView('changes');
          toast('Rebase paused. Resolve the conflict and continue.');
        }
      },
      'Oldest first. For Squash, enter the final message for the combined commit.',
    );
    sequence.steps.forEach(
      (step, i) => (document.querySelector('[name="action-' + i + '"]').value = step.action),
    );
  }
  function syncSteps() {
    sequence.steps.forEach((step, i) => {
      step.action = document.querySelector('[name="action-' + i + '"]').value;
      step.message = document.querySelector('[name="message-' + i + '"]').value;
    });
  }
  async function historyPatch(path) {
    const origin = project(),
      revisions = selectedCommits().map((row) => row.oid);
    const request = { op: 'historyPatch', revisions, path },
      patch = await read(request);
    if (project() !== origin) return;
    dialog(
      'save-history-patch',
      'Create Patch',
      field('Shelf name', 'name', '', path || commit().message) +
        '<textarea class="mono" rows="12" id="commit-patch-text" readonly>' +
        esc(patch) +
        '</textarea>' +
        action('copy-commit-patch', 'Copy patch'),
      'Save to Shelf',
      (d) => mutate({ ...request, name: d.get('name') }),
    );
  }
  const handlers = {
    'create-commit-patch': () => historyPatch(null),
    'create-file-patch': () => historyPatch(entry()?.item[1]),
    changelists: lists,
    'list-create': () =>
      dialog('list-create', 'New changelist', field('Name', 'name'), 'Create', (d) =>
        mutate({ op: 'listCreate', name: d.get('name') }),
      ),
    'list-rename': (name) =>
      dialog('list-rename', 'Rename changelist', field('Name', 'newName', '', name), 'Rename', (d) =>
        mutate({ op: 'listRename', name, newName: d.get('newName') }),
      ),
    'list-delete': (name) =>
      dialog(
        'list-delete',
        'Delete changelist',
        '',
        'Delete',
        () => mutate({ op: 'listDelete', name }),
        'Unassign the files in ' + name + '?',
      ),
    'list-move': (name) =>
      dialog(
        'list-move',
        'Assign files to ' + name,
        checklist(entry() ? [entry().item[1]] : []),
        'Assign',
        (d) => mutate({ op: 'listMove', name, paths: d.getAll('paths') }),
      ),
    'list-unassign': () =>
      dialog('list-unassign', 'Unassign files', checklist(), 'Unassign', (d) =>
        mutate({ op: 'listMove', name: '', paths: d.getAll('paths') }),
      ),
    'list-commit': (name) =>
      dialog(
        'list-commit',
        'Commit changelist · ' + name,
        listedPaths(view().lists[name]) +
          field('Commit message', 'message'),
        'Commit files',
        (d) => mutate({ op: 'listCommit', name, message: d.get('message') }),
        'Commit the working-tree contents of these files.',
      ),
    'shelf-new': () =>
      dialog(
        'native-shelf',
        'Shelve changes',
        field('Description', 'name') + checklist(paths()),
        'Shelve selected',
        (d) => {
          const files = d.getAll('paths');
          if (!files.length) throw Error('Select at least one file.');
          return mutate({ op: 'shelfSave', name: d.get('name'), paths: files });
        },
      ),
    'shelf-review': async (id) => {
      const origin = project(),
        patch = await read({ op: 'shelfPreview', id });
      if (project() === origin)
        modal('Shelf patch', 'diff', '<pre class="patch-preview">' + esc(patch) + '</pre>');
    },
    'shelf-apply': (id) =>
      dialog(
        'native-unshelve',
        'Unshelve changes',
        '',
        'Unshelve',
        () => mutate({ op: 'shelfApply', id: id || state.entry }),
        'Restore this patch to the worktree and index.',
      ),
    'shelf-rename': (id) =>
      dialog('native-shelf-rename', 'Rename shelf', field('Description', 'name'), 'Rename', (d) =>
        mutate({ op: 'shelfRename', id: id || state.entry, name: d.get('name') }),
      ),
    'shelf-delete': (id) =>
      dialog(
        'native-shelf-delete',
        'Delete shelf patch',
        '',
        'Delete',
        () => mutate({ op: 'shelfDelete', id: id || state.entry }),
        'Remove this saved patch?',
      ),
    'worktree-add': () => {
      const branches = project()
        .native.snapshot.branches.map((i) => i.name)
        .filter(
          (b) => b !== project().repo.branch && !project().repo.worktrees.some((t) => t.branch === b),
        );
      if (!branches.length) throw Error('Create an available local branch first.');
      dialog(
        'native-worktree',
        'New worktree',
        field('Absolute directory', 'path') +
          '<label class="dialog-label">Branch<select name="branch">' +
          directoryOptions(branches,esc) +
          '</select></label>',
        'Create',
        (d) => mutate({ op: 'worktreeAdd', branch: d.get('branch'), path: d.get('path') }),
      );
    },
    'worktree-lock': () => mutate({ op: 'worktreeLock', path: tree().path, locked: !tree().locked }),
    'worktree-prune': () =>
      dialog(
        'native-prune',
        'Prune missing worktrees',
        '',
        'Prune',
        () => mutate({ op: 'worktreePrune' }),
        'Remove stale worktree registrations?',
      ),
    submodules: modules,
    'module-update': async (path) => {
      await mutate({ op: 'moduleUpdate', path });
      await modules();
    },
    'module-sync': async (path) => {
      await mutate({ op: 'moduleSync', path });
      await modules();
    },
    'resolve-file': mergeEditor,
    'merge-choice': (value) => {
      const [side, i] = value.split(':');
      const field = document.querySelector('#merge-result'),
        block = conflicts(field.value)[Number(i)];
      if (block) {
        field.setRangeText(block[side], block.start, block.end, 'select');
        conflictChoices();
      }
    },
    'operation-continue': () => mutate({ op: 'continue' }),
    'operation-abort': () =>
      dialog(
        'native-abort',
        'Abort ' + view().operation,
        '',
        'Abort',
        () => mutate({ op: 'abort' }),
        'Return to the state before this operation?',
      ),
    'rebase-interactive': async (value) => {
      const origin = project(),
        revision = value || commit()?.oid;
      if (!revision) throw Error('Select a commit.');
      const steps = await read({ op: 'plan', revision });
      if (origin !== project()) return;
      sequence = { revision, head: steps.at(-1).oid, steps };
      rebaseEditor();
    },
    'rebase-head': () => handlers['rebase-interactive'](project().native.snapshot.head),
    'step-up': (i) => moveStep(Number(i), -1),
    'step-down': (i) => moveStep(Number(i), 1),
  };
  function moveStep(from, delta) {
    const to = from + delta;
    if (to < 0 || to >= sequence.steps.length) return;
    syncSteps();
    sequence.steps.splice(to, 0, sequence.steps.splice(from, 1)[0]);
    rebaseEditor();
  }
  return {
    removeWorktree(origin, path, onStart) {
      return enqueueMutation(origin, () => {
        onStart();
        return workspaceTool(origin.id, { op: 'worktreeRemove', path });
      });
    },
    handle(key, value) {
      if (!Object.hasOwn(handlers, key)) return false;
      Promise.resolve()
        .then(() => handlers[key](value))
        .catch((e) => toast(String(e)));
      return true;
    },
    submit(element) {
      if (
        !activeForm ||
        element.dataset.operation !== activeForm.key ||
        project() !== activeForm.project
      )
        return false;
      const owner = activeForm;
      const submit = document.querySelector('[form="operation-form"][type="submit"]');
      if (submit?.disabled) return true;
      if (submit) submit.disabled = true;
      Promise.resolve()
        .then(() => owner.run(new FormData(element)))
        .then(() => {
          if (activeForm === owner && element.isConnected) close();
        })
        .catch((e) => {
          if (element.isConnected) element.querySelector('.form-error').textContent = String(e);
        })
        .finally(() => {
          if (submit) submit.disabled = false;
        });
      return true;
    },
    changeTools() {
      const current = view().operation;
      return (
        '<div class="button-group advanced-tools">' +
        action('changelists', 'Changelists…') +
        (current
          ? '<strong>' +
            esc(current) +
            (view().progress ? ' ' + view().progress.join(' / ') : '') +
            '</strong>' +
            action('operation-continue', 'Continue') +
            action('operation-abort', 'Abort')
          : '') +
        '</div>' +
        pathSections(project().native.snapshot.changes.filter(item=>item.unmerged),item=>item.path,
          (item,name)=>button('resolve-file:'+item.path,'','Resolve '+name,'title="'+esc(item.path)+'"'))
      );
    },
    shelfPanel(renderMaster, masterRow) {
      const shelves = view().shelves;
      const selected = shelves.find((s) => s.id === state.entry) || shelves[0];
      if (selected) state.entry = selected.id;
      const nav =
        '<div class="segment">' +
        action('storage:stash', 'Stashes') +
        action('storage:shelf', 'Shelf') +
        '</div>';
      const list =
        nav +
        shelves
          .map((s) => masterRow('entry:' + s.id, 'shelf', s.name, s.oid.slice(0, 8), s === selected))
          .join('');
      const detail = selected
        ? '<header class="detail-heading"><h1>' +
          esc(selected.name) +
          '</h1><div class="button-group">' +
          action('shelf-review:' + selected.id, 'View patch') +
          action('shelf-apply:' + selected.id, 'Unshelve') +
          action('shelf-rename:' + selected.id, 'Rename') +
          action('shelf-delete:' + selected.id, 'Delete') +
          '</div></header>'
        : '<p class="detail-heading">No shelved changes</p>';
      renderMaster('Saved changes', 'shelf', action('shelf-new', 'Shelve changes…'), list, detail);
    },
  };
}
