# Gitroom 设计文档

## 产品与运行方式

Gitroom 是面向 Windows 的轻量 Git 工作台。直接在浏览器打开 [Gitroom.html](../Gitroom.html) 即可体验。界面、代码和数据全部内嵌在单个 HTML 文件中，启动无需安装依赖或运行服务。

Windows 桌面版首次启动时显示仓库选择页。打开目录后生成工作区 ID，项目标签、最近项目、收藏和布局保存在用户应用数据目录的 `workspaces.json` 中。再次启动时恢复已打开的真实仓库，也可从选择页重新打开仅保存在历史记录中的项目。

VS Code 版在受信任的 Windows x64 本地工作区中提供 Gitroom 编辑器标签页。命令面板、源代码管理栏和资源管理器目录菜单共用同一标签页。首次打开时查找本地仓库，后续按 VS Code 工作区恢复项目和布局。目录菜单指定的仓库优先。主题可跟随编辑器或通过 `gitroom.theme` 选择明暗模式。窄编辑器默认收起 Log 详情，右面板按钮控制展开和收起。Diff 在标签页内浮动、放大或停靠，交互式终端使用 VS Code 集成终端。

桌面主窗口使用一行顶栏。项目标签、分支和同步操作与右侧的最小化、最大化或还原、关闭按钮处于同一行。仓库选择页也提供这三个窗口按钮。普通窗口使用系统外阴影，在 Windows 11 上显示原生圆角。最大化时窗口贴合工作区边缘，还原时恢复窗口轮廓。拖动顶栏空白处可以移动窗口，双击切换最大化和还原，窗口边缘支持调整大小。

Windows 桌面版首次关闭主窗口时，在跟随工作台主题的对话框中预选 **Run in background**，并勾选 **Use this choice by default**。两个单选项分别对应收进系统托盘和退出 Gitroom。后台运行保留当前仓库和终端会话，单击托盘图标或选择 **Open Gitroom** 即可恢复。确认时将所选方式和复选框状态保存到用户应用数据目录的 `window-close.json`。勾选时后续关闭直接执行，取消勾选时下次关闭预选上次确认的方式并再次询问。

Gitroom 品牌菜单、仓库选择页和托盘右键菜单中的 **Settings…** 打开同一设置窗口。左侧 **Appearance & Behavior** 下有 **Appearance** 和 **System Settings** 两页。前者选择主题，后者设置关闭窗口的方式与是否每次询问。可按名称或关键词筛选页面，切页时保留待应用的选择。**Apply** 应用并留在窗口，**OK** 应用并关闭，**Cancel**、**Esc** 和右上角的 **×** 放弃尚未应用的修改。托盘菜单中的 **Quit Gitroom** 直接退出应用。

浏览器原型在 `Sample mode` 中提供 `relay-engine`、`orbit-dashboard`、`fjord-cli` 三个示例仓库。目录选择和路径输入可登记新项目，仓库操作、命令回显和远端计数更新都作用于示例数据。项目历史、打开的项目、仓库状态、分支树布局与收藏、面板尺寸、Log 列布局、搜索历史、Changed files 分组和主题偏好保存在浏览器 `localStorage` 中。桌面版与 VS Code 扩展通过 Rust 引擎操作本地仓库、访问远端和运行 Git Hooks。

## 桌面版与 VS Code 的仓库操作

| 入口 | 交互与数据范围 |
| --- | --- |
| 项目标签旁的加号 | 按名称、路径或分支过滤已打开项目和最近项目。分支、修改文件数与上游同步计数取各仓库最后一次有效状态。打开菜单只读取缓存，尚未加载的字段显示破折号。 |
| Log → Annotate | 从文件右键菜单或文本 Diff 工具栏进入。选中行可打开来源提交、查看上一版本或返回。Git 返回改名前的路径时沿该路径读取。删除文件从第一父提交读取。 |
| Changes | 按路径和跟踪状态筛选，临时展开匹配目录。清空筛选时恢复目录布局。筛选期间禁用全部暂存和全部取消暂存，提交始终使用完整索引，并提示隐藏的暂存文件数。 |
| Push | Files 按目录展示上次获取的远端目标到推送源的净差异，Commits 展示提交。Force Push 绑定已核对的远端提交。Run Git hooks 默认启用，选项只控制当次推送。 |
| Worktrees | 读取选中且属于当前仓库的已登记工作树。详情展示分支、最近提交、锁定原因和工作区文件。文件每批显示 60 项，合计包含全部文件的暂存与未暂存行数。 |
| 图片 Diff | Log、Changes 与 Stashes 并排展示图片，提供自适应和原始比例。各侧标注格式、大小及像素尺寸，透明区域使用棋盘格。 |

行级追溯按需执行 `git blame --incremental`，按连续行段返回来源提交及父版本路径。文件须为已提交的 UTF-8 普通文本，最大 2 MiB、最多 30,000 行，Git 输出上限为 12 MiB。浏览提交和切换文件时无需计算行级作者。

## 界面和交互

| 区域 | 当前原型行为 |
| --- | --- |
| 顶栏 · 项目 | Gitroom 品牌菜单提供目录登记、历史、收藏和 Settings… 入口。单击标签切换项目，拖动标签或聚焦后按 `Shift + ← / →` 调整顺序。标签栏两端支持自动滚动，`Esc` 或拖离标签栏松手取消排序。顺序保存在会话的 `open` 列表中，当前项目和最近访问顺序独立保存。右键 `Open in File Explorer` 打开工作树根目录。关闭按钮和鼠标中键可关闭项目，最后一个标签始终保留。徽标显示未提交改动的文件数，加号打开项目选择器。 |
| 顶栏 · Git | 分支胶囊显示当前分支与 Ahead/Behind，Detached HEAD 时显示 `detached <hash>`。分支菜单可 Checkout 或新建并切换。Fetch 刷新示例远端引用，Pull 集成示例入站提交并清零 Behind，Push 回显推送结果并清零 Ahead。Pull 和 Push 需要当前分支。同步操作使用当前分支的上游，默认选择 `origin` 或首个已配置的远端。 |
| 导航和状态栏 | 一级视图为 Log、Changes、Stashes、Worktrees。Changes 显示变更文件数。导航右端提供适用的左右栏开关和 Console 开关。状态栏常驻仓库路径、Console 入口和 Sample mode，路径提示包含当前 HEAD。Detached HEAD 时额外显示 `detached <hash>`。桌面状态栏在 Console 左侧显示当前工作树有效的 Git 提交作者和邮箱，切换项目或修改仓库配置后更新。 |
| Log | 左侧 Branches 按引用类型和目录显示分支和入站、出站计数，竖向工具条作用于所选树节点。中间提供 `Text or hash` 搜索、分支及范围筛选、作者、日期和路径筛选，支持日期或拓扑排序、合并筛选和线性折叠。右侧 Inspector 上方是 Changed files，下方是 Commit details。单击文件展开底部 Diff。 |
| 布局 | Log 的 Branches 停靠在 CSS Grid 左侧，收起后保留 28px 的 `> Branches` 竖条。展开或收起会重排中间的 Commit 列表与 Diff。视口宽度大于 480px 时 Inspector 停靠在右侧，面板分隔线可拖动或聚焦后用方向键调节。在 481–840px 范围内，中栏最少保留 190px。480px 及以下，Log 的 Inspector 和其他视图的侧栏使用浮层抽屉。Log 的列标题可拖动重排，列边界可调宽。 |
| Changes | 左侧的 Staged 和 Unstaged 各自以可折叠的目录树显示，标题右侧的文件夹按钮切换分组和平铺。布局按项目保存，暂存和未暂存的目录折叠状态独立。Diff 导航选择文件时展开所在目录。两组可批量暂存或取消，部分暂存文件同时出现在两组。Diff 按分组对比 HEAD → Index 或 Index → Working tree，每个 Hunk 可独立暂存。 |
| Commit | 右栏显示目标分支、已暂存文件数和项目内草稿。Commit 或 `Ctrl+Enter` 将暂存 Hunk 写入新提交，刷新 Log、Ahead 和变更数，清空草稿，并记录命令与结果。部分提交后，未暂存 Hunk 保留在工作区。 |
| Diff | 文件按钮显示文件名和序号，可在浮层菜单按名称和路径选择文件。Hunk 工具栏的 `↑ / ↓` 切换改动块，在文件边界单击滚到边缘、双击切换相邻文件。默认使用 Split，支持切换到 Unified 和横向滚动。Log 嵌入 Diff 折叠为单行工具栏以释放 Commit 列表空间。浮窗可折叠为可拖动的标题栏。全屏或最大化时拖动标题栏可恢复为浮窗并继续移动。文件列表双击以浮窗 Split 打开所选文件。 |
| Stashes / Shelf | 左侧切换 Stashes 和 Shelf，选择条目或保存当前改动。右侧显示条目的分支、日期、文件列表和 Diff。Stash 提供 Apply、Pop、Branch、Drop，Shelf 提供 Unshelve、Rename、Delete。与工作区 Hunk 重叠时，回显失败并保留两份改动。 |
| Worktrees | 左侧列出 Current / Linked 工作树、分支和路径，提供创建与 Prune。右侧显示路径、分支、工作区和锁定状态，提供 Open as project、Lock / Unlock、Remove 和 Submodules。 |
| Notifications | 右下角的铃铛打开右侧任务面板，显示仓库、操作目标、进度、结果和用时。Git 提供进度时显示百分比。可打开任务所属仓库的 Console，工作树移除受阻时可查看文件。保留最近 24 条已结束任务，Clear finished 清空已结束的任务。 |
| Console | 底部抽屉默认收起，支持拖动调高。每个项目在当前浏览器会话中维护独立的 Console 标签卡、输出和输入历史。单击关闭按钮或用鼠标中键点击标签卡任意区域可关闭会话，新会话复用最小可用编号。输入 `help`、`clear`、`git status`、`git branch [-a]`、`git log [--oneline]`、`git diff [--staged]` 后即时回显。UI 操作写入活跃会话，命令失败展示退出状态。 |
| 设置与主题 | 在 Settings → Appearance & Behavior → Appearance 选择 System、Light 或 Dark。默认 System 实时跟随系统，Light 和 Dark 固定配色。桌面端在 `workspaces.json` 的 `state.theme` 保存主题。浏览器原型在 `gitroom-prototype:projects` 的 `theme` 字段保存主题，在 `gitroom-prototype:window-close` 保存 System Settings 页的示例退出偏好。 |
| 视觉与无障碍 | Light 使用中性灰白层级和深色主按钮，Dark 使用石墨灰层级和浅色主按钮。两套配色涵盖 Ref 胶囊、Commit 行、Diff 与语法高亮、图谱、浮层、表单及 Console。主题选项提供配色预览、文字和原生单选状态。Diff 文件选择浮层分层显示文件名和目录，勾选表示当前文件。数字与行号等宽对齐，控件提供可见焦点和可访问名称。 |

### 主题与视觉

蓝底双门与分支节点构成 Gitroom 标识。桌面程序、系统托盘、插件和工作台左上角使用同一图案。仓库标签、分支树和同步操作保留各自的功能图标。

| 区域 | 浅色 | 深色 |
| --- | --- | --- |
| Log 和代码画布 | `#ffffff` | `#1e2229` |
| 顶栏、导航和状态栏 | `#f4f6fa` | `#292e36` |
| 侧栏和详情 | `#f8f9fc` | `#24282f` |
| 浮层和弹窗 | `#ffffff` | `#292e36` |
| 主按钮 | `#315ece` 底、白字 | `#3766d1` 底、白字 |

`<html>` 的 `data-theme-mode` 标记所选模式，`data-theme` 标记实际配色。页面同步更新 CSS 的 `color-scheme` 与同名 `meta`，原生滚动条和下拉选框也使用当前配色。System 监听 `prefers-color-scheme` 的变化，设置页保留 System 选中状态。

### 分支树与远端

顶栏分支菜单和右键 Checkout 共用切换流程，遵循[数据安全规范](../CONTRIBUTING.md)。分支被其他工作树占用时，可以通过 Open worktree 打开原工作树。主工作树、锁定的工作树、存在嵌套仓库的目标工作树以及同一分支被多处占用的场景禁止自动移除。

工作树迁移需要明确勾选。目标工作树的已暂存、未暂存和未跟踪改动直接迁入当前目录，忽略项需另行确认删除。当前目录有改动时，Stash 和 Discard 均不预选。Discard 须二次确认，范围包括当前目录的未跟踪文件。嵌套的独立仓库原地保留。关闭窗口或取消时不写入仓库。

执行前复核两边的 HEAD、目录归属、文件状态与授权。切换时先为当前改动创建 Stash，再预检切换并保存目标改动，按提交 ID 在新目录恢复目标改动和索引。仅在验证成功后清理临时记录，选择 Stash 的原改动在 Stashes 中保留。发生冲突、中断或校验失败时保留可用的恢复副本，Console 显示各步结果。

展开的 Branches 面板从左到右排列 32px 图标工具条与可伸缩的分支树。`Collapse Branches` 将面板收起为 `> Branches` 竖条，单击竖条展开。导航栏的左栏开关可在两种状态间切换。工具条宽度在拖动分隔线时保持 32px。两种侧条都使用主题变量，右侧为 1px 的 `var(--line)`，收藏星标使用 `var(--gold)`。

`All branches` 和 `HEAD (Current Branch)` 快捷项位于 Local 上方，分别显示完整 Log 和当前 HEAD 的历史。单击引用会选中树节点并应用筛选，右键单独更新树节点选择。使用工具条取消筛选后，所选节点继续作为操作目标。当前本地分支显示勾选。本地分支名右侧按跟踪状态显示 `↙<behind>` 和 `↗<ahead>`，为零的计数隐藏。`relay-engine` 初始显示 `feat/stream-cache` 的 `↙1 ↗3`、`main` 的 `↙2`、`release/0.9` 的 `↙1` 和 `fix/retry-budget` 的 `↗1`。切换分支使用顶部菜单或分支右键的 `Checkout`。检出远端分支时创建同名本地跟踪分支或切换到已有分支。

| 工具条 | 操作 |
| --- | --- |
| `New Branch…` | 输入名称后创建并 Checkout。选择了本地或远端分支时，可以选该分支或 HEAD 为起点。 |
| `Update Selected Branch` | 对当前分支执行 Pull，对其他本地分支按上游快进，对远端分支更新所属远端的引用。未选择分支时以 HEAD 为目标。命令和结果写入 Console。 |
| `Delete Selected Branch` / `Compare with Current` | 对所选分支打开删除确认或对比弹窗。当前分支、HEAD 快捷项、目录、标签和其他非分支节点对应按钮禁用。 |
| `Filter Log by Selected Branch` | 对所选分支或 HEAD 应用筛选。该筛选激活时，按钮显示选中态，再次单击取消分支筛选。 |
| `Fetch All Remotes` | 执行 `git fetch --all` 并在 Console 显示各远端的结果。 |
| `Show Only Favorites` | 仅显示收藏分支及其祖先，保留顶部快捷项。激活时显示暖金色星标和选中底色。 |
| `Navigate Log to Selected Branch Head` | 定位并选中所选分支指向的提交，滚动到可见区。未选中分支时定位 HEAD。若提交被筛选隐藏，Log 调整过滤条件以显示目标。 |
| `Branch View Settings` | 包含 `Group by directory`、`Show only favorites`、`Expand all`、`Collapse all` 和 `Manage remotes…`。分组和收藏模式与工具条同步。 |
| `Group by Directory` / 展开折叠按钮 | 一键切换目录聚合和平铺，或展开、折叠分组与目录。分组按钮通过 `aria-pressed` 和底色指示是否启用。 |

Branches 默认按 `/` 逐级聚合，例如 `Local → feat → stream-cache`。Local 和每个远端的同一层都先列目录，再列分支，两类分别按名称的字母顺序排列。平铺模式按完整分支名排序。Remotes 下的远端源也按名称排序。分组、远端源和目录初始展开，均可单击折叠。输入 `Find branch…` 只显示匹配引用及其祖先，并暂时展开对应路径。清空搜索后恢复该项目保存的折叠状态。

每个项目的 `favoriteBranches` 默认包含本地 `main`。收藏分支在其按名称排序的位置显示实心星标。悬停分支行或打开其右键菜单可执行 `Add to Favorites` 或 `Remove from Favorites`。收藏、仅显示收藏模式、分组模式和折叠状态按项目保存，切换项目和刷新时恢复。

每个示例仓库维护 `repo.remotes`，每条记录包含名称、URL、远端跟踪引用和该远端发布的示例引用。默认远端为 `origin`。可从 Branch View Settings 或 Remotes 右键菜单打开 `Manage remotes…`。管理窗口显示名称和 URL，每条可 Edit 或 Remove，底部提供 Add remote…、Fetch all 和 Prune。

新增或编辑时校验名称、重名和地址，地址支持 Git URL、SSH 简写与仓库路径。改名同步树、Log 引用和本地分支关联的上游，改 URL 更新后续同步使用的地址。确认移除远端时删除其跟踪引用，关联的本地分支继续保留。Fetch 刷新已发布的示例引用，Prune 清除远端已不再发布的跟踪引用。操作同步写入 Console。

### Log 搜索、筛选与选择

- `Graph` 根据已加载提交的父提交关系绘制彩色轨道，分岔和合并处用斜直线连接，图列随轨道数调整宽度。提交时间和拓扑顺序都将子提交排在父提交之前。筛选或折叠后，图继续连接可见的祖先提交。
- `Hash` 列默认显示。列的显隐、顺序和宽度，以及 `Show`、`Highlight` 和提交图选项均按项目保存，在项目重新打开时恢复。
- `Text or hash` 匹配提交消息、哈希和引用名。放大镜打开 `Search history`。按 Enter 或停止输入 300 ms 后记录非空搜索词，去重并保留该项目最近八条。选择记录即回填搜索，`Clear search history` 清除记录。
- 搜索框右侧的 `.*` 启用正则，`Cc` 启用区分大小写。按钮通过 `aria-pressed` 表示状态。非法正则显示错误提示，输入框设置 `aria-invalid="true"`，Log 显示空结果，修正语法后即时恢复。
- `Branch` 菜单末尾的 `Branch expression…` 接受 `main..feat/stream-cache`、`main..HEAD` 等表达式。Log 显示右端可达、左端不可达的提交，并可组合其他筛选。启用 `First-parent history` 时右端沿第一父链浏览。筛选胶囊显示表达式，`Clear` 清除文本、分支、作者、日期和路径条件。
- `Ctrl+G` 打开 Log 跳转窗。输入唯一哈希前缀、分支名、标签名或 `HEAD` 后按 Enter，Log 选中对应提交并滚动到可见位置。提交被隐藏时调整筛选或展开折叠项，未知或不唯一的输入在弹窗内提示。
- 单击选择一条提交，`Ctrl+Click` 增减选项，`Shift+Click` 选择从锚点到点击行的可见区间。右击已选行保留多选，右击其他行切换为单选。多选时详情显示 `<N> commits selected` 及哈希和作者，Changed files 按仓库相对路径合并各提交的文件，并汇总增删行。打开文件时，Diff 展示该文件在所选提交中的改动块。

### 右键菜单

右键菜单使用当前主题的浮层配色，显示在鼠标位置并自动贴合视口边缘。菜单超出可用高度时在浮层内滚动。分支、提交、文件和 Stashes、Shelf、Worktrees 条目按当前选择打开菜单。禁用项以主题灰色显示。方向键在可用项之间移动，`Enter` 执行，`Esc` 关闭并返回条目。输入框、文本区和 Diff 代码区保留浏览器的原生右键菜单。

#### Log 提交

| 分组 | 菜单顺序与行为 |
| --- | --- |
| 复制、补丁与拣选 | `Copy Revision Number` 复制哈希，`Copy Commit Message` 复制完整消息，`Create Patch…` 展示 unified patch 并提供 Copy 和 Save to Shelf，`Cherry-Pick` 在当前 HEAD 上追加提交。保存 Shelf 补丁时保留当前本地改动。 |
| 检出、快照与对比 | `Checkout Revision` 切换到所选提交的 Detached HEAD，顶栏、状态栏和 Log 同步显示。切换或新建本地分支后，HEAD 重新附着。`Show Repository at Revision` 浏览该版本的文件列表及示例代码预览，`Compare with Local` 汇总版本差异和本地暂存、未暂存文件，`Open Diff in Floating Window` 打开所选提交的浮窗 Diff。 |
| 重置、反做与撤销 | `Reset Current Branch to Here…` 选择重置模式并移动当前分支，Detached HEAD 时禁用。`Revert Commit` 追加一条反向改动的提交。`Undo Commit…` 仅在当前分支 HEAD 有父提交时启用，确认后移动到第一父提交，并将撤销的改动放入 Changes 的未暂存区。 |
| 历史改写与推送 | `Edit Commit Message…` 修改标题和正文，`Fixup…` 用暂存改动追加 `fixup! <subject>`，`Squash Into…` 将提交合入第一父提交并编辑合并消息，`Drop Commit` 确认后移除提交，`Interactively Rebase from Here…` 显示从所选提交到 HEAD 的序列并支持编辑消息或丢弃提交，`Push All up to Here…` 将所选提交推到上游。 |
| 分支与标签 | `New Branch…` 以所选提交为起点新建并切换分支。`New Tag…` 校验名称、重名和引用路径冲突，更新 Log Ref 胶囊、左侧 Tags 树和分支筛选项。标签随仓库状态保存。 |
| 提交导航 | `Go to Child Commit` 跳到最近的可达子提交，优先选当前第一父链上的子提交。`Go to Parent Commit` 跳到第一父提交。相应提交不存在时禁用。 |

Reset 对话框显示目标 `<hash> · <message>`。确认后更新当前分支指针、Ahead/Behind、Log、Changes 和顶栏。

| 模式 | 确认后的 Changes |
| --- | --- |
| Soft | 将目标到原 HEAD 的差异放入 Staged，并保留现有的暂存和未暂存改动。 |
| Mixed（默认） | 将目标到原 HEAD 的差异与本地改动放入 Unstaged，清空 Staged。 |
| Hard | 清空 Staged 和 Unstaged，使工作区回到目标提交。 |
| Keep | 更新目标涉及的文件，将保留的本地改动放入 Unstaged。目标与本地改动涉及同一文件时，分支和 Changes 保持当前状态，Console 记录失败。 |

五项历史改写操作仅对当前分支第一父链上的提交可用。Squash 和 Drop 要求目标有第一父提交，应用交互式 Rebase 要求工作区干净。编辑 HEAD 消息回显 amend，编辑历史提交回显交互式 rebase 和 reword。改写只移动当前分支引用，其他分支、远端和标签可以继续引用原提交。推送入口要求所选提交是当前分支可达的待推送提交，成功后仅余尚未推送的提交计入 Ahead。

Console 记录 `git format-patch -1 <hash>`、`git checkout <hash>`、`git reset --<mode> <hash>`、`git reset --soft HEAD~1`、`git tag <name> <hash>` 和 `git push <remote> <hash>:refs/heads/<branch>` 等操作及结果。

#### Log 多选提交

| 顺序 | 菜单操作与条件 |
| --- | --- |
| 1 | `Copy Revision Numbers` 按行复制选中哈希。`Create Patch…` 生成选中提交的合并补丁，可复制或保存到 Shelf。`Cherry-Pick` 按祖先在先的顺序逐条追加提交，并将结果写入 Console。 |
| 2 | `Compare Selected Commits` 正好选中两条时可用，显示两个版本之间的文件与增删行摘要。 |
| 3 | `Squash Commits…` 要求所选提交位于当前分支第一父链上的连续区间，且各提交最多有一个父提交。确认新消息后生成一条合并提交并重放后继提交。`Drop Commits` 要求所选提交位于当前分支第一父链且均有父提交，可丢弃不连续的提交。两项操作都更新当前分支、Log、Ahead 及 Console。独立引用可继续指向原提交。 |

#### Log Changed files

选中提交后，Changed files 自动显示每个文件的新增和删除行数，标题栏同时显示文件数和总增删行数。多选提交时，同一路径的行数累加。点击文件加载该文件的 Diff。`Group by directory` 在平铺路径和可折叠目录树之间切换。向下拖动中间的水平分隔线可加高文件列表，向上拖动可缩短文件列表。文件列表和下方的提交详情各自滚动。Commit details 在单选时显示引用、标题、描述、作者、时间、哈希及父提交，在多选时显示所选提交的摘要。项目各自记忆面板尺寸、分组和折叠状态。

| 菜单操作 | 行为 |
| --- | --- |
| `Open Diff in Floating Window` | 在浮窗打开该文件的 Diff。 |
| `Compare with Local` | 对比选中版本与当前工作区，显示提交差异、暂存和未暂存改动。多选时以涉及该文件的最新所选版本为基准。 |
| `Show History for File` | 清除其他 Log 筛选，将 `Path` 设为文件的仓库相对路径，显示该文件的提交历史。 |
| `Revert Selected Changes` | 将该文件的反向改动应用到 Changes 的 Unstaged 区，记录 `git apply --reverse --include=<path> -` 及结果。 |
| `Create Patch…` / `Copy Path` | 预览并复制单文件的 unified patch，或保存到 Shelf。Copy Path 复制仓库相对路径。 |

#### 其他区域

| 条目 | 菜单操作 |
| --- | --- |
| Remotes 标题 | Add remote…、Manage remotes…、Fetch all remotes、Prune stale remote branches。 |
| 远端源 | Fetch、Prune、Edit remote…、Remove remote…、Manage remotes…。Fetch 与 Prune 作用于该远端。 |
| 本地分支 · 非 HEAD | ① `Checkout`、`New Branch from '<branch>'…`、`Checkout and Rebase onto '<current>'`。② `Compare with '<current>'`、`Show Diff with Working Tree`。③ `Rebase '<current>' onto '<branch>'`、`Merge '<branch>' into '<current>'`。④ `Update`、`Push…`。⑤ `Rename…`（`F2`）、`Delete`。⑥ `Filter Log by '<branch>'`、`Add to Favorites` / `Remove from Favorites`。每组之间有分隔线。 |
| 本地分支 · HEAD | New Branch from…、Filter Log by 当前分支、收藏、Pull、Push、Update project、Rename…（`F2`）、Interactive Rebase from Here…。Update project 先 Fetch all，再 Pull 当前分支。 |
| 远端分支 | Checkout、New Branch from…、Checkout and Rebase onto 当前分支、Compare with 当前分支、Filter Log by 完整引用、收藏、Merge 所选引用到当前分支、Rebase 当前分支到所选引用、Delete。 |
| All branches / 标签 | Checkout 打开本地分支选择菜单，Filter Log by 应用该行对应的范围。 |
| Changes 和 Stashes 的文件 | 可浮窗查看 Diff 或复制仓库相对路径。Changes 根据所选分组提供 Stage file 或 Unstage file，Unstaged 文件可确认丢弃未暂存改动。 |
| Stashes / Shelf / Worktrees | Stash 提供 Apply、Pop、Branch、Drop。Shelf 提供 Unshelve、Rename、Delete。工作树可作为项目打开，桌面版提供 `Open in File Explorer` 打开对应根目录。链接工作树还可锁定、解锁或移除。 |
| 项目 Tab | 切换到所选项目，固定或取消固定项目，打开项目选择器。打开多个项目时可关闭所选 Tab。 |

从所选分支新建时，以该引用指向的提交为起点并切换到新分支。Compare with 按提交可达性显示两个分支各自独有的提交。Show Diff with Working Tree 显示分支差异涉及的文件和工作区已暂存、未暂存文件，可进入 Changes 查看工作区 Diff。

应用 Rebase 前要求工作区干净。Checkout and Rebase 以切换前的 HEAD 为目标，变基所需的干净工作区检查在切换前执行。Rename… 校验名称、重名和目录冲突，更新 Log 引用与 Worktrees 分支。重命名 HEAD 同时更新分支胶囊和状态栏。

删除远端分支时，确认框列出跟踪该远端分支的本地分支，以及同名且未设置上游的本地分支。Local 用于删除本地分支，Local + Worktree 会一并移除关联工作树和整个目录。两类选项均默认关闭，支持单选和全选。当前分支、主工作树、锁定或不可用的工作树受保护。

每个远端目标单独执行。提交前核对本地分支、上游、提交 ID 和勾选的工作树，确认关联工作树干净且分支已合入当前 HEAD。远端拒绝删除时保留本地。远端删除成功后重新核对本地，再执行工作树移除和本地分支安全删除。执行中本地发生变化时，Console 显示已完成的远端操作及保留本地的原因。

分支删除窗口按分支名显示单行标签。Worktree 对应的复选框控制是否一并移除该分支的关联工作树。Select all 勾选所有可选的工作树和关联本地分支，Clear all 清空可选项，两者都保留独立的强制删除设置。批量删除时普通分支直接计入数量，未勾选的工作树及对应分支保留。

工作树右键菜单和详情栏的 Remove 使用相同的确认窗口。默认仅移除工作树和目录，勾选 Also delete local branch 同时删除本地分支。分离 HEAD 的工作树仅支持移除。主工作树、当前工作树和锁定的工作树受保护。联合删除时核对登记路径、仓库、分支和提交，安全删除时预检合并状态。先运行 `git worktree remove -- <path>` 删除整个目录（包括被忽略的文件），成功后复核分支提交，执行 `git branch -d -- <local>`。强制删除仅将分支参数改为 `-D`。两步结果独立记录在 Console。

非 HEAD 分支的 `Update` 按上游快进该分支，成功时清零 Behind，Console 记录 `git fetch origin <branch>:<branch>`（不同名上游使用对应的源与目标）。`Push…` 的确认窗预填所选分支名，确认后以该分支为源推送，成功时清零 Ahead，Console 记录 `git push origin <branch>`。两项操作都保持当前 Checkout。相应操作无法快进时，Console 记录失败，分支指针保留原值。

### Diff 导航、行内差异与快捷键

- **文件导航**使用显示文件名和序号的按钮打开浮层菜单。菜单按文件列表的顺序显示文件名与目录，并勾选当前文件。Changes 先列出 Staged，再列出 Unstaged，菜单为每项标注所属分组。
- **Hunk 导航**使用 `↑ / ↓` 切换当前文件内的改动块，箭头之间显示当前序号与总数。Split 的两侧同步滚动和定位。
- **Diff 文件边界**在第一块单击 `↑` 滚到文件顶部，从第一块双击 `↑` 打开上一文件的最后一块。在最后一块单击 `↓` 滚到文件底部，从最后一块双击 `↓` 打开下一文件的第一块。到达文件列表首尾时停在当前文件边缘。单 Hunk 文件可向两个方向使用该规则。嵌入、浮窗和全屏的展开状态共用该交互，悬停提示和可访问名称随导航状态更新。
- **行内差异**按连续删除和新增区段配对，通过公共前缀、公共后缀定位改动区间。成对行在 Split 和 Unified 中使用 `.diff-word-del` 与 `.diff-word-add` 高亮，单侧剩余行保留整行语义色。
- **阅读布局**根据行号位数计算列宽，Unified 独立显示旧、新行号。长代码行通过横向滚动查看。嵌入 Diff 通过工具栏进入可拖动、可调宽高的浮窗或全屏，关闭后回到嵌入位置。
- **嵌入 Diff 折叠**通过工具栏右侧的 `Collapse diff` 收起代码和调高分隔线，单行工具栏保留文件选择、展开、浮窗和全屏入口，Commit 列表获得释放的高度。使用 `Expand diff` 或单击右侧文件可恢复原高度。切换项目时，各项目在当前浏览器会话中记住各自的折叠状态。
- **浮窗折叠**通过标题栏的 `Collapse floating diff` 收起内容和右下角缩放手柄，保留可拖动的标题栏。全屏或最大化时先恢复为浮窗再折叠。使用 `Expand floating diff` 恢复原宽高。
- **标题栏拖动**在原生全屏或最大化状态下，从标题栏空白处拖动达到 5 像素可还原浮窗尺寸，让标题栏跟随鼠标并在同一次拖动中继续移动。浮窗位置限制在视口内。拖动中按 `Esc` 取消本次移动并恢复浮窗之前的位置。双击标题栏空白处切换最大化与浮窗。

| 场景 | 按键 |
| --- | --- |
| 全局 | `Ctrl+G` 跳转到哈希、分支或标签，`Ctrl+~` 切换 Console，`1–4` 切换四个一级视图。 |
| Branches | 聚焦本地分支时，`F2` 打开重命名窗，`Delete` 为非 HEAD 分支打开删除确认窗。 |
| Log | `Ctrl+Click` 增减选中行，`Shift+Click` 选择区间。`↑ / ↓` 或 `k / j` 移动提交，`F2` 编辑聚焦且单选的可改写提交消息，`Enter` 打开浮窗 Diff，`/` 聚焦搜索，`[ / ]` 移动 Hunk，`Alt+↑ / Alt+↓` 移动文件。 |
| Log 搜索 | 在 `Text or hash` 中按 `Enter` 记录本次搜索。在放大镜按钮上按 `↑ / ↓`、`Enter` 或 `Space` 打开搜索历史，可用方向键、`Enter` 和 `Esc` 浏览、回填或关闭。 |
| Changes | `↑ / ↓` 移动文件，`Space` 暂存或取消暂存选中文件，`Ctrl+Enter` 提交。 |
| Console 输入 | `Enter` 执行，`↑ / ↓` 取回历史命令，回到最新位置时恢复草稿。 |
| Diff 文件菜单 | 在文件按钮上按 `↑ / ↓`、`Enter` 或 `Space` 打开菜单。`↑ / ↓` 移动选项，`Enter` 选择，`Esc` 关闭。选择或取消时焦点回到文件按钮。 |
| 设置 | 方向键浏览分类，左、右键收起或展开分类。Tab 移动焦点，方向键切换单选项，Esc 放弃尚未应用的修改并关闭。 |
| Tab 栏 | `← / →` 切换同组 Tab，`Home / End` 跳到首尾。 |

文本输入、下拉选择和 Console 历史使用自身的键盘操作。`Ctrl+Enter` 在 Changes 提交框中可用，全局面板快捷键也可从普通文本框启动。

## V1 MVP 范围与迭代规划

| 阶段 | 桌面版范围 | 验收结果 |
| --- | --- | --- |
| V1 | 多仓库秒切与最近项目、分支切换和远端同步、高性能 Log / Graph、文件与 Hunk 暂存及提交、统一与并排 Diff、底部命令日志。提供 Stash 基本读写和 Worktree 状态查看。 | 能从仓库状态检查进入 Hunk 暂存、提交和推送，Log 与 Ahead/Behind 按真实 Git 结果刷新。多个仓库保留各自的布局与浏览位置。 |
| 二期 | Shelf 补丁持久化、Changelists、Submodules 管理、Worktree 扩展操作、三方合并编辑器、交互式 Rebase、可选交互终端。 | 支持补丁搁置与恢复、跨仓库子模块状态、冲突编辑与继续合并，以及按需开启的 shell 会话。 |

## 桌面版技术选型与架构设计

| 层 | 技术 | 职责 |
| --- | --- | --- |
| 前端 | React、TypeScript、Vite | 项目壳层、Log / Graph、Diff、Changes 和 Console 组件。按工作区维护选中项、过滤、草稿、滚动和布局。 |
| 桌面宿主 | Tauri 2、Windows WebView2 | 封装窗口与目录选择。前端通过类型化 IPC 传递工作区 ID 和结构化参数，Rust 返回快照或流式事件。 |
| 高频只读 | Rust、`gix` / `git2` | 通过同一个只读仓库接口提供 status、log、graph、diff、引用和 Ahead/Behind。优先用 `gix` 读取对象和图谱，需要 libgit2 行为的 status / diff 在同一接口内使用 `git2`。 |
| 写入和远端 | Rust、Git CLI | 调度暂存、提交、Checkout、Stash、Merge、Rebase、Fetch、Pull、Push，使用 Git 的凭据帮助程序、SSH 配置和 Hooks。 |
| 本地应用数据 | Rust、版本化 JSON | 记录最近项目、工作区布局和列配置。通过同目录临时文件和原子替换保存。 |

### 仓库模型与读写调度

Rust 按规范化工作区路径生成稳定 ID，识别普通仓库、链接工作树的 gitdir、公共目录和索引路径。只读接口复用仓库句柄、对象缓存和引用快照，在浏览或监听事件触发时直接读取状态，避免 Windows 为每次查询启动 `git.exe`。切换项目先呈现上次快照，再用带版本号的增量结果刷新。过期的查询结果按工作区和快照版本丢弃。[Tauri 进程模型](https://v2.tauri.app/concept/process-model/) · [Tauri IPC](https://v2.tauri.app/concept/inter-process-communication/) · [gix Repository](https://docs.rs/gix/latest/gix/struct.Repository.html) · [git2 Repository](https://docs.rs/git2/latest/git2/struct.Repository.html)

Git CLI 按明确的参数数组启动，实时捕获 stdout、stderr 和退出码。索引写入按工作树串行，共享引用写入按公共 gitdir 串行。Hunk 暂存用带快照版本的补丁先校验，再通过 `git apply --cached` 更新索引。取消暂存应用反向补丁。

分支操作完成后先读取 HEAD 和引用。顶栏、分支列表和 Log 先更新，工作区状态独立刷新。仅引用发生变化且 HEAD、当前分支和工作区版本均保持一致时，沿用已就绪的文件列表和行数。多选本地分支时，连续且删除方式一致的目标共用一次 Git 调用，并按参数长度分批。强制删除逐项核对确认时的提交 ID。Git 部分成功时按实际引用和命令诊断汇总结果。远端删除保留各自的远端命令及对关联本地分支的复核。

### 文件系统监听

后端使用 `notify` 递归监听工作区和解析后的 Git 目录，按仓库记录引用和工作区的变更版本。事件到达时更新版本，安静约 150 ms 后合并通知前端。前端对照已读取的快照版本，仅补读尚未覆盖的变化。Windows 下过滤父目录时间戳更新，保留文件写入、目录创建、移除、重命名及事件溢出后的重新扫描。Git 元数据目录里的临时锁文件和 `packed-refs.new` 由最终文件替换事件覆盖。工作区的 `Cargo.lock` 等源码文件按普通文件处理。[notify 文档](https://docs.rs/notify/latest/notify/) · [ReadDirectoryChangesW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-readdirectorychangesw)

### 大仓库渲染

| 模块 | 随规模增长的工作 | 执行策略 |
| --- | --- | --- |
| Branches | 枚举引用、查找上游和计算领先落后数 | 每次快照读取一份配置，复用相同的引用目标和提交对。分支树按需渲染展开的子目录，选中状态只更新相关行。 |
| Log | 遍历提交图、排序和路径过滤 | 同一历史复用排序和提交位置。选中可见历史中的提交只更新当前窗口的选中状态和详情。滚动保留重叠行，借助分块的边终点索引绘制新行，图形缓存最多覆盖 128 行。路径筛选在当前批次结束后补查新加载的历史。My commits 按工作树当前有效作者邮箱与提交作者邮箱匹配。 |
| Changes | 工作区扫描、文本行数统计和目录排序 | 大批普通未跟踪文件最多使用四个工作线程统计，二进制和有特殊属性的文件交给 Git 处理。暂存和未暂存分别计算完整的目录汇总。每侧达到 200 个文件时按 24 行分块，保留可见区域、两端各一块缓冲区及当前焦点所在块。文件导航依照完整文件序列。 |
| Diff 和 Stashes | 计算文件差异、行内高亮和重绘 | 折叠状态切换文件或提交时按需显示文件导航，展开后再读取文本补丁。异步结果只在当前选择所需补丁就绪后重绘。历史文件和补丁使用独立的只读句柄。分支比较按路径读取并复核重命名。长补丁只计算显示范围内的行内高亮。选中提交和 Stash 内容保持一致时复用面板。 |

### Console

V1 的 Console 是 Git 命令日志。后端以操作 ID、工作区 ID、会话 ID、时间、命令参数及输出流类型向前端发送事件，结束时记录退出码。前端按会话维护有界缓冲，可折叠并随工作区切换。原始输出作为文本渲染，诊断记录遮蔽凭据。

二期按需用 `portable-pty` 在 Windows 通过 ConPTY 建立真实 shell，前端用 `xterm.js` 渲染。PTY 会话独立管理输入、尺寸变化、流量控制及退出状态，与 Git 命令结构化日志共用抽屉。[portable-pty 文档](https://docs.rs/portable-pty/latest/portable_pty/) · [xterm.js 文档](https://xtermjs.org/docs/)

## VS Code 扩展

- `vscode/src/extension.ts` 管理编辑器生命周期、项目选择、主题、剪贴板和集成终端。项目历史和布局写入扩展的 `workspaceState`。Webview 只加载扩展包内的静态资源，仓库内容由 Git 引擎读取。
- `src/vscode/bridge.ts` 将共用工作区发出的请求传递给扩展宿主。宿主按允许的操作分发请求，只接受已打开的仓库 ID。通过路径输入打开工作区外的新仓库时，宿主要求确认目录。
- `src-tauri/src/vscode.rs` 使用标准输入输出接收和响应带编号的请求，复用桌面版的仓库读取、Git 写操作、工作树锁、图片预览和文件监听。图片按需读取，宿主将二进制数据传给 Webview。关闭标签页后停止接收新请求，待已有 Git 操作结束后退出。
- `npm run vscode:test` 安装打包的 VSIX，在临时配置和隔离桌面中验证真实编辑器操作。测试覆盖分支切换、按 Hunk 暂存、提交、推送到本地裸仓库、图片对比、项目切换、主题和会话恢复。

## 原型验收

1. 在浏览器打开 HTML，核对顶栏和四个一级视图。切换三个示例项目，用鼠标中键分别关闭非当前项目和当前项目，确认最后一个项目标签卡始终保留。用加号找回关闭的项目，再按路径登记自定义项目。拖动 Log 列标题、列边界和各面板分隔线，刷新后确认项目和布局可恢复。
2. 在 `relay-engine` 检查分支胶囊与 Pull / Push 徽标。依次执行 Fetch、Push、Pull，确认 Console 中有对应 Git 命令和结果，同时检查 Ahead、Behind 与 Log 更新。单击 Log 分支确认树节点选中和筛选生效，再从分支右键菜单执行 `Checkout` 并核对 HEAD。通过分支胶囊新建分支，核对分支与状态栏路径提示。
3. 在 `Text or hash` 搜索 `reuse`，打开 `Cc` 确认只匹配原大小写；关闭后用 `.*` 搜索 `^Reuse.*decoder$`，再输入 `[`，核对错误提示、`aria-invalid="true"` 与空结果。分别以 Enter 和暂停输入记录搜索，从放大镜菜单回填、检查八条上限，再清除历史。组合作者、日期或路径筛选，使用 Clear 回到完整列表。通过 `j / k`、方向键移动提交，用 `/` 聚焦搜索。
4. 在 Log 打开 `src/transport/stream.rs`，确认文件按钮显示文件名与序号，Hunk 导航区显示 `↑ / ↓` 和 `1 / 3`。打开文件菜单检查目录、勾选与焦点，分别用鼠标和 `↑ / ↓`、`Enter` 选择文件，用 `Esc` 关闭菜单并返回文件按钮。回到 `stream.rs`，连续单击 Hunk 导航的 `↓` 到 `3 / 3`，再单击滚底，双击 `↓` 打开 `buffer.rs` 的 `1 / 1`，双击 `↑` 回到 `stream.rs` 的 `3 / 3`。检查首尾文件的边界滚动、按钮提示及 `[ / ]`、`Alt+↑ / Alt+↓`。在浮窗与全屏重复菜单选择和边界操作，检查 Split 和 Unified 的行内差异与横向滚动，再验证浮窗拖动、缩放和回嵌。
5. 在 Changes 中选择未暂存的 `stream.rs`，先暂存一个 Hunk，检查文件同时出现在两组，并验证边界双击按 Staged / Unstaged 的展示顺序切换。切到 Staged，取消暂存该 Hunk。用工具栏和 `Space` 验证文件暂存，确认 Discard 仅删除所选文件的未暂存改动。将部分改动暂存后填写消息并用 `Ctrl+Enter` 提交，检查提交内容、变更计数、草稿和 Console。再用按钮完成一次提交。
6. 在 Stashes 创建条目，查看详情、文件和 Diff，验证 Apply、Pop、Branch、Drop。对 Shelf 验证创建、预览、Unshelve、Rename、Delete。重叠时核对 Console 退出状态和工作区数据。
7. 在 Worktrees 选择 Current 和 Linked，核对状态及 Submodules。新建工作树，验证 Lock、Unlock、Remove、Prune 以及 Open as project。
8. 通过导航、状态栏和 `Ctrl+~` 展开或收起 Console，调整高度。打开 Console 1、2、3，以鼠标中键关闭 2，再新建会话，确认编号复用 2。用关闭按钮关闭另一个会话。运行 `git status`、`git branch`、`git log`、`git diff`、`help` 和 `clear`，检查历史回调与项目间会话隔离。
9. 用 `1–4` 切换四个一级视图。在搜索框中键入数字，核对数字进入查询且当前视图保持选中。
10. 在新的浏览器会话打开 Settings，确认 Appearance 预选 System。分别模拟浅色和深色系统偏好，核对画布、`data-theme` 和 `color-scheme` 实时更新，`data-theme-mode` 保持 `system`。
11. 在 Appearance 选择 Light 后点 Apply，选择 Dark 后点 Cancel，核对仍为 Light。重新打开设置，用 OK 保存 Dark，刷新核对选中模式与 `gitroom-prototype:projects` 中的 `theme` 一致。
12. 在两套配色下检查 Log、Ref、Diff、设置窗口和 Console。用键盘检查分类导航、单选状态与取消后的焦点。从文件 URL 验证设置页可用且浏览器控制台无未捕获异常。
13. 调整 Log 嵌入 Diff 的高度，单击 `Collapse diff`，确认只显示单行工具栏，代码区和调高分隔线隐藏，Commit 列表增高。用 `Expand diff` 恢复到原高度。再次折叠并切换项目，确认折叠状态各自保留。单击右侧文件确认对应的 Diff 展开。
14. 打开浮窗并调整尺寸，单击 `Collapse floating diff`，确认仅显示标题栏且可以拖动。使用 `Expand floating diff` 恢复原尺寸。分别在原生全屏和最大化状态下执行折叠，确认浮窗恢复并收起为标题栏。
15. 分别进入原生全屏和最大化，在标题栏空白处按住鼠标并拖动达到 5 像素，确认浮窗恢复原尺寸、标题栏锚定鼠标，并可在松开前继续移动。拖动中按 `Esc` 检查位置恢复。双击标题栏检查最大化与还原，从文件 URL 验证控制台错误和未捕获异常均为 0。
16. 用 Playwright 设置视口为 `780×800`。单击 `Collapse Branches`，确认左侧显示 28px 的 `> Branches` 竖条，文字使用 `vertical-rl` 并旋转 180°。单击竖条展开，在 `getBoundingClientRect()` 中核对 Commit 列表与 Branches 的右边界对齐且随之右移。用导航栏开关重复操作。拖动左右分隔线，核对 `.branch-rail` 始终为 32px、分支树和中栏随布局调整。检查 481px 时中栏至少为 190px，480px 时 Branches 保持停靠，Inspector 通过开关打开浮层抽屉。
17. 在 `relay-engine` 核对 `All branches`、`HEAD (Current Branch)`、`Local → feat → stream-cache` 的 HEAD 勾选和 `Remotes → origin → feat → metrics`。折叠目录并搜索 `metrics`，确认只显示匹配项与展开的祖先。清空搜索后检查之前的折叠状态。使用工具条和设置菜单切换目录聚合、平铺及展开折叠。开启 `Show Only Favorites`，确认 `main` 有星标且普通分支隐藏。分别通过悬停按钮和右键菜单切换收藏，核对组内排序、项目隔离及刷新后的状态。
18. 右键 Remotes 打开 Add remote…，检查非法名称、重名和无效 URL 的提示，再新增一条合法记录。通过 Manage remotes… 修改名称和 URL，刷新页面检查名称、URL 和树节点，再确认 Remove。右键 origin 单独 Fetch 和 Prune，并通过管理窗口执行 Fetch all。检查 `origin/maintenance/retired` 在 Prune 后移除，核对相关 Console 命令记录。
19. 在 `relay-engine` 验证本地非 HEAD、HEAD 与远端分支的右键菜单。用 Compare with 查阅双方独有提交，用 Show Diff with Working Tree 查看分支涉及的文件和工作区改动。重命名本地分支与 HEAD，核对树、分支胶囊、状态栏、Log 引用和 Worktrees。切换到干净的 `fjord-cli` 执行 Rebase，检查 HEAD 指向的新提交、Log 和 Console。确认删除本地及远端分支，核对引用与 Console。检查浏览器 Console 错误与未捕获异常均为 0。
20. 用 Playwright 在独立浏览器会话打开 `Gitroom.html`。右键 `relay-engine` 的 `21dc1b8`、HEAD `7a4e921`、其他分支的 `c9f46de` 和根提交，核对选中行、六个分组的顺序、Undo、历史改写和父子导航的禁用条件。缩小视口并在靠近边缘的位置右键，核对 `#popover` 位于视口内。按方向键跨过禁用项，按 `Esc` 返回所选提交。分别在 System、Light、Dark 下检查禁用态和焦点。
21. 右键 `21dc1b8` 打开 Reset，核对目标消息、四种模式和默认 Mixed。切换 Soft、Hard、Keep 后改回 Mixed 并确认，检查分支引用指到 `21dc1b8`、Ahead 减少、Staged 清空、Unstaged 保留，Console 出现 `git reset --mixed 21dc1b8`。在独立示例状态执行 Soft、Hard、Keep，并验证 Keep 冲突时状态保留。对初始 HEAD 执行 Undo，检查第一父提交、未暂存改动及 `git reset --soft HEAD~1`。
22. 创建标签前先提交非法名和已有标签名，核对表单错误。创建合法标签后，检查所选 Log 行的 Tag 胶囊、Tags 树和 `git tag <name> <hash>`，刷新后确认标签保留。分别用菜单和 `F2` 编辑消息，核对标题、正文、父链和 Console。打开提交补丁并检查 unified 文本，复制或保存到 Shelf 后查看对应条目。用父、子导航核对选中行，打开版本文件预览、Compare with Local 和浮窗 Diff。
23. 执行 Checkout Revision，核对顶栏、状态栏的 `detached <hash>`，确认 Reset、Undo 和历史改写置灰。切回本地分支并确认 HEAD 恢复附着。验证 Cherry-Pick、Revert、Fixup、Squash、Drop、交互式 Rebase 和部分推送后的 Log、Changes、Ahead 和 Console。提取内联脚本运行 `node --check`，核对 Playwright 捕获的浏览器错误和未捕获异常均为 0。
24. 在分支树选中 `fix/retry-budget`。用 `New Branch…` 分别以所选分支和 HEAD 为起点创建分支，核对提交哈希和 Checkout 结果。单击筛选按钮两次，核对高亮、Log 范围和树选择。用 `Navigate Log to Selected Branch Head` 检查目标提交被选中且滚动到可见区。打开 Compare 对话框核对双方独有提交，分别选中 HEAD、标签和非 HEAD 分支核对 Compare 与 Delete 的启用条件，确认删除后树与 Console 同步。对 `main`、HEAD 与远端分支执行 Update，通过 Fetch All Remotes 核对 `git fetch --all` 与 Console 输出。打开设置菜单检查五项操作和键盘焦点。在 Light、Dark 及 System 下检查栏宽、分隔线、收藏和选中颜色，核对浏览器控制台错误和未捕获异常均为 0。提取内联脚本执行 `node --check`，扫描主题变量声明以外的 CSS 与内联样式，确认使用主题变量表达颜色。
25. 在独立的 `relay-engine` 示例状态核对各本地分支的 `↙ / ↗`。右键 `main` 核对菜单分组顺序，执行 Update，确认 `↙2` 消失且 Console 出现 `git fetch origin main:main`。对 `fix/retry-budget` 使用 Push…，核对预填目标、确认后 `↗1` 消失，Console 出现 `git push origin fix/retry-budget` 且 HEAD 仍为 `feat/stream-cache`。检查 Rename… 右侧的 `F2`，分别通过菜单和键盘重命名，再通过 Delete 菜单和快捷键验证删除确认。当前分支的 Delete 快捷键不打开确认窗。
26. 单击 `7a4e921`，用 `Ctrl+Click` 添加 `21dc1b8`，核对单选和多选时 Changed files 均位于 Commit details 上方。向下和向上拖动水平分隔线，确认文件列表随之加高和缩短，两个区域在内容超出时各自滚动。核对多选摘要、聚合文件和增删行，打开文件 Diff。右键选中行，逐项核对复数复制、补丁预览与 Shelf 和两条提交对比。用 `Shift+Click` 选择经过 `c9f46de` 的可见区间，核对跨分支选择时 Squash 和 Drop 禁用且三条以上禁用对比。在独立示例状态分别合并和丢弃 `7a4e921`、`21dc1b8`，确认 HEAD 及第一父链变化、Console 输出和祖先引用。对来自其他分支的两条提交执行 Cherry-Pick，确认按祖先顺序追加。
27. 切换 Changed files 的 Group by directory，折叠和展开 `src/transport`，切换项目及刷新核对分组记忆。右键 `src/transport/stream.rs`，依次验证浮窗 Diff、Compare with Local、Show History for File、单文件补丁和 Revert Selected Changes。核对 `Path` 胶囊与匹配行、补丁中的单文件路径、Shelf 条目、Changes 中的反向未暂存改动和 Console 记录。
28. 从 Branch 菜单打开 Branch expression…，输入 `main..feat/stream-cache` 与 `main..HEAD`，核对胶囊和提交集合，验证错误表达式提示及 Clear。用 `Ctrl+G` 按哈希前缀、分支和标签跳转，检查选中行、滚动位置和未知引用提示。核对浏览器控制台错误与未捕获异常均为 0。

交互参考 [CLion Log tab](https://www.jetbrains.com/help/clion/log-tab.html)、[CLion Manage Git branches](https://www.jetbrains.com/help/clion/manage-branches.html) 和 [IntelliJ IDEA Investigate changes](https://www.jetbrains.com/help/idea/investigate-changes.html)。
