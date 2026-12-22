const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const root = process.cwd();
const executableArgument = 2;
const exe = process.argv[executableArgument] ?? path.resolve(path.dirname(execFileSync('where.exe', ['code.cmd'],
  { windowsHide: true, encoding: 'utf8' }).trim().split(/\r?\n/)[0]), '..', 'Code.exe');
if (!/^GitroomTest-[0-9a-f]{32}$/.test(process.env.GITROOM_TEST_DESKTOP ?? '')) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned',
    '-File', path.join(root, 'tests', 'background-desktop.ps1'), '-Node', process.execPath,
    '-Suite', __filename, '-Executable', exe], { windowsHide: true, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

const pollMs = 100, timeoutMs = 30000;
const appExitMs = 5000, cleanupRetries = 8, cleanupDelayMs = 200;
const projectCount = 2, imageSides = 2, errorLines = 5, diagnosticLength = 500;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gitroom-vscode-'));
const primary = path.join(base, 'primary'), other = path.join(base, 'sample 中文');
const remote = path.join(base, 'qa-remote.git');
const profile = path.join(base, 'profile'), extensions = path.join(base, 'extensions');
const driver = path.join(base, 'driver');
const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(base, 'gitconfig'),
  GITROOM_QA: base };
for (const key of ['ELECTRON_RUN_AS_NODE','VSCODE_IPC_HOOK_CLI','VSCODE_CWD','GIT_DIR','GIT_WORK_TREE',
  'GIT_INDEX_FILE','GIT_AUTHOR_NAME','GIT_COMMITTER_NAME','GIT_AUTHOR_EMAIL','GIT_COMMITTER_EMAIL']) delete env[key];
const options = { cwd:base, windowsHide:true, encoding:'utf8', env };
const roots = ['--user-data-dir', profile, '--extensions-dir', extensions];
function git(cwd, ...args) {
  return execFileSync('git', args, { ...options, cwd, stdio:['ignore','pipe','pipe'] }).trim();
}
function fixture(dir) {
  fs.mkdirSync(dir);
  git(dir,'init','-b','main');
  git(dir,'config','user.name','Gitroom QA');
  git(dir,'config','user.email','qa@example.invalid');
  fs.writeFileSync(path.join(dir,'notes.txt'),'first line\n');
  git(dir,'add','.');
  git(dir,'commit','-m','Fixture ' + path.basename(dir));
  git(dir,'branch','feature/probe');
}
async function until(fn, label) {
  const end=Date.now()+timeoutMs;
  while(Date.now()<end) {
    const value=await fn();
    if(value) return value;
    await delay(pollMs);
  }
  throw new Error('Timed out: '+label);
}
function install() {
  const version = require(path.join(root,'vscode','package.json')).version;
  const vsix = path.join(root,'vscode','output','gitroom-win32-x64-'+version+'.vsix');
  const dir = path.dirname(exe);
  const cli = [dir,...fs.readdirSync(dir).map(name=>path.join(dir,name))]
    .map(folder=>path.join(folder,'resources','app','out','cli.js')).find(file=>fs.existsSync(file));
  assert.ok(cli && fs.existsSync(vsix),'Build the VSIX and install VS Code before running this test.');
  const result = spawnSync(exe, [cli,...roots,'--install-extension',vsix,'--force'], {
    ...options, env:{...env,ELECTRON_RUN_AS_NODE:'1'},timeout:timeoutMs,
  });
  assert.equal(result.status,0,result.error?.message ?? result.stdout+result.stderr);
  assert.ok(fs.readdirSync(extensions).some(name=>name.startsWith('zhangjiale-zjl.gitroom-')));
  console.log('PASS VSIX installed in a separate VS Code profile');
}
async function portNumber() {
  const server = net.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  server.close();
  return port;
}
const sockets = new Set();
const errors = [];
async function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  sockets.add(socket);
  await once(socket, 'open');
  const requests = new Map(), contexts = new Set();
  let next = 0;
  socket.addEventListener('close', () => {
    sockets.delete(socket);
    for (const task of requests.values()) task.reject(Error('VS Code closed the target'));
    requests.clear();
  });
  socket.addEventListener('message', event => {
    const { id, method, params, error, result } = JSON.parse(event.data);
    if (method === 'Runtime.executionContextCreated' && params.context.auxData?.isDefault) contexts.add(params.context.id);
    if (method === 'Runtime.executionContextDestroyed') contexts.delete(params.executionContextId);
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (!requests.has(id)) return;
    const task = requests.get(id);
    requests.delete(id);
    if (error) task.reject(Error(error.message));
    else task.resolve(result);
  });
  function call(method, params = {}) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  await call('Runtime.enable');
  async function evaluate(expression, contextId) {
    const reply = await call('Runtime.evaluate', { expression, contextId, awaitPromise:true, returnByValue:true });
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  }
  return { call, evaluate, contexts, socket };
}

async function editor(getTargets, oldId) {
  const target = await until(async () => (await getTargets()).find(item =>
    item.type === 'iframe' && item.url.includes('extensionId=zhangjiale-zjl.gitroom') && item.id !== oldId), 'Gitroom Webview');
  const client = await connect(target);
  const context = await until(async () => {
    for (const id of client.contexts) {
      if (await client.evaluate('!!document.getElementById("root")', id).catch(() => false)) return id;
    }
  }, 'Gitroom frame');
  const evaluate = expression => client.evaluate(expression, context);
  const waitText = (selector, text) => until(() => evaluate(
    'document.querySelector(' + JSON.stringify(selector) + ')?.textContent.includes(' + JSON.stringify(text) + ')'
  ), selector+' contains '+text);
  const click = selector => until(() => evaluate(`(() => {
    const button=document.querySelector(${JSON.stringify(selector)});
    if(!button || button.disabled || !button.getClientRects().length) return false;
    button.click();
    return true;
  })()`),selector);
  return { id:target.id, evaluate, waitText, click };
}
const saveDelay = 550;
let app, ended, diagnostics, stderr='', passed=false;
async function run() {
  fs.mkdirSync(path.join(profile,'User'),{recursive:true});
  fs.mkdirSync(driver);
  fs.writeFileSync(path.join(profile,'User','settings.json'),JSON.stringify({
    'workbench.startupEditor':'none','extensions.autoUpdate':false,'update.mode':'none',
    'telemetry.telemetryLevel':'off','git.autofetch':false,'git.openRepositoryInParentFolders':'never',
    'terminal.integrated.profiles.windows': { 'Gitroom QA': { path:process.env.ComSpec, args:['/d'] } },
    'terminal.integrated.defaultProfile.windows':'Gitroom QA',
  }));
  fs.writeFileSync(path.join(driver,'package.json'),JSON.stringify({
    name:'gitroom-qa',publisher:'gitroom-test',version:'0.0.1',engines:{vscode:'^1.90.0'},
  }));
  fixture(primary);
  fixture(other);
  const linkedPath=path.join(base,'linked branch');
  const transferPath=path.join(base,'transfer branch');
  git(primary,'worktree','add','-b','transfer-clean',transferPath);
  git(primary,'worktree','add','-b','linked-clean',linkedPath);
  const reversePath=path.join(base,'remove from tree');
  git(primary,'worktree','add','-b','reverse-clean',reversePath);
  git(base,'init','--bare','-b','main',remote);
  git(primary,'remote','add','origin',remote);
  git(primary,'push','-u','origin','main','feature/probe');
  const remotePath=path.join(base,'remote linked checkout');
  git(primary,'worktree','add','-b','remote-clean',remotePath);
  git(primary,'push','-u','origin','remote-clean');
  install();
  const port=await portNumber();
  const getTargets=()=>fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).catch(()=>[]);
  app=spawn(exe,[...roots,'--skip-welcome','--skip-release-notes','--disable-updates','--disable-gpu',
    '--skip-add-to-recently-opened','--disable-workspace-trust','--remote-debugging-port='+port,
    '--extensionDevelopmentPath='+driver,'--extensionTestsPath='+path.join(root,'tests','vscode','runner.cjs'),primary],options);
  ended=once(app,'exit');
  app.stderr.on('data',chunk=>{stderr+=chunk});
  app.stdout.on('data',chunk=>{stderr+=chunk});
  await until(async()=>{
    if(app.exitCode!==null)throw new Error('VS Code exited with '+app.exitCode);
    return fs.existsSync(path.join(base,'opened'));
  },'installed extension activation');
  console.log('PASS Gitroom command opens an editor with the installed extension');
  const view = await editor(getTargets);
  const { click, waitText, evaluate } = view;
  diagnostics = () => evaluate(`JSON.stringify({
    header:document.querySelector('.branch-quick')?.textContent,
    dialog:document.querySelector('#dialog[open]')?.innerText,
    toast:document.querySelector('#toast')?.textContent,
    task:document.querySelector('#notifications .task-row')?.textContent,
    console:document.querySelector('#console-output')?.innerText?.slice(-${diagnosticLength}),
    workspace:document.querySelector('#workspace')?.innerText?.slice(0,${diagnosticLength}),
  })`);
  const action = key => '[data-action=' + JSON.stringify(key) + ']';
  await waitText('#log-rows', 'Fixture primary');
  await waitText('#diff-dock', 'first line');
  await waitText('#tab-changes .badge','0');
  await until(()=>evaluate('!!document.querySelector("#log-rows .commit-row.my-commit")'), 'own commits use the workspace author');
  console.log('PASS Log shows workspace history, own commit highlighting and text Diff');
  await until(()=>evaluate('document.querySelector("#brand-icon")?.naturalWidth > 0'), 'Gitroom titlebar PNG');
  await click('#diff-dock '+action('annotate'));
  await waitText('#annotate-view [data-annotate-line="1"]','first line');
  await click('#annotate-view [data-annotate="close"]');
  await click('#project-add');
  await waitText('#project-options .project-branch','main');
  await click('#project-add');
  console.log('PASS PNG titlebar icon, line history and project status in the VS Code webview');
  const sourceDraft=path.join(primary,'old draft');
  const targetDraft=path.join(transferPath,'incoming draft');
  fs.writeFileSync(sourceDraft,'discard on confirmation');
  fs.writeFileSync(targetDraft,'move with the branch');
  await click('.branch-quick');
  await click('#popover '+action('checkout:transfer-clean'));
  await waitText('#dialog [data-operation=worktree-checkout]','transfer branch');
  assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
  await click('#dialog [name=removeWorktree]');
  assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
  await click('#dialog input[value=discard]');
  assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
  await click('#dialog input[name=confirmDiscard]');
  await click('#dialog button[type=submit]');
  await waitText('.branch-quick','transfer-clean');
  assert.equal(git(primary,'branch','--show-current'),'transfer-clean');
  assert.ok(!fs.existsSync(transferPath));
  await waitText('#notifications [data-status=completed]','Remove worktree and switch');
  assert.equal(fs.existsSync(sourceDraft),false);
  assert.equal(git(primary,'stash','list'),'');
  const incoming=path.join(primary,'incoming draft');
  assert.equal(fs.readFileSync(incoming,'utf8'),'move with the branch');
  fs.unlinkSync(incoming);
  console.log('PASS switching from the editor discards only confirmed source changes and applies linked edits');
  await click('.branch-quick');
  await click('#popover .menu-directory[title=feature]');
  await click('#popover '+action('checkout:feature/probe'));
  await waitText('#notifications .task-row:first-child[data-status=completed]', 'Switch branch');
  assert.equal(await evaluate('document.querySelector("#notifications .task-row").dataset.status'), 'completed');
  await waitText('.branch-quick', 'feature/probe');
  assert.equal(git(primary,'branch','--show-current'),'feature/probe');
  await waitText('#notifications [data-status=completed]', 'Switch branch');
  await waitText('#status-author', 'qa@example.invalid');
  console.log('PASS checkout, history refresh, author and task completion');
  await click(action('branch:local:linked-clean'));
  await click('#branch-delete-selected');
  await waitText('#dialog .deletion-row','linked-clean');
  assert.equal(await evaluate('document.querySelector("#dialog button[type=submit]").disabled'),true);
  await click('#dialog input[name=removeWorktree]');
  await click('#dialog button[type=submit]');
  await until(()=>!fs.existsSync(linkedPath)&&!git(primary,'branch','--list','linked-clean'),'linked branch removed');
  await waitText('#notifications [data-status=completed]', 'Delete branch and worktree');
  await click(action('branch:all'));
  console.log('PASS deleting a local branch removes only the confirmed linked worktree');
  await click('#tab-worktrees');
  await click(action('worktree:'+reversePath));
  await click('#workspace '+action('worktree-remove'));
  await waitText('#dialog .deletion-row','reverse-clean');
  assert.equal(await evaluate('document.querySelector("#dialog [name=deleteLocal]").checked'),false);
  await click('#dialog [name=deleteLocal]');
  await click('#dialog button[type=submit]');
  await until(()=>!fs.existsSync(reversePath)&&!git(primary,'branch','--list','reverse-clean'),'worktree and local branch removed');
  await click('#tab-log');
  console.log('PASS worktree removal optionally deletes its local branch from the editor');
  await click(action('branch:remote:origin:remote-clean'));
  await click('#branch-delete-selected');
  await waitText('#dialog .linked-local','Local + Worktree');
  await click('#dialog [name=localBranch]:enabled');
  await click('#dialog button[type=submit]');
  await until(()=>!fs.existsSync(remotePath)&&!git(primary,'branch','--list','remote-clean')&&
    !git(remote,'branch','--list','remote-clean'),'remote and matching worktree deleted');
  await click(action('branch:all'));
  console.log('PASS remote deletion includes an explicitly selected linked checkout');
  fs.appendFileSync(path.join(primary,'notes.txt'),'second line\n');
  await waitText('#tab-changes .badge','1');
  await click('#tab-changes');
  await waitText('#diff-dock','second line');
  await until(()=>evaluate('!!document.querySelector("#change-search")'),'file filter available');
  await click(action('change-scope:tracked'));
  await waitText('#left-panel','notes.txt');
  await click(action('change-scope:all'));
  await click(action('stage-hunk:0'));
  await waitText('.commit-target .badge', '1 staged');
  assert.match(git(primary,'diff','--cached'),/second line/);
  await evaluate(`(() => {
    const field = document.getElementById('commit-message');
    field.value='Edited in Gitroom';
    field.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await click('#commit-form button[type=submit]');
  await until(() => git(primary,'log','-1','--format=%s')==='Edited in Gitroom','new commit');
  await waitText('#tab-changes .badge','0');
  console.log('PASS watched Changes, real hunk staging and commit');
  await click('#tab-log');
  await waitText('#log-rows','Edited in Gitroom');
  await click(action('push'));
  await waitText('#push-preview','Edited in Gitroom');
  await click('#push-submit');
  await until(()=>git(remote,'rev-parse','refs/heads/feature/probe')===git(primary,'rev-parse','HEAD'),'local remote updated');
  await waitText('#notifications .task-row[data-status=completed]','Push');
  console.log('PASS push preview and real push to the isolated local bare remote');

  const signal = name => fs.writeFileSync(path.join(base,name),'');
  const currentTheme = await evaluate('document.documentElement.dataset.theme');
  const nextTheme = currentTheme==='dark'?'light':'dark';
  signal(nextTheme);
  await until(()=>evaluate('document.documentElement.dataset.theme==='+JSON.stringify(nextTheme)), 'theme changed');
  signal('system');
  await until(()=>evaluate('document.documentElement.dataset.themeMode==="system"'),'restored VS Code theme');
  assert.equal(await evaluate('document.documentElement.dataset.theme'),currentTheme);
  console.log('PASS changing gitroom.theme and following the active editor theme');

  const png = async (width, color) => Buffer.from(await evaluate(`(() => {
    const node=document.createElement('canvas');
    node.width=${width};node.height=1;
    const ctx=node.getContext('2d');
    ctx.fillStyle=${JSON.stringify(color)};
    ctx.fillRect(0,0,node.width,node.height);
    return node.toDataURL('image/png').split(',')[1];
  })()`),'base64');
  const originalWidth=11, revisedWidth=19;
  const image = path.join(primary,'sample.png');
  fs.writeFileSync(image,await png(originalWidth,'#445577'));
  git(primary,'add','--','sample.png');
  git(primary,'commit','-m','Initial image');
  fs.writeFileSync(image,await png(revisedWidth,'#234567'));
  const checkImages = async () => {
    await until(()=>evaluate('document.querySelectorAll("#diff-dock .image-canvas").length==='+imageSides),'side by side image preview');
    assert.deepEqual(await evaluate('[...document.querySelectorAll("#diff-dock .image-canvas")].map(item=>item.width)'),
      [originalWidth,revisedWidth]);
  };
  await waitText('#tab-changes .badge','1');
  await click('#tab-changes');
  await click(action('file:working:sample.png'));
  await checkImages();
  git(primary,'stash','push','-m','Image update');
  await waitText('#tab-changes .badge','0');
  await click('#tab-stash');
  await waitText('#workspace','Image update');
  await click('#saved-files '+action('file:commit:sample.png'));
  await checkImages();
  git(primary,'stash','pop','--quiet');
  git(primary,'add','--','sample.png');
  git(primary,'commit','-m','Updated image');
  await click('#tab-log');
  await waitText('#log-rows','Updated image');
  await click(action('commit:'+git(primary,'rev-parse','HEAD')));
  await click('#diff-dock '+action('image-preview'));
  await checkImages();
  await click('#diff-dock '+action('diff-window'));
  await until(()=>evaluate('document.querySelectorAll("#diff-window:not([hidden]) .image-canvas").length==='+imageSides),'floating image Diff');
  await click('#diff-window '+action('diff-close-window'));
  console.log('PASS paired image versions in Changes, Stashes and Log plus floating Diff');
  await click('#tab-worktrees');
  await waitText('#workspace', 'feature/probe');
  await click('#tab-stash');
  await waitText('#workspace','Stashes');
  await click('#tab-log');
  fs.writeFileSync(path.join(base,'switch'),'');
  await waitText('#log-rows','Fixture sample 中文');
  assert.equal(await evaluate('document.querySelectorAll(".project-tab").length'), projectCount);
  await click('.project-tab:not(.current) .project-tab-select');
  await waitText('#log-rows','Edited in Gitroom');
  await click('.project-tab:not(.current) .project-tab-select');
  await waitText('#log-rows','Fixture sample 中文');
  await until(()=>fs.existsSync(path.join(base,'switched')),'project selection');
  const beforeDrag = await evaluate('Array.from(document.querySelectorAll(".project-tab"), tab => tab.dataset.tabId)');
  const afterDrag = await evaluate(`(() => {
    const [first, second] = document.querySelectorAll('.project-tab-select');
    const dispatch = (type, target) => {
      const { left, top, width, height } = target.getBoundingClientRect();
      first.dispatchEvent(new PointerEvent(type, {
        bubbles: true, isPrimary: true, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1,
        clientX: left + width / 2, clientY: top + height / 2,
      }));
    };
    dispatch('pointerdown', first);
    dispatch('pointermove', second);
    dispatch('pointerup', second);
    return Array.from(document.querySelectorAll('.project-tab'), tab => tab.dataset.tabId);
  })()`);
  assert.deepEqual(afterDrag, [...beforeDrag].reverse());
  assert.equal(await evaluate('document.querySelector(".project-tab.current").dataset.tabId'), beforeDrag.at(-1));
  await delay(saveDelay);
  fs.writeFileSync(path.join(base,'reopen'),'');
  await until(()=>fs.existsSync(path.join(base,'reopened')),'editor reopened');
  const restored = await editor(getTargets, view.id);
  await restored.waitText('#log-rows','Fixture sample 中文');
  assert.equal(await restored.evaluate('document.querySelectorAll(".project-tab").length'), projectCount);
  assert.deepEqual(await restored.evaluate('Array.from(document.querySelectorAll(".project-tab"), tab => tab.dataset.tabId)'), afterDrag);
  console.log('PASS reordered project tabs retain their order and active repository after reopening the editor');
  console.log('PASS Stashes, Worktrees, multi-project commands, switching and persisted editor session');
  await restored.click('#view-tools '+action('console-toggle'));
  await restored.click(action('terminal-new'));
  await until(()=>fs.existsSync(path.join(base,'terminal')), 'integrated terminal in selected repository');
  console.log('PASS integrated terminal opens at the restored repository root');
  assert.deepEqual(errors, []);
  for(const socket of sockets) socket.close();
  fs.writeFileSync(path.join(base,'finish'),'');
  const [status]=await Promise.race([ended,delay(timeoutMs,[-1],{ref:false})]);
  assert.equal(status,0);
  passed=true;
}
async function cleanup(){
  if (!passed && diagnostics && sockets.size) console.error('Editor:', await diagnostics().catch(String), errors.slice(0,1));
  for(const socket of sockets) socket.close();
  if(app && app.exitCode===null && app.signalCode===null){
    fs.writeFileSync(path.join(base,'finish'),'');
    await Promise.race([ended,delay(appExitMs,null,{ref:false})]);
    if(app.exitCode===null)app.kill();
  }
  if (!passed) console.error('VS Code:',stderr.split('\n').filter(line=>/gitroom|assertion|failed to load/i.test(line)).slice(-errorLines));
  const target=fs.realpathSync(base);
  if(path.dirname(target)===fs.realpathSync(os.tmpdir()) && path.basename(target).startsWith('gitroom-vscode-')) {
    await fs.promises.rm(target,{recursive:true,force:true,maxRetries:cleanupRetries,retryDelay:cleanupDelayMs});
  }
}
run().finally(cleanup).catch(error=>{console.error(error);process.exitCode=1;});
