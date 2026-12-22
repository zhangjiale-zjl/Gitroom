const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const net = require('node:net');

const args = process.argv.slice(2);
const interactive = args.includes('--interactive');
const exe = path.resolve(args.find(arg => arg !== '--interactive') || 'Gitroom.exe');
const isolatedDesktop = /^GitroomTest-[0-9a-f]{32}$/.test(process.env.GITROOM_TEST_DESKTOP || '');
if (process.platform === 'win32' && !interactive && !isolatedDesktop) {
  const runner = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned',
    '-File', path.join(__dirname, 'background-desktop.ps1'),
    '-Node', process.execPath, '-Suite', __filename, '-Executable', exe,
  ], { windowsHide: true, stdio: 'inherit' });
  if (runner.error) throw runner.error;
  process.exit(runner.status ?? 1);
}
if (process.platform === 'win32') {
  execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned',
    '-File', path.join(__dirname, 'windows-icon.ps1'), '-Executable', exe,
  ], { windowsHide: true, stdio: 'inherit' });
}
const base = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gitroom-acceptance-'));
// A real repository may legitimately share a name with a browser demo.
const repo = path.join(base, 'relay-engine');
const remote = path.join(base, 'local remote.git');
const appData = path.join(base, 'appdata');
const gitConfig = path.join(base, 'gitconfig');
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' };
delete gitEnv.GIT_AUTHOR_NAME;
delete gitEnv.GIT_AUTHOR_EMAIL;
delete gitEnv.GIT_AUTHOR_DATE;
fs.writeFileSync(gitConfig, '[user]\n\tname = Global QA\n\temail = global-qa@example.invalid\n\tuseConfigOnly = true\n');
fs.mkdirSync(repo, { recursive: true });
fs.mkdirSync(remote);
fs.mkdirSync(appData);
function git(folder, ...args) {
  return execFileSync('git', args, {
    cwd: folder,
    encoding: 'utf8',
    env: gitEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
git(repo, 'init', '-b', 'main');
git(repo, 'config', 'user.name', 'Gitroom QA');
git(repo, 'config', 'user.email', 'gitroom-qa@example.invalid');
git(repo, 'config', 'core.autocrlf', 'false');
git(repo, 'config', 'commit.gpgsign', 'false');
git(remote, 'init', '--bare', '-b', 'main');
const original = Array.from({ length: 44 }, (_, i) => 'line ' + (i + 1)).join('\n') + '\n';
const changed = original
  .replace('line 4\n', 'updated first hunk\n')
  .replace('line 35\n', 'updated second hunk\n');
fs.mkdirSync(path.join(repo, 'docs/deep'), {recursive: true});
fs.writeFileSync(path.join(repo, 'docs/notes.txt'), 'old note\nanchor\n');
fs.writeFileSync(path.join(repo, 'docs/deep/unchanged.txt'), 'unchanged after the baseline\n');
fs.writeFileSync(path.join(repo, 'gone.txt'), 'obsolete\nremoved\n');
fs.writeFileSync(path.join(repo, 'before.txt'), 'renamed without edits\n');
git(repo, 'add', '.');
git(repo, 'commit', '-m', 'File statistics baseline');
const statsBase = git(repo, 'rev-parse', 'HEAD').trim();
fs.writeFileSync(path.join(repo, 'docs/notes.txt'), 'new note\nsecond note\nanchor\n');
fs.unlinkSync(path.join(repo, 'gone.txt'));
fs.renameSync(path.join(repo, 'before.txt'), path.join(repo, 'renamed.txt'));
fs.writeFileSync(path.join(repo, 'image.bin'), Buffer.from([0, 1, 2]));
fs.writeFileSync(path.join(repo, 'engine file.txt'), original);
git(repo, 'add', '.');
git(repo, 'commit', '-m', 'Desktop fixture');
const statsHead = git(repo, 'rev-parse', 'HEAD').trim();
git(repo, 'remote', 'add', 'origin', pathToFileURL(remote).href);
git(repo, 'push', '-u', 'origin', 'main');
const localBranches = ['zulu', 'Alpha', 'docs/alpha', 'docs/sub/z', 'docs/zulu', 'perf/test',
  'topic/keep', 'topic/remove', 'linked-alias', 'kept-alias', 'spare-alias', 'other-upstream'];
const remoteBranches = ['zulu', 'Alpha', 'docs/alpha', 'docs/sub/z', 'perf/test',
  'topic/keep', 'topic/remove', 'other-upstream'];
for (const name of localBranches) git(repo, 'branch', '--no-track', name, 'HEAD');
git(repo, 'tag', 'release/stable/v1.0.0');
git(repo, 'push', 'origin', ...remoteBranches.map(name => 'HEAD:refs/heads/' + name));
for (const alias of ['linked-alias', 'kept-alias', 'spare-alias']) {
  git(repo, 'branch', '--set-upstream-to=origin/topic/remove', alias);
}
git(repo, 'branch', '--set-upstream-to=origin/main', 'other-upstream');
const branchChoiceWorktree = path.join(base, 'branch choice & 目录');
git(repo, 'worktree', 'add', branchChoiceWorktree, 'spare-alias');
const reverseWorktree = path.join(base, 'reverse choice & 目录');
git(repo, 'worktree', 'add', reverseWorktree, 'zulu');
fs.writeFileSync(path.join(repo, 'engine file.txt'), changed);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, label) {
  for (let count = 0; count < 130; count++) {
    const result = await fn();
    if (result) return result;
    await wait(95);
  }
  throw new Error('Timed out: ' + label);
}
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function run() {
  const port = await freePort();
  const child = spawn(exe, [], {
    env: {
      ...gitEnv,
      WEBVIEW2_USER_DATA_FOLDER: path.join(base, 'webview'),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
      GITROOM_DATA_DIR: appData,
      RUST_BACKTRACE: '1',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'protocol.file.allow',
      GIT_CONFIG_VALUE_0: 'always',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  child.on('error', (error) => {
    stderr += error.message;
  });
  const sockets = new Set();
  const exceptions = [];
  let diagnostics, passed = false;
  const targets = async () => (await fetch('http://127.0.0.1:' + port + '/json/list')).json();

  async function connect(target) {
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    sockets.add(socket);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let id = 0;
    const requests = new Map();
    socket.addEventListener('close', () => {
      sockets.delete(socket);
      for (const request of requests.values()) request.reject(Error('WebView2 target closed'));
      requests.clear();
    });
    socket.addEventListener('message', message => {
      const data = JSON.parse(message.data);
      if (data.method === 'Runtime.exceptionThrown')
        exceptions.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
      const entry = requests.get(data.id);
      if (!entry) return;
      requests.delete(data.id);
      if (data.error) entry.reject(Error(data.error.message));
      else entry.resolve(data.result);
    });
    function call(method, params = {}) {
      const request = ++id;
      return new Promise((resolve, reject) => {
        requests.set(request, { resolve, reject });
        socket.send(JSON.stringify({ id: request, method, params }));
      });
    }
    await call('Runtime.enable');
    async function evaluate(expression) {
      const response = await call('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
      if (response.exceptionDetails)
        throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
      return response.result.value;
    }
    function activate(selector) {
      return until(() => evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node || node.disabled || !node.getClientRects().length) return false;
        node.click();
        return true;
      })()`), selector);
    }
    async function pointerPosition(selector) {
      const point = await until(() => evaluate(`(async () => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node || node.disabled || !node.getClientRects().length) return null;
        node.scrollIntoView({block:'nearest',behavior:'instant'});
        const r = node.getBoundingClientRect();
        // Closing a dialog can restore the branch pane's scroll position on the next frame.
        if (node.matches('.tree-row')) {
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          if (node.getBoundingClientRect().y !== r.y ||
              !node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) return null;
        }
        return [r.x+r.width/2,r.y+r.height/2];
      })()`), selector);
      assert.ok(point, selector);
      return point;
    }
    function movePointer(x, y, buttons = 0) {
      return call('Input.dispatchMouseEvent', {type:'mouseMoved', x, y, button:'none', buttons});
    }
    async function click(selector, count = 1, modifiers = 0, button = 'left') {
      const [x, y] = await pointerPosition(selector);
      await movePointer(x, y);
      for (let clickCount = 1; clickCount <= count; clickCount++) {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await call('Input.dispatchMouseEvent', {
            type, x, y, button, clickCount, modifiers,
            buttons: type === 'mousePressed' ? (button === 'right' ? 2 : 1) : 0,
          });
        }
      }
    }
    const waitText = (selector, text) => until(() => evaluate(
      `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`,
    ), text);
    return {call,evaluate,activate,pointerPosition,movePointer,click,waitText};
  }

  try {
    const target = await until(async () => {
      if (child.exitCode !== null) throw new Error('App exited ' + child.exitCode + '\n' + stderr);
      try {
        const opened = await targets();
        return opened.find(tab => tab.type === 'page' && tab.url.includes('tauri.localhost') && !tab.url.includes('/diff-window.html'));
      } catch {
        return null;
      }
    }, 'WebView2 target');
    const main = await connect(target);
    const {call,evaluate,activate,pointerPosition,movePointer,click,waitText} = main;
    const prefs = path.join(appData, 'workspaces.json');
    const demoIds = ['relay', 'orbit', 'fjord'];
    const readPrefs = () => JSON.parse(fs.readFileSync(prefs, 'utf8')).state;
    const writePrefs = (state) => fs.writeFileSync(prefs, JSON.stringify({version: 1, state}));
    const legacy = {
      project: 'relay', open: demoIds, age: demoIds, pin: ['orbit'], theme: 'dark',
      custom: [{ id: 'custom-3', name: 'Sample registration', path: 'D:\\preview' }],
      nativeProjects: [], repositories: {relay: {}}, columnLayouts: {relay: {}},
    };
    async function reload() {
      const before = await evaluate('performance.timeOrigin');
      await call('Page.reload');
      await until(() => evaluate('performance.timeOrigin !== ' + before).catch(() => false), 'page reloaded');
    }
    async function checkLauncher() {
      await waitText('#launcher-title', 'Open a Git repository');
      assert.equal(await evaluate('document.querySelectorAll(".project-tab,.project-option,.commit-row").length'), 0);
      assert.doesNotMatch(await evaluate('document.body.innerText'), /relay-engine|orbit-dashboard|fjord-cli|Sample registration/);
    }
    await checkLauncher();
    if (interactive) await call('Page.bringToFront');
    else await call('Emulation.setFocusEmulationEnabled', { enabled: true });
    const closeDialog = '.window-close-dialog[open]';
    const closeFile = path.join(appData, 'window-close.json');
    const settings = '#settings-dialog[open]';
    const page = id => settings + ' [data-page="' + id + '"]';
    const option = value => settings + ' input[value="' + value + '"]';
    const settingsClosed = () => until(() => evaluate('!document.querySelector("#settings-dialog[open]")'), 'closed settings');
    const readClose = () => JSON.parse(fs.readFileSync(closeFile,'utf8'));

    async function verifySettingsWindow() {
      const header = `${settings} .settings-head`;
      const maximize = `${settings} [data-settings-maximize]`;
      const edge = direction => `${settings} [data-settings-resize="${direction}"]`;
      const bounds = () => evaluate(`(() => {
        const {x,y,width,height} = document.querySelector(${JSON.stringify(settings)}).getBoundingClientRect();
        return {x,y,width,height};
      })()`);
      const sizeDifference = (actual, target) => {
        for (const property of Object.keys(target)) {
          assert.ok(Math.abs(actual[property] - target[property]) <= 1,
            `${property} ${actual[property]} instead of ${target[property]}`);
        }
      };
      async function drag(selector, dx, dy) {
        const [x,y] = await pointerPosition(selector);
        await movePointer(x,y);
        await call('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', buttons:1, clickCount:1});
        await movePointer(x+dx,y+dy,1);
        await call('Input.dispatchMouseEvent', {type:'mouseReleased', x:x+dx, y:y+dy, button:'left', buttons:0, clickCount:1});
        return bounds();
      }
      const initial = await bounds();
      const shift = {x:50,y:35};
      const moved = await drag(header, shift.x, shift.y);
      sizeDifference(moved,{...initial,x:initial.x+shift.x,y:initial.y+shift.y});

      const growth = {width:80,height:60};
      const enlarged = await drag(edge('se'),growth.width,growth.height);
      sizeDifference(enlarged,{...moved,width:moved.width+growth.width,height:moved.height+growth.height});
      const reduction = {width:60,height:40};
      const reduced = await drag(edge('nw'),reduction.width,reduction.height);
      sizeDifference(reduced,{
        x:enlarged.x+reduction.width,y:enlarged.y+reduction.height,
        width:enlarged.width-reduction.width,height:enlarged.height-reduction.height
      });
      const requestedSmallWidth = 340, minimumWidth = 390;
      const compact = await drag(edge('e'),requestedSmallWidth-reduced.width,0);
      sizeDifference(compact,{...reduced,width:minimumWidth});
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".settings-themes")).gridTemplateColumns.split(" ").length'),1);

      await click(maximize);
      await until(() => evaluate('document.querySelector("[data-settings-maximize]").title === "Restore settings window"'), 'maximized settings');
      const viewport = await evaluate('({x:0,y:0,width:innerWidth,height:innerHeight})');
      sizeDifference(await bounds(),viewport);
      assert.equal(await evaluate('document.querySelector(".settings-resize").getClientRects().length'),0);
      await click(maximize);
      sizeDifference(await bounds(),compact);
      await click(header,2);
      sizeDifference(await bounds(),viewport);
      await click(header,2);
      sizeDifference(await bounds(),compact);

      const compactViewport = {width:460,height:400,deviceScaleFactor:1,mobile:false};
      await call('Emulation.setDeviceMetricsOverride', compactViewport);
      await until(() => evaluate(`(() => {
        const frame = document.querySelector(${JSON.stringify(settings)}).getBoundingClientRect();
        return innerWidth === ${compactViewport.width} && frame.left >= 0 && frame.top >= 0 &&
          frame.right <= innerWidth && frame.bottom <= innerHeight;
      })()`), 'settings fits the smaller app viewport');
      await call('Emulation.clearDeviceMetricsOverride');
      await until(async () => {
        const frame = await bounds();
        return Object.keys(compact).every(property => Math.abs(frame[property] - compact[property]) <= 1);
      }, 'restored settings geometry after the viewport grows');
      sizeDifference(await bounds(),compact);
      console.log('PASS Settings moves, resizes from edges and corners, adapts its layout, and restores its geometry');
    }

    await click('.launcher-settings');
    await waitText('#settings-heading', 'Appearance');
    await verifySettingsWindow();
    assert.equal(await evaluate('document.querySelector("#settings-dialog [name=theme]:checked").value'), 'system');
    assert.ok(await evaluate('document.querySelector("#settings-dialog [data-apply]").disabled'));
    await click(page('system'));
    assert.equal(await evaluate('document.querySelector("#settings-dialog [name=remember]").checked'), false);
    await click(option('quit'));
    await click(page('appearance'));
    await click(settings + ' [data-ok]');
    await settingsClosed();
    assert.deepEqual(JSON.parse(fs.readFileSync(closeFile, 'utf8')), {action:'quit',remember:false});
    await checkLauncher();

    // Even a WebView profile containing previously registered paths must not seed a new native profile.
    const browserOnly = {...legacy, project:'git-0000000000000001', nativeProjects:[
      {id:'git-0000000000000001', name:'Browser cache', path:repo},
    ]};
    await evaluate('localStorage.setItem("gitroom-prototype:projects",' + JSON.stringify(JSON.stringify(browserOnly)) + ')');
    await reload();
    await checkLauncher();
    assert.equal(fs.existsSync(prefs), false);

    writePrefs(legacy);
    await reload();
    await checkLauncher();
    await until(() => evaluate('document.documentElement.dataset.theme === "dark"'), 'preserved launcher theme');
    assert.deepEqual(readPrefs().open, []);
    assert.deepEqual(readPrefs().age, []);
    assert.deepEqual(readPrefs().pin, []);
    assert.equal(readPrefs().project, null);
    assert.ok(!('custom' in readPrefs()) && !('repositories' in readPrefs()));
    await click('.launcher-settings');
    await click(option('light'));
    await click(settings + ' [data-apply]');
    await until(() => evaluate('document.documentElement.dataset.theme === "light" && document.querySelector("#settings-dialog [data-apply]").disabled'), 'applied launcher theme');
    await click(option('dark'));
    await click(settings + ' footer [data-dismiss]');
    await settingsClosed();
    assert.equal(readPrefs().theme,'light');

    await click('.repository-launcher [aria-expanded]');
    const pathInput = '.repository-launcher input';
    async function enterPath(directory) {
      await evaluate('document.querySelector(' + JSON.stringify(pathInput) + ').select()');
      await call('Input.insertText', {text:directory});
      await click('.repository-launcher button[type=submit]');
    }
    await enterPath(path.join(base, 'does-not-exist'));
    await until(() => evaluate('Boolean(document.querySelector(".repository-launcher [role=alert]")?.textContent)'), 'invalid path feedback');
    assert.deepEqual(readPrefs().nativeProjects, []);
    await enterPath(repo);
    await waitText('#status', 'Local repository');
    await waitText('#log-rows', 'Desktop fixture');
    const markedAsMine = expected => until(() => evaluate(`(() => {
      const row = document.querySelector('[data-action="commit:${statsHead}"]');
      return Boolean(row) && row.classList.contains('my-commit') === ${expected};
    })()`), 'My commits follows the configured author email');
    const checkAuthor = async identity => {
      await waitText('#status-author:not([hidden])', identity);
      assert.equal(await evaluate('document.querySelector("#status-author").title'), 'Git author: ' + identity);
    };
    await checkAuthor('Gitroom QA <gitroom-qa@example.invalid>');
    await markedAsMine(true);
    git(repo, 'config', 'author.name', 'QA 新作者 & Team');
    git(repo, 'config', 'author.email', 'override@example.invalid');
    await checkAuthor('QA 新作者 & Team <override@example.invalid>');
    await markedAsMine(false);
    git(repo, 'config', '--unset', 'author.name');
    git(repo, 'config', '--unset', 'author.email');
    git(repo, 'config', '--unset', 'user.email');
    await checkAuthor('Gitroom QA <global-qa@example.invalid>');
    await markedAsMine(false);
    git(repo, 'config', 'user.name', '');
    await waitText('#status-author:not([hidden])', 'Git author not set');
    git(repo, 'config', 'user.name', 'Gitroom QA');
    git(repo, 'config', 'user.email', 'gitroom-qa@example.invalid');
    await checkAuthor('Gitroom QA <gitroom-qa@example.invalid>');
    await markedAsMine(true);
    console.log('PASS status bar and My commits follow local identity, config edits and inherited Git author fields');

    const brandWidth = 64;
    await until(() => evaluate('document.querySelector("#brand-icon")?.naturalWidth===' + brandWidth), 'Gitroom titlebar PNG');
    assert.ok(await evaluate('!!document.querySelector(".log-context")'));
    const dockToggle = '#diff-dock [data-action="diff-collapse"]';
    await click(dockToggle);
    await evaluate(`(() => {
      const probe = window.logProbe = {fetch:window.fetch, graph:document.querySelector('#log-rows .graph'), requests:[]};
      window.fetch = (url, options) => {
        if (String(url).endsWith('/repository_diff')) probe.requests.push(JSON.parse(options.body).revision);
        return probe.fetch.call(window, url, options);
      };
    })()`);
    await click('[data-action="commit:' + statsBase + '"]');
    await waitText('.commit-detail h1','File statistics baseline');
    await until(() => evaluate('document.querySelector("#diff-dock")?.dataset.layout === "deferred"'), 'deferred text diff');
    assert.deepEqual(await evaluate('window.logProbe.requests'), []);
    assert.ok(await evaluate("document.querySelector('#log-rows .graph')===window.logProbe.graph"));
    await click(dockToggle);
    await until(() => evaluate('!!document.querySelector("#diff-dock .code-row.add")'), 'expanded baseline patch');
    assert.deepEqual(await evaluate('window.logProbe.requests'), [statsBase]);
    await evaluate('window.fetch=window.logProbe.fetch;delete window.logProbe');
    await click('[data-action="commit:' + statsHead + '"]');
    await waitText('.commit-detail h1','Desktop fixture');
    console.log('PASS selecting a commit keeps the graph and reads its text patch only when expanded');
    assert.equal(await evaluate('document.documentElement.dataset.themeMode'),'light');
    assert.equal(readPrefs().theme,'light');
    async function checkTitlebar() {
      const layout = await evaluate(`(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const header = rect('.topbar'), controls = rect('.window-controls'), tabs = rect('#project-tabs');
        return {
          inFirstRow: header.top === 0 && controls.top === header.top && controls.bottom <= header.bottom &&
            tabs.top >= header.top && tabs.bottom <= header.bottom && tabs.width > 0,
          controlsFit: rect('#top-actions').right <= controls.left && Math.abs(controls.right - innerWidth) <= 1,
          buttons: [...document.querySelectorAll('.window-controls button')].map(button => button.getAttribute('aria-label')),
          palette: !!document.querySelector('#palette, [data-action="palette"]')
        };
      })()`);
      assert.deepEqual(layout, {inFirstRow:true, controlsFit:true,
        buttons:['Minimize window','Maximize window','Close window'], palette:false});
    }
    await checkTitlebar();
    try {
      await call('Emulation.setDeviceMetricsOverride', {width:460,height:500,deviceScaleFactor:1,mobile:false});
      await checkTitlebar();
    } finally {
      await call('Emulation.clearDeviceMetricsOverride');
    }
    for (const type of ['keyDown','keyUp']) {
      await call('Input.dispatchKeyEvent',{type,key:'k',code:'KeyK',modifiers:2,windowsVirtualKeyCode:75});
    }
    assert.equal(await evaluate('!!document.querySelector("dialog[open]")'), false);
    const [dragX,dragY] = await evaluate(`(() => {
      const area = document.querySelector('.project-strip').getBoundingClientRect();
      return [area.right - 8, area.y + area.height / 2];
    })()`);
    for (const type of ['mousePressed','mouseReleased']) {
      await call('Input.dispatchMouseEvent',{type,x:dragX,y:dragY,button:'left',clickCount:2,buttons:type==='mousePressed'?1:0});
    }
    await until(() => evaluate(`document.querySelector('.window-controls [aria-label="Restore window"]') &&
      Math.abs(innerWidth - screen.availWidth) <= 1 && Math.abs(innerHeight - screen.availHeight) <= 1`),
      'maximized workspace fills the monitor work area');
    await click('.window-controls [aria-label="Restore window"]');
    await until(() => evaluate('!!document.querySelector(\'.window-controls [aria-label="Maximize window"]\')'), 'restored project window');
    await click('.window-controls [aria-label="Close window"]');
    await waitText(closeDialog + ' h2', 'Close Gitroom');
    await click(closeDialog + ' [aria-label="Dismiss"]');
    await until(() => evaluate('!document.querySelector(".window-close-dialog[open]")'), 'project close cancelled');
    console.log('PASS single-row project title bar at normal and minimum widths, drag-region double-click, window controls and Ctrl+K');
    await click('.brand');
    assert.equal(await evaluate('document.querySelectorAll("#popover [data-action^=\'theme:\'],#theme-button").length'),0);
    await click('[data-action="settings"]');
    await waitText('#settings-heading','Appearance');
    await click(settings + ' .settings-group');
    assert.equal(await evaluate('document.querySelector("#settings-pages").hidden'),true);
    await click(settings + ' .settings-group');
    await click(option('dark'));
    await click(settings + ' input[type=search]');
    await call('Input.insertText',{text:'quit'});
    await waitText('#settings-heading','System Settings');
    assert.equal(await evaluate('document.querySelector("#settings-dialog [name=close-action]:checked").value'),'quit');
    await click(option('background'));
    await click(settings + ' [name=remember]');
    // Refuse the second write in this isolated profile, then retry the remaining change.
    const backup = closeFile + '.saved';
    fs.renameSync(closeFile,backup);
    fs.mkdirSync(closeFile);
    try {
      await click(settings + ' [data-apply]');
      await waitText(settings + ' [role=alert]','Could not save the close preference');
      assert.equal(readPrefs().theme,'dark');
      assert.equal(await evaluate('document.querySelector("#settings-dialog [data-apply]").disabled'),false);
    } finally {
      fs.rmdirSync(closeFile);
      fs.renameSync(backup,closeFile);
    }
    await click(settings + ' [data-apply]');
    await until(() => readClose().action === 'background' && readClose().remember && readPrefs().theme === 'dark','applied both settings');
    await until(() => evaluate('document.querySelector("#settings-dialog [data-apply]").disabled'), 'settings remain open after Apply');
    await click(option('quit'));
    for (const type of ['keyDown','keyUp']) {
      await call('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    }
    await settingsClosed();
    assert.deepEqual(readClose(), {action:'background',remember:true});
    await click('.brand');
    await click('[data-action="settings"]');
    await waitText('#settings-heading','Appearance');
    assert.equal(await evaluate('document.querySelector("#settings-dialog [name=theme]:checked").value'),'dark');
    await click(page('system'));
    await click(option('quit'));
    await click(settings + ' [name=remember]');
    await click(settings + ' [data-ok]');
    await settingsClosed();
    assert.deepEqual(readClose(), {action:'quit',remember:false});
    console.log('PASS hierarchical Settings, search, preserved project history and themes, cross-page Apply, OK and cancellation');

    const actionSelector = key => '[data-action=' + JSON.stringify(key) + ']';
    const menuAction = key => '#popover ' + actionSelector(key);
    const menuFolder = (name, scope = '') => '#popover ' + scope +
      '[data-action="menu-directory"][title=' + JSON.stringify(name) + ']';
    async function menuKey(key, windowsVirtualKeyCode) {
      for (const type of ['keyDown','keyUp'])
        await call('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode});
    }
    await click('.branch-quick');
    const quickItems = await evaluate(`[...document.querySelectorAll('#popover > .path-menu-row')].map(row=>row.textContent.trim())`);
    assert.deepEqual(quickItems.slice(0, 4), ['docs', 'perf', 'topic', 'Alpha']);
    assert.equal(await evaluate('document.activeElement.dataset.action'), 'checkout:main');
    await click(menuFolder('docs'));
    await menuKey('ArrowRight', 39);
    assert.equal(await evaluate('document.activeElement.title'), 'docs/sub');
    await menuKey('ArrowRight', 39);
    assert.equal(await evaluate('document.activeElement.dataset.action'), 'checkout:docs/sub/z');
    await menuKey('ArrowLeft', 37);
    assert.equal(await evaluate('document.activeElement.title'), 'docs/sub');
    await click(menuAction('checkout:docs/sub/z'));
    await waitText('.branch-quick', 'docs/sub/z');
    await click('.branch-quick');
    assert.equal(await evaluate('document.activeElement.dataset.action'), 'checkout:docs/sub/z');
    await click(menuAction('menu-directories:collapse'));
    assert.equal(await evaluate('document.querySelectorAll("#popover .menu-directory[aria-expanded=true]").length'), 0);
    await click(menuAction('menu-directories:expand'));
    assert.equal(await evaluate('document.querySelectorAll("#popover .menu-directory[aria-expanded=false]").length'), 0);
    await click(menuAction('checkout:main'));
    await waitText('.branch-quick', 'main');
    await waitText('#tree-items [data-action="folder:tag::release/stable"]', 'stable');
    await click('[data-action="filter:branch"]');
    await click(menuFolder('origin'));
    await click(menuFolder('docs', '.menu-subtree[aria-label="origin"] '));
    await click(menuAction('set-filter:branch:remote:origin:docs/alpha'));
    await waitText('[data-action="filter:branch"]', 'origin/docs/alpha');
    await click('#clear-filters');
    await click('[data-action="filter:branch"]');
    await click(menuFolder('release'));
    await click(menuFolder('release/stable'));
    await click(menuAction('set-filter:branch:tag:release/stable/v1.0.0'));
    await waitText('[data-action="filter:branch"]', 'release/stable/v1.0.0');
    await click('#clear-filters');

    await click('[data-action="filter:path"]');
    await click(menuFolder('docs'));
    await click(menuFolder('docs/deep'));
    await waitText(menuAction('set-filter:path:docs/deep/unchanged.txt'), 'unchanged.txt');
    await click(menuAction('set-filter:path:docs/deep'));
    await waitText('#log-rows', 'File statistics baseline');
    assert.doesNotMatch(await evaluate('document.querySelector("#log-rows").innerText'), /Desktop fixture/);
    await click('#clear-filters');
    await waitText('#log-rows', 'Desktop fixture');
    await click('[data-action="commit:' + statsHead + '"]');
    console.log('PASS grouped quick checkout, current branch focus, keyboard navigation, remote branch and tracked directory Log filters');

    async function assertChangedFiles(expected) {
      await until(() => evaluate('document.querySelectorAll("#commit-files .file-row").length === ' +
        Object.keys(expected).length), 'all changed files listed');
      const actual = await evaluate(`(() => {
        const counts = element => Array.from(element.querySelectorAll('.stats > span'),
          span => Number(span.textContent.slice(1)));
        return {
          files: Object.fromEntries(Array.from(document.querySelectorAll('#commit-files .file-row'),
            row => [row.title, counts(row)])),
          total: counts(document.querySelector('#commit-files-title').parentElement),
        };
      })()`);
      assert.deepEqual(actual.files, expected);
      const total = Object.values(expected).reduce(([a, d], [added, deleted]) =>
        [a + added, d + deleted], [0, 0]);
      assert.deepEqual(actual.total, total);
    }
    async function assertDirectoryStats(selector, expected) {
      const stats = selector + ' > .stats > span';
      await until(async () => {
        const actual = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(stats)}),
          node => Number(node.textContent.slice(1)))`);
        return JSON.stringify(actual) === JSON.stringify(expected);
      }, selector + ' shows additions and deletions ' + expected.join('/'));
    }
    const docsDirectory = '#commit-files [data-action="file-directory:docs"]';
    const groupCommitFiles = actionSelector('file-group');
    const assertGrouping = enabled => until(
      () => evaluate(`document.querySelector(${JSON.stringify(groupCommitFiles)})?.getAttribute('aria-pressed') === '${enabled}'`),
      'Changed files grouping button state: ' + enabled,
    );
    const stats = {
      'docs/notes.txt': [2, 1], 'engine file.txt': [44, 0], 'gone.txt': [0, 2],
      'image.bin': [0, 0], 'renamed.txt': [0, 0],
    };
    await assertChangedFiles(stats);
    await assertGrouping(true);
    await assertDirectoryStats(docsDirectory, stats['docs/notes.txt']);
    await click('[data-action="file:commit:engine file.txt"]');
    await waitText('.diff-file-button', 'engine file.txt');
    await click(actionSelector('file-directories:collapse'));
    assert.equal(await evaluate('!!document.querySelector(\'[data-action="file:commit:docs/notes.txt"]\')'), false);
    await assertDirectoryStats(docsDirectory + '[aria-expanded="false"]', stats['docs/notes.txt']);
    await waitText('.diff-file-button', 'engine file.txt');
    await click(actionSelector('file-directories:expand'));
    await assertChangedFiles(stats);
    await click(actionSelector('file-directories:collapse'));
    await click('#diff-dock [data-action="diff-files"]');
    await click(menuAction('menu-directories:expand'));
    await click('#popover [title="docs/notes.txt"]');
    await waitText('#commit-files [data-action="file:commit:docs/notes.txt"].selected', 'notes.txt');
    await assertChangedFiles(stats);
    const note = '[data-action="file:commit:docs/notes.txt"]';
    await click(note);
    await click('#diff-dock [data-action="annotate"]');
    const firstLine = '#annotate-view [data-annotate-line="1"]';
    const annotationAction = key => '#annotate-view [data-annotate="' + key + '"]';
    await waitText(firstLine,'new note');
    await click(firstLine);
    await click(annotationAction('previous'));
    await waitText(firstLine,'old note');
    await click(annotationAction('back'));
    await waitText(firstLine,'new note');
    await click(annotationAction('close'));
    await click(note,1,0,'right');
    await click('#popover [data-action="annotate"]');
    const anchorLine = '#annotate-view [data-annotate-line="3"]';
    await waitText(anchorLine,'anchor');
    await click(anchorLine);
    await click(annotationAction('show'));
    await waitText('.commit-detail h1','File statistics baseline');
    await click('[data-action="commit:' + statsHead + '"]');
    await assertChangedFiles(stats);
    console.log('PASS line history follows a previous revision and jumps to the selected line author in Log');
    await click('[data-action="file:commit:renamed.txt"]');
    await waitText('#diff-dock-columns', 'No textual changes');
    await assertChangedFiles(stats);
    await click('[data-action="commit:' + statsBase + '"]', 1, 2);
    await waitText('.commit-detail h1', '2 commits selected');
    await assertChangedFiles({...stats, 'docs/notes.txt': [4, 1], 'docs/deep/unchanged.txt': [1, 0],
      'gone.txt': [2, 2], 'before.txt': [1, 0]});
    await assertDirectoryStats(docsDirectory, [5, 1]);
    await assertDirectoryStats('#commit-files [data-action="file-directory:docs/deep"]', [1, 0]);
    console.log('PASS Log file and directory line counts before opening diffs, including collapsed directories and multi-commit selection');

    const groupingSaved = selected => until(() => {
      const saved = readPrefs();
      return saved.logPreferences?.[saved.project]?.groupCommitFiles === selected;
    }, 'Changed files grouping saved: ' + selected);
    await click(groupCommitFiles);
    await groupingSaved(false);
    const indexLock = path.join(repo,'.git','index.lock');
    fs.writeFileSync(indexLock,'');
    await reload();
    await waitText('#log-rows', 'Desktop fixture');
    assert.equal(await evaluate('!!document.querySelector("#tab-changes .badge")'), false);
    await click('[data-action="tab:changes"]');
    await waitText('#workspace[aria-busy="true"]', 'Loading repository status');
    fs.unlinkSync(indexLock);
    await waitText('#tab-changes .badge', '1');
    await click('[data-action="tab:log"]');
    console.log('PASS restored project shows Log before its working-tree status is available');
    await click('[data-action="commit:' + statsHead + '"]');
    await assertGrouping(false);
    await assertChangedFiles(stats);
    assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify(docsDirectory)})`), false);
    await click(groupCommitFiles);
    await assertDirectoryStats(docsDirectory, stats['docs/notes.txt']);
    await groupingSaved(true);
    const registered = readPrefs();
    const current = registered.project;
    assert.deepEqual(registered.open, [current]);
    assert.deepEqual(registered.nativeProjects.map(item => item.path), [repo]);
    writePrefs({...registered, project:'relay', open:demoIds, age:['relay',current]});
    await reload();
    await waitText('.launcher-recent', repo);
    assert.equal(await evaluate('document.querySelectorAll(".launcher-recent button").length'), 1);
    assert.equal(readPrefs().project,null);
    await click('.launcher-recent button');
    await waitText('#log-rows', 'Desktop fixture');

    const layouts = {showOnlyFavorites: true, favoriteBranches: ['local:main']};
    const {searchHistory,collapsedDirectories}=registered.logPreferences[current];
    writePrefs({...registered, project:'fjord', open:['orbit',current,'custom-3'],
      age:['fjord',current], pin:['relay',current], custom:legacy.custom,
      logPreferences:{[current]:{searchHistory,groupFiles:false,collapsedDirectories}},
      branchLayouts:{orbit: {}, [current]: layouts},
    });
    await reload();
    await waitText('#log-rows', 'Desktop fixture');
    await click('[data-action="commit:' + statsHead + '"]');
    await assertGrouping(true);
    await assertDirectoryStats(docsDirectory, stats['docs/notes.txt']);
    console.log('PASS Changed files groups by default, retains explicit flat layout and loads existing project preferences');
    await waitText('#tab-changes .badge', '1');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".project-tab"), tab=>tab.dataset.tabId)'), [current]);
    await click('#project-add');
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("#project-options .project-option"), item=>item.dataset.action)'), ['project:'+current]);
    await waitText('#project-options .project-branch','main');
    await waitText('#project-options .project-files','1 file');
    await call('Input.insertText', {text:'main'});
    await waitText('#project-options .project-option','relay-engine');
    console.log('PASS project overview searches cached branches and reports local changes');
    await click('#project-add');
    const migrated=readPrefs();
    assert.equal(migrated.project,current);
    assert.deepEqual(migrated.open,[current]);
    assert.deepEqual(migrated.age,[current]);
    assert.deepEqual(migrated.pin,[current]);
    assert.deepEqual(migrated.branchLayouts,{[current]:layouts});
    assert.equal(migrated.theme,'dark');
    console.log('PASS clean first launch, isolated browser history, legacy migration, real repository restoration and preferences');
    await verifyBranchControls();
    await click('[data-action="tab:changes"]');
    await waitText('#workspace', '.txt');
    const checkLocalLines = async (side, file, expected) => {
      const selector = '.changes-workspace [data-action=' + JSON.stringify('file:' + side + ':' + file) + '] .stats > span';
      await until(async () => {
        const [added, removed] = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}),
          node => Number(node.textContent.slice(1)))`);
        return added === expected[0] && removed === expected[1];
      }, 'line counts for ' + side + ':' + file);
    };
    await checkLocalLines('working', 'engine file.txt', [2, 2]);
    await until(
      () => evaluate('document.querySelectorAll("[data-action^=stage-hunk]").length===2'),
      'two worktree hunks',
    );
    await activate('[data-action="stage-hunk:0"]');
    await until(
      () =>
        evaluate('document.querySelector(".commit-target .badge")?.textContent.includes("1 staged")'),
      'one staged file',
    );
    assert.match(git(repo, 'diff', '--cached'), /updated first hunk/);
    assert.doesNotMatch(git(repo, 'diff', '--cached'), /updated second hunk/);
    await checkLocalLines('index', 'engine file.txt', [1, 1]);
    await checkLocalLines('working', 'engine file.txt', [1, 1]);
    await evaluate(
      '(()=>{const field=document.querySelector("#commit-message");field.value="Desktop verified commit";field.dispatchEvent(new Event("input",{bubbles:true}));})()',
    );
    await click('#commit-form button[type=submit]');
    await until(
      () => git(repo, 'log', '-1', '--format=%s').trim() === 'Desktop verified commit',
      'real commit',
    );
    assert.match(git(repo, 'diff'), /updated second hunk/);
    await waitText('.branch-quick .ahead', '1');
    await click('[data-action="push"]');
    await waitText('#dialog[open]', 'Push Commits to');
    assert.deepEqual(await evaluate(`[
      document.querySelector('#operation-form [name=remote]').value,
      document.querySelector('#operation-form [name=target]').value
    ]`), ['origin','main']);
    await waitText('#push-commits', 'Desktop verified commit');
    await waitText('#push-submit', 'Push 1 commit');
    assert.equal(await evaluate('document.querySelector("#push-files-tab").getAttribute("aria-selected")'), 'true');
    await assertDirectoryStats('#push-total', [1, 1]);
    await click('#push-files-list .push-file[title="engine file.txt"]');
    await waitText('#push-file-diff', '+updated first hunk');
    assert.equal(await evaluate('document.querySelector("#push-file-diff").textContent.includes("updated second hunk")'), false);
    await click('#push-file-back');
    await click('#push-commits-tab');
    await waitText('#push-commits:not([hidden])', 'Desktop verified commit');
    await click('#push-files-tab');
    await waitText('#push-files:not([hidden])', 'engine file.txt');
    await click('#push-submit');
    await until(
      () => git(remote, 'log', '-1', '--format=%s').trim() === 'Desktop verified commit',
      'remote push',
    );
    await click('[data-action="tab:log"]');
    await waitText('#log-rows', 'Desktop verified commit');
    await click('#view-tools [data-action="console-toggle"]');
    await waitText('#console-output', 'git push');
    await verifyPushControls();
    await click('[data-action="tab:changes"]');
    fs.writeFileSync(path.join(repo, 'watched.txt'), 'watcher\n');
    await waitText('#workspace', 'watched.txt');
    await checkLocalLines('working', 'watched.txt', [1, 0]);
    fs.appendFileSync(path.join(repo, 'watched.txt'), 'second line\n');
    await checkLocalLines('working', 'watched.txt', [2, 0]);
    await waitText('.diff-file-button', 'engine file.txt');
    console.log('PASS Changes counts staged and unstaged lines separately and refreshes untracked rows before opening their diffs');
    await until(
      () => evaluate('document.querySelectorAll("[data-action^=stage-hunk]").length===1'),
      'remaining hunk',
    );
    await click('[data-action="hunk-next"]', 2);
    await waitText('.diff-file-button', 'watched.txt');
    await until(
      () => evaluate('document.querySelectorAll("[data-action^=stage-hunk]").length===1'),
      'untracked hunk',
    );
    await click('[data-action="hunk-prev"]', 2);
    await waitText('.diff-file-button', 'engine file.txt');

    const peer = path.join(base, 'peer');
    git(base, 'clone', pathToFileURL(remote).href, peer);
    git(peer, 'config', 'user.name', 'Gitroom Peer');
    git(peer, 'config', 'user.email', 'gitroom-peer@example.invalid');
    git(peer, 'config', 'commit.gpgsign', 'false');
    fs.writeFileSync(path.join(peer, 'incoming.txt'), 'remote update\n');
    git(peer, 'add', '.');
    git(peer, 'commit', '-m', 'Incoming fixture');
    git(peer, 'push', 'origin', 'main');
    await click('[data-action="fetch"]');
    await waitText('.branch-quick .behind', '1');
    await click('[data-action="pull"]');
    await until(
      () => git(repo, 'log', '-1', '--format=%s').trim() === 'Incoming fixture',
      'local remote pull',
    );
    assert.equal(fs.readFileSync(path.join(repo, 'incoming.txt'), 'utf8').trim(), 'remote update');
    assert.match(git(repo, 'diff'), /updated second hunk/);
    await until(() => fs.existsSync(prefs), 'native preferences');
    assert.equal(
      JSON.parse(fs.readFileSync(prefs, 'utf8')).state.nativeProjects[0].name,
      path.basename(repo),
    );
    diagnostics = () =>
      evaluate(
        'JSON.stringify({toast:document.querySelector("#toast")?.textContent,dialog:document.querySelector("#dialog[open]")?.innerText,console:document.querySelector("#console-output, .xterm-rows")?.innerText?.slice(-700)})',
      );
    await phaseTwo();
    const generated = path.join(repo,'generated');
    fs.mkdirSync(generated);
    const generatedFileCount = 1335, generatedLines = 16, nameDigits = 4;
    const generatedName = index => `build-${String(index).padStart(nameDigits,'0')}.cmake`;
    const source = Array.from({length:generatedLines}, (_, index) => 'generated line ' + (index + 1)).join('\n') + '\n';
    for (let index = 0; index < generatedFileCount; index++) {
      fs.writeFileSync(path.join(generated, generatedName(index)), source);
    }
    const nested = 'generated/nested/shared.txt';
    fs.mkdirSync(path.join(generated,'nested'));
    fs.writeFileSync(path.join(repo,nested),'staged line\n');
    git(repo,'add','--',nested);
    fs.appendFileSync(path.join(repo,nested),'unstaged line\n');
    await reload();
    await waitText('#log-rows', 'Desktop fixture');
    const started = performance.now();
    await click('[data-action="tab:changes"]');
    await checkLocalLines('working','generated/' + generatedName(0),[generatedLines,0]);
    const firstPageMs = Math.round(performance.now() - started);
    const counts = await evaluate(`(() => {
      const body = document.querySelector('#left-panel .side-body');
      const files = new Set();
      let peak = 0;
      if (!body.clientHeight) throw Error('Changes needs a visible viewport');
      for (let top = 0; top < body.scrollHeight; top += body.clientHeight) {
        body.scrollTop = top;
        body.dispatchEvent(new Event('scroll'));
        const rows = body.querySelectorAll('[data-action^="file:working:generated/build-"]');
        peak = Math.max(peak, rows.length);
        for (const row of rows) {
          if (row.querySelector('.stats .plus')?.textContent !== '+${generatedLines}' ||
              row.querySelector('.stats .minus')?.textContent !== '−0') throw Error('Line stats for ' + row.title);
          files.add(row.title);
        }
      }
      body.scrollTop = 0;
      body.dispatchEvent(new Event('scroll'));
      return {names:[...files].sort(), peak};
    })()`);
    assert.deepEqual(counts.names, Array.from({length:generatedFileCount}, (_, index) => 'generated/' + generatedName(index)));
    assert.ok(counts.peak < generatedFileCount);
    console.log(`PASS ${generatedFileCount} untracked files show +${generatedLines}/−0 without selecting each file (first page ${firstPageMs} ms, peak ${counts.peak} generated rows)`);
    const changeAction = (kind, value) => '[data-action=' + JSON.stringify(kind + ':' + value) + ']';
    const directory = (side, name) => changeAction('change-directory',side + ':' + name);
    const expanded = (side, name, open) => directory(side,name) + '[aria-expanded="' + open + '"]';
    const groupChanges = '[data-action="change-group"]';
    await checkLocalLines('index',nested,[1,0]);
    await checkLocalLines('working',nested,[1,0]);
    const nestedTotals = [1, 0];
    const generatedTotals = [generatedFileCount * generatedLines + nestedTotals[0], 0];
    await waitText(directory('index','generated/nested'), 'generated / nested');
    await assertDirectoryStats(directory('index','generated/nested'), nestedTotals);
    await assertDirectoryStats(directory('working','generated'), generatedTotals);
    await assertDirectoryStats(directory('working','generated/nested'), nestedTotals);
    async function verifyChangeFilters() {
      const scope = value => actionSelector('change-scope:' + value);
      const count = value => value.toLocaleString('en-US');
      const totalPaths = await evaluate(`Number(document.querySelector('#tab-changes .badge').textContent)`);
      const matches = value => waitText('#change-matches', count(value) + ' / ' + count(totalPaths));
      const samplePrefix = 'build-133';
      const sample = Array.from({length:generatedFileCount}, (_, i) => generatedName(i)).filter(name => name.startsWith(samplePrefix));
      const downCode = 40, escapeCode = 27;
      await click('#change-search');
      await call('Input.insertText', {text:'GENERATED\\' + samplePrefix.toUpperCase()});
      await matches(sample.length);
      assert.equal(await evaluate('document.activeElement.id'), 'change-search');
      await waitText('#change-hidden-count', count(totalPaths - sample.length) + ' hidden');
      await assertDirectoryStats(directory('working','generated'), [generatedLines * sample.length, 0]);
      await assertDirectoryStats('[data-change-summary="working"]', [generatedLines * sample.length, 0]);
      assert.equal(await evaluate(`document.querySelectorAll('#left-panel .file-row mark').length`), sample.length);
      await waitText('#diff-dock .diff-file-number', '1 / ' + sample.length);
      for (const action of ['stage-all', 'unstage-all']) {
        assert.ok(await evaluate(`(() => {
          const button = document.querySelector(${JSON.stringify(actionSelector(action))});
          return button.disabled && button.title.includes('Clear filters');
        })()`));
      }
      await click(scope('tracked'));
      await matches(0);
      await waitText('#diff-dock', 'No matching changes');
      assert.equal(await evaluate('document.querySelectorAll("#left-panel .file-row").length'), 0);
      await click(scope('untracked'));
      await matches(sample.length);
      await waitText('#commit-filter-note', 'hidden staged');
      assert.equal(await evaluate('document.querySelector("#commit-form button[type=submit]").disabled'), false);
      await click('#diff-dock [data-action="diff-files"]');
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#popover [data-action^="select-diff-file:"]'), row => row.title)`),
        sample.map(name => 'generated/' + name));
      await menuKey('Escape',escapeCode);
      await click(actionSelector('clear-change-search'));
      assert.ok(await evaluate(`document.querySelector('#left-panel [data-change-files="working"] gitroom-change-list') !== null`));
      assert.equal(await evaluate(`document.querySelector('#left-panel [data-change-files="index"]').childElementCount`), 0);
      await call('Input.insertText', {text:'nested/shared.txt'});
      await matches(0);
      await click(scope('tracked'));
      await matches(1);
      await checkLocalLines('index',nested,nestedTotals);
      await checkLocalLines('working',nested,nestedTotals);
      await click(actionSelector('file:index:' + nested));
      await menuKey('ArrowDown',downCode);
      assert.equal(await evaluate("document.activeElement.dataset.action"), 'file:working:' + nested);
      await click(actionSelector('clear-change-filters'));
      assert.ok(await evaluate(`document.querySelector('#change-search').value === '' &&
        document.querySelector('[data-action="change-scope:all"]').getAttribute('aria-pressed') === 'true' &&
        !document.querySelector('[data-action="stage-all"]').disabled && !document.querySelector('[data-action="unstage-all"]').disabled`));
      await call('Input.insertText', {text:'nonexistent-path.cmake'});
      await matches(0);
      await menuKey('Escape',escapeCode);
      assert.ok(await evaluate('document.activeElement.id === "change-search" && !document.activeElement.value'));
      await assertDirectoryStats(directory('working','generated'), generatedTotals);
    }
    await verifyChangeFilters();
    console.log('PASS Changes filters paths and tracking state, highlights matches, protects bulk actions and navigates both sides');
    await click(actionSelector('change-directories:collapse'));
    await waitText(expanded('index','generated',false),'generated');
    await waitText(expanded('working','generated',false),'generated');
    await assertDirectoryStats(expanded('index','generated',false), nestedTotals);
    await assertDirectoryStats(expanded('working','generated',false), generatedTotals);
    assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(directory('working','generated/nested'))}).length`),0);
    await until(() => {
      const collapsed = readPrefs().changesLayouts?.[current]?.collapsed;
      return collapsed?.index.includes('generated/nested') && collapsed?.working.includes('generated/nested');
    }, 'bulk collapse saved nested directories on both sides');
    await click(actionSelector('change-directories:expand'));
    await waitText(expanded('index','generated/nested',true),'nested');
    await waitText(expanded('working','generated/nested',true),'nested');
    await click(expanded('index','generated/nested',true));
    assert.equal(await evaluate(`Boolean(document.querySelector(${JSON.stringify(changeAction('file','index:' + nested))}))`),false);
    await checkLocalLines('working',nested,[1,0]);
    await click(expanded('working','generated',true));
    await click(groupChanges);
    await checkLocalLines('index',nested,[1,0]);
    await evaluate("document.querySelector('#left-panel .side-body').scrollTop = document.querySelector('#left-panel .side-body').scrollHeight");
    await checkLocalLines('working',nested,[1,0]);
    assert.equal(await evaluate('document.querySelectorAll(".directory-title .directory-buttons button:disabled").length'),2);
    await click(groupChanges);
    await until(() => {
      const layout = readPrefs().changesLayouts?.[current];
      return layout?.groupFiles && layout.collapsed.index.includes('generated/nested') &&
        !layout.collapsed.index.includes('generated') && layout.collapsed.working.includes('generated') &&
        !layout.collapsed.working.includes('generated/nested');
    }, 'Changes directory state saved per stage and project');
    await reload();
    await waitText('#log-rows', 'Desktop fixture');
    await click('[data-action="tab:changes"]');
    await waitText(expanded('index','generated/nested',false),'nested');
    await waitText(expanded('working','generated',false),'generated');
    await click('#diff-dock [data-action="diff-files"]');
    await click(menuFolder('generated')+'[aria-expanded="false"]:has(+ .menu-subtree [title="generated/build-0000.cmake"])');
    await click('#popover [title="generated/build-0000.cmake"]');
    await checkLocalLines('working','generated/build-0000.cmake',[16,0]);
    await waitText(expanded('index','generated/nested',false),'nested');
    await waitText('#diff-dock .diff-file-button','build-0000.cmake');
    await click(expanded('working','generated',true));
    await click('#diff-dock [data-action="diff-files"]');
    await click('#popover [title="generated/build-0000.cmake"]');
    await checkLocalLines('working','generated/build-0000.cmake',[16,0]);
    const tailIndex = generatedFileCount - 1;
    const generatedFile = index => 'generated/' + generatedName(index);
    const tailRow = actionSelector('file:working:' + generatedFile(tailIndex));
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(tailRow)}) === null`), true);
    await click('#diff-dock [data-action="diff-files"]');
    await click('#popover [title="' + generatedFile(tailIndex) + '"]');
    await waitText('#diff-dock .diff-file-button', generatedName(tailIndex));
    await checkLocalLines('working', generatedFile(tailIndex), [generatedLines,0]);
    assert.ok(await evaluate(`(() => {
      const row = document.querySelector(${JSON.stringify(tailRow)});
      const bounds = row.closest('.side-body').getBoundingClientRect();
      const rect = row.getBoundingClientRect();
      return row.getAttribute('aria-pressed') === 'true' && rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
    })()`));
    await click(tailRow);
    const arrowUpCode = 38;
    await menuKey('ArrowUp', arrowUpCode);
    await waitText('#diff-dock .diff-file-button', generatedName(tailIndex - 1));
    assert.equal(await evaluate("document.activeElement.dataset.action"), 'file:working:' + generatedFile(tailIndex - 1));
    console.log('PASS Changes restores directory state and reveals offscreen files from Diff with keyboard navigation');
    async function verifyPushControls() {
      diagnostics = () => evaluate(`JSON.stringify({
        dialog:document.querySelector('#dialog[open]')?.innerText,
        toast:document.querySelector('#toast')?.textContent,
        console:document.querySelector('#console-output')?.textContent?.slice(-1800)
      })`);
      if(await evaluate('document.querySelector("#branch-favorites").getAttribute("aria-pressed")==="true"')) {
        await click('#branch-favorites');
      }
      const review = path.join(base, 'review remote.git');
      fs.mkdirSync(review);
      git(review,'init','--bare','-b','main');
      git(repo,'remote','add','review',pathToFileURL(review).href);
      const branch = 'push/local', target = 'team/review';
      git(repo,'branch','--no-track',branch,statsBase);
      const targetRef = 'refs/heads/'+target;
      const readTarget = () => git(review,'for-each-ref','--format=%(objectname)',targetRef).trim();
      const start = git(repo,'rev-parse',branch).trim();
      const primary = git(remote,'rev-parse','main').trim();
      const open = async () => {
        await click('#tree-items '+actionSelector('branch:local:'+branch),1,0,'right');
        await click(menuAction('branch-push:'+branch));
        await waitText('#dialog[open]',branch);
        await until(() => evaluate('!!document.querySelector("#operation-form [name=remote] option[value=review]")'),'alternate remote available');
        await evaluate(`(() => {
          const form=document.querySelector('#operation-form');
          form.elements.remote.value='review';
          form.elements.remote.dispatchEvent(new Event('change',{bubbles:true}));
          form.elements.target.value=${JSON.stringify(target)};
          form.elements.target.dispatchEvent(new Event('input',{bubbles:true}));
          form.elements.setUpstream.checked=false;
        })()`);
      };
      const forceReview = async () => {
        await click('.push-options > summary');
        await click(actionSelector('push-force-review'));
        await waitText('#dialog-title','Force Push');
      };
      const openAtTip = tip => until(async () => {
        await open();
        if(await evaluate(`document.querySelector('#push-preview').textContent.includes(${JSON.stringify(tip.slice(0,8))})`)) return true;
        await click(actionSelector('close-dialog'));
        return false;
      }, 'push preview shows the reviewed remote tip');
      await waitText('#tree-items','review');
      await open();
      await waitText('#push-preview','No local tracking reference');
      assert.equal(await evaluate('document.querySelector("[data-action=push-force-review]").disabled'),true);
      await click(actionSelector('close-dialog'));
      assert.equal(readTarget(),'');
      await open();
      await click('#push-submit');
      await until(() => readTarget()===start,'push to an alternate remote and target');
      await openAtTip(start);
      await waitText('#push-files','No file differences');
      await waitText('#push-commits','No commits to push');
      await click(actionSelector('close-dialog'));
      git(repo,'push','review','HEAD:'+targetRef);
      git(repo,'fetch','review');
      await until(() => evaluate(`!!document.querySelector(${JSON.stringify(actionSelector('branch:remote:review:'+target))})`),'review branch tracked');
      await openAtTip(primary);
      await waitText('#push-preview','remote-only');
      // The proposed source predates both remote commits. Transient edits in the added
      // file cancel out: compare the two trees, not the sum of the intervening patches.
      const [notesAdded,notesRemoved]=stats['docs/notes.txt'];
      const [engineLines]=stats['engine file.txt'];
      const [,restoredLines]=stats['gone.txt'];
      await assertDirectoryStats('#push-files summary[title="docs"]',[notesRemoved,notesAdded]);
      await assertDirectoryStats('#push-total',[notesRemoved+restoredLines,notesAdded+engineLines]);
      await assertDirectoryStats('#push-files .push-file[title="engine file.txt"]',[0,engineLines]);
      await click('#push-files .push-file[title="docs/notes.txt"]');
      await waitText('#push-file-diff','+old note');
      await waitText('#push-file-diff','-new note');
      await click('#push-file-back');
      await click('#push-files [data-action="details-directories:collapse"]');
      await assertDirectoryStats('#push-files .path-details:not([open]) > summary[title="docs"]',[notesRemoved,notesAdded]);
      await click('#push-files [data-action="details-directories:expand"]');
      await click('#push-commits-tab');
      await waitText('#push-commits:not([hidden])','Remote only');
      await waitText('#push-commits:not([hidden])','Desktop verified commit');
      console.log('PASS Push previews net file totals, directory grouping and patches from remote tip to source');
      assert.ok(await evaluate('document.querySelector("#operation-form optgroup[label=\'team/\']")?.textContent.includes("review")'));
      const hooks = '#dialog [name=runHooks]';
      assert.ok(await evaluate(`document.querySelector(${JSON.stringify(hooks)}).checked`));
      await click(hooks);
      await forceReview();
      await waitText('#dialog','hook will be skipped');
      await click(actionSelector('push-back'));
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(hooks)}).checked`),false);
      await click(hooks);
      assert.equal(await evaluate('document.querySelector("#operation-form [name=target]").value'),target);
      await forceReview();
      await waitText('#dialog',primary.slice(0,12));
      const advanced=git(repo,'commit-tree',primary+'^{tree}','-p',primary,'-m','Remote moved after review').trim();
      git(repo,'push',pathToFileURL(review).href,advanced+':'+targetRef);
      await click('#dialog button[type=submit]');
      await until(() => evaluate('!document.querySelector("#dialog").open'),'force confirmation submitted');
      await waitText('#console-output','stale info');
      assert.equal(readTarget(),advanced);
      git(repo,'fetch','review');
      await until(() => evaluate(`Array.from(document.querySelectorAll('#log-rows .commit-row')).some(row=>row.textContent.includes('Remote moved after review'))`),'new remote tip visible in Log');
      await openAtTip(advanced);
      await forceReview();
      await waitText('#dialog',advanced.slice(0,12));
      await click('#dialog button[type=submit]');
      await until(() => readTarget()===start,'guarded force push updates only the chosen branch');
      assert.equal(git(remote,'rev-parse','main').trim(),primary);
      assert.equal(git(repo,'rev-parse','HEAD').trim(),primary);
      assert.equal(git(repo,'for-each-ref','--format=%(upstream)','refs/heads/'+branch).trim(),'');
      console.log('PASS Push dialog selects source, alternate remote and target, and force push rejects a stale lease');
    }

    async function verifyBranchControls() {
      await click(actionSelector('branch-directories:collapse'));
      assert.equal(await evaluate('document.querySelectorAll("#tree-items [aria-expanded=true]").length'),0);
      await click(actionSelector('branch-directories:expand'));
      await click('#branch-favorites');
      await waitText('#tree-items', 'linked-alias');

      const action = key => '[data-action=' + JSON.stringify(key) + ']';
      const children = key => evaluate(`Array.from(document.querySelector(${JSON.stringify(action(key))})
        .nextElementSibling.querySelectorAll(':scope > .tree-group, :scope > .branch-item > .tree-row'),
        node => node.querySelector('.ellipsis').textContent)`);
      assert.deepEqual(await children('section:Local'),
        ['docs', 'perf', 'topic', 'Alpha', 'kept-alias', 'linked-alias', 'main', 'other-upstream', 'spare-alias', 'zulu']);
      assert.deepEqual(await children('folder:local::docs'), ['sub', 'alpha', 'zulu']);
      assert.deepEqual(await children('remote-source:origin'), ['docs', 'perf', 'topic', 'Alpha', 'main', 'other-upstream', 'zulu']);
      assert.deepEqual(await children('folder:remote:origin:docs'), ['sub', 'alpha']);
      await click('#branch-group');
      assert.deepEqual(await children('section:Local'), ['Alpha', 'docs/alpha', 'docs/sub/z', 'docs/zulu',
        'kept-alias', 'linked-alias', 'main', 'other-upstream', 'perf/test', 'spare-alias', 'topic/keep', 'topic/remove', 'zulu']);
      await click('#branch-group');

      const remoteRow = name => action('branch:remote:origin:' + name);
      // Register this externally after the Log was loaded, then try both checkout entry points.
      const otherCheckout = path.join(base, 'Alpha & 联调');
      const originalTip = git(repo,'rev-parse','Alpha').trim();
      git(repo,'worktree','add',otherCheckout,'Alpha');
      const dirtyFile = path.join(otherCheckout,'new file.txt');
      fs.writeFileSync(dirtyFile,'unsaved');
      const switchForm = '#dialog[open] [data-operation=worktree-checkout]';
      const confirmSwitch = '#dialog button[type=submit]';
      const chooseRemoval = switchForm+' [name=removeWorktree]';
      const quickCheckout = async () => {
        await click('.branch-quick');
        await click(menuAction('checkout:Alpha'));
        await waitText(switchForm,'Alpha');
      };
      await quickCheckout();
      await waitText(switchForm+' .badge','1 change');
      assert.equal(await evaluate('document.querySelector("#dialog [name=removeWorktree]").disabled'),false);
      await waitText('#dialog .open-checkout','Open worktree');
      await click('#dialog .open-checkout');
      await waitText('.project-tab.current', 'Alpha & 联调');
      await waitText('.changes-workspace','new file.txt');
      assert.equal(fs.readFileSync(dirtyFile,'utf8'),'unsaved');
      assert.equal(git(repo,'branch','--show-current').trim(),'main');
      await click('.project-tab.current [data-action^="close-project:"]');
      await waitText('.branch-quick','main');
      await waitText('#tree-items','Alpha');
      console.log('PASS Open worktree shows the outstanding file in Changes without switching the source branch');
      const originalChanges=git(repo,'status','--porcelain');
      const sourceFile=path.join(repo,'engine file.txt');
      const originalContents=fs.readFileSync(sourceFile,'utf8');
      const chooseStash=switchForm+' [name=currentChoice][value=stash]';
      const chooseDiscard=switchForm+' [name=currentChoice][value=discard]';
      const discardConfirmation=switchForm+' [name=confirmDiscard]';
      const switchDisabled=()=>evaluate('document.querySelector("#dialog button[type=submit]").disabled');
      await quickCheckout();
      await waitText(switchForm,'Alpha & 联调');
      assert.equal(await evaluate('document.querySelector("#dialog [name=currentChoice]:checked")'),null);
      assert.ok(await switchDisabled());
      await click(chooseRemoval);
      assert.ok(await switchDisabled());
      await click(chooseDiscard);
      assert.ok(await switchDisabled());
      await click(discardConfirmation);
      assert.equal(await switchDisabled(),false);
      await click(chooseStash);
      assert.equal(await evaluate('document.querySelector("#dialog [name=confirmDiscard]").checked'),false);
      await click('#dialog [data-action=close-dialog]');
      assert.ok(fs.existsSync(otherCheckout));
      assert.equal(git(repo,'branch','--show-current').trim(),'main');
      assert.equal(git(repo,'status','--porcelain'),originalChanges);
      assert.equal(fs.readFileSync(dirtyFile,'utf8'),'unsaved');

      await click('#tree-items '+action('branch:local:Alpha'),1,0,'right');
      await click(menuAction('checkout-ref:local:Alpha'));
      await waitText(switchForm,'Alpha');
      assert.equal(await evaluate('document.querySelector("#dialog [name=removeWorktree]").checked'),false);
      assert.equal(await evaluate('document.querySelector("#dialog [name=currentChoice]:checked")'),null);
      await click(chooseRemoval);
      await click(chooseStash);
      await waitText(confirmSwitch,'Move and switch');
      await click(confirmSwitch);
      await waitText('.branch-quick','Alpha');
      await waitText('#notifications .task-row:first-child[data-status=completed]','Remove worktree and switch');
      assert.equal(git(repo,'branch','--show-current').trim(),'Alpha');
      assert.equal(git(repo,'rev-parse','HEAD').trim(),originalTip);
      assert.equal(git(repo,'rev-parse','refs/remotes/origin/Alpha').trim(),originalTip);
      assert.ok(!fs.existsSync(otherCheckout));
      assert.ok(!git(repo,'worktree','list','--porcelain').includes('Alpha & 联调'));
      const movedFile=path.join(repo,'new file.txt');
      assert.equal(fs.readFileSync(movedFile,'utf8'),'unsaved');
      assert.match(git(repo,'stash','list'),/Gitroom before switching to Alpha/);
      await click('#tab-stash');
      await waitText('#workspace','Gitroom before switching to Alpha');
      await click('#tab-log');
      fs.unlinkSync(movedFile);
      await click('.branch-quick');
      await click(menuAction('checkout:main'));
      await waitText('.branch-quick','main');
      git(repo,'stash','pop','--index');
      assert.equal(fs.readFileSync(sourceFile,'utf8'),originalContents);
      assert.equal(git(repo,'status','--porcelain'),originalChanges);
      console.log('PASS linked checkout requires an explicit choice, transfers edits, keeps the original stash and supports restoration');

      const openDelete = async name => {
        await activate(remoteRow(name));
        await activate('#branch-delete-selected');
        await waitText('#dialog[open]', 'Delete remote branch');
      };
      const choices = () => evaluate(`Array.from(document.querySelectorAll('#dialog input[name=localBranch]'),
        input => [input.value, input.checked, input.disabled])`);
      const selectAll = '#dialog #select-all-deletions';
      const noDetails = async () => {
        const content = await evaluate('document.querySelector("#dialog-body").textContent');
        assert.ok(!content.includes(base));
        assert.equal(await evaluate('document.querySelector("#operation-form small")===null'),true);
      };
      const confirm = async name => {
        await click('#dialog button[type=submit]');
        await until(() => evaluate('!document.querySelector(' + JSON.stringify(remoteRow(name)) + ')'), 'remote branch removed');
        await waitText('#log-rows', 'Desktop fixture');
      };
      const heads = directory => git(directory, 'for-each-ref', '--format=%(refname:strip=2)', 'refs/heads').trim().split(/\r?\n/);
      await openDelete('main');
      assert.deepEqual(await choices(), [['main', false, true], ['other-upstream', false, false]]);
      await click('#dialog input[value="other-upstream"]');
      await click('#dialog [data-action=close-dialog]');
      await openDelete('other-upstream');
      assert.deepEqual(await choices(), []);
      await waitText('#dialog .deletion-list', 'origin/other-upstream');
      await click('#dialog [data-action=close-dialog]');
      assert.ok(heads(remote).includes('other-upstream'));

      await openDelete('topic/keep');
      assert.deepEqual(await choices(), [['topic/keep', false, false]]);
      await confirm('topic/keep');
      assert.ok(heads(repo).includes('topic/keep') && !heads(remote).includes('topic/keep'));
      await openDelete('topic/remove');
      assert.deepEqual(await choices(), [
        ['kept-alias', false, false], ['linked-alias', false, false], ['spare-alias', false, false], ['topic/remove', false, false],
      ]);
      await noDetails();
      await click(selectAll);
      assert.deepEqual(await choices(), [
        ['kept-alias', true, false], ['linked-alias', true, false], ['spare-alias', true, false], ['topic/remove', true, false],
      ]);
      await waitText(selectAll,'Clear all');
      await click(selectAll);
      assert.ok((await choices()).every(([,checked])=>!checked));
      await click('#dialog input[value="linked-alias"]');
      await click('#dialog input[value="topic/remove"]');
      await confirm('topic/remove');
      const remaining = heads(repo);
      assert.ok(!heads(remote).includes('topic/remove'));
      assert.ok(!remaining.includes('topic/remove') && !remaining.includes('linked-alias'));
      assert.ok(remaining.includes('kept-alias') && remaining.includes('spare-alias') && remaining.includes('other-upstream'));

      const batch = ['batch/a','batch/b','batch/c'];
      for(const [index,name] of batch.entries()) git(repo,'branch','--no-track',name,index===0?statsBase:statsHead);
      git(repo,'push','origin',...batch.map(name=>'refs/heads/'+name+':refs/heads/'+name));
      await waitText('#tree-items','batch');
      const selected = () => evaluate(`[...document.querySelectorAll('#tree-items [data-branch-ref].selected')].map(row=>row.dataset.action.slice(7))`);
      const refs = batch.map(name=>'remote:origin:'+name);
      const branchMenu = (name) => click(remoteRow(name),1,0,'right');
      await click(remoteRow(batch[0]));
      await click(remoteRow(batch[1]),1,2);
      assert.deepEqual(await selected(),refs.slice(0,2));
      await branchMenu(batch[1]);
      assert.deepEqual(await selected(),refs.slice(0,2));
      await click(menuAction('branch-compare-selected'));
      await waitText('#dialog[open]', 'Only in origin/batch/b (1)');
      await waitText('#branch-comparison', 'Desktop fixture');
      await click('#dialog [data-action=close-dialog]');
      await branchMenu(batch[1]);
      await click(menuAction('branch-compare-files'));
      await assertDirectoryStats('#branch-comparison summary[title="docs"]', [2, 1]);
      await click('#branch-comparison [title="docs/notes.txt"]');
      await waitText('#branch-comparison-patch', '+second note');
      await click('#dialog [data-action=close-dialog]');

      git(remote,'update-ref','refs/heads/batch/a',statsHead);
      await branchMenu(batch[1]);
      await click(menuAction('branch-update-selected'));
      await until(() => git(repo,'rev-parse','refs/remotes/origin/batch/a').trim()===statsHead, 'selected remote updated');
      await waitText('#log-rows','Desktop fixture');
      await click(remoteRow(batch[1]),1,2);
      assert.deepEqual(await selected(),refs.slice(0,1));
      await click(remoteRow(batch[0]));
      await click(remoteRow(batch[2]),1,8);
      assert.deepEqual(await selected(),refs);
      await branchMenu(batch[2]);
      assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify(menuAction('branch-compare-selected'))})`),false);
      await click(menuAction('branch-delete-selected'));
      await waitText('#dialog[open] .deletion-tools', '3 branches');
      assert.deepEqual(await choices(),batch.map(name=>[name,false,false]));
      await click(selectAll);
      assert.deepEqual(await choices(),batch.map(name=>[name,true,false]));
      await click('#dialog [data-action=close-dialog]');
      assert.ok(batch.every(name=>heads(remote).includes(name)));
      await evaluate(`document.querySelector(${JSON.stringify(remoteRow('docs/alpha'))}).focus({preventScroll:true})`);
      for(const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{type,key:'Delete',
        code:'Delete',windowsVirtualKeyCode:46,modifiers:1});
      await waitText('#dialog[open] .deletion-tools', '3 branches');
      await click('#dialog input[value="batch/b"]');
      await confirm(batch[2]);
      assert.ok(batch.every(name=>!heads(remote).includes(name)));
      assert.ok(heads(repo).includes('batch/a')&&heads(repo).includes('batch/c')&&!heads(repo).includes('batch/b'));

      await click(action('branch:local:main'));
      await click(action('branch:local:batch/c'),1,2);
      await click(action('branch:local:spare-alias'),1,2);
      await click(action('branch:local:zulu'),1,2);
      await click('#branch-delete-selected');
      await waitText('#dialog[open] .deletion-row.kept','main');
      await waitText('#dialog .deletion-tools','1 branch');
      await noDetails();
      const checkedTrees = () => evaluate('document.querySelectorAll("#dialog [name=removeWorktree]:checked").length');
      const linkedCount = 2;
      await click(selectAll);
      assert.equal(await checkedTrees(),linkedCount);
      assert.equal(await evaluate('document.querySelector("#dialog [name=forceLocal]").checked'),false);
      await waitText('#dialog .deletion-tools','3 branches · 2 worktrees');
      await click(selectAll);
      assert.equal(await checkedTrees(),0);
      await click('#dialog button[type=submit]');
      await until(() => !heads(repo).includes('batch/c'), 'eligible local branch deleted');
      assert.ok(heads(repo).includes('main')&&heads(repo).includes('spare-alias'));
      assert.ok(fs.existsSync(branchChoiceWorktree)&&fs.existsSync(reverseWorktree));
      console.log('PASS Select all and Clear all cover optional worktrees and local branches without force or protected rows');
      console.log('PASS Ctrl and Shift branch selection, two-branch history and file Diff, update and confirmed batch deletion');

      const unmergedTip=git(repo,'commit-tree',statsHead+'^{tree}','-p',statsHead,'-m','Unmerged local work').trim();
      const unmergedBranches=['force-delete-a','force-delete-b'];
      for(const name of unmergedBranches) {
        git(repo,'branch','--no-track',name,unmergedTip);
        git(repo,'config','branch.'+name+'.remote','origin');
        git(repo,'config','branch.'+name+'.merge','refs/heads/'+name);
      }
      await click(action('branch:local:force-delete-a'));
      await click(action('branch:local:force-delete-b'),1,2);
      await click('#branch-delete-selected');
      const force='#dialog [name=forceLocal]';
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(force)})?.checked`),false);
      await click('#dialog button[type=submit]');
      await waitText('#console-output','Branch batch: 0 succeeded, 2 failed');
      await waitText('#console-output',"Delete force-delete-a: error:");
      await waitText('#console-output','is not fully merged');
      assert.ok(unmergedBranches.every(name=>heads(repo).includes(name)));
      await click('#branch-delete-selected');
      await click(force);
      await click('#dialog button[type=submit]');
      await until(() => unmergedBranches.every(name=>!heads(repo).includes(name)), 'explicit force deletion completed');
      console.log('PASS default deletion keeps unmerged branches, batch report explains why and explicit force deletes both');

      const linkedRow=action('branch:local:spare-alias');
      const removeTree='#dialog [name=removeWorktree]';
      const openLinkedDelete = async () => {
        await click(linkedRow,1,0,'right');
        await click(menuAction('branch-delete:local:spare-alias'));
        await waitText('#dialog[open] .deletion-row', 'spare-alias');
        await noDetails();
        assert.equal(await evaluate('document.querySelector("#dialog [name=removeWorktree]").checked'),false);
        assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
      };
      await openLinkedDelete();
      await click(force);
      assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
      await click(removeTree);
      await click('#dialog [data-action=close-dialog]');
      assert.ok(heads(repo).includes('spare-alias')&&fs.existsSync(branchChoiceWorktree));
      await openLinkedDelete();
      await click(removeTree);
      await waitText('#dialog button[type=submit]','Delete both');
      await click('#dialog button[type=submit]');
      await until(() => !fs.existsSync(branchChoiceWorktree)&&!heads(repo).includes('spare-alias'), 'linked directory and branch removed');
      await until(() => evaluate('!document.querySelector('+JSON.stringify('#tree-items '+linkedRow)+')'), 'linked branch removed from the branch tree');
      assert.ok(!git(repo,'worktree','list','--porcelain').includes('refs/heads/spare-alias'));
      console.log('PASS branch context menu confirms exact worktree path, cancellation, mixed selection and removal');
      await click(action('branch:all'));
      console.log('PASS alphabetic folder-first branch tree, remote-only and selected local deletion, worktree protection');
      await click('#tab-worktrees');
      const reverseRow=action('worktree:'+reverseWorktree);
      const removeFromTree=async()=>{
        await click(reverseRow,1,0,'right');
        await activate(menuAction('worktree-remove'));
        await waitText('#dialog[open] .deletion-row','zulu');
        await noDetails();
        assert.equal(await evaluate('document.querySelector("#dialog [name=deleteLocal]").checked'),false);
      };
      const linkedBranch='#dialog input[name=deleteLocal]';
      await removeFromTree();
      await click(linkedBranch);
      await click(force);
      await click(linkedBranch);
      assert.equal(await evaluate('document.querySelector("#dialog [name=forceLocal]").checked'),false);
      await click('#dialog [data-action=close-dialog]');
      assert.ok(fs.existsSync(reverseWorktree)&&heads(repo).includes('zulu'));
      await removeFromTree();
      await click(linkedBranch);
      await click('#dialog button[type=submit]');
      // Windows Git can hold the config file until the branch command finishes.
      await waitText('#notifications .task-row:first-child[data-status=completed]',reverseWorktree);
      assert.ok(!fs.existsSync(reverseWorktree)&&!heads(repo).includes('zulu'));
      await until(()=>evaluate('!document.querySelector('+JSON.stringify('#left-panel '+reverseRow)+')'),'worktree list refresh');
      assert.ok(heads(remote).includes('zulu'));
      await click('#tab-log');
      await waitText('#log-rows','Desktop fixture');
      console.log('PASS worktree right-click removal deletes the opted-in local branch and preserves its remote');

      const pair=['review-linked','review-plain'];
      const linkedDir=path.join(base,'review & 目录');
      git(repo,'worktree','add','-b',pair[0],linkedDir);
      git(repo,'branch','--no-track',pair[1]);
      git(repo,'push','-u','origin',...pair);
      await waitText('#tree-items', 'review-plain');
      await click(remoteRow(pair[0]));
      await click(remoteRow(pair[1]),1,2);
      await branchMenu(pair[1]);
      await click(menuAction('branch-delete-selected'));
      await waitText('#dialog[open] .deletion-list','Local + Worktree');
      await noDetails();
      assert.deepEqual(await choices(),pair.map(name=>[name,false,false]));
      await click('#dialog input[data-with-worktree]');
      assert.deepEqual(await choices(),[[pair[0],true,false],[pair[1],false,false]]);
      await click(selectAll);
      assert.deepEqual(await choices(),pair.map(name=>[name,true,false]));
      await waitText('#dialog .deletion-tools','4 branches · 1 worktree');
      await waitText('#dialog button[type=submit]','Delete branches and worktree');
      await click('#dialog button[type=submit]');
      await until(()=>!fs.existsSync(linkedDir)&&pair.every(name=>!heads(repo).includes(name)&&!heads(remote).includes(name)),
        'remote batch removes the selected tracked branches and linked checkout');
      await until(()=>evaluate('!document.querySelector('+JSON.stringify('#tree-items '+remoteRow(pair[1]))+')'),'remote row disappears');
      assert.ok(heads(repo).includes('main')&&heads(remote).includes('main'));
      await click(action('branch:all'));
      console.log('PASS remote multiselect includes a linked local checkout alongside a regular local branch');
    }

    async function phaseTwo() {
      const byAction = (key) => '[data-action=' + JSON.stringify(key) + ']';
      const act = (key) => click(byAction(key));
      const exists = (sel) =>
        until(() => evaluate('!!document.querySelector(' + JSON.stringify(sel) + ')?.getClientRects().length'), sel);
      const field = (name, value) =>
        evaluate(
          'document.querySelector(' +
            JSON.stringify('#dialog [name=' + JSON.stringify(name) + ']') +
            ').value=' +
            JSON.stringify(value),
        );
      const submit = async () => {
        await click('#dialog [form="operation-form"]');
        await until(async () => {
          const error = await evaluate('document.querySelector("#operation-error")?.textContent');
          if (error) throw Error(error);
          return evaluate('!document.querySelector("#dialog").open');
        }, 'operation completed');
      };
      const repoHead = () => git(repo, 'rev-parse', 'HEAD').trim();
      const close = () => act('close-dialog');
      const write = (file, value) => fs.writeFileSync(path.join(repo, file), value);

      const stashedLines = 550;
      const stashText = Array.from({ length: stashedLines }, (_, i) => 'stashed note ' + (i + 1)).join('\n') + '\n';
      const stashTotals = [stashedLines, fs.readFileSync(path.join(repo, 'docs/notes.txt'), 'utf8').trimEnd().split('\n').length];
      write('docs/notes.txt', stashText);
      git(repo, 'stash', 'push', '-m', 'Directory stash', '--', 'docs/notes.txt');
      await act('tab:stash');
      const stashFolder = 'summary[title="docs"]';
      await assertDirectoryStats('.storage-files ' + stashFolder, stashTotals);
      const savedSplit = '.storage-body [data-pane-drag="files"]';
      await exists(savedSplit);
      await until(() => evaluate('!!document.querySelector("#diff-dock .diff-virtual-lines[data-range]")'), 'large stash Diff loaded');
      const measureStash = () => evaluate(`(() => {
        const splitter = document.querySelector(${JSON.stringify(savedSplit)});
        const {x, y, width, height} = splitter.getBoundingClientRect();
        const pane = document.querySelector('#diff-dock .code-pane');
        const lines = pane.querySelectorAll('.diff-virtual-lines[data-range]');
        return {x: x + width / 2, y: y + height / 2, files: document.querySelector('#saved-files').offsetHeight,
          diff: document.querySelector('#diff-dock').offsetHeight, max: Number(splitter.getAttribute('aria-valuemax')),
          renderedThrough: Math.max(...Array.from(lines,line=>Number(line.dataset.range.split(':')[1])))};
      })()`);
      async function dragSavedFiles(delta) {
        const {x,y} = await measureStash();
        await call('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', buttons:1, clickCount:1});
        await call('Input.dispatchMouseEvent', {type:'mouseMoved', x, y:y+delta, button:'none', buttons:1});
        await call('Input.dispatchMouseEvent', {type:'mouseReleased', x, y:y+delta, button:'left', buttons:0, clickCount:1});
      }
      const beforeResize = await measureStash();
      await dragSavedFiles(96);
      const expandedFiles = await measureStash();
      assert.equal(expandedFiles.files, beforeResize.files + 96);
      assert.equal(expandedFiles.diff, beforeResize.diff - 96);
      await until(async () => (await measureStash()).renderedThrough < beforeResize.renderedThrough, 'Diff rows follow the smaller viewport');
      await dragSavedFiles(-32);
      const restoredDiff = await measureStash();
      assert.equal(restoredDiff.files, expandedFiles.files - 32);
      assert.equal(restoredDiff.diff, expandedFiles.diff + 32);
      await menuKey('ArrowUp', 38);
      const keyboardHeight = restoredDiff.files - 16;
      assert.equal((await measureStash()).files, keyboardHeight);
      await until(() => readPrefs().paneLayouts?.[current]?.stash?.files === keyboardHeight, 'stash divider height saved');
      assert.ok((await measureStash()).max > keyboardHeight);
      await act('details-directories:collapse');
      assert.equal(await evaluate('document.querySelector(".storage-files .path-details").open'), false);
      await assertDirectoryStats('.storage-files .path-details:not([open]) > ' + stashFolder, stashTotals);
      await click('#diff-dock [data-action="diff-files"]');
      await click('#popover [title="docs/notes.txt"]');
      assert.equal(await evaluate('document.querySelector(".storage-files .path-details").open'), true);
      git(repo, 'stash', 'apply');
      await act('tab:changes');
      await exists(byAction('file:working:docs/notes.txt'));
      await act('tab:stash');
      await act('storage:shelf');
      await act('shelf-new');
      await exists('#dialog [name=name]');
      const nestedFile = '#dialog .path-details input[value="docs/notes.txt"]';
      await exists(nestedFile);
      await click('#dialog ' + actionSelector('details-directories:collapse'));
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(nestedFile)}).checked`),true);
      await click('#dialog ' + actionSelector('details-directories:expand'));
      await exists(nestedFile);
      await field('name', 'Shelved engine');
      await evaluate(
        'document.querySelectorAll("#dialog [name=paths]").forEach(el=>el.checked=el.value==="engine file.txt")',
      );
      await submit();
      await waitText('#workspace', 'Shelved engine');
      assert.doesNotMatch(git(repo, 'diff'), /updated second hunk/);
      assert.ok(fs.existsSync(path.join(repo, 'watched.txt')));
      await click('[data-action^="shelf-review:"]');
      await waitText('#dialog', 'updated second hunk');
      await close();
      await click('[data-action^="shelf-rename:"]');
      await field('name', 'Restored shelf');
      await submit();
      await reload();
      await waitText('#status', 'Local repository');
      await act('tab:stash');
      await exists(savedSplit);
      await until(() => evaluate('!!document.querySelector("#diff-dock .diff-virtual-lines[data-range]")'), 'stash Diff restored');
      assert.equal((await measureStash()).files, keyboardHeight);
      git(repo, 'stash', 'drop');
      console.log('PASS saved-files divider resizes both panes by mouse and keyboard, redraws large diffs and restores its saved height');
      await act('storage:shelf');
      await waitText('#workspace', 'Restored shelf');
      await click('[data-action^="shelf-apply:"]');
      await submit();
      assert.match(git(repo, 'diff'), /updated second hunk/);
      console.log('PASS persistent selected-file Shelf, preview, rename and unshelve');

      await act('tab:changes');
      await act('changelists');
      await act('list-create');
      await field('name', 'Engine');
      await submit();
      await act('changelists');
      await act('list-move:Engine');
      await exists(nestedFile);
      await evaluate(
        'document.querySelectorAll("#dialog [name=paths]").forEach(el=>el.checked=el.value==="engine file.txt")',
      );
      await submit();
      git(repo, 'add', 'watched.txt');
      await act('changelists');
      await act('list-commit:Engine');
      await field('message', 'Changelist commit');
      await submit();
      assert.equal(git(repo, 'log', '-1', '--format=%s').trim(), 'Changelist commit');
      assert.equal(git(repo, 'diff', '--cached', '--name-only').trim(), 'watched.txt');
      git(repo, 'commit', '-m', 'Other staged work');
      git(repo, 'restore', 'docs/notes.txt');
      console.log('PASS changelist commit isolates unrelated staged changes');

      git(repo, 'branch', 'linked');
      await act('tab:worktrees');
      await until(async () => {
        await act('worktree-add');
        if (
          await evaluate(
            '!!document.querySelector("#dialog [name=branch] option[value=linked]")||Array.from(document.querySelectorAll("#dialog [name=branch] option")).some(o=>o.value==="linked")',
          )
        )
          return true;
        if (await evaluate('document.querySelector("#dialog").open')) await close();
        return false;
      }, 'linked branch available');
      assert.equal(await evaluate(`document.querySelector('#dialog [name=branch] optgroup[label="docs/"] option[value="docs/sub/z"]')?.textContent`), 'sub/z');
      const linked = path.join(base, 'linked worktree, 目录 & cache');
      await field('path', linked);
      await field('branch', 'linked');
      await submit();
      await waitText('#workspace', 'linked worktree');
      await click('.master-row[data-action^="worktree:"]:last-child');
      await act('worktree-lock');
      await until(
        () => git(repo, 'worktree', 'list', '--porcelain').includes('locked'),
        'worktree locked',
      );
      await waitText(byAction('worktree-lock'), 'Unlock');
      await act('worktree-lock');
      await until(
        () => !git(repo, 'worktree', 'list', '--porcelain').includes('locked'),
        'worktree unlocked',
      );
      const currentTab = () => evaluate('document.querySelector(".project-tab.current").dataset.tabId');
      const openFolderMenu = async id => {
        await click('#project-' + id, 1, 0, 'right');
        const item = '#popover ' + byAction('open-in-explorer:' + id);
        await waitText(item, 'Open in File Explorer');
        return item;
      };
      let linkedId;
      if (process.platform === 'win32') {
        const explorer = (...args) => execFileSync('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'RemoteSigned', '-File',
          path.join(__dirname, 'explorer-folder.ps1'), ...args,
        ], {encoding: 'utf8', windowsHide: true, timeout: 25000}).trim();
        const projectTabs = () => evaluate('Array.from(document.querySelectorAll(".project-tab"), tab => tab.dataset.tabId)');
        const tabsBefore = await projectTabs();
        await waitText(byAction('worktree-lock'), 'Lock');
        if (!interactive) {
          await evaluate(`(() => {
            const fetch = window.fetch;
            window.worktreeFolderQA = {fetch, requests:[]};
            window.fetch = (input, options) => {
              if (!String(input).endsWith('/open_repository_folder')) return fetch.call(window,input,options);
              window.worktreeFolderQA.requests.push(JSON.parse(options.body));
              return Promise.resolve(new Response('null', {headers:{'content-type':'application/json','Tauri-Response':'ok'}}));
            };
          })()`);
        }
        for (const directory of [repo, linked]) {
          await click(byAction('worktree:' + directory), 1, 0, 'right');
          const item = '#popover ' + byAction('worktree-folder:' + directory);
          await waitText(item, 'Open in File Explorer');
          const existing = interactive ? explorer() : '';
          await activate(item);
          if (interactive) {
            const args = ['-ExpectedFolder', directory];
            if (existing) args.push('-ExistingWindows', existing);
            explorer(...args);
          }
          assert.equal(await currentTab(), current);
        }
        if (!interactive) {
          const requests = await evaluate('window.worktreeFolderQA.requests');
          assert.deepEqual(requests, [repo, linked].map(worktree => ({id:current, worktree})));
          await evaluate('window.fetch = window.worktreeFolderQA.fetch; delete window.worktreeFolderQA');
        }
        assert.deepEqual(await projectTabs(), tabsBefore);
        console.log('PASS Worktree context menus target current and linked roots without opening project tabs');

        git(repo, 'config', 'extensions.worktreeConfig', 'true');
        git(linked, 'config', '--worktree', 'user.name', 'Linked QA');
        git(linked, 'config', '--worktree', 'user.email', 'linked-qa@example.invalid');
        await act('worktree-open');
        await waitText('#status-repo', linked);
        await checkAuthor('Linked QA <linked-qa@example.invalid>');
        linkedId = await currentTab();
        assert.notEqual(linkedId, current);
        await click('#project-' + current);
        await checkAuthor('Gitroom QA <gitroom-qa@example.invalid>');
        await until(() => {
          const saved = readPrefs();
          return saved.project === current && saved.open.includes(linkedId);
        }, 'both project tabs saved');
        const tabOrder = await projectTabs();
        const recent = readPrefs().age;
        const dragTab = async (id, target, cancel = false) => {
          const [x, y] = await pointerPosition('#project-' + id);
          const [endX, endY] = await pointerPosition(target);
          await movePointer(x, y);
          await call('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', buttons:1, clickCount:1});
          await movePointer(endX, endY, 1);
          assert.ok(await evaluate('!!document.querySelector("#project-tabs.is-sorting .is-dragged")'));
          if (cancel) {
            for (const type of ['keyDown','keyUp']) {
              await call('Input.dispatchKeyEvent', {type, key:'Escape', code:'Escape'});
            }
          }
          await call('Input.dispatchMouseEvent', {
            type:'mouseReleased', x:endX, y:endY, button:'left', buttons:0, clickCount:1,
          });
          assert.equal(await currentTab(), current);
        };
        const reordered = [linkedId, ...tabOrder.filter(id => id !== linkedId)];
        await dragTab(linkedId, '#project-' + tabOrder[0], true);
        assert.deepEqual(await projectTabs(), tabOrder);
        await dragTab(linkedId, '#project-' + tabOrder[0]);
        assert.deepEqual(await projectTabs(), reordered);
        await dragTab(linkedId, byAction('close-project:' + current));
        assert.deepEqual(await projectTabs(), tabOrder);
        await dragTab(linkedId, '#project-' + tabOrder[0]);
        await until(() => JSON.stringify(readPrefs().open) === JSON.stringify(reordered), 'project tab order saved');
        assert.deepEqual(readPrefs().age, recent);
        assert.equal(readPrefs().project, current);
        await reload();
        await waitText('#log-rows', 'Desktop fixture');
        await checkAuthor('Gitroom QA <gitroom-qa@example.invalid>');
        assert.deepEqual(await projectTabs(), reordered);
        assert.equal(await currentTab(), current);
        console.log('PASS project tab drag in both directions, Escape, close target, preserved active project and saved order');

        for (const [tab, directory] of [[linkedId, linked], [current, repo]]) {
          const item = await openFolderMenu(tab);
          assert.equal(await currentTab(), current);
          if (interactive) {
            const existing = explorer();
            await click(item);
            const args = ['-ExpectedFolder', directory];
            if (existing) args.push('-ExistingWindows', existing);
            explorer(...args);
          } else {
            for (const type of ['keyDown', 'keyUp']) {
              await call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape' });
            }
            await until(() => evaluate('document.querySelector("#popover").hidden'), 'project menu dismissed');
          }
          assert.equal(await currentTab(), current);
        }
        if (!interactive) {
          await click('#project-' + linkedId);
          await checkAuthor('Linked QA <linked-qa@example.invalid>');
          await click('#project-' + current);
          await checkAuthor('Gitroom QA <gitroom-qa@example.invalid>');
        }
        await act('tab:worktrees');
        await act('worktree:' + linked);
      }
      const worktreeRow = byAction('worktree:' + linked);
      const requestRemoval = async () => {
        await click(worktreeRow, 1, 0, 'right');
        await activate('#popover ' + byAction('worktree-remove'));
        await waitText('#dialog[open] .deletion-row', 'linked');
        assert.equal(await evaluate('document.querySelector("#dialog [name=deleteLocal]").checked'),false);
      };
      const removal = '#notifications .task-row:first-child';
      const marker = path.join(linked, 'untracked.txt');
      fs.writeFileSync(marker, 'preserve local changes');
      await requestRemoval();
      await close();
      assert.equal(await evaluate('document.querySelectorAll("#notifications .task-row[data-status=running]").length'), 0);
      await requestRemoval();
      await submit();
      await waitText(removal + '[data-status=failed] .task-error', 'git worktree');
      assert.ok(await evaluate(`(() => {
        const pane=document.querySelector('#notifications').getBoundingClientRect();
        const nav=document.querySelector('.navigation').getBoundingClientRect();
        return Math.abs(pane.right-innerWidth)<=1 && Math.abs(pane.top-nav.bottom)<=1;
      })()`));
      await waitText(removal+' .task-tools','View log');
      await click(removal+' .task-tools button');
      await waitText('#worktree-summary .tree-file', 'untracked.txt');
      await waitText('#worktree-summary .tree-local .plus','+1');
      await waitText('#worktree-summary .tree-revision', 'linked');
      assert.equal(await currentTab(),current);
      console.log('PASS right-side notification opens the failed worktree with per-file line counts');
      assert.equal(fs.readFileSync(marker, 'utf8'), 'preserve local changes');
      await exists(worktreeRow);
      fs.unlinkSync(marker);

      // Hold the command before dispatch to check that the workspace is usable during removal.
      await evaluate(`(() => {
        const send = window.fetch;
        const qa = window.removeQA = { requests: [] };
        window.fetch = (url, options) => {
          if (String(url).endsWith('/workspace_tool')) {
            const {id,request} = JSON.parse(options.body);
            if (request.op === 'worktreeRemove') {
              qa.requests.push({id, path:request.path});
              return new Promise(resolve => {
                qa.release = () => {
                  window.fetch = send;
                  resolve(send.call(window,url,options));
                };
              });
            }
          }
          return send.call(window,url,options);
        };
      })()`);
      await requestRemoval();
      await submit();
      await waitText(removal + '[data-status=running]', linked);
      await exists('#notifications:not([hidden]) [role=progressbar]');
      await exists('#workspace [data-action=worktree-remove]:disabled');
      await click('#clear-finished');
      assert.equal(await evaluate('document.querySelectorAll("#notifications .task-row").length'), 1);
      await click('#notifications [aria-label="Collapse notifications"]');
      await exists('#notifications-toggle[aria-expanded=false] .task-progress');
      await act('tab:log');
      await exists('#log-table');
      await act('tab:worktrees');
      await click(worktreeRow, 1, 0, 'right');
      await exists('#popover [data-action=worktree-remove]:disabled');
      await menuKey('Escape', 27);
      assert.deepEqual(await evaluate('window.removeQA.requests'), [{id:current, path:linked}]);
      await evaluate('window.removeQA.release(); delete window.removeQA');
      await waitText(removal + '[data-status=completed]', linked);
      await until(() => evaluate(`!document.querySelector(${JSON.stringify(worktreeRow)})`), 'linked row removed');
      assert.ok(!fs.existsSync(linked));
      assert.equal(git(repo,'branch','--list','linked').trim(),'linked');
      await click('#notifications-toggle');
      await exists('#notifications:not([hidden]) .task-row[data-status=completed]');
      await click('#clear-finished');
      assert.equal(await evaluate('document.querySelectorAll("#notifications .task-row").length'), 0);
      await menuKey('Escape', 27);
      console.log('PASS background worktree removal, dirty worktree rejection, progress, duplicate protection and history');
      if (linkedId) {
        await click(await openFolderMenu(linkedId));
        await waitText('#toast', 'Repository folder is unavailable');
        assert.equal(await currentTab(), current);
        await act('close-project:' + linkedId);
        console.log(interactive
          ? 'PASS File Explorer opens the right-clicked current and inactive worktree roots, including after reload'
          : 'PASS File Explorer menu is available for both project tabs and reports a missing worktree');
      }
      await act('worktree-prune');
      await submit();
      console.log('PASS create, lock, unlock, remove and prune linked worktrees');

      const module = path.join(base, 'module source');
      fs.mkdirSync(module);
      git(module, 'init', '-b', 'main');
      git(module, 'config', 'user.name', 'QA');
      git(module, 'config', 'user.email', 'qa@example.invalid');
      fs.writeFileSync(path.join(module, 'module.txt'), 'module\n');
      git(module, 'add', '.');
      git(module, 'commit', '-m', 'Module base');
      git(
        repo,
        '-c',
        'protocol.file.allow=always',
        'submodule',
        'add',
        pathToFileURL(module).href,
        'deps/mod',
      );
      git(repo, 'commit', '-m', 'Add module');
      git(repo, 'submodule', 'deinit', '-f', '--', 'deps/mod');
      await act('submodules');
      await waitText('#dialog', 'Uninitialized');
      await exists('#dialog .path-details summary[title="deps"]');
      await evaluate(
        'window.previousModuleButton=document.querySelector(\'[data-action="module-sync:deps/mod"]\')',
      );
      await act('module-sync:deps/mod');
      await until(
        () => evaluate('!window.previousModuleButton.isConnected'),
        'submodule URL synchronized',
      );
      await act('module-update:deps/mod');
      await until(() => fs.existsSync(path.join(repo, 'deps/mod/module.txt')), 'submodule initialized');
      await waitText('#dialog', 'Worktree ' + git(module, 'rev-parse', 'HEAD').trim());
      await close();
      console.log('PASS submodule discovery, sync and initialization');

      git(repo, 'switch', '-c', 'conflict-source');
      write('conflict.txt', 'incoming text\n');
      git(repo, 'add', '.');
      git(repo, 'commit', '-m', 'Incoming side');
      git(repo, 'switch', 'main');
      write('conflict.txt', 'local text\n');
      git(repo, 'add', '.');
      git(repo, 'commit', '-m', 'Local side');
      assert.throws(() => git(repo, 'merge', 'conflict-source'));
      await act('tab:changes');
      await exists(byAction('resolve-file:conflict.txt'));
      await act('resolve-file:conflict.txt');
      await waitText('#dialog', 'incoming text');
      await exists(byAction('merge-choice:theirs:0'));
      await act('merge-choice:theirs:0');
      await submit();
      assert.equal(git(repo, 'ls-files', '-u', '--', 'conflict.txt'), '');
      await act('operation-continue');
      await until(() => !fs.existsSync(path.join(repo, '.git', 'MERGE_HEAD')), 'merge continued');
      assert.match(git(repo, 'show', 'HEAD:conflict.txt'), /incoming text/);
      console.log('PASS three-way merge, per-conflict selection, stage and continue');

      for (const f of ['alpha', 'beta', 'gamma', 'delta']) {
        write(f + '.txt', f + '\n');
        git(repo, 'add', '--', f + '.txt');
        git(repo, 'commit', '-m', f);
      }
      const first = git(repo, 'rev-parse', 'HEAD~3').trim();
      await act('tab:log');
      await waitText('#log-rows', 'delta');
      await exists(byAction('commit:' + first));
      const point = await evaluate(
        '(()=>{const r=document.querySelector(' +
          JSON.stringify(byAction('commit:' + first)) +
          ').getBoundingClientRect();return [r.x+45,r.y+r.height/2]})()',
      );
      for (const type of ['mousePressed', 'mouseReleased'])
        await call('Input.dispatchMouseEvent', {
          type,
          x: point[0],
          y: point[1],
          button: 'right',
          buttons: type === 'mousePressed' ? 2 : 0,
          clickCount: 1,
        });
      await act('rebase-interactive');
      await exists('#dialog .rebase-step');
      await act('step-up:1');
      await field('action-0', 'reword');
      await field('message-0', 'Edited beta');
      await field('action-1', 'squash');
      await field('message-1', 'Combined alpha and beta');
      await field('action-2', 'drop');
      await submit();
      assert.equal(git(repo, 'log', '-2', '--format=%s').trim(), 'delta\nCombined alpha and beta');
      assert.ok(!fs.existsSync(path.join(repo, 'gamma.txt')));
      assert.ok(fs.existsSync(path.join(repo, 'alpha.txt')));
      console.log('PASS interactive rebase reorders, rewords, squashes and drops real commits');

      // Reordering two edits to the same line makes Git pause in the sequencer.
      write('conflict.txt', 'first edit\n');
      git(repo, 'commit', '-am', 'edit one');
      const conflictStart = repoHead();
      write('conflict.txt', 'second edit\n');
      git(repo, 'commit', '-am', 'edit two');
      const preRebase = repoHead();
      await waitText('#log-rows', 'edit two');
      const showPlan = async () => {
        const coords = await evaluate(
          '(()=>{const n=document.querySelector(' +
            JSON.stringify(byAction('commit:' + conflictStart)) +
            ');n.scrollIntoView({block:"nearest"});const r=n.getBoundingClientRect();return [r.x+45,r.y+r.height/2]})()',
        );
        for (const type of ['mousePressed', 'mouseReleased'])
          await call('Input.dispatchMouseEvent', {
            type,
            x: coords[0],
            y: coords[1],
            button: 'right',
            buttons: type === 'mousePressed' ? 2 : 0,
            clickCount: 1,
          });
        await act('rebase-interactive');
        await exists('#dialog .rebase-step');
        await act('step-up:1');
        await until(()=>evaluate('document.querySelector("#dialog [name=message-0]")?.value==="edit two"'),'reordered conflict plan');
        await click('#dialog [form="operation-form"]');
        await until(() => git(repo, 'ls-files', '-u').includes('conflict.txt'), 'rebase conflict');
        await until(
          () => evaluate('!document.querySelector("#dialog").open'),
          'rebase dialog dismissed',
        );
        await act('tab:changes');
      };
      await showPlan();
      await exists(byAction('operation-abort'));
      await act('operation-abort');
      await submit();
      assert.equal(repoHead(), preRebase);
      await act('tab:log');
      await waitText('#log-rows', 'edit two');
      await showPlan();
      for (let i = 0; i < 2 && fs.existsSync(path.join(repo, '.git', 'rebase-merge')); i++) {
        await exists(byAction('resolve-file:conflict.txt'));
        await act('resolve-file:conflict.txt');
        await exists('#merge-result');
        await field('result', 'accepted resolution ' + i + '\n');
        await submit();
        await act('operation-continue');
        await until(
          () =>
            !fs.existsSync(path.join(repo, '.git', 'rebase-merge')) ||
            git(repo, 'ls-files', '-u').includes('conflict.txt'),
          'sequencer progress',
        );
      }
      assert.ok(!fs.existsSync(path.join(repo, '.git', 'rebase-merge')));
      assert.match(git(repo, 'log', '-2', '--format=%s'), /edit one\nedit two/);
      console.log('PASS conflict recovery and abort during interactive rebase');

      if (!(await evaluate('!!document.querySelector("[data-action=terminal-new]")')))
        await click('#view-tools [data-action="console-toggle"]');
      assert.ok(await evaluate(`(() => {
        const drawer = document.querySelector('#console-drawer').getBoundingClientRect();
        const status = document.querySelector('#status').getBoundingClientRect();
        return drawer.height > 0 && Math.abs(drawer.bottom - status.top) <= 1 && Math.abs(status.bottom - innerHeight) <= 1;
      })()`), 'Console fits above the status bar');
      await act('terminal-new');
      await waitText('.interactive-terminal .xterm-rows', '>');
      await evaluate('document.querySelector(".xterm-helper-textarea").focus()');
      await call('Input.insertText', {
        text: "Set-Content -LiteralPath 'terminal-proof.txt' -Value 'ConPTY verified'",
      });
      for (const type of ['keyDown', 'keyUp'])
        await call('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          text: type === 'keyDown' ? '\r' : '',
        });
      await until(
        () => fs.existsSync(path.join(repo, 'terminal-proof.txt')),
        'real terminal wrote to repository cwd',
      );
      assert.match(fs.readFileSync(path.join(repo, 'terminal-proof.txt'), 'utf8'), /ConPTY verified/);
      await call('Input.insertText', { text: 'exit 7' });
      for (const type of ['keyDown', 'keyUp'])
        await call('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          text: type === 'keyDown' ? '\r' : '',
        });
      await exists('.interactive-terminal[data-exit-code="7"]');
      await click('.console-tab.current [data-action^="console-close:"]');
      console.log('PASS optional ConPTY terminal input, output and session close');
    }

    async function verifyImageDiff() {
      diagnostics = () => evaluate(`JSON.stringify({
        dock: document.querySelector('#diff-dock')?.innerText,
        floating: document.querySelector('#diff-window-content')?.innerText,
        files: (document.querySelector('#commit-files') || document.querySelector('#saved-files') || document.querySelector('#left-panel'))?.innerText,
        requests: window.imagePreviewQA?.requests,
        localRequests: window.imagePreviewQA?.localRequests,
        stashRequests: window.imagePreviewQA?.stashRequests
      })`);
      const imageRepo = path.join(base, 'image-preview');
      fs.mkdirSync(imageRepo);
      git(imageRepo, 'init', '-b', 'main');
      git(imageRepo, 'config', 'commit.gpgsign', 'false');
      const raster = async (mime, width, height, fill) => {
        const url = await evaluate(`(() => {
          const canvas = document.createElement('canvas');
          canvas.width = ${width}; canvas.height = ${height};
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = ${JSON.stringify(fill)};
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          return canvas.toDataURL(${JSON.stringify(mime)});
        })()`);
        assert.ok(url.startsWith('data:' + mime + ';base64,'));
        return Buffer.from(url.split(',')[1], 'base64');
      };
      const oldImage = await raster('image/png', 2, 3, '#f02314');
      const newImage = await raster('image/png', 4, 2, '#1450f0');
      const webp = await raster('image/webp', 2, 4, 'rgba(55, 80, 195, 0.5)');
      const jpeg = await raster('image/jpeg', 3, 2, '#0af03c');
      const put = (file, bytes) => fs.writeFileSync(path.join(imageRepo, file), bytes);
      put('a-changed.PNG', oldImage);
      put('remove.webp', webp);
      put('rename-from.png', oldImage);
      put('text.png', 'beginning\nbefore text\n');
      git(imageRepo, 'add', '.');
      git(imageRepo, 'commit', '-m', 'Image baseline');
      const before = git(imageRepo, 'rev-parse', 'HEAD').trim();
      put('a-changed.PNG', newImage);
      fs.unlinkSync(path.join(imageRepo, 'remove.webp'));
      fs.renameSync(path.join(imageRepo, 'rename-from.png'), path.join(imageRepo, 'rename-to.png'));
      put('added.jpeg', jpeg);
      put('damaged.png', newImage.subarray(0, 33));
      put('text.png', 'beginning\nafter text\n');
      const tooManyPixels = Buffer.from(newImage);
      tooManyPixels.writeUInt32BE(4096, 16);
      tooManyPixels.writeUInt32BE(4096, 20);
      put('too-many-pixels.png', tooManyPixels);
      git(imageRepo, 'add', '.');
      git(imageRepo, 'commit', '-m', 'Image preview fixture');
      const after = git(imageRepo, 'rev-parse', 'HEAD').trim();

      // Hold an IPC response when testing rapid selection without changing the native command.
      await evaluate(`(() => {
        window.imagePreviewQA = { fetch: window.fetch, requests: [], localRequests: [], stashRequests: [], dragRequests: [], hold: false };
        window.fetch = (input, options) => {
          const qa = window.imagePreviewQA;
          const command = decodeURIComponent(String(input).split('/').at(-1));
          if (qa.captureDrag && command === 'plugin:window|start_dragging') {
            qa.dragRequests.push(JSON.parse(options.body).label);
            return Promise.resolve(new Response('null',{headers:{'content-type':'application/json','Tauri-Response':'ok'}}));
          }
          const result = qa.fetch.call(window, input, options);
          if (command !== 'revision_image_preview' && command !== 'local_image_preview') return result;
          const request = JSON.parse(options.body);
          if (command === 'local_image_preview') qa.localRequests.push(request);
          else if (request.stash) qa.stashRequests.push(request);
          else qa.requests.push(request.path);
          if (!qa.hold) return result;
          qa.hold = false;
          return new Promise(resolve => { qa.release = () => resolve(result); });
        };
      })()`);
      await click('.brand');
      await click('#popover ' + actionSelector('path'));
      await evaluate(`document.querySelector('#operation-form [name=path]').value = ${JSON.stringify(imageRepo)}`);
      await click('#dialog button[type=submit]');
      await waitText('#log-rows', 'Image preview fixture');
      const dock = '#diff-dock';
      const floating = '#diff-window-content';
      const pane = (surface, label) => `${surface} .image-pane[aria-label="${label} image"]`;
      const requestList = () => evaluate('window.imagePreviewQA.requests');
      const file = name => '#commit-files ' + actionSelector('file:commit:' + name);
      const size = async (surface, label, width, height, client = main) => {
        const selector = pane(surface, label) + ' canvas';
        await until(() => client.evaluate(`(() => {
          const canvas = document.querySelector(${JSON.stringify(selector)});
          return canvas?.width === ${width} && canvas?.height === ${height} && canvas.getClientRects().length;
        })()`), `${label} ${width}×${height} preview in ${surface}`);
      };
      const openPopup = async (action = 'diff-window') => {
        const existing = new Set((await targets()).map(item=>item.id));
        await click(`${dock} ${actionSelector(action)}`);
        const target = await until(async () => (await targets()).find(tab =>
          tab.type==='page' && tab.url.includes('/diff-window.html?instance=') && !existing.has(tab.id)), 'independent Diff WebView');
        const view = await connect(target);
        if (!interactive) await view.call('Emulation.setFocusEmulationEnabled',{enabled:true});
        await view.waitText('#diff-window:not([hidden]) .diff-window-header','Diff');
        const label = await view.evaluate('window.__TAURI_INTERNALS__.metadata.currentWindow.label');
        assert.match(label,/^diff-preview-\d+$/);
        assert.equal(await evaluate('document.querySelector("#diff-window").hidden'),true);
        return {...view,label,target};
      };
      const windowCommand = (view, command) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify('plugin:window|'+command)},
        {label:${JSON.stringify(view.label)}})`);
      const assertClosed = view => until(async () => !(await targets()).some(tab=>tab.id===view.target.id),'native Diff window closed');
      const pixel = (surface, label) => evaluate(`(() => {
        const source = document.querySelector(${JSON.stringify(pane(surface, label) + ' canvas')});
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(source, 0, 0);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      })()`);
      await waitText(`${dock} .image-columns`, 'Preview image');
      assert.deepEqual(await requestList(), []);
      await click(actionSelector('commit:' + before));
      await waitText(`${dock} .image-columns`, 'Preview image');
      await click(actionSelector('commit:' + after));
      await waitText(`${dock} .image-columns`, 'Preview image');
      assert.deepEqual(await requestList(), []);

      await click(`${dock} ${actionSelector('image-preview')}`);
      await size(dock, 'Before', 2, 3);
      await size(dock, 'After', 4, 2);
      assert.deepEqual(await pixel(dock, 'Before'), [240, 35, 20, 255]);
      assert.deepEqual(await pixel(dock, 'After'), [20, 80, 240, 255]);
      await waitText(pane(dock, 'Before') + ' .image-caption', before.slice(0, 8));
      await waitText(pane(dock, 'After') + ' .image-caption', after.slice(0, 8));
      await waitText(pane(dock, 'After') + ' .image-size','PNG');
      await waitText(pane(dock, 'Before') + ' .image-size','Before');
      assert.equal(await evaluate('document.querySelector("#diff-dock .hunk-nav")'), null);
      await click(`${dock} ${actionSelector('image-scale:original')}`);
      assert.equal(await evaluate('document.querySelector("#diff-dock .image-columns").dataset.imageScale'), 'original');
      await click(`${dock} ${actionSelector('image-scale:fit')}`);
      const dividerWidth = () => evaluate('Number(document.querySelector("#diff-dock [data-pane-drag=compare]").getAttribute("aria-valuenow"))');
      const split = await dividerWidth();
      await evaluate('document.querySelector("#diff-dock [data-pane-drag=compare]").focus()');
      for (const type of ['keyDown', 'keyUp']) {
        await call('Input.dispatchKeyEvent', {type, key:'ArrowRight', code:'ArrowRight', windowsVirtualKeyCode:39});
      }
      assert.ok(await dividerWidth() > split);
      const logPopup = await openPopup();
      await size(floating, 'After', 4, 2, logPopup);
      assert.equal(await logPopup.evaluate('getComputedStyle(document.querySelector("#diff-window-header")).cursor'),'default');
      await evaluate('window.imagePreviewQA.captureDrag = true');
      await logPopup.click('#diff-window-header');
      await until(() => evaluate(`window.imagePreviewQA.dragRequests.includes(${JSON.stringify(logPopup.label)})`), 'title starts the native window move');
      await evaluate('window.imagePreviewQA.captureDrag = false');
      if (process.platform === 'win32') {
        console.log(execFileSync('powershell.exe',[
          '-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',path.join(__dirname,'diff-window-position.ps1'),
          '-GitroomPid',String(child.pid),
        ],{encoding:'utf8',windowsHide:true,timeout:15000}).trim());
      }
      const fullscreen = '#diff-window-header ' + actionSelector('diff-fullscreen');
      await logPopup.activate(fullscreen);
      await until(() => windowCommand(logPopup,'is_fullscreen'),'native image fullscreen');
      await size(floating, 'Before', 2, 3, logPopup);
      await until(() => logPopup.evaluate('document.querySelector("#diff-window-header [data-action=diff-fullscreen]").title === "Restore floating window"'), 'fullscreen controls updated');
      await logPopup.activate(fullscreen);
      await until(async () => !(await windowCommand(logPopup,'is_fullscreen')), 'restored native image Diff');
      await logPopup.activate('#diff-window-header ' + actionSelector('diff-close-window'));
      await assertClosed(logPopup);
      await size(dock, 'After', 4, 2);
      assert.deepEqual(await requestList(), ['a-changed.PNG']);
      await click(`${dock} ${actionSelector('diff-collapse')}`);
      assert.equal(await evaluate('document.querySelectorAll(".image-canvas").length'), 0);
      await click(`${dock} ${actionSelector('diff-collapse')}`);
      await size(dock, 'After', 4, 2);

      const filePopup = await openPopup('diff-fullscreen');
      await until(() => windowCommand(filePopup,'is_fullscreen'),'detached fullscreen directly from the dock');
      await filePopup.activate(fullscreen);
      await until(async () => !(await windowCommand(filePopup,'is_fullscreen')), 'restore before choosing a file');
      await filePopup.click(`${floating} ${actionSelector('diff-files')}`);
      await filePopup.click('#popover [title="text.png"]');
      await filePopup.waitText(`${floating} .diff-columns`,'after text');
      await filePopup.click(`${floating} ${actionSelector('diff-mode:side')}`);
      assert.equal(await filePopup.evaluate('document.querySelectorAll("#diff-window-content .code-pane").length'),2);
      const popupDivider = () => filePopup.evaluate('Number(document.querySelector("#diff-window-content [data-pane-drag=compare]").getAttribute("aria-valuenow"))');
      const beforeResize = await popupDivider();
      await filePopup.evaluate('document.querySelector("#diff-window-content [data-pane-drag=compare]").focus()');
      for (const type of ['keyDown','keyUp']) {
        await filePopup.call('Input.dispatchKeyEvent',{type,key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
      }
      assert.ok(await popupDivider() > beforeResize);
      await windowCommand(filePopup,'close');
      await assertClosed(filePopup);
      await waitText(`${dock} .diff-columns`,'after text');
      console.log('PASS native Diff file picker, text panes, default drag pointer, fullscreen and redocking');

      await click(file('added.jpeg'));
      await size(dock, 'After', 3, 2);
      await waitText(pane(dock, 'Before'), 'File does not exist');
      await click(file('remove.webp'));
      await size(dock, 'Before', 2, 4);
      assert.equal((await pixel(dock, 'Before'))[3], 128);
      await waitText(pane(dock, 'After'), 'File does not exist');
      await click(file('rename-to.png'));
      await waitText(pane(dock, 'Before') + ' .image-source', 'rename-from.png');
      await size(dock, 'Before', 2, 3);
      await size(dock, 'After', 2, 3);
      await click(file('damaged.png'));
      await waitText(pane(dock, 'After'), 'Could not decode this image');
      await click(file('too-many-pixels.png'));
      await waitText(pane(dock, 'After'), 'preview dimensions limit');

      await evaluate('window.imagePreviewQA.hold = true');
      await click(file('a-changed.PNG'));
      await until(() => evaluate('Boolean(window.imagePreviewQA.release)'), 'held image IPC');
      await evaluate(`(() => {
        for (const selector of ${JSON.stringify([file('added.jpeg'), file('remove.webp')])}) {
          document.querySelector(selector).click();
        }
        window.imagePreviewQA.release();
      })()`);
      await size(dock, 'Before', 2, 4);
      await waitText(pane(dock, 'After'), 'File does not exist');
      assert.deepEqual((await requestList()).slice(-2), ['a-changed.PNG', 'remove.webp']);
      await click(file('text.png'));
      await waitText(`${dock} .diff-columns`, 'after text');
      assert.equal(await evaluate('document.querySelectorAll(".image-canvas").length'), 0);
      assert.equal((await requestList()).includes('text.png'), false);
      console.log('PASS PNG pixels, JPEG addition, WebP transparency and deletion, rename, bounds, stale requests, and text Diff');

      const changedImage = 'a-changed.PNG';
      const untrackedImage = 'fresh.jpeg';
      const removedImage = 'rename-to.png';
      const workingSize = [5, 4];
      const refreshedSize = [6, 5];
      const workingImage = await raster('image/png', ...workingSize, '#24c36b');
      const refreshedImage = await raster('image/png', ...refreshedSize, '#19b8cf');
      const localFile = (side, name) => '#left-panel ' + actionSelector(`file:${side}:${name}`);
      const savedFile = name => '#saved-files ' + actionSelector('file:commit:' + name);
      const localRequests = () => evaluate('window.imagePreviewQA.localRequests');
      const stashRequests = () => evaluate('window.imagePreviewQA.stashRequests');
      const fileExists = selector => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      const versionLabel = (label, text) => waitText(pane(dock, label) + ' .image-caption code', text);

      put(changedImage, oldImage);
      git(imageRepo, 'add', '--', changedImage);
      put(changedImage, workingImage);
      put(untrackedImage, jpeg);
      fs.unlinkSync(path.join(imageRepo, removedImage));
      put('text.png', 'beginning\nlocal text diff\n');
      await click(actionSelector('tab:changes'));
      await until(() => fileExists(localFile('index', changedImage)), 'image in Staged');
      await until(() => fileExists(localFile('working', changedImage)), 'same image in Unstaged');
      await waitText(`${dock} .image-columns`, 'Preview image');
      assert.deepEqual(await localRequests(), []);

      await click(`${dock} ${actionSelector('image-preview')}`);
      await versionLabel('Before', 'HEAD');
      await versionLabel('After', 'Index');
      await size(dock, 'Before', 4, 2);
      await size(dock, 'After', 2, 3);
      assert.deepEqual(await pixel(dock, 'After'), [240, 35, 20, 255]);
      await click(localFile('working', changedImage));
      await versionLabel('Before', 'Index');
      await versionLabel('After', 'Working tree');
      await size(dock, 'Before', 2, 3);
      await size(dock, 'After', ...workingSize);
      assert.deepEqual((await localRequests()).slice(-2).map(({side}) => side), ['index', 'working']);
      const workingVersion = (await localRequests()).at(-1).version;
      put(changedImage, refreshedImage);
      await size(dock, 'After', ...refreshedSize);
      assert.ok((await localRequests()).at(-1).version > workingVersion);
      const changesPopup = await openPopup();
      await size(floating, 'After', ...refreshedSize, changesPopup);
      await changesPopup.click(`${floating} ${actionSelector('discard')}`);
      await changesPopup.waitText('#dialog[open]','Discard changes');
      await changesPopup.click('#dialog ' + actionSelector('close-dialog'));
      await changesPopup.activate('#diff-window-header ' + actionSelector('diff-close-window'));
      await assertClosed(changesPopup);
      await size(dock, 'After', ...refreshedSize);

      await click(localFile('working', removedImage));
      await size(dock, 'Before', 2, 3);
      await waitText(pane(dock, 'After'), 'File does not exist');
      await click(localFile('working', untrackedImage));
      await size(dock, 'After', 3, 2);
      await waitText(pane(dock, 'Before'), 'File does not exist');
      await click(`${dock} ${actionSelector('stage-file')}`);
      await until(() => fileExists(localFile('index', untrackedImage)), 'staged JPEG');
      await versionLabel('After', 'Index');
      await size(dock, 'After', 3, 2);
      await click(`${dock} ${actionSelector('unstage-file')}`);
      await until(() => fileExists(localFile('working', untrackedImage)), 'unstaged JPEG');
      await versionLabel('After', 'Working tree');
      await size(dock, 'After', 3, 2);
      await click(`${dock} ${actionSelector('discard')}`);
      await waitText('#dialog[open]', 'Discard changes');
      await click('#dialog ' + actionSelector('close-dialog'));
      await click(localFile('working', 'text.png'));
      await waitText(`${dock} .diff-columns`, 'local text diff');
      assert.equal((await localRequests()).some(({path}) => path === 'text.png'), false);
      console.log('PASS Changes shows distinct HEAD, index, and live working tree images with file actions');

      put('stash-note.txt', 'untracked text saved with images\n');
      await click(actionSelector('tab:stash'));
      await click(actionSelector('stash-new'));
      await evaluate('document.querySelector("#operation-form [name=name]").value = "Image preview stash"');
      await click('#dialog button[type=submit]');
      await waitText('#left-panel', 'Image preview stash');
      await until(() => fileExists(savedFile(untrackedImage)), 'untracked JPEG in stash');
      await waitText(`${dock} .image-columns`, 'Preview image');
      assert.deepEqual(await stashRequests(), []);
      put(changedImage, oldImage);
      await click(`${dock} ${actionSelector('image-preview')}`);
      await versionLabel('Before', 'Base');
      await versionLabel('After', 'Stash');
      await size(dock, 'Before', 4, 2);
      await size(dock, 'After', ...refreshedSize);
      assert.deepEqual(await pixel(dock, 'After'), [25, 184, 207, 255]);
      await click(savedFile(removedImage));
      await size(dock, 'Before', 2, 3);
      await waitText(pane(dock, 'After'), 'File does not exist');
      await click(savedFile(untrackedImage));
      await size(dock, 'After', 3, 2);
      await waitText(pane(dock, 'Before'), 'File does not exist');
      const stashPopup = await openPopup();
      await size(floating, 'After', 3, 2, stashPopup);
      const collapse = '#diff-window-header ' + actionSelector('diff-collapse');
      const expandedHeight = await stashPopup.evaluate('innerHeight');
      await stashPopup.activate(collapse);
      await until(() => stashPopup.evaluate('document.querySelector("#diff-window-content").hidden && innerHeight <= document.querySelector("#diff-window-header").offsetHeight + 1'), 'native Diff collapsed to its title bar');
      await stashPopup.activate(collapse);
      await size(floating, 'After', 3, 2, stashPopup);
      await until(() => stashPopup.evaluate(`Math.abs(innerHeight - ${expandedHeight}) <= 2`), 'native Diff restored its height');
      await stashPopup.click(`${floating} ${actionSelector('image-scale:original')}`);
      assert.equal(await stashPopup.evaluate('document.querySelector("#diff-window-content .image-columns").dataset.imageScale'), 'original');
      const closePreferences = path.join(appData,'window-close.json');
      const previousClose = fs.existsSync(closePreferences) ? fs.readFileSync(closePreferences) : null;
      fs.writeFileSync(closePreferences,JSON.stringify({action:'background',remember:true}));
      await windowCommand({label:'main'},'close');
      await assertClosed(stashPopup);
      assert.equal(await windowCommand({label:'main'},'is_visible'),false);
      await windowCommand({label:'main'},'show');
      if (previousClose) fs.writeFileSync(closePreferences,previousClose);
      else fs.unlinkSync(closePreferences);
      await size(dock, 'After', 3, 2);
      await click(savedFile('stash-note.txt'));
      await waitText(`${dock} .diff-columns`, 'untracked text saved with images');
      assert.equal(await evaluate('document.querySelectorAll(".image-canvas").length'), 0);
      assert.equal((await stashRequests()).some(({path}) => path === 'stash-note.txt'), false);
      await evaluate('window.fetch = window.imagePreviewQA.fetch; delete window.imagePreviewQA');
      console.log('PASS Stashes image Diff restores its height, redocks from the tray, and preserves text Diff');
    }
    await verifyImageDiff();

    async function verifyRecentProjectsMenu() {
      const trigger = '#recent-projects-trigger';
      const panel = '#recent-projects-submenu';
      const panelItem = id => panel + ' ' + actionSelector('project:' + id);
      const activeProject = () => evaluate('document.querySelector(".project-tab.current").dataset.tabId');
      const imageProject = await activeProject();
      const expanded = state => evaluate(`document.querySelector(${JSON.stringify(trigger)})?.getAttribute('aria-expanded') === '${state}' &&
        document.querySelector(${JSON.stringify(panel)})?.hidden === ${!state}`);
      async function hover(selector) {
        const [x,y] = await pointerPosition(selector);
        await movePointer(x,y);
      }

      await click('.brand');
      assert.ok(await expanded(false));
      await hover(trigger);
      await until(() => expanded(true), 'hover opens the recent projects submenu');
      const placement = await evaluate(`(() => {
        const parent = document.querySelector('#popover').getBoundingClientRect();
        const child = document.querySelector(${JSON.stringify(panel)}).getBoundingClientRect();
        return {overlap:parent.right-child.left, inView:child.right<=innerWidth && child.bottom<=innerHeight};
      })()`);
      assert.ok(placement.inView && Math.abs(placement.overlap) <= 2, JSON.stringify(placement));
      await waitText(panelItem(current), 'relay-engine');
      await waitText(panelItem(imageProject), 'image-preview');
      await hover(panelItem(current));
      assert.ok(await evaluate(`document.querySelector(${JSON.stringify(panelItem(current))}).matches(':hover')`));
      await hover('#popover > ' + actionSelector('path'));
      await until(() => expanded(false), 'hovering another root item closes the submenu');

      await hover(trigger);
      await click(panelItem(current));
      await until(async () => await activeProject() === current, 'recent projects switches the project');
      assert.ok(await evaluate('document.querySelector("#popover").hidden'));
      await click('#project-tabs ' + actionSelector('close-project:' + imageProject));
      assert.ok(await evaluate(`!document.getElementById(${JSON.stringify('project-' + imageProject)})`));

      await click('.brand');
      await menuKey('ArrowRight',39);
      await until(() => expanded(true), 'keyboard opens the submenu');
      assert.ok(await evaluate(`document.activeElement.closest(${JSON.stringify(panel)}) !== null`));
      await menuKey('ArrowLeft',37);
      assert.ok(await expanded(false));
      assert.equal(await evaluate('document.activeElement.id'),'recent-projects-trigger');
      await menuKey('ArrowRight',39);
      await menuKey('Escape',27);
      assert.ok(await expanded(false));
      await menuKey('Escape',27);
      assert.ok(await evaluate('document.querySelector("#popover").hidden && document.activeElement.matches(".brand")'));

      await click('.brand');
      await hover(trigger);
      await click(panelItem(imageProject));
      await until(async () => await activeProject() === imageProject, 'recent projects reopens a closed project');

      const narrowViewport = {width:320,height:390,deviceScaleFactor:1,mobile:false};
      await call('Emulation.setDeviceMetricsOverride', narrowViewport);
      await until(() => evaluate(`innerWidth === ${narrowViewport.width}`), 'narrow menu viewport');
      await click('.brand');
      await menuKey('ArrowRight',39);
      assert.ok(await evaluate(`document.querySelector(${JSON.stringify(panel)}).classList.contains('submenu-inline')`));
      assert.ok(await evaluate(`document.querySelector('#popover').getBoundingClientRect().right <= innerWidth`));
      await menuKey('Escape',27);
      await menuKey('Escape',27);
      await call('Emulation.clearDeviceMetricsOverride');

      await click('#project-add');
      assert.equal(await evaluate('document.activeElement.id'),'project-search');
      await call('Input.insertText',{text:'image-preview'});
      await until(() => evaluate('document.querySelectorAll("#project-options .project-option").length === 1'), 'searchable project history');
      await waitText('#project-options', 'image-preview');
      await menuKey('Escape',27);
      console.log('PASS Recent projects opens on hover, supports keyboard navigation and reopens project history');
    }
    await verifyRecentProjectsMenu();

    async function verifyCommitGraph() {
      const graphRepo = path.join(base, 'commit-graph');
      fs.mkdirSync(graphRepo);
      git(graphRepo, 'init', '-b', 'main');
      const tree = git(graphRepo, 'write-tree').trim();
      const later = '2025-03-04T12:00:00Z', same = '2025-03-02T12:00:00Z';
      const names = ['Mainline', 'Amber', 'Violet', 'Teal', 'Rose', 'Blue'];
      const commit = (message, parents = [], date = same) => execFileSync('git', [
        'commit-tree', tree, ...parents.flatMap(oid => ['-p', oid]), '-m', message,
      ], {
        cwd: graphRepo, encoding: 'utf8', windowsHide: true,
        env: { ...gitEnv, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      }).trim();
      const root = commit('Shared root', [], later);
      const arms = names.map(name => commit(name + ' branch', [root]));
      const merge = commit('Merge six branches', arms);
      const head = commit('Commit graph fixture', [merge]);
      const localBranch = 'graph-local', remoteBranch = 'graph-remote';
      git(graphRepo, 'update-ref', 'refs/heads/main', head);
      git(graphRepo, 'branch', localBranch, arms[0]);
      git(graphRepo, 'remote', 'add', 'origin', pathToFileURL(remote).href);
      git(graphRepo, 'update-ref', 'refs/remotes/origin/' + remoteBranch, arms.at(-1));
      await activate('.brand');
      await activate(menuAction('path'));
      await evaluate(`document.querySelector('#operation-form [name=path]').value = ${JSON.stringify(graphRepo)}`);
      await click('#dialog button[type=submit]');
      await waitText('#log-rows', 'Commit graph fixture');
      await waitText('#log-head .col-hash', 'Hash');
      await waitText(actionSelector('commit:' + head) + ' [data-log-cell="hash"]', head);

      const geometry = () => evaluate(`Array.from(document.querySelectorAll('#log-rows .commit-row'), row => {
        const svg = row.querySelector('svg.graph');
        const box = svg.viewBox.baseVal;
        const edges = Array.from(svg.querySelectorAll('.graph-edge'), edge => {
          const path = edge.getAttribute('d');
          const commands = path.match(/[a-z]/gi).join('');
          const start = edge.getPointAtLength(0);
          const end = edge.getPointAtLength(edge.getTotalLength());
          const style = getComputedStyle(edge);
          const [, diagonalTop, diagonalX, diagonalBottom] = path.match(/V([^L]+)L([^ ]+) ([^V]+)V/) ?? [];
          const rise = Number(diagonalBottom) - Number(diagonalTop);
          const run = Number(diagonalX) - start.x;
          const slope = rise > 0 && run !== 0 ? run / rise : null;
          return {
            color: style.stroke,
            startsAtDot: start.y === box.height / 2,
            endsAtDot: end.y === box.height / 2,
            topLane: start.y === 0 ? start.x : null,
            bottomLane: end.y === box.height ? end.x : null,
            slope,
            straight: (commands === 'MV' || (commands === 'MVLV' && slope !== null)) && style.strokeLinejoin === 'miter',
            fits: edge.getBBox().x + edge.getBBox().width <= box.width,
          };
        });
        return { oid: row.dataset.action.slice('commit:'.length), edges,
          width: svg.clientWidth, x: svg.querySelector('circle').cx.baseVal.value };
      })`);
      const setLogOption = async (type, option) => {
        await activate(actionSelector(type === 'graph' ? 'log-graph' : 'log-view'));
        await activate(menuAction(type + ':' + option));
        await menuKey('Escape', 27);
      };
      for (const sort of ['date', 'topo']) {
        await setLogOption('graph', sort);
        const points = await geometry();
        const join = points.find(point => point.oid === root);
        const fork = points.find(point => point.oid === merge);
        assert.equal(points[0].oid, head);
        assert.equal(points.at(-1).oid, root);
        assert.equal(fork.edges.filter(edge => edge.startsAtDot).length, arms.length);
        assert.equal(join.edges.filter(edge => edge.endsAtDot).length, arms.length);
        assert.equal(new Set(fork.edges.filter(edge => edge.startsAtDot).map(edge => edge.color)).size, arms.length);
        for (const point of [fork, join]) {
          const slopes = point.edges.flatMap(edge => edge.slope === null ? [] : [edge.slope]);
          assert.equal(slopes.length, arms.length - 1);
          assert.equal(new Set(slopes).size, slopes.length);
        }
        const rowLanes = (point, key) => point.edges.flatMap(edge => edge[key] === null ? [] : [edge.color + ':' + edge[key]]).sort();
        for (let index = 1; index < points.length; index++) {
          assert.deepEqual(rowLanes(points[index - 1], 'bottomLane'), rowLanes(points[index], 'topLane'));
        }
        const sideNodes = points.filter(point => arms.includes(point.oid));
        assert.equal(new Set(sideNodes.map(point => point.x)).size, arms.length);
        assert.ok(points.every(point => point.x < point.width && point.edges.every(edge => edge.fits && edge.straight)));
      }
      const edgeCount = async () => (await geometry()).flatMap(point => point.edges).length;
      const fullEdges = await edgeCount();
      await setLogOption('show', 'longEdges');
      assert.ok(await edgeCount() < fullEdges);
      await setLogOption('show', 'longEdges');
      await setLogOption('graph', 'noMerges');
      let points = await geometry();
      assert.ok(points.every(point => point.oid !== merge));
      assert.equal(points[0].edges.filter(edge => edge.startsAtDot).length, arms.length);
      await setLogOption('graph', 'noMerges');
      await setLogOption('graph', 'firstParent');
      points = await geometry();
      assert.deepEqual(points.map(point => point.oid), [head, merge, arms[0], root]);
      assert.equal(new Set(points.map(point => point.x)).size, 1);
      await setLogOption('graph', 'firstParent');
      console.log('PASS six parent paths join through straight diagonals and continuous lanes in both Log orders');

      const local = actionSelector('branch:local:' + localBranch);
      const remoteRef = actionSelector('branch:remote:origin:' + remoteBranch);
      const doubleClick = 2;
      const checkoutRequests = await evaluate(`(async () => {
        const originalFetch = window.fetch;
        const requests = [];
        window.fetch = (input, options) => {
          if (String(input).endsWith('/repository_action')) requests.push(JSON.parse(options.body).action.kind);
          return originalFetch.call(window, input, options);
        };
        for (const selector of ${JSON.stringify([local, remoteRef])}) {
          document.querySelector(selector).dispatchEvent(new MouseEvent('dblclick', {bubbles:true,detail:${doubleClick}}));
        }
        await new Promise(requestAnimationFrame);
        window.fetch = originalFetch;
        return requests;
      })()`);
      assert.deepEqual(checkoutRequests, []);
      const branchName = () => git(graphRepo, 'symbolic-ref', '--short', 'HEAD').trim();
      assert.equal(branchName(), 'main');
      assert.equal(git(graphRepo, 'branch', '--list', remoteBranch).trim(), '');
      await activate(local);
      await waitText('.filters [data-action="filter:branch"]', localBranch);
      await click(local, 1, 0, 'right');
      // Hold the working-tree read. The checked-out branch and task must be visible independently.
      await evaluate(`(() => {
        const send = window.fetch;
        const qa = window.checkoutQA = { logs: 0 };
        window.fetch = (url, options) => {
          if (String(url).endsWith('/repository_log')) qa.logs++;
          if (String(url).endsWith('/repository_status') && !qa.release) {
            return new Promise(resolve => {
              qa.release = () => {
                window.fetch = send;
                resolve(send.call(window, url, options));
              };
            });
          }
          return send.call(window, url, options);
        };
      })()`);
      await activate(menuAction('checkout-ref:local:' + localBranch));
      await until(() => branchName() === localBranch, 'branch context menu checks out the target');
      await waitText('.branch-quick', localBranch);
      await until(() => evaluate('Boolean(window.checkoutQA.release)'), 'working-tree scan requested');
      assert.equal(await evaluate('window.checkoutQA.logs'), 0);
      await waitText('#notifications .task-row[data-status=running]', 'Switch branch');
      const external = path.join(graphRepo, 'edited-during-switch.txt');
      fs.writeFileSync(external, 'external edit\n');
      await evaluate('window.checkoutQA.release(); delete window.checkoutQA');
      await waitText('#notifications .task-row[data-status=completed]', 'Switch branch');
      await activate(actionSelector('tab:changes'));
      await waitText('#left-panel', 'edited-during-switch.txt');
      await waitText('#diff-dock', 'external edit');
      fs.unlinkSync(external);
      await until(() => evaluate('!document.querySelector("#left-panel").textContent.includes("edited-during-switch.txt")'),
        'watcher updates Changes after checkout');
      await activate(actionSelector('tab:log'));
      console.log('PASS checkout publishes HEAD before status, reuses history, tracks concurrent edits and reports progress');
      await activate('.branch-quick');
      await activate(menuAction('checkout:main'));
      await until(() => branchName() === 'main', 'top branch menu checks out main');
      console.log('PASS branch double-click leaves HEAD and local refs intact, explicit checkout stays available');

      diagnostics = () => evaluate(`JSON.stringify({tab:document.querySelector('[role=tab][aria-selected=true]')?.dataset.action,
        columns:[...document.querySelectorAll('[data-log-column]')].map(column=>column.dataset.logColumn),
        toast:document.querySelector('#toast:not([hidden])')?.textContent})`);
      const graphProject = await evaluate('document.querySelector(".project-tab.current").dataset.tabId');
      const savedOptions = () => readPrefs().logPreferences?.[graphProject]?.options;
      await setLogOption('column', 'hash');
      await setLogOption('show', 'compact');
      await setLogOption('show', 'commitTime');
      await setLogOption('highlight', 'merges');
      await setLogOption('graph', 'collapse');
      await setLogOption('graph', 'noMerges');
      await until(() => savedOptions()?.filters.noMerges, 'Hide merge commits saved');
      await evaluate('document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"g",ctrlKey:true,bubbles:true}))');
      await evaluate(`document.querySelector('#operation-form [name=reference]').value = ${JSON.stringify(merge)}`);
      await activate('#dialog [form="operation-form"]');
      await waitText('#log-rows .commit-row.selected', 'Merge six branches');
      await setLogOption('highlight', 'unpicked');
      await until(() => savedOptions()?.highlight.unpicked, 'Log highlight changes saved');
      assert.equal(savedOptions().filters.noMerges, true);
      assert.equal(savedOptions().sort, 'topo');
      assert.equal(savedOptions().fold, true);
      assert.equal(readPrefs().columnLayouts[graphProject].visible.hash, false);

      await activate('#project-tabs ' + actionSelector('project:' + current));
      await activate(actionSelector('tab:log'));
      await waitText('#log-head .col-hash', 'Hash');
      await activate('#project-tabs ' + actionSelector('project:' + graphProject));
      await until(() => readPrefs().project === graphProject, 'current Log project saved');
      await reload();
      await waitText('#log-rows', 'Commit graph fixture');
      assert.ok((await geometry()).every(point => point.oid !== merge));
      assert.equal(await evaluate('Boolean(document.querySelector("#log-head .col-hash"))'), false);
      await activate(actionSelector('log-view'));
      const checked = key => evaluate(`document.querySelector(${JSON.stringify(menuAction(key))}).getAttribute('aria-checked')`);
      for (const key of ['column:hash', 'show:compact', 'highlight:merges']) assert.equal(await checked(key), 'false');
      for (const key of ['show:commitTime', 'highlight:unpicked']) assert.equal(await checked(key), 'true');
      await menuKey('Escape', 27);
      await activate(actionSelector('log-graph'));
      for (const key of ['graph:topo', 'graph:noMerges']) assert.equal(await checked(key), 'true');
      await menuKey('Escape', 27);
      console.log('PASS Hash defaults to visible and saved Log options restore per project after reload');
    }
    await verifyCommitGraph();
    assert.deepEqual(exceptions, []);
    if (process.platform === 'win32' && interactive) {
      execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(__dirname, 'window-close.ps1'),
        '-Executable', exe, '-TestDirectory', path.join(base, 'close-window'),
      ], {windowsHide: true, stdio: 'inherit', timeout: 120000});
    } else if (process.platform === 'win32') {
      console.log('SKIP actual Explorer windows and system tray interactions (requires --interactive)');
    }
    passed = true;
    console.log(
      'PASS WebView2: open repository, Log, partial hunk staging and commit, local remote push/fetch/pull, Console output, filesystem refresh, bidirectional file boundary traversal, persisted registry.',
    );
  } catch (error) {
    if (diagnostics) console.error(await diagnostics());
    throw error;
  } finally {
    for (const socket of sockets) socket.close();
    const ended = child.exitCode === null && child.signalCode === null
      ? new Promise(resolve => child.once('exit',resolve)) : Promise.resolve();
    child.kill();
    await ended;
    const target = path.resolve(base);
    if (passed && path.dirname(target) === path.resolve(require('node:os').tmpdir()) &&
        path.basename(target).startsWith('gitroom-acceptance-')) {
      await fs.promises.rm(target,{recursive:true,force:true,maxRetries:8,retryDelay:200});
    } else if (!passed) console.error('Test fixture:', target);
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
