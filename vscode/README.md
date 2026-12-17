# Gitroom for VS Code

Gitroom 把分支树、提交图、文件差异和工作区操作放在同一个编辑器标签页中。适用于 Windows x64 本地受信任工作区，需在 PATH 中提供 Git。扩展包内含 Gitroom 的 Rust 引擎。

## 安装

在 VS Code 扩展面板的更多操作菜单中选择 **从 VSIX 安装…**，打开 Gitroom 的 Windows x64 安装包。进入受信任的本地工作区后可通过命令面板启动。

## 打开仓库

- 在命令面板运行 **Gitroom: Open Gitroom**。首次打开时自动查找工作区的 Git 仓库，之后恢复该工作区的项目和布局。
- 在源代码管理栏点击 Gitroom 的分支图标，或右键资源管理器中的目录，选择 **Open Repository in Gitroom…**。
- 顶部标签可左右拖动排序，移到两端会自动滚动。按 `Esc` 可取消拖动。聚焦标签后也可以按 `Shift + ← / →` 调整顺序。VS Code 按工作区记住排列顺序。
- 点击左上角 **Gitroom** 可查看最近项目、添加目录或打开设置。
- 编辑器较窄时，Log 自动收起右侧详情栏。点击上方的右面板按钮可查看提交详情和修改文件。

## 工作区

**Log** 提供分支管理、提交图、搜索、目录统计及文本和图片对比。**Changes** 提供暂存、取消暂存和提交。**Stashes** 和 **Worktrees** 管理已保存的更改和工作树。分支操作及同步任务的执行结果可在右下角 **Notifications** 查看。

操作针对本地真实仓库。删除分支、移除工作树或强制推送前，请核对确认框中的目标。Gitroom 使用当前系统的 Git 配置及已有凭据。

**Console** 保留 Git 命令记录，**Terminal** 在当前仓库打开 VS Code 集成终端。Diff 在编辑器内浮动、放大或停靠。主题默认跟随 VS Code，可在设置中将 `gitroom.theme` 设为 `system`、`light` 或 `dark`。关闭 Gitroom 标签页后，引擎完成已提交的操作并退出。

扩展的项目历史和布局按 VS Code 工作区保存，与独立桌面版分开。扩展仅面向本地 Windows x64 版 VS Code，远程开发窗口、浏览器版和受限模式暂不支持。
