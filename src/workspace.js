import { native } from './native';
import { annotateFile } from './annotate';
import { TauriEvent } from '@tauri-apps/api/event';
import { LogicalSize } from '@tauri-apps/api/window';
import { openDetachedDiff } from './detached-diff';
import { applyThemeMode, currentThemeMode } from './theme';
import { openSampleSettings } from './settings-view';
import { attachRecentProjectsMenu, recentProjectsMenu } from './recent-projects';
import { displayTreeSummary } from './worktree-view';
import { projectOverview, rememberOverview } from './project-overview';
import { deletionDialogs } from './deletion-dialog';
import { createProjectTabs } from './project-tabs';
import { renderPushPreview } from './push-preview';
import { ChangeList, changeRows } from './change-list';
import { changeFilterBar, changeFilterStatus, changePathLabel, newChangeFilter } from './change-filter';
import './change-filter.css';
import { advancedWorkspace, workspaceTool } from './advanced';
import { buildRepository, diffKey, revisionFilesKey } from './native-model';
import { buildCommitGraph, isLogMerge, logParents, orderCommitRows } from './commit-graph';
import { chooseLogOption, readLogOptions } from './log-preferences';
import { scheduleDesktopSave } from './desktop-session';
import { createTaskNotifications } from './task-notifications';
import { ImagePreview } from './image-preview';
import { directoryTree, orderedDirectories, directoryPaths, renderDirectoryTree, directoryOptions, directorySections, directoryLineTotals } from './directory-tree';

const iconPaths = {
  git:'<rect x="4.5" y="4.5" width="15" height="15" rx="3" transform="rotate(45 12 12)"/><path d="m8 8 7 7m-4-4v5"/><circle cx="11" cy="17" r="1"/><circle cx="16" cy="16" r="1"/>',
  branch:'<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M6 7v10m0-4h5a7 7 0 0 0 7-6"/>',
  history:'<path d="M3 12a9 9 0 1 1 2 5.7M3 6v6h6m3-5v5l4 2"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 20a2.5 2.5 0 0 0 4 0"/>',
  search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  sortGraph:'<path d="M6 4v15m-3-3 3 3 3-3m5-9v3a4 4 0 0 0 4 4h1"/><circle cx="14" cy="5" r="1.5"/><circle cx="20" cy="14" r="1.5"/>',
  eye:'<path d="M2 12s3.4-6 10-6 10 6 10 6-3.4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
  chevron:'<path d="m7 10 5 5 5-5"/>', right:'<path d="m9 6 6 6-6 6"/>', left:'<path d="m15 6-6 6 6 6"/>',
  filter:'<path d="M4 6h16M7 12h10m-7 6h4"/>',
  fetch:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
  down:'<path d="M12 4v15m-6-6 6 6 6-6"/>', up:'<path d="M12 20V5m-6 6 6-6 6 6"/>',
  commit:'<path d="M2 12h5m10 0h5"/><circle cx="12" cy="12" r="5"/>',
  changes:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 15h8m-4-4v8"/>',
  stash:'<path d="M4 7h16v13H4zm-1-4h18v4H3zm6 9h6"/>',
  shelf:'<path d="M4 20V4m16 16V4M4 16h16m-12 0V9h3v7m2 0V7l3-1 2 10"/>',
  console:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  layout:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M3 14h12"/>',
  panelLeft:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelRight:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  popout:'<path d="M12 5H5v14h14v-7M13 4h7v7m0-7-9 9"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  cloud:'<path d="M6 18a4 4 0 0 1 0-8 6 6 0 0 1 11.4 1.5A3.3 3.3 0 0 1 18 18z"/>',
  tag:'<path d="M20 13 13 20 4 11V4h7z"/><circle cx="8" cy="8" r="1"/>',
  worktrees:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-9 0v9"/>',
  user:'<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/>',
  calendar:'<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 3v6m8-6v6M4 11h16"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14-5L4 8m0-4v4h4m-4 5a8 8 0 0 0 14 5l2-2m0 4v-4h-4"/>',
  diff:'<path d="M8 4H5v16h3m8-16h3v16h-3m-6-11h4m-2-2v4m-2 5h4"/>',
  maximize:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  restore:'<path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5a1 1 0 0 0-1-1H6a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1"/>',
  edit:'<path d="m13.5 6.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>',
  undo:'<path d="M8 5 3 10l5 5m-5-5h12a5 5 0 0 1 0 10h-3"/>',
  star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/>',
  branchUpdate:'<path d="M19 5 5 19m0-10v10h10"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/>',
  compare:'<path d="M4 8h16m-4-4 4 4-4 4m4 4H4m4-4-4 4 4 4"/>',
  target:'<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>',
  settings:'<path d="m10 3-.7 2.2-2 .9-2.1-.9-2 3.5 1.7 1.6v3.4l-1.7 1.6 2 3.5 2.1-.9 2 .9.7 2.2h4l.7-2.2 2-.9 2.1.9 2-3.5-1.7-1.6v-3.4l1.7-1.6-2-3.5-2.1.9-2-.9L14 3z"/><circle cx="12" cy="12" r="2.5"/>',
  expandDirectories:'<path d="m7 8 5-5 5 5M7 16l5 5 5-5"/>',
  collapseDirectories:'<path d="m7 4 5 5 5-5M7 20l5-5 5 5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
};
const icon = (name, size = '') => `<svg aria-hidden="true" class="icon ${size}" viewBox="0 0 24 24">${iconPaths[name] || iconPaths.commit}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const notifications = createTaskNotifications(icon, esc, (task, inspect) => {
  if(task?.origin) switchProject(task.origin);
  if(inspect) {
    if(!allWorktrees().some(tree=>tree.path===task.detail)) {toast('Worktree is no longer available');return;}
    state.worktree=task.detail;
    switchView('worktrees');
    return;
  }
  if(task?.sessionId) {
    const consoles=getConsoles();
    if(consoles.sessions.some(item=>item.id===task.sessionId)) consoles.active=task.sessionId;
  }
  if(!state.consoleOpen) toggleConsole();
  else renderConsole('input');
});
let detachedDiff, openingDiff;
const $ = id => detachedDiff?.document.getElementById(id) ?? document.getElementById(id);
const workspaceNodes = selector => detachedDiff ? [...document.querySelectorAll(selector),
  ...detachedDiff.document.querySelectorAll(selector)] : document.querySelectorAll(selector);
const workspaceFocus = () => detachedDiff?.document.hasFocus() ? detachedDiff.document.activeElement : document.activeElement;
const iconBtn = (id, glyph, title, extra = '', disabled = false) => `<button type="button" class="icon-btn ${extra}" data-action="${esc(id)}" title="${esc(title)}" aria-label="${esc(title)}"${disabled?' disabled':''}>${icon(glyph,'sm')}</button>`;
const directoryButtons=(action,{expand,collapse}={})=>`<div class="directory-buttons" role="group" aria-label="Directory actions">
  ${iconBtn(action+':expand','expandDirectories','Expand all directories','',!expand)}
  ${iconBtn(action+':collapse','collapseDirectories','Collapse all directories','',!collapse)}</div>`;

function updateDirectoryButtons(toolbar,{expand,collapse}) {
  if(!toolbar) return;
  const [open,close]=toolbar.querySelectorAll('button');
  const focused=workspaceFocus();
  open.disabled=!expand;close.disabled=!collapse;
  if(focused===open&&!expand&&collapse) close.focus({preventScroll:true});
  if(focused===close&&!collapse&&expand) open.focus({preventScroll:true});
}

function directoryAvailability(paths,collapsed) {
  const closed=new Set(collapsed);
  return {expand:paths.some(path=>closed.has(path)),collapse:paths.some(path=>!closed.has(path))};
}

function setClosedDirectories(collapsed,paths,expand) {
  const closed=new Set(collapsed);
  for(const path of paths) {
    if(expand) closed.delete(path);else closed.add(path);
  }
  return [...closed];
}

const btn = (id, glyph, label, extra = '', end = '') => `<button type="button" class="btn ${extra}" data-action="${esc(id)}" title="${esc(label)}">${glyph ? icon(glyph,'sm') : ''}<span class="label">${esc(label)}</span>${end}</button>`;
const empty = (glyph, text) => `<div class="empty">${icon(glyph)}<strong>${esc(text)}</strong></div>`;


const projects = native.active ? [] : [
  {id:'relay',name:'relay-engine',path:'D:\\workspaces\\relay-engine',branch:'feat/stream-cache',topic:'fix/retry-budget',a:3,b:1,changes:4,stashes:2,icon:'git'},
  {id:'orbit',name:'orbit-dashboard',path:'D:\\workspaces\\orbit-dashboard',branch:'feat/audit-view',topic:'fix/filter-state',a:1,b:0,changes:2,stashes:1,icon:'layout'},
  {id:'fjord',name:'fjord-cli',path:'D:\\workspaces\\tools\\fjord-cli',branch:'main',topic:'fix/ssh-timeout',a:0,b:2,changes:0,stashes:0,icon:'console'}
];
const relayRows = [
  ['7a4e921','Reuse buffers in stream decoder','Maya Chen','10:42',[1]],
  ['21dc1b8','Cap retained buffers at the pool limit','Maya Chen','10:18',[3]],
  ['c9f46de','Retry only idempotent requests','Theo Park','09:56',[6]],
  ['fa82bc0','Separate read and write buffer paths','Maya Chen','09:31',[4]],
  ['3bf302a','Merge branch \'main\' into stream cache','Maya Chen','Yesterday',[5,7]],
  ['167af78','Fix decoder when a frame spans two chunks','Rin Ito','Yesterday',[8]],
  ['15e73ac','Log retry budget for failed attempts','Theo Park','Yesterday',[7]],
  ['8b5cf29','Add timeout to connection handshake','Rin Ito','Yesterday',[9]],
  ['1db32c8','Add stream decoder benchmarks','Maya Chen','Nov 25',[10]],
  ['de731b9','Bump relay-engine to v0.9.2','Sam Rivera','Nov 25',[10]],
  ['914e2ab','Validate request headers at the boundary','Rin Ito','Nov 24',[11]],
  ['aa983c1','Move connection metrics into transport','Sam Rivera','Nov 24',[12]],
  ['6c2a8be','Add tracing spans to client requests','Theo Park','Nov 23',[13]],
  ['f12a091','Clean up the feature flag defaults','Maya Chen','Nov 23',[]]
];
const sampleMessages = {
  orbit:['Add activity filters to the audit view','Keep filter state across route changes','Restore a saved filter on reload','Render activity groups by date','Merge main into the audit branch','Add collection filters to the query key','Refresh view when a date filter changes','Move the navigation model into state','Add dashboard pagination tests','Bump orbit-dashboard to v0.9.2','Validate audit action types','Add structured query state','Update app diagnostics','Clean up unused dashboard flags'],
  fjord:['Support profile selection in the CLI','Print the effective profile in debug mode','Bound the SSH connection timeout','Extract connection options from config','Merge profile defaults','Resolve aliases before reading a profile','Log connection attempts at debug level','Use a stable sort for shell completions','Add profile selection tests','Bump fjord-cli to v0.9.2','Validate command flags at startup','Share remote transport settings','Add trace logs to SSH startup','Clean up old CLI flags']
};
const sampleCommitBodies = {
  relay:'Reuse buffers from the stream pool and size them to the frame payload.',
  orbit:'Persist audit filters across navigation and reloads.',
  fjord:'Read the selected profile before resolving connection options.'
};

const filesFor = p => {
  if (p.id === 'orbit') return [['M','src/routes/audit/filters.ts',23,7],['A','src/routes/audit/filters.test.ts',48,0],['M','src/state/activity.ts',11,3],['M','README.md',4,1]];
  if (p.id === 'fjord') return [['M','src/commands/profile.rs',18,9],['A','tests/profile_flags.rs',48,0],['M','src/config.rs',11,3],['M','README.md',4,1]];
  return [['M','src/transport/stream.rs',24,8],['M','src/transport/buffer.rs',12,3],['A','tests/stream_cache.rs',48,0],['M','benches/decoder.rs',10,2],['M','docs/transport.md',6,2]];
};

const authoredClocks = ['10:42','10:18','09:56','09:31','17:52','14:50','13:21','10:47','18:42','14:41','14:12','11:19','15:39','09:56'];
const committedClocks = ['10:51','10:31','10:08','09:40','18:32','15:14','13:56','11:22','19:33','15:05','14:23','11:42','16:00','10:06'];
const sampleChecks = ['Passed','Passed','Pending','Failed','Passed'];

const relayDiffHunks = [
  [
    [38,38,' ','    let frame_len = header.payload_len();'],
    [39,39,' ','    self.ensure_capacity(frame_len)?;'],
    [40,0,'-','    let mut buffer = Vec::with_capacity(frame_len);'],
    [41,0,'-','    self.reader.read_exact(&mut buffer)?;'],
    [0,40,'+','    let mut buffer = self.pool.take(frame_len);'],
    [0,41,'+','    buffer.resize(frame_len, 0);'],
    [0,42,'+','    self.reader.read_exact(&mut buffer)?;'],
    [42,43,' ','    Ok(Frame::new(header, buffer))'],
    [43,44,' ','}'],
    [44,45,' ',''],
    [45,46,' ','fn decode_header(reader: &mut Reader) -> Result<Header> {']
  ],
  [
    [112,113,' ','    fn recycle_frame(&mut self, frame: Frame) {'],
    [113,0,'-','        drop(frame);'],
    [0,114,'+','        self.pool.put(frame.into_buffer());'],
    [114,115,' ','    }'],
    [115,116,' ','']
  ],
  [
    [177,178,' ','fn buffer_limit(config: &DecoderConfig) -> usize {'],
    [178,0,'-','    config.max_payload'],
    [0,179,'+','    config.max_payload.min(MAX_POOL_BUFFER)'],
    [179,180,' ','}']
  ]
];

const logColumnDefs={
  message:{label:'Commit message',width:'var(--log-message-min)',min:85,max:4096},
  author:{label:'Author',width:'var(--log-author-width,111px)',min:48,max:600},
  date:{label:'Date',width:'var(--log-date-width,92px)',min:46,max:600},
  hash:{label:'Hash',width:'68px',min:48,max:600},
  checks:{label:'Checks',width:'var(--log-check-width,88px)',min:47,max:600},
  root:{label:'Root',width:'var(--log-root-width,110px)',min:46,max:600}
};
const defaultColumnVisibility={author:true,date:true,hash:true,checks:false,root:false};
const projectColumnLayouts=new Map();
function constrainColumnWidth(id,width) {
  const {min,max}=logColumnDefs[id];
  return Math.min(max,Math.max(min,Math.round(width)));
}
function readColumnLayout(saved) {
  const ids=Object.keys(logColumnDefs);
  const known=Array.isArray(saved?.order)?saved.order.filter(id=>ids.includes(id)):[];
  const order=[...new Set([...known,...ids])];
  const visible={...defaultColumnVisibility};
  for(const id of Object.keys(visible)) if(typeof saved?.visible?.[id]==='boolean') visible[id]=saved.visible[id];
  const widths={};
  for(const id of ids) if(Number.isFinite(saved?.widths?.[id])) widths[id]=constrainColumnWidth(id,saved.widths[id]);
  return {order,visible,widths};
}
function getColumnLayout() {
  if(!projectColumnLayouts.has(state.project)) projectColumnLayouts.set(state.project,readColumnLayout());
  return projectColumnLayouts.get(state.project);
}

// Repository snapshots and presentation state have separate lifetimes.
const tabs = [
  ['log','Log','history'], ['changes','Changes','changes'],
  ['stash','Stashes','stash'], ['worktrees','Worktrees','worktrees']
];
const paneKeys = ['left','right','diff','files','compare','console'];
const projectPaneLayouts = new Map();
const projectBranchLayouts = new Map();
const previousBranches = new WeakMap();
const projectLogPreferences = new Map();
const projectChangesLayouts = new Map();
const projectViews = new Map();
const historyKey = 'gitroom-prototype:projects';

function newLogViewOptions(project) {
  return {...readLogOptions(projectLogPreferences.get(project)?.options),expandedRuns:new Set()};
}

function newProjectView(project) {
  return {
    tab:'log', hash:'', selectedHashes:[], selectionAnchor:'', file:'', changeSide:'working',
    q:'', regex:false, matchCase:false, branch:'all', author:'', date:'', path:'', refQuery:'',
    selectedBranchNode:'branch:all', selectedBranchRefs:[], branchSelectionAnchor:'',
    diffMode:'side', diffCollapsed:false, diffHunk:{key:'',index:0},
    logScroll:{top:0,left:0}, hideLeft:false, hideRight:null, compactPanel:'',
    storage:'stash', entry:'', worktree:'', message:'', consoles:null,
    logOptions:newLogViewOptions(project), changeFilter:newChangeFilter()
  };
}

const state = {...newProjectView(), project:projects[0]?.id??null, openProjects:projects.map(project=>project.id),
  age:projects.map(project=>project.id), pin:new Set(), consoleOpen:false};
const projectViewKeys = Object.keys(newProjectView());
const p = () => projects.find(project=>project.id===state.project);
const repo = () => p().repo;
const detached = () => repo().detached !== null;
const branchName = () => {
  if(p().native) {
    const {branch,head,version}=p().native.snapshot;
    if(!version) return 'Loading repository…';
    return branch||(head?'detached '+head.slice(0,8):'No commits');
  }
  return detached()?'detached '+rowsFor(p())[repo().detached].hash:repo().branch;
};
const tracking = () => (!detached()&&repo().tracking[repo().branch]) || {ahead:0,behind:0};
const commit = () => {
  const rows=rowsFor(p());
  if(p().native) return rows[repo().indices.get(state.hash)??headIndex()];
  return rows.find(row=>row.hash===state.hash) || rows[headIndex()];
};
const headIndex = () => p().native?repo().head:repo().detached ?? repo().heads[repo().branch];
const commitMessage = row => row.body ? row.message+'\n'+row.body : row.message;
const sampleTags = [['v0.9.2',9],['v0.9.1',12]];
const searchTimers = new Map();
let activeMenu, toastTimer, dialogReturn, logColumnDrag, paneDrag;
let patchPreview;
let diffWindowBounds, diffReturnFocus;

function hunksFor(item) {
  return item[1]==='src/transport/stream.rs'?relayDiffHunks:[fileDiffRows(item)];
}

function sampleRepository(project) {
  const items=filesFor(project);
  const heads=refTable([['main',7],[project.topic,2],['release/0.9',9],[project.branch,0]]);
  const origin=sampleOrigin(project,refTable([['main',7],['feat/metrics',6],[project.branch,project.a?4:0]]));
  const tracking=refTable([[project.branch,{remote:origin.name,branch:project.branch,ahead:project.a,behind:project.b}]]);
  if(project.id==='relay') origin.branches['maintenance/retired']=9;
  const snapshot=(name,offset,count)=>({id:crypto.randomUUID?.()||String(Math.random()),name,
    branch:project.branch,base:0,date:'Nov 27',files:items.slice(offset,offset+count).map(item=>({
      item,hunks:hunksFor(item).map(lines=>({lines,staged:false}))
    }))});
  return initializeRelayTracking(project,{
    branch:project.branch, detached:null, heads, tags:refTable(sampleTags),
    remotes:[origin],
    tracking, commits:[],
    changes:items.slice(0,project.changes).map((item,i)=>({
      item,hunks:hunksFor(item).map((lines,j)=>({lines,staged:i===1&&j===0}))
    })),
    stash:Array.from({length:project.stashes},(_,i)=>snapshot(i?'Temporary diagnostics':'Stream decoder follow-up',i,1)),
    shelf:project.id==='relay'?[snapshot('Decoder benchmark notes',2,2),snapshot('Transport docs',4,1)]:[],
    worktrees:project.id==='relay'?[{path:'D:\\workspaces\\relay-benchmark',branch:'bench/decoder',locked:false}]:[]
  });
}

const refTable=entries=>Object.assign(Object.create(null),Object.fromEntries(entries));

function sampleOrigin(project,branches) {
  return {name:'origin',url:'https://example.com/team/'+encodeURIComponent(project.name)+'.git',
    branches,advertised:refTable(Object.entries(branches))};
}

function initializeRelayTracking(project,data) {
  if(project.id!=='relay'||data.relayTrackingInitialized) return data;
  data.relayTrackingInitialized=true;
  const origin=data.remotes.find(remote=>remote.name==='origin'&&remote.url===sampleOrigin(project,{}).url);
  if(!origin) return data;
  const hashes=new Set(data.commits.map(row=>row.hash));
  for(const {branch,local,upstream,incoming=[]} of [
    {branch:'main',local:7,upstream:7,incoming:[['30d29a1','Update handshake diagnostics'],['4fd0c5b','Refine connection timeout reporting']]},
    {branch:'release/0.9',local:9,upstream:9,incoming:[['659d8cc','Update v0.9 release notes']]},
    {branch:project.topic,local:2,upstream:6}
  ]) {
    const known=branch==='main'?upstream:undefined;
    if(data.heads[branch]!==local||Object.hasOwn(data.tracking,branch)||origin.branches[branch]!==known||
      origin.advertised[branch]!==known||incoming.some(([hash])=>hashes.has(hash))) continue;
    let parent=upstream;
    for(const [hash,message] of incoming) {
      data.commits.push({hash,message,author:'Sam Rivera',date:'Nov 26',day:26,authoredAt:'12:00',
        committedAt:'12:00',parents:[parent],files:[],checks:''});
      parent=relayRows.length+data.commits.length-1;
    }
    origin.branches[branch]=upstream;
    origin.advertised[branch]=parent;
    data.tracking[branch]={remote:origin.name,branch,ahead:Number(local!==upstream),behind:incoming.length};
  }
  return data;
}

const findRemote=name=>repo().remotes.find(remote=>remote.name===name);
const remoteRef=(remote,name)=>'remote:'+remote+':'+name;

function remoteBranch(ref) {
  if(!ref.startsWith('remote:')) return;
  const [,remote,name]=ref.split(':');
  const source=findRemote(remote);
  if(source&&Object.hasOwn(source.branches,name)) return {source,name,index:source.branches[name]};
}

function restoreRepository(snapshot,project) {
  if(!snapshot||!['commits','changes','stash','shelf','worktrees'].every(key=>Array.isArray(snapshot[key]))) return;
  if(!snapshot.heads||!snapshot.remotes||!snapshot.tracking) return;
  const limit=relayRows.length+snapshot.commits.length;
  const validRefs=refs=>refs&&typeof refs==='object'&&!Array.isArray(refs)&&
    Object.values(refs).every(index=>Number.isInteger(index)&&index>=0&&index<limit);
  const stored=snapshot.remotes, legacy=!Array.isArray(stored);
  if(!validRefs(snapshot.heads)||legacy&&!validRefs(stored)) return;
  const remotes=legacy?[sampleOrigin(project,refTable(Object.entries(stored)))]:stored;
  if(remotes.some(remote=>!validBranch(remote?.name)||!validRemoteUrl(remote.url)||
    !validRefs(remote.branches)||!validRefs(remote.advertised))||
    new Set(remotes.map(remote=>remote.name)).size!==remotes.length) return;
  const tracking=Object.entries(snapshot.tracking).map(([name,counts])=>[name,legacy?{...counts,remote:'origin',branch:name}:counts]);
  const detached=Number.isInteger(snapshot.detached)&&snapshot.detached>=0&&snapshot.detached<limit?snapshot.detached:null;
  if(detached===null&&!Object.hasOwn(snapshot.heads,snapshot.branch)) return;
  const tags=validRefs(snapshot.tags)?Object.entries(snapshot.tags):sampleTags;
  return initializeRelayTracking(project,{...snapshot, detached, heads:refTable(Object.entries(snapshot.heads)),tags:refTable(tags),
    remotes:remotes.map(remote=>({...remote,branches:refTable(Object.entries(remote.branches)),
      advertised:refTable(Object.entries(remote.advertised))})),tracking:refTable(tracking)});
}

function rowsFor(project) {
  const data=project.repo;
  if(project.native) return data.rows;
  const files=filesFor(project);
  const rows=relayRows.map(([hash,message,author,date,parents],index)=>({
    hash:project.id==='relay'?hash:((parseInt(hash,16)*(project.id==='orbit'?31:13))>>>0).toString(16).slice(0,7),
    message:sampleMessages[project.id]?.[index]||(project.custom?
      ['Initialize project','Update project configuration','Improve error handling','Add repository documentation'][index%4]:message),
    body:index===0&&sampleCommitBodies[project.id]?'\n'+sampleCommitBodies[project.id]:'',
    author,date,parents,index,day:date.includes(':')?27:date==='Yesterday'?26:Number(date.slice(4)),
    authoredAt:authoredClocks[index],committedAt:committedClocks[index],checks:sampleChecks[index]||'',
    files:index===0?files:files.slice(index%3,index%3+2).filter(item=>item[0]!=='A'),refs:[]
  })).concat(data.commits.map((row,index)=>({...row,index:relayRows.length+index,refs:[]})));
  for(const [name,index] of Object.entries(data.heads)) rows[index].refs.push([data.detached===null&&name===data.branch?'head':'branch',name]);
  if(data.detached!==null) rows[data.detached].refs.push(['head','HEAD']);
  for(const {name,branches} of data.remotes) {
    for(const [branch,index] of Object.entries(branches)) rows[index].refs.push(['remote',name+'/'+branch]);
  }
  for(const [name,index] of Object.entries(data.tags)) rows[index].refs.push(['tag',name]);
  for(const row of rows) row.refs.sort(([a],[b])=>Number(b==='head')-Number(a==='head'));
  return rows;
}

function paneLayout() {
  if(!projectPaneLayouts.has(state.project)) projectPaneLayouts.set(state.project,{});
  return (projectPaneLayouts.get(state.project)[state.tab] ??= {});
}

function branchTreeLayout() {
  if(!projectBranchLayouts.has(state.project)) projectBranchLayouts.set(state.project,{
    groupBranches:true,showOnlyFavorites:false,collapsed:new Set(),favoriteBranches:new Set(['local:main'])
  });
  return projectBranchLayouts.get(state.project);
}

function logPreferences(project=state.project) {
  if(!projectLogPreferences.has(project)) projectLogPreferences.set(project,{
    searchHistory:[],groupCommitFiles:true,collapsedDirectories:[],options:readLogOptions()
  });
  return projectLogPreferences.get(project);
}

function changesLayout() {
  if(!projectChangesLayouts.has(state.project)) projectChangesLayouts.set(state.project,{
    groupFiles:true,collapsed:{index:[],working:[]}
  });
  return projectChangesLayouts.get(state.project);
}

function loadProjects(saved) {
  try {
    if(!native.active) {
      saved=JSON.parse(localStorage.getItem(historyKey));
      applyThemeMode(['light','dark'].includes(saved?.theme)?saved.theme:'system');
    }
    if(!saved) return;
    if(native.active) {
      projects.push(...saved.nativeProjects.map(nativeProject));
    } else {
      const custom=(saved.custom||[]).filter(item=>item&&typeof item.name==='string'&&typeof item.path==='string'&&/^custom-\d+$/.test(item.id));
      projects.push(...custom.map(({id,name,path})=>customProject(id,name,path)));
    }
    const known=new Set(projects.map(project=>project.id));
    for(const project of projects) {
      const {id}=project;
      if(project.native) project.native.summary=saved.projectSummaries?.[id];
      const changes=saved.changesLayouts?.[id];
      if(changes) {
        const directories=side=>Array.isArray(changes.collapsed?.[side])
          ? changes.collapsed[side].filter(path=>typeof path==='string') : [];
        projectChangesLayouts.set(id,{groupFiles:changes.groupFiles!==false,
          collapsed:{index:directories('index'),working:directories('working')}});
      }
      if(!project.native) project.repo=restoreRepository(saved.repositories?.[id],project);
      if(saved.columnLayouts?.[id]) projectColumnLayouts.set(id,readColumnLayout(saved.columnLayouts[id]));
      const logPrefs=saved.logPreferences?.[id];
      if(logPrefs) {
        const strings=list=>Array.isArray(list)?list.filter(value=>typeof value==='string'):[];
        projectLogPreferences.set(id,{searchHistory:strings(logPrefs.searchHistory).slice(0,8),
          groupCommitFiles:logPrefs.groupCommitFiles!==false,collapsedDirectories:strings(logPrefs.collapsedDirectories),
          options:readLogOptions(logPrefs.options)});
      }
      const branchLayout=saved.branchLayouts?.[id];
      if(branchLayout) projectBranchLayouts.set(id,{groupBranches:branchLayout.groupBranches!==false,
        showOnlyFavorites:branchLayout.showOnlyFavorites===true,
        collapsed:new Set(Array.isArray(branchLayout.collapsed)?branchLayout.collapsed:[]),
        favoriteBranches:new Set(Array.isArray(branchLayout.favoriteBranches)?branchLayout.favoriteBranches:['local:main'])});
      const views={};
      for(const [view] of tabs) {
        const layout=saved.paneLayouts?.[id]?.[view];
        if(layout) views[view]=Object.fromEntries(paneKeys.filter(key=>Number.isFinite(layout[key])&&layout[key]>0).map(key=>[key,layout[key]]));
      }
      projectPaneLayouts.set(id,views);
    }
    state.age=[...new Set([...(saved.age||[]).filter(id=>known.has(id)),...known])];
    state.pin=new Set((saved.pin||[]).filter(id=>known.has(id)));
    if(known.has(saved.project)) state.project=saved.project;
    const open=Array.isArray(saved.open)?saved.open:state.openProjects;
    state.openProjects=[...new Set(open.filter(id=>known.has(id)))];
    if(!state.openProjects.includes(state.project)) state.openProjects.push(state.project);
    state.logOptions=newLogViewOptions(state.project);
  } catch { /* File URL storage depends on browser settings. */ }
}

function saveProjects(immediate=false) {
  try {
    const preferences={
      project:state.project,open:state.openProjects,age:state.age,pin:[...state.pin],theme:currentThemeMode(),
      columnLayouts:Object.fromEntries(projectColumnLayouts),paneLayouts:Object.fromEntries(projectPaneLayouts),
      logPreferences:Object.fromEntries(projectLogPreferences),
      changesLayouts:Object.fromEntries(projectChangesLayouts),
      branchLayouts:Object.fromEntries([...projectBranchLayouts].map(([id,layout])=>[id,{
        ...layout,collapsed:[...layout.collapsed],favoriteBranches:[...layout.favoriteBranches]
      }]))
    };
    if(native.active) {
      preferences.projectSummaries=Object.fromEntries(projects.filter(pr=>pr.native?.summary).map(pr=>[pr.id,pr.native.summary]));
      preferences.nativeProjects=projects.map(({id,name,path})=>({id,name,path}));
      scheduleDesktopSave(preferences,error=>toast(String(error)),immediate);
    } else {
      preferences.custom=projects.filter(item=>item.custom).map(({id,name,path})=>({id,name,path}));
      preferences.repositories=Object.fromEntries(projects.map(project=>[project.id,project.repo]));
      localStorage.setItem(historyKey,JSON.stringify(preferences));
    }
  } catch { /* The session continues when storage is unavailable. */ }
}

function customProject(id,name,path) {
  return {id,name,path,branch:'main',topic:'fix/example',a:0,b:0,changes:0,stashes:0,icon:'folder',custom:true};
}

function stagedFiles() {
  if(p().native) return repo().entries.filter(entry=>entry.side==='index');
  return repo().changes.filter(change=>change.hunks.some(hunk=>hunk.staged));
}

function changeEntries() {
  if(p().native) return repo().entries;
  return [true,false].flatMap(staged=>repo().changes.filter(change=>change.hunks.some(hunk=>hunk.staged===staged))
    .map(change=>({...change,side:staged?'index':'working',hunks:change.hunks.map((hunk,index)=>({...hunk,index})).filter(hunk=>hunk.staged===staged)})));
}

function changeDirectories() {
  return state.changeFilter.active ? state.changeFilter.collapsed : changesLayout().collapsed;
}

function diffEntries() {
  if(state.tab==='changes') {
    const entries=changeEntries();
    const filter=state.changeFilter;
    if(!changesLayout().groupFiles) return filter.entries(entries);
    if(p().native && repo().groupedEntries) return filter.entries(repo().groupedEntries);
    const flatten=node=>orderedDirectories(node).flatMap(([,folder])=>flatten(folder)).concat(node.items.map(({item})=>item));
    const ordered=['index','working'].flatMap(side=>flatten(directoryTree(entries.filter(entry=>entry.side===side),entry=>entry.item[1])));
    if(p().native) repo().groupedEntries=ordered;
    return filter.entries(ordered);
  }
  if(state.tab==='stash') return storageEntry()?.files||[];
  if(state.tab!=='log'||!hasLogResults()) return [];
  return selectedCommitEntries(selectedCommits());
}

function commitEntries(row) {
  if(p().native) return row.files.map(item=>({item,revision:row.oid,hunks:p().native.diffs.get(diffKey('revision',row.oid,item[1]))?.hunks??[]}));
  return row.files.map(item=>{
    const sampleLine=200+row.index*12;
    const sample=row.index>0&&row.index<relayRows.length?[[[sampleLine,0,'-','// Use the default configuration.'],
      [0,sampleLine,'+',`// ${row.message}.`]]]:hunksFor(item);
    return {item,hunks:(row.patches?.[item[1]]||sample).map(lines=>({lines}))};
  });
}

function selectedCommits() {
  if(p().native&&state.selectedHashes.length===1) {
    const row=repo().rows[repo().indices.get(state.selectedHashes[0])];
    return row?[row]:[];
  }
  const hashes=new Set(state.selectedHashes);
  return topologicalOrder(rowsFor(p())).filter(row=>hashes.has(row.hash)).reverse();
}

function selectedCommitEntries(rows, merge=false) {
  const entries=rows.flatMap(commitEntries);
  if(rows.length<2) return entries;
  const files=combineChanges(entries,true);
  if(!merge) return files;
  return files.map(({item,hunks})=>{
    const retained=new Map();
    for(const hunk of hunks) {
      const inverse=JSON.stringify(reverseHunk(hunk.lines));
      if(!retained.delete(inverse)) retained.set(JSON.stringify(hunk.lines),hunk);
    }
    return {item,hunks:[...retained.values()]};
  }).filter(entry=>entry.hunks.length);
}

function selectedEntry(entries=diffEntries()) {
  return entries.find(entry=>entry.item[1]===state.file&&(!entry.side||entry.side===state.changeSide))
    || entries.find(entry=>entry.item[1]===state.file) || entries[0];
}

const counts = (a,b) => `<span class="stats"><span class="plus">+${a}</span><span class="minus">−${b}</span></span>`;
const glyphForRef = variant => ({head:'branch',remote:'cloud',branch:'branch',tag:'tag'})[variant];
const renderRef = ([variant,label]) => `<span class="ref ${variant}" title="${esc(label)}">${icon(glyphForRef(variant),'xs')}<span>${esc(label)}</span></span>`;

const compact = () => matchMedia('(max-width: 480px)').matches;
const narrowEditor = () => native.embedded && matchMedia('(max-width: 930px)').matches;
const masterView = () => state.tab==='stash'||state.tab==='worktrees';
const leftVisible = () => compact()?state.compactPanel==='left':!state.hideLeft;
const rightVisible = () => !masterView()&&(compact()?state.compactPanel==='right':
  !(state.hideRight??(state.tab==='log'&&narrowEditor())));
const toggleAttrs = (name,on,controls) => `aria-label="${name}" title="${name}" aria-expanded="${on}" aria-controls="${controls}"`;
const disclosure = (id,glyph,label,on,controls,extra='') =>
  `<button type="button" class="icon-btn ${on?'active':''} ${extra}" data-action="${id}" ${toggleAttrs(label,on,controls)}>${icon(glyph,'sm')}</button>`;

const projectTabs = createProjectTabs($('project-tabs'), {state, projects, icon, iconBtn, esc, closeMenu, saveProjects});

function renderChrome() {
  const focus=document.activeElement;
  const regions=['project-tabs','top-actions','tabs','view-tools','status'].map($);
  const region=regions.find(el=>el.contains(focus));
  const statusReady=!p().native||p().native.statusReady;
  const {ahead,behind}=tracking();
  const delta=(n,cls,sign)=>n?`<span class="${cls}">${sign}${n}</span>`:'';
  $('brand-menu-indicator').innerHTML=icon('chevron','xs');
  $('project-add').innerHTML=icon('plus','sm');
  projectTabs.render();
  const consoleButton=(status=false)=>`<button type="button" class="${status?'':'btn console-toggle '+(state.consoleOpen?'active':'')}" data-action="console-toggle" ${toggleAttrs('Console (Ctrl+~)',state.consoleOpen,'console-drawer')}>${icon('console','sm')}<span class="label">Console</span>${status?'':'<kbd>Ctrl+~</kbd>'}</button>`;
  $('top-actions').innerHTML=`<button type="button" class="btn branch-quick" data-action="quick-branches" aria-haspopup="menu" aria-expanded="false" aria-controls="popover" title="${esc(branchName())}${statusReady?` · Ahead ${ahead} · Behind ${behind}`:''}">
    ${icon('branch','sm')}<span class="label">${esc(branchName())}</span>${delta(ahead,'ahead','↑')}${delta(behind,'behind','↓')}${icon('chevron','xs')}</button>
    <div class="sync-actions" aria-label="Remote synchronization">
      ${btn('fetch','refresh','Fetch')}${btn('pull','down','Pull','',delta(behind,'behind','↓'))}${btn('push','up','Push','',delta(ahead,'ahead','↑'))}
    </div>`;
  $('tabs').innerHTML=tabs.map(([id,label,glyph])=>`<button type="button" class="tab" role="tab" id="tab-${id}" tabindex="${state.tab===id?0:-1}"
    aria-controls="workspace" aria-selected="${state.tab===id}" data-action="tab:${id}">${icon(glyph,'sm')}${label}${id==='changes'&&statusReady?`<span class="badge">${repo().changes.length}</span>`:''}</button>`).join('');
  $('workspace').setAttribute('aria-labelledby','project-'+state.project+' tab-'+state.tab);
  $('view-tools').innerHTML=disclosure('panel-left','panelLeft','Toggle left panel',leftVisible(),'left-panel')+
    (masterView()?'':disclosure('panel-right','panelRight','Toggle right panel',rightVisible(),'right-panel'))+consoleButton();
  $('status').innerHTML=`<span class="status-item ellipsis" id="status-repo" title="${esc(p().path)} · HEAD ${esc(branchName())}">${icon('folder','xs')}<code class="ellipsis">${esc(p().path)}</code></span>
    ${detached()?`<span class="status-item" id="status-head"><code>${esc(branchName())}</code></span>`:''}
    <span class="spacer"></span>${p().native?`<span class="status-item status-author" id="status-author" hidden>${icon('user','xs')}<span class="ellipsis"></span></span>`:''}
    ${consoleButton(true)}<span class="status-item"><i class="dot"></i>${p().native?'Local repository':'Sample mode'}</span>`;
  if(p().native) renderGitAuthor(p().native.author);
  $('status').append(notifications.button);
  if(region&&focus.dataset.action) region.querySelector(`[data-action="${CSS.escape(focus.dataset.action)}"]`)?.focus({preventScroll:true});
  if (!projectTabs.dragging) revealSelectedTab($('project-tabs'));
  const search=$('project-search');
  if(search&&activeMenu?.key==='projects') {
    const options=$('project-options'),top=options.scrollTop;
    const focused=options.contains(document.activeElement)?document.activeElement.dataset.action:null;
    options.innerHTML=projectOverview(projects,state,icon,esc,search.value);
    options.scrollTop=top;
    if(focused) options.querySelector('[data-action="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
  }
}

function renderGitAuthor(author) {
  const item=$('status-author');
  item.hidden=author===undefined;
  if(item.hidden) return;
  const label=author?`${author.name} <${author.email}>`:'Git author not set';
  item.title=author?'Git author: '+label:label;
  item.querySelector('span').textContent=label;
}

function revealSelectedTab(strip) {
  const current=strip?.querySelector('.current')?.getBoundingClientRect();
  if(!current) return;
  const bounds=strip.getBoundingClientRect();
  if(current.width>bounds.width||current.left<bounds.left) strip.scrollLeft+=current.left-bounds.left;
  else if(current.right>bounds.right) strip.scrollLeft+=current.right-bounds.right;
}

function searchField(id, label, value = '', glyph = 'search') {
  return `<label class="search">${icon(glyph,'sm')}<input id="${id}" type="search" autocomplete="off" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}"></label>`;
}

function treeRow(value,label,glyph,depth,current=false) {
  const full=filterLabel('branch',value);
  const branch=isBranchRef(value);
  const {ahead,behind}=value.startsWith('local:')?repo().tracking[value.slice(6)]||{}:{};
  const countLabel=[behind&&`Incoming: ${behind}`,ahead&&`Outgoing: ${ahead}`].filter(Boolean).join(' · ');
  const row=`<button type="button" aria-label="${esc(full)}"${countLabel?` aria-description="${countLabel}"`:''}
    title="${esc(full)}" data-action="branch:${esc(value)}"
    ${branch?'data-branch-ref':''} aria-pressed="false" class="tree-row ${depth===undefined?'':'tree-node'}" style="--depth:${depth??0}"${current?' aria-current="true"':''}>
    ${icon(glyph,'sm')}<code class="ellipsis">${esc(label)}</code>${countLabel?`<span class="branch-counts" title="${countLabel}" aria-label="${countLabel}">${behind?`<span>↙${behind}</span>`:''}${ahead?`<span>↗${ahead}</span>`:''}</span>`:''}
    ${current?`<span class="tree-meta" aria-label="Current branch">${icon('check','xs')}<span class="current-label">Current</span></span>`:''}</button>`;
  if(!branch) return row;
  const favorite=branchTreeLayout().favoriteBranches.has(value), labelText=favoriteActionLabel(favorite);
  return `<div class="branch-item">${row}<button type="button" class="icon-btn branch-favorite" data-action="branch-favorite:${esc(value)}"
    title="${labelText}" aria-label="${labelText}" aria-pressed="${favorite}">${icon('star','xs')}</button></div>`;
}

function treeGroup(action,label,glyph,content,depth,query,title=label,count) {
  const expanded=Boolean(query)||!branchTreeLayout().collapsed.has(action);
  if(typeof content==='function') content=expanded?content():'';
  return `<button type="button" class="${depth===undefined?'tree-label':'tree-row tree-node tree-group'}" style="--depth:${depth??0}"
    data-action="${esc(action)}" title="${esc(title)}" aria-expanded="${expanded}">
    ${icon(expanded?'chevron':'right','xs')}${icon(glyph,'sm')}<span class="ellipsis">${esc(label)}</span>${count===undefined?'':'<span class="badge">'+count+'</span>'}</button>
    ${expanded&&content?`<div role="group" aria-label="${esc(label)}">${content}</div>`:''}`;
}

const isBranchRef=ref=>/^(local|remote):/.test(ref);
const isCurrentBranchRef=ref=>ref==='head'||(!detached()&&ref==='local:'+repo().branch);
const favoriteActionLabel=favorite=>favorite?'Remove from Favorites':'Add to Favorites';
const branchDirectory=(kind,source,path)=>`folder:${kind}:${source}:${path}`;
const compareBranchNames=new Intl.Collator(undefined,{numeric:true}).compare;

function renderRefNodes(names,kind,source,depth,query,matches) {
  const {groupBranches,showOnlyFavorites,favoriteBranches}=branchTreeLayout();
  const refs=[...names].sort(compareBranchNames).map(name=>({
    name,ref:kind==='remote'?remoteRef(source,name):kind+':'+name
  })).filter(({ref})=>matches(filterLabel('branch',ref))&&(!showOnlyFavorites||favoriteBranches.has(ref)));
  const leaf=({ref},label,level)=>treeRow(ref,label,kind==='tag'?'tag':'branch',level,isCurrentBranchRef(ref));
  if(!groupBranches) return refs.map(item=>leaf(item,item.name,depth)).join('');
  return renderDirectoryTree(directoryTree(refs,item=>item.name),(label,path,level,children,count)=>
    treeGroup(branchDirectory(kind,source,path),label,'folder',children,level,query,path,count),leaf,depth);
}

function renderTree() {
  const query=state.refQuery.trim().toLowerCase(), data=repo();
  const layout=branchTreeLayout();
  const {showOnlyFavorites}=layout;
  const previous=previousBranches.get(layout);
  if(data.branch&&previous!==data.branch) {
    if(previous) {
      layout.collapsed.delete('section:Local');
      for(const path of directoryPaths([data.branch],name=>name)) layout.collapsed.delete(branchDirectory('local','',path));
    }
    previousBranches.set(layout,data.branch);
  }
  const match=name=>name.toLowerCase().includes(query);
  const group=(action,label,glyph,render,depth,title)=>{
    if(!query&&!showOnlyFavorites) return treeGroup(action,label,glyph,render,depth,query,title);
    const content=render();
    return content?treeGroup(action,label,glyph,content,depth,query,title):'';
  };
  const local=()=>renderRefNodes(Object.keys(data.heads),'local','',1,query,match);
  const remote=()=>[...data.remotes].sort((a,b)=>compareBranchNames(a.name,b.name)).map(({name,url,branches})=>
    group('remote-source:'+name,name,'cloud',()=>renderRefNodes(Object.keys(branches),'remote',name,2,query,match),1,url)).join('');
  const tags=()=>renderRefNodes(Object.keys(data.tags),'tag','',1,query,match);
  const section=(name,glyph,render)=>group('section:'+name,name,glyph,render);
  const shortcuts=query?'':treeRow('all','All branches','layers')+treeRow('head','HEAD (Current Branch)','target');
  const content=section('Local','branch',local)+section('Remotes','cloud',remote)+(showOnlyFavorites?'':section('Tags','tag',tags));
  const tree=$('tree-items');
  tree.innerHTML=shortcuts+(content||`<div class="tree-empty">${query?'No matching branches':'No favorite branches'}</div>`);
  tree.branchRows=new Map(Array.from(tree.querySelectorAll('.tree-row,.tree-label'),row=>[row.dataset.action,row]));
  tree.groups=branchGroupActions();
  if(!query&&!showOnlyFavorites) {
    const totals={Local:Object.keys(data.heads).length,Remotes:data.remotes.reduce((n,r)=>n+Object.keys(r.branches).length,0),Tags:Object.keys(data.tags).length};
    for(const [section,count] of Object.entries(totals)) tree.branchRows.get('section:'+section)?.insertAdjacentHTML('beforeend','<span class="badge">'+count+'</span>');
  }
  const visible=ref=>tree.branchRows.has('branch:'+ref);
  state.selectedBranchRefs=state.selectedBranchRefs.filter(visible);
  if(!visible(state.branchSelectionAnchor)) state.branchSelectionAnchor=state.selectedBranchRefs.at(-1)||'';
  if(!tree.branchRows.has(state.selectedBranchNode)) {
    state.selectedBranchNode='branch:'+(state.selectedBranchRefs.at(-1)||'all');
  }
  updateBranchSelection();
}

function branchGroupActions() {
  const actions=new Set(['section:Local','section:Remotes','section:Tags']);
  const {groupBranches}=branchTreeLayout();
  const addDirectories=(kind,source,refs)=>{
    if(!groupBranches) return;
    for(const path of directoryPaths(Object.keys(refs),name=>name)) actions.add(branchDirectory(kind,source,path));
  };
  addDirectories('local','',repo().heads);
  addDirectories('tag','',repo().tags);
  for(const {name,branches} of repo().remotes) {
    actions.add('remote-source:'+name);
    addDirectories('remote',name,branches);
  }
  return [...actions];
}

function visibleBranchRefs() {
  return Array.from($('tree-items').querySelectorAll('[data-branch-ref]'),row=>row.dataset.action.slice(7));
}

function selectBranchNode(node,modifiers) {
  const ref=node.startsWith('branch:')?node.slice(7):'';
  const toggle=modifiers?.ctrlKey||modifiers?.metaKey;
  if(!isBranchRef(ref)) {
    Object.assign(state,{selectedBranchNode:node,selectedBranchRefs:[],branchSelectionAnchor:''});
  } else if(modifiers?.shiftKey&&state.branchSelectionAnchor) {
    const visible=visibleBranchRefs();
    const from=visible.indexOf(state.branchSelectionAnchor), to=visible.indexOf(ref);
    const range=from<0||to<0?[ref]:visible.slice(Math.min(from,to),Math.max(from,to)+1);
    if(to<from&&from>=0) range.reverse();
    state.selectedBranchRefs=toggle?[...new Set([...state.selectedBranchRefs,...range])]:range;
    state.selectedBranchNode=node;
  } else if(toggle) {
    state.selectedBranchRefs=state.selectedBranchRefs.includes(ref)?state.selectedBranchRefs.filter(item=>item!==ref):
      [...state.selectedBranchRefs,ref];
    state.selectedBranchNode='branch:'+(state.selectedBranchRefs.at(-1)||'all');
    state.branchSelectionAnchor=ref;
  } else {
    Object.assign(state,{selectedBranchNode:node,selectedBranchRefs:[ref],branchSelectionAnchor:ref});
  }
}

function selectedBranchRef() {
  if(state.selectedBranchRefs.length>1) return '';
  if(state.selectedBranchRefs.length===1) return state.selectedBranchRefs[0];
  const node=state.selectedBranchNode;
  const ref=node.startsWith('branch:')?node.slice(7):'';
  return (isBranchRef(ref)||ref==='head')&&refIndex(ref)!==undefined?ref:'';
}

function updateBranchSelection() {
  const selectedRefs=new Set(state.selectedBranchRefs);
  const tree=$('tree-items');
  const actions=selectedRefs.size?[...selectedRefs].map(ref=>'branch:'+ref):[state.selectedBranchNode];
  const selected=new Set(actions);
  for(const row of tree.querySelectorAll('.selected')) {
    if(selected.has(row.dataset.action)) continue;
    row.classList.remove('selected');
    if(row.hasAttribute('aria-pressed')) row.setAttribute('aria-pressed',false);
  }
  for(const action of actions) {
    const row=tree.branchRows.get(action);
    if(!row) continue;
    row.classList.add('selected');
    if(!row.hasAttribute('aria-expanded')) row.setAttribute('aria-pressed',true);
  }
  const ref=selectedBranchRef(), target=ref||'head';
  const layout=branchTreeLayout();
  const multiple=selectedRefs.size>1;
  const compare=Boolean(ref)&&!isCurrentBranchRef(ref);
  const canUpdate=repo().remotes.length>0&&!(isCurrentBranchRef(target)&&detached());
  $('branch-update').disabled=multiple?!branchUpdateTargets(state.selectedBranchRefs).length:!canUpdate;
  $('branch-delete-selected').disabled=multiple?!state.selectedBranchRefs.some(canDeleteBranch):!canDeleteBranch(ref);
  $('branch-compare-selected').disabled=multiple?selectedRefs.size!==2:!compare;
  $('branch-navigate').disabled=multiple;
  for(const [id,label] of [
    ['branch-compare-selected',multiple?'Compare Branches':'Compare with Current'],
    ['branch-delete-selected',multiple?'Delete Branches':'Delete Selected Branch'],
    ['branch-update',multiple?'Update Selected':'Update Selected Branch']
  ]) {
    $(id).title=label;
    $(id).setAttribute('aria-label',label);
  }
  $('branch-filter-selected').disabled=!ref;
  $('branch-filter-selected').setAttribute('aria-pressed',Boolean(ref)&&state.branch===ref);
  $('branch-fetch-all').disabled=!repo().remotes.length;
  $('branch-favorites').setAttribute('aria-pressed',layout.showOnlyFavorites);
  $('branch-group').setAttribute('aria-pressed',layout.groupBranches);
  updateDirectoryButtons(document.querySelector('.branch-rail .directory-buttons'),
    state.refQuery.trim()?{}:directoryAvailability(tree.groups,layout.collapsed));
}

function filterLabel(key,value) {
  if(key!=='branch') return value;
  if(value==='all') return 'All branches';
  if(value==='head') return 'HEAD (Current Branch)';
  if(value.startsWith('range:')) return value.slice(6);
  if(value.startsWith('remote:')) return value.slice(7).replace(':','/');
  return value.replace(/^(local|tag):/,'');
}

function refIndex(ref) {
  if(ref==='head') return headIndex();
  const colon=ref.indexOf(':');
  if(colon<0) return;
  const kind=ref.slice(0,colon), name=ref.slice(colon+1);
  if(kind==='local') return repo().heads[name];
  if(kind==='remote') return remoteBranch(ref)?.index;
  if(kind==='tag') return repo().tags[name];
}

function resolveRevision(value,rows) {
  if(value==='HEAD') return rows[headIndex()];
  if(Object.hasOwn(repo().heads,value)) return rows[repo().heads[value]];
  if(Object.hasOwn(repo().tags,value)) return rows[repo().tags[value]];
  const slash=value.indexOf('/');
  const remote=slash<0?null:remoteBranch(remoteRef(value.slice(0,slash),value.slice(slash+1)));
  if(remote) return rows[remote.index];
  if(!/^[\da-f]+$/i.test(value)) return;
  const prefix=value.toLowerCase();
  const matches=rows.filter(row=>row.hash.startsWith(prefix));
  return matches.find(row=>row.hash===prefix)??(matches.length===1?matches[0]:undefined);
}

function resolveBranchRange(expression,rows) {
  const parts=expression.split('..').map(part=>part.trim());
  if(parts.length!==2||parts.some(part=>!part||part.startsWith('.')||part.endsWith('.'))) return;
  const [left,right]=parts.map(part=>resolveRevision(part,rows));
  if(left&&right) return {left:left.index,right:right.index,label:parts.join('..')};
}

function logSearchMatcher() {
  const query=state.q.trim();
  if(!query) return {test:()=>true};
  if(!state.regex) {
    const needle=state.matchCase?query:query.toLowerCase();
    return {test:text=>(state.matchCase?text:text.toLowerCase()).includes(needle)};
  }
  try {
    const pattern=new RegExp(query,state.matchCase?'':'i');
    return {test:text=>pattern.test(text)};
  } catch {
    return {invalid:true,test:()=>false};
  }
}

function logSearchField() {
  const mode=(name,label,text,pressed)=>`<button type="button" class="icon-btn search-mode" data-action="search-mode:${name}"
    title="${label}" aria-label="${label}" aria-pressed="${pressed}">${text}</button>`;
  return `<div class="search log-search">
    <button type="button" class="icon-btn" data-action="search-history" title="Search history" aria-label="Search history"
      aria-haspopup="menu" aria-expanded="false" aria-controls="popover">${icon('search','sm')}</button>
    <input id="log-search" type="search" autocomplete="off" placeholder="Text or hash" aria-label="Text or hash"
      aria-describedby="log-search-error" value="${esc(state.q)}">
    ${mode('regex','Regex','.*',state.regex)}${mode('matchCase','Match Case','Cc',state.matchCase)}</div>`;
}

function filters() {
  const filter=(key,glyph,label)=>{
    const on=state[key]&&state[key]!=='all';
    const text=esc(on?filterLabel(key,state[key]):label);
    return `<button type="button" data-action="filter:${key}" class="pill-btn ${on?'on':''}" title="${text}" aria-haspopup="menu" aria-expanded="false">
      ${icon(glyph,'xs')}<span class="ellipsis">${text}</span>${icon('chevron','xs')}</button>`;
  };
  return `<div class="filters">${logSearchField()}${filter('branch','branch','Branch')}
    ${filter('author','user','Author')}${filter('date','calendar','Date')}${filter('path','folder','Path')}
    <button type="button" class="btn" id="clear-filters" data-action="clear-filters" ${activeFilters()?'':'hidden'}>Clear</button>
    <span class="spacer"></span>${iconBtn('log-graph','sortGraph','Graph options')}${iconBtn('log-view','eye','Log display options')}
    <span id="log-search-error" class="search-error" role="status" hidden>Invalid regular expression</span></div>`;
}

function activeFilters() {
  return Boolean(state.q||state.branch!=='all'||state.author||state.date||state.path);
}

function ancestry(rows, head, firstParent=false) {
  const seen=new Set();
  const stack=Array.isArray(head)?[...head]:head===undefined?[]:[head];
  while(stack.length) {
    const index=stack.pop();
    if(seen.has(index)||!rows[index]) continue;
    seen.add(index);
    stack.push(...logParents(rows[index],firstParent));
  }
  return seen;
}

function logAncestry(rows) {
  const {heads,tags,remotes}=repo();
  if(p().native) return new Set(repo().logRoots);
  return ancestry(rows,[headIndex(),...Object.values(heads),...Object.values(tags),
    ...remotes.flatMap(remote=>Object.values(remote.branches))]);
}

function dateOrder(a,b) {
  return (b.stamp||0)-(a.stamp||0)||b.day-a.day||b.committedAt.localeCompare(a.committedAt)||a.index-b.index;
}
const logOrders=new WeakMap();
function orderedLogRows(rows,group=state.logOptions.sort==='topo') {
  if(!p().native) return orderCommitRows(rows,dateOrder,group);
  if(!logOrders.has(rows)) logOrders.set(rows,{});
  const orders=logOrders.get(rows);
  return orders[group]??=orderCommitRows(rows,dateOrder,group);
}
const topologicalOrder=rows=>orderedLogRows(rows,true);
const hasLogResults=()=>p().native?Boolean($('log-table')?.nativeRows):visibleRows().length>0;

function visibleRows(rows=rowsFor(p()), ordered=orderedLogRows(rows)) {
  const {firstParent,noMerges}=state.logOptions.filters;
  if(p().native&&!firstParent&&!noMerges&&!activeFilters()) return ordered;
  const head=refIndex(state.branch);
  const ranged=state.branch.startsWith('range:');
  const range=ranged?resolveBranchRange(state.branch.slice(6),rows):null;
  const exclude=range?ancestry(rows,range.left):new Set();
  const reachable=range?ancestry(rows,range.right,firstParent):ranged?new Set():
    head!==undefined||firstParent?ancestry(rows,head??headIndex(),firstParent):logAncestry(rows);
  const search=logSearchMatcher();
  return ordered.filter(row=>reachable.has(row.index)&&!exclude.has(row.index)&&(!noMerges||!isLogMerge(row))
    &&(!state.q||[row.message,row.hash,...(row.body?[commitMessage(row)]:[]),...row.refs.map(ref=>ref[1])].some(search.test))
    &&(!state.author||row.author===state.author)&&(!state.date||state.date===rowDate(row))
    &&(!state.path||p().native?.paths.get(state.path)?.hits.has(row.oid)||row.files.some(([,path])=>path===state.path||path.startsWith(state.path+'/'))));
}

function displayRows(rows) {
  if(!state.logOptions.fold||state.q.trim()) return rows;
  const children=new Map();
  const all=rowsFor(p()), reachable=logAncestry(all);
  for(const row of all) if(reachable.has(row.index)) {
    for(const parent of row.parents) children.set(parent,(children.get(parent)||0)+1);
  }
  const linear=row=>row.parents.length===1&&!isLogMerge(row)&&!row.refs.length&&children.get(row.index)===1;
  const byIndex=new Map(rows.map(row=>[row.index,row]));
  const hidden=new Set();
  const result=[];
  for(const row of rows) {
    if(hidden.has(row.index)) continue;
    if(!linear(row)||state.logOptions.expandedRuns.has(row.hash)) {
      result.push(row);
      continue;
    }
    const run=[row.hash];
    for(let parent=byIndex.get(row.parents[0]);parent&&linear(parent);parent=byIndex.get(parent.parents[0])) {
      hidden.add(parent.index);
      run.push(parent.hash);
    }
    result.push(run.length>1?{...row,folded:run}:row);
  }
  return result.every(row=>row.folded)?rows:result;
}
function getLogColumns() {
  const {order,visible}=getColumnLayout();
  return order.filter(id=>id==='message'||visible[id]);
}
function applyLogColumnGrid() {
  const table=$('log-table');
  const {widths}=getColumnLayout();
  const ids=getLogColumns();
  const minimums=ids.map(id=>widths[id]===undefined?logColumnDefs[id].width:`${widths[id]}px`);
  const tracks=minimums.map((width,index)=>ids[index]==='message'&&widths.message===undefined?`minmax(${width},1fr)`:width);
  table.style.setProperty('--log-column-tracks',tracks.join(' '));
  table.style.setProperty('--log-table-width',`max(100%, calc(var(--graph-width) + ${minimums.join(' + ')} + 5px))`);
}
function updateColumnDividerValues() {
  $('log-head')?.querySelectorAll('[data-column-resize]').forEach(handle=>{
    const width=Math.round(handle.parentElement.getBoundingClientRect().width);
    if(width) handle.setAttribute('aria-valuenow',width);
  });
}
function renderLogHead() {
  applyLogColumnGrid();
  const header=$('log-head');
  header.innerHTML=`<span class="log-graph-cell">Graph</span>${getLogColumns().map(id=>{
    const {label,min,max}=logColumnDefs[id];
    return `<span class="log-column-head col-${id}" data-log-column="${id}">
      <button type="button" class="log-column-label ellipsis" data-column-move="${id}" aria-label="Move ${label} column" title="Drag to reorder ${label}">${label}</button>
      <span class="log-column-divider" data-column-resize="${id}" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize ${label} column" aria-valuemin="${min}" aria-valuemax="${max}" title="Drag to resize ${label}"></span>
    </span>`;
  }).join('')}`;
  updateColumnDividerValues();
}
function reorderLogColumn(id,target,side) {
  const layout=getColumnLayout();
  const order=layout.order.filter(column=>column!==id);
  order.splice(order.indexOf(target)+(side==='after'?1:0),0,id);
  if(order.every((column,index)=>column===layout.order[index])) return;
  layout.order=order;
  renderLogHead();renderRows();
  saveProjects();
  const button=$('log-head').querySelector(`[data-column-move="${id}"]`);
  button.focus({preventScroll:true});
  return button;
}
function startLogColumnDrag(event) {
  if(event.button!==0||!event.isPrimary||logColumnDrag) return;
  const control=event.target.closest('[data-column-move], [data-column-resize]');
  if(!control) return;
  event.preventDefault();
  closeMenu();
  control.focus({preventScroll:true});
  const header=control.parentElement, id=header.dataset.logColumn;
  const layout=getColumnLayout();
  logColumnDrag={control,header,id,layout,table:$('log-table'),pointer:event.pointerId,
    resizing:control.hasAttribute('data-column-resize'),startX:event.clientX,
    startWidth:Math.round(header.getBoundingClientRect().width),savedWidth:layout.widths[id],
    active:false,frame:0,target:null};
  if(event.isTrusted) control.setPointerCapture(event.pointerId);
}
function markLogColumnDrop(drag,target=null,side='before') {
  if(drag.target===target&&drag.side===side) return;
  drag.target?.classList.remove(`drop-${drag.side}`);
  drag.target=target;
  drag.side=side;
  target?.classList.add(`drop-${side}`);
}
function findLogColumnDrop(drag) {
  const head=$('log-head');
  const {top,bottom}=head.getBoundingClientRect();
  if(drag.y<top-24||drag.y>bottom+40) {markLogColumnDrop(drag);return;}
  const candidates=[...head.querySelectorAll('[data-log-column]')].filter(item=>item!==drag.header);
  if(!candidates.length) return;
  const next=candidates.find(item=>{
    const rect=item.getBoundingClientRect();
    return drag.x<rect.left+rect.width/2;
  });
  markLogColumnDrop(drag,next||candidates.at(-1),next?'before':'after');
}
function scrollLogColumnDrag(drag) {
  if(drag.frame||!drag.target) return;
  const {table}=drag;
  const left=table.getBoundingClientRect().left;
  const graphRight=left+$('log-head').firstElementChild.getBoundingClientRect().width;
  const right=left+table.clientWidth;
  const speed=drag.x<graphRight+22?-Math.min(18,graphRight+22-drag.x):Math.max(0,Math.min(18,drag.x-right+22));
  if(!speed) return;
  drag.frame=requestAnimationFrame(()=>{
    drag.frame=0;
    if(logColumnDrag!==drag||!drag.target) return;
    const previous=table.scrollLeft;
    table.scrollLeft+=speed;
    if(previous===table.scrollLeft) return;
    findLogColumnDrop(drag);scrollLogColumnDrag(drag);
  });
}
function moveLogColumnDrag(event) {
  const drag=logColumnDrag;
  if(!drag||drag.pointer!==event.pointerId) return;
  const delta=event.clientX-drag.startX;
  if(!drag.active) {
    if(Math.abs(delta)<4) return;
    drag.active=true;
    drag.table.classList.add('log-column-dragging');
    if(drag.resizing) drag.control.classList.add('is-resizing');
    else drag.header.classList.add('is-moving');
  }
  event.preventDefault();
  if(drag.resizing) {
    const width=constrainColumnWidth(drag.id,drag.startWidth+delta);
    if(width===drag.layout.widths[drag.id]) return;
    drag.layout.widths[drag.id]=width;
    drag.control.setAttribute('aria-valuenow',width);
    applyLogColumnGrid();
  } else {
    drag.x=event.clientX;drag.y=event.clientY;
    findLogColumnDrop(drag);
    scrollLogColumnDrag(drag);
  }
}
function finishLogColumnDrag(keep) {
  const drag=logColumnDrag;
  if(!drag) return;
  logColumnDrag=null;
  cancelAnimationFrame(drag.frame);
  drag.table.classList.remove('log-column-dragging');
  drag.control.classList.remove('is-resizing');
  drag.header.classList.remove('is-moving');
  drag.target?.classList.remove(`drop-${drag.side}`);
  if(drag.control.hasPointerCapture(drag.pointer)) drag.control.releasePointerCapture(drag.pointer);
  if(!drag.active) return;
  if(drag.resizing) {
    const {widths}=drag.layout;
    if(!keep||(drag.savedWidth===undefined&&widths[drag.id]===drag.startWidth)) {
      if(drag.savedWidth===undefined) delete widths[drag.id];
      else widths[drag.id]=drag.savedWidth;
      applyLogColumnGrid();
    } else if(widths[drag.id]!==drag.savedWidth) saveProjects();
    updateColumnDividerValues();
  } else if(keep&&drag.target) reorderLogColumn(drag.id,drag.target.dataset.logColumn,drag.side);
}
function handleLogColumnKey(event) {
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight') return false;
  const {columnResize,columnMove}=event.target.dataset;
  if(!columnResize&&!columnMove) return false;
  event.preventDefault();
  const step=event.key==='ArrowLeft'?-1:1;
  if(columnResize) {
    const width=event.target.parentElement.getBoundingClientRect().width;
    getColumnLayout().widths[columnResize]=constrainColumnWidth(columnResize,width+step*16);
    applyLogColumnGrid();updateColumnDividerValues();saveProjects();
  } else {
    const columns=getLogColumns();
    const target=columns[columns.indexOf(columnMove)+step];
    if(target) reorderLogColumn(columnMove,target,step<0?'before':'after')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  return true;
}
function renderLogCell(row,id) {
  if(id==='message') {
    const left=state.logOptions.show.refsLeft;
    const refs=renderLogRefs(row.refs);
    const message=`<span class="message">${esc(row.message)}</span>`;
    return `<span class="row-main ${left?'':'refs-right'}" data-log-cell="message">${left?refs+message:message+refs}</span>`;
  }
  if(id==='date') {
    const commitTime=state.logOptions.show.commitTime;
    const time=commitTime?row.committedAt:row.authoredAt;
    const date=row.stamp?row.date:row.day===27?time:commitTime?`${row.date} ${time}`:row.date;
    return `<span class="log-cell date ellipsis" data-log-cell="date" title="${esc(date)}">${esc(date)}</span>`;
  }
  if(id==='checks') return `<span class="log-cell checks" data-log-cell="checks" data-ci="${row.checks}">${row.checks?`${icon(row.checks==='Passed'?'check':row.checks==='Failed'?'close':'history','xs')}<span class="ellipsis">${row.checks}</span>`:'—'}</span>`;
  const value=id==='root'?p().name:row[id];
  return `<span class="log-cell ${id} ellipsis" data-log-cell="${id}" title="${esc(value)}">${esc(value)}</span>`;
}
function renderLogRefs(refs) {
  if(!refs.length) return '';
  const {compact,tags}=state.logOptions.show;
  const render=([variant,label],more=[])=>{
    const title=[label,...more.map(ref=>ref[1])].join(' · ');
    return `<span class="ref ${variant}" title="${esc(title)}">${icon(glyphForRef(variant),'xs')}${variant!=='tag'||tags?`<span>${esc(label)}</span>`:''}${more.length?`<small>+${more.length}</small>`:''}</span>`;
  };
  const branches=refs.filter(([variant])=>variant!=='tag');
  const tagRefs=refs.filter(([variant])=>variant==='tag');
  const visible=compact?(branches.length?render(branches[0],branches.slice(1)):'')+tagRefs.map(ref=>render(ref)).join(''):
    refs.map(ref=>render(ref)).join('');
  return `<span class="log-refs">${visible}</span>`;
}
function setCommitSelection(hash='',hashes=hash?[hash]:[],anchor=hash) {
  state.hash=hash;
  state.selectedHashes=hashes;
  state.selectionAnchor=anchor;
  state.file='';
}

function ownCommit(row) {
  const model=p().native;
  if(!model) return row.author==='Maya Chen'||row.author==='You';
  const email=model.author?.email.trim();
  return Boolean(email && row.authorEmail?.trim().toLowerCase()===email.toLowerCase());
}

// Selection and author changes only affect the buttons currently on screen.
function refreshVisibleCommits(view) {
  for(const button of $('log-rows').querySelectorAll('[data-action^="commit:"]')) {
    const hash=button.dataset.action.slice('commit:'.length);
    const selected=view.selection.has(hash);
    if(button.classList.contains('selected')!==selected) {
      button.classList.toggle('selected',selected);
      button.setAttribute('aria-pressed',String(selected));
    }
    const row=view.rows[view.indices.get(hash)];
    button.classList.toggle('my-commit',state.logOptions.highlight.mine&&ownCommit(row));
  }
}

const logRowHeight=29;
const logOverscan=12;
function renderLogWindow(table) {
  const view=table.nativeRows;
  if(!view) return;
  const page=Math.ceil(table.clientHeight/logRowHeight);
  const start=Math.min(Math.max(0,view.count-page),Math.max(0,Math.floor(table.scrollTop/logRowHeight)-logOverscan));
  const end=Math.min(view.count,start+page+logOverscan*2+1);
  const previousStart=view.start, previousEnd=view.end;
  if(previousStart===start&&previousEnd===end) return;
  view.start=start;view.end=end;
  const list=$('log-rows');
  const above=start*logRowHeight, below=(view.count-end)*logRowHeight;
  if(previousStart===undefined||start>=previousEnd||end<=previousStart) {
    list.innerHTML='<div aria-hidden="true" style="height:'+above+'px"></div>'+
      view.render(start,end)+'<div aria-hidden="true" style="height:'+below+'px"></div>';
    return;
  }
  // Keep overlapping rows (and focus) intact as the viewport moves.
  const top=list.firstElementChild, bottom=list.lastElementChild;
  for(let i=previousStart;i<start;i++) top.nextElementSibling.remove();
  for(let i=previousEnd;i>end;i--) bottom.previousElementSibling.remove();
  if(start<previousStart) top.insertAdjacentHTML('afterend',view.render(start,previousStart));
  if(end>previousEnd) bottom.insertAdjacentHTML('beforebegin',view.render(previousEnd,end));
  top.style.height=above+'px';
  bottom.style.height=below+'px';
}
function revealNativeLogRow(hash) {
  const table=$('log-table'), view=table?.nativeRows;
  const index=view?.indices.get(hash);
  if(index===undefined) return;
  const top=index*logRowHeight;
  if(top<table.scrollTop||top+logRowHeight>table.scrollTop+table.clientHeight-$('log-head').offsetHeight) {
    table.scrollTop=Math.max(0,top-Math.floor(table.clientHeight/3));
  }
  renderLogWindow(table);
}
function renderRows() {
  if(p().native&&state.path) void ensureNativePath(state.path);
  const invalid=Boolean(logSearchMatcher().invalid);
  $('log-search').setAttribute('aria-invalid',invalid);
  $('log-search-error').hidden=!invalid;
  const all=rowsFor(p());
  const ordered=orderedLogRows(all);
  const commits=visibleRows(all,ordered);
  const rows=displayRows(commits);
  const graph=buildCommitGraph(ordered,rows,{
    firstParent:state.logOptions.filters.firstParent,longEdges:state.logOptions.show.longEdges,head:headIndex()
  });
  const table=$('log-table'), model=p().native;
  table.style.setProperty('--graph-width',graph.width+'px');
  const columns=getLogColumns();
  const selectable=rows.filter(row=>!row.folded);
  const available=new Set(selectable.map(row=>row.hash));
  if(selectable.length&&(state.selectedHashes.length||!state.selectionAnchor)) {
    const retained=state.selectedHashes.filter(hash=>available.has(hash));
    const hash=retained.includes(state.hash)?state.hash:retained.at(-1)||
      (available.has(commit()?.hash)?commit().hash:selectable[0].hash);
    if(hash!==state.hash||retained.length!==state.selectedHashes.length) {
      setCommitSelection(hash,retained.length?retained:[hash],available.has(state.selectionAnchor)?state.selectionAnchor:hash);
    }
  }
  const selection=new Set(state.selectedHashes);
  const currentBranch=ancestry(all,headIndex());
  const {highlight}=state.logOptions;
  const render=(start,end)=>{
    const diagrams=graph.render(start,end);
    return rows.slice(start,end).map((row,offset)=>{
      const diagram=`<span class="log-graph-cell">${diagrams[offset]}</span>`;
      if(row.folded) return `<button type="button" class="commit-row log-cols" data-action="expand-run:${row.hash}" title="Expand ${row.folded.length} commits">${diagram}<span class="fold-message">${icon('right','xs')}${row.folded.length} commits collapsed</span></button>`;
      const isCurrent=currentBranch.has(row.index);
      const isSelected=selection.has(row.hash);
      const dimmed=(highlight.merges&&isLogMerge(row))||(highlight.unpicked&&!isCurrent);
      const classes=[
        isSelected?'selected':'',highlight.current&&isCurrent?'branch-highlight':'',
        highlight.mine&&ownCommit(row)?'my-commit':'',dimmed?'muted-commit':''
      ].join(' ');
      return `<button type="button" class="commit-row log-cols ${classes}" data-action="commit:${row.hash}" aria-pressed="${isSelected}" title="${esc(row.message)} · ${row.hash}">${diagram}${columns.map(id=>renderLogCell(row,id)).join('')}</button>`;
    }).join('');
  };
  if(rows.length&&model) {
    table.nativeRows={rows,selection,render,count:rows.length,indices:new Map(rows.map((row,index)=>[row.hash,index]))};
    renderLogWindow(table);
  } else {
    table.nativeRows=null;
    $('log-rows').innerHTML=render(0,rows.length)||empty('search','No matching commits');
  }
  const load=$('load-log-page');
  if(load) load.hidden=!model?.more;
  const folded=rows.reduce((total,row)=>total+(row.folded?.length||0),0);
  const scope=commits.length!==all.length?' of '+all.length+' loaded':p().native?.more?' loaded':'';
  $('log-count').textContent=`${commits.length} ${commits.length===1?'commit':'commits'}${scope}${folded?` · ${folded} collapsed`:''}`;
  const {ahead,behind}=tracking();
  const branch=branchName();
  $('log').querySelector('.log-context').innerHTML=`${icon('branch','xs')}<code class="ellipsis" title="${esc(branch)}">${esc(branch)}</code>
    ${ahead?'<span class="plus">↑ '+ahead+' outgoing</span>':''}${behind?'<span class="behind">↓ '+behind+' incoming</span>':''}`;
}

function fileRow(entry, selected=false, depth=0, term='') {
  const [kind,path]=entry.item;
  const split=path.lastIndexOf('/')+1;
  const side=entry.side||'commit';
  return `<button type="button" class="file-row ${selected?'selected':''}" data-action="file:${esc(side+':'+path)}"${depth?` style="--depth:${depth}"`:''}
    aria-pressed="${selected}" aria-label="${esc(path)}${entry.side?(entry.side==='index'?' · Staged':' · Unstaged'):''}" title="${esc(path)}">
    <span class="status-letter" data-kind="${esc(kind)}">${kind}</span><span class="file-name"><span class="basename ellipsis">${changePathLabel(path,split,path.length,term,esc)}</span>
    ${depth?'':`<small class="ellipsis">${changePathLabel(path,0,split,term,esc)}</small>`}</span>${lineCountStats(fileLineTotals(entry))}</button>`;
}

function lineTotals(entry) {
  if(entry.revision) return [entry.item[2],entry.item[3]];
  if(entry.totals) return entry.totals;
  const lines=entry.hunks.flatMap(hunk=>hunk.lines);
  return [lines.filter(line=>line[2]==='+').length,lines.filter(line=>line[2]==='-').length];
}

const fileLineTotals=entry=>entry.totals===null?null:lineTotals(entry);
const lineCountStats=totals=>totals===null?'<span class="stats" title="Line counts unavailable">—</span>':counts(...totals);

const rowDate=row=>!row.stamp&&row.day===27?'Nov 27':row.date;

const paneLabels={left:'Resize left panel',right:'Resize right panel',diff:'Resize docked diff',files:'Resize changed files',compare:'Resize before and after panes',console:'Resize Console'};
function paneSplitter(key,label=paneLabels[key]) {
  const vertical=key==='left'||key==='right'||key==='compare';
  return `<div class="pane-splitter ${vertical?'vertical':'horizontal'}" data-pane-drag="${key}" role="separator" tabindex="0" aria-orientation="${vertical?'vertical':'horizontal'}" aria-label="${label}" title="${label}"></div>`;
}
function workspaceSplitters(left=true,right=true) {
  return `${left?paneSplitter('left'):''}${right?paneSplitter('right'):''}`;
}
function clampSize(value,min,max) {return Math.min(Math.max(value,min),Math.max(min,max));}
const centerMin=width=>width<=840?190:242;
function applyPaneLayout(priority='') {
  const workspace=$('workspace');
  const prefs=paneLayout(), styles=getComputedStyle(workspace);
  const log=state.tab==='log';
  const showLeft=leftVisible()&&(log||!compact());
  const showRight=rightVisible()&&!compact();
  const railWidth=log&&!showLeft?parseFloat(styles.getPropertyValue('--branches-collapsed-width')):0;
  const leftMin=showLeft?125:railWidth, rightMin=showRight?166:0;
  let a=showLeft?Math.max(leftMin,prefs.left??parseFloat(styles.getPropertyValue('--default-left'))):railWidth;
  let b=showRight?Math.max(rightMin,prefs.right??parseFloat(styles.getPropertyValue('--default-right'))):0;
  const width=workspace.clientWidth;
  const available=Math.max(leftMin+rightMin,width-centerMin(width));
  if(a+b>available) {
    if(priority==='left') {a=Math.min(a,available-rightMin);b=available-a;}
    else if(priority==='right') {b=Math.min(b,available-leftMin);a=available-b;}
    else {
      const scale=(available-leftMin-rightMin)/(a+b-leftMin-rightMin);
      a=leftMin+(a-leftMin)*scale;b=rightMin+(b-rightMin)*scale;
    }
  }
  workspace.style.setProperty('--panel-left',a+'px');
  workspace.style.setProperty('--panel-right',b+'px');
  const diff=$('diff-dock');
  const savedFiles=$('saved-files');
  const files=$('commit-files')||savedFiles;
  if(diff&&prefs.diff) diff.style.setProperty('--panel-diff',prefs.diff+'px');
  else diff?.style.removeProperty('--panel-diff');
  if(files&&prefs.files) files.style.setProperty('--panel-files',prefs.files+'px');
  else files?.style.removeProperty('--panel-files');
  const savedSplitter=savedFiles?.nextElementSibling;
  if(savedSplitter?.matches('.pane-splitter')) {
    const {max}=paneMeasure('files',savedSplitter);
    savedFiles.style.setProperty('--saved-files-limit',max+'px');
  }
  $('console-drawer').style.setProperty('--console-height',(projectConsoleHeight()||220)+'px');
  workspaceNodes('.diff-columns').forEach(grid=>grid.style.setProperty('--panel-compare',`${clampSize(prefs.compare??.5,.18,.82)*100}%`));
}
function paneMeasure(key,handle) {
  const workspace=$('workspace');
  if(key==='left'||key==='right') {
    const left=workspace.querySelector('.side:not([hidden]),.branches-collapsed-rail:not([hidden])')?.offsetWidth||0;
    const right=workspace.querySelector('.inspector')?.offsetWidth||0;
    const available=workspace.clientWidth-centerMin(workspace.clientWidth);
    return key==='left'?{value:left,min:125,max:available-right}:{value:right,min:166,max:available-left};
  }
  if(key==='diff') {
    const dock=$('diff-dock');
    return {value:dock.offsetHeight,min:132,max:dock.parentElement.clientHeight-100};
  }
  if(key==='files') {
    if(handle.parentElement.classList.contains('storage-body')) {
      const list=handle.previousElementSibling;
      const available=Math.max(0,handle.parentElement.clientHeight-handle.offsetHeight);
      const max=available-Math.min(150,Math.ceil(available/2));
      return {value:list.offsetHeight,min:Math.min(36,max),max};
    }
    const list=$('commit-files');
    const heading=list.previousElementSibling;
    const details=handle.nextElementSibling;
    const reserved=heading.offsetHeight+handle.offsetHeight+parseFloat(getComputedStyle(details).minHeight);
    const max=Math.max(0,handle.parentElement.clientHeight-reserved);
    const min=Math.min(parseFloat(getComputedStyle(list).minHeight),max);
    return {value:list.offsetHeight,min,max};
  }
  if(key==='console') return {value:$('console-drawer').offsetHeight,min:115,max:Math.floor(innerHeight*.62)};
  const grid=handle.parentElement;
  return {value:grid.firstElementChild.offsetWidth,min:grid.clientWidth*.18,max:grid.clientWidth*.82,span:grid.clientWidth};
}
function updatePaneDividers() {
  workspaceNodes('.pane-splitter').forEach(handle=>{
    if(!handle.getClientRects().length) return;
    const {value,min,max}=paneMeasure(handle.dataset.paneDrag,handle);
    handle.setAttribute('aria-valuemin',Math.round(min));
    handle.setAttribute('aria-valuemax',Math.round(Math.max(min,max)));
    handle.setAttribute('aria-valuenow',Math.round(value));
  });
}
function setPaneSize(key,value,measure) {
  const size=clampSize(value,measure.min,measure.max);
  const prefs=key==='console'?consoleLayout():paneLayout();
  prefs[key]=key==='compare'?size/measure.span:Math.round(size);
  applyPaneLayout(key);updatePaneDividers();
}
function startPaneDrag(event) {
  if(event.button!==0||!event.isPrimary||paneDrag||logColumnDrag) return;
  const handle=event.target.closest('[data-pane-drag]');
  if(!handle||event.target.closest('button')) return;
  const key=handle.dataset.paneDrag;
  const isWindow=key.startsWith('window-');
  const zoomed=isWindow&&diffWindowMaximized();
  if(zoomed&&key==='window-resize') return;
  event.preventDefault();closeMenu();
  if(!isWindow) handle.focus({preventScroll:true});
  const prefs=isWindow?null:key==='console'?consoleLayout():paneLayout();
  paneDrag={handle,key,prefs,isWindow,x:event.clientX,y:event.clientY,pointer:event.pointerId,
    initial: isWindow?{...diffWindowBounds}:paneMeasure(key,handle),saved:prefs?.[key],active:false};
  if(zoomed) {
    const header=handle.getBoundingClientRect();
    paneDrag.restoreAnchor={ratio:clampSize((event.clientX-header.left)/header.width,.12,.88),offsetY:event.clientY-header.top};
  }
  if(event.isTrusted) handle.setPointerCapture(event.pointerId);
}
function paneDragDelta(key,x,y) {
  if(key==='diff'||key==='console') return -y;
  if(key==='files') return y;
  return key==='right'?-x:x;
}
function movePaneDrag(event) {
  const drag=paneDrag;
  if(!drag||drag.pointer!==event.pointerId) return;
  const x=event.clientX-drag.x,y=event.clientY-drag.y;
  const delta=paneDragDelta(drag.key,x,y);
  const anchor=drag.restoreAnchor;
  const started=!drag.active;
  if(!drag.active) {
    const distance=anchor?Math.hypot(x,y):drag.isWindow?Math.max(Math.abs(x),Math.abs(y)):Math.abs(delta);
    if(distance<(anchor?5:3)) return;
    drag.active=true;drag.handle.classList.add('is-resizing');
  }
  event.preventDefault();
  const initial=drag.initial;
  if(anchor) {
    anchor.x=event.clientX;anchor.y=event.clientY;
    setDiffWindowBounds(initial,anchor);
    if(started) void restoreDiffWindow().then(restored=>{
      if(!restored&&paneDrag===drag) finishPaneDrag(false);
    });
  } else if(drag.key==='window-move') setDiffWindowBounds({...initial,x:initial.x+x,y:initial.y+y});
  else if(drag.key==='window-resize') setDiffWindowBounds({...initial,
    width:Math.min(initial.width+x,innerWidth-initial.x-10),height:Math.min(initial.height+y,innerHeight-initial.y-10)});
  else setPaneSize(drag.key,initial.value+delta,initial);
}
function finishPaneDrag(keep) {
  const drag=paneDrag;
  if(!drag) return;
  paneDrag=null;drag.handle.classList.remove('is-resizing');
  if(drag.handle.hasPointerCapture(drag.pointer)) drag.handle.releasePointerCapture(drag.pointer);
  if(!drag.active) return;
  if(drag.isWindow) {if(!keep) setDiffWindowBounds(drag.initial);return;}
  if(!keep) {
    if(drag.saved===undefined) delete drag.prefs[drag.key];
    else drag.prefs[drag.key]=drag.saved;
    applyPaneLayout();updatePaneDividers();
    return;
  }
  if(drag.key==='left'||drag.key==='right') {
    const other=drag.key==='left'?'right':'left';
    const visible= paneMeasure(other,drag.handle).value;
    if(drag.prefs[other]>visible&&visible) drag.prefs[other]=visible;
  }
  saveProjects();
}
function handlePaneKey(event) {
  const key=event.target.dataset.paneDrag;
  if(!paneKeys.includes(key)) return false;
  const horizontal=key==='diff'||key==='files'||key==='console';
  const back=horizontal?'ArrowUp':'ArrowLeft', forward=horizontal?'ArrowDown':'ArrowRight';
  if(event.key!==back&&event.key!==forward) return false;
  const step=event.key===back?-16:16;
  const measure=paneMeasure(key,event.target);
  event.preventDefault();
  setPaneSize(key,measure.value+paneDragDelta(key,step,step),measure);saveProjects();
  if(key==='left'||key==='right') refreshAutoDiff();
  return true;
}

const fileDirectoryPaths=files=>directoryPaths(files,entry=>entry.item[1]);

function fileDirectoryRow(directoryAction,{name,path,depth,expanded,totals},term='') {
  const label=changePathLabel(path,path.length-name.length,path.length,term,esc,true);
  return `<button type="button" class="tree-row file-directory" data-action="${directoryAction}:${esc(path)}"
    style="--depth:${depth}" aria-expanded="${expanded}" title="${esc(path)}">
    ${icon(expanded?'chevron':'right','xs')}${icon('folder','sm')}<span class="ellipsis">${label}</span>${lineCountStats(totals)}</button>`;
}

function renderFileList(files,isSelected,{groupFiles,collapsedDirectories},directoryAction) {
  if(!groupFiles) return files.map(entry=>fileRow(entry,isSelected(entry))).join('');
  const collapsed=new Set(collapsedDirectories);
  const tree=directoryTree(files,entry=>entry.item[1]);
  const totals=directoryLineTotals(tree,fileLineTotals);
  return renderDirectoryTree(tree,(name,path,depth,children)=>{
    const expanded=!collapsed.has(path);
    return fileDirectoryRow(directoryAction,{name,path,depth,expanded,totals:totals.get(path)})+
      (expanded?`<div role="group" aria-label="${esc(path)}">${children()}</div>`:'');
  },(entry,name,depth)=>fileRow(entry,isSelected(entry),depth));
}

function renderCommitFiles(files,selected) {
  const {groupCommitFiles,collapsedDirectories}=logPreferences();
  return renderFileList(files,entry=>entry.item[1]===selected,
    {groupFiles:groupCommitFiles,collapsedDirectories},'file-directory');
}

function renderInspector() {
  const inspector=$('inspector-content');
  const selection=selectedCommits();
  const model=p().native;
  if(model) ensureNativeFiles(selection.map(row=>row.oid));
  const title=`<div class="pane-title">${icon('commit','sm')}<strong id="commit-details-title">Commit details</strong></div>`;
  if(!selection.length||!hasLogResults()) {inspector.innerHTML=title+empty('commit','Select a commit');return;}
  const row=commit(), parent=rowsFor(p())[row.parents[0]];
  const loading=model&&selection.some(row=>!model.files.has(row.oid));
  const files=loading?[]:selectedCommitEntries(selection), selected=selectedEntry(files)?.item[1];
  const totals=files.reduce(([a,b],entry)=>{
    const [added,removed]=lineTotals(entry);
    return [a+added,b+removed];
  },[0,0]);
  const scroll=$('commit-files')?.scrollTop||0;
  const description=row.body?.trim();
  const detail=selection.length>1?`<h1>${selection.length} commits selected</h1><ul class="selected-revisions">${[...selection].reverse()
    .map(({hash,author})=>`<li><code>${hash}</code>${esc(author)}</li>`).join('')}</ul>`:
    `<div class="detail-ref">${row.refs.map(renderRef).join('')}</div>
    <h1>${esc(row.message)}</h1>${description?`<p>${esc(description)}</p>`:''}
    <div class="identity"><span class="avatar" aria-hidden="true">${esc(row.author.split(' ').map(word=>word[0]).join(''))}</span><strong>${esc(row.author)}</strong><span class="spacer"></span>${esc(row.date)}</div>
    <div class="hash-line"><code>${row.hash}</code>${iconBtn('copy','copy','Copy commit hash')}
      ${parent?`<span class="spacer"></span><span>Parent</span><button type="button" data-action="commit:${parent.hash}" title="Go to parent"><code>${parent.hash}</code></button>`:''}</div>`;
  const {groupCommitFiles,collapsedDirectories}=logPreferences();
  inspector.innerHTML=`<section class="pane" aria-labelledby="commit-files-title">
      <div class="subhead directory-title"><strong id="commit-files-title">Changed files</strong>${loading?'':`<span class="badge">${files.length}</span>`}<span class="spacer"></span>${loading?'':counts(...totals)}
        <button type="button" class="icon-btn" title="Group by directory" aria-label="Group by directory"
          aria-pressed="${groupCommitFiles}" data-action="file-group">${icon('folder','sm')}</button>
        ${directoryButtons('file-directories',groupCommitFiles?directoryAvailability(fileDirectoryPaths(files),collapsedDirectories):{})}</div>
      <div class="files commit-files" id="commit-files" aria-busy="${Boolean(loading)}">${loading?'<div class="empty" role="status">Loading changed files…</div>':renderCommitFiles(files,selected)}</div>
    </section>${paneSplitter('files')}
    <section class="pane commit-details-pane" aria-labelledby="commit-details-title">${title}<div class="commit-detail">${detail}</div></section>`;
  applyPaneLayout();
  $('commit-files').scrollTop=scroll;
  updatePaneDividers();
}

function highlight(code) {
  const regex = /\/\/.*$|"[^"\n]*"|'[^'\n]*'|\b(?:fn|let|mut|const|function|return|pub|async|await|true|false)\b|\b\d+\b|\b[A-Z][\w]*\b/g;
  let result='', start=0;
  for(const match of code.matchAll(regex)) {
    const token=match[0];
    const type=token.startsWith('//')?'comment':/^["']/.test(token)?'string':/^\d/.test(token)?'num':/^[A-Z]/.test(token)?'name':'key';
    result+=esc(code.slice(start,match.index))+`<span class="tok-${type}">${esc(token)}</span>`;
    start=match.index+token.length;
  }
  return result+esc(code.slice(start));
}
function fileDiffRows(item) {
  if(item[1]==='src/routes/audit/filters.ts') return [[18,18,' ','export function loadFilters() {'],[19,0,'-','  return defaultFilters;'],[0,19,'+','  const saved = readViewState();'],[0,20,'+','  return saved.filters ?? defaultFilters;'],[20,21,' ','}']];
  if(item[1]==='src/commands/profile.rs') return [[12,12,' ','pub fn resolve_profile(args: &Args) {'],[13,0,'-','    let profile = defaults();'],[0,13,'+','    let profile = read_profile(&args.profile);'],[14,14,' ','    apply_options(profile, args);'],[15,15,' ','}']];
  if(item[1]==='benches/decoder.rs') return [
    [12480,12480,' ','static CASES: &[DecoderBenchmark] = &['],
    [12481,0,'-','    DecoderBenchmark::new("stream/frame-cold", DecodeOptions::without_pool(), BENCHMARK_FRAME_SIZES),'],
    [0,12481,'+','    DecoderBenchmark::new("stream/frame-warm", DecodeOptions::with_pool(DEFAULT_POOL_LIMIT), BENCHMARK_FRAME_SIZES),'],
    [12482,12482,' ','    DecoderBenchmark::new("stream/partial-header", DecodeOptions::default(), PARTIAL_FRAME_SIZES),'],
    [12483,12483,' ','];']
  ];
  if(item[0]==='A') return [[0,1,'+','// Cover the selected project behavior.'],[0,2,'+','fn verifies_expected_output() {'],[0,3,'+','    assert_eq!(actual_output(), expected_output());'],[0,4,'+','}']];
  if(item[1].endsWith('.md')) return [[1,1,' ','# Configuration'],[2,0,'-','Use the default settings.'],[0,2,'+','Use the settings for the selected project.']];
  return [[10,10,' ','    let options = get_options();'],[11,0,'-','    apply_defaults(options);'],[0,11,'+','    apply_project_options(options);'],[12,12,' ','    Ok(())'],[13,13,' ','}']];
}

function pairDiff(lines) {
  const pairs=[];
  let removed=[], added=[];
  const flush=()=>{
    const suffix=[];
    while(removed.length&&added.length&&removed.at(-1)[3]===added.at(-1)[3]) {
      suffix.push([removed.pop(),added.pop()]);
    }
    for(let i=0;i<Math.max(removed.length,added.length);i++) pairs.push([removed[i],added[i]]);
    while(suffix.length) pairs.push(suffix.pop());
    removed=[];added=[];
  };
  for(const line of lines) {
    if(line[2]==='-') {
      if(added.length) flush();
      removed.push(line);
    } else if(line[2]==='+') added.push(line);
    else {flush();pairs.push([line,line]);}
  }
  flush();
  return pairs;
}

function wordRanges(before,after) {
  const left=Array.from(before),right=Array.from(after);
  const limit=Math.min(left.length,right.length);
  let prefix=0,suffix=0;
  while(prefix<limit&&left[prefix]===right[prefix]) prefix++;
  while(prefix+suffix<limit&&left.at(-1-suffix)===right.at(-1-suffix)) suffix++;
  return [left,right].map(chars=>[
    chars.slice(0,prefix).join(''),chars.slice(prefix,chars.length-suffix).join(''),
    chars.slice(chars.length-suffix).join('')
  ]);
}

function codeRow(line,side,words) {
  const number=value=>`<span class="num">${value||''}</span>`;
  if(!line) return '<div class="code-row gap" aria-hidden="true"></div>';
  const [before,after,sign,content]=line;
  const numbers=side==='left'?number(before):side==='right'?number(after):number(before)+number(after);
  const kind=sign==='+'?'add':sign==='-'?'del':'';
  const text=words?highlight(words[0])+
    (words[1]?`<span class="diff-word-${kind}">${esc(words[1])}</span>`:'')+highlight(words[2]):highlight(content);
  return `<div class="code-row ${kind}">${numbers}<span class="sign">${sign}</span><pre>${text}</pre></div>`;
}

function hunkHeader(lines) {
  const range=side=>{
    const numbers=lines.map(line=>line[side]).filter(Boolean);
    return `${numbers[0]??0},${numbers.length}`;
  };
  return `@@ -${range(0)} +${range(1)} @@`;
}

const activeDiffSurface=()=>$('diff-window').hidden?$('diff-dock'):$('diff-window-content');
const activeDiffKey=entry=>JSON.stringify([state.tab,state.tab==='log'?state.selectedHashes:state.entry,entry.side,entry.item[1]]);
const diffScrollOffsets=()=>[...(activeDiffSurface()?.querySelectorAll('.code-pane')||[])].map(pane=>[pane.scrollLeft,pane.scrollTop]);
let hunkBoundaryButton=null;
const imagePreview = new ImagePreview(() => {
  const template = document.createElement('template');
  template.innerHTML = paneSplitter('compare');
  return template.content.firstElementChild;
}, updatePaneDividers);

const diffCollapseLabel=(collapsed,floating)=>`${collapsed?'Expand':'Collapse'} ${floating?'floating diff':'diff'}`;
function diffCollapseButton(collapsed,floating) {
  const label=diffCollapseLabel(collapsed,floating);
  return `<button type="button" class="icon-btn" data-action="diff-collapse" title="${label}" aria-label="${label}"
    aria-expanded="${!collapsed}" aria-controls="${floating?'diff-window-content':'diff-dock-columns'}">${icon('chevron','sm')}</button>`;
}
function updateDiffCollapseButton(surface,collapsed,floating) {
  const button=surface?.querySelector('[data-action="diff-collapse"]');
  if(!button) return;
  button.title=diffCollapseLabel(collapsed,floating);
  button.setAttribute('aria-label',button.title);
  button.setAttribute('aria-expanded',!collapsed);
}

function hunkNavLabel(step,index,count,fileIndex,fileCount) {
  const previous=step<0;
  if(index+step>=0&&index+step<count) return previous?'Prev hunk':'Next hunk';
  const edge=previous?'Scroll to start of file':'Scroll to end of file';
  const adjacent=fileIndex+step;
  return adjacent>=0&&adjacent<fileCount?`${edge} · Double-click for ${previous?'previous':'next'} file`:edge;
}

function revealHunk(pane,index) {
  const block=pane.querySelector(`[data-diff-hunk="${index}"]`);
  if(block) pane.scrollTop+=block.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.querySelector('.code-top').offsetHeight;
}

let diffViewportObserver;
function diffFileNav(path, position) {
  const fileName = pathName(path);
  return `<div class="file-nav" role="group" aria-label="File navigation">
    <button type="button" class="btn diff-file-button" data-action="diff-files" aria-haspopup="menu" aria-expanded="false" aria-controls="popover"
      aria-label="Diff file · ${esc(fileName)} · ${position}" title="${esc(path)}">
      <span class="ellipsis">${esc(fileName)}</span><span class="diff-file-number">${position}</span>${icon('chevron','xs')}
    </button></div>`;
}

function annotationTarget(entry) {
  if(state.tab!=='log'||!entry?.revision||state.selectedHashes.length!==1) return;
  const [kind,path]=entry.item;
  if(/\.(?:png|jpe?g|webp)$/i.test(path)) return;
  const revision=kind==='D'?commit()?.parentOids?.[0]:entry.revision;
  if(revision) return {revision,path};
}

function diffFileActions(side) {
  if (!side) return '';
  const working = side === 'working';
  return `<div class="diff-actions"><span class="badge">${working?'Unstaged':'Staged'}</span>
    ${btn(working?'stage-file':'unstage-file',working?'plus':'minus',working?'Stage file':'Unstage file')}
    ${working?btn('discard','undo','Discard'):''}</div>`;
}

function imageTarget(entry) {
  const [kind, path] = entry.item;
  const target = { id: p().id, path };
  if (entry.side) {
    const working = entry.side === 'working';
    return { ...target, source: { kind: entry.side, version: p().native.snapshot.version, rename: kind === 'R' },
      before: working ? 'Index' : 'HEAD', after: working ? 'Working tree' : 'Index' };
  }
  if (!entry.revision) return null;
  const stash = state.tab === 'stash';
  return { ...target, source: { kind: stash ? 'stash' : 'revision', revision: entry.revision },
    before: stash ? 'Base' : commit()?.parentOids?.[0]?.slice(0, 8),
    after: stash ? 'Stash' : entry.revision.slice(0, 8) };
}

const canPreviewImages = () => state.tab === 'log' || state.tab === 'changes' ||
  (state.tab === 'stash' && state.storage === 'stash');

function renderImageDiff(surface, entry, position, floating) {
  const path = entry.item[1];
  const dockedLog = !floating && state.tab === 'log';
  const collapsed = floating ? diffWindowCollapsed() : dockedLog && state.diffCollapsed;
  const requested = state.file === path;
  const target = imageTarget(entry);
  const preview = target && !collapsed ? imagePreview.show(target, requested) : null;
  if (!preview) imagePreview.clear();
  const scale = imagePreview.scale;
  const zoom = preview && requested ? `<div class="segment" role="group" aria-label="Image zoom">
    <button type="button" data-action="image-scale:fit" aria-pressed="${scale === 'fit'}" title="Fit images to their panes">Fit</button>
    <button type="button" data-action="image-scale:original" aria-pressed="${scale === 'original'}" title="Show images at their original size">100%</button></div>` : '';
  const windowTools = (dockedLog ? diffCollapseButton(collapsed, false) : '') +
    (floating ? '' : iconBtn('diff-window','popout','Open floating Diff') + iconBtn('diff-fullscreen','maximize','Open fullscreen Diff'));
  surface.dataset.layout = 'image';
  surface.innerHTML = `${dockedLog ? paneSplitter('diff') : ''}<div class="diff-bar" role="group" aria-label="Diff tools">
    ${diffFileNav(path, position)}${diffFileActions(entry.side)}<div class="diff-options">${zoom}${windowTools}</div></div>`;
  if (preview) {
    preview.id = dockedLog ? 'diff-dock-columns' : '';
    surface.append(preview);
  } else {
    surface.insertAdjacentHTML('beforeend', `<div ${dockedLog ? 'id="diff-dock-columns" ' : ''}class="diff-columns image-columns">
      ${collapsed ? '' : '<div class="image-message" role="status">Select one commit to preview images.</div>'}</div>`);
  }
  applyPaneLayout();
  updatePaneDividers();
}

const pendingPreviewKeys=new Set();

function renderDiff(offsets=[]) {
  pendingPreviewKeys.clear();
  diffViewportObserver?.disconnect();
  diffViewportObserver=null;
  const dock=$('diff-dock'), floating=!$('diff-window').hidden;
  const surface=activeDiffSurface();
  if(!surface) {imagePreview.clear();return;}
  if(activeMenu?.key==='diff-files') closeMenu();
  hunkBoundaryButton=null;
  const entries=diffEntries(), entry=selectedEntry(entries), fileIndex=entries.indexOf(entry);
  if(dock) {
    dock.hidden=floating;
    dock.classList.toggle('is-collapsed',state.tab==='log'&&state.diffCollapsed&&Boolean(entry));
  }
  if(floating) renderDiffWindowHeader(entry?.item[1]);
  if(!entry) {
    imagePreview.clear();
    delete surface.dataset.layout;
    const noChanges=state.changeFilter.active?'No matching changes':'Working tree is clean';
    surface.innerHTML=empty('diff',state.tab==='changes'?noChanges:'Select a file to view changes');
    return;
  }
  const [kind,path,added,removed]=entry.item, hunks=entry.hunks;
  const position=`${fileIndex+1} / ${entries.length}`;
  if (p().native && canPreviewImages() && kind !== 'U' && !added && !removed && /\.(?:png|jpe?g|webp)$/i.test(path)) {
    renderImageDiff(surface, entry, position, floating);
    return;
  }
  imagePreview.clear();
  // A collapsed panel only needs the filename and the window controls.
  if(p().native&&(floating?diffWindowCollapsed():state.tab==='log'&&state.diffCollapsed)) {
    surface.dataset.layout='deferred';
    surface.innerHTML=floating?'':`<div class="diff-bar" role="group" aria-label="Diff tools">
      ${diffFileNav(path,position)}<div class="diff-options">${annotationTarget(entry)?iconBtn('annotate','user','Annotate'):''}${diffCollapseButton(true,false)}
      ${iconBtn('diff-window','popout','Open floating Diff')}${iconBtn('diff-fullscreen','maximize','Open fullscreen Diff')}</div>
      </div><div id="diff-dock-columns" hidden></div>`;
    applyPaneLayout();
    updatePaneDividers();
    return;
  }
  const ready=prepareNativeDiff(entry);
  const key=activeDiffKey(entry);
  if(state.diffHunk.key!==key) state.diffHunk={key,index:0};
  const index=ready?state.diffHunk.index=Math.max(0,Math.min(state.diffHunk.index,hunks.length-1)):0;
  const override=floating?diffFloatingMode:null;
  const preferred=override||state.diffMode;
  const mode=preferred==='auto'?(surface.clientWidth>=860?'side':'unified'):preferred;
  surface.dataset.layout=mode;
  const segment=`<div class="segment" role="group" aria-label="Diff layout">${[['side','Split'],['unified','Unified']].map(([id,label])=>`<button type="button" data-action="diff-mode:${id}" aria-pressed="${mode===id}" class="${mode===id?'active':''}">${label}</button>`).join('')}</div>`;
  const nav=`${diffFileNav(path, position)}<div class="hunk-nav" role="group" aria-label="Hunk navigation">${iconBtn('hunk-prev','up',hunkNavLabel(-1,index,hunks.length,fileIndex,entries.length))}
    <output class="diff-hunk-position" aria-label="Hunk position">${hunks.length&&index+1} / ${hunks.length}</output>
    ${iconBtn('hunk-next','down',hunkNavLabel(1,index,hunks.length,fileIndex,entries.length))}</div>`;
  const working=entry.side==='working';
  const actions=diffFileActions(entry.side);
  const dockedLog=!floating&&state.tab==='log';
  const annotate=annotationTarget(entry)?btn('annotate','user','Annotate'):'';
  const display=`<div class="diff-options">${annotate}${segment}${dockedLog?diffCollapseButton(state.diffCollapsed,false):''}
    ${floating?'':iconBtn('diff-window','popout','Open floating Diff')+iconBtn('diff-fullscreen','maximize','Open fullscreen Diff')}</div>`;
  const row=state.tab==='log'?commit():null;
  const before=entry.side?(working?'Index':'HEAD'):row?(kind==='A'?'Empty':(rowsFor(p())[row.parents[0]]?.hash||row.parentOids?.[0])?.slice(0,8)||'Empty'):'Base';
  const after=entry.side?(working?'Working tree':'Index'):row?(kind==='D'?'Empty':row.hash.slice(0,8)):'Patch';
  let maxLine=0, maxColumns=0, lineCount=0;
  for(const hunk of hunks) for(const [beforeLine,afterLine,,text] of hunk.lines) {
    maxLine=Math.max(maxLine,beforeLine,afterLine);
    maxColumns=Math.max(maxColumns,text.length+3*((text.match(/\t/g)||[]).length));
    lineCount++;
  }
  const digits=String(maxLine).length;
  const virtual=Boolean(p().native&&lineCount>500);
  const rowHeight=21;
  const pairs=hunks.map(hunk=>pairDiff(hunk.lines));
  const unifiedPairs=new Map();
  if(mode==='unified') for(const block of pairs) for(const pair of block) {
    const [left,right]=pair;
    if(left&&right&&left!==right) {
      unifiedPairs.set(left,pair);
      unifiedPairs.set(right,pair);
    }
  }
  // Compare words only on lines drawn by the virtual viewport.
  const words=new WeakMap();
  const lineWords=(pair,line)=>{
    if(!pair||!pair[0]||!pair[1]||pair[0]===pair[1]) return;
    if(!words.has(pair)) words.set(pair,wordRanges(pair[0][3],pair[1][3]));
    return words.get(pair)[line===pair[0]?0:1];
  };
  const rowCount=(index,side)=>side==='unified'?hunks[index].lines.length:pairs[index].length;
  const renderLines=(index,side,start,end)=>side==='unified'?
    hunks[index].lines.slice(start,end).map(line=>codeRow(line,'unified',lineWords(unifiedPairs.get(line),line))).join(''):
    pairs[index].slice(start,end).map(pair=>{
      const line=pair[side==='left'?0:1];
      return codeRow(line,side,lineWords(pair,line));
    }).join('');
  const updateCodeWindow=(pane,side)=>{
    const bounds=pane.getBoundingClientRect();
    for(const viewport of pane.querySelectorAll('.diff-virtual-lines')) {
      const index=Number(viewport.dataset.block), height=viewport.getBoundingClientRect();
      const count=rowCount(index,side);
      const first=Math.min(count,Math.max(0,Math.floor((bounds.top-height.top)/rowHeight)-10));
      const last=Math.max(first,Math.min(count,Math.ceil((bounds.bottom-height.top)/rowHeight)+10));
      const range=first+':'+last;
      if(viewport.dataset.range===range) continue;
      viewport.dataset.range=range;
      viewport.style.paddingTop=(first*rowHeight)+'px';
      viewport.innerHTML=renderLines(index,side,first,last);
    }
  };
  const codePane=(label,revision,side)=>`<div class="code-pane" data-code-side="${side}" tabindex="0" role="region" aria-label="${label} diff">
    <div class="code-top">${label}<code>${esc(revision)}</code></div><div class="code-lines"${virtual?` style="min-width:max(100%,calc(${maxColumns+2}ch + ${mode==='unified'?2:1} * var(--number-width) + 28px))"`:''}>
      ${hunks.map((hunk,i)=>`<section class="code-hunk ${i===index?'current-hunk':''}" data-diff-hunk="${i}" ${i===index?'aria-current="true"':''}>
        <div class="hunk-header"><span class="ellipsis">${hunkHeader(hunk.lines)}</span><span class="spacer"></span>
        ${entry.side&&side!=='left'&&(!p().native||hunk.token)?btn('stage-hunk:'+hunk.index,working?'plus':'minus',working?'Stage hunk':'Unstage hunk'):''}</div>
        ${virtual?`<div class="diff-virtual-lines" data-block="${i}" style="height:${rowCount(i,side)*rowHeight}px"></div>`:renderLines(i,side,0,rowCount(i,side))}</section>`).join('')}
    </div></div>`;
  const code=!ready?empty('diff','Reading Diff…'):p().native&&(!hunks.length||hunks.every(hunk=>!hunk.lines.length))?
    empty('diff','No textual changes'):mode==='side'?codePane('Before',before,'left')+codePane('After',after,'right')+paneSplitter('compare'):
    codePane('Unified',before+' → '+after,'unified');
  surface.innerHTML=`${dockedLog?paneSplitter('diff'):''}<div class="diff-bar" role="group" aria-label="Diff tools">
    ${nav}${actions}${display}</div><div ${dockedLog?'id="diff-dock-columns" ':''}class="diff-columns ${mode==='unified'?'unified':''}" style="--number-width:max(36px, ${digits+1.5}ch)">${code}</div>`;
  applyPaneLayout();
  const panes=[...surface.querySelectorAll('.code-pane')];
  if(virtual&&panes.length) {
    diffViewportObserver=new ResizeObserver(entries=>{
      for(const {target} of entries) updateCodeWindow(target,target.dataset.codeSide);
    });
  }
  if(panes.length===2) panes.forEach((pane,i)=>pane.addEventListener('scroll',()=>{
    const other=panes[1-i];
    const top=pane.scrollTop;
    const atBottom=top>0&&top>=pane.scrollHeight-pane.clientHeight-1;
    // Match both bottom edges when the horizontal scrollbars take up different space.
    const target=atBottom?other.scrollHeight-other.clientHeight:top;
    if(other.scrollTop!==target) other.scrollTop=target;
  }));
  panes.forEach((pane,i)=>{
    if(offsets.length===panes.length) pane.scrollTo(...offsets[i]);
    else revealHunk(pane,index);
    if(virtual) {
      const draw=()=>updateCodeWindow(pane,pane.dataset.codeSide);
      draw();
      pane.addEventListener('scroll',draw,{passive:true});
      diffViewportObserver.observe(pane);
    }
  });
  updatePaneDividers();
}

function navigateHunk(step,button,clickCount) {
  const surface=activeDiffSurface(), entries=diffEntries(), entry=selectedEntry(entries);
  if(!surface||!entry||surface.dataset.layout==='image'||surface.dataset.layout==='deferred') return;
  const count=entry.hunks.length;
  const index=state.diffHunk.index+step;
  const atBoundary=index<0||index>=count;
  // A file switch starts with the first click already at the boundary.
  if(button&&clickCount<=1) hunkBoundaryButton=atBoundary&&clickCount===1?button:null;
  const panes=surface.querySelectorAll('.code-pane');
  if(atBoundary) {
    if(!button) return;
    for(const pane of panes) pane.scrollTop=step<0?0:pane.scrollHeight;
    if(clickCount===2&&hunkBoundaryButton===button) navigateFile(step,button,true);
    return;
  }
  state.diffHunk.index=index;
  surface.querySelector('.diff-hunk-position').value=`${index+1} / ${count}`;
  const fileIndex=entries.indexOf(entry);
  for(const [action,direction] of [['hunk-prev',-1],['hunk-next',1]]) {
    const arrow=surface.querySelector(`[data-action="${action}"]`);
    arrow.title=hunkNavLabel(direction,index,count,fileIndex,entries.length);
    arrow.setAttribute('aria-label',arrow.title);
  }
  for(const pane of panes) {
    for(const block of pane.querySelectorAll('[data-diff-hunk]')) {
      const active=Number(block.dataset.diffHunk)===index;
      block.classList.toggle('current-hunk',active);
      if(active) block.setAttribute('aria-current','true');
      else block.removeAttribute('aria-current');
    }
    revealHunk(pane,index);
  }
}

let diffFloatingMode=null;
const minimumDiffWidth = 445;
const minimumDiffHeight = 245;
const defaultDiffWidth = 1050;
const defaultDiffHeight = 620;
const diffResizeModeDelay = 60;

function diffWindowMaximized() {
  const panel=$('diff-window');
  if (detachedDiff) return detachedDiff.fullscreen || detachedDiff.maximized;
  return document.fullscreenElement===panel||panel.classList.contains('window-maximized');
}
const diffWindowCollapsed=()=>$('diff-window').classList.contains('is-collapsed');

function renderDiffWindowHeader(path) {
  const header=$('diff-window-header');
  if(!header.firstElementChild) {
    header.innerHTML=`${icon('diff','sm')}<strong id="diff-window-title" class="ellipsis"></strong><span class="spacer"></span>
      ${diffCollapseButton(false,true)}${iconBtn('diff-fullscreen','maximize','Enter fullscreen')}${iconBtn('diff-close-window','close','Close floating diff')}`;
  }
  const caption=path?`Diff · ${path}`:'Diff';
  const title=$('diff-window-title');
  title.textContent=title.title=caption;
  const zoomed=diffWindowMaximized();
  const zoom=header.querySelector('[data-action="diff-fullscreen"]');
  const label=zoomed?'Restore floating window':'Enter fullscreen';
  if(zoom.title!==label) {
    zoom.title=label;zoom.setAttribute('aria-label',label);
    zoom.innerHTML=icon(zoomed?'restore':'maximize','sm');
  }
}
function setDiffWindowBounds(rect,anchor) {
  const panel=$('diff-window');
  const margin=10,maxWidth=innerWidth-2*margin,maxHeight=innerHeight-2*margin;
  const width=clampSize(rect?.width??Math.min(defaultDiffWidth,innerWidth*.84),Math.min(minimumDiffWidth,maxWidth),maxWidth);
  const height=clampSize(rect?.height??Math.min(defaultDiffHeight,innerHeight*.72),Math.min(minimumDiffHeight,maxHeight),maxHeight);
  const visibleHeight=diffWindowCollapsed()?panel.offsetHeight:height;
  const x=clampSize(anchor?anchor.x-width*anchor.ratio:rect?.x??(innerWidth-width)/2,margin,innerWidth-width-margin);
  const y=clampSize(anchor?anchor.y-anchor.offsetY:rect?.y??(innerHeight-height)/2,margin,innerHeight-visibleHeight-margin);
  diffWindowBounds={x,y,width,height};
  Object.assign(panel.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
}

function setDockDiffCollapsed(collapsed) {
  const dock=$('diff-dock');
  state.diffCollapsed=collapsed;
  dock?.classList.toggle('is-collapsed',collapsed);
  updateDiffCollapseButton(dock,collapsed,false);
}
function setFloatingDiffCollapsed(collapsed) {
  const panel=$('diff-window');
  const changed = diffWindowCollapsed() !== collapsed;
  panel.classList.toggle('is-collapsed',collapsed);
  $('diff-window-content').hidden=collapsed;
  updateDiffCollapseButton($('diff-window-header'),collapsed,true);
  if (detachedDiff) {
    const session = detachedDiff;
    if (!changed) return session.geometry;
    const header = $('diff-window-header');
    session.geometry = session.geometry.then(async () => {
      if (detachedDiff !== session) return;
      if (collapsed) session.expandedHeight = session.view.innerHeight;
      const height = collapsed ? header.offsetHeight : session.expandedHeight;
      await session.handle.setMinSize(new LogicalSize(minimumDiffWidth,collapsed ? height : minimumDiffHeight));
      await session.handle.setSize(new LogicalSize(session.view.innerWidth,height));
      await session.handle.setResizable(!collapsed);
    }).catch(error => {
      if (detachedDiff === session) toast(String(error));
    });
    return session.geometry;
  }
  if(!panel.hidden) setDiffWindowBounds(diffWindowBounds);
}
async function toggleDiffCollapse() {
  const panel=$('diff-window');
  const surface=panel.hidden?$('diff-dock'):$('diff-window-header');
  const button=surface?.querySelector('[data-action="diff-collapse"]');
  if(!button) return;
  const layout=activeDiffSurface()?.dataset.layout;
  if(panel.hidden) setDockDiffCollapsed(!state.diffCollapsed);
  else {
    const collapsed=!diffWindowCollapsed();
    if(collapsed&&diffWindowMaximized()) {
      if(!await restoreDiffWindow()||panel.hidden) return;
    }
    await setFloatingDiffCollapsed(collapsed);
    if (panel.hidden || !panel.isConnected) return;
    if(!collapsed) refreshAutoDiff();
  }
  if(layout==='image'||layout==='deferred') renderDiff();
  else updatePaneDividers();
  surface.querySelector('[data-action="diff-collapse"]')?.focus({preventScroll:true});
}

function updateDetachedDiffMode(session) {
  return Promise.all([session.handle.isFullscreen(), session.handle.isMaximized()]).then(([fullscreen,maximized]) => {
    if (detachedDiff !== session) return;
    if (session.fullscreen === fullscreen && session.maximized === maximized) return;
    session.fullscreen = fullscreen;
    session.maximized = maximized;
    $('diff-window').classList.toggle('window-maximized',fullscreen || maximized);
    updateDiffWindowLayout();
  });
}

async function mountDetachedDiff(request, offsets, focus) {
  const width = clampSize(innerWidth*.84,minimumDiffWidth,defaultDiffWidth);
  const height = clampSize(innerHeight*.72,minimumDiffHeight,defaultDiffHeight);
  const bounds = {x:(innerWidth-width)/2,y:(innerHeight-height)/2,width,height};
  const {view,handle} = await openDetachedDiff(bounds,request.signal);
  const hostDocument = view.document;
  const panel = hostDocument.importNode(document.getElementById('diff-window'),true);
  const header = panel.querySelector('.diff-window-header');
  const grip = panel.querySelector('.diff-window-resize');
  header.removeAttribute('data-pane-drag');
  grip.removeAttribute('data-pane-drag');
  hostDocument.body.append(panel);
  const session = {view,handle,document:hostDocument,request,fullscreen:false,maximized:false,geometry:Promise.resolve()};
  detachedDiff = session;
  const report = error => {if (detachedDiff === session) toast(String(error));};
  const options = {signal:request.signal};
  const syncTheme = () => {hostDocument.documentElement.dataset.theme = document.documentElement.dataset.theme;};
  syncTheme();
  const theme = new MutationObserver(syncTheme);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  let resizeTimer;
  request.signal.addEventListener('abort',() => {
    theme.disconnect();
    clearTimeout(resizeTimer);
  },{once:true});
  bindDetachedDiffEvents(hostDocument,options);
  view.addEventListener('resize',() => {
    if (detachedDiff !== session || panel.hidden) return;
    refreshAutoDiff();
    updatePaneDividers();
    if (activeMenu?.anchor?.ownerDocument === hostDocument) positionMenu(activeMenu.anchor,activeMenu.point);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => void updateDetachedDiffMode(session).catch(report),diffResizeModeDelay);
  },options);
  view.addEventListener('blur',() => {
    if (paneDrag?.handle.ownerDocument === hostDocument) finishPaneDrag(false);
  },options);
  header.addEventListener('mousedown',event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    if (event.detail === 2) void toggleDiffFullscreen(false);
    else if (!session.fullscreen) void handle.startDragging().catch(report);
  },options);
  grip.addEventListener('mousedown',event => {
    if (event.button !== 0) return;
    event.preventDefault();
    void handle.startResizeDragging('SouthEast').catch(report);
  },options);

  const unsubscribers = await Promise.all([
    handle.onCloseRequested(event => {
      event.preventDefault();
      if (detachedDiff === session) closeDiffWindow();
    }),
    handle.listen(TauriEvent.WINDOW_DESTROYED,() => {
      if (detachedDiff === session) closeDiffWindow(true,true);
    }),
  ]);
  const unlisten = () => unsubscribers.forEach(stop => void Promise.resolve(stop()).catch(console.error));
  if (request.signal.aborted) {unlisten();return false;}
  request.signal.addEventListener('abort',unlisten,{once:true});
  panel.hidden = false;
  renderDiff(offsets);
  await handle.show();
  if (focus && detachedDiff === session) {
    await handle.setFocus();
    header.querySelector('[data-action="diff-fullscreen"]')?.focus({preventScroll:true});
  }
  return detachedDiff === session;
}

function openDesktopDiff(offsets, focus) {
  if (openingDiff) return openingDiff.task;
  const request = new AbortController();
  const opening = {request};
  openingDiff = opening;
  opening.task = mountDetachedDiff(request,offsets,focus).catch(error => {
    if (!request.signal.aborted) {
      if (detachedDiff?.request === request) closeDiffWindow();
      else diffFloatingMode = null;
      toast(String(error));
    }
    return false;
  }).finally(() => {
    if (openingDiff === opening) openingDiff = null;
  });
  return opening.task;
}

function openDiffWindow(forceSplit=false, focus=true) {
  if(!$('diff-dock')) switchView('log');
  if(!selectedEntry()) {toast('Select a file to view changes');return false;}
  const panel=$('diff-window');
  if(diffWindowCollapsed()) setFloatingDiffCollapsed(false);
  const offsets=diffScrollOffsets();
  if(panel.hidden) diffReturnFocus=document.activeElement;
  if(forceSplit) diffFloatingMode='side';
  if (native.active && !native.embedded) {
    if (!detachedDiff) return openDesktopDiff(offsets,focus);
    renderDiff(offsets);
    if (focus) void detachedDiff.handle.setFocus().catch(error => toast(String(error)));
    return true;
  }
  setDiffWindowBounds(diffWindowBounds);
  panel.hidden=false;
  renderDiff(offsets);
  if(focus) $('diff-window-header').querySelector('[data-action="diff-fullscreen"]').focus();
  return true;
}
function closeDiffWindow(redock=true, destroyed=false) {
  const session = detachedDiff;
  if (openingDiff) {
    openingDiff.request.abort();
    openingDiff = null;
  }
  const panel=$('diff-window');
  if(panel.hidden&&!session) return;
  const offsets=destroyed?[]:diffScrollOffsets();
  finishPaneDrag(false);
  diffFloatingMode=null;
  panel.hidden=true;
  panel.classList.remove('window-maximized');
  if (session) {
    if (activeMenu?.anchor?.ownerDocument === session.document) closeMenu();
    for (const id of ['popover','dialog','toast']) {
      const transient = $(id);
      if (transient.ownerDocument !== session.document) continue;
      if (transient.open) closeDialog();
      document.body.append(transient);
    }
    session.request.abort();
    detachedDiff = null;
    if (!redock || destroyed) imagePreview.clear();
  } else {
    setFloatingDiffCollapsed(false);
    if(document.fullscreenElement===panel) void document.exitFullscreen().catch(()=>{});
    $('diff-window-content').replaceChildren();
  }
  if(redock) {
    renderDiff(offsets);
    const button=$('diff-dock')?.querySelector('[data-action="diff-window"]');
    (diffReturnFocus?.isConnected&&!diffReturnFocus.closest('[hidden]')?diffReturnFocus:button)?.focus({preventScroll:true});
  }
  if (session && !destroyed) void session.handle.destroy().catch(console.error);
  diffReturnFocus=null;
}
function updateDiffWindowLayout() {
  renderDiffWindowHeader(selectedEntry()?.item[1]);refreshAutoDiff();updatePaneDividers();
}
async function restoreDiffWindow() {
  const panel=$('diff-window');
  if (detachedDiff) {
    const session = detachedDiff;
    const restore = session.fullscreen ? session.handle.setFullscreen(false) : session.handle.unmaximize();
    return restore.then(() => updateDetachedDiffMode(session)).then(() => detachedDiff === session).catch(error => {
      toast(String(error));
      return false;
    });
  }
  if(document.fullscreenElement===panel) {
    try {await document.exitFullscreen();} catch {return false;}
  } else {
    panel.classList.remove('window-maximized');
    updateDiffWindowLayout();
  }
  return true;
}
async function toggleDiffFullscreen(native=true) {
  const panel=$('diff-window');
  if(panel.hidden) return;
  if(diffWindowMaximized()) {await restoreDiffWindow();return;}
  if(diffWindowCollapsed()) {
    await setFloatingDiffCollapsed(false);
    const layout=$('diff-window-content').dataset.layout;
    if(layout==='image'||layout==='deferred') renderDiff();
  }
  if (detachedDiff) {
    const session = detachedDiff;
    const zoom = native ? session.handle.setFullscreen(true) : session.handle.maximize();
    await zoom.then(() => updateDetachedDiffMode(session)).catch(error => toast(String(error)));
    return;
  }
  if(native&&document.fullscreenEnabled&&panel.requestFullscreen) {
    try {await panel.requestFullscreen();return;} catch { /* Use the available viewport when the host denies fullscreen. */ }
  }
  if(panel.hidden) return;
  panel.classList.add('window-maximized');
  updateDiffWindowLayout();
  if(native) $('diff-window-header').querySelector('[data-action="diff-fullscreen"]')?.focus({preventScroll:true});
}

async function showFullscreenDiff() {
  if (!$('diff-window').hidden || await openDiffWindow(false,false)) await toggleDiffFullscreen();
}

function branchRail() {
  const button=(id,glyph,label,attrs='')=>`<button type="button" id="${id}" class="icon-btn" data-action="${id}"
    title="${label}" aria-label="${label}" ${attrs}>${icon(glyph,'sm')}</button>`;
  const divider='<span class="branch-rail-divider" role="separator"></span>';
  return `<div class="branch-rail" role="group" aria-label="Branch tools">
    ${button('branch-collapse','left','Collapse Branches','aria-controls="left-panel" aria-expanded="true"')}${divider}
    ${button('branch-create','plus','New Branch…')}
    ${button('branch-update','branchUpdate','Update Selected Branch')}
    ${button('branch-delete-selected','trash','Delete Selected Branch')}
    ${button('branch-compare-selected','compare','Compare with Current')}
    ${button('branch-filter-selected','search','Filter Log by Selected Branch')}
    ${button('branch-fetch-all','fetch','Fetch All Remotes')}
    ${button('branch-favorites','star','Show Only Favorites')}
    ${button('branch-navigate','target','Navigate Log to Selected Branch Head')}${divider}
    ${button('branch-options','settings','Branch View Settings','aria-haspopup="menu" aria-expanded="false" aria-controls="popover"')}
    ${button('branch-group','folder','Group by Directory')}
    ${directoryButtons('branch-directories')}
  </div>`;
}

function renderLog() {
  finishLogColumnDrag(false);
  if(!paneDrag?.isWindow) finishPaneDrag(false);
  $('workspace').className='workspace resizable-workspace log-workspace';
  $('workspace').innerHTML=`<aside class="pane side" id="left-panel" aria-label="Branches" ${leftVisible()?'':'hidden'}>
    ${branchRail()}<div class="branches-content"><div class="pane-title"><strong>Branches</strong></div>
    <div class="side-body">${searchField('branch-search','Find branch…',state.refQuery)}<div id="tree-items"></div></div></div></aside>
    <button type="button" class="branches-collapsed-rail" id="branches-collapsed-rail" data-action="branch-expand"
      ${toggleAttrs('Expand Branches',false,'left-panel')} ${leftVisible()?'hidden':''}>${icon('right','sm')}<span>Branches</span></button>
    <section class="pane center" aria-label="Commit timeline"><div class="log" id="log">${filters()}
      <div class="log-table" id="log-table"><div class="table-head log-cols" id="log-head"></div><div id="log-rows"></div></div>
      <div class="log-footer"><span id="log-count" aria-live="polite"></span><div class="log-context"></div>${p().native?'<button type="button" class="btn log-load" id="load-log-page" data-action="load-log-page">Load more</button>':''}</div>
    </div><section class="diff" id="diff-dock" aria-label="File diff"></section></section>
    <aside class="pane inspector" id="right-panel" aria-label="Log Inspector" ${rightVisible()?'':'hidden'}>
      <div class="inspector-body" id="inspector-content"></div></aside>${workspaceSplitters(leftVisible(),rightVisible())}`;
  applyPaneLayout();
  renderTree();renderLogContents();
  const table=$('log-table');
  table.scrollTo(state.logScroll.left,state.logScroll.top);
  if(table.nativeRows) renderLogWindow(table);
  table.addEventListener('scroll',()=>{
    if(!table.isConnected) return;
    rememberLogScroll();
    renderLogWindow(table);
  });
}
function renderLogContents() {
  finishLogColumnDrag(false);
  if(!paneDrag?.isWindow) finishPaneDrag(false);
  renderLogHead();renderRows();renderInspector();renderDiff();
}
function rememberLogScroll() {
  const table=$('log-table');
  if(table&&!$('log').hidden) state.logScroll={top:table.scrollTop,left:table.scrollLeft};
}

const advanced=advancedWorkspace({project:p,state,entry:selectedEntry,tree:()=>currentWorktree(),commit,selectedCommits,switchView,modal,form:operationDialog,close:closeDialog,toast,refresh:refreshNative,record,esc,icon,button:btn,directoryButtons,field:(...args)=>textField(...args)});

function renderChangeFiles(container,files,selected,side) {
  const {term}=state.changeFilter;
  const rows=changeRows(files,{groupFiles:changesLayout().groupFiles,
    collapsed:changeDirectories()[side],fileTotals:fileLineTotals});
  const render=(row,selection)=>row.entry
    ? fileRow(row.entry,row.entry===selection,row.depth,term)
    : fileDirectoryRow('change-directory:'+side,row,term);
  if(!p().native||files.length<ChangeList.minFiles) {
    container.innerHTML=rows.map(row=>render(row,selected)).join('');
    return;
  }
  const list=new ChangeList();
  list.prepare(rows,render);
  container.replaceChildren(list);
}

function changeDirectoryAvailability(entries) {
  if(!changesLayout().groupFiles) return {};
  const collapsed=changeDirectories();
  const states=['index','working'].map(side=>
    directoryAvailability(fileDirectoryPaths(entries.filter(entry=>entry.side===side)),collapsed[side]));
  return {expand:states.some(state=>state.expand),collapse:states.some(state=>state.collapse)};
}

function changeStats(files) {
  let added=0, deleted=0;
  for(const file of files) {
    const totals=fileLineTotals(file);
    if(!totals) return lineCountStats(null);
    added+=totals[0];
    deleted+=totals[1];
  }
  return counts(added,deleted);
}

function changeSummary(side,files) {
  const staged=side==='index', filtered=state.changeFilter.active;
  const label=staged?'Unstage all':'Stage all';
  const title=filtered?label+' · Clear filters first':label;
  return `${icon(staged?'check':'changes','sm')}<strong>${staged?'Staged':'Unstaged'}</strong>
    <span class="badge">${files.length}</span><span class="spacer"></span>${files.length?changeStats(files):''}
    ${iconBtn(staged?'unstage-all':'stage-all',staged?'minus':'plus',title,'',filtered||!files.length)}`;
}

function updateChangeFileLists({sides=['index','working'],reveal=false,reset=false}={}) {
  const entries=diffEntries(), selected=selectedEntry(entries);
  const panel=$('left-panel');
  const body=panel.querySelector('.side-body'), scroll=reset?0:body.scrollTop;
  panel.querySelector('[data-action="change-group"]').setAttribute('aria-pressed',changesLayout().groupFiles);
  updateDirectoryButtons(panel.querySelector('.directory-title > .directory-buttons'),changeDirectoryAvailability(entries));
  const staged=changeEntries().filter(entry=>entry.side==='index');
  changeFilterStatus(panel,state.changeFilter,entries,repo().changes.length,staged.length,$('commit-filter-note'));
  $('change-staged-total').innerHTML=staged.length?`${icon('check','xs')}${staged.length} staged ${changeStats(staged)}`:'';
  for(const side of sides) {
    const files=entries.filter(entry=>entry.side===side);
    panel.querySelector(`[data-change-summary="${side}"]`).innerHTML=changeSummary(side,files);
    renderChangeFiles(panel.querySelector(`[data-change-files="${side}"]`),files,selected,side);
  }
  body.scrollTop=scroll;
  for(const list of body.querySelectorAll('gitroom-change-list')) list.select(selected,reveal);
  if(reveal) body.querySelector('.file-row.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
}

function applyChangeFilter(query='',scope='all') {
  state.changeFilter=newChangeFilter(query,scope);
  const input=$('change-search');
  if(input.value!==query) input.value=query;
  updateChangeFileLists({reveal:true,reset:true});
  renderDiff();
}

function renderChanges() {
  const active=document.activeElement;
  const caret=active?.id==='change-search'?[active.selectionStart,active.selectionEnd,active.selectionDirection]:null;
  const staged=stagedFiles().length;
  const group=side=>`<div class="subhead change-summary" data-change-summary="${side}"></div>
    <div class="files" data-change-files="${side}"></div>`;
  $('workspace').className='workspace resizable-workspace changes-workspace';
  $('workspace').innerHTML=`<aside class="pane side" id="left-panel" aria-label="Local changes" ${leftVisible()?'':'hidden'}>
    <div class="pane-title directory-title">${icon('changes','sm')}<strong>Local changes</strong><span class="badge">${repo().changes.length}</span>
      <span class="spacer"></span><button type="button" class="icon-btn" data-action="change-group"
        aria-label="Group changes by directory" title="Group changes by directory"
        aria-pressed="${changesLayout().groupFiles}">${icon('folder','sm')}</button>
      ${directoryButtons('change-directories',{})}</div>
    ${changeFilterBar(state.changeFilter,icon,esc)}
    <div class="side-body">${p().native?advanced.changeTools():''}${group('index')}${group('working')}
      <p id="change-no-results" hidden>No matching changes</p></div>
    <div class="change-footer">
      <div class="change-hidden" hidden>${icon('filter','xs')}<span id="change-hidden-count"></span>
        <button type="button" data-action="clear-change-filters" title="Clear filters to stage or unstage all files">Clear filters</button></div>
      <span class="change-staged-total" id="change-staged-total"></span>
    </div></aside>
    <section class="pane center" aria-label="Working tree"><div class="diff working-diff" id="diff-dock" aria-label="Working tree Diff"></div></section>
    <aside class="pane inspector" id="right-panel" aria-label="Commit editor" ${rightVisible()?'':'hidden'}>
      <div class="pane-title">${icon('commit','sm')}<strong>Commit</strong></div>
      <div class="inspector-body"><form class="commit-form" id="commit-form">
        <div class="commit-target">${icon('branch','sm')}<code>${esc(branchName())}</code><span class="spacer"></span>
          <span class="badge">${staged} staged ${staged===1?'file':'files'}</span></div>
        <p id="commit-filter-note" role="status" hidden></p>
        <label for="commit-message">Commit message</label><textarea id="commit-message" placeholder="Describe the staged changes…">${esc(state.message)}</textarea>
        <div class="button-group"><button class="btn primary" type="submit" aria-describedby="commit-filter-note" aria-keyshortcuts="Control+Enter"${staged?'':' disabled'}>${icon('commit','sm')} Commit</button><kbd>Ctrl+Enter</kbd></div>
      </form></div></aside>${workspaceSplitters(leftVisible(),rightVisible())}`;
  updateChangeFileLists({reveal:Boolean(state.file)});
  renderDiff();
  if(caret) {
    $('change-search').focus({preventScroll:true});
    $('change-search').setSelectionRange(...caret);
  }
}

const storageItems=()=>repo()[state.storage];
const storageEntry=()=>storageItems().find(entry=>entry.id===state.entry)||storageItems()[0];
const allWorktrees=()=>[{path:p().path,branch:branchName(),current:true},...repo().worktrees.filter(tree=>tree.path!==p().path)];
const currentWorktree=()=>allWorktrees().find(item=>item.path===state.worktree)||allWorktrees()[0];
const removingWorktrees = new Set();
const facts=entries=>`<dl class="facts">${entries.map(([label,value])=>`<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>`;

function renderMaster(title,glyph,controls,list,detail) {
  diffViewportObserver?.disconnect();
  diffViewportObserver=null;
  $('workspace').className='workspace resizable-workspace master-workspace';
  $('workspace').innerHTML=`<aside class="pane side" id="left-panel" aria-label="${title} list" ${leftVisible()?'':'hidden'}>
    <div class="pane-title">${icon(glyph,'sm')}<strong>${title}</strong><span class="spacer"></span>${controls}</div>
    <div class="side-body">${list}</div></aside>
    <section class="pane center" aria-label="${title} details">${detail}</section>${workspaceSplitters(leftVisible(),false)}`;
}

function masterRow(action,glyph,title,subtitle,selected,badge='') {
  return `<button type="button" class="master-row ${selected?'selected':''}" data-action="${esc(action)}" aria-pressed="${selected}">
    ${icon(glyph,'sm')}<span><strong class="ellipsis">${esc(title)}</strong><small>${esc(subtitle)}</small></span>
    ${badge?`<small class="badge">${esc(badge)}</small>`:''}</button>`;
}

function storageActions() {
  return state.storage==='stash'?
    [['stash-apply','Apply','stash'],['stash-pop','Pop','up'],['stash-branch','Branch','branch'],['stash-drop','Drop','close']]:
    [['shelf-apply','Unshelve','shelf'],['shelf-rename','Rename','edit'],['shelf-delete','Delete','close']];
}

function worktreeActions(tree) {
  const busy = removingWorktrees.has(tree.path);
  return [['worktree-open','Open as project','folder',busy],...(!tree.current&&!tree.main?[
    ['worktree-lock',tree.locked?'Unlock':'Lock','check',busy],['worktree-remove','Remove','close',busy||tree.locked||tree.missing]
  ]:[])];
}

function renderStorage() {
  if(p().native&&state.storage==='shelf') {advanced.shelfPanel(renderMaster,masterRow);return;}
  const stashes=state.storage==='stash', entry=storageEntry();
  if(p().native&&entry) ensureNativeFiles([entry.oid], true);
  const title=stashes?'Stashes':'Shelf', glyph=stashes?'stash':'shelf';
  const switcher=`<div class="segment" role="group" aria-label="Saved changes type">
    <button type="button" data-action="storage:stash" aria-pressed="${stashes}">Stashes</button>
    <button type="button" data-action="storage:shelf" aria-pressed="${!stashes}">Shelf</button></div>`;
  const list=switcher+storageItems().map((item,index)=>masterRow('entry:'+item.id,glyph,item.name,
    [stashes?'stash@{'+index+'}':item.date,item.files.length+' file'+(item.files.length===1?'':'s')].join(' · '),item===entry)).join('');
  const files=entry?diffEntries():[], selection=selectedEntry(files);
  const detail=entry?`<header class="detail-heading"><h1>${esc(entry.name)}</h1><p>${entry.branch?esc(entry.branch)+' · ':''}${entry.date?esc(entry.date)+' · ':''}${files.length} ${files.length===1?'file':'files'}</p>
    <div class="button-group">${storageActions().map(([id,label])=>btn(id,'',label)).join('')}</div></header>
    <div class="storage-body">
      <div class="files storage-files" id="saved-files" aria-label="Saved files">${groupedPaths(files,file=>file.item[1],
        file=>fileRow(file,file===selection),fileLineTotals)}</div>
      ${files.length?paneSplitter('files','Resize saved files'):''}
      <div class="diff" id="diff-dock" aria-label="Saved patch Diff"></div>
    </div>`:empty(glyph,stashes?'No stashes in this project':'No shelved changes');
  renderMaster('Saved changes',glyph,iconBtn(stashes?'stash-new':'shelf-new','plus',stashes?'New stash':'New shelf patch'),list,detail);
  renderDiff();
}

function renderWorktrees() {
  const trees=allWorktrees(), tree=currentWorktree();
  const label=item=>removingWorktrees.has(item.path)?'Removing…':item.missing?'Missing':item.current?'Current':item.main?'Main':item.locked?'Locked':'Linked';
  const list=trees.map(item=>masterRow('worktree:'+item.path,'folder',pathName(item.path),
    item.branch||item.path,item.path===tree.path,label(item))).join('');
  const controls=iconBtn('worktree-add','plus','New worktree')+btn('worktree-prune','refresh','Prune');
  const actions=btn('worktree-open','','Open project','primary')+
    btn('worktree-folder:'+tree.path,'folder','Show in Explorer')+
    worktreeActions(tree).slice(1).map(([id,text,glyph])=>btn(id,glyph,text)).join('')+
    btn('submodules','layers','Submodules');
  const detail=`<div class="detail-scroll worktree-details">
    <header class="detail-heading"><div class="tree-line"><h1>${esc(pathName(tree.path))}</h1>
      <span class="badge">${label(tree)}</span><span class="spacer"></span>
      ${iconBtn('tree-refresh','refresh','Refresh worktree')}</div>
      <div class="tree-line tree-path">${icon('folder','sm')}<code>${esc(tree.path)}</code>
        ${iconBtn('tree-copy','copy','Copy worktree path')}</div>
      <div class="button-group">${actions}</div></header>
    <div id="worktree-summary" aria-live="polite"></div></div>`;
  renderMaster('Worktrees','worktrees',controls,list,detail);
  const sidebar=$('left-panel');
  sidebar.classList.add('worktree-list');
  sidebar.querySelector('.pane-title strong').insertAdjacentHTML('afterend','<span class="badge">'+trees.length+'</span>');
  sidebar.insertAdjacentHTML('beforeend',`<div class="tree-foot">${trees.filter(item=>item.locked).length} locked · ${trees.filter(item=>item.missing).length} missing</div>`);
  const panel=$('worktree-summary');
  const removing=removingWorktrees.has(tree.path);
  for(const button of panel.parentElement.querySelectorAll('[data-action^="worktree-"]')) {
    button.disabled=removing||tree.missing&&!button.matches('[data-action="worktree-lock"]')||
      button.dataset.action==='worktree-remove'&&tree.locked||
      button.dataset.action.startsWith('worktree-folder:')&&!p().native;
  }
  if(removing||tree.missing) {
    panel.textContent=removing?'Removing…':'Directory missing. Review stale registrations with Prune.';
    return;
  }
  const origin=p();
  const show=data=>{
    if(panel.isConnected) displayTreeSummary(panel,data,{esc,icon,counts});
  };
  if(origin.native&&!tree.current) {
    panel.textContent='Reading worktree…';
    workspaceTool(origin.id,{op:'worktreeDetails',path:tree.path}).then(show,error=>{
      if(panel.isConnected) panel.textContent=String(error);
    });
    return;
  }
  const row=origin.repo.rows?.[origin.repo.head];
  const changes=origin.native?origin.native.snapshot.changes:tree.current?changeEntries().map(entry=>({
    path:entry.item[1],working:entry.item[0],workingTotals:fileLineTotals(entry)
  })):[];
  show({branch:tree.branch,head:row?.hash,subject:row?.message,changes});
}

function renderWorkspace(focusAction='') {
  pendingPreviewKeys.clear();
  finishLogColumnDrag(false);
  if(!paneDrag?.isWindow) finishPaneDrag(false);
  const workspace=$('workspace'), model=p().native;
  const loading=model&&(!model.snapshot.version||(state.tab!=='log'&&!model.statusReady));
  if (loading || !canPreviewImages()) imagePreview.clear();
  workspace.setAttribute('aria-busy',Boolean(loading&&!model.loadError));
  if(loading) {
    const message=model.loadError||(model.snapshot.version?'Loading repository status…':'Loading repository…');
    workspace.className='workspace';
    workspace.innerHTML=`<div class="empty" role="${model.loadError?'alert':'status'}">${icon('git')}<strong>${esc(message)}</strong></div>`;
    return;
  }
  const focused=workspaceFocus();
  const restore=focusAction||($('workspace').contains(focused)||$('diff-window').contains(focused)?focused.dataset.action:'');
  if(state.tab==='log') renderLog();
  else if(state.tab==='changes') renderChanges();
  else if(state.tab==='stash') renderStorage();
  else renderWorktrees();
  applyPaneLayout();
  updatePaneDividers();
  if(restore) {
    const selector=`[data-action="${CSS.escape(restore)}"]`;
    const target=activeDiffSurface()?.querySelector(selector)||$('workspace').querySelector(selector)||$('diff-window').querySelector(selector);
    (target&&!target.disabled&&!target.closest('[hidden]')?target:$('workspace')).focus({preventScroll:true});
  }
}
// All UI operations and Console commands read the same sample repository.
const pathName=path=>path.split(/[/\\]/).filter(Boolean).at(-1)||path;
const copySnapshot=value=>JSON.parse(JSON.stringify(value));
const quoted=value=>JSON.stringify(String(value));
const gitPath=path=>/[\s"\\]/.test(path)?quoted(path):path;
const activeSession=()=>getConsoles().sessions.find(session=>session.id===getConsoles().active);

function record(command,result,exit=0,session=activeSession()||createConsole()) {
  session.output.push({command,result,exit});
  if(session.output.length>250) session.output.shift();
  session.scrollTop=Infinity;
  if(state.consoleOpen&&session===activeSession()) updateConsoleOutput();
}

function publish(command,result,message) {
  record(command,result);
  publishChanges(message);
}

function publishChanges(message) {
  rememberLogScroll();
  saveProjects();
  renderChrome();renderWorkspace();
  toast(message);
}

function gitFailure(command,result) {
  record(command,result,1);
  toast(result);
}

function setHead(index) {
  const data=repo();
  if(detached()) data.detached=index;
  else data.heads[data.branch]=index;
}

function checkoutRevision(row) {
  if(p().native) {void performNative({kind:'checkoutRevision',oid:row.oid},'Revision checked out');return;}
  repo().detached=row.index;
  setCommitSelection(row.hash);
  Object.assign(state,{branch:'all',q:'',author:'',date:'',path:''});
  selectBranchNode('branch:head');
  if(row.parents.length>1) state.logOptions.filters.noMerges=false;
  publish(`git checkout ${row.hash}`,`HEAD is now at ${row.hash} ${row.message}`,`Checked out ${branchName()}`);
}

function checkout(ref) {
  if(p().native) {void nativeCheckout(ref);return;}
  const data=repo();
  const remote=ref.startsWith('remote:')?remoteBranch(ref):null;
  const label=filterLabel('branch',ref);
  const name=remote?.name||label;
  const exists=Object.hasOwn(data.heads,name);
  const linked=exists&&branchWorktree('local:'+name);
  if(linked) {
    if(linked.blocked) {toast('Multiple worktrees use this branch.');return false;}
    const current={changes:data.changes.length}, incoming={changes:linked.changes?.length||0};
    deletionDialog.checkout({branch:name,current,incoming,reason:linked.locked?'Locked':linked.missing?'Missing':''},pathName(linked.path),
      ()=>{closeDialog();addProject(pathName(linked.path),linked.path,name);},
      ({currentChoice,confirmDiscard})=>{
        closeDialog();
        if(data!==repo()||branchWorktree('local:'+name)!==linked||!removableWorktree(linked)) return;
        if(data.changes.length) {
          if(currentChoice==='stash') {
            data.stash.unshift({id:crypto.randomUUID?.()||String(Date.now()),name:'Gitroom before switching to '+name,
              branch:branchName(),base:headIndex(),date:new Date().toLocaleDateString(),files:copySnapshot(data.changes)});
          } else if(currentChoice!=='discard'||!confirmDiscard) return;
        }
        data.changes=copySnapshot(linked.changes||[]);
        data.worktrees=data.worktrees.filter(item=>item!==linked);
        state.worktree='';
        record('git worktree remove -- '+gitPath(linked.path),'Removed '+linked.path);
        checkout(ref);
      });
    return false;
  }
  const command='git checkout '+(remote&&!exists?'--track ':'')+gitPath(remote&&!exists?label:name);
  if(refIndex(ref)===undefined) {gitFailure(command,'Unknown branch: '+label);return false;}
  if(!exists&&remote) {
    const conflict=branchNameError(name);
    if(conflict) {gitFailure(command,conflict);return false;}
    data.heads[name]=remote.index;
    data.tracking[name]={remote:remote.source.name,branch:remote.name,ahead:0,behind:0};
  }
  const old=branchName();
  data.branch=name;data.detached=null;
  if(state.branch!=='all'&&!state.branch.startsWith('range:')) state.branch='local:'+name;
  selectBranchNode('branch:local:'+name);
  setCommitSelection();
  publish(command,old===name?`Already on '${name}'`:`Switched to branch '${name}'`,`Checked out ${name}`);
  return true;
}

function newBranch(name,start) {
  if(p().native) {
    const row=start&&start!=='HEAD'?(rowsFor(p())[refIndex(start)]||resolveRevision(start,rowsFor(p()))):null;
    if(start&&start!=='HEAD'&&!row) {toast('The start point is unavailable');return;}
    void performNative({kind:'newBranch',branch:name,start:row?.oid},'Branch created');return;
  }
  const fromRef=start?.includes(':');
  const command='git checkout -b '+gitPath(name)+(start?' '+gitPath(fromRef?filterLabel('branch',start):start):'');
  const conflict=branchNameError(name);
  if(conflict) {gitFailure(command,conflict);return;}
  const base=!start||start==='HEAD'?headIndex():fromRef?refIndex(start):rowsFor(p()).find(row=>row.hash===start)?.index;
  if(base===undefined) {gitFailure(command,'Unknown start revision: '+start);return;}
  repo().heads[name]=base;
  repo().branch=name;repo().detached=null;
  repo().tracking[name]={base,ahead:0,behind:0};
  setCommitSelection();state.branch='all';
  selectBranchNode('branch:local:'+name);
  publish(command,`Switched to a new branch '${name}'`,`Created ${name}`);
}

function renameBranch(old,name) {
  if(p().native) {void performNative({kind:'renameBranch',old,branch:name},'Branch renamed');return;}
  const data=repo();
  if(old===name) return;
  data.heads[name]=data.heads[old];
  delete data.heads[old];
  if(Object.hasOwn(data.tracking,old)) {
    data.tracking[name]=data.tracking[old];
    delete data.tracking[old];
  }
  if(data.branch===old) data.branch=name;
  for(const tree of data.worktrees) if(tree.branch===old) tree.branch=name;
  replaceBranchReference('local:'+old,'local:'+name);
  publish('git branch -m '+gitPath(old)+' '+gitPath(name),`Renamed '${old}' to '${name}'`,`Renamed ${name}`);
}

function localBranchLookup() {
  const branches=p().native?.snapshot.branches??Object.keys(repo().heads).map(name=>{
    const tracking=repo().tracking[name];
    return {name,remote:tracking?.remote,upstream:tracking?.branch};
  });
  const worktrees=new Map();
  for(const tree of allWorktrees()) {
    const other=worktrees.get(tree.branch);
    worktrees.set(tree.branch,other?{...other,blocked:true}:tree);
  }
  const tracked=new Map(), standalone=new Map();
  for(const {name,remote,upstream,oid} of branches) {
    const worktree=worktrees.get(name);
    const blocked=!worktree?'':worktree.current?'Current':worktree.main?'Main':worktree.locked?'Locked':
      worktree.blocked||!removableWorktree(worktree)?'In use':'';
    const entry={name,tip:oid??branchTip('local:'+name),worktree,blocked};
    if(!remote&&!upstream) standalone.set(name,entry);
    if(!remote||!upstream) continue;
    const ref=remoteRef(remote,upstream);
    if(!tracked.has(ref)) tracked.set(ref,[]);
    tracked.get(ref).push(entry);
  }
  return ref=>{
    const remote=remoteBranch(ref);
    if(!remote) return [];
    const matching=[...(tracked.get(ref)??[])];
    if(standalone.has(remote.name)) matching.push(standalone.get(remote.name));
    return matching.sort((a,b)=>compareBranchNames(a.name,b.name));
  };
}

function branchWorktree(ref) {
  if(!ref.startsWith('local:')) return;
  const trees=repo().worktrees.filter(tree=>tree.branch===ref.slice(6));
  return trees.length>1?{blocked:true}:trees[0];
}

function canDeleteBranch(ref) {
  if(!isBranchRef(ref)||isCurrentBranchRef(ref)||refIndex(ref)===undefined) return false;
  const tree=branchWorktree(ref);
  return !tree||!(tree.blocked||tree.main||tree.missing||tree.path===p().path||removingWorktrees.has(tree.path));
}

const branchTip=ref=>{
  const row=rowsFor(p())[refIndex(ref)];
  return row?.oid||row?.hash;
};

const deletionDialog=deletionDialogs({$,icon,esc,operationDialog});
let branchDeletion;
function openBranchDelete(refs) {
  const selected=[...new Set(refs)], targets=new Set(selected.filter(canDeleteBranch));
  if(!targets.size) return;
  const candidatesFor=selected.some(ref=>ref.startsWith('remote:'))&&localBranchLookup();
  const rows=selected.map(ref=>{
    const locals=ref.startsWith('remote:')?
      candidatesFor(ref).filter(({name})=>!targets.has('local:'+name)):[];
    return {ref,label:filterLabel('branch',ref),kept:!targets.has(ref),tree:branchWorktree(ref),tip:branchTip(ref),locals};
  });
  branchDeletion={project:p(),targets:rows.filter(row=>!row.kept)};
  deletionDialog.branches(rows);
}

function worktreeBranchTip(tree) {
  if(!tree.branch||tree.branch===repo().branch||branchWorktree('local:'+tree.branch)?.path!==tree.path) return;
  // The tip can be older than the current page of Log.
  return p().native ? p().native.snapshot.branches.find(item=>item.name===tree.branch)?.oid
    : branchTip('local:'+tree.branch);
}

const removableWorktree=tree=>!tree.current&&!tree.main&&!tree.missing&&!tree.locked&&!removingWorktrees.has(tree.path);
let worktreeRemoval;
function openWorktreeRemoval() {
  const tree=currentWorktree();
  if(!removableWorktree(tree)) return;
  const tip=worktreeBranchTip(tree);
  worktreeRemoval={project:p(),path:tree.path,branch:tree.branch,tip};
  deletionDialog.worktree(tree.branch,Boolean(tip));
}

function submitWorktreeRemoval(form,error) {
  const tree=currentWorktree(), plan=worktreeRemoval;
  const both=form.elements.deleteLocal?.checked;
  if(plan?.project!==p()||!removableWorktree(tree)||tree.path!==plan.path||tree.branch!==plan.branch||
    (both&&(!plan.tip||worktreeBranchTip(tree)!==plan.tip))) {
    error.textContent='Worktree changed. Reopen the confirmation.';
    return;
  }
  worktreeRemoval=null;
  closeDialog();
  if(!both) {worktreeAction('remove');return;}
  deleteBranches([{ref:'local:'+plan.branch,locals:[],tree,tip:plan.tip,
    forceTip:form.elements.forceLocal.checked?plan.tip:undefined}]);
}

function submitBranchDelete(form,error) {
  const plan=branchDeletion;
  const selected=[...form.querySelectorAll('input[name=localBranch]:checked:not(:disabled)')];
  const checked=new Set([...form.querySelectorAll('[name=removeWorktree]:checked:not(:disabled)')].map(input=>input.value));
  const targets=plan?.targets.filter(({ref,tree})=>!tree||checked.has(ref));
  if(!targets?.length) return;
  if(plan.project!==p()||targets.some(({ref,tip,tree})=>{
    const current=branchWorktree(ref);
    return !canDeleteBranch(ref)||branchTip(ref)!==tip||current?.path!==tree?.path||current?.locked;
  })) {
    error.textContent='The branch selection changed. Reopen the confirmation to review it.';return;
  }
  const seen=new Set(), byRef=new Map();
  for(const input of selected) {
    if(seen.has(input.value)) continue;
    seen.add(input.value);
    if(!byRef.has(input.dataset.ref)) byRef.set(input.dataset.ref,new Set());
    byRef.get(input.dataset.ref).add(input.value);
  }
  const candidatesFor=byRef.size&&localBranchLookup();
  const force=Boolean(form.querySelector('[name=forceLocal]:checked'));
  const batch=[];
  for(const {ref,tip,tree,locals:reviewed} of targets) {
    const names=byRef.get(ref);
    const locals=[];
    if(names) {
      const live=new Map(candidatesFor(ref).map(item=>[item.name,item]));
      for(const choice of reviewed) {
        if(!names.has(choice.name)) continue;
        const current=live.get(choice.name);
        if(!current||choice.blocked||current.blocked||current.tip!==choice.tip||
          current.worktree?.path!==choice.worktree?.path) break;
        locals.push({name:choice.name,tip:choice.tip,worktree:choice.worktree?.path});
      }
      if(locals.length!==names.size) {
        error.textContent='Local branch or worktree changed. Reopen the confirmation.';return;
      }
    }
    batch.push({ref,locals,tree,tip,forceTip:force&&ref.startsWith('local:')?tip:undefined});
  }
  branchDeletion=null;
  closeDialog();
  deleteBranches(batch);
}

function deleteBranches(batch) {
  if(!p().native) {
    for(const {ref,locals,forceTip,tree} of batch) deleteSampleBranch(ref,locals,forceTip,tree);
    return;
  }
  const project=p();
  const actions=batch.map(({ref,locals,forceTip,tree,tip})=>{
    if(tree) return {kind:'deleteBranchWithWorktree',branch:ref.slice(6),path:tree.path,tip,force:Boolean(forceTip)};
    const remote=remoteBranch(ref);
    return {kind:'deleteBranch',branch:remote?.name??ref.slice(6),remote:remote?.source.name,localBranches:locals,forceTip};
  });
  const refs=new Set(batch.flatMap(({ref,locals})=>[ref,...locals.map(local=>'local:'+local.name)]));
  const action=actions.length===1?actions[0]:{kind:'branchBatch',actions};
  const label=filterLabel('branch',batch[0].ref);
  const paths=batch.flatMap(({tree,locals})=>tree?[tree.path]:locals.filter(local=>local.worktree).map(local=>local.worktree));
  const message=paths.length?`Deleted ${refs.size===1?label:refs.size+' branches'} and ${paths.length===1?'1 worktree':paths.length+' worktrees'}`:
    actions.length>1?`Deleted ${refs.size} selected branches`:
    batch[0].locals.length?`Deleted ${label} and local: ${batch[0].locals.map(local=>local.name).join(', ')}`:`Deleted ${label}`;
  for(const path of paths) removingWorktrees.add(path);
  if(paths.length) refreshWorktreeList();
  void performNative(action,message).then(success=>{
    for(const path of paths) {
      removingWorktrees.delete(path);
      if(success||!project.repo.worktrees.some(tree=>tree.path===path)) forgetRemovedWorktree(path);
    }
    if(paths.length) refreshWorktreeList();
    if(p()!==project) return;
    const filter=state.branch;
    for(const ref of refs) if(!branchTip(ref)) replaceBranchReference(ref);
    saveProjects();
    if(state.branch!==filter&&state.tab==='log') renderWorkspace();
  });
}

function deleteSampleBranch(ref,locals,forceTip,tree) {
  const data=repo(), label=filterLabel('branch',ref);
  const remote=remoteBranch(ref);
  let message=`Deleted ${label}`;
  if(remote) {
    const merged=ancestry(rowsFor(p()),headIndex()), kept=[];
    if(locals.some(local=>local.worktree&&!merged.has(data.heads[local.name]))) {
      toast('Linked branch is not fully merged.');return;
    }
    record(`git push --delete ${gitPath(remote.source.name)} ${gitPath('refs/heads/'+remote.name)}`,`Deleted branch '${label}'`);
    delete remote.source.branches[remote.name];
    delete remote.source.advertised[remote.name];
    detachTracking(remote.source.name,remote.name);
    for(const {name,worktree} of locals) {
      const command='git branch -d -- '+gitPath(name);
      if(!merged.has(data.heads[name])) {
        record(command,`Branch '${name}' is not fully merged.`,1);
        kept.push(name);
        continue;
      }
      if(worktree) {
        data.worktrees=data.worktrees.filter(item=>item.path!==worktree);
        record('git worktree remove -- '+gitPath(worktree),'Removed '+worktree);
      }
      delete data.heads[name];
      delete data.tracking[name];
      replaceBranchReference('local:'+name);
      record(command,`Deleted branch '${name}'`);
    }
    if(kept.length) message+=`. Kept local: ${kept.join(', ')}`;
    else if(locals.length) message+=` and local: ${locals.map(local=>local.name).join(', ')}`;
  } else {
    const command='git branch '+(forceTip?'-D':'-d')+' -- '+gitPath(label);
    if(allWorktrees().some(item=>item.branch===label&&item.path!==tree?.path)) {
      gitFailure(command,`Branch '${label}' is checked out in a worktree.`);return;
    }
    const tracking=data.tracking[label];
    const base=findRemote(tracking?.remote)?.branches[tracking?.branch]??headIndex();
    if(!forceTip&&!ancestry(rowsFor(p()),base).has(data.heads[label])) {
      gitFailure(command,`Branch '${label}' is not fully merged.`);return;
    }
    if(tree) {
      data.worktrees=data.worktrees.filter(item=>item.path!==tree.path);
      record('git worktree remove -- '+gitPath(tree.path),'Removed '+tree.path);
    }
    delete data.heads[label];
    delete data.tracking[label];
    record(command,`Deleted branch '${label}'`);
  }
  replaceBranchReference(ref);
  publishChanges(message);
}

function replaceBranchReference(old,next='all') {
  if(state.branch===old) state.branch=next;
  else if(state.branch.startsWith('range:')) {
    const parts=state.branch.slice(6).split('..'), previous=filterLabel('branch',old);
    if(parts.includes(previous)) state.branch=next==='all'?'all':'range:'+parts.map(part=>
      part===previous?filterLabel('branch',next):part).join('..');
  }
  if(state.selectedBranchNode==='branch:'+old) state.selectedBranchNode='branch:'+next;
  state.selectedBranchRefs=state.selectedBranchRefs.flatMap(ref=>ref!==old?[ref]:isBranchRef(next)?[next]:[]);
  if(state.branchSelectionAnchor===old) state.branchSelectionAnchor=isBranchRef(next)?next:'';
  const {favoriteBranches}=branchTreeLayout();
  if(favoriteBranches.delete(old)&&next!=='all') favoriteBranches.add(next);
}

function detachTracking(remote,branch) {
  for(const [name,upstream] of Object.entries(repo().tracking)) {
    if(upstream.remote===remote&&(branch===undefined||upstream.branch===branch)) delete repo().tracking[name];
  }
}

function syncRemotes(kind,name='') {
  if(p().native) {void performNative({kind:'fetch',remote:name||undefined,prune:kind==='prune'},kind==='prune'?'Prune complete':'Fetch complete');return;}
  const sources=name?repo().remotes.filter(remote=>remote.name===name):repo().remotes;
  const pruning=kind==='prune';
  const command=pruning?(name?'git remote prune '+gitPath(name):'git fetch --all --prune'):
    (name?'git fetch '+gitPath(name):'git fetch --all');
  if(!sources.length) {gitFailure(command,'No remotes configured.');return false;}
  const results=sources.map(source=>{
    const {name,branches,advertised}=source;
    const lines=['From '+source.url];
    if(!pruning||!name) {
      for(const [branch,index] of Object.entries(advertised)) {
        if(branches[branch]!==index) lines.push(` * [updated] ${name}/${branch}`);
        branches[branch]=index;
      }
    }
    if(pruning) for(const branch of Object.keys(branches)) {
      if(Object.hasOwn(advertised,branch)) continue;
      delete branches[branch];
      detachTracking(name,branch);
      replaceBranchReference(remoteRef(name,branch));
      lines.push(` - [pruned] ${name}/${branch}`);
    }
    const current=tracking();
    if(!pruning&&current.remote===name&&current.behind) lines.push(`${branchName()} is behind ${name}/${current.branch} by ${current.behind} commit(s).`);
    if(lines.length===1) lines.push(pruning?'No stale remote-tracking branches.':'Remote-tracking references are up to date.');
    return lines.join('\n');
  });
  publish(command,results.join('\n'),pruning?(name?`Pruned ${name}`:'Pruned remote branches'):(name?`Fetched ${name}`:'Fetched all remotes'));
  return true;
}

function appendCommit(message,parents,entries=[],author='You') {
  const data=repo(), now=new Date(), stamp=now.getTime();
  const time=now.toTimeString().slice(0,5);
  const hashes=new Set(rowsFor(p()).map(row=>row.hash));
  let hash;
  do {hash=crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').slice(0,7);} while(hashes.has(hash));
  const [headline,...body]=message.split(/\r?\n/);
  const patches=Object.fromEntries(entries.map(entry=>[entry.item[1],entry.hunks.map(hunk=>hunk.lines)]));
  const files=entries.map(entry=>[entry.item[0],entry.item[1],...lineTotals(entry)]);
  data.commits.push({hash,message:headline.trim(),body:body.join('\n'),author,date:now.toLocaleDateString('en-US',{month:'short',day:'numeric'}),
    stamp,day:now.getDate(),authoredAt:time,committedAt:time,parents,files,patches,checks:''});
  return relayRows.length+data.commits.length-1;
}

function sync(kind) {
  if(p().native) {void nativeSync(kind);return;}
  if(detached()) {
    if(kind==='fetch') syncRemotes(kind,findRemote('origin')?.name||repo().remotes[0]?.name);
    else gitFailure('git pull','Check out a branch before pulling.');
    return;
  }
  const data=repo(), name=branchName(), counts=data.tracking[name]??={ahead:0,behind:0};
  const source=findRemote(counts.remote)||findRemote('origin')||data.remotes[0];
  if(!source) {gitFailure('git '+kind,'No remotes configured.');return;}
  const remote=source.name, target=counts.branch||name;
  if(kind==='fetch') {syncRemotes(kind,remote);return;}
  const command=`git pull ${gitPath(remote)} ${gitPath(target)}`;
  if(!counts.behind) {publish(command,'Already up to date.','Already up to date');return;}
  const local=headIndex(), rows=rowsFor(p()), history=ancestry(rows,local);
  let parent=source.advertised[target]??source.branches[target]??local;
  const known=[...ancestry(rows,parent)].filter(index=>!history.has(index)).length;
  const incoming=Math.max(known,counts.behind);
  for(let i=known+1;i<=incoming;i++) parent=appendCommit(`Update ${target} from ${remote} (${i}/${incoming})`,[parent],[],remote);
  source.branches[target]=source.advertised[target]=parent;
  data.heads[name]=counts.ahead?appendCommit(`Merge ${remote}/${target}`,[local,parent]):parent;
  if(counts.ahead) counts.ahead++;
  counts.behind=0;
  setCommitSelection();
  const result=counts.ahead?`Merge made by the 'ort' strategy. Integrated ${incoming} commit(s).`:`Fast-forward\n ${incoming} commit(s) integrated`;
  publish(command,result,`Pulled ${incoming} commit(s)`);
}

function updateSelectedBranch(ref) {
  if(p().native) {
    const remote=remoteBranch(ref);
    if(remote) {syncRemotes('fetch',remote.source.name);return;}
    if(ref==='head'||isCurrentBranchRef(ref)) {void nativeSync('pull');return;}
    const branch=ref.slice(6), upstream=repo().tracking[branch], target=branchPushRemote(branch)?.name;
    if(!target||!branch) {toast('Configure a remote to update this branch');return;}
    void performNative({kind:'updateBranch',branch,remote:target,upstream:upstream?.branch||branch},'Branch updated');return;
  }
  if(isCurrentBranchRef(ref)) {sync('pull');return;}
  const remote=remoteBranch(ref);
  if(remote) {syncRemotes('fetch',remote.source.name);return;}
  const name=ref.slice(6), data=repo(), counts=data.tracking[name];
  const source=counts?.remote?findRemote(counts.remote):findRemote('origin')||data.remotes[0];
  if(!source) {gitFailure('git fetch','No remote configured for '+name+'.');return;}
  const target=counts?.branch||name;
  const command=`git fetch ${gitPath(source.name)} ${gitPath(target+':'+name)}`;
  const incoming=source.advertised[target], local=data.heads[name];
  if(incoming===undefined) {gitFailure(command,`Remote branch '${source.name}/${target}' does not exist.`);return;}
  if(allWorktrees().some(tree=>tree.branch===name)) {gitFailure(command,`Branch '${name}' is checked out in a worktree.`);return;}
  if(incoming!==local&&!ancestry(rowsFor(p()),incoming).has(local)) {
    gitFailure(command,`Cannot fast-forward '${name}' to '${source.name}/${target}'.`);return;
  }
  source.branches[target]=data.heads[name]=incoming;
  if(counts) Object.assign(counts,{ahead:0,behind:0});
  publish(command,incoming===local?'Already up to date.':`Fast-forwarded '${name}' to '${source.name}/${target}'.`,`Updated ${name}`);
}

function branchUpdateTargets(refs) {
  const tracked=new Set();
  const actions=[];
  for(const ref of refs) {
    const remote=remoteBranch(ref);
    if(remote) {
      if(!tracked.has(remote.source.name)) actions.push({ref,action:{kind:'fetch',remote:remote.source.name,prune:false}});
      tracked.add(remote.source.name);
      continue;
    }
    const branch=ref.slice(6), upstream=repo().tracking[branch], source=branchPushRemote(branch);
    const target=upstream?.branch||branch, current=isCurrentBranchRef(ref);
    if(!source||(!upstream?.remote&&!Object.hasOwn(source.branches,target))||
      (!current&&allWorktrees().some(tree=>tree.branch===branch))) return [];
    const action=current?{kind:'pull',remote:source.name,branch:target}:
      {kind:'updateBranch',remote:source.name,branch,upstream:target};
    actions.push({ref,action});
  }
  return actions;
}

function updateBranchSelectionBatch() {
  const targets=branchUpdateTargets(state.selectedBranchRefs);
  if(!targets.length) return;
  if(p().native) {
    void performNative({kind:'branchBatch',actions:targets.map(({action})=>action)},'Selected branches updated');
  } else {
    for(const {ref} of targets) updateSelectedBranch(ref);
  }
}

function branchPushRemote(name) {
  const counts=repo().tracking[name];
  return findRemote(counts?.remote)||findRemote('origin')||repo().remotes[0];
}

let pushDraft;

function defaultPushTarget(branch,remote) {
  const tracking=repo().tracking[branch];
  return tracking?.remote===remote?tracking.branch||branch:branch;
}

function openBranchPush(branch) {
  const remote=branchPushRemote(branch)?.name;
  if(!branch||!Object.hasOwn(repo().heads,branch)) {toast('Select a local branch with commits to push.');return;}
  if(!remote) {toast('Configure a remote before pushing.');return;}
  pushDraft={project:p(),branch,remote,target:defaultPushTarget(branch,remote),setUpstream:!repo().tracking[branch]?.remote};
  renderPushDialog();
}

function renderPushDialog() {
  const draft=pushDraft;
  if(draft?.project!==p()) return;
  draft.force=null;
  const remotes=repo().remotes.map(({name})=>`<option value="${esc(name)}"${name===draft.remote?' selected':''}>${esc(name)}</option>`).join('');
  modal('Push Commits to '+draft.project.name,'up',`<form id="operation-form" data-operation="branch-push">
    <div class="push-destination">
      <div class="push-source" title="Source · ${esc(draft.branch)}">${icon('branch','sm')}<code class="ellipsis">${esc(draft.branch)}</code>${icon('right','sm')}</div>
      <label class="push-remote">${icon('cloud','sm')}<select aria-label="Remote" name="remote">${remotes}</select></label>
      <div class="push-target">
        <input aria-label="Target branch" name="target" type="text" value="${esc(draft.target)}" required autocomplete="off" placeholder="Target branch">
        <label id="push-existing-label" title="Choose an existing branch">${icon('chevron','sm')}<select aria-label="Existing branches" name="existingTarget"></select></label>
      </div>
      <button type="button" class="icon-btn" id="push-refresh" aria-label="Refresh preview from local refs" title="Refresh preview from local refs">${icon('refresh','sm')}</button>
    </div>
    <div id="push-preview" role="region" aria-label="Push preview"></div>
    <div class="form-error" role="status" id="operation-error"></div></form>`,
    `<label class="push-upstream" title="Run the local pre-push hook for this push"><input form="operation-form" type="checkbox" name="runHooks"${draft.skipHooks?'':' checked'}> Run Git hooks</label>
      <label class="push-upstream"><input form="operation-form" type="checkbox" name="setUpstream"${draft.setUpstream?' checked':''}> Set as upstream</label>
      <span class="spacer"></span>${btn('close-dialog','','Cancel')}<div class="push-split">
      <button type="submit" form="operation-form" class="btn primary" id="push-submit">Push</button>
      <details class="push-options"><summary class="btn primary" aria-label="Push options">${icon('chevron','sm')}</summary>
        <div class="push-options-menu">${btn('push-force-review','up','Force Push…')}<small id="push-force-note"></small></div>
      </details></div>`);
  const form=$('operation-form'), remote=form.elements.remote, target=form.elements.target;
  const picker=form.elements.existingTarget;
  function syncPicker(rebuild=false) {
    if(rebuild) {
      const names=Object.keys(findRemote(remote.value)?.branches||{});
      picker.innerHTML='<option value="">Choose an existing branch…</option>'+directoryOptions(names,esc);
      $('push-existing-label').hidden=!names.length;
    }
    picker.value=target.value.trim();
    if(picker.selectedIndex<0) picker.value='';
  }
  remote.addEventListener('change',()=>{
    if(target.value.trim()===defaultPushTarget(draft.branch,draft.remote)) target.value=defaultPushTarget(draft.branch,remote.value);
    draft.remote=remote.value;
    syncPicker(true);refreshPushPreview(form);
  });
  target.addEventListener('input',()=>{syncPicker();refreshPushPreview(form);});
  picker.addEventListener('change',()=>{
    if(picker.value) target.value=picker.value;
    refreshPushPreview(form);
  });
  $('push-refresh').addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    if(draft.project.native) await refreshNative(draft.project,true);
    if(!form.isConnected||draft!==pushDraft) return;
    button.disabled=false;
    syncPicker(true);refreshPushPreview(form);
  });
  syncPicker(true);refreshPushPreview(form);
}

function pushTargetTip(remote,target) {
  const model=p().native;
  if(model) {
    const branches=model.snapshot.remotes.find(source=>source.name===remote)?.branches;
    return branches&&Object.hasOwn(branches,target)?branches[target]:undefined;
  }
  return branchTip(remoteRef(remote,target));
}

function pushParameters(form) {
  const draft=pushDraft;
  if(draft?.project!==p()) return;
  const {branch}=draft, remote=form.elements.remote.value, target=form.elements.target.value.trim();
  const sourceTip=branchTip('local:'+branch);
  if(!sourceTip||!findRemote(remote)||target==='HEAD'||!validBranch(target)) return;
  return {branch,remote,target,sourceTip,setUpstream:form.elements.setUpstream.checked,skipHooks:!form.elements.runHooks.checked};
}

function refreshPushPreview(form) {
  const draft=pushDraft, destination=pushParameters(form);
  const preview=$('push-preview'), forceButton=$('dialog').querySelector('[data-action=push-force-review]');
  $('operation-error').textContent='';
  const submit=$('push-submit');
  submit.disabled=!destination;
  submit.textContent='Push';
  const lease=destination&&pushTargetTip(destination.remote,destination.target);
  const review=destination&&{...destination,lease};
  draft.review=review;
  forceButton.disabled=!lease;
  $('push-force-note').textContent=lease?'Uses the reviewed remote tip as a lease.':'Fetch the target branch before forcing a push.';
  if(!destination) {preview.textContent='Choose a remote and enter a valid branch name.';return;}
  if(!lease) {
    preview.textContent='No local tracking reference for this target. Fetch to compare an existing branch, or push to create a new branch.';
    return;
  }
  const current=()=>pushDraft===draft&&p()===draft.project&&draft.review===review&&form.isConnected&&$('dialog').open;
  const compare=draft.project.native?view=>workspaceTool(draft.project.id,{
    op:'compareBranches',before:lease,after:destination.sourceTip,view
  }):samplePushComparison(destination);
  renderPushPreview(preview,review,{compare,current,submit,icon,esc,counts,groupedPaths,unifiedPatch});
}

function samplePushComparison({branch,remote,target}) {
  const rows=rowsFor(p()), before=findRemote(remote).branches[target], after=repo().heads[branch];
  const local=ancestry(rows,after), other=ancestry(rows,before);
  const entries=revisionChanges(before,after);
  return async view=>{
    if(view.kind==='files') return entries.map(entry=>[...entry.item,...lineTotals(entry)]);
    if(view.kind==='file') return entries.find(entry=>entry.item[1]===view.path);
    return [[other,local],[local,other]].map(([include,exclude])=>{
      const commits=[...include].filter(index=>!exclude.has(index)).map(index=>rows[index])
        .sort(dateOrder).map(row=>[row.hash,row.message]);
      return {total:commits.length,commits};
    });
  };
}

function matchesPushReview(destination,review) {
  return destination&&review&&destination.remote===review.remote&&destination.target===review.target&&
    destination.sourceTip===review.sourceTip&&pushTargetTip(review.remote,review.target)===review.lease;
}

function openForcePushReview() {
  const form=$('operation-form'), destination=pushParameters(form), review=pushDraft?.review;
  if(!review?.lease||!matchesPushReview(destination,review)) {
    $('operation-error').textContent='The push target changed. Review the branch and try again.';return;
  }
  Object.assign(pushDraft,{remote:destination.remote,target:destination.target,setUpstream:destination.setUpstream,skipHooks:destination.skipHooks,
    force:{...destination,lease:review.lease}});
  modal('Force Push','up',`<form id="operation-form" data-operation="branch-force-push">
    <p><code>${esc(destination.branch)}</code> → <code>${esc(destination.remote+'/'+destination.target)}</code></p>
    ${destination.skipHooks?'<p class="behind">The local pre-push hook will be skipped for this push.</p>':''}
    <p>Expected remote tip <code>${esc(review.lease.slice(0,12))}</code></p>
    <p>This can replace commits on the remote branch. Git will reject the push if the remote tip changed.</p>
    <div class="form-error" id="operation-error" role="status"></div></form>`,
    `${btn('push-back','','Back')}<button type="submit" form="operation-form" class="btn primary">Force Push</button>`);
  $('dialog').querySelector('[data-action=push-back]').focus();
}

function submitPush(form,forced,error) {
  const draft=pushDraft;
  const request=forced?draft?.force:pushParameters(form);
  if(!request||draft?.project!==p()) {error.textContent='Choose a valid source and destination.';return;}
  const {branch,remote,target,sourceTip,lease}=request;
  if(!findRemote(remote)||branchTip('local:'+branch)!==sourceTip||(forced?pushTargetTip(remote,target)!==lease:!matchesPushReview(request,draft.review))) {
    error.textContent='The source branch or reviewed remote tip changed. Review the push again.';return;
  }
  pushDraft=null;
  closeDialog();
  pushBranch(request);
}

function pushBranch(request) {
  if(p().native) {
    void performNative({kind:'push',...request},request.lease?'Force push complete':'Push complete');
    return;
  }
  pushSampleBranch(request);
}

function pushSampleBranch({branch:name,remote:remoteName,target,setUpstream,lease,skipHooks}) {
  const data=repo(), local=data.heads[name], source=findRemote(remoteName);
  const flag=lease?` --force-with-lease=refs/heads/${target}:${lease}`:'';
  const command=`git push${flag}${skipHooks?' --no-verify':''}${setUpstream?' --set-upstream':''} ${gitPath(source.name)} ${gitPath(name+':'+target)}`;
  const remote=source.advertised[target], rows=rowsFor(p());
  const reachable=ancestry(rows,local), upstream=ancestry(rows,remote);
  if(lease&&rows[remote]?.hash!==lease) {gitFailure(command,'The remote branch changed. Fetch and review it again.');return;}
  if(!lease&&remote!==undefined&&!reachable.has(remote)) {
    gitFailure(command,`Cannot push '${name}': '${source.name}/${target}' ${upstream.has(local)?'is ahead':'has diverged'}.`);return;
  }
  const ahead=[...reachable].filter(index=>!upstream.has(index)).length;
  source.branches[target]=source.advertised[target]=local;
  const tracking=data.tracking[name];
  if(setUpstream||(tracking?.remote===source.name&&tracking.branch===target)) {
    data.tracking[name]={remote:source.name,branch:target,ahead:0,behind:0};
  }
  const changed=remote!==local;
  publish(command,changed?`To ${source.url}\n   ${name} → ${target}\n   ${ahead} commit(s) pushed`:'Everything up-to-date',
    changed?`Pushed ${name} to ${source.name}/${target}`:'Everything up to date');
}

function stage(shouldStage, scope, hunkIndex) {
  if(p().native) {void nativeStage(shouldStage,scope,hunkIndex);return;}
  const focusFile=document.activeElement.classList.contains('file-row');
  const entry=selectedEntry();
  const files=scope==='all'?repo().changes:repo().changes.filter(change=>change.item[1]===entry?.item[1]);
  const changed=files.filter(change=>change.hunks.some((hunk,index)=>
    (scope!=='hunk'||index===hunkIndex)&&hunk.staged!==shouldStage));
  if(!changed.length) return;
  for(const change of changed) for(const [index,hunk] of change.hunks.entries()) {
    if(scope!=='hunk'||index===hunkIndex) hunk.staged=shouldStage;
  }
  if(entry&&(scope==='file'||scope==='all')) {state.file=entry.item[1];state.changeSide=shouldStage?'index':'working';}
  const target=scope==='all'?'.':gitPath(entry.item[1]);
  const command=(shouldStage?'git add':'git reset')+(scope==='hunk'?' -p':'')+' -- '+target;
  const message=scope==='hunk'?(shouldStage?'Staged hunk':'Unstaged hunk'):
    `${shouldStage?'Staged':'Unstaged'} ${changed.length} ${changed.length===1?'file':'files'}`;
  publish(command,message+(scope==='hunk'?' · '+entry.item[1]:''),message);
  if(focusFile) $('workspace').querySelector('.file-row.selected')?.focus({preventScroll:true});
}

function discardChange(path) {
  if(p().native) {
    const change=p().native.snapshot.changes.find(item=>item.path===path);
    if(change) void performNative({kind:'discard',path,untracked:change.working==='A'&&change.index===null},'Discarded unstaged changes');
    return;
  }
  const change=repo().changes.find(item=>item.item[1]===path);
  if(!change) return;
  change.hunks=change.hunks.filter(hunk=>hunk.staged);
  repo().changes=repo().changes.filter(item=>item.hunks.length);
  publish('git restore -- '+gitPath(path),`Restored working tree for ${path}`,'Discarded unstaged changes');
}

function removeStagedChanges() {
  for(const change of repo().changes) change.hunks=change.hunks.filter(hunk=>!hunk.staged);
  repo().changes=repo().changes.filter(change=>change.hunks.length);
}

function createCommit() {
  if(p().native) {
    const message=state.message.trim();
    if(!message) {toast('Enter a commit message');$('commit-message')?.focus();return;}
    if(!stagedFiles().length) {toast('Stage a file or hunk first');return;}
    void performNative({kind:'commit',message},'Committed staged changes',project=>{
      const view=p()===project?state:projectViews.get(project.id);
      if(view&&view.message.trim()===message) view.message='';
    });
    return;
  }
  const focusMessage=document.activeElement.id==='commit-message';
  const message=state.message.trim();
  if(!message) {toast('Enter a commit message');$('commit-message')?.focus();return;}
  const files=stagedFiles().map(change=>({...change,hunks:change.hunks.filter(hunk=>hunk.staged)}));
  if(!files.length) {toast('Stage a file or hunk first');return;}
  const headline=message.split(/\r?\n/)[0].trim();
  setHead(appendCommit(message,[headIndex()],files));
  const row=rowsFor(p())[headIndex()];
  if(!detached()) (repo().tracking[repo().branch]??={ahead:0,behind:0}).ahead++;
  removeStagedChanges();
  setCommitSelection(row.hash);state.message='';
  publish('git commit -m '+quoted(message),`[${branchName()} ${row.hash}] ${headline}\n ${files.length} file(s) changed`,`Committed ${row.hash}`);
  if(focusMessage) $('commit-message')?.focus({preventScroll:true});
}

function branchUpstream() {
  const {branch,tracking}=repo();
  const counts=tracking[branch];
  const source=findRemote(counts?.remote)||findRemote('origin')||repo().remotes[0];
  const target=counts?.branch||branch;
  return {source,target,index:source?.branches[target]};
}

function refreshAhead(delta=1,refreshBehind=false) {
  if(detached()) return;
  const data=repo(), branch=branchName();
  const counts=data.tracking[branch]??={ahead:0,behind:0};
  const {index}=branchUpstream();
  const base=index??counts.base;
  if(base===undefined) {
    counts.ahead=Math.max(0,counts.ahead+delta);
    return;
  }
  const rows=rowsFor(p()), local=ancestry(rows,headIndex()), upstream=ancestry(rows,base);
  counts.ahead=[...local].filter(index=>!upstream.has(index)).length;
  if(refreshBehind) counts.behind=index===undefined?0:[...upstream].filter(index=>!local.has(index)).length;
}

function integrate(kind,target,other=repo().heads[target]) {
  if(p().native) {
    const oid=rowsFor(p())[other]?.oid;
    if(oid) void performNative({kind,oid},kind==='merge'?'Merge complete':'Rebase complete');
    return;
  }
  const branch=branchName();
  const rows=rowsFor(p()), local=headIndex();
  const command='git '+kind+' '+gitPath(target);
  if(kind==='rebase'&&detached()) {gitFailure(command,'Check out a branch before rebasing.');return;}
  if(other===undefined) {gitFailure(command,'Unknown target: '+target);return;}
  const reachable=ancestry(rows,local), upstream=ancestry(rows,other);
  if(reachable.has(other)) {publish(command,'Already up to date.','Already up to date');return;}
  if(kind==='rebase'&&repo().changes.length) {gitFailure(command,'Commit or stash your changes before rebasing.');return;}
  if(upstream.has(local)) setHead(other);
  else if(kind==='merge') setHead(appendCommit(`Merge branch '${target}'`,[local,other]));
  else {
    const stack=[];
    for(let index=local;index!==undefined&&!upstream.has(index);index=rows[index].parents[0]) stack.push(rows[index]);
    setHead(stack.reverse().reduce((parent,row)=>appendCommit(commitMessage(row),[parent],commitEntries(row),row.author),other));
  }
  refreshAhead();
  setCommitSelection();
  publish(command,kind==='merge'?'Merge complete.':`Successfully rebased refs/heads/${branch}.`,
    kind==='merge'?`Merged ${target}`:`Rebased onto ${target}`);
}

function checkoutAndRebase(ref) {
  const base=headIndex(), old=detached()?rowsFor(p())[base].hash:branchName();
  const name=remoteBranch(ref)?.name||filterLabel('branch',ref);
  const start=repo().heads[name]??refIndex(ref);
  if(start!==undefined&&repo().changes.length&&!ancestry(rowsFor(p()),start).has(base)) {
    gitFailure('git rebase '+gitPath(old),'Commit or stash your changes before rebasing.');return;
  }
  if(checkout(ref)) integrate('rebase',old,base);
}

const groupedPaths=(items,pathFor,leaf,totalsFor)=>directorySections(
  items,pathFor,leaf,esc,icon('folder','sm'),directoryButtons,
  totalsFor?{read:totalsFor,render:lineCountStats}:undefined);
const comparisonFiles=(items,pathFor,details=()=> '')=>`<div class="comparison-list">
  ${groupedPaths(items,pathFor,(item,name)=>`<div class="comparison-entry"><code title="${esc(pathFor(item))}">${esc(name)}</code>${details(item)}</div>`)}
</div>`;

function compareBranch(ref,working=false) {
  const target=refIndex(ref);
  if(target===undefined) return;
  const name=filterLabel('branch',ref), current=branchName(), rows=rowsFor(p());
  const local=ancestry(rows,headIndex()), other=ancestry(rows,target);
  const only=(left,right)=>[...left].filter(index=>!right.has(index)).map(index=>rows[index]).sort(dateOrder);
  const localOnly=only(local,other), targetOnly=only(other,local);
  const revisions=(branch,items)=>`<section class="comparison-group"><h3>Only in ${esc(branch)} (${items.length})</h3>
    ${items.length?`<ul class="comparison-list">${items.map(row=>`<li><code>${esc(row.hash)}</code>${esc(row.message)}</li>`).join('')}</ul>`:'<p>No unique commits.</p>'}</section>`;
  let content=`<p><strong>${esc(name)}</strong> <code>${rows[target].hash}</code> · HEAD <strong>${esc(current)}</strong> <code>${rows[headIndex()].hash}</code></p>`;
  let foot='';
  if(working) {
    const committedPaths=[...new Set([...localOnly,...targetOnly].flatMap(row=>row.files.map(item=>item[1])))].sort();
    const changes=changeEntries();
    content+=`<section class="comparison-group"><h3>Files touched by branch differences (${committedPaths.length})</h3>
      ${committedPaths.length?comparisonFiles(committedPaths,path=>path):'<p>No files touched by unique commits.</p>'}
      <h3>Working tree changes (${repo().changes.length} files)</h3>
      ${changes.length?comparisonFiles(changes,entry=>entry.item[1],entry=>
        `<small>${entry.side==='index'?'Staged':'Unstaged'}</small>${counts(...lineTotals(entry))}`):'<p>Working tree is clean.</p>'}</section>`;
    if(changes.length) foot=btn('open-working-changes','diff','View Working Tree Diff');
  } else {
    content+=revisions(name,targetOnly)+revisions(current,localOnly);
  }
  modal(working?'Diff with Working Tree':'Compare branches','diff',content,foot);
}

let branchComparison;
async function compareSelectedBranches(showFiles) {
  if(state.selectedBranchRefs.length!==2) return;
  const [left,right]=state.selectedBranchRefs;
  const before=branchTip(left), after=branchTip(right);
  if(!before||!after) return;
  const project=p(), names=[left,right].map(ref=>filterLabel('branch',ref));
  const title=showFiles?'Show Files Diff':'Compare Branches';
  modal(title,'diff',`<p><code>${esc(names[0])}</code> → <code>${esc(names[1])}</code></p>
    <div id="branch-comparison" role="region" aria-label="${title}"><p role="status">Loading comparison…</p></div>`);
  const root=$('branch-comparison');
  const result={project,root,before,after,selection:0};
  branchComparison=result;
  function current() {return branchComparison===result&&p()===project&&root.isConnected&&$('dialog').open;}
  try {
    const request=view=>workspaceTool(project.id,{op:'compareBranches',before,after,view});
    if(showFiles) {
      const sample=project.native?null:revisionChanges(refIndex(left),refIndex(right));
      const files=sample?sample.map(entry=>[...entry.item,...lineTotals(entry)]):
        await request({kind:'files'});
      if(!current()) return;
      if(!files.length) {root.innerHTML='<p>No file differences.</p>';return;}
      result.files=files;
      result.patch=sample?index=>sample[index]:index=>request({kind:'file',path:files[index][1]});
      root.innerHTML=`<div class="branch-file-comparison"><div class="files branch-comparison-files" aria-label="Changed files">
        ${groupedPaths(files.map((item,index)=>({item,index})),row=>row.item[1],({item:[kind,path,added,removed],index},name)=>
          `<button type="button" class="file-row" data-action="branch-compare-file:${index}" aria-pressed="false" title="${esc(path)}"
            aria-label="${esc(path)}"><span class="status-letter">${esc(kind)}</span><code class="ellipsis">${esc(name)}</code>
            ${counts(added,removed)}</button>`,({item:[,,added,removed]})=>[added,removed])}</div>
        <pre class="revision-preview" id="branch-comparison-patch" tabindex="0" aria-label="File diff"></pre></div>`;
      void showBranchComparisonFile(0);
      return;
    }
    const rows=project.native?null:rowsFor(project);
    const history=rows?[[left,right],[right,left]].map(([own,other])=>{
      const excluded=ancestry(rows,refIndex(other));
      const commits=[...ancestry(rows,refIndex(own))].filter(index=>!excluded.has(index))
        .map(index=>rows[index]).sort(dateOrder).map(row=>[row.hash,row.message]);
      return {total:commits.length,commits};
    }):await request({kind:'history'});
    if(!current()) return;
    root.innerHTML=history.map(({total,commits},index)=>`<section class="comparison-group">
      <h3>Only in ${esc(names[index])} (${total})</h3>
      ${total>commits.length?`<p>Showing the latest ${commits.length} commits.</p>`:''}
      ${commits.length?`<ul class="comparison-list">${commits.map(([oid,message])=>
        `<li><code title="${esc(oid)}">${esc(oid.slice(0,8))}</code>${esc(message)}</li>`).join('')}</ul>`:
        '<p>No unique commits.</p>'}</section>`).join('');
  } catch(error) {
    if(current()) root.textContent=String(error);
  }
}

async function showBranchComparisonFile(index) {
  const result=branchComparison, panel=$('branch-comparison-patch');
  if(!panel||!result?.files?.[index]||p()!==result.project) return;
  const selection=++result.selection;
  for(const button of result.root.querySelectorAll('[data-action^="branch-compare-file:"]')) {
    const active=button.dataset.action==='branch-compare-file:'+index;
    button.classList.toggle('selected',active);
    button.setAttribute('aria-pressed',active);
  }
  const current=()=>branchComparison===result&&result.selection===selection&&panel.isConnected&&$('dialog').open;
  panel.textContent='Loading Diff…';
  try {
    const entry=await result.patch(index);
    if(current()) {
      panel.textContent=entry?.hunks.some(hunk=>hunk.lines.length)?unifiedPatch([entry]):'No textual changes.';
      panel.scrollTo(0,0);
    }
  } catch(error) {
    if(current()) panel.textContent=String(error);
  }
}

function reverseHunk(lines) {
  const reversed=[];
  let additions=[];
  for(const [before,after,kind,content] of lines) {
    if(kind==='-') additions.push([after,before,'+',content]);
    else if(kind==='+') reversed.push([after,before,'-',content]);
    else {reversed.push(...additions,[after,before,kind,content]);additions=[];}
  }
  return reversed.concat(additions);
}

const reverseEntries=entries=>entries.map(({item:[status,path],hunks})=>({
  item:[status==='A'?'D':status==='D'?'A':status,path],
  hunks:hunks.map(({lines})=>({lines:reverseHunk(lines)}))
}));

function combineChanges(entries, keepRepeated=false) {
  const changes=new Map();
  for(const {item,hunks,revision} of entries) {
    const [status,path]=item;
    const change=changes.get(path)||{item:[status,path],hunks:[]};
    if(status==='D') change.item[0]='D';
    else if(change.item[0]==='D') change.item[0]='M';
    if(keepRepeated&&revision) {
      const totals=change.totals??=[0,0];
      totals[0]+=item[2];
      totals[1]+=item[3];
    }
    for(const hunk of hunks) {
      const staged=Boolean(hunk.staged);
      if(!keepRepeated) {
        const lines=JSON.stringify(hunk.lines);
        if(change.hunks.some(other=>other.staged===staged&&JSON.stringify(other.lines)===lines)) continue;
      }
      change.hunks.push({lines:hunk.lines,staged});
    }
    changes.set(path,change);
  }
  return [...changes.values()];
}

function revisionChanges(from,to) {
  const rows=rowsFor(p());
  const before=ancestry(rows,from), after=ancestry(rows,to);
  const ordered=topologicalOrder(rows);
  const undo=ordered.filter(row=>before.has(row.index)&&!after.has(row.index))
    .flatMap(row=>reverseEntries(commitEntries(row)));
  const apply=ordered.reverse().filter(row=>after.has(row.index)&&!before.has(row.index)).flatMap(commitEntries);
  return combineChanges([...undo,...apply]);
}

const resetModes={
  soft:['Soft',"Files won't change, differences will be staged for commit"],
  mixed:['Mixed','Changes will be preserved in working tree, index reset'],
  hard:['Hard','All changes will be discarded'],
  keep:['Keep','Reset index and update working tree while keeping local changes']
};
const revisionLabel=row=>`${row.hash} · ${row.message}`;

function openReset(row) {
  const modes=Object.entries(resetModes).map(([value,[label,detail]])=>`<label>
    <input type="radio" name="mode" value="${value}"${value==='mixed'?' checked autofocus':''}>
    <strong>${label}</strong><small>${esc(detail)}</small></label>`).join('');
  operationDialog('reset-revision','Reset Current Branch to Here','undo',opValue('revision',row.hash)+
    `<fieldset class="reset-modes"><legend>Reset mode</legend>${modes}</fieldset>`,'Reset',revisionLabel(row));
}

function resetRevision(row,mode,undo=false) {
  const oldHead=headIndex();
  const command=undo?'git reset --soft HEAD~1':`git reset --${mode} ${row.hash}`;
  const local=repo().changes;
  const carry=mode==='hard'?[]:undo?commitEntries(rowsFor(p())[oldHead]):revisionChanges(row.index,oldHead);
  if(mode==='keep'&&carry.some(entry=>local.some(change=>change.item[1]===entry.item[1]))) {
    gitFailure(command,'Local changes would be overwritten by reset. Commit or stash them first.');return;
  }
  const preserveIndex=mode==='soft';
  repo().changes=mode==='hard'?[]:combineChanges([
    ...(mode==='keep'?[]:carry.map(entry=>({...entry,hunks:entry.hunks.map(hunk=>({...hunk,staged:preserveIndex&&!undo}))}))),
    ...local.map(entry=>({...entry,hunks:entry.hunks.map(hunk=>({...hunk,staged:preserveIndex&&hunk.staged}))}))
  ]);
  const rows=rowsFor(p()), before=ancestry(rows,oldHead), after=ancestry(rows,row.index);
  setHead(row.index);
  refreshAhead([...after].filter(index=>!before.has(index)).length-[...before].filter(index=>!after.has(index)).length,true);
  setCommitSelection(row.hash);
  Object.assign(state,{branch:'all',q:'',author:'',date:'',path:''});
  if(row.parents.length>1) state.logOptions.filters.noMerges=false;
  publish(command,`HEAD is now at ${row.hash} ${row.message}`,undo?'Undid commit '+rows[oldHead].hash:`Reset ${branchName()} to ${row.hash}`);
}

function applyCommits(kind,rows) {
  if(p().native) {
    if(!rows[0]) return;
    void performNative(kind==='cherry-pick'?{kind:'cherryPick',oids:rows.map(row=>row.oid)}:{kind:'revert',oid:rows[0].oid},
      kind==='cherry-pick'?'Cherry-pick complete':'Revert complete');
    return;
  }
  const revert=kind==='revert', commands=[], results=[];
  for(const row of rows) {
    const entries=commitEntries(row);
    commands.push('git '+kind+(row.parents.length>1?' -m 1':'')+' '+row.hash);
    const message=revert?`Revert "${row.message}"\n\nThis reverts commit ${row.hash}.`:commitMessage(row);
    setHead(appendCommit(message,[headIndex()],revert?reverseEntries(entries):entries,revert?'You':row.author));
    const created=rowsFor(p())[headIndex()];
    results.push(`[${branchName()} ${created.hash}] ${created.message}`);
  }
  refreshAhead(rows.length);
  setCommitSelection(rowsFor(p())[headIndex()].hash);
  state.branch='all';
  const label=rows.length===1?rows[0].hash:`${rows.length} commits`;
  publish(commands.join('\n'),results.join('\n'),(revert?'Reverted ':'Cherry-picked ')+label);
}

function interactiveRebasePlan(hash) {
  if(detached()) return;
  const rows=rowsFor(p()), stack=[];
  for(let index=headIndex();index!==undefined;index=rows[index].parents[0]) {
    const row=rows[index];
    stack.push(row);
    if(row.hash===hash) {
      const base=row.parents[0];
      const command='git rebase -i --rebase-merges '+(base===undefined?'--root':rows[base].hash);
      return {base,command,rows:stack.reverse()};
    }
  }
}

function openInteractiveRebase(hash) {
  const plan=interactiveRebasePlan(hash);
  if(!plan) {toast('Select a commit in the current branch’s first-parent history');return;}
  const fields=plan.rows.map(row=>`<div class="rebase-row"><code>${row.hash}</code>
    <textarea name="message-${row.index}" aria-label="Message for ${row.hash}" rows="2">${esc(commitMessage(row))}</textarea>
    <label><input type="checkbox" name="drop-${row.index}" aria-label="Drop ${row.hash}"> Drop</label></div>`).join('');
  operationDialog('rebase-interactive','Interactive rebase','history',fields+`<input type="hidden" name="revision" value="${hash}">`,
    'Rebase','Edit commit messages or mark commits to drop on '+branchName()+'.');
}

function replayCommits({base,rows},edits) {
  const rewritten=new Map();
  let parent=base;
  for(const row of rows) {
    const edit=edits.get(row.index);
    if(!edit?.drop) {
      const message=edit?.message??commitMessage(row);
      const parents=[...new Set([parent,...(edit?.mergeParents??row.parents.slice(1))
        .map(index=>rewritten.has(index)?rewritten.get(index):index)])]
        .filter(index=>index!==undefined);
      const unchanged=!edit?.entries&&message===commitMessage(row)&&parents.length===row.parents.length&&parents.every((index,i)=>index===row.parents[i]);
      parent=unchanged?row.index:appendCommit(message,parents,edit?.entries??commitEntries(row),row.author);
    }
    rewritten.set(row.index,parent);
  }
  setHead(parent);
  refreshAhead(-[...edits.values()].filter(edit=>edit.drop).length);
  setCommitSelection();state.branch='all';
  return rewritten;
}

function commitActions(row) {
  const rows=rowsFor(p()), head=headIndex(), current=ancestry(rows,head,true);
  const rewrite=!detached()&&current.has(row.index);
  const reachable=logAncestry(rows);
  const children=rows.filter(candidate=>candidate.parents.includes(row.index)&&reachable.has(candidate.index));
  children.sort((a,b)=>Number(current.has(b.index))-Number(current.has(a.index))||dateOrder(b,a));
  return {rewrite,undo:!detached()&&head===row.index&&row.parents.length>0,
    parent:rows[row.parents[0]],child:children[0],push:canPushRevision(row,rows),diff:row.files.length>0};
}

function batchHistoryPlan(rows) {
  if(rows.length<2) return;
  const plan=interactiveRebasePlan(rows[0].hash);
  if(!plan) return;
  const selected=new Set(rows.map(row=>row.index));
  if(!rows.every(row=>plan.rows.some(candidate=>candidate.index===row.index))) return;
  const contiguous=plan.rows.slice(0,rows.length).every(row=>selected.has(row.index));
  return {plan,drop:rows.every(row=>row.parents.length>0),squash:contiguous&&rows.every(row=>row.parents.length<2)};
}

function openBatchHistory(id,rows) {
  const history=batchHistoryPlan(rows), squash=id==='squash-selected';
  if(!(squash?history?.squash:history?.drop)) return;
  const revisions=opValue('hashes',rows.map(row=>row.hash).join(' '));
  const message=squash?`<label class="dialog-label">Commit message
    <textarea name="message" rows="6" required>${esc(rows.map(commitMessage).join('\n\n'))}</textarea></label>`:'';
  operationDialog(id,squash?'Squash Commits':'Drop Commits',squash?'history':'undo',revisions+message,
    squash?'Squash':'Drop',`${rows.length} commits on ${branchName()} · ${rows.map(row=>row.hash).join(' · ')}`);
}

function rewriteSelectedCommits(id,values,error) {
  const hashes=values.hashes.split(' '), selected=topologicalOrder(rowsFor(p())).filter(row=>hashes.includes(row.hash)).reverse();
  const history=batchHistoryPlan(selected), squash=id==='squash-selected';
  if(selected.length!==hashes.length||!(squash?history?.squash:history?.drop)) {
    error.textContent='The selection is no longer available for this operation.';return;
  }
  if(squash&&!values.message) {error.textContent='Enter a commit message.';return;}
  const {plan}=history, edits=new Map(selected.map(row=>[row.index,{drop:true}]));
  const first=selected[0].index;
  if(squash) edits.set(first,{message:values.message,entries:selectedCommitEntries(selected,true)});
  closeDialog();
  const rewritten=replayCommits(plan,edits);
  const rows=rowsFor(p());
  setCommitSelection(rows[squash?rewritten.get(first):headIndex()].hash);
  const result=squash?`squash ${hashes.join(' ')} → ${revisionLabel(rows[rewritten.get(first)])}`:
    selected.map(row=>`drop ${row.hash} ${row.message}`).join('\n');
  publish(plan.command,result,squash?`Squashed ${selected.length} commits`:`Dropped ${selected.length} commits`);
}

function compareSelectedCommits(rows) {
  if(rows.length!==2) return;
  const [before,after]=rows, files=revisionChanges(before.index,after.index);
  modal('Compare Selected Commits','diff',`<p>${esc(revisionLabel(before))} → ${esc(revisionLabel(after))}</p>
    ${files.length?comparisonFiles(files,entry=>entry.item[1],entry=>counts(...lineTotals(entry))):'<p>No file differences.</p>'}`);
}

function canPushRevision(row,rows=rowsFor(p())) {
  if(detached()||!tracking().ahead||!ancestry(rows,headIndex()).has(row.index)) return false;
  const {source,index}=branchUpstream();
  const counts=tracking();
  const baseline=index??counts.base??[...ancestry(rows,headIndex(),true)][counts.ahead];
  return Boolean(source)&&!ancestry(rows,baseline).has(row.index);
}

function pushRevision(row) {
  const {source,target,index}=branchUpstream(), rows=rowsFor(p());
  const command=`git push ${gitPath(source.name)} ${gitPath(`${row.hash}:refs/heads/${target}`)}`;
  const reachable=ancestry(rows,row.index);
  if(index!==undefined&&!reachable.has(index)) {gitFailure(command,'Remote branch has diverged. Pull before pushing.');return;}
  source.branches[target]=source.advertised[target]=row.index;
  Object.assign(repo().tracking[repo().branch],{remote:source.name,branch:target});
  refreshAhead(0,true);
  publish(command,`To ${source.url}\n   ${row.hash} → ${target}`,`Pushed through ${row.hash}`);
}

function commitHistoryEdit(id,row,message) {
  const squash=id==='squash-commit', drop=id==='drop-commit';
  const rows=rowsFor(p()), first=squash?rows[row.parents[0]]:row;
  const plan=interactiveRebasePlan(first.hash), edits=new Map();
  if(drop||squash) edits.set(row.index,{drop:true});
  if(squash) edits.set(first.index,{message,entries:combineChanges([...commitEntries(first),...commitEntries(row)]),
    mergeParents:[...first.parents.slice(1),...row.parents.slice(1)]});
  if(!drop&&!squash) edits.set(row.index,{message});
  const amend=id==='edit-commit-message'&&row.index===headIndex();
  const command=amend?'git commit --amend -m '+quoted(message):plan.command;
  const rewritten=replayCommits(plan,edits);
  const selected=rowsFor(p())[rewritten.get(row.index)];
  setCommitSelection(selected.hash);
  if(selected.parents.length>1) state.logOptions.filters.noMerges=false;
  const action=drop?'drop':squash?'squash':amend?'amend':'reword';
  const result=drop?`drop ${row.hash} ${row.message}`:`${action} ${row.hash} → ${revisionLabel(selected)}`;
  publish(command,result,drop?`Dropped ${row.hash}`:squash?`Squashed ${row.hash}`:'Updated commit message');
}

function createFixup(row,files) {
  const message=`fixup! ${row.message}`;
  const index=appendCommit(message,[headIndex()],files);
  setHead(index);
  refreshAhead();
  removeStagedChanges();
  setCommitSelection(rowsFor(p())[index].hash);
  state.branch='all';
  publish(`git commit --fixup=${row.hash}`,`[${branchName()} ${state.hash}] ${message}`,`Created fixup for ${row.hash}`);
}

function unifiedPatch(entries) {
  return entries.map(({item:[kind,path],hunks})=>{
    const from=gitPath('a/'+path), to=gitPath('b/'+path);
    const mode=kind==='A'?'new file mode 100644':kind==='D'?'deleted file mode 100644':'';
    const ranges=hunks.map(({lines})=>{
      const before=lines.map(line=>line[0]).filter(Boolean);
      const after=lines.map(line=>line[1]).filter(Boolean);
      return {lines,before:before.length,after:after.length,start:before[0]??(kind==='A'?0:after[0]-1)};
    }).sort((a,b)=>a.start-b.start);
    let offset=0;
    const body=ranges.flatMap(({lines,before,after,start})=>{
      const afterStart=start+offset+(before===0?1:after===0?-1:0);
      offset+=after-before;
      return [`@@ -${start},${before} +${afterStart},${after} @@`,...lines.map(line=>line[2]+line[3])];
    });
    return [`diff --git ${from} ${to}`,mode,`--- ${kind==='A'?'/dev/null':from}`,`+++ ${kind==='D'?'/dev/null':to}`,...body].filter(Boolean).join('\n');
  }).join('\n')+(entries.length?'\n':'');
}

function openCommitPatch(rows,entry) {
  const entries=(entry?[entry]:selectedCommitEntries(rows,true)).filter(file=>file.hunks.length);
  const patch=unifiedPatch(entries), hashes=rows.map(row=>row.hash).join(' ');
  const single=rows.length===1?rows[0]:null;
  const label=entry?entry.item[1]:single?revisionLabel(single):`${rows.length} commits · ${hashes}`;
  const command=single&&!entry?`git format-patch -1 ${single.hash}`:
    `git show --format= --patch ${hashes}${entry?' -- '+gitPath(entry.item[1]):''}`;
  record(command,patch?`${entries.length} file(s) in patch`:'No file changes.');
  patchPreview={name:label,base:rows[0].parents[0]??rows[0].index,files:entries};
  const preview=patch?`<label class="dialog-label">Unified patch
    <textarea id="commit-patch-text" class="mono" rows="12" wrap="off" readonly>${esc(patch)}</textarea></label>`:
    '<p>No file changes.</p>';
  modal('Create Patch','diff',`<p>${esc(label)}</p>${preview}`,
    patch?btn('copy-commit-patch','copy','Copy')+btn('save-commit-patch','shelf','Save to Shelf','primary'):'');
}

function saveCommitPatch() {
  if(!patchPreview?.files.length) return;
  const {name,base,files}=patchPreview;
  const entry={id:crypto.randomUUID?.()||String(Date.now()),name,branch:branchName(),base,
    date:new Date().toLocaleDateString('en-US',{month:'short',day:'numeric'}),files};
  repo().shelf.unshift(entry);
  state.storage='shelf';state.entry=entry.id;
  closeDialog();
  patchPreview=null;
  saveProjects();toast('Saved patch to Shelf');
}

function compareFileWithLocal(path,rows) {
  const row=[...rows].reverse().find(row=>row.files.some(item=>item[1]===path));
  const committed=revisionChanges(row.index,headIndex()).find(entry=>entry.item[1]===path);
  const local=changeEntries().filter(entry=>entry.item[1]===path);
  const groups=[...(committed?[['Committed',committed]]:[]),
    ...local.map(entry=>[entry.side==='index'?'Staged':'Unstaged',entry])];
  const summary=groups.map(([label,entry])=>`<li><strong>${label}</strong>${counts(...lineTotals(entry))}</li>`).join('');
  modal('Compare with Local','diff',`<p>${esc(path)} · ${row.hash} → Working tree</p>
    ${summary?`<ul class="comparison-list">${summary}</ul><pre class="revision-preview" tabindex="0"
      aria-label="File differences">${esc(unifiedPatch(combineChanges(groups.map(([,entry])=>entry))))}</pre>`:
      '<p>No differences.</p>'}`);
}

function revertSelectedFile(entry) {
  const [reverse]=reverseEntries([entry]);
  repo().changes=combineChanges([...repo().changes,reverse]);
  const path=entry.item[1];
  publish(`git apply --reverse --include=${gitPath(path)} -`,`Applied the reverse patch to '${path}' in the working tree.`,
    `Reverted selected changes in ${path}`);
}

function revisionFiles(row) {
  const rows=rowsFor(p()), history=ancestry(rows,row.index), files=new Map();
  for(const revision of topologicalOrder(rows).slice().reverse()) if(history.has(revision.index)) {
    for(const {item:[status,path],hunks} of commitEntries(revision)) {
      if(status==='D') {files.delete(path);continue;}
      const preview=files.get(path)||new Map();
      for(const {lines} of hunks) {
        for(const [before] of lines) if(before) preview.delete(before);
        for(const [,after,,text] of lines) if(after) preview.set(after,text);
      }
      files.set(path,preview);
    }
  }
  return files;
}

function revisionFilePreview(lines) {
  return [...lines.entries()].sort(([a],[b])=>a-b).map(([number,text])=>`${number}\t${text}`).join('\n');
}

function openRevisionFiles(row) {
  const files=revisionFiles(row), paths=[...files.keys()].sort();
  const content=paths.length?`<label class="dialog-label">File<select id="revision-file" data-revision="${row.hash}">
    ${directoryOptions(paths,esc,paths[0])}</select></label>
    <pre id="revision-preview" class="revision-preview" tabindex="0" aria-label="File preview">${esc(revisionFilePreview(files.get(paths[0])))}</pre>`:
    '<p>No files at this revision.</p>';
  modal('Show Repository at Revision','folder',`<p>${esc(revisionLabel(row))}</p>${content}`);
}

function compareRevision(row) {
  const committed=revisionChanges(row.index,headIndex());
  const summary=new Map(committed.map(entry=>[entry.item[1],[['Committed',entry]]]));
  for(const entry of changeEntries()) {
    const path=entry.item[1];
    const groups=summary.get(path)||[];
    groups.push([entry.side==='index'?'Staged':'Unstaged',entry]);
    summary.set(path,groups);
  }
  const items=[...summary].sort(([a],[b])=>a.localeCompare(b));
  modal('Compare with Local','diff',`<p>${esc(revisionLabel(row))} · ${summary.size} changed file(s)</p>
    ${items.length?comparisonFiles(items,([path])=>path,([,groups])=>groups.map(([label,entry])=>
      `<small>${label}</small>${counts(...lineTotals(entry))}`).join('')):'<p>No differences.</p>'}`);
}

function openCommitOperation(id,row) {
  const {parent,rewrite,undo,push}=commitActions(row);
  const revision=opValue('revision',row.hash), label=revisionLabel(row);
  const messageField=message=>`<label class="dialog-label">Commit message<textarea name="message" rows="6" required>${esc(message)}</textarea></label>`;
  switch(id) {
    case 'reset-revision':if(!detached()) openReset(row);return;
    case 'undo-commit':if(undo) operationDialog(id,'Undo Commit','undo',revision,'Undo',
      `${label} · Move HEAD to ${parent.hash} and keep the commit’s changes in the working tree.`);return;
    case 'edit-commit-message':if(rewrite) operationDialog(id,'Edit Commit Message','edit',revision+messageField(commitMessage(row)),'Save',label);return;
    case 'fixup-commit':if(rewrite) operationDialog(id,'Fixup','commit',revision,'Create Fixup',
      `${label} · Commit staged changes as “fixup! ${row.message}”.`);return;
    case 'squash-commit':if(rewrite&&parent) operationDialog(id,'Squash Into','history',
      revision+messageField(commitMessage(parent)+'\n\n'+commitMessage(row)),'Squash',`${label} → ${revisionLabel(parent)}`);return;
    case 'drop-commit':if(rewrite&&parent) operationDialog(id,'Drop Commit','undo',revision,'Drop',label);return;
    case 'push-revision':if(push) {
      const {source,target}=branchUpstream();
      operationDialog(id,'Push All up to Here','up',revision,'Push',`${label} → ${source.name}/${target}`);
    }return;
    case 'tag-new':operationDialog(id,'New Tag','tag',revision+textField('Tag name','name','v1.0.0'),'Create Tag',label);return;
  }
}

function createSaved(kind,name) {
  if(p().native) {if(kind==='stash') void performNative({kind:'stashSave',message:name},'Stash saved');return;}
  if(!repo().changes.length) {toast('No local changes to save');return;}
  const entry={id:crypto.randomUUID?.()||String(Date.now()),name,branch:branchName(),base:headIndex(),
    date:new Date().toLocaleDateString('en-US',{month:'short',day:'numeric'}),files:copySnapshot(repo().changes)};
  if(kind==='shelf') for(const entryFile of entry.files) for(const hunk of entryFile.hunks) hunk.staged=false;
  repo()[kind].unshift(entry);repo().changes=[];
  if(state.tab!=='stash') switchView('stash');
  state.storage=kind;state.entry=entry.id;state.file='';
  publish(kind==='stash'?'git stash push -m '+quoted(name):'git diff --binary',`Saved ${name} · ${entry.files.length} file(s)`,
    kind==='stash'?'Created stash':'Created shelf patch');
}

function applySaved(action, entry, name='') {
  if(p().native) {if(state.storage==='stash') void nativeStash(action,entry,name);return;}
  const stash=state.storage==='stash';
  const ref='stash@{'+storageItems().indexOf(entry)+'}';
  const restoreIndex=['apply','pop'].includes(action)&&entry.files.some(file=>file.hunks.some(hunk=>hunk.staged));
  const command=stash?'git stash '+action+' '+(restoreIndex?'--index ':'')+(name?gitPath(name)+' ':'')+ref:
    action==='apply'?'git apply '+gitPath(entry.name+'.patch'):`Shelf ${action} ${quoted(entry.name)}`;
  if(action==='drop'||action==='delete') repo()[state.storage]=storageItems().filter(item=>item!==entry);
  else if(action==='rename') entry.name=name;
  else {
    for(const saved of entry.files) {
      const existing=repo().changes.find(change=>change.item[1]===saved.item[1]);
      if(existing&&saved.hunks.some(hunk=>existing.hunks.some(other=>{
        const range=lines=>lines.map(line=>line[0]||line[1]);
        const a=range(hunk.lines),b=range(other.lines);
        return Math.min(...a)<=Math.max(...b)&&Math.min(...b)<=Math.max(...a);
      }))) {gitFailure(command,`Local changes overlap ${saved.item[1]}`);return;}
    }
    if(action==='branch') {
      if(Object.hasOwn(repo().heads,name)) {gitFailure(command,'Branch already exists: '+name);return;}
      const base=entry.base??repo().heads[entry.branch]??headIndex();
      repo().heads[name]=base;repo().branch=name;repo().detached=null;setCommitSelection();
      repo().tracking[name]={base,ahead:0,behind:0};
    }
    for(const saved of copySnapshot(entry.files)) {
      const existing=repo().changes.find(change=>change.item[1]===saved.item[1]);
      if(existing) existing.hunks.push(...saved.hunks);
      else repo().changes.push(saved);
    }
    if(action==='pop'||action==='branch') repo().stash=repo().stash.filter(item=>item!==entry);
  }
  state.file='';
  const message={apply:stash?'Applied stash':'Applied shelf patch',pop:'Restored and removed stash',
    branch:`Restored stash on ${name}`,drop:'Dropped stash',delete:'Deleted shelf patch',rename:'Renamed shelf patch'}[action];
  publish(command,message,message);
}

function refreshWorktreeList() {
  if (state.tab !== 'worktrees') return;
  const scroll = $('left-panel')?.querySelector('.side-body')?.scrollTop;
  renderWorkspace();
  if (scroll) $('left-panel').querySelector('.side-body').scrollTop = scroll;
}

function forgetRemovedWorktree(path) {
  for (const project of projects) {
    if (!project.native || !project.repo.worktrees.some(tree => tree.path === path)) continue;
    const remaining = project.repo.worktrees.filter(tree => tree.path !== path);
    project.native.snapshot.worktrees = remaining;
    project.repo.worktrees = remaining;
    const view = project === p() ? state : projectViews.get(project.id);
    if (view?.worktree === path) view.worktree = '';
  }
}

function removeNativeWorktree(origin, path) {
  if (removingWorktrees.has(path)) return;
  removingWorktrees.add(path);
  const model = origin.native;
  model.removals++;
  const session = nativeSessionFor(origin);
  const task = notifications.start('Remove worktree', origin.name, path, {queued:true, expand:true, origin:origin.id, sessionId:session?.id, inspect:true});
  refreshWorktreeList();

  function finish(error) {
    removingWorktrees.delete(path);
    model.removals--;
    const affected = p() === origin || allWorktrees().some(tree => tree.path === path);
    if (error) {
      task.fail(error);
    } else {
      task.complete();
      forgetRemovedWorktree(path);
    }
    record('git worktree remove -- ' + gitPath(path), error || 'Removed ' + path, error ? 1 : 0, session);
    if (affected) refreshWorktreeList();
    if (!model.removals && p() === origin) void refreshNative(origin);
  }

  void advanced.removeWorktree(origin, path, task.running).then(
    () => finish(''),
    error => finish(String(error) || 'Worktree removal failed'),
  );
}

function worktreeAction(action, values={}) {
  if(p().native) {
    if(action==='open') void openNative(currentWorktree().path);
    if(action==='remove') removeNativeWorktree(p(),currentWorktree().path);
    return;
  }
  const data=repo(), tree=currentWorktree();
  if(action==='open') {
    if(tree.current) {toast('This worktree is already open');return;}
    addProject(pathName(tree.path),tree.path,tree.branch);
    toast('Opened worktree project');
  } else if(action==='lock') {
    tree.locked=!tree.locked;
    const mode=tree.locked?'lock':'unlock';
    publish('git worktree '+mode+' '+gitPath(tree.path),`Worktree ${mode}ed`,`Worktree ${mode}ed`);
  } else if(action==='prune') {
    const before=data.worktrees.length;
    data.worktrees=data.worktrees.filter(item=>!item.missing||item.locked);
    const message=before===data.worktrees.length?'No stale worktrees':`Pruned ${before-data.worktrees.length} worktree(s)`;
    publish('git worktree prune',message,message);
  } else if(action==='remove') {
    const task=notifications.start('Remove worktree',p().name,tree.path,{expand:true,origin:p().id,inspect:true});
    const command='git worktree remove '+gitPath(tree.path);
    if(tree.locked) {
      const reason='Unlock this worktree before removing it.';
      task.fail(reason);
      record(command,reason,1);
      return;
    }
    data.worktrees=data.worktrees.filter(item=>item!==tree);state.worktree='';
    record(command,'Removed '+tree.path);
    task.complete();
    saveProjects();
    renderWorkspace();
  } else if(action==='add') {
    const {path,branch}=values;
    const command='git worktree add '+gitPath(path)+' '+gitPath(branch);
    if(allWorktrees().some(item=>item.path.toLowerCase()===path.toLowerCase()||item.branch===branch)) {
      gitFailure(command,'This path or branch is already in use.');return;
    }
    data.worktrees.push({path,branch,locked:false});
    state.worktree=path;
    publish(command,`Preparing worktree (checking out '${branch}')`,`Added ${pathName(path)}`);
  }
}

const sampleActions=new Set([
  'checkout-rebase','reset-revision','undo-commit','edit-commit-message',
  'fixup-commit','squash-commit','drop-commit','squash-selected','drop-selected','push-revision',
  'compare-file-local','compare-local-revision','compare-working','compare-selected','revert-file',
  'browse-revision',

]);
function popItem(id,label,glyph,disabled=false,shortcut='') {
  disabled||=Boolean(p()?.native&&sampleActions.has(id.split(':')[0]));
  return `<button type="button" class="pop-item" data-action="${esc(id)}"${shortcut?` aria-keyshortcuts="${shortcut}"`:''}${disabled?' disabled':''}>
    ${glyph?icon(glyph,'sm'):''}<span>${esc(label)}</span>${shortcut?`<kbd aria-hidden="true">${shortcut}</kbd>`:''}</button>`;
}

const popSeparator='<div class="pop-sep" role="separator"></div>';
const openDiffItem=['diff-window','Open diff in floating window','popout'];

function commitContextItems(row) {
  const {rewrite,undo,parent,child,push,diff}=commitActions(row);
  return [
    ['copy','Copy Revision Number','copy'],['copy-message','Copy Commit Message','copy'],
    ['create-commit-patch','Create Patch…','diff'],['cherry-pick','Cherry-Pick','commit'],null,
    ['checkout-revision','Checkout Revision','check'],['browse-revision','Show Repository at Revision','folder'],
    ['compare-local-revision','Compare with Local','diff'],['diff-window','Open Diff in Floating Window','popout',!diff],null,
    ['reset-revision','Reset Current Branch to Here…','undo',detached()],['revert','Revert Commit','undo'],
    ['undo-commit','Undo Commit…','undo',!undo],null,
    ['edit-commit-message','Edit Commit Message…','edit',!rewrite],['fixup-commit','Fixup…','commit',!rewrite],
    ['squash-commit','Squash Into…','history',!rewrite||!parent],['drop-commit','Drop Commit','close',!rewrite||!parent],
    ['rebase-interactive','Interactively Rebase from Here…','history',!rewrite],['push-revision','Push All up to Here…','up',!push],null,
    ['branch-new:'+row.hash,'New Branch…','branch'],['tag-new','New Tag…','tag'],null,
    ['commit:'+(child?.hash??''),'Go to Child Commit','down',!child],['commit:'+(parent?.hash??''),'Go to Parent Commit','up',!parent]
  ];
}

function multiCommitContextItems(rows) {
  const history=batchHistoryPlan(rows);
  return [
    ['copy-revisions','Copy Revision Numbers','copy'],['create-commit-patch','Create Patch…','diff'],
    ['cherry-pick','Cherry-Pick','commit'],null,
    ['compare-selected','Compare Selected Commits','compare',rows.length!==2],null,
    ['squash-selected','Squash Commits…','history',!history?.squash],
    ['drop-selected','Drop Commits','close',!history?.drop]
  ];
}

function branchContextItems(ref) {
  if(ref==='head'&&!detached()) ref='local:'+repo().branch;
  const current=branchName(), name=filterLabel('branch',ref);
  const remote=ref.startsWith('remote:'), local=ref.startsWith('local:');
  const filter=['branch:'+ref,`Filter Log by '${name}'`,'filter'];
  if(!local&&!remote) return [['checkout-picker','Checkout','check'],filter];
  const create=['branch-new:'+ref,`New Branch from '${name}'…`,'plus'];
  const rename=['branch-rename:'+name,'Rename…','edit',false,'F2'];
  const favorite=['branch-favorite:'+ref,favoriteActionLabel(branchTreeLayout().favoriteBranches.has(ref)),'star'];
  if(isCurrentBranchRef(ref)) return [create,filter,favorite,null,['pull','Pull','down'],['push','Push','up'],
    ['update-project','Update project','refresh'],null,rename,['rebase-head','Interactive Rebase from Here…','history']];
  if(local) return [
    ['checkout-ref:'+ref,'Checkout','check'],create,
    ['checkout-rebase:'+ref,`Checkout and Rebase onto '${current}'`,'history'],null,
    ['compare-branch:'+ref,`Compare with '${current}'`,'diff'],
    ['compare-working:'+ref,'Show Diff with Working Tree','diff'],null,
    ['rebase:'+ref,`Rebase '${current}' onto '${name}'`,'history'],
    ['merge:'+ref,`Merge '${name}' into '${current}'`,'branch'],null,
    ['branch-update:'+ref,'Update','down',!repo().remotes.length],
    ['branch-push:'+name,'Push…','up',!branchPushRemote(name)],null,
    rename,['branch-delete:'+ref,'Delete','close',!canDeleteBranch(ref),'Alt+Delete'],null,filter,favorite
  ];
  return [
    ['checkout-ref:'+ref,'Checkout','check'],create,
    ['checkout-rebase:'+ref,`Checkout and Rebase onto '${current}'`,'history'],null,
    ['compare-branch:'+ref,`Compare with '${current}'`,'diff'],filter,favorite,null,
    ['merge:'+ref,`Merge '${name}' into '${current}'`,'branch'],
    ['rebase:'+ref,`Rebase '${current}' onto '${name}'`,'history'],null,
    ['branch-delete:'+ref,'Delete','close',!canDeleteBranch(ref),'Alt+Delete']
  ];
}

function selectedBranchContextItems(refs) {
  return [
    ...(refs.length===2?[['branch-compare-selected','Compare Branches','compare'],
      ['branch-compare-files','Show Files Diff','diff'],null]:[]),
    ['branch-update-selected','Update Selected','branchUpdate',!branchUpdateTargets(refs).length],
    ['branch-delete-selected','Delete Branches','trash',!refs.some(canDeleteBranch),'Alt+Delete'],
  ];
}

function branchOptions() {
  const {groupBranches,showOnlyFavorites,collapsed}=branchTreeLayout();
  const toggle=(id,label,glyph,checked)=>`<button type="button" class="pop-item" data-action="${id}" role="menuitemcheckbox" aria-checked="${checked}">
    ${icon(glyph,'sm')}<span>${label}</span><span class="spacer"></span>
    <span class="menu-mark">${checked?icon('check','sm'):''}</span></button>`;
  const actions=branchGroupActions(), searching=Boolean(state.refQuery.trim());
  return toggle('branch-group','Group by directory','folder',groupBranches)+
    toggle('branch-favorites','Show only favorites','star',showOnlyFavorites)+popSeparator+
    popItem('branch-expand-all','Expand all','expandDirectories',searching||!actions.some(action=>collapsed.has(action)))+
    popItem('branch-collapse-all','Collapse all','collapseDirectories',searching||actions.every(action=>collapsed.has(action)))+
    popSeparator+popItem('remote-manage','Manage remotes…','cloud');
}

function showContextMenu(anchor, point) {
  const action=anchor.dataset.action;
  const split=action.indexOf(':');
  const key=action.slice(0,split), value=action.slice(split+1);
  let label, items;
  switch(key) {
    case 'commit':
      if(!state.selectedHashes.includes(value)) {
        selectCommit(value);
        anchor=$('log-rows').querySelector(`[data-action="${CSS.escape(action)}"]`);
      }
      label=state.selectedHashes.length>1?'Selected commits':'Commit';
      items=state.selectedHashes.length>1?multiCommitContextItems(selectedCommits()):commitContextItems(commit());
      break;
    case 'branch':
      if(!state.selectedBranchRefs.includes(value)) selectBranchNode(action);
      updateBranchSelection();
      label=state.selectedBranchRefs.length>1?'Selected branches':'Branch';
      items=state.selectedBranchRefs.length>1?selectedBranchContextItems(state.selectedBranchRefs):branchContextItems(value);
      break;
    case 'section':
      if(value!=='Remotes') return;
      selectBranchNode(action);
      updateBranchSelection();
      label='Remotes';
      items=[['remote-add','Add remote…','plus'],['remote-manage','Manage remotes…','cloud'],null,
        ['remote-fetch','Fetch all remotes','fetch'],['remote-prune','Prune stale remote branches','refresh']];
      break;
    case 'remote-source':
      selectBranchNode(action);
      updateBranchSelection();
      label='Remote';
      items=[['remote-fetch:'+value,'Fetch '+value,'fetch'],['remote-prune:'+value,'Prune '+value,'refresh'],null,
        ['remote-edit:'+value,'Edit remote…','edit'],['remote-remove:'+value,'Remove remote…','close'],
        ['remote-manage','Manage remotes…','cloud']];
      break;
    case 'file': {
      const colon=value.indexOf(':');
      const side=value.slice(0,colon), path=value.slice(colon+1), working=side==='working';
      if(!anchor.classList.contains('selected')) selectFile(side,path);
      label='File';
      if(state.tab==='log') {
        items=[['diff-window','Open Diff in Floating Window','popout'],['compare-file-local','Compare with Local','diff'],
          ['file-history','Show History for File','history'],
          ...(annotationTarget(selectedEntry())?[['annotate','Annotate','user']]:[]),
          null,['revert-file','Revert Selected Changes','undo'],
          ['create-file-patch','Create Patch…','diff'],['copy-path','Copy Path','copy']];
        break;
      }
      items=[...(state.tab==='changes'?[working?['stage-file','Stage file','plus']:['unstage-file','Unstage file','minus']]:[]),
        openDiffItem,['copy-path','Copy file path','copy'],
        ...(working?[null,['discard','Discard unstaged changes…','undo']]:[])];
      break;
    }
    case 'entry':
    case 'worktree':
      if(!anchor.classList.contains('selected')) {
        selectMaster(key,value,false);
        anchor=$('left-panel').querySelector('.master-row.selected');
      }
      label=key==='worktree'?'Worktree':state.storage==='stash'?'Stash':'Shelf';
      items=key==='worktree'?[
        ['worktree-folder:'+value,'Open in File Explorer','folder',!native.active||removingWorktrees.has(value)],
        ...worktreeActions(currentWorktree())
      ]:storageActions();
      break;
    case 'project': {
      const pinned=state.pin.has(value);
      label='Project';
      items=[...(value!==state.project?[['project:'+value,'Switch to project','folder']]:[]),
        ['open-in-explorer:'+value,'Open in File Explorer','folder',!native.active],
        ['pin:'+value,pinned?'Unpin project':'Pin project','star'],
        ...(state.openProjects.length>1?[['close-project:'+value,'Close project','close']]:[]),
        ['projects','Open another project…','plus']];
      break;
    }
  }
  if(items) openMenu(label,anchor,items.map(item=>item?popItem(...item):popSeparator).join(''),false,point);
}

function logMenuItem(id,{checked,radio=false}={}) {
  const mark=checked?icon('check','sm'):'';
  const role=checked===undefined?'menuitem':radio?'menuitemradio':'menuitemcheckbox';
  const [group,key]=id.split(':');
  return `<button type="button" class="pop-item" role="${role}" data-action="${id}"${checked===undefined?'':` aria-checked="${checked}"`}>
    <span class="menu-mark">${mark}</span><span>${esc(group==='column'?logColumnDefs[key].label:logLabels[key])}</span></button>`;
}
function logMenuContent(key) {
  const heading=label=>`<div class="pop-heading" role="presentation">${label}</div>`;
  const separator='<div class="pop-sep" role="separator"></div>';
  const options=state.logOptions;
  if(key==='log-graph') return [
    heading('Sort'),...['date','topo'].map(id=>logMenuItem(`graph:${id}`,{checked:options.sort===id,radio:true})),
    separator,heading('Options'),...Object.entries(options.filters).map(([id,checked])=>logMenuItem(`graph:${id}`,{checked})),
    separator,heading('Branch actions'),logMenuItem('graph:collapse'),logMenuItem('graph:expand')
  ].join('');
  return [
    heading('Columns'),...Object.entries(getColumnLayout().visible).map(([id,checked])=>logMenuItem(`column:${id}`,{checked})),
    separator,heading('Show'),...Object.entries(options.show).map(([id,checked])=>logMenuItem(`show:${id}`,{checked})),
    separator,heading('Highlight'),
    ...Object.entries(options.highlight).map(([id,checked])=>logMenuItem(`highlight:${id}`,{checked}))
  ].join('');
}
function openLogMenu(key) {
  closeDialog();
  const anchor=$('log').querySelector(`[data-action="${key}"]`);
  openMenu(key,anchor,logMenuContent(key));
}
function applyLogOption(type,key) {
  if(type==='column') {
    const visible=getColumnLayout().visible;
    visible[key]=!visible[key];
  } else chooseLogOption(state.logOptions,logPreferences().options,type,key);
  saveProjects(true);
  closeDialog();
  renderLogContents();
  const menu=$('popover');
  if(!activeMenu) return;
  menu.innerHTML=logMenuContent(activeMenu.key);
  menu.querySelector(`[data-action="${CSS.escape(`${type}:${key}`)}"]`)?.focus({preventScroll:true});
  positionMenu(activeMenu.anchor);
}

function recentProjectOptions() {
  const ordered=state.age.map(id=>projects.find(pr=>pr.id===id)).filter(Boolean);
  const list=(title,entries)=>entries.length?`<div class="pop-heading">${title}</div>${entries.map(project=>{
    let status='';
    if(state.openProjects.includes(project.id)) status='<span class="open-tag">Open</span>';
    if(state.pin.has(project.id)) status=icon('star','sm');
    if(project.id===state.project) status=icon('check','sm');
    return `<button type="button" class="pop-item project-option ${project.id===state.project?'current':''}" data-action="project:${esc(project.id)}"><span class="project-icon">${icon(project.icon)}</span><span class="project-text"><b class="ellipsis">${esc(project.name)}</b><small class="ellipsis">${esc(project.path)}</small></span>${status}</button>`;
  }).join('')}`:'';
  return (list('Pinned',ordered.filter(pr=>state.pin.has(pr.id)))+list('Recent projects',ordered.filter(pr=>!state.pin.has(pr.id)))) || '<div class="pop-heading">No matching projects</div>';
}
function projectMenu() {
  return `${searchField('project-search','Search projects by name, path or branch')}<div id="project-options">${projectOverview(projects,state,icon,esc)}</div><div class="pop-sep"></div>${popItem('open','Open project directory…','folder')}${popItem('path','Open project by path…','folder')}`;
}

function diffFileMenu() {
  const entries=diffEntries(), current=selectedEntry(entries);
  const items=entries.map((entry,index)=>({path:entry.item[1],index,side:entry.side,checked:entry===current}));
  const render=files=>pathMenuTree(files,({item,name,depth})=>
    pathMenuChoice('select-diff-file:'+item.index,name,item.path,item.checked,'diff',depth));
  if(state.tab!=='changes') return render(items);
  return [['index','Staged'],['working','Unstaged']].map(([side,label])=>{
    const files=items.filter(item=>item.side===side);
    return files.length?`<div class="pop-heading">${label}</div>${render(files)}`:'';
  }).join('');
}

function pathMenuChoice(action,label,path,checked,glyph,depth=0) {
  return `<button type="button" class="pop-item path-menu-row ${checked?'current':''}" role="menuitemradio"
    aria-checked="${checked}" aria-label="${esc(path)}" title="${esc(path)}" style="--depth:${depth}"
    data-action="${esc(action)}">${icon(checked?'check':glyph,'sm')}<span class="ellipsis">${esc(label)}</span></button>`;
}

function pathMenuFolder(name,path,depth,expanded,children,glyph='folder') {
  return `<button type="button" class="pop-item path-menu-row menu-directory" data-action="menu-directory"
    title="${esc(path)}" aria-expanded="${expanded}" style="--depth:${depth}">
    ${icon(expanded?'chevron':'right','xs')}${icon(glyph,'sm')}<span class="ellipsis">${esc(name)}</span></button>
    <div class="menu-subtree" role="group" aria-label="${esc(path)}"${expanded?'':' hidden'}>${children}</div>`;
}

function pathMenuTree(items,leaf,{depth=0,activePath=items.find(item=>item.checked)?.path,directoryChoice}={}) {
  return renderDirectoryTree(directoryTree(items,item=>item.path),(name,path,level,children)=>
    pathMenuFolder(name,path,level,activePath===path||Boolean(activePath?.startsWith(path+'/')),
      (directoryChoice?.(path,level+1)||'')+children()),
    (item,name,level)=>leaf({item,name,depth:level}),depth);
}

function setMenuDirectory(button,expanded,refresh=true) {
  button.setAttribute('aria-expanded',expanded);
  button.firstElementChild.outerHTML=icon(expanded?'chevron':'right','xs');
  button.nextElementSibling.hidden=!expanded;
  if(refresh) refreshMenuDirectories();
}

function menuDirectoryAvailability(menu) {
  return {expand:Boolean(menu.querySelector('.menu-directory[aria-expanded=false]')),
    collapse:Boolean(menu.querySelector('.menu-directory[aria-expanded=true]'))};
}

function refreshMenuDirectories() {
  const menu=$('popover');
  updateDirectoryButtons(menu.querySelector(':scope > .directory-buttons'),menuDirectoryAvailability(menu));
  positionMenu(activeMenu.anchor,activeMenu.point);
}

function refreshDetailsDirectories(scope) {
  updateDirectoryButtons(scope.querySelector(':scope > .directory-buttons'),{
    expand:Boolean(scope.querySelector('.path-details:not([open])')),
    collapse:Boolean(scope.querySelector('.path-details[open]'))
  });
}

const pendingDetailsRefresh=new WeakSet();
document.addEventListener('toggle',event=>{
  if(!event.target.matches('details.path-details')) return;
  const scope=event.target.closest('.directory-sections');
  if(!scope||pendingDetailsRefresh.has(scope)) return;
  pendingDetailsRefresh.add(scope);
  requestAnimationFrame(()=>{
    pendingDetailsRefresh.delete(scope);
    if(scope.isConnected) refreshDetailsDirectories(scope);
  });
},true);

function positionMenu(anchor, point) {
  const menu=$('popover'), rect=point?null:anchor?.getBoundingClientRect();
  const viewport = menu.ownerDocument.defaultView;
  const x=point?.x ?? rect?.left ?? 9, y=point?.y ?? (rect?rect.bottom+4:8);
  if(activeMenu?.key==='diff-files'&&rect) {
    const space=Math.max(rect.top-10,viewport.innerHeight-y-6);
    menu.style.setProperty('--file-menu-space',space+'px');
  }
  const left=clampSize(x,6,viewport.innerWidth-menu.offsetWidth-6);
  const below=viewport.innerHeight-menu.offsetHeight-6;
  const above=rect?rect.top-menu.offsetHeight-4:0;
  const top=clampSize(y>below&&above>=6?above:y,6,below);
  menu.style.left=left+'px';menu.style.top=top+'px';
  activeMenu?.recentProjects?.position();
}

const logLabels={
  date:'Commit date',topo:'Topological order',firstParent:'First-parent history',noMerges:'Hide merge commits',
  collapse:'Collapse linear runs',expand:'Expand linear runs',compact:'Compact references',tags:'Tag names',
  longEdges:'Long graph edges',commitTime:'Committer time',refsLeft:'References first',
  mine:'My commits',merges:'Dim merge commits',current:'Current branch history',unpicked:'Dim other history'
};

function branchFilterMenu() {
  const chosen=state.branch;
  const choice=(value,label,depth,glyph)=>pathMenuChoice('set-filter:branch:'+value,label,filterLabel('branch',value),chosen===value,glyph,depth);
  const refs=(names,prefix,glyph,level)=>pathMenuTree(names.sort(compareBranchNames).map(path=>({
    path,value:prefix+path,checked:chosen===prefix+path
  })),({item,name,depth})=>choice(item.value,name,depth,glyph),{depth:level});
  const section=(label,content)=>content?`<div class="pop-heading">${label}</div>${content}`:'';
  const remotes=[...repo().remotes].sort((a,b)=>compareBranchNames(a.name,b.name)).filter(remote=>Object.keys(remote.branches).length);
  return choice('all','Any branch',0,'layers')+choice('head','HEAD (Current Branch)',0,'target')+
    section('Local',refs(Object.keys(repo().heads),'local:','branch',0))+
    section('Remotes',remotes.map(({name,branches})=>pathMenuFolder(name,name,0,chosen.startsWith('remote:'+name+':'),
      refs(Object.keys(branches),'remote:'+name+':','branch',1),'cloud')).join(''))+
    section('Tags',refs(Object.keys(repo().tags),'tag:','tag',0))+popSeparator+popItem('branch-expression','Branch expression…','branch');
}

function pathFilterMenu(paths) {
  const choice=(value,label,path,depth,glyph)=>pathMenuChoice('set-filter:path:'+value,label,path,state.path===value,glyph,depth);
  return choice('','Any path','Any path',0,'layers')+pathMenuTree([...new Set(paths)].sort(compareBranchNames).map(path=>({path})),
    ({item,name,depth})=>choice(item.path,name,item.path,depth,'diff'),{
      activePath:state.path,directoryChoice:(path,depth)=>choice(path,'All files in '+path.split('/').at(-1)+'/',path,depth,'filter')
    });
}

function filterMenu(key,tracked=[]) {
  if(key==='branch') return branchFilterMenu();
  const rows=rowsFor(p());
  if(key==='path') return pathFilterMenu(tracked.concat(
    p().native?.snapshot.changes.map(change=>change.path)||[],rows.flatMap(row=>row.files.map(item=>item[1]))));
  const values=key==='author'?rows.map(row=>row.author):rows.map(rowDate);
  return ['',...new Set(values)].map(option=>
    popItem('set-filter:'+key+':'+option,option||'Any '+key,state[key]===option?'check':'')).join('');
}

function openPathFilter(anchor) {
  const project=p(), model=project.native, version=model.snapshot.version, key='filter:path';
  if(model.pathOptions?.version!==version) {
    const batch={version};
    batch.pending=native.trackedPaths(project.id).then(paths=>batch.paths=paths).catch(()=>{
      if(model.pathOptions===batch) delete model.pathOptions;
      return [];
    });
    model.pathOptions=batch;
  }
  const {paths,pending}=model.pathOptions;
  openMenu(key,anchor,paths?filterMenu('path',paths):
    pathFilterMenu([])+'<div class="pop-heading" role="status">Loading paths…</div>');
  if(paths||!activeMenu) return;
  const menu=activeMenu;
  void pending.then(paths=>{
    if(activeMenu!==menu||p()!==project) return;
    closeMenu();
    const source=anchor.isConnected?anchor:document.querySelector('[data-action="filter:path"]');
    if(!source) return;
    if(version!==model.snapshot.version) openPathFilter(source);
    else openMenu(key,source,filterMenu('path',paths));
  });
}

function rememberSearch(query=state.q,project=state.project) {
  clearTimeout(searchTimers.get(project));
  searchTimers.delete(project);
  const text=query.trim();
  if(!text) return;
  const prefs=logPreferences(project);
  prefs.searchHistory=[text,...prefs.searchHistory.filter(item=>item!==text)].slice(0,8);
  saveProjects();
}

function setLogSearch(query) {
  state.q=query;
  $('log-search').value=query;
  $('clear-filters').hidden=!activeFilters();
  renderRows();renderInspector();renderDiff();
}

function searchHistoryMenu() {
  const {searchHistory}=logPreferences();
  const items=searchHistory.map((text,index)=>popItem('search-recall:'+index,text,'history')).join('');
  return (items||'<div class="pop-heading">No recent searches</div>')+popSeparator+
    popItem('search-clear','Clear search history','trash',!searchHistory.length);
}

function branchMenu() {
  const branches=Object.keys(repo().heads).sort(compareBranchNames).map(path=>({path,checked:!detached()&&path===branchName()}));
  return '<div class="pop-heading">Check out branch</div>'+pathMenuTree(branches,({item,name,depth})=>
    pathMenuChoice('checkout:'+item.path,name,item.path,item.checked,'branch',depth))+
    popSeparator+popItem('branch-new','New branch…','plus');
}

function closeMenu(restore=false) {
  if(!activeMenu) return;
  const {anchor,point,recentProjects}=activeMenu;
  activeMenu=null;
  recentProjects?.dispose();
  $('popover').hidden=true;
  if(anchor?.isConnected) {
    if(!point&&anchor.hasAttribute('aria-expanded')) anchor.setAttribute('aria-expanded','false');
    if(restore) anchor.focus({preventScroll:true});
  }
}

function openMenu(key,anchor,html,search=false,point) {
  if(activeMenu?.key===key&&activeMenu?.anchor===anchor&&!point) {closeMenu(true);return;}
  closeMenu();
  const menu=$('popover');
  const owner = anchor?.ownerDocument ?? document;
  if (menu.ownerDocument !== owner) owner.body.append(menu);
  const diffFiles=key==='diff-files';
  menu.className='popover '+(point?'context-menu':diffFiles?'diff-file-menu':search?'project-menu':'');
  menu.innerHTML=html;
  if(menu.querySelector('.menu-directory')) {
    menu.insertAdjacentHTML('afterbegin',directoryButtons('menu-directories',menuDirectoryAvailability(menu)));
  }
  menu.setAttribute('aria-label',point?key+' actions':diffFiles?'Diff files':key==='brand'?'Gitroom':
    key==='projects'?'Project history':key==='quick-branches'?'Quick branch actions':key==='search-history'?'Search history':'Actions');
  if(search) menu.removeAttribute('role');
  else {
    menu.setAttribute('role','menu');
    for(const button of menu.querySelectorAll('button:not([role])')) {
      button.setAttribute('role','menuitem');
      if(point) button.tabIndex=-1;
    }
  }
  activeMenu={key,anchor,point,recentProjects:key==='brand'?attachRecentProjectsMenu(menu):null};
  if(!point&&anchor?.hasAttribute('aria-expanded')) anchor.setAttribute('aria-expanded','true');
  menu.hidden=false;
  menu.scrollTo({top:0,behavior:'instant'});
  positionMenu(anchor,point);
  const selectable=diffFiles||['quick-branches','filter:branch','filter:path'].includes(key);
  const selected=selectable?menu.querySelector('[aria-checked=true]'):null;
  (selected||menu.querySelector('input,button:not(:disabled,[data-action^="menu-directories:"])'))?.focus({preventScroll:!selected});
}

function modal(title,glyph,content,foot='',owner=workspaceFocus()?.ownerDocument ?? document) {
  const dialog=$('dialog');
  if(!dialog.open) {
    dialogReturn=activeMenu?.anchor||workspaceFocus();
    if (dialog.ownerDocument !== owner) owner.body.append(dialog);
  }
  closeMenu();
  $('dialog-body').innerHTML=`<header class="dialog-head">${icon(glyph,'sm')}<strong id="dialog-title">${esc(title)}</strong>
    <span class="spacer"></span>${iconBtn('close-dialog','close','Close dialog')}</header><div class="dialog-content">${content}</div>
    ${foot?`<footer class="dialog-foot">${foot}</footer>`:''}`;
  if(!dialog.open) dialog.showModal();
  (dialog.querySelector('[autofocus]')||dialog.querySelector('input:not([type=hidden]),select,textarea')||
    dialog.querySelector('[data-action=close-dialog]'))?.focus();
}

function closeDialog() {
  if($('dialog').open) $('dialog').close();
}

function operationDialog(id,title,glyph,fields,submitLabel,description='',cancel='close-dialog',owner) {
  modal(title,glyph,`${description?`<p>${esc(description)}</p>`:''}<form id="operation-form" data-operation="${id}">
    ${fields}<div class="form-error" role="status" id="operation-error"></div></form>`,
    `<button class="btn" type="button" data-action="${cancel}">Cancel</button><button type="submit" form="operation-form" class="btn primary">${esc(submitLabel)}</button>`,owner);
}

const opValue=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
const textField=(label,name,placeholder='',value='')=>`<label class="dialog-label">${label}
  <input name="${name}" type="text" required autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(value)}"></label>`;
const selectField=(label,name,values)=>`<label class="dialog-label">${label}<select name="${name}" required>
  ${directoryOptions(values,esc)}</select></label>`;

function manageRemotes() {
  const list=repo().remotes.map(({name,url})=>`<li><span class="remote-address"><strong>${esc(name)}</strong><code>${esc(url)}</code></span>
    ${btn('remote-edit:'+name,'edit','Edit')}${btn('remote-remove:'+name,'close','Remove')}</li>`).join('');
  modal('Manage remotes','cloud',list?`<ul class="remote-list">${list}</ul>`:empty('cloud','No remotes configured'),
    btn('remote-add','plus','Add remote…')+btn('remote-fetch','fetch','Fetch all')+btn('remote-prune','refresh','Prune'));
}

function openRemoteOperation(key,name,fromManager) {
  const source=findRemote(name);
  if(key!=='remote-add'&&!source) return;
  const context=(name?opValue('old',name):'')+(fromManager?opValue('manager','yes'):'');
  const cancel=fromManager?'remote-manage':'close-dialog';
  if(key==='remote-remove') {
    operationDialog(key,'Remove remote','cloud',context,'Remove',`Remove '${name}' and its remote-tracking branches?`,cancel);
    return;
  }
  const fields=textField('Remote name','name','upstream',source?.name)+textField('URL','url','https://example.com/team/repository.git',source?.url);
  operationDialog(key,source?'Edit remote':'Add remote','cloud',fields+context,source?'Save':'Add remote','',cancel);
}

function changeRemote(key,{old,name,url,manager}) {
  if(p().native) {
    const action=key==='remote-add'?{kind:'remoteAdd',name,url}:key==='remote-edit'?{kind:'remoteEdit',old,name,url}:{kind:'remoteRemove',name:old};
    closeDialog();void performNative(action,'Remote updated');return;
  }
  const data=repo(), source=findRemote(old);
  if(!manager) closeDialog();
  if(key==='remote-add') {
    data.remotes.push({name,url,branches:refTable([]),advertised:refTable([])});
    publish(`git remote add ${gitPath(name)} ${gitPath(url)}`,`Added remote '${name}'`,`Added ${name}`);
  } else if(key==='remote-remove') {
    data.remotes=data.remotes.filter(remote=>remote!==source);
    detachTracking(old);
    for(const branch of Object.keys(source.branches)) replaceBranchReference(remoteRef(old,branch));
    const {collapsed}=branchTreeLayout();
    for(const action of collapsed) if(action==='remote-source:'+old||action.startsWith('folder:remote:'+old+':')) collapsed.delete(action);
    publish('git remote remove '+gitPath(old),`Removed remote '${old}'`,`Removed ${old}`);
  } else {
    const commands=[];
    if(name!==old) {
      source.name=name;
      for(const upstream of Object.values(data.tracking)) if(upstream.remote===old) upstream.remote=name;
      for(const branch of Object.keys(source.branches)) replaceBranchReference(remoteRef(old,branch),remoteRef(name,branch));
      const {collapsed}=branchTreeLayout();
      const folderPrefix='folder:remote:'+old+':';
      for(const action of [...collapsed]) {
        if(action==='remote-source:'+old) {
          collapsed.delete(action);collapsed.add('remote-source:'+name);
        } else if(action.startsWith(folderPrefix)) {
          collapsed.delete(action);collapsed.add('folder:remote:'+name+':'+action.slice(folderPrefix.length));
        }
      }
      commands.push([`git remote rename ${gitPath(old)} ${gitPath(name)}`,`Renamed remote '${old}' to '${name}'`]);
    }
    if(url!==source.url) {
      source.url=url;
      commands.push([`git remote set-url ${gitPath(name)} ${gitPath(url)}`,`Updated URL for '${name}'`]);
    }
    if(commands.length) {
      for(const [command,result] of commands.slice(0,-1)) record(command,result);
      publish(...commands.at(-1),`Updated ${name}`);
    }
  }
  if(manager) manageRemotes();
}

function getConsoles() {
  if(!state.consoles) {
    state.consoles={active:1,sessions:[{
      id:1,output:[],history:[],cursor:0,draft:'',scrollTop:0
    }]};
  }
  return state.consoles;
}

function createConsole(activate=true) {
  const consoles=getConsoles();
  let id=1;
  while(consoles.sessions.some(session=>session.id===id)) id++;
  const session={id,output:[],history:[],cursor:0,draft:'',scrollTop:0};
  consoles.sessions.push(session);
  if(activate) consoles.active=session.id;
  if(state.consoleOpen) renderConsole();
  return session;
}

function rememberConsoleScroll() {
  const panel=$('console-panel'), input=$('console-input');
  if(!state.consoleOpen||!panel||!input) return;
  const session=activeSession();
  session.scrollTop=panel.scrollTop;
  if(session.cursor===session.history.length) session.draft=input.value;
}

const consoleLayout=()=>{
  if(!projectPaneLayouts.has(state.project)) projectPaneLayouts.set(state.project,{});
  const layouts=projectPaneLayouts.get(state.project);
  return (layouts.log??={});
};
const projectConsoleHeight=()=>consoleLayout().console;

function updateConsoleOutput() {
  if(!state.consoleOpen||!$('console-output')) return;
  const session=activeSession();
  $('console-output').innerHTML=session.output.length?session.output.map(({command,result,exit})=>
    `<b>$</b> ${esc(command)}${result?'\n'+esc(result):''}${exit?` <span class="failed">[exit ${exit}]</span>`:''}`).join('\n\n'):
    `<span>${esc(p().path)}\nType help for Git commands.</span>`;
  const panel=$('console-panel');
  panel.scrollTop=session.scrollTop===Infinity?panel.scrollHeight:session.scrollTop;
}

function renderConsole(focus='') {
  const drawer=$('console-drawer');
  drawer.hidden=!state.consoleOpen;
  if(drawer.hidden) return;
  const {active,sessions}=getConsoles(), session=activeSession();
  const sessionTabs=sessions.map(({id,terminal})=>`<div class="console-tab ${id===active?'current':''}" data-tab-id="${id}">
    <button type="button" class="console-tab-select" id="console-tab-${id}" role="tab" aria-controls="console-panel"
      aria-selected="${id===active}" tabindex="${id===active?0:-1}" data-action="console-session:${id}">
      ${icon('console','sm')}${terminal?'Terminal':'Console'} ${id}</button>${iconBtn('console-close:'+id,'close','Close Console '+id)}</div>`).join('');
  drawer.innerHTML=`${paneSplitter('console')}<div class="console-bar"><div class="console-tabs" id="console-tabs" role="tablist"
    aria-label="Console sessions">${sessionTabs}</div>${iconBtn('console-new','plus','New console')}${p().native?btn('terminal-new','console','Terminal'):''}<span class="spacer"></span>
    ${iconBtn('console-toggle','close','Close Console drawer')}</div>
    <div id="console-panel" class="console-panel" ${session?`role="tabpanel" aria-labelledby="console-tab-${active}"`:'aria-label="Console output"'} tabindex="0">
      ${session?'<pre class="console-output" id="console-output" role="log" aria-live="polite"></pre>':empty('console','Open a Console session')}</div>
    ${session&&!session.terminal?`<form id="console-form" class="console-form"><span aria-hidden="true">$</span><input id="console-input" aria-label="Git command"
      placeholder="git status" autocomplete="off" spellcheck="false" value="${esc(session.draft)}">
      <button type="submit" class="btn">Run</button></form>`:''}`;
  if(session?.terminal) session.terminal.mount($('console-panel'));
  else updateConsoleOutput();
  revealSelectedTab($('console-tabs'));
  applyPaneLayout();updatePaneDividers();
  if(focus&&!session?.terminal) (focus==='input'&&session?$('console-input'):session?$('console-tab-'+active):
    drawer.querySelector('[data-action="console-new"]'))?.focus({preventScroll:true});
}

function switchConsoleSession(id) {
  const consoles=getConsoles();
  if(!consoles.sessions.some(session=>session.id===id)) return;
  rememberConsoleScroll();
  consoles.active=id;
  activeSession().cursor=activeSession().history.length;
  renderConsole('tab');
}

function closeConsoleSession(id) {
  rememberConsoleScroll();
  const consoles=getConsoles(), index=consoles.sessions.findIndex(session=>session.id===id);
  if(index===-1) return;
  consoles.sessions[index].terminal?.close();
  consoles.sessions.splice(index,1);
  if(consoles.active===id) consoles.active=(consoles.sessions[index]||consoles.sessions.at(-1))?.id;
  renderConsole('tab');
}

function toggleConsole() {
  const previous=document.activeElement;
  rememberConsoleScroll();
  state.consoleOpen=!state.consoleOpen;
  renderChrome();renderConsole(state.consoleOpen?'input':'');
  if(!state.consoleOpen&&$('console-drawer').contains(previous)) {
    $('view-tools').querySelector('[data-action="console-toggle"]').focus();
  }
}

function consoleStatus() {
  const entries=changeEntries(), staged=entries.filter(entry=>entry.side==='index'), working=entries.filter(entry=>entry.side==='working');
  const {ahead,behind}=tracking();
  const files=items=>items.map(({item:[kind,path]})=>'\t'+({A:'new file:   ',D:'deleted:    '}[kind]||'modified:   ')+path).join('\n');
  const head=detached()?'HEAD '+branchName():'On branch '+branchName();
  return head+[ahead?'Your branch is ahead by '+ahead+' commit(s).':'',
    behind?'Your branch is behind by '+behind+' commit(s).':'',
    staged.length?'Changes to be committed:\n'+files(staged):'',
    working.length?'Changes not staged for commit:\n'+files(working):'',
    entries.length?'':'nothing to commit, working tree clean'].filter(Boolean).map(line=>'\n'+line).join('');
}

function consoleDiff(staged) {
  return unifiedPatch(changeEntries().filter(entry=>entry.side===(staged?'index':'working')));
}

function executeConsole(input) {
  const command=input.value.trim(), session=activeSession();
  if(!command||!session) return;
  if(session.history.at(-1)!==command) session.history.push(command);
  if(session.history.length>100) session.history.shift();
  input.value='';session.cursor=session.history.length;session.draft='';
  const normalized=command.replace(/\s+/g,' ');
  if(normalized==='clear') {session.output=[]; session.scrollTop=0; updateConsoleOutput();return;}
  if(p().native&&normalized!=='help'&&normalized!=='git help') {void performNative({kind:'console',command:normalized});return;}
  let result,exit=0;
  if(normalized==='help'||normalized==='git help') result='git status\ngit branch [-a]\ngit log [--oneline]\ngit diff [--staged]\nhelp\nclear';
  else if(normalized==='git status') result=consoleStatus();
  else if(/^git branch(?: -a)?$/.test(normalized)) {
    const branches=Object.keys(repo().heads).map(name=>(name===branchName()?'* ':'  ')+name);
    if(detached()) branches.unshift(`* (HEAD ${branchName()})`);
    if(normalized.endsWith('-a')) branches.push(...repo().remotes.flatMap(({name,branches})=>
      Object.keys(branches).map(branch=>'  remotes/'+name+'/'+branch)));
    result=branches.join('\n');
  } else if(/^git log(?: --oneline)?$/.test(normalized)) {
    const rows=rowsFor(p()), reachable=ancestry(rows,headIndex());
    const head=detached()?' (HEAD)':' (HEAD -> '+branchName()+')';
    result=rows.filter(row=>reachable.has(row.index)).sort(dateOrder).slice(0,12)
      .map(row=>`${row.hash}${row.index===headIndex()?head:''} ${row.message}`).join('\n');
  } else if(/^git diff(?: --(?:staged|cached))?$/.test(normalized)) result=consoleDiff(normalized!=='git diff')||'(no changes)';
  else {result='Unsupported sample command. Type help for available commands.';exit=1;}
  record(command,result,exit);
}

function consoleHistory(input,step) {
  const session=activeSession();
  if(session.cursor===session.history.length) session.draft=input.value;
  session.cursor=clampSize(session.cursor+step,0,session.history.length);
  input.value=session.history[session.cursor]??session.draft;
  input.setSelectionRange(input.value.length,input.value.length);
}

function toast(label) {
  const widget=$('toast');
  const owner = workspaceFocus()?.ownerDocument ?? document;
  if (widget.ownerDocument !== owner) owner.body.append(widget);
  widget.innerHTML=icon('info','sm')+esc(label);widget.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{widget.hidden=true;},2200);
}

function openPath() {
  operationDialog('path','Open project by path','folder',textField('Project directory path','path','D:\\workspaces\\my-repository'),
    'Open project',native.active?'Choose a local Git working directory.':'Sample data is attached to this directory.');
}
async function openFolder() {
  closeDialog();
  if(native.active) {
    try {const path=await native.chooseFolder();if(typeof path==='string') await openNative(path);}
    catch(error) {toast(String(error));}
    return;
  }
  if(window.showDirectoryPicker&&window.isSecureContext) {
    try {const handle=await window.showDirectoryPicker();addProject(handle.name,'Folder: '+handle.name);return;}
    catch(error) {if(error.name==='AbortError') return;}
  }
  $('folder-input').value='';
  $('folder-input').click();
}

function switchProject(id) {
  const project=projects.find(item=>item.id===id);
  if(!project||id===state.project) return;
  finishLogColumnDrag(false);finishPaneDrag(false);
  closeDiffWindow(false);rememberLogScroll();rememberConsoleScroll();
  projectViews.set(state.project,Object.fromEntries(projectViewKeys.map(key=>[key,state[key]])));
  state.project=id;
  state.age=[id,...state.age.filter(key=>key!==id)];
  if(!state.openProjects.includes(id)) state.openProjects.push(id);
  Object.assign(state,projectViews.get(id)||newProjectView(id));
  saveProjects();
  renderChrome();renderWorkspace();renderConsole();
  if(project.native) registerNative(project);
}

function addProject(name,path,branch='main') {
  if(native.active) {void openNative(path);return;}
  const existing=projects.find(project=>project.path.toLowerCase()===path.toLowerCase());
  if(existing) {switchProject(existing.id);return;}
  let index=projects.length;
  while(projects.some(item=>item.id==='custom-'+index)) index++;
  const project=customProject('custom-'+index,name,path);
  project.branch=branch;
  project.repo=sampleRepository(project);
  projects.push(project);switchProject(project.id);
}

function closeProject(id) {
  const index=state.openProjects.indexOf(id);
  if(index<0||state.openProjects.length===1) return;
  const previous=id===state.project?state:projectViews.get(id);
  if(previous?.consoles) {for(const session of previous.consoles.sessions)session.terminal?.close();previous.consoles.sessions=previous.consoles.sessions.filter(s=>!s.terminal);if(!previous.consoles.sessions.some(s=>s.id===previous.consoles.active))previous.consoles.active=previous.consoles.sessions[0]?.id;}
  state.openProjects.splice(index,1);
  if(id===state.project) switchProject(state.openProjects[Math.min(index,state.openProjects.length-1)]);
  else {saveProjects();renderChrome();}
  $('project-'+state.project).focus({preventScroll:true});
}

function switchView(view) {
  if(state.tab!==view) {
    finishPaneDrag(false);rememberLogScroll();closeDiffWindow(false);
    state.tab=view;state.file='';state.changeSide='working';state.compactPanel='';
  }
  renderChrome();renderWorkspace();
}

function togglePanel(side,focusAction='') {
  rememberLogScroll();
  if(compact()) state.compactPanel=state.compactPanel===side?'':side;
  else if(side==='left') state.hideLeft=!state.hideLeft;
  else state.hideRight=rightVisible();
  renderChrome();renderWorkspace(focusAction);
}

function selectFile(side,path,scroll=false) {
  state.file=path;state.changeSide=side;
  if(state.tab==='log'&&state.diffCollapsed) setDockDiffCollapsed(false);
  if(diffWindowCollapsed()) setFloatingDiffCollapsed(false);
  const entry=selectedEntry();
  const prefs=state.tab==='log'?logPreferences():null;
  if(entry&&prefs?.groupCommitFiles&&prefs.collapsedDirectories.some(directory=>path.startsWith(directory+'/'))) {
    prefs.collapsedDirectories=prefs.collapsedDirectories.filter(directory=>!path.startsWith(directory+'/'));
    saveProjects();renderInspector();
  }
  if(state.tab==='changes'&&entry&&changesLayout().groupFiles) {
    const collapsed=changeDirectories();
    const directories=collapsed[entry.side];
    const remaining=directories.filter(directory=>!path.startsWith(directory+'/'));
    if(remaining.length!==directories.length) {
      collapsed[entry.side]=remaining;
      saveProjects();
      updateChangeFileLists({sides:[entry.side]});
    }
  }
  if(state.tab==='changes') {
    for(const list of $('left-panel').querySelectorAll('gitroom-change-list')) list.select(entry,scroll);
  }
  const action='file:'+(entry?.side||'commit')+':'+path;
  for(const row of $('workspace').querySelectorAll(`.file-row.selected,.file-row[data-action="${CSS.escape(action)}"]`)) {
    const selected=row.dataset.action===action;
    row.classList.toggle('selected',selected);
    row.setAttribute('aria-pressed',selected);
    if(selected) {
      for(let folder=row.closest('.path-details');folder;folder=folder.parentElement.closest('.path-details')) folder.open=true;
    }
    if(selected&&scroll) row.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  renderDiff();
}

function selectMaster(key,value,collapse=true) {
  const scroll=$('left-panel').querySelector('.side-body').scrollTop;
  if(key==='entry') {state.entry=value;state.file='';}
  else state.worktree=value;
  if(collapse&&compact()) state.compactPanel='';
  renderChrome();renderWorkspace();
  if(!collapse) $('left-panel').querySelector('.side-body').scrollTop=scroll;
}

function navigateFile(step,source,fromBoundary=false) {
  const entries=diffEntries();
  const index=entries.indexOf(selectedEntry(entries))+step;
  const entry=entries[index];
  if(!entry) return;
  if(fromBoundary) state.diffHunk={key:activeDiffKey(entry),index:step<0?(p().native?Infinity:entry.hunks.length-1):0};
  selectFile(entry.side||'commit',entry.item[1],true);
  if(source?.matches('.file-row')) {
    const action='file:'+(entry.side||'commit')+':'+entry.item[1];
    $('workspace').querySelector(`[data-action="${CSS.escape(action)}"]`)?.focus({preventScroll:true});
  } else if(source?.matches('.hunk-nav button,.diff-file-button')) {
    activeDiffSurface().querySelector(`[data-action="${source.dataset.action}"]`)?.focus({preventScroll:true});
  }
}

function resetFilters(path='') {
  Object.assign(state,{q:'',branch:'all',author:'',date:'',path});
  updateFilters();
}

function updateFilters() {
  $('log').querySelector('.filters').outerHTML=filters();
  updateBranchSelection();
  renderRows();renderInspector();renderDiff();
}

function selectCommit(hash, scroll=false, modifiers={}) {
  const rows=rowsFor(p());
  const view=$('log-table')?.nativeRows;
  const target=p().native?rows[repo().indices.get(hash)]:rows.find(row=>row.hash===hash);
  if(!target) return;
  // A selection within the visible history cannot change filtering, folding or graph layout.
  const shown=view?.rows[view.indices.get(hash)];
  const reuse=shown&&!shown.folded;
  if(!reuse) {
    if(!visibleRows(rows).some(row=>row.hash===hash)) {
      Object.assign(state,{branch:'all',author:'',date:'',path:'',q:''});
      const filters=state.logOptions.filters;
      if(isLogMerge(target)) filters.noMerges=false;
      if(filters.firstParent&&!ancestry(rows,headIndex(),true).has(target.index)) filters.firstParent=false;
      renderLog();
    }
    const folded=displayRows(visibleRows()).find(row=>row.folded?.includes(hash));
    if(folded) for(const member of folded.folded) state.logOptions.expandedRuns.add(member);
  }
  const table=$('log-table');
  const current=table.scrollTop;
  const visible=modifiers.shiftKey?(reuse?view.rows:displayRows(visibleRows())).filter(row=>!row.folded).map(row=>row.hash):[];
  const anchor=visible.indexOf(state.selectionAnchor), clicked=visible.indexOf(hash);
  if(anchor!==-1&&clicked!==-1) {
    const interval=visible.slice(Math.min(anchor,clicked),Math.max(anchor,clicked)+1);
    const selection=modifiers.ctrlKey||modifiers.metaKey?[...new Set([...state.selectedHashes,...interval])]:interval;
    setCommitSelection(hash,selection,state.selectionAnchor);
  } else if(modifiers.ctrlKey||modifiers.metaKey) {
    const selected=new Set(state.selectedHashes);
    const active=selected.delete(hash)?(selected.has(state.hash)?state.hash:[...selected].at(-1)||''):hash;
    if(active===hash) selected.add(hash);
    setCommitSelection(active,[...selected],hash);
  } else setCommitSelection(hash);
  if(reuse) {
    view.selection.clear();
    for(const selected of state.selectedHashes) view.selection.add(selected);
    refreshVisibleCommits(view);
  } else renderRows();
  renderInspector();renderDiff();
  if(scroll) {
    if(p().native) revealNativeLogRow(hash);
    const row=$('log-rows').querySelector(`[data-action="${CSS.escape('commit:'+hash)}"]`)?.getBoundingClientRect();
    const top=$('log-head').getBoundingClientRect().bottom;
    const bottom=table.getBoundingClientRect().top+table.clientHeight;
    if(row?.top<top) table.scrollTop+=row.top-top;
    else if(row?.bottom>bottom) table.scrollTop+=row.bottom-bottom;
  } else table.scrollTop=current;
}

async function copyText(value,label,field) {
  if(!value) {toast('Nothing to copy');return;}
  try {await native.copy(value);toast(label+' copied');}
  catch {
    if(field) {field.focus();field.select();return;}
    modal(label,'copy',`<label class="dialog-label">Copy text<textarea id="copy-field" readonly>${esc(value)}</textarea></label>`);$('copy-field').select();
  }
}

function runAction(action,source,clickCount=0,modifiers) {
  if(source?.disabled) return;
  const colon=action.indexOf(':'), key=colon<0?action:action.slice(0,colon), value=colon<0?'':action.slice(colon+1);
  const inMenu=$('popover').contains(source||null);
  if(key==='diff-files') {openMenu(key,source,diffFileMenu());return;}
  if(key==='menu-directory') {setMenuDirectory(source,source.getAttribute('aria-expanded')!=='true');return;}
  if(key==='menu-directories') {
    const expanded=value==='expand';
    for(const folder of $('popover').querySelectorAll(`.menu-directory[aria-expanded="${!expanded}"]`)) {
      setMenuDirectory(folder,expanded,false);
    }
    refreshMenuDirectories();return;
  }
  if(key==='branch-options') {openMenu(key,source,branchOptions());return;}
  if(key==='search-history') {openMenu(key,source,searchHistoryMenu());return;}
  if(key==='checkout-picker') {openMenu('quick-branches',activeMenu?.anchor,branchMenu());return;}
  if(key==='projects'||key==='quick-branches'||key==='brand'||key==='filter'||key==='log-graph'||key==='log-view') {
    if(key==='projects') openMenu(key,source||$('project-add'),projectMenu(),true);
    else if(key==='quick-branches') openMenu(key,source||$('top-actions').querySelector('.branch-quick'),branchMenu());
    else if(key==='brand') openMenu(key,source,`<div class="pop-heading">${esc(p().name)}</div>`+
      recentProjectsMenu(recentProjectOptions(),icon('history','sm'),icon('right','xs'))+popItem('open','Open project directory…','folder')+
      popItem('path','Open project by path…','folder')+popItem('pin',state.pin.has(p().id)?'Unpin project':'Pin project','star')+
      popSeparator+popItem('settings','Settings…','settings'));
    else if(key==='filter'&&value==='path'&&p().native) openPathFilter(source);
    else if(key==='filter') openMenu(action,source,filterMenu(value));
    else openLogMenu(key);
    return;
  }
  if(['graph','column','show','highlight'].includes(key)) {applyLogOption(key,value);return;}
  closeMenu(inMenu);
  if(p().native&&advanced.handle(key,value)) return;
  if(p().native&&sampleActions.has(key)) {toast('Available in Sample mode');return;}
  switch(key) {
    case 'load-log-page':void loadNativePage();return;
    case 'settings':
      if(native.active) void native.openSettings().catch(cause=>toast(String(cause)));
      else openSampleSettings(currentThemeMode(),historyKey,applyThemeMode);
      return;
    case 'notifications':notifications.toggle();return;
    case 'tab':switchView(value);return;
    case 'project':switchProject(value);$('project-'+value)?.focus({preventScroll:true});return;
    case 'open-in-explorer':void openProjectInExplorer(value);return;
    case 'tree-copy':void copyText(currentWorktree().path,'Worktree path');return;
    case 'tree-refresh':
      if(p().native&&currentWorktree().current) void refreshNative(p());
      else refreshWorktreeList();
      return;
    case 'worktree-folder':
      if(p().native) void native.openInExplorer(p().id,value).catch(error=>toast(String(error)));
      return;
    case 'close-project':closeProject(value);return;
    case 'pin': {
      const id=value||state.project;
      if(state.pin.has(id)) state.pin.delete(id);else state.pin.add(id);
      saveProjects();toast(state.pin.has(id)?'Project pinned':'Project unpinned');return;
    }
    case 'open':void openFolder();return;
    case 'path':openPath();return;
    case 'fetch':case 'pull':sync(key);return;
    case 'push':openBranchPush(detached()?'':repo().branch);return;
    case 'update-project':
      if(p().native) {
        const project=p();
        void performNative({kind:'fetch',prune:false}).then(success=>{if(success&&p()===project) void nativeSync('pull');});
      } else if(syncRemotes('fetch')) sync('pull');
      return;
    case 'remote-manage':manageRemotes();return;
    case 'remote-add':case 'remote-edit':case 'remote-remove':
      openRemoteOperation(key,value,Boolean(source?.closest('.dialog')));return;
    case 'remote-fetch':case 'remote-prune':syncRemotes(key.slice(7),value);return;
    case 'checkout':checkout('local:'+value);return;
    case 'checkout-ref':checkout(value);return;
    case 'checkout-rebase':checkoutAndRebase(value);return;
    case 'branch-compare-selected':
      if(state.selectedBranchRefs.length===2) void compareSelectedBranches(false);
      else compareBranch(selectedBranchRef());
      return;
    case 'branch-compare-files':void compareSelectedBranches(true);return;
    case 'branch-compare-file':void showBranchComparisonFile(Number(value));return;
    case 'compare-branch':case 'compare-working':compareBranch(value,key==='compare-working');return;
    case 'open-working-changes':closeDialog();switchView('changes');return;
    case 'rebase-head':openInteractiveRebase(rowsFor(p())[headIndex()].hash);return;
    case 'branch-rename':
      operationDialog(key,'Rename branch','edit',textField('Branch name','name','',value)+opValue('old',value),
        'Rename',`Rename '${value}'.`);return;
    case 'branch-push':openBranchPush(value);return;
    case 'push-force-review':openForcePushReview();return;
    case 'push-back':renderPushDialog();return;
    case 'branch-delete-selected':openBranchDelete(state.selectedBranchRefs.length?state.selectedBranchRefs:[selectedBranchRef()]);return;
    case 'branch-delete':openBranchDelete([value]);return;
    case 'branch-create':case 'branch-new': {
      const selected=key==='branch-create'?selectedBranchRef():'';
      const start=isBranchRef(selected)?`<label class="dialog-label">Start point<select name="start">
        <option value="${esc(selected)}">${esc(filterLabel('branch',selected))}</option><option value="HEAD">HEAD</option>
        </select></label>`:value?opValue('start',value):'';
      const description=value?'Start point · '+filterLabel('branch',value):'';
      operationDialog('branch-new','New branch','branch',textField('Branch name','name','feat/my-change')+start,'Create and check out',description);
      return;
    }
    case 'merge':case 'rebase': {
      const merging=key==='merge';
      operationDialog(key,merging?'Merge branch':'Rebase branch','branch',opValue('ref',value),merging?'Merge':'Rebase',
        'Current branch · '+branchName()+' · Target '+filterLabel('branch',value));
      return;
    }
    case 'panel-left':case 'panel-right':
      togglePanel(key.slice(6));
      $('view-tools').querySelector(`[data-action="${key}"]`)?.focus({preventScroll:true});return;
    case 'branch-collapse':case 'branch-expand':
      togglePanel('left',key==='branch-collapse'?'branch-expand':'branch-collapse');return;
    case 'branch-update-selected':updateBranchSelectionBatch();return;
    case 'branch-update':
      if(!value&&state.selectedBranchRefs.length>1) updateBranchSelectionBatch();
      else updateSelectedBranch(value||selectedBranchRef()||'head');
      return;
    case 'branch-fetch-all':syncRemotes('fetch');return;
    case 'branch-filter-selected': {
      const ref=selectedBranchRef();
      state.branch=state.branch===ref?'all':ref;
      updateFilters();return;
    }
    case 'branch-navigate': {
      const row=rowsFor(p())[refIndex(selectedBranchRef()||'head')];
      if(row) selectCommit(row.hash,true);
      if(!source?.isConnected) $('branch-navigate').focus({preventScroll:true});
      return;
    }
    case 'branch-favorites': {
      const layout=branchTreeLayout();
      layout.showOnlyFavorites=!layout.showOnlyFavorites;
      saveProjects();renderTree();return;
    }
    case 'branch-favorite': {
      const {favoriteBranches}=branchTreeLayout();
      if(!favoriteBranches.delete(value)) favoriteBranches.add(value);
      const focused=document.activeElement?.dataset.action;
      saveProjects();renderTree();
      ($('tree-items').querySelector(`[data-action="${CSS.escape(focused||action)}"]`)||$('branch-favorites')).focus({preventScroll:true});return;
    }
    case 'branch-group': {
      const layout=branchTreeLayout();
      layout.groupBranches=!layout.groupBranches;
      saveProjects();renderTree();return;
    }
    case 'branch-directories':case 'branch-expand-all':case 'branch-collapse-all': {
      const {collapsed}=branchTreeLayout(), actions=branchGroupActions();
      const expand=key==='branch-expand-all'||key==='branch-directories'&&value==='expand';
      for(const group of actions) {
        if(expand) collapsed.delete(group);else collapsed.add(group);
      }
      saveProjects();renderTree();return;
    }
    case 'section':case 'folder':case 'remote-source': {
      state.selectedBranchNode=action;
      updateBranchSelection();
      if(state.refQuery.trim()) return;
      const {collapsed}=branchTreeLayout();
      if(collapsed.has(action)) collapsed.delete(action);else collapsed.add(action);
      saveProjects();renderTree();
      $('tree-items').querySelector(`[data-action="${CSS.escape(action)}"]`)?.focus({preventScroll:true});return;
    }
    case 'branch':
      selectBranchNode(action,modifiers);
      if(isBranchRef(value)&&(modifiers?.ctrlKey||modifiers?.metaKey||modifiers?.shiftKey)) updateBranchSelection();
      else {state.branch=value;updateFilters();}
      return;
    case 'branch-expression':
      operationDialog(key,'Branch expression','branch',textField('Range','expression','main..HEAD',
        state.branch.startsWith('range:')?state.branch.slice(6):''),'Apply','Show commits reachable from the right revision and outside the left revision’s history.');return;
    case 'jump-revision':
      operationDialog(key,'Go to Hash, Branch or Tag','target',textField('Hash, branch or tag','reference','Hash prefix, branch name or tag'),'Go');return;
    case 'search-mode':
      state[value]=!state[value];source.setAttribute('aria-pressed',state[value]);
      setLogSearch(state.q);return;
    case 'search-recall': {
      const query=logPreferences().searchHistory[Number(value)];
      setLogSearch(query);rememberSearch(query);$('log-search').focus();return;
    }
    case 'search-clear':
      clearTimeout(searchTimers.get(state.project));searchTimers.delete(state.project);
      logPreferences().searchHistory=[];saveProjects();$('log-search').focus();return;
    case 'set-filter': {
      const split=value.indexOf(':'), filter=value.slice(0,split);
      state[filter]=value.slice(split+1);updateFilters();
      $('log').querySelector(`[data-action="filter:${filter}"]`)?.focus({preventScroll:true});return;
    }
    case 'clear-filters':resetFilters();$('log-search').focus();return;
    case 'commit':selectCommit(value,inMenu||Boolean(source?.closest('.hash-line')),modifiers);
      if(inMenu||source?.classList.contains('commit-row')) $('log-rows').querySelector(`[data-action="${CSS.escape(action)}"]`)?.focus({preventScroll:true});
      return;
    case 'expand-run': {
      const row=displayRows(visibleRows()).find(item=>item.hash===value);
      row.folded.forEach(hash=>state.logOptions.expandedRuns.add(hash));selectCommit(value,true);
      $('log-rows').querySelector('.commit-row.selected')?.focus({preventScroll:true});return;
    }
    case 'file': {
      const split=value.indexOf(':');selectFile(value.slice(0,split),value.slice(split+1));return;
    }
    case 'file-group':case 'file-directory':case 'file-directories': {
      const prefs=logPreferences();
      if(key==='file-group') prefs.groupCommitFiles=!prefs.groupCommitFiles;
      else if(key==='file-directories') {
        prefs.collapsedDirectories=setClosedDirectories(prefs.collapsedDirectories,fileDirectoryPaths(diffEntries()),value==='expand');
      }
      else if(prefs.collapsedDirectories.includes(value)) prefs.collapsedDirectories=prefs.collapsedDirectories.filter(path=>path!==value);
      else prefs.collapsedDirectories.push(value);
      saveProjects();renderInspector();
      const inspector=$('inspector-content');
      const button=inspector.querySelector(`[data-action="${CSS.escape(action)}"]`);
      (button?.disabled?inspector.querySelector('.directory-buttons button:not(:disabled)'):button)?.focus({preventScroll:true});return;
    }
    case 'change-scope':applyChangeFilter(state.changeFilter.query,value);return;
    case 'clear-change-search':applyChangeFilter('',state.changeFilter.scope);$('change-search').focus();return;
    case 'clear-change-filters':applyChangeFilter();$('change-search').focus();return;
    case 'change-directories': {
      const collapsed=changeDirectories(), entries=diffEntries();
      for(const side of ['index','working']) {
        collapsed[side]=setClosedDirectories(collapsed[side],
          fileDirectoryPaths(entries.filter(entry=>entry.side===side)),value==='expand');
      }
      saveProjects();updateChangeFileLists();return;
    }
    case 'details-directories': {
      const scope=source.closest('.directory-sections');
      for(const folder of scope.querySelectorAll('.path-details')) folder.open=value==='expand';
      refreshDetailsDirectories(scope);return;
    }
    case 'change-group': {
      const layout=changesLayout();
      const selected=selectedEntry();
      if(selected) {
        state.file=selected.item[1];
        state.changeSide=selected.side;
      }
      layout.groupFiles=!layout.groupFiles;
      saveProjects();
      updateChangeFileLists({reveal:true});
      renderDiff();
      return;
    }
    case 'change-directory': {
      const split=value.indexOf(':'), side=value.slice(0,split), path=value.slice(split+1);
      const directories=changeDirectories()[side];
      const index=directories.indexOf(path);
      if(index<0) directories.push(path);
      else directories.splice(index,1);
      saveProjects();
      updateChangeFileLists({sides:[side]});
      const keyPath=CSS.escape(action);
      $('left-panel').querySelector(`[data-action="${keyPath}"],[data-action^="${keyPath}/"]`)?.focus({preventScroll:true});
      return;
    }
    case 'annotate': {
      const target=annotationTarget(selectedEntry());
      if(target) annotateFile(target,{project:p(),current:p,modal,owner:source?.ownerDocument??document,
        icon,esc,highlight,loadPage:loadNativePage,selectCommit});
      return;
    }
    case 'compare-file-local':case 'file-history':case 'revert-file':case 'create-file-patch': {
      const entry=selectedEntry();
      if(!entry) return;
      const path=entry.item[1];
      if(key==='compare-file-local') compareFileWithLocal(path,selectedCommits());
      else if(key==='file-history') {
        resetFilters(path);
        $('log').querySelector('[data-action="filter:path"]').focus({preventScroll:true});
      } else if(key==='revert-file'||key==='create-file-patch') {
        const rows=selectedCommits().filter(row=>row.files.some(item=>item[1]===path));
        const file=selectedCommitEntries(rows,true).find(item=>item.item[1]===path)||{item:entry.item,hunks:[]};
        if(key==='create-file-patch') openCommitPatch(rows,file);
        else if(file.hunks.length) revertSelectedFile(file);
        else toast('No net changes to revert');
      }
      return;
    }
    case 'select-diff-file': {
      const entries=diffEntries(), entry=entries[Number(value)];
      if(entry) {
        selectFile(entry.side||'commit',entry.item[1],true);
        activeDiffSurface()?.querySelector('.diff-file-button')?.focus({preventScroll:true});
      }
      return;
    }
    case 'hunk-prev':case 'hunk-next':navigateHunk(key==='hunk-prev'?-1:1,source,clickCount);return;
    case 'image-preview': {
      const entry = selectedEntry();
      if (entry) selectFile(entry.side || 'commit', entry.item[1]);
      activeDiffSurface()?.querySelector('.diff-file-button')?.focus({preventScroll:true});
      return;
    }
    case 'image-scale': {
      if (value !== 'fit' && value !== 'original') return;
      imagePreview.setScale(value);
      for (const button of activeDiffSurface().querySelectorAll('[data-action^="image-scale:"]')) {
        button.setAttribute('aria-pressed', button.dataset.action === action);
      }
      return;
    }
    case 'diff-mode': {
      if($('diff-window').hidden) state.diffMode=value;
      else diffFloatingMode=value;
      renderDiff();
      activeDiffSurface()?.querySelector(`[data-action="${action}"]`)?.focus({preventScroll:true});return;
    }
    case 'diff-collapse':void toggleDiffCollapse();return;
    case 'diff-window':openDiffWindow();return;
    case 'diff-fullscreen':void showFullscreenDiff();return;
    case 'diff-close-window':closeDiffWindow();return;
    case 'copy':void copyText(commit().hash,'Revision');return;
    case 'copy-revisions':void copyText([...selectedCommits()].reverse().map(row=>row.hash).join('\n'),'Revisions');return;
    case 'copy-message':void copyText(commitMessage(commit()),'Commit message');return;
    case 'create-commit-patch':openCommitPatch(selectedCommits());return;
    case 'copy-commit-patch': {
      const field=$('commit-patch-text');
      void copyText(field.value,'Patch',field);return;
    }
    case 'save-commit-patch':saveCommitPatch();return;
    case 'compare-selected':compareSelectedCommits(selectedCommits());return;
    case 'squash-selected':case 'drop-selected':openBatchHistory(key,selectedCommits());return;
    case 'checkout-revision':checkoutRevision(commit());return;
    case 'browse-revision':openRevisionFiles(commit());return;
    case 'compare-local-revision':compareRevision(commit());return;
    case 'reset-revision':case 'undo-commit':case 'edit-commit-message':case 'fixup-commit':
    case 'squash-commit':case 'drop-commit':case 'push-revision':case 'tag-new':
      openCommitOperation(key,commit());return;
    case 'copy-path':void copyText(selectedEntry()?.item[1],'File path');return;
    case 'cherry-pick':applyCommits(key,selectedCommits());return;
    case 'revert':applyCommits(key,[commit()]);return;
    case 'rebase-interactive':openInteractiveRebase(commit().hash);return;
    case 'stage-file':case 'unstage-file':stage(key==='stage-file','file');return;
    case 'stage-all':case 'unstage-all':
      if(!state.changeFilter.active) stage(key==='stage-all','all');
      return;
    case 'stage-hunk':stage(selectedEntry()?.side==='working','hunk',Number(value));return;
    case 'discard': {
      const entry=selectedEntry();
      if(entry?.side==='working') operationDialog(key,'Discard changes','undo','', 'Discard',
        'Restore unstaged changes in '+entry.item[1]+' from the index?','close-dialog',source?.ownerDocument);
      return;
    }
    case 'storage':
      if (state.storage !== value) closeDiffWindow(false);
      state.storage=value;state.entry='';state.file='';renderWorkspace();return;
    case 'entry':case 'worktree':selectMaster(key,value);return;
    case 'stash-new':case 'shelf-new':
      operationDialog(key,key==='stash-new'?'New stash':'New shelf patch',key==='stash-new'?'stash':'shelf',
        textField('Description','name','Describe the changes'),key==='stash-new'?'Stash changes':'Shelve changes');return;
    case 'stash-apply':case 'stash-pop':case 'shelf-apply': {
      const entry=storageEntry();
      if(entry) applySaved(key==='stash-pop'?'pop':'apply',entry);
      return;
    }
    case 'stash-branch':case 'shelf-rename':
      operationDialog(key,key==='stash-branch'?'Branch from stash':'Rename shelf patch','branch',
        textField(key==='stash-branch'?'Branch name':'Patch name','name','',key==='shelf-rename'?storageEntry().name:''),
        key==='stash-branch'?'Create branch':'Rename');return;
    case 'stash-drop':case 'shelf-delete':
      operationDialog(key,key==='stash-drop'?'Drop stash':'Delete shelf patch','stash','',key==='stash-drop'?'Drop':'Delete',
        'Remove '+storageEntry().name+'?');return;
    case 'worktree-open':case 'worktree-lock':case 'worktree-prune':worktreeAction(key.slice(9));return;
    case 'worktree-add': {
      const available=Object.keys(repo().heads).filter(branch=>!allWorktrees().some(tree=>tree.branch===branch));
      if(!available.length) {toast('Create a branch for the new worktree');return;}
      operationDialog(key,'New worktree','worktrees',textField('Directory path','path','D:\\workspaces\\worktree')+
        selectField('Branch','branch',available),'Create worktree');return;
    }
    case 'worktree-remove':openWorktreeRemoval();return;
    case 'submodules':
      record('git submodule status',p().id==='relay'?' 45a2d337 deps/test-fixtures (heads/main)':'(no submodules)');
      modal('Submodules','layers',p().id==='relay'?facts([['Path','deps/test-fixtures'],['Revision','45a2d337'],['Status','Initialized']]):
        empty('layers','No submodules in this worktree'));return;
    case 'console-toggle':toggleConsole();return;
    case 'terminal-new': {
      const origin=p();if(!origin.native)return;
      if(import.meta.env.MODE==='vscode') {
        void native.openTerminal(origin.id).catch(error=>toast(String(error)));
        return;
      }
      void import('./interactive-terminal').then(({InteractiveTerminal})=>{if(p()!==origin)return;const session=createConsole();session.terminal=new InteractiveTerminal(origin.id);renderConsole();}).catch(error=>toast(String(error)));
      return;
    }
    case 'console-new':rememberConsoleScroll();createConsole();$('console-input')?.focus();return;
    case 'console-session':switchConsoleSession(Number(value));return;
    case 'console-close':closeConsoleSession(Number(value));return;
    case 'close-dialog':closeDialog();return;
  }
}

function validBranch(name) {
  return typeof name==='string'&&name&&name!=='@'&&name!=='__proto__'&&!name.startsWith('-')&&!name.includes('..')&&!name.includes('@{')
    &&!/[\x00-\x20\x7f~^:?*\[\\]/.test(name)&&!name.endsWith('.')
    &&name.split('/').every(part=>part&&!part.startsWith('.')&&!part.endsWith('.lock'));
}

function branchNameError(name,old) {
  if(!validBranch(name)||name==='HEAD') return 'Enter a valid branch name.';
  const heads=Object.keys(repo().heads).filter(branch=>branch!==old);
  if(heads.includes(name)) return 'Branch already exists: '+name;
  if(heads.some(branch=>branch.startsWith(name+'/')||name.startsWith(branch+'/'))) return 'This name conflicts with an existing branch path.';
  return '';
}

function tagNameError(name) {
  if(!validBranch(name)) return 'Enter a valid tag name.';
  const tags=Object.keys(repo().tags);
  if(tags.includes(name)) return 'Tag already exists: '+name;
  if(tags.some(tag=>tag.startsWith(name+'/')||name.startsWith(tag+'/'))) return 'This name conflicts with an existing tag path.';
  return '';
}

function submitCommitOperation(id,values,error) {
  const row=rowsFor(p()).find(row=>row.hash===values.revision);
  if(!row) {error.textContent='The selected commit is unavailable.';return;}
  const {parent,rewrite,undo,push}=commitActions(row);
  const allowed={
    'reset-revision':!detached()&&Object.hasOwn(resetModes,values.mode),'undo-commit':undo,
    'edit-commit-message':rewrite,'fixup-commit':rewrite,'squash-commit':rewrite&&parent,'drop-commit':rewrite&&parent,
    'push-revision':push,'tag-new':true
  };
  if(!allowed[id]) {error.textContent='This action is unavailable for the selected revision.';return;}
  const staged=id==='fixup-commit'?changeEntries().filter(entry=>entry.side==='index'):[];
  if(id==='fixup-commit'&&!staged.length) {error.textContent='Stage changes before creating a fixup commit.';return;}
  if(id==='tag-new') {
    error.textContent=tagNameError(values.name);
    if(error.textContent) return;
  }
  if(Object.values(values).some(value=>!value)) {error.textContent='Complete the required fields.';return;}
  closeDialog();
  switch(id) {
    case 'reset-revision':resetRevision(row,values.mode);break;
    case 'undo-commit':resetRevision(parent,'soft',true);break;
    case 'edit-commit-message':case 'squash-commit':case 'drop-commit':commitHistoryEdit(id,row,values.message);break;
    case 'fixup-commit':createFixup(row,staged);break;
    case 'push-revision':pushRevision(row);break;
    case 'tag-new':
      if(p().native) {void performNative({kind:'tag',name:values.name,oid:row.oid},'Tag created');break;}
      repo().tags[values.name]=row.index;
      branchTreeLayout().collapsed.delete('section:Tags');
      if(!values.name.toLowerCase().includes(state.refQuery.trim().toLowerCase())) state.refQuery='';
      publish(`git tag ${gitPath(values.name)} ${row.hash}`,`Created tag '${values.name}' at ${row.hash}`,`Created tag ${values.name}`);
      break;
  }
}

function validRemoteUrl(value) {
  if(typeof value!=='string'||!value||/[\x00-\x1f\x7f]/.test(value)) return false;
  if(/^[a-z][a-z+.-]*:\/\//i.test(value)) {
    if(/\s/.test(value)) return false;
    try {
      const url=new URL(value);
      return url.protocol==='file:'?url.pathname!=='/':['https:','http:','ssh:','git:'].includes(url.protocol)&&Boolean(url.hostname);
    } catch {return false;}
  }
  return /^(?:[a-z]:[\\/]|[\\/]|\.\.?[\\/]|~[\\/]).+/i.test(value)||
    /^(?:[^@:\s/]+@)?(?:[\w.-]+|\[[\da-f:]+\]):[^\s]+$/i.test(value);
}

function submitOperation(form) {
  if(p().native&&advanced.submit(form)) return;
  const formData=new FormData(form);
  const values=Object.fromEntries([...formData].map(([key,value])=>[key,value.trim()]));
  const id=form.dataset.operation, error=$('operation-error');
  if(id==='worktree-remove') {submitWorktreeRemoval(form,error);return;}
  if(id==='branch-delete') {submitBranchDelete(form,error);return;}
  if(id==='squash-selected'||id==='drop-selected') {rewriteSelectedCommits(id,values,error);return;}
  if(id==='branch-expression') {
    const range=resolveBranchRange(values.expression,rowsFor(p()));
    if(!range) {error.textContent='Enter two known revisions separated by .. (for example, main..HEAD).';return;}
    closeDialog();
    state.branch='range:'+range.label;updateFilters();
    $('log').querySelector('[data-action="filter:branch"]').focus({preventScroll:true});return;
  }
  if(id==='jump-revision') {
    const rows=rowsFor(p()), row=resolveRevision(values.reference,rows);
    if(!row||!logAncestry(rows).has(row.index)) {error.textContent='Enter a unique hash prefix, branch name or tag in this Log.';return;}
    closeDialog();
    if(state.tab!=='log') switchView('log');
    selectCommit(row.hash,true);
    $('log-rows').querySelector('.commit-row.selected')?.focus({preventScroll:true});return;
  }
  if(id==='branch-push'||id==='branch-force-push') {submitPush(form,id==='branch-force-push',error);return;}
  if(id==='rebase-interactive') {
    const plan=interactiveRebasePlan(values.revision);
    if(!plan) {error.textContent='The rebase range has changed.';return;}
    if(plan.rows.some(row=>!values['drop-'+row.index]&&!values['message-'+row.index])) {
      error.textContent='Enter a message for each commit you keep.';return;
    }
    const edits=new Map(plan.rows.map(row=>[row.index,{drop:Boolean(values['drop-'+row.index]),message:values['message-'+row.index]}]));
    if(plan.base===undefined&&[...edits.values()].every(edit=>edit.drop)) {
      error.textContent='Keep at least one commit on the branch.';return;
    }
    closeDialog();
    if(repo().changes.length) {gitFailure(plan.command,'Commit or stash your changes before rebasing.');return;}
    replayCommits(plan,edits);
    publish(plan.command,`Successfully rebased refs/heads/${branchName()}.`,'Interactive rebase complete');return;
  }
  if(p().native&&sampleActions.has(id)) {error.textContent='Available in Sample mode.';return;}
  if(values.revision) {submitCommitOperation(id,values,error);return;}
  if(['branch-new','stash-branch','branch-rename'].includes(id)) {
    error.textContent=branchNameError(values.name,values.old);
    if(error.textContent) return;
  }
  if(['remote-add','remote-edit','remote-remove'].includes(id)) {
    if(id!=='remote-add'&&!findRemote(values.old)) {error.textContent='Remote no longer exists.';return;}
    if(id!=='remote-remove') {
      if(!validBranch(values.name)) {error.textContent='Enter a valid remote name.';return;}
      if(values.name!==values.old&&findRemote(values.name)) {error.textContent='Remote already exists: '+values.name;return;}
      if(!validRemoteUrl(values.url)) {error.textContent='Enter a Git URL or a repository path.';return;}
    }
    changeRemote(id,values);return;
  }
  if(Object.values(values).some(value=>!value)) {error.textContent='Complete the required fields.';return;}
  closeDialog();
  switch(id) {
    case 'path':addProject(pathName(values.path),values.path);break;
    case 'branch-new':newBranch(values.name,values.start);break;
    case 'branch-rename':
      if(Object.hasOwn(repo().heads,values.old)) renameBranch(values.old,values.name);
      break;
    case 'merge':case 'rebase':
      integrate(id,filterLabel('branch',values.ref),refIndex(values.ref));
      break;
    case 'discard':discardChange(selectedEntry()?.item[1]);break;
    case 'stash-new':case 'shelf-new':createSaved(id.split('-')[0],values.name);break;
    case 'stash-branch':case 'stash-drop':case 'shelf-rename':case 'shelf-delete':
      applySaved(id.split('-')[1],storageEntry(),values.name);break;
    case 'worktree-add':worktreeAction('add',values);break;
  }
}

document.addEventListener('pointerdown',startLogColumnDrag);
document.addEventListener('pointerdown',startPaneDrag);
document.addEventListener('pointermove',moveLogColumnDrag);
document.addEventListener('pointermove',movePaneDrag);
function finishWorkspacePointer(event) {
  if(logColumnDrag?.pointer===event.pointerId) {moveLogColumnDrag(event);finishLogColumnDrag(true);}
  if(paneDrag?.pointer===event.pointerId) {
    const key=paneDrag.key;
    movePaneDrag(event);finishPaneDrag(true);
    if(['left','right','window-resize'].includes(key)) refreshAutoDiff();
  }
}
function cancelWorkspacePointer(event) {
  if(logColumnDrag?.pointer===event.pointerId) finishLogColumnDrag(false);
  if(paneDrag?.pointer===event.pointerId) finishPaneDrag(false);
}
document.addEventListener('pointerup',finishWorkspacePointer);
for(const type of ['pointercancel','lostpointercapture']) document.addEventListener(type,cancelWorkspacePointer);
window.addEventListener('blur',()=>{finishLogColumnDrag(false);finishPaneDrag(false);});

document.addEventListener('fullscreenchange',()=>{
  const panel=$('diff-window'), full=document.fullscreenElement===panel;
  closeMenu();
  (full?panel:document.body).append($('popover'),$('dialog'),$('toast'));
  if(!panel.hidden) {
    if(!full) {
      if(paneDrag?.restoreAnchor&&!paneDrag.active) finishPaneDrag(false);
      syncDiffWindowViewport();
    }
    updateDiffWindowLayout();
    if(!paneDrag?.isWindow&&!panel.contains(document.activeElement)) {
      $('diff-window-header').querySelector('[data-action="diff-fullscreen"]')?.focus({preventScroll:true});
    }
  }
});

function workspaceClick(event) {
  const button=event.target.closest('button[data-action]');
  if(button) runAction(button.dataset.action,button,event.detail,event);
  else if(!$('popover').contains(event.target)) closeMenu();
  if(event.target===$('dialog')) closeDialog();
}
document.addEventListener('click',workspaceClick);

document.addEventListener('mousedown',event=>{
  if(event.button===1&&event.target.closest('.project-tab,.console-tab')) event.preventDefault();
});

document.addEventListener('auxclick',event=>{
  if(event.button!==1) return;
  const tab=event.target.closest('.project-tab,.console-tab');
  if(!tab) return;
  event.preventDefault();
  const id=tab.dataset.tabId;
  if(tab.matches('.project-tab')) closeProject(id);
  else closeConsoleSession(Number(id));
});

document.addEventListener('contextmenu',event=>{
  const {target,clientX:x,clientY:y}=event;
  if(target.closest('input,textarea,select,[contenteditable],.code-pane')) {closeMenu();return;}
  if(target.closest('#popover')) return;
  const row=target.closest('.commit-row[data-action^="commit:"],.tree-row[data-action^="branch:"],'+
    '.tree-label[data-action="section:Remotes"],.tree-group[data-action^="remote-source:"],.file-row,.master-row')||
    target.closest('.branch-item')?.querySelector('.tree-row');
  const anchor=row||target.closest('.project-tab')?.querySelector('.project-tab-select');
  if(!anchor) {closeMenu();return;}
  event.preventDefault();
  showContextMenu(anchor,{x,y});
});

function workspaceFocusIn(event) {
  if(activeMenu&&!$('popover').contains(event.target)&&event.target!==activeMenu.anchor) closeMenu();
}
document.addEventListener('focusin',workspaceFocusIn);

document.addEventListener('dblclick',event=>{
  if(event.target.closest('#diff-window-header')&&!event.target.closest('button')) {
    void toggleDiffFullscreen(false);return;
  }
  const file=event.target.closest('.file-row');
  if(file) openDiffWindow(true);
});

document.addEventListener('input',event=>{
  const {id,value}=event.target;
  if(id==='log-search') {
    setLogSearch(value);
    const project=state.project;
    clearTimeout(searchTimers.get(project));
    searchTimers.set(project,setTimeout(()=>rememberSearch(value,project),300));
  } else if(id==='change-search') applyChangeFilter(value,state.changeFilter.scope);
  else if(id==='branch-search') {state.refQuery=value;renderTree();}
  else if(id==='project-search') {
    $('project-options').innerHTML=projectOverview(projects,state,icon,esc,value);
    if(activeMenu) positionMenu(activeMenu.anchor);
  }
  else if(id==='commit-message') state.message=value;
});

document.addEventListener('change',event=>{
  if(event.target.id!=='revision-file') return;
  const row=rowsFor(p()).find(row=>row.hash===event.target.dataset.revision);
  $('revision-preview').textContent=revisionFilePreview(revisionFiles(row).get(event.target.value));
});

function workspaceSubmit(event) {
  const form=event.target;
  if(!['operation-form','commit-form','console-form'].includes(form.id)) return;
  event.preventDefault();
  if(form.id==='operation-form') submitOperation(form);
  if(form.id==='commit-form') createCommit();
  if(form.id==='console-form') executeConsole($('console-input'));
}
document.addEventListener('submit',workspaceSubmit);

$('folder-input').addEventListener('change',event=>{
  const name=event.target.files[0]?.webkitRelativePath.split('/')[0];
  if(name) addProject(name,'Folder: '+name);
});
$('dialog').addEventListener('close',event=>{
  const owner = event.target.ownerDocument;
  if(!$('dialog').open) {branchComparison=null;branchDeletion=null;pushDraft=null;}
  if(!$('dialog').open&&dialogReturn?.isConnected&&owner.activeElement===owner.body) dialogReturn.focus({preventScroll:true});
});

function moveTab(event) {
  if(!event.target.matches('[role="tab"]')||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return false;
  const options=[...event.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
  const index=options.indexOf(event.target), length=options.length, step=event.key==='ArrowLeft'?-1:1;
  const next=options[event.key==='Home'?0:event.key==='End'?length-1:(index+step+length)%length];
  event.preventDefault();
  runAction(next.dataset.action,next);
  $(next.id)?.focus({preventScroll:true});
  return true;
}

function workspaceKeydown(event) {
  const {key,target}=event;
  const control=event.ctrlKey&&!event.altKey&&!event.metaKey, lower=key.toLowerCase();
  if($('dialog').open||event.isComposing) return;
  if(target.id==='change-search'&&!activeMenu) {
    if(key==='Escape'&&(state.changeFilter.active||target.value)) {
      event.preventDefault();applyChangeFilter();return;
    }
    if(key==='Enter'||key==='ArrowDown') {
      event.preventDefault();
      const entry=selectedEntry();
      if(entry) {
        selectFile(entry.side,entry.item[1],true);
        $('left-panel').querySelector('.file-row.selected')?.focus({preventScroll:true});
      }
      return;
    }
  }
  if(control&&lower==='g') {event.preventDefault();runAction('jump-revision');return;}
  if(control&&(event.code==='Backquote'||key==='~'||key==='`')) {event.preventDefault();closeMenu();toggleConsole();return;}
  if(key==='Escape') {
    if(logColumnDrag) {event.preventDefault();finishLogColumnDrag(false);return;}
    if(paneDrag) {event.preventDefault();finishPaneDrag(false);return;}
    if(activeMenu) {event.preventDefault();closeMenu(true);return;}
    if(notifications.dismiss()) {event.preventDefault();return;}
    if(!$('diff-window').hidden&&document.fullscreenElement!==$('diff-window')&&
        (!detachedDiff||target.ownerDocument===detachedDiff.document)) {
      event.preventDefault();
      if(diffWindowMaximized()) void toggleDiffFullscreen();else closeDiffWindow();
      return;
    }
    if(state.compactPanel) {togglePanel(state.compactPanel);return;}
  }
  if(activeMenu) {
    if((activeMenu.point||activeMenu.key==='diff-files')&&key==='Tab') {closeMenu(true);return;}
    if(['ArrowUp','ArrowDown'].includes(key)&&!target.matches('input')) {
      event.preventDefault();
      const buttons=[...$('popover').querySelectorAll('button:not(:disabled)')].filter(button=>!button.closest('[hidden]'));
      const index=buttons.indexOf(target), step=key==='ArrowUp'?-1:1;
      buttons[(index<0&&step<0?buttons.length-1:(index+step+buttons.length)%buttons.length)]?.focus();
    }
    if(key==='ArrowRight'&&target.matches('.menu-directory')) {
      event.preventDefault();setMenuDirectory(target,true);
      target.nextElementSibling.querySelector('button')?.focus();
    }
    if(key==='ArrowLeft'&&target.matches('button')) {
      const parent=target.closest('.menu-subtree')?.previousElementSibling;
      if(target.matches('.menu-directory[aria-expanded=true]')) {event.preventDefault();setMenuDirectory(target,false);}
      else if(parent) {event.preventDefault();parent.focus();}
    }
    if(key==='Enter'&&target.id==='project-search'&&!event.isComposing) {
      event.preventDefault();$('project-options').querySelector('button')?.click();return;
    }
    if(key==='ArrowDown'&&target.id==='project-search') {event.preventDefault();$('popover').querySelector('button')?.focus();}
    return;
  }
  if(target.matches('.diff-file-button,.brand,.branch-quick,#branch-options,[data-action="search-history"]')&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&['ArrowUp','ArrowDown'].includes(key)) {
    event.preventDefault();runAction(target.dataset.action,target);return;
  }
  if(target.id==='console-input'&&['ArrowUp','ArrowDown'].includes(key)) {
    event.preventDefault();consoleHistory(target,key==='ArrowUp'?-1:1);return;
  }
  if(control&&key==='Enter'&&state.tab==='changes'&&!target.closest('#console-drawer')&&!target.matches('input,select,textarea:not(#commit-message)')) {
    event.preventDefault();createCommit();return;
  }
  if(target.id==='log-search'&&key==='Enter') {event.preventDefault();rememberSearch();return;}
  if(handleLogColumnKey(event)||handlePaneKey(event)||moveTab(event)) return;
  if(target.matches('input,textarea,select,[contenteditable]')||target.closest('#console-drawer')||control||event.metaKey||event.ctrlKey) return;
  if(!event.altKey&&/^[1-4]$/.test(key)) {event.preventDefault();switchView(tabs[Number(key)-1][0]);$('workspace').focus();return;}
  if(state.tab==='log') {
    if(target.matches('[data-branch-ref]')&&key==='Delete') {
      event.preventDefault();
      if(!state.selectedBranchRefs.length) selectBranchNode(target.dataset.action);
      updateBranchSelection();openBranchDelete(state.selectedBranchRefs);return;
    }
    if(!event.altKey&&key==='F2'&&target.matches('.tree-row[data-action^="branch:local:"]')) {
      const ref=target.dataset.action.slice(7);
      event.preventDefault();
      if(state.selectedBranchRefs.length<2) runAction('branch-rename:'+ref.slice(6),target);
      return;
    }
    if(key==='F2'&&!event.altKey&&target.matches('.commit-row.selected[data-action^="commit:"]')) {
      event.preventDefault();
      if(state.selectedHashes.length===1&&!p().native) openCommitOperation('edit-commit-message',commit());
      return;
    }
    if(key==='/'&&!event.altKey) {event.preventDefault();$('log-search').focus();return;}
    if((key==='['||key===']')&&!event.altKey) {event.preventDefault();navigateHunk(key==='['?-1:1);return;}
    if(event.altKey&&(key==='ArrowUp'||key==='ArrowDown')) {event.preventDefault();navigateFile(key==='ArrowUp'?-1:1,target);return;}
    if(key==='Enter'&&(target.matches('.commit-row:not([data-action^="expand-run:"])')||target===$('workspace')||target===document.body)) {
      event.preventDefault();openDiffWindow();return;
    }
    if(!event.altKey&&['ArrowUp','ArrowDown','j','k'].includes(key)&&!target.closest('[role=tablist],.code-pane,.filters,#left-panel')) {
      event.preventDefault();
      const view=$('log-table').nativeRows;
      const rows=view?.rows??displayRows(visibleRows());
      const current=commit()?.hash;
      const step=['ArrowUp','k'].includes(key)?-1:1;
      let index=view?(view.indices.get(current)??-1):rows.findIndex(row=>row.hash===current);
      do {index+=step;} while(rows[index]?.folded);
      const next=rows[index];
      if(next) {
        selectCommit(next.hash,true);
        if(target.matches('.commit-row')) $('log-rows').querySelector('.commit-row.selected')?.focus({preventScroll:true});
      }
    }
  } else if(state.tab==='changes'&&!event.altKey) {
    if(['ArrowUp','ArrowDown'].includes(key)&&!target.closest('[role=tablist],.code-pane,.diff-bar')) {
      event.preventDefault();navigateFile(key==='ArrowUp'?-1:1,target);
    } else if(key===' '&&(target.matches('.file-row')||target===$('workspace')||target===document.body)) {
      event.preventDefault();
      const entry=selectedEntry();
      if(entry) stage(entry.side==='working','file');
    }
  }
}
document.addEventListener('keydown',workspaceKeydown);

function bindDetachedDiffEvents(host, options) {
  host.addEventListener('pointerdown',startPaneDrag,options);
  host.addEventListener('pointermove',movePaneDrag,options);
  host.addEventListener('pointerup',finishWorkspacePointer,options);
  for (const type of ['pointercancel','lostpointercapture']) host.addEventListener(type,cancelWorkspacePointer,options);
  host.addEventListener('click',workspaceClick,options);
  host.addEventListener('focusin',workspaceFocusIn,options);
  host.addEventListener('submit',workspaceSubmit,options);
  host.addEventListener('keydown',workspaceKeydown,options);
}

function refreshAutoDiff() {
  const surface=activeDiffSurface();
  const mode=$('diff-window').hidden?state.diffMode:diffFloatingMode||state.diffMode;
  if(['side','unified'].includes(surface?.dataset.layout)&&!surface.hidden&&mode==='auto'&&surface.dataset.layout!==(surface.clientWidth>=860?'side':'unified')) renderDiff();
}

function syncDiffWindowViewport() {
  if(detachedDiff||$('diff-window').hidden||diffWindowMaximized()) return;
  // Native fullscreen exit can resize the viewport while the pointer is still captured.
  if(paneDrag?.active&&paneDrag.restoreAnchor) setDiffWindowBounds(paneDrag.initial,paneDrag.restoreAnchor);
  else setDiffWindowBounds(diffWindowBounds);
}

let compactLayout=compact(), narrowLayout=narrowEditor();
window.addEventListener('resize',()=>{
  if(compactLayout!==compact()||narrowLayout!==narrowEditor()) {
    compactLayout=compact();narrowLayout=narrowEditor();state.compactPanel='';
    rememberLogScroll();renderChrome();renderWorkspace();
  }
  applyPaneLayout();
  if($('log-table')) renderLogWindow($('log-table'));
  syncDiffWindowViewport();
  refreshAutoDiff();
  revealSelectedTab($('project-tabs'));updateColumnDividerValues();updatePaneDividers();
  if(activeMenu?.anchor?.isConnected) positionMenu(activeMenu.anchor,activeMenu.point);
  else if(activeMenu) closeMenu();
});

const nativePageSize = 200;
const nativeFileLimit = 80;
const nativeDiffLimit = 32;

function nativeProject(descriptor) {
  const model = {
    snapshot: {version:0,head:null,branch:null,unborn:true,branches:[],remotes:[],tags:{},changes:[],stash:[],worktrees:[]},
    rows: [], files: new Map(), diffs: new Map(), pending: new Map(), paths:new Map(), nextOffset:0,
    more: false, fetching: false, sequence: 0, running: false, removals:0, authorRequest:0, statusReady:false, loadError:'',
  };
  return {...descriptor, icon:'git', native:model, repo:buildRepository(model.snapshot,model.rows,model.files,model.diffs)};
}

function rebuildNative(project) {
  const model=project.native;
  project.repo=buildRepository(model.snapshot,model.rows,model.files,model.diffs);
  project.repo.shelf=(model.advanced?.shelves||[]).map(item=>({...item,files:[]}));
}

async function openNative(path) {
  try {
    const descriptor=await native.open(path);
    let project=projects.find(item=>item.id===descriptor.id);
    if(!project) {
      project=nativeProject(descriptor);
      projects.push(project);
    }
    project.native.registered=true;
    if(project.id!==state.project) switchProject(project.id);
    else await registerNative(project);
    return project;
  } catch(error) {
    toast(String(error));
  }
}

function refreshNative(project, branchesFirst=false) {
  const model=project.native;
  model.sequence++;
  model.branchesFirst=branchesFirst;
  // Command completion and filesystem notifications wait for the same up-to-date view.
  return model.refreshing??=refreshLatest();

  async function refreshLatest() {
    try {
      let request;
      do {
        request=model.sequence;
        const branches=model.branchesFirst;
        model.branchesFirst=false;
        model.invalidated=null;
        await refreshNativeSnapshot(project,request,branches);
        if (request===model.sequence && model.invalidated?.version>model.snapshot.version) {
          model.branchesFirst=model.invalidated.worktreeVersion<=model.snapshot.version;
          model.sequence++;
        }
      } while(request!==model.sequence);
    } finally {
      model.refreshing=null;
    }
  }
}

const nativePageLimit = 300;

function revisedLog(project,snapshot) {
  const model=project.native;
  if(snapshot.logKey===model.snapshot.logKey) return;
  const limit=Math.min(Math.max(model.nextOffset,nativePageSize),nativePageLimit);
  return native.log(project.id,snapshot.version,0,limit);
}

async function refreshNativeSnapshot(project,request,branchesFirst) {
  const model=project.native;
  try {
    let branchVersion;
    if(!model.snapshot.version) {
      const [snapshot,page]=await native.initialLog(project.id,nativePageSize);
      showNativeSnapshot(project,snapshot,page);
      if(request!==model.sequence) return;
    } else if (branchesFirst) {
      const previous=model.snapshot;
      const [refs,reuseLocal]=await native.branches(project.id,previous.version);
      if(request!==model.sequence) return;
      const page=await revisedLog(project,refs);
      if(request!==model.sequence) return;
      // Make the actual HEAD and refs visible without waiting for working-tree diff statistics.
      const reuse=reuseLocal && model.statusReady && refs.head===previous.head && refs.branch===previous.branch;
      model.statusReady=reuse;
      branchVersion=refs.version;
      showNativeSnapshot(project,{...refs,changes:reuse?previous.changes:[],
        stash:previous.stash,worktrees:previous.worktrees},page);
      if (reuse) return;
    }
    const [snapshot,extra]=await Promise.all([native.status(project.id),workspaceTool(project.id,{op:'overview'})]);
    if(request!==model.sequence) return;
    const page=await revisedLog(project,snapshot);
    if(request!==model.sequence) return;
    model.advanced=extra;
    model.statusReady=true;
    showNativeSnapshot(project,snapshot,page,branchVersion===snapshot.version&&!page);
  } catch(error) {
    if(request===model.sequence&&project.id===state.project&&!model.running) {
      const message=String(error);
      if(message.includes('repository changed')||message.includes('index is busy')) {
        await new Promise(resolve=>setTimeout(resolve,280));
        if(project.id===state.project&&request===model.sequence) model.sequence++;
      } else reportNativeLoadError(project,message);
    }
  }
}

function showNativeSnapshot(project,snapshot,page,logCurrent=false) {
  const model=project.native;
  const keepStash=state.project===project.id&&state.tab==='stash'&&state.storage==='stash'&&
    model.statusReady&&$('saved-files')&&!model.pending.size&&
    model.files.has(revisionFilesKey(storageEntry()?.oid,true))&&
    model.snapshot.stash.length===snapshot.stash.length&&snapshot.stash.every((entry,i)=>
      entry.oid===model.snapshot.stash[i].oid&&entry.name===model.snapshot.stash[i].name);
  if(snapshot.version!==model.snapshot.version) {
    for(const key of model.diffs.keys()) if(!key.startsWith('["revision",')&&!key.startsWith('["stash",')) model.diffs.delete(key);
  }
  if(page) {
    model.rows=page.rows;
    model.nextOffset=page.nextOffset;
    model.more=page.more;
  }
  model.snapshot=snapshot;
  model.loadError='';
  rebuildNative(project);
  if(rememberOverview(project)) saveProjects();
  if(state.project===project.id) {
    rememberLogScroll();
    renderChrome();
    if(keepStash) return;
    if(state.tab!=='log'||page||!$('log-table')) renderWorkspace();
    else if(!logCurrent) refreshLogRefs();
  } else renderChrome();
}

function refreshLogRefs() {
  const selected=state.selectedHashes;
  const scroll=$('tree-items').closest('.side-body');
  const top=scroll.scrollTop;
  renderTree();
  scroll.scrollTop=top;
  renderRows();
  // A ref move can change the visible selection, but a retained commit's files and diff are immutable.
  if(selected!==state.selectedHashes || !$('log-table').nativeRows ||
      $('commit-files')?.getAttribute('aria-busy')!=='false'||p().native.pending.size) {
    renderInspector();
    renderDiff();
    return;
  }
  const labels=$('inspector-content').querySelector('.detail-ref');
  if(labels) labels.innerHTML=commit()?.refs.map(renderRef).join('')||'';
}

function reportNativeLoadError(project,message) {
  if(!project.native.statusReady) {
    project.native.loadError=message;
    renderWorkspace();
  }
  toast(message);
}

async function loadNativePage() {
  const project=p(), model=project.native;
  if(!model?.more||model.fetching) return;
  model.fetching=true;
  const version=model.snapshot.version, sequence=model.sequence;
  try {
    const page=await native.log(project.id,version,model.nextOffset,nativePageSize);
    if(sequence!==model.sequence) return;
    const loaded=new Set(model.rows.map(row=>row.oid));
    model.rows.push(...page.rows.filter(row=>!loaded.has(row.oid)));
    model.nextOffset=page.nextOffset;
    model.more=page.more;
    rebuildNative(project);
    if(p()===project&&state.tab==='log') renderLogContents();
  } catch(error) {
    if(p()===project) toast(String(error));
  } finally {model.fetching=false;}
}

function setLimited(map,key,value,limit,keep,removed) {
  map.delete(key);
  map.set(key,value);
  const capacity=Math.max(limit,keep?.size||0);
  if(map.size<=capacity) return;
  for(const candidate of map.keys()) {
    if(!keep?.has(candidate)) {
      map.delete(candidate);
      removed?.(candidate);
    }
    if(map.size<=capacity) break;
  }
}

async function ensureNativePath(path) {
  const project=p(), model=project.native;
  if(!model.snapshot.version) return;
  const record=model.paths.get(path)||{hits:new Set(),checked:new Set(),running:false};
  if(!model.paths.has(path)) setLimited(model.paths,path,record,12);
  if(record.running) return;
  const remaining=model.rows.map(row=>row.oid).filter(oid=>!record.checked.has(oid));
  if(!remaining.length) return;
  record.running=true;
  try {
    for(let offset=0;offset<remaining.length;offset+=nativePageSize) {
      const batch=remaining.slice(offset,offset+nativePageSize);
      const matches=await native.pathHistory(project.id,path,batch);
      for(const oid of batch) record.checked.add(oid);
      for(const oid of matches) record.hits.add(oid);
      if(p()!==project||state.path!==path) break;
    }
  } catch(error) {
    if(p()===project&&!String(error).includes('repository changed')) toast(String(error));
    return;
  } finally {record.running=false;}
  // A page may have arrived while checking this batch. Include its unchecked rows.
  if(p()===project&&state.tab==='log'&&state.path===path) renderLogContents();
}
function ensureNativeFiles(revisions, stash = false) {
  const project=p(), model=project.native;
  if(!model||!model.snapshot.version) return;
  model.visibleFileRevisions=new Set(revisions.map(revision=>revisionFilesKey(revision,stash)));
  for(const revision of revisions) {
    const key=revisionFilesKey(revision,stash), pendingKey='files:'+key;
    if(model.files.has(key)||model.pending.has(pendingKey)) continue;
    const pending=native.files(project.id,revision,stash).then(files=>{
      setLimited(model.files,key,files,nativeFileLimit,model.visibleFileRevisions);
      if(p()!==project||!model.visibleFileRevisions.has(key)) return;
      if([...model.visibleFileRevisions].some(id=>!model.files.has(id))) return;
      if(state.tab==='log') {renderInspector();renderDiff();}
      if(state.tab==='stash') renderStorage();
    }).catch(error=>{
      if(p()===project&&model.visibleFileRevisions.has(key)) toast(String(error));
    }).finally(()=>model.pending.delete(pendingKey));
    model.pending.set(pendingKey,pending);
  }
}

function prepareNativeDiff(entry) {
  const project=p(), model=project.native;
  if(!model) return true;
  const path=entry.item[1];
  const side=entry.side||(state.tab==='stash'?'stash':'revision');
  const revisions=entry.revision?[entry.revision]:side==='revision'?
    selectedCommits().filter(row=>row.files.some(file=>file[1]===path)).map(row=>row.oid):[null];
  let ready=true;
  for(const revision of revisions) {
    const key=diffKey(side,revision,path);
    if(model.diffs.has(key)) continue;
    ready=false;
    const version=model.snapshot.version;
    const pendingKey=entry.side?version+':'+key:key;
    pendingPreviewKeys.add(pendingKey);
    if(model.pending.has(pendingKey)) continue;
    const pending=native.diff(project.id,version,side,revision,path).then(patch=>{
      if(version!==model.snapshot.version&&entry.side) return;
      setLimited(model.diffs,key,patch,Math.max(nativeDiffLimit,revisions.length),null,project.repo.updateDiff);
      project.repo.updateDiff(key);
    }).catch(error=>{
      if(p()!==project||version!==model.snapshot.version) return;
      if(String(error).includes('repository changed')) return;
      setLimited(model.diffs,key,null,nativeDiffLimit,null,project.repo.updateDiff);
      project.repo.updateDiff(key);
      if(pendingPreviewKeys.has(pendingKey)) toast(String(error));
    }).finally(()=>{
      model.pending.delete(pendingKey);
      // Older requests may fill the cache, but only the last visible result repaints the diff.
      if(p()===project&&pendingPreviewKeys.delete(pendingKey)&&!pendingPreviewKeys.size&&model.diffs.has(key)) renderDiff();
    });
    model.pending.set(pendingKey,pending);
  }
  return ready;
}

function nativeSessionFor(project) {
  if(p()===project) {
    const active=activeSession();
    if(active&&!active.terminal)return active;
    return getConsoles().sessions.find(session=>!session.terminal)||createConsole(!active);
  }
  const consoles=projectViews.get(project.id)?.consoles;
  return consoles?.sessions.find(session=>session.id===consoles.active);
}

const syncLabels = {fetch:'Fetch', pull:'Pull', push:'Push'};
const branchLabels = {
  checkout:'Switch branch', checkoutRevision:'Check out revision', trackBranch:'Track branch',
  newBranch:'Create branch', renameBranch:'Rename branch', deleteBranch:'Delete branch',
};

function branchTask(action) {
  if (action.kind==='checkoutWithWorktree') {
    return {label:'Remove worktree and switch to '+action.branch, detail:action.path, inspect:true};
  }
  if (action.kind==='deleteBranchWithWorktree') {
    return {label:'Delete branch and worktree', detail:action.path, inspect:true};
  }
  if (action.kind==='branchBatch') {
    if (!action.actions.every(item=>item.kind==='deleteBranch'||item.kind==='deleteBranchWithWorktree')) return;
    const count=action.actions.filter(item=>item.kind==='deleteBranchWithWorktree').length;
    if(count) return {label:'Delete branches and worktrees',detail:action.actions.length+' branches · '+count+' worktree(s)'};
    return {label:'Delete branches', detail:action.actions.length+' branches'};
  }
  const label=branchLabels[action.kind];
  if(label) return {label, detail:[action.remote,action.branch||action.oid].filter(Boolean).join('/')};
}

async function performNative(action, message='', onSuccess) {
  const project=p(), model=project.native;
  if(model.running) {toast('Git is already running in this project');return false;}
  model.running=true;
  const session=nativeSessionFor(project);
  const branch = branchTask(action);
  const label = branch?.label || syncLabels[action.kind];
  const detail = branch?.detail || [action.remote, action.target || action.branch].filter(Boolean).join('/') || project.path;
  const task = label && notifications.start(label, project.name, detail, {origin:project.id, sessionId:session?.id, inspect:branch?.inspect});
  const addResult=(command,result='',exit=0)=>{
    const item={command,result,exit};
    if(session) {
      session.output.push(item);
      if(session.output.length>250) session.output.shift();
      session.scrollTop=Infinity;
    }
    return item;
  };
  let item, commandFinished=false;
  const update=()=>{
    if(p()===project&&activeSession()===session) updateConsoleOutput();
  };
  let succeeded=false;
  try {
    const code=await native.action(project.id,action,event=>{
      if(event.stream==='command') {item=addResult(event.text);commandFinished=false;}
      else {
        item??=addResult('Git');
        if(event.stream==='exit') {item.exit=event.exit;commandFinished=true;}
        else {
          if(event.stream==='stderr'&&task) task.progress(event.text);
          const text=task&&event.stream==='stderr'?event.text.replace(/^[^\n\r]*%\s*\(\d+\/\d+\)[^\n\r]*\r(?!\n)/gm,''):event.text;
          if(!text) return;
          if(item.result.length<384000) item.result+=text;
        }
      }
      update();
    });
    succeeded=code===0;
    if (!succeeded) {
      const lines=item?.result.trim().split(/[\r\n]+/)||[];
      task?.fail(lines.find(line=>/^(error:|fatal:|\s*!\s*\[rejected\])/i.test(line))||
        lines.at(-1)||'Git exited with code '+code+'. See Console for details.');
    }
    if(succeeded) {
      onSuccess?.(project);
      if(message&&p()===project) toast(message);
    } else if(p()===project) {
      if(!state.consoleOpen) toggleConsole();
      toast(action.kind==='branchBatch'?'Some branch operations failed. See Console for details.':'Git exited with code '+code);
    }
  } catch(error) {
    task?.fail(error);
    if(!item||commandFinished) item=addResult('Git');
    item.result+='\n'+String(error);
    item.exit=1;
    if(p()===project) toast(String(error));
    update();
  } finally {
    model.running=false;
    if(action.kind!=='console') await refreshNative(project,Boolean(branch));
    if(succeeded) task?.complete();
  }
  return succeeded;
}

let pendingCheckout;
async function nativeCheckout(ref) {
  const project=p(), model=project.native;
  const remote=ref.startsWith('remote:')?remoteBranch(ref):null;
  const branch=ref.startsWith('local:')?ref.slice(6):remote?.name;
  if(!branch) {toast('Select a local or remote branch');return;}
  const request=pendingCheckout={project,branch};
  if(remote&&!model.snapshot.branches.some(item=>item.name===branch)) {
    return performNative({kind:'trackBranch',branch,remote:remote.source.name},'Tracking branch checked out');
  }
  // Registration can change outside Gitroom, even while the branch list stays the same.
  const plan=await workspaceTool(project.id,{op:'checkoutTarget',branch}).catch(error=>{
    if(p()===project&&pendingCheckout===request) toast(String(error));
  });
  if(p()!==project||pendingCheckout!==request||plan===undefined||$('dialog').open) return;
  if(!plan) return performNative({kind:'checkout',branch},'Branch checked out');
  if(removingWorktrees.has(plan.path)) {toast('Worktree removal is already running.');return;}
  deletionDialog.checkout(plan,pathName(plan.path),async()=>{
    closeDialog();
    const opened=await openNative(plan.path);
    if(opened&&p()===opened&&plan.incoming.changes) switchView('changes');
  },choices=>{
    closeDialog();
    if(p()!==project||pendingCheckout!==request||removingWorktrees.has(plan.path)) return;
    const {path,tip,source,sourceBranch,current,incoming}=plan;
    const message='Switched to '+branch+(incoming.changes?' · Worktree changes applied':'')+
      (choices.currentChoice==='stash'?' · Previous changes in Stashes':'');
    removingWorktrees.add(path);
    refreshWorktreeList();
    void performNative({kind:'checkoutWithWorktree',branch,path,tip,source,sourceBranch,current,incoming,...choices},message).then(success=>{
      removingWorktrees.delete(path);
      if(success||!project.repo.worktrees.some(tree=>tree.path===path)) forgetRemovedWorktree(path);
      refreshWorktreeList();
    });
  });
}

function nativeSync(kind) {
  if(kind==='fetch') {
    const remote=branchPushRemote(repo().branch);
    return performNative({kind:'fetch',remote:remote?.name,prune:false},'Fetch complete');
  }
  if(detached()||!repo().branch) {toast('Check out a local branch first');return;}
  const branch=repo().branch, counts=repo().tracking[branch], remote=branchPushRemote(branch)?.name;
  if(!remote) {toast('Configure a remote before synchronizing');return;}
  const target=counts?.branch||branch;
  return performNative({kind:'pull',remote,branch:target},'Pull complete');
}

function nativeStage(shouldStage,scope,hunkIndex) {
  const entry=selectedEntry(), kind=shouldStage?'stage':'unstage';
  if(scope==='all') return performNative({kind},shouldStage?'All changes staged':'All changes unstaged');
  if(!entry) return;
  const path=entry.item[1];
  if(entry.item[0]==='U') {toast('Resolve the merge conflict before staging');return;}
  if(scope==='hunk') {
    const hunk=entry.hunks.find(hunk=>hunk.index===hunkIndex);
    if(!hunk?.token) {toast('This change supports file-level staging');return;}
    return performNative({kind:'hunk',path,side:entry.side,token:hunk.token,version:p().native.snapshot.version},
      shouldStage?'Hunk staged':'Hunk unstaged');
  }
  return performNative({kind,path},shouldStage?'File staged':'File unstaged',project=>{
    const view=p()===project?state:projectViews.get(project.id);
    if(view) {view.file=path;view.changeSide=shouldStage?'index':'working';}
  });
}

function nativeStash(operation,entry,name) {
  if(!entry) return;
  return performNative({kind:'stash',operation,index:Number(entry.id.slice(7,-1)),oid:entry.oid,branch:name||undefined},'Stash updated');
}

async function registerNative(project) {
  try {
    await ensureNativeRegistration(project);
    void refreshGitAuthor(project);
    await refreshNative(project);
  } catch(error) {
    if(p()===project) reportNativeLoadError(project,String(error));
  }
}

async function refreshGitAuthor(project) {
  const model=project.native;
  const request=++model.authorRequest;
  const author=await native.author(project.id).catch(()=>null);
  if(request!==model.authorRequest) return;
  const changed=model.author?.email!==author?.email;
  model.author=author;
  if(project!==p()) return;
  renderGitAuthor(author);
  const view=$('log-table')?.nativeRows;
  if(changed&&view&&state.logOptions.highlight.mine) refreshVisibleCommits(view);
}

async function ensureNativeRegistration(project) {
  if(project.native.registered) return;
  const descriptor=await native.open(project.path);
  if(descriptor.id!==project.id) throw Error('Repository location changed: '+project.path);
  project.native.registered=true;
}

async function openProjectInExplorer(id) {
  const project=projects.find(item=>item.id===id);
  if(!project?.native) return;
  try {
    await ensureNativeRegistration(project);
    await native.openInExplorer(project.id);
  } catch(error) {
    toast(String(error));
  }
}

export async function initializeWorkspace(preferences) {
  loadProjects(preferences);
  if(!native.active) applyThemeMode(currentThemeMode());
  if(!native.active) for(const project of projects) project.repo??=sampleRepository(project);
  renderChrome();
  renderWorkspace();
  if(native.active) {
    native.onOpen?.(path=>void openNative(path));
    native.listen((id,version,worktreeVersion,configChanged)=>{
      const project=p();
      if(project?.id!==id) return;
      if(configChanged) void refreshGitAuthor(project);
      const model=project.native;
      if(version<=model.snapshot.version) return;
      if(model.refreshing) model.invalidated={version,worktreeVersion};
      else if(!model.running&&!model.removals) void refreshNative(project,worktreeVersion<=model.snapshot.version);
    },toast);
    window.addEventListener('focus',()=>{
      const project=p();
      if(project?.native?.registered) void refreshGitAuthor(project);
    });
    if(p().native) await registerNative(p());
  }
}

