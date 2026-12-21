import { directoryLineTotals, directoryTree, orderedDirectories } from './directory-tree';

const rowHeight = 30;
const rowsPerPage = 24;
const pageHeight = rowHeight * rowsPerPage;

// The complete file order and directory totals stay independent of mounted pages.
export function changeRows(files, {groupFiles, collapsed, fileTotals}) {
  if (!groupFiles) return files.map(entry => ({entry, depth:0}));
  const tree = directoryTree(files, entry => entry.item[1]);
  const totals = directoryLineTotals(tree, fileTotals);
  const closed = new Set(collapsed);
  const rows = [];
  function visit(node, depth) {
    for (const [label, child] of orderedDirectories(node)) {
      let folder = child, name = label;
      // A closed ancestor remains a separate target until the user opens it.
      while (!closed.has(folder.path) && !folder.items.length && folder.folders.size === 1) {
        const [segment, next] = folder.folders.entries().next().value;
        name += '/' + segment;
        folder = next;
      }
      const {path} = folder;
      const expanded = !closed.has(path);
      rows.push({name, path, depth, expanded, totals:totals.get(path)});
      if (expanded) visit(folder, depth + 1);
    }
    for (const {item} of node.items) rows.push({entry:item, depth});
  }
  visit(tree, 0);
  return rows;
}

export class ChangeList extends HTMLElement {
  static minFiles = 200;
  #rows;
  #selected;
  #render;
  #viewport;
  #observer = new ResizeObserver(() => this.refresh());

  prepare(rows, renderRow) {
    this.#rows = rows;
    this.#render = row => renderRow(row, this.#selected);
    this.style.setProperty('--change-row-height', rowHeight + 'px');
    this.style.height = this.#rows.length * rowHeight + 'px';
  }

  connectedCallback() {
    this.#viewport = this.closest('.side-body');
    this.#viewport.addEventListener('scroll', this.refresh);
    this.#observer.observe(this.#viewport);
  }

  disconnectedCallback() {
    this.#viewport.removeEventListener('scroll', this.refresh);
    this.#observer.disconnect();
  }

  select(entry, reveal) {
    this.#selected = entry;
    const index = reveal && entry ? this.#rows.findIndex(row => row.entry === entry) : -1;
    if (index >= 0) {
      const bounds = this.#viewport.getBoundingClientRect();
      const top = this.getBoundingClientRect().top + index * rowHeight;
      const delta = top < bounds.top ? top - bounds.top : Math.max(0, top + rowHeight - bounds.bottom);
      if (delta) this.#viewport.scrollTop += delta;
    }
    this.refresh();
  }

  // Keep one extra page on each side and retain the focused button even after a long scroll.
  refresh = () => {
    if (!this.isConnected) return;
    const bounds = this.#viewport.getBoundingClientRect();
    const top = this.getBoundingClientRect().top;
    const first = Math.max(0, Math.floor((bounds.top - top) / pageHeight) - 1);
    const end = Math.min(Math.ceil(this.#rows.length / rowsPerPage), Math.ceil((bounds.bottom - top) / pageHeight) + 1);
    for (const page of [...this.children]) {
      if ((page.index < first || page.index >= end) && !page.contains(document.activeElement)) page.remove();
    }
    let next = this.firstElementChild;
    for (let index = first; index < end; index++) {
      while (next && next.index < index) next = next.nextElementSibling;
      if (next?.index === index) continue;
      const page = document.createElement('div');
      page.index = index;
      page.style.top = index * pageHeight + 'px';
      const start = index * rowsPerPage;
      page.innerHTML = this.#rows.slice(start, start + rowsPerPage).map(this.#render).join('');
      this.insertBefore(page, next);
    }
  };
}

customElements.define('gitroom-change-list', ChangeList);
