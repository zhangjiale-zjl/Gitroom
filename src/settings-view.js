/**
 * @param {{
 *   theme: import('./theme').ThemeMode,
 *   saveTheme: (mode: import('./theme').ThemeMode) => Promise<void> | void,
 *   closePreferences: import('./native').ClosePreferences,
 *   saveClose: (choice: import('./native').ClosePreferences) => Promise<void> | void,
 *   dismiss?: () => Promise<void>, sample?: boolean
 * }} options
 */
export function openSettingsDialog({theme, saveTheme, closePreferences, saveClose, dismiss, sample = false}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'settings-dialog';
  dialog.className = 'dialog settings-dialog';
  dialog.setAttribute('aria-labelledby', 'settings-title');

  const pages = [
    {id:'appearance', name:'Appearance', keywords:'theme system light dark color scheme'},
    {id:'system', name:'System Settings', keywords:'window close exit quit tray background ask default'}
  ];
  dialog.innerHTML = `<header class="settings-head">
    <h2 id="settings-title">Settings</h2>
    <button type="button" class="icon-btn" data-dismiss title="Close settings" aria-label="Close settings">×</button>
  </header>
  <div class="settings-layout">
    <nav class="settings-nav" aria-label="Settings categories">
      <label class="settings-search">
        <svg class="icon sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>
        <input type="search" aria-label="Find setting" placeholder="Find setting…" autocomplete="off">
      </label>
      <button type="button" class="settings-group" aria-expanded="true" aria-controls="settings-pages">
        <svg class="icon xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>Appearance &amp; Behavior
      </button>
      <ul id="settings-pages">${pages.map(({id,name}) =>
        `<li><button type="button" data-page="${id}" aria-controls="settings-${id}">${name}</button></li>`).join('')}</ul>
      <p class="settings-empty" role="status" hidden>No matching settings</p>
    </nav>
    <section class="settings-content" aria-labelledby="settings-heading">
      <div class="settings-path">Appearance &amp; Behavior <span aria-hidden="true">›</span> <h3 id="settings-heading">Appearance</h3></div>
      <fieldset id="settings-appearance" class="settings-page"><legend>Theme</legend>
        <div class="settings-themes">${['System','Light','Dark'].map(label => {
          const mode = label.toLowerCase();
          return `<label class="settings-theme"><span class="theme-sample sample-${mode}" aria-hidden="true"><i></i></span>
            <span><input type="radio" name="theme" value="${mode}">${label}</span></label>`;
        }).join('')}</div>
        <p class="settings-hint">System follows your device’s color scheme.</p>
      </fieldset>
      <fieldset id="settings-system" class="settings-page" hidden><legend>Window close behavior</legend>
        <label class="settings-radio"><input type="radio" name="close-action" value="background">
          <span>Run in background</span></label>
        <label class="settings-radio"><input type="radio" name="close-action" value="quit"><span>Quit Gitroom</span></label>
        <label class="settings-remember"><input type="checkbox" name="remember">Use this choice by default</label>
        <p class="settings-hint">Clear to ask each time you close the window.</p>
        ${sample ? '<p class="settings-hint">Sample mode stores this desktop preference in this browser.</p>' : ''}
      </fieldset>
    </section>
  </div>
  <p class="settings-error form-error" role="alert" hidden></p>
  <footer class="dialog-foot settings-foot">
    <button type="button" class="btn primary" data-ok>OK</button>
    <button type="button" class="btn" data-dismiss>Cancel</button>
    <button type="button" class="btn" data-apply disabled>Apply</button>
  </footer>`;

  const find = selector => dialog.querySelector(selector);
  const group = find('.settings-group'), list = find('#settings-pages'), search = find('input[type=search]');
  const remember = find('[name=remember]'), error = find('.settings-error');
  let page = 'appearance', expanded = true, busy = false;
  find(`[name=theme][value="${theme}"]`).checked = true;
  find(`[name=close-action][value="${closePreferences.action}"]`).checked = true;
  remember.checked = closePreferences.remember;

  function showPage() {
    const query = search.value.trim().toLowerCase();
    const matches = pages.filter(item => ('appearance & behavior ' + item.name.toLowerCase() + ' ' + item.keywords).includes(query));
    const selected = matches.find(item => item.id === page) || matches[0];
    if (selected) page = selected.id;
    group.hidden = !selected;
    group.setAttribute('aria-expanded', String(expanded));
    list.hidden = !expanded;
    find('.settings-empty').hidden = Boolean(selected);
    find('.settings-content').hidden = !selected;
    if (selected) find('#settings-heading').textContent = selected.name;
    for (const item of pages) {
      const button = find(`[data-page="${item.id}"]`);
      button.parentElement.hidden = !matches.includes(item);
      if (item === selected) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
      find('#settings-' + item.id).hidden = item !== selected;
    }
  }

  const nextTheme = () => find('[name=theme]:checked').value;
  const nextAction = () => find('[name=close-action]:checked').value;
  const closeChanged = () => nextAction() !== closePreferences.action || remember.checked !== closePreferences.remember;
  function updateButtons() {
    find('.settings-layout').inert = busy;
    for (const button of dialog.querySelectorAll('[data-ok],[data-dismiss]')) button.disabled = busy;
    find('[data-apply]').disabled = busy || (nextTheme() === theme && !closeChanged());
  }
  function remove() {
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  async function finish(save, leave) {
    if (busy) return;
    busy = true;
    updateButtons();
    error.hidden = true;
    const saved = [];
    try {
      if (save && nextTheme() !== theme) {
        const mode = nextTheme();
        await saveTheme(mode);
        theme = mode;
        saved.push('Theme');
      }
      if (save && closeChanged()) {
        const choice = {action:nextAction(), remember:remember.checked};
        await saveClose(choice);
        closePreferences = choice;
        saved.push('Window close behavior');
      }
      if (leave) { await dismiss?.(); remove(); }
    } catch (cause) {
      error.textContent = (saved.length ? saved.join(' and ') + ' saved. ' : '') + String(cause);
      error.hidden = false;
    } finally {
      busy = false;
      if (dialog.open) {
        updateButtons();
        if (!leave && error.hidden) find('[aria-current=page]')?.focus();
      }
    }
  }
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    if (button === group) { expanded = !expanded; showPage(); }
    else if (button.dataset.page) { page = button.dataset.page; showPage(); button.focus(); }
    else if (button.hasAttribute('data-apply')) void finish(true, false);
    else if (button.hasAttribute('data-ok')) void finish(true, true);
    else if (button.hasAttribute('data-dismiss')) void finish(false, true);
  });
  search.addEventListener('input', () => { expanded = true; showPage(); });
  search.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'Enter') {
      event.preventDefault(); expanded = true; showPage(); find('[aria-current=page]')?.focus();
    }
  });
  find('.settings-nav').addEventListener('keydown', event => {
    const button = event.target.closest('button');
    if (!button || !['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') {
      if (button === group) { expanded = false; showPage(); }
      group.focus();
    } else if (event.key === 'ArrowRight') {
      expanded = true; showPage(); find('[aria-current=page]')?.focus();
    } else {
      const items = [group, ...list.querySelectorAll('li:not([hidden]) button')].filter(item => item.getClientRects().length);
      const next = items[items.indexOf(button) + (event.key === 'ArrowDown' ? 1 : -1)];
      if (next?.dataset.page) { page = next.dataset.page; showPage(); }
      next?.focus();
    }
  });
  dialog.addEventListener('change', updateButtons);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { event.preventDefault(); void finish(false, true); });
  showPage();
  document.body.append(dialog);
  dialog.showModal();
  find('[aria-current=page]').focus();
  return remove;
}

export function openSampleSettings(theme, historyKey, applyTheme) {
  const closeKey = 'gitroom-prototype:window-close';
  let closePreferences = {action:'background', remember:false};
  try {
    const saved = JSON.parse(localStorage.getItem(closeKey));
    if (saved && ['background','quit'].includes(saved.action) && typeof saved.remember === 'boolean') closePreferences = saved;
  } catch { /* A fresh or unavailable browser profile starts by asking on close. */ }
  return openSettingsDialog({
    theme, closePreferences, sample:true,
    saveTheme(mode) {
      const history = JSON.parse(localStorage.getItem(historyKey)) || {};
      localStorage.setItem(historyKey, JSON.stringify({...history,theme:mode}));
      applyTheme(mode);
    },
    saveClose(choice) { localStorage.setItem(closeKey, JSON.stringify(choice)); }
  });
}
