import { native } from './native';
import './annotate.css';

const rowHeight = 24;
const overscan = 12;
const shortHash = 8;
const millisPerSecond = 1000;
const middle = 0.5;
const maxInitials = 2;
const maxHighlightLength = 4096;
const colors = ['green', 'amber', 'violet', 'teal', 'rose', 'blue', 'copper'];
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function annotateFile(target, { project, current, modal, owner, icon, esc, highlight, loadPage, selectCommit }) {
  const button = (action, label, glyph, disabled = false) =>
    `<button type="button" class="btn" data-annotate="${action}"${disabled ? ' disabled' : ''}>${icon(glyph,'sm')}${label}</button>`;
  const content = `<div id="annotate-view" style="--annotation-height:${rowHeight}px">
    <div class="annotation-tools">${button('back','Back','left',true)}
      <code class="annotation-path ellipsis"></code><span class="spacer"></span><code class="annotation-rev"></code>
    </div>
    <div class="annotation-body"></div>
    <footer class="annotation-tools">${button('close','Back to Log','history')}
      <span class="annotation-status" role="status"></span><span class="spacer"></span>
      ${button('previous','Previous revision','undo',true)}
    </footer></div>`;
  modal('Annotate', 'user', content, '', owner);
  const root = owner.getElementById('annotate-view');
  const dialog = root.closest('dialog');
  const body = root.querySelector('.annotation-body');
  const control = key => root.querySelector(`[data-annotate="${key}"]`);
  const status = root.querySelector('.annotation-status');
  const stack = [];
  let active, observation, pending;
  const live = () => dialog.open && root.isConnected && current() === project;
  const clear = () => {
    observation?.disconnect();
    pending = active = observation = null;
    body.replaceChildren();
    control('previous').disabled = true;
  };
  dialog.addEventListener('close', () => {
    clear();
    root.remove();
  }, { once: true });

  function load(source) {
    clear();
    pending = source;
    const path = root.querySelector('.annotation-path');
    path.title = path.textContent = source.path;
    const hash = root.querySelector('.annotation-rev');
    hash.title = source.revision;
    hash.textContent = source.revision.slice(0, shortHash);
    control('back').disabled = !stack.length;
    status.textContent = '';
    body.innerHTML = '<div class="empty" role="status">Reading line history…</div>';
    void native.annotate(project.id, source.revision, source.path).then(result => {
      if (!live() || source !== pending) return;
      if (!result.ranges.length) {
        body.innerHTML = '<div class="empty">This revision contains an empty file.</div>';
        return;
      }
      display(source, result);
    }, reason => {
      if (!live() || source !== pending) return;
      body.innerHTML = `<div class="empty" role="alert">${esc(String(reason))}</div>`;
    });
  }

  function display(source, { text, commits, ranges }) {
    const lines = text.split(/\r?\n/);
    if (!lines.at(-1)) lines.pop();
    const origins = new Array(lines.length);
    for (const range of ranges) origins.fill(range, range.start - 1, range.start - 1 + range.count);
    const revisions = Object.values(commits);
    revisions.forEach((commit, index) => { commit.color = colors[index % colors.length]; });
    body.innerHTML = `<div class="annotation-head"><span>Author &amp; commit</span><span>Source · ${lines.length} lines</span></div>
      <div class="annotation-code" role="listbox" aria-label="Annotated lines" tabindex="0">
        <div class="annotation-rows" style="height:${lines.length * rowHeight}px"></div>
      </div><div class="annotation-details"></div>`;
    const pane = body.querySelector('.annotation-code');
    const rows = body.querySelector('.annotation-rows');
    const details = body.querySelector('.annotation-details');
    let selected, start, end;

    function draw(force = false) {
      const first = Math.floor(pane.scrollTop / rowHeight);
      const nextStart = Math.max(0, first - overscan);
      const nextEnd = Math.min(lines.length, Math.ceil((pane.scrollTop + pane.clientHeight) / rowHeight) + overscan);
      if (!force && start === nextStart && end === nextEnd) return;
      start = nextStart;
      end = nextEnd;
      rows.style.paddingTop = start * rowHeight + 'px';
      const html = [];
      for (let i = start; i < end; i++) {
        const range = origins[i], { oid } = range, author = commits[oid];
        const currentLine = i === selected;
        const label = currentLine || i === first || i === range.start - 1;
        const info = label ? `<span class="ellipsis">${esc(author.author)}</span><code>${oid.slice(0, shortHash)}</code>` : '';
        const code = lines[i].length > maxHighlightLength ? esc(lines[i]) : highlight(lines[i]);
        html.push(`<div role="option" aria-selected="${currentLine}" id="annotation-line-${i + 1}" data-annotate-line="${i + 1}"
          class="annotation-line${oid === origins[selected].oid ? ' related' : ''}">
          <span class="annotation-origin" title="${esc(author.author + ' · ' + oid)}" style="--origin:var(--graph-${author.color})">${info}</span>
          <span class="annotation-number">${i + 1}</span><code class="annotation-text">${code}</code></div>`);
      }
      rows.innerHTML = html.join('');
      if (selected >= start && selected < end) pane.setAttribute('aria-activedescendant', 'annotation-line-' + (selected + 1));
      else pane.removeAttribute('aria-activedescendant');
    }

    function select(index, center = false) {
      selected = Math.min(lines.length - 1, Math.max(0, index));
      const range = origins[selected], commit = commits[range.oid];
      active = { source, range, line: selected + 1 };
      const top = selected * rowHeight;
      if (center) pane.scrollTop = top - pane.clientHeight * middle;
      else if (top < pane.scrollTop) pane.scrollTop = top;
      else if (top + rowHeight > pane.scrollTop + pane.clientHeight) pane.scrollTop = top + rowHeight - pane.clientHeight;
      draw(true);
      control('previous').disabled = !range.previous;
      control('previous').title = range.previous
        ? range.previous.path + ' · ' + range.previous.revision
        : 'This line has no earlier file revision.';
      const timestamp = new Date(commit.time * millisPerSecond);
      const date = Number.isNaN(timestamp.getTime()) ? '' : formatDate.format(timestamp);
      const initials = commit.author.split(/\s+/).map(name => name[0]).join('').slice(0, maxInitials);
      status.textContent = 'Line ' + active.line;
      details.innerHTML = `<span class="avatar">${esc(initials)}</span>
        <div class="annotation-source"><strong class="ellipsis" title="${esc(commit.summary)}">${esc(commit.summary)}</strong>
          <small class="ellipsis">${esc(commit.author)} · ${esc(date)} · <code title="${range.oid}">${range.oid.slice(0,shortHash)}</code></small></div>
        ${button('show','Show in Log','popout')}`;
    }

    pane.addEventListener('scroll', () => draw(), { passive: true });
    pane.addEventListener('click', event => {
      const line = event.target.closest('[data-annotate-line]');
      if (line && !owner.getSelection()?.toString()) select(Number(line.dataset.annotateLine) - 1);
    });
    pane.addEventListener('keydown', event => {
      const page = Math.max(1, Math.floor(pane.clientHeight / rowHeight) - 1);
      const destination = { ArrowDown: selected + 1, ArrowUp: selected - 1, Home: 0, End: lines.length - 1,
        PageDown: selected + page, PageUp: selected - page }[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      select(destination);
    });
    const firstChange = ranges.find(range => range.oid === source.revision);
    select((source.line ?? firstChange?.start ?? 1) - 1, true);
    observation = new ResizeObserver(() => draw());
    observation.observe(pane);
    pane.focus({ preventScroll: true });
  }

  async function showInLog(selection) {
    const hash = selection.range.oid, model = project.native;
    control('show').disabled = true;
    while (!project.repo.indices.has(hash) && model.more) {
      const offset = model.nextOffset;
      status.textContent = 'Loading earlier commits…';
      await loadPage();
      if (!live() || active !== selection) return;
      if (offset === model.nextOffset) break;
    }
    if (!project.repo.indices.has(hash)) {
      status.textContent = 'Commit unavailable in Log';
      control('show').disabled = false;
      return;
    }
    dialog.close();
    selectCommit(hash, true);
  }

  root.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.annotate;
    if (action === 'close') dialog.close();
    if (action === 'back' && stack.length) load(stack.pop());
    if (!active || !live()) return;
    if (action === 'show') void showInLog(active);
    if (action === 'previous' && active.range.previous) {
      const { source, line, range } = active;
      stack.push({ ...source, line });
      load({ ...range.previous, line: range.original + line - range.start });
    }
  });
  load(target);
}
