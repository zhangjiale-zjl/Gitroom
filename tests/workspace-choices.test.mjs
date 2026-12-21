import assert from 'node:assert/strict';
import test from 'node:test';
import { projectOverview, rememberOverview } from '../src/project-overview.js';
import { changePathLabel, newChangeFilter } from '../src/change-filter.js';
import { parseTaskProgress } from '../src/task-notifications.js';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;');

test('the switcher searches last known branches without reading inactive changes', () => {
  const project = {id:'one', name:'Project', path:'D:/work', native:{statusReady:true, snapshot:{version:1}},
    repo:{changes:[{}],branch:'topic/codec',tracking:{'topic/codec':{ahead:1,behind:0}}}};
  assert.equal(rememberOverview(project),true);
  assert.equal(rememberOverview(project),false);
  const restored = {...project, native:{snapshot:{version:0},summary:project.native.summary},repo:{}};
  const state = {age:['one'],openProjects:['one'],project:'one',pin:new Set()};
  const show = query => projectOverview([restored],state,()=>'',escape,query);
  assert.match(show('CODEC'),/topic\/codec/);
  assert.match(show('work'),/↑1/);
  assert.match(show('Project'),/1 file/);
  assert.doesNotMatch(show('abc'),/project-option/);
});

test('an unloaded repository never appears clean or injects markup', () => {
  const entry={id:'closed',name:'<test>',path:'D:/archived',native:{snapshot:{version:0}},repo:{}};
  const state={age:['closed'],openProjects:[],pin:new Set()};
  const html=projectOverview([entry],state,()=>'',escape);
  assert.match(html,/&lt;test>/);
  assert.doesNotMatch(html,/Clean|<test>/);
});

test('tracking filters distinguish staged additions from untracked files and escape matches', () => {
  const index={side:'index',item:['A','src/a.txt']};
  const local={side:'working',item:['M','src/a.txt']};
  const added={side:'working',item:['A','src/b.txt']};
  const entries=[index,local,added];
  assert.deepEqual(newChangeFilter('SRC\\','tracked').entries(entries),[index,local]);
  assert.deepEqual(newChangeFilter('src/','untracked').entries(entries),[added]);
  const path='src/<raw>.txt';
  assert.equal(changePathLabel(path,0,path.length,'<raw>',escape),'src/<mark>&lt;raw></mark>.txt');
});

test('task progress uses the most recent Git phase, with no guessed percentages', () => {
  const percent = 73;
  assert.deepEqual(parseTaskProgress('remote: Counting objects: 100% (4/4)\rReceiving objects:  73% (73/100)\r'),
    {phase:'Receiving objects',percent});
  assert.equal(parseTaskProgress('fatal: permission denied'),undefined);
  assert.equal(parseTaskProgress('remote: 125% (1/1)'),undefined);
  assert.equal(parseTaskProgress('Writing objects: 103% (103/100)'),undefined);
});
