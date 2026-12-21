const maxFinishedTasks = 24;
const millisecondsPerSecond = 1000;
const secondsPerMinute = 60;

function taskDuration(milliseconds) {
  const seconds = Math.floor(milliseconds / millisecondsPerSecond);
  if (!seconds) return '<1s';
  if (seconds < secondsPerMinute) return `${seconds}s`;
  return `${Math.floor(seconds / secondsPerMinute)}m ${seconds % secondsPerMinute}s`;
}

// A percentage describes a single Git phase. Never infer progress from elapsed time.
export function parseTaskProgress(text) {
  const pattern = /(?:^|[\r\n])(?:remote: )?([^%:\r\n]{1,60}):\s*(100|\d{1,2})%\s*\(\d+\/\d+\)/g;
  let current;
  for (const match of text.matchAll(pattern)) current = {phase:match[1].trim(), percent:Number(match[2])};
  return current;
}

export function createTaskNotifications(icon, esc, openTask) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'notifications-toggle';
  button.dataset.action = 'notifications';
  button.setAttribute('aria-controls', 'notifications');
  button.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('section');
  panel.id = 'notifications';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'notifications-title');
  panel.innerHTML = `
    <header>
      ${icon('bell', 'sm')}<strong id="notifications-title">Notifications</strong>
      <span class="spacer"></span>
      <button type="button" class="btn" id="clear-finished">Clear finished</button>
      <button type="button" class="icon-btn" aria-label="Collapse notifications" title="Collapse notifications">
        ${icon('close', 'sm')}
      </button>
    </header>
    <div class="task-totals" aria-live="polite"></div>
    <div class="task-list" role="list" aria-label="Git tasks"></div>
    <footer><button type="button" class="btn">${icon('console','sm')}Open console</button></footer>`;
  const totals = panel.querySelector('.task-totals');
  panel.querySelector('footer button').onclick = () => {show(false);openTask();};
  const list = panel.querySelector('.task-list');
  const clear = panel.querySelector('#clear-finished');
  const collapse = panel.querySelector('.icon-btn');
  const announcement = document.createElement('span');
  announcement.className = 'task-announcement';
  announcement.setAttribute('role', 'status');
  document.body.append(panel, announcement);

  const pending = new Set();
  const finished = [];
  let timer;
  let unread = 0;

  function updateStatus() {
    const count = pending.size;
    const latest = finished[0];
    const summary = count ? `${count} ${count === 1 ? 'task' : 'tasks'} in progress` : 'Notifications';
    const badge = unread ? `<span class="badge">${unread}</span>` : '';
    button.classList.toggle('has-failure', unread > 0 && finished.slice(0, unread).some(item => item.error));
    button.title = latest && !count ? `${latest.label} · ${latest.project} · ${latest.status}` : 'Notifications';
    const accessibleLabel = count ? `Notifications, ${summary}` : 'Notifications';
    button.setAttribute('aria-label', unread ? `${accessibleLabel}, ${unread} unread` : accessibleLabel);
    button.innerHTML = `${icon('bell', 'sm')}<span class="task-summary ellipsis">${esc(summary)}</span>
      ${count ? '<span class="task-progress" aria-hidden="true"></span>' : ''}${badge}`;
    clear.disabled = !finished.length;
    const failed = finished.filter(item => item.error).length;
    totals.textContent = count+' active · '+(finished.length-failed)+' completed · '+failed+' failed';
  }

  function updateElapsed() {
    const now = performance.now();
    for (const task of pending) task.elapsed.textContent = taskDuration(now - task.started);
  }

  function show(open, focus = false) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.style.top = document.querySelector('.navigation').getBoundingClientRect().bottom+'px';
      unread = 0;
      list.scrollTop = 0;
      updateStatus();
    }
    if (focus) (open ? collapse : button).focus({preventScroll: true});
  }

  function renderTask(task) {
    const running = task.status === 'Running';
    const glyph = pending.has(task) ? 'history' : task.error ? 'info' : 'check';
    task.row.dataset.status = task.status.toLowerCase();
    task.row.innerHTML = `
      ${icon(glyph)}
      <div class="task-body">
        <div class="task-heading"><strong>${esc(task.label)}</strong><span class="task-state">${task.status}</span></div>
        <div class="task-target"><span>${esc(task.project)}</span> · <code>${esc(task.detail)}</code></div>
        ${running ? `<div class="task-progress" role="progressbar" aria-label="${esc(task.label)}"></div>` : ''}
        ${task.error ? `<div class="task-error">${esc(task.error)}</div>` : ''}
      </div>`;
    task.row.querySelector('.task-heading').append(task.elapsed);
    if(running) {
      task.progress = task.row.querySelector('[role=progressbar]');
      task.caption = document.createElement('div');
      task.caption.className = 'task-caption';
      task.progress.before(task.caption);
    }
    if(task.origin) {
      const tools = document.createElement('div');
      tools.className = 'task-tools';
      const add = (label, inspect) => {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'btn';
        action.textContent = label;
        action.onclick = () => {show(false);openTask(task,inspect);};
        tools.append(action);
      };
      if(task.error && task.inspect) add('Inspect files',true);
      add('View log',false);
      task.row.querySelector('.task-body').append(tools);
    }
    announcement.textContent = `${task.label} · ${task.project} · ${task.status}`;
  }

  function start(label, project, detail, { queued = false, expand = false, origin, sessionId, inspect } = {}) {
    const task = {
      label, project, detail, origin, sessionId, inspect, status: queued ? 'Queued' : 'Running', started: performance.now(),
      row: document.createElement('div'), elapsed: document.createElement('span'),
    };
    task.row.className = 'task-row';
    task.row.setAttribute('role', 'listitem');
    task.elapsed.className = 'task-elapsed';
    pending.add(task);
    if (queued) list.insertBefore(task.row, finished[0]?.row ?? null);
    else list.prepend(task.row);
    renderTask(task);
    updateElapsed();
    timer ??= setInterval(updateElapsed, millisecondsPerSecond);
    if (expand) show(true);
    else updateStatus();

    function finish(error) {
      if (!pending.delete(task)) return;
      if (!pending.size) {
        clearInterval(timer);
        timer = undefined;
      }
      task.error = error;
      task.status = error ? 'Failed' : 'Completed';
      task.elapsed.textContent = taskDuration(performance.now() - task.started);
      renderTask(task);
      list.insertBefore(task.row, finished[0]?.row ?? null);
      finished.unshift(task);
      if (finished.length > maxFinishedTasks) finished.pop().row.remove();
      if (panel.hidden) unread = Math.min(unread + 1, finished.length);
      updateStatus();
    }

    return {
      progress(text) {
        const current = parseTaskProgress(text);
        if(!current || !pending.has(task) || !task.progress) return;
        const {phase,percent} = current;
        const description = phase + ' · ' + percent + '%';
        if(task.caption.textContent === description) return;
        task.caption.textContent = description;
        task.progress.setAttribute('aria-valuenow',String(percent));
        task.progress.setAttribute('aria-valuetext',description);
        task.progress.style.setProperty('--phase-progress',percent+'%');
      },
      running() {
        task.status = 'Running';
        list.prepend(task.row);
        renderTask(task);
      },
      complete: () => finish(''),
      fail: error => finish(String(error) || 'Git operation failed'),
    };
  }

  clear.addEventListener('click', () => {
    for (const task of finished.splice(0)) task.row.remove();
    updateStatus();
    collapse.focus({preventScroll: true});
  });
  collapse.addEventListener('click', () => show(false, true));
  document.addEventListener('pointerdown', event => {
    if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) show(false);
  });
  updateStatus();
  return {
    button, start,
    toggle() { show(panel.hidden, true); },
    dismiss() {
      if (panel.hidden) return false;
      show(false, panel.contains(document.activeElement));
      return true;
    },
  };
}
