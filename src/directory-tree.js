const compareDirectoryNames = new Intl.Collator(undefined, {numeric:true}).compare;

export function directoryTree(items, pathFor) {
  const root = {folders:new Map(), items:[]};
  for (const item of items) {
    let node = root, path = '';
    const parts = pathFor(item).split('/');
    const name = parts.pop();
    for (const part of parts) {
      path += (path ? '/' : '') + part;
      if (!node.folders.has(part)) node.folders.set(part, {path, folders:new Map(), items:[], count:0});
      node = node.folders.get(part);
      node.count++;
    }
    node.items.push({item, name});
  }
  return root;
}

export function orderedDirectories(node) {
  return [...node.folders.entries()].sort(([a],[b]) => compareDirectoryNames(a,b));
}

export function directoryPaths(items, pathFor) {
  const paths = new Set();
  for (const item of items) {
    const path = pathFor(item);
    for (let slash = path.indexOf('/'); slash >= 0; slash = path.indexOf('/', slash + 1)) {
      paths.add(path.slice(0, slash));
    }
  }
  return [...paths];
}

export function renderDirectoryTree(node, folder, leaf, depth = 0) {
  return orderedDirectories(node).map(([name, branch]) => folder(name, branch.path, depth,
    () => renderDirectoryTree(branch, folder, leaf, depth + 1), branch.count)).join('') +
    node.items.map(({item,name}) => leaf(item,name,depth)).join('');
}

export function directoryLineTotals(tree, totalsFor) {
  const totals = new Map();
  function collect(node) {
    let added = 0, removed = 0, complete = true;
    function include(lines) {
      if (lines === null) {
        complete = false;
        return;
      }
      added += lines[0];
      removed += lines[1];
    }
    for (const {item} of node.items) include(totalsFor(item));
    for (const folder of node.folders.values()) include(collect(folder));
    const lines = complete ? [added, removed] : null;
    totals.set(node.path, lines);
    return lines;
  }
  for (const folder of tree.folders.values()) collect(folder);
  return totals;
}

export function directorySections(items, pathFor, leaf, escape, folderIcon, controls, stats) {
  const tree = directoryTree(items, pathFor);
  const totals = stats ? directoryLineTotals(tree, stats.read) : null;
  const content = renderDirectoryTree(tree, (name, path, depth, children) =>
    `<details class="path-details" open><summary${totals ? ' class="file-directory-summary"' : ''} title="${escape(path)}">${folderIcon}<span class="ellipsis">${escape(name)}</span>${totals ? stats.render(totals.get(path)) : ''}</summary>
      <div class="path-children">${children()}</div></details>`, leaf);
  return tree.folders.size
    ? `<div class="directory-sections">${controls('details-directories',{collapse:true})}${content}</div>`
    : content;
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
