# Gitroom

面向 Windows 的本地 Git 工作台。桌面应用沿用 [原型](Gitroom.html) 的主题、工作区和交互。产品范围见 [设计文档](docs/design.md)。

## 打开仓库

双击 [Gitroom.exe](Gitroom.exe) 启动桌面端。在 Gitroom 品牌菜单选择 **Open project directory…** 或 **Open project by path…**。打开真实仓库时，状态栏显示 **Local repository**。项目加号可搜索最近打开的工作区。内置示例以 **Sample mode** 标记。

在 **Changes** 中选择未暂存文件，可暂存整个文件或单个 Hunk。**Commit** 提交索引中的内容。**Fetch / Pull / Push** 使用当前分支的远端和上游。**Console** 显示 Git 命令、输出和退出码。**Stashes** 提供保存、应用、弹出、创建分支和删除，**Worktrees** 显示关联的工作树并可作为项目打开。

## 开发与构建

需要 Node.js、Rust MSVC 工具链、Windows SDK、WebView2 和 Git for Windows。

```powershell
npm ci
npm run tauri dev
```

```powershell
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
npm run tauri build -- --no-bundle
```

前端源码位于 `src`。Rust 仓库管理、读取、Git 写操作、文件监听与类型化 IPC 位于 `src-tauri/src`。桌面配置和项目历史保存在当前用户的应用数据目录。
