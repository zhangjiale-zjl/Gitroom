const vscode = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const pollMs = 100, deadlineMs = 90000;

exports.run = async function () {
  const base = process.env.GITROOM_QA;
  assert.ok(vscode.workspace.isTrusted);
  const extension = vscode.extensions.getExtension('zhangjiale-zjl.gitroom');
  assert.ok(extension, 'Gitroom VSIX installation missing');
  assert.ok(extension.extensionPath.startsWith(path.join(base, 'extensions')));
  await vscode.commands.executeCommand('gitroom.open');
  assert.ok(extension.isActive);
  const activated = Date.now() + deadlineMs;
  while(vscode.window.tabGroups.activeTabGroup.activeTab?.label !== 'Gitroom' && Date.now() < activated) await delay(pollMs);
  assert.equal(vscode.window.tabGroups.activeTabGroup.activeTab?.label,'Gitroom');
  const signal = name => fs.writeFileSync(path.join(base, name), '');
  const requested = name => fs.existsSync(path.join(base, name));
  const terminalCheck = vscode.window.onDidOpenTerminal(terminal => {
    if (terminal.name !== 'Gitroom · sample 中文') return;
    const cwd = terminal.creationOptions.cwd;
    assert.equal(typeof cwd === 'string' ? cwd : cwd?.fsPath, path.join(base, 'sample 中文'));
    terminal.dispose();
    signal('terminal');
  });
  signal('opened');
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    if (requested('finish')) {
      terminalCheck.dispose();
      return;
    }
    for (const mode of ['light', 'dark', 'system']) {
      const applied = mode + '-applied';
      if (requested(mode) && !requested(applied)) {
        await vscode.workspace.getConfiguration('gitroom').update('theme', mode, vscode.ConfigurationTarget.Global);
        signal(applied);
      }
    }
    if (requested('switch') && !requested('switched')) {
      await vscode.commands.executeCommand('gitroom.openRepository', vscode.Uri.file(path.join(base, 'sample 中文')));
      signal('switched');
    }
    if (requested('reopen') && !requested('reopened')) {
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
      await vscode.commands.executeCommand('gitroom.open');
      signal('reopened');
    }
    await delay(pollMs);
  }
  throw new Error('Gitroom test driver timed out');
};
