export function recentProjectsMenu(items, historyIcon, arrowIcon) {
  return `<div class="recent-projects-group" role="none">
    <button type="button" class="pop-item recent-projects-trigger" id="recent-projects-trigger" role="menuitem"
      aria-haspopup="menu" aria-expanded="false" aria-controls="recent-projects-submenu">
      ${historyIcon}<span>Recent projects</span><span class="submenu-arrow">${arrowIcon}</span>
    </button>
    <div class="popover project-menu recent-projects-submenu" id="recent-projects-submenu" role="menu"
      aria-labelledby="recent-projects-trigger" hidden>${items}</div>
  </div>`;
}

export function attachRecentProjectsMenu(menu) {
  const trigger = menu.querySelector('#recent-projects-trigger');
  const panel = menu.querySelector('#recent-projects-submenu');
  const group = trigger.parentElement;
  const lifetime = new AbortController();
  const options = {signal:lifetime.signal};
  const hoverExitDelay = 180;
  const menuMargin = 6;
  const borderOverlap = 1;
  const preferredWidth = 350;
  const minimumSideWidth = 176;
  let hoverTimer;

  function cancelHide() {
    clearTimeout(hoverTimer);
  }

  function hide(restoreFocus = false) {
    cancelHide();
    if (panel.hidden) return;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({preventScroll:true});
  }

  function position() {
    if (panel.hidden) return;
    const bounds = menu.getBoundingClientRect();
    const leftSpace = bounds.left - menuMargin + borderOverlap;
    const rightSpace = innerWidth - bounds.right - menuMargin + borderOverlap;
    const onRight = rightSpace >= preferredWidth || rightSpace >= leftSpace;
    const width = Math.min(preferredWidth, onRight ? rightSpace : leftSpace);
    const inline = width < minimumSideWidth;
    panel.classList.toggle('submenu-inline', inline);
    if (inline) {
      panel.removeAttribute('style');
      return;
    }
    panel.style.width = `${width}px`;
    const left = onRight ? bounds.right - borderOverlap : bounds.left + borderOverlap - width;
    const top = Math.max(menuMargin, Math.min(trigger.getBoundingClientRect().top, innerHeight - panel.offsetHeight - menuMargin));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  function show(focus = false) {
    cancelHide();
    if (panel.hidden) {
      panel.hidden = false;
      panel.scrollTop = 0;
      trigger.setAttribute('aria-expanded', 'true');
    }
    position();
    if (focus) panel.querySelector('button:not(:disabled)')?.focus();
  }

  group.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') show();
  }, options);
  group.addEventListener('pointerleave', () => {
    cancelHide();
    hoverTimer = setTimeout(() => {
      if (!panel.contains(document.activeElement)) hide();
    }, hoverExitDelay);
  }, options);
  trigger.addEventListener('click', () => show(true), options);
  menu.addEventListener('scroll', position, options);
  menu.addEventListener('focusin', event => {
    if (!group.contains(event.target)) hide();
  }, options);

  menu.addEventListener('keydown', event => {
    const { key, target } = event;
    const childFocused = panel.contains(target);
    if (key === 'ArrowRight' && target === trigger) {
      event.preventDefault();
      event.stopPropagation();
      show(true);
      return;
    }
    if (!panel.hidden && (key === 'Escape' || (key === 'ArrowLeft' && (childFocused || target === trigger)))) {
      event.preventDefault();
      event.stopPropagation();
      hide(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const items = [...menu.querySelectorAll('button[role=menuitem]:not(:disabled)')]
      .filter(item => childFocused === panel.contains(item));
    if (!items.length) return;
    event.preventDefault();
    event.stopPropagation();
    if (!childFocused) hide();
    if (key === 'Home') items[0].focus();
    else if (key === 'End') items.at(-1).focus();
    else {
      const next = items.indexOf(target) + (key === 'ArrowDown' ? 1 : -1);
      items[(next + items.length) % items.length].focus();
    }
  }, options);

  return {position, dispose() {hide(); lifetime.abort();}};
}
