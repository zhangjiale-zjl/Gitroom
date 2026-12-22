# Gitroom

面向 Windows 的本地 Git 工作台。桌面版和 [VS Code 扩展](vscode/README.md) 共用工作区界面与 Rust Git 引擎。可在浏览器中体验 [交互原型](Gitroom.html)。产品范围见 [设计文档](docs/design.md)。

## 在 VS Code 中使用

在 Windows x64 上从 VS Code 扩展面板的更多操作菜单选择 **从 VSIX 安装…**，选择 `vscode/output/` 下生成的安装包。打开受信任的本地工作区，按 `Ctrl+Shift+P` 运行 **Gitroom: Open Gitroom**。也可使用源代码管理栏的 Gitroom 按钮，或右键资源管理器内的目录选择 **Open Repository in Gitroom…**。

扩展在编辑器标签页中运行，按工作区保存项目历史和布局。主题默认跟随 VS Code，可通过 `gitroom.theme` 修改。较窄的编辑器会收起 Log 右侧详情栏，可用上方的右面板按钮展开。终端由 VS Code 提供，Diff 可在编辑器内浮动和放大。

## 打开仓库

双击 [Gitroom.exe](Gitroom.exe) 启动桌面端。首次启动时选择 **Choose directory…** 或 **Open by path…** 打开本地 Git 仓库。之后启动会恢复你打开过的仓库标签和当前项目。项目打开后先显示分支和提交日志，后台读取工作区改动、增删行数及其他仓库状态。悬停在 **Gitroom → Recent projects** 上可展开二级菜单并直接切换项目。用键盘时，按右方向键进入二级菜单，按左方向键返回。点击项目标签旁的 **+**，可按项目名、路径或分支搜索已打开和最近使用的仓库，也可打开其他目录。列表展示最近一次读取到的分支、改动文件数和同步状态。浏览器里的 [交互原型](Gitroom.html) 提供三个演示仓库。

按住顶部项目标签左右拖动，松开后保存排列顺序。拖到标签栏两端会自动横向滚动，按 `Esc` 或拖离标签栏松手可取消。聚焦项目标签后也可用 `Shift + ← / →` 移动。排序保留当前仓库和最近访问顺序。

在顶部项目标签或 **Worktrees** 列表项上右键，选择 **Open in File Explorer**，即可在 Windows 文件资源管理器中打开对应的工作树根目录。

点击右下角的 **Notifications** 打开右侧任务面板。面板按仓库显示分支操作、移除工作树和 Fetch、Pull、Push 的进度、耗时与结果。Git 报告进度时会显示百分比。**Open console** 打开任务对应仓库的命令记录，**Clear finished** 清除已完成和失败的记录。

切换分支后，顶栏和分支树先显示 Git 确认的当前分支，**Changes** 在后台更新文件列表和行数。多选本地分支删除时，Gitroom 按删除方式分批执行，保留未合并检查和工作树保护。部分删除失败时，分支树显示实际保留的分支，**Console** 列出失败原因。

在 **Worktrees** 选中工作树，右侧显示分支、最近提交、锁定原因和本地文件改动。增删行数为暂存区与工作区的合计。确认 **Remove** 后，Gitroom 在后台移除工作树及其目录。如果本地改动阻止移除，可在通知中点击 **Inspect files** 查看相关文件。

桌面版底部状态栏显示当前项目有效的 Git 提交作者和邮箱。信息按工作树读取，悬停可查看完整值。

桌面窗口右上角的最小化、最大化或还原、关闭按钮与项目标签位于同一行。拖动顶栏空白处可移动窗口，双击可在最大化和还原之间切换。

首次点击主窗口右上角的 **×** 时，选择 **Run in background** 将窗口收进系统托盘，或选择 **Quit Gitroom** 结束应用。**Use this choice by default** 默认勾选，确认后，以后点击 **×** 会直接执行所选操作。取消勾选后，每次关闭都会询问，并预选上次确认的方式。

打开左上角 **Gitroom → Settings… → Appearance & Behavior**。在 **Appearance** 选择 System、Light 或 Dark 主题，在 **System Settings** 选择后台运行或退出，以及是否每次关闭时询问。**Apply** 应用修改，**OK** 保存并关闭。仓库选择页和托盘右键菜单也可打开同一设置窗口。单击托盘图标可恢复后台窗口。

拖动 **Settings** 的标题栏可在应用内移动窗口，拖动边缘或角落可调整大小。双击标题栏或使用右上角的按钮可最大化或还原。

**Changes** 中的 **Staged** 和 **Unstaged** 独立统计增删行数。点击 **Local changes** 右侧的文件夹按钮，可在目录树和平铺列表之间切换。分组和目录展开状态按项目保存。用路径或文件名搜索，再用 **All / Tracked / Untracked** 筛选。筛选期间可以操作单个文件或改动块，清空筛选后可批量暂存或取消暂存。**Commit** 提交完整暂存区，按钮旁会提示被筛选隐藏的已暂存文件数。

文本 Diff 默认用 **Split** 并排显示，支持切换到 **Unified**。在未暂存的文本差异中，可按改动块暂存。**Console** 显示 Git 命令、输出和退出码。**Stashes** 提供保存、应用、弹出、创建分支和删除操作。

顶部的分支切换菜单按分支前缀分组，并展开当前分支所在目录。**Log → Branch** 按本地分支、远端和标签分组。**Log → Path** 可选单文件，也可筛选整个目录的提交。Diff 文件选择、Stashes 文件列表、Changelists 文件分配、Shelf 文件选择、冲突文件和 Submodules 均按路径分组。原型中的文件比较列表也按路径分组。

**Log → Graph** 用彩色轨道显示已加载提交的分岔和合并，轨道之间用斜直线连接。分支较多时自动调整图列宽度。支持按提交时间或拓扑顺序浏览，以及第一父链和隐藏合并提交等筛选。分支树用于选择和筛选，切换工作分支使用分支右键菜单的 **Checkout** 或顶部的分支菜单。

目标分支已在其他工作树中检出时，**Open worktree** 直接打开该目录。选择移除并切换，会将该工作树的已暂存、未暂存和未跟踪文件带到当前目录，保留分支及其上游。当前目录有改动时，须主动选择 **Stash** 或 **Discard**。前者在 **Stashes** 保留原改动，后者需要再次确认丢弃，包括未跟踪文件。两种选择都只针对当前目录。

目标工作树的忽略项不会迁移，删除它们需要单独确认。当前目录中的嵌套仓库原地保留。迁移遇到冲突时，请先查看 **Console** 和 **Stashes**。原改动的恢复副本标记为 `Gitroom before switching to`，目标工作树的恢复副本标记为 `Gitroom transfer from`。

开发与验收遵循[数据安全规范](CONTRIBUTING.md)。

**Log** 默认显示 **Hash** 列。每个项目分别保存列的显隐、顺序、宽度，以及显示、高亮和提交图选项。下次打开项目时恢复上次选择。**My commits** 根据当前工作树的 Git 作者邮箱高亮提交，修改作者配置后自动更新。

在 **Log** 的 **Changed files** 中右键文本文件，或在文本 Diff 工具栏选择 **Annotate**，可查看每一行的作者、时间和来源提交。选中一行后，用 **Show in Log** 定位提交，用 **Previous revision** 查看该行改动前的文件，用 **Back** 返回。支持最大 2 MiB、最多 30,000 行的已提交 UTF-8 普通文本文件。

连续浏览已加载的提交时，Gitroom 复用提交图和可见行。折叠 Diff 后选择其他提交只加载变更文件清单，展开时读取所选文本文件的补丁。Changes 的大型文件列表按滚动位置加载界面元素，目录的增删行数始终覆盖全部子文件。

Log 右侧的 **Changed files** 默认按目录分组。点击文件夹按钮可切换平铺列表，选择按项目保存。目录树的双箭头按钮可全部展开或全部折叠。**Changes** 的按钮同时控制 Staged 和 Unstaged，**Changed files** 的按钮控制所选提交的文件列表。也可在分支栏、分支与路径下拉菜单、Diff 文件选择和按目录组织的文件对话框中批量操作。

在 **Log → Changed files**、**Changes** 或 **Stashes** 选择 PNG、JPEG 或 WebP 图片，可在停靠、浮动或全屏 Diff 中并排查看。**Changes** 的 **Staged** 对比 HEAD 与暂存区，**Unstaged** 对比暂存区与工作树。**Stashes** 对比 stash 的基准提交与保存内容，包含 stash 中的未跟踪图片。两侧分别标注格式、像素尺寸和文件大小，透明区域以棋盘格显示。支持 **Fit** 和 **100%**，新增或删除的图片只显示存在的一侧。预览按需读取，每侧最多 8 MiB、8,388,608 像素，单边最长 8192 像素。

桌面版 Diff 工具栏的 **Open floating Diff** 会打开独立窗口。拖动标题栏可移出主窗口或拖到其他显示器，关闭浮窗后回到停靠 Diff。浮窗内也可切换文件、缩放图片和全屏。

**Changes**、**Changed files**、**Stashes** 和分支文件对比的目录行在右侧显示该目录及其子目录内所有文件的增删行数。折叠目录时也会显示汇总。**Changes** 按暂存区和工作区分别统计。

在 **Stashes** 中，上下拖动文件列表与 Diff 之间的分隔线可调整两边的高度。聚焦分隔线后也可用上下方向键调整。高度按项目保存。

分支树中按住 **Ctrl** 点击可增减选中项，按住 **Shift** 点击可选中两个分支之间可见的分支。右键两个分支可比较提交历史或查看文件 Diff。多选菜单还提供更新和批量删除，删除也可用 **Alt+Delete**。删除远端分支时，勾选 **Local** 可一并删除对应本地分支，勾选 **Local + Worktree** 还会移除它所在的关联工作树及整个目录。两类选项默认均关闭。Gitroom 会先检查关联工作树和分支，远端删除成功后才清理本地。批量操作的结果可在 Console 查看。

右键本地分支选择 **Delete**。带 **Worktree** 标签的分支可勾选一并删除关联工作树。批量删除时，**Select all** 勾选全部可选的关联工作树和对应本地分支，**Clear all** 清空这些选项。已锁定的工作树、当前分支和主工作树受保护。

右键关联工作树选择 **Remove**，默认只移除工作树。勾选 **Also delete local branch** 会同时删除它检出的本地分支，远端分支保留。移除工作树会删除整个目录，包括被 Git 忽略的文件。

两种入口都先核对工作树和分支的状态。存在待提交改动或未跟踪文件时，Gitroom 会保留工作树和分支。**Force delete unmerged branches** 仅允许删除未合并分支，需单独勾选。Console 列出各项结果。

从工具栏或本地分支右键打开 **Push**，选择远端并输入或选择目标分支。**Files** 按目录显示从本地记录的远端目标提交到待推送提交的净差异，点击文件查看补丁。**Commits** 列出提交。需要最新的远端基准时先执行 **Fetch**。

**Set as upstream** 将所选目标设为上游。**Run Git hooks** 默认勾选，取消勾选仅跳过本次推送的本地 pre-push 钩子。Push 旁的箭头提供 **Force Push**，确认窗口显示实际目标和预期远端提交。远端分支在确认后更新时，Git 会拒绝本次强制推送。

## 桌面版工作流

| 入口 | 操作 |
| --- | --- |
| Changes → Changelists | 创建、重命名或删除分组，分配文件，按组提交工作区内容。其他文件的暂存状态保留。 |
| Stashes → Shelf | 按文件搁置、预览、改名、恢复和删除补丁。Log 的 Create Patch 可保存提交或单文件补丁。Shelf 和 Changelists 按工作树持久化。 |
| Worktrees | 为现有本地分支创建关联工作树，锁定、解锁、移除干净工作树和清理失效登记。Submodules 展示预期版本、检出版本和修改状态，支持初始化、递归更新和同步 URL。 |
| Changes → Resolve | 查看文本冲突的 Base、Ours 和 Theirs，逐块选择或编辑结果。保存会更新索引，可继续或中止当前 Git 操作。 |
| Log → Interactively Rebase from Here | 从选中提交到 HEAD 编辑线性历史。支持调整顺序、pick、reword、squash、fixup 和 drop。冲突时在 Changes 中处理。 |
| Console → Terminal | 在当前工作树目录启动独立 PowerShell 会话，支持交互输入、窗口缩放、退出状态和关闭。 |

## 开发与构建

需要 Node.js、Rust MSVC 工具链、Windows SDK、WebView2 和 Git for Windows。

```powershell
npm ci
npm run tauri dev
```

```powershell
npm run build
node --test tests/commit-graph.test.mjs tests/workspace-choices.test.mjs
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
npm run tauri build -- --no-bundle
```

在项目根目录运行 `node tests/desktop.cjs Gitroom.exe`，可在独立的 Windows 桌面验收真实 WebView2、临时工作树和本地远端。系统托盘和实际资源管理器窗口由 `node tests/desktop.cjs Gitroom.exe --interactive` 在当前桌面验收。

设置窗口和最近项目二级菜单的交互与样式由 `src/settings-view.js`、`src/settings.css`、`src/recent-projects.js` 和 `src/recent-projects.css` 维护。目录树和提交图分别由 `src/directory-tree.js` 和 `src/commit-graph.js` 维护。`npm run build` 会将这些模块同步到单文件原型 `Gitroom.html`。

前端源码位于 `src`。Rust 仓库管理、读取、Git 写操作、文件监听与类型化 IPC 位于 `src-tauri/src`。桌面配置和项目历史保存在当前用户的应用数据目录。

### 构建和验证 VS Code 扩展

在 Windows x64 上使用 Node.js 22.12 以上版本、Rust MSVC 工具链、Windows SDK 和 Git for Windows。验证需要本地 VS Code 及可通过 PATH 调用的 `code.cmd`。从仓库根目录运行以下命令。

```powershell
npm ci
npm ci --prefix vscode --ignore-scripts
npm run vscode:package
npm run vscode:test
```

打包命令将 VSIX 写入 `vscode/output/`。集成测试在独立 Windows 桌面创建临时配置和扩展目录，安装生成的 VSIX，使用临时 Git 仓库和本地裸仓库验证真实的编辑器操作。
