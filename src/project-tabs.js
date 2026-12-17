export function createProjectTabs(strip, {state, projects, icon, iconBtn, esc, closeMenu, saveProjects}) {
  const dragThreshold = 5;
  const verticalTolerance = 28;
  const scrollEdge = 32;
  const scrollStep = 14;
  const midpoint = 0.5;
  const canDrop = ({bounds, y}) => y >= bounds.top - verticalTolerance && y <= bounds.bottom + verticalTolerance;
  let drag;
  let deferred = false;
  let suppressClick = false;

  function render() {
    if (drag) {
      deferred = true;
      return;
    }
    deferred = false;
    const byId = new Map(projects.map(project => [project.id, project]));
    strip.innerHTML = state.openProjects.map(id => {
      const project = byId.get(id);
      const current = id === state.project;
      const count = project.repo.changes.length;
      return `<div class="project-tab ${current ? 'current' : ''}" data-tab-id="${esc(id)}">
        <button type="button" class="project-tab-select" role="tab" id="project-${esc(id)}" aria-selected="${current}"
          aria-controls="workspace" tabindex="${current ? 0 : -1}" data-action="project:${esc(id)}" title="${esc(project.path)}"
          aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight">
          ${icon(project.icon, 'sm')}<span class="ellipsis">${esc(project.name)}</span>${count ? `<span class="badge" aria-label="${count} changed files">${count}</span>` : ''}
        </button>${state.openProjects.length > 1 ? iconBtn('close-project:' + id, 'close', 'Close ' + project.name) : ''}
      </div>`;
    }).join('');
  }

  function reorder(id, index) {
    const order = state.openProjects.slice();
    const from = order.indexOf(id);
    if (from < 0 || from === index || index < 0 || index >= order.length) return;
    order.splice(from, 1);
    order.splice(index, 0, id);
    state.openProjects = order;
    saveProjects(true);
  }

  function preview() {
    const {bounds, tabs, from, x, startX, scroll, width, gap} = drag;
    const valid = canDrop(drag);
    const offset = strip.scrollLeft - scroll;
    const pointer = Math.round(x + offset);
    let to = from;
    if (valid) {
      while (to > 0 && pointer <= tabs[to - 1].tabCenter) to--;
      while (to < tabs.length - 1 && pointer >= tabs[to + 1].labelCenter) to++;
    }
    const left = tabs[from].left;
    const delta = Math.max(tabs[0].left - left, Math.min(tabs.at(-1).right - width - left, x - startX + offset));
    tabs[from].node.style.transform = `translateX(${valid ? delta : 0}px)`;
    if (to !== drag.to) {
      const shift = width + gap;
      tabs.forEach(({node}, index) => {
        if (index === from) return;
        const move = index >= to && index < from ? shift : index <= to && index > from ? -shift : 0;
        node.style.transform = move ? `translateX(${move}px)` : '';
      });
      const slot = to > from ? tabs[to].right - width : tabs[to].left;
      strip.style.setProperty('--slot-left', (slot - bounds.left + scroll) + 'px');
      drag.to = to;
    }
    if (!valid || drag.frame) return;
    const edge = Math.min(scrollEdge, bounds.width * midpoint);
    const distance = Math.min(0, x - bounds.left - edge) + Math.max(0, x - bounds.right + edge);
    if (!distance) return;
    drag.frame = requestAnimationFrame(() => {
      drag.frame = 0;
      const previous = strip.scrollLeft;
      strip.scrollLeft += Math.sign(distance) * Math.min(scrollStep, Math.ceil(Math.abs(distance)));
      if (strip.scrollLeft !== previous) preview();
    });
  }

  function move(event) {
    if (drag?.pointer !== event.pointerId) return;
    if (event.type === 'pointermove' && !event.buttons && event.isTrusted) {
      finish(false);
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.tabs) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < dragThreshold) return;
      closeMenu();
      // Capture the unshifted positions once. Animated neighbours never change the drop thresholds.
      drag.bounds = strip.getBoundingClientRect();
      drag.tabs = Array.from(strip.children, node => {
        const {left, right} = node.getBoundingClientRect();
        const label = node.querySelector('.project-tab-select').getBoundingClientRect();
        return {node, left, right, tabCenter: Math.round((left + right) * midpoint),
          labelCenter: Math.round(label.left + label.width * midpoint)};
      });
      const source = drag.tabs[drag.from];
      drag.width = source.right - source.left;
      drag.gap = drag.tabs[1].left - drag.tabs[0].right;
      strip.style.setProperty('--slot-width', drag.width + 'px');
      strip.classList.add('is-sorting');
      source.node.classList.add('is-dragged');
    }
    event.preventDefault();
    preview();
  }

  function finish(commit) {
    const current = drag;
    if (!current) return;
    drag = undefined;
    const {button, pointer, tabs, order, from, to, scroll, frame} = current;
    current.events.abort();
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
    if (!tabs) {
      if (deferred) setTimeout(() => { if (deferred) render(); });
      return;
    }
    suppressClick = true;
    cancelAnimationFrame(frame);
    const unchanged = order.length === state.openProjects.length && order.every((id, i) => id === state.openProjects[i]);
    const keep = commit && unchanged && canDrop(current);
    const position = keep ? strip.scrollLeft : scroll;
    const focused = strip.contains(document.activeElement) && document.activeElement.id;
    strip.classList.remove('is-sorting');
    strip.style.removeProperty('--slot-left');
    strip.style.removeProperty('--slot-width');
    if (keep) reorder(order[from], to);
    render();
    strip.scrollLeft = position;
    if (focused) document.getElementById(focused)?.focus({preventScroll:true});
  }

  strip.addEventListener('pointerdown', event => {
    const button = event.target.closest('.project-tab-select');
    if (!button || event.button !== 0 || !event.isPrimary || drag || state.openProjects.length <= 1) return;
    const order = state.openProjects.slice();
    const from = order.indexOf(button.closest('.project-tab').dataset.tabId);
    if (from < 0) return;
    const events = new AbortController();
    const options = {signal: events.signal};
    drag = {button, pointer:event.pointerId, order, from, startX:event.clientX, startY:event.clientY,
      scroll:strip.scrollLeft, frame:0, events};
    document.addEventListener('pointermove', move, options);
    document.addEventListener('pointerup', release => {
      if (release.pointerId !== drag.pointer) return;
      move(release);
      finish(true);
    }, options);
    for (const type of ['lostpointercapture', 'pointercancel']) {
      document.addEventListener(type, cancel => {
        if (cancel.pointerId === drag.pointer) finish(false);
      }, options);
    }
    if (event.isTrusted) button.setPointerCapture(event.pointerId);
  });
  window.addEventListener('blur', () => finish(false));
  window.addEventListener('resize', () => finish(false));
  document.addEventListener('keydown', event => {
    if (drag && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  }, true);
  // A pointer release can synthesize a click on a different label or its close button.
  document.addEventListener('pointerdown', () => { suppressClick = false; }, true);
  document.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  strip.addEventListener('keydown', event => {
    const button = event.target.closest('.project-tab-select');
    if (!button || drag || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const id = button.closest('.project-tab').dataset.tabId;
    reorder(id, state.openProjects.indexOf(id) + (event.key === 'ArrowLeft' ? -1 : 1));
    render();
    document.getElementById(button.id).focus();
  });

  return {render, get dragging() { return Boolean(drag); }};
}
