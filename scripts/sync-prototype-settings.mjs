import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('../Gitroom.html', import.meta.url);
const original = await readFile(file, 'utf8');
const newline = original.includes('\r\n') ? '\r\n' : '\n';
let html = original.replaceAll('\r\n', '\n');
for (const [source, start, end] of [
  ['settings.css', '/* Shared Settings styles */', '/* End shared Settings styles */'],
  ['settings-view.js', '// Shared Settings view', '// End shared Settings view'],
  ['directory-tree.js', '// Shared directory tree', '// End shared directory tree'],
  ['commit-graph.js', '// Shared commit graph', '// End shared commit graph'],
  ['log-preferences.js', '// Shared Log preferences', '// End shared Log preferences'],
  ['task-notifications.css', '/* Shared task styles */', '/* End shared task styles */'],
  ['task-notifications.js', '// Shared task notifications', '// End shared task notifications'],
  ['recent-projects.css', '/* Shared recent projects styles */', '/* End shared recent projects styles */'],
  ['recent-projects.js', '// Shared recent projects menu', '// End shared recent projects menu'],
  ['project-tabs.css', '/* Shared project tab styles */', '/* End shared project tab styles */'],
  ['project-tabs.js', '// Shared project tabs', '// End shared project tabs'],
]) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error('Missing standalone section for ' + source);
  const content = await readFile(new URL('../src/' + source, import.meta.url), 'utf8');
  html = html.slice(0, from + start.length) + '\n' +
    content.replaceAll('\r\n', '\n').replace(/^export function /gm, 'function ').trimEnd() + '\n' + html.slice(to);
}
html = html.replaceAll('\n', newline);
if (html !== original) await writeFile(file, html);
