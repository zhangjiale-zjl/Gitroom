const compareDirectoryNames = new Intl.Collator(undefined, {numeric:true}).compare;

export function directoryTree(items, pathFor) {
  const root = {folders:new Map(), items:[]};
  for (const item of items) {
    let node = root, path = '';
    const parts = pathFor(item).split('/');
    const name = parts.pop();
    for (const part of parts) {
      path += (path ? '/' : '') + part;
      if (!node.folders.has(part)) node.folders.set(part, {path, folders:new Map(), items:[]});
      node = node.folders.get(part);
    }
    node.items.push({item, name});
  }
  return root;
}

export function orderedDirectories(node) {
  return [...node.folders.entries()].sort(([a],[b]) => compareDirectoryNames(a,b));
}

export function renderDirectoryTree(node, folder, leaf, depth = 0) {
  return orderedDirectories(node).map(([name, branch]) => folder(name, branch.path, depth,
    () => renderDirectoryTree(branch, folder, leaf, depth + 1))).join('') +
    node.items.map(({item,name}) => leaf(item,name,depth)).join('');
}

export function directorySections(items, pathFor, leaf, escape, folderIcon) {
  return renderDirectoryTree(directoryTree(items, pathFor), (name, path, depth, children) =>
    `<details class="path-details" open><summary title="${escape(path)}">${folderIcon}<span class="ellipsis">${escape(name)}</span></summary>
      <div class="path-children">${children()}</div></details>`, leaf);
}

export function directoryOptions(values, escape, selected) {
  const tree = directoryTree([...values].sort(compareDirectoryNames), value => value);
  // Native select elements support a single optgroup level, so retain deeper prefixes.
  const option = (value, label) => `<option value="${escape(value)}"${value===selected?' selected':''}>${escape(label)}</option>`;
  const collect = (node, prefix = '') => [
    ...[...node.folders].map(([name,branch]) => collect(branch,prefix + name + '/')),
    ...node.items.map(({item,name}) => option(item,prefix + name)),
  ].join('');
  return [...tree.folders].map(([name,node]) =>
    `<optgroup label="${escape(name + '/')}">${collect(node)}</optgroup>`).join('') +
    tree.items.map(({item,name}) => option(item,name)).join('');
}
