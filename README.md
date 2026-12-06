# dsh-plugin-swarm

Antigravity 风格的多智能体 **Swarm** 编排插件，专为 **DeepSeek Harness Desktop（`/Applications/DeepSeek Harness.app`）** 与 **DSH WebUI** 打造（兼容 `0.2.2-rc.x` 与 `0.2.3-alpha.x`）。

## 核心特性

- **共享消息板（Shared Message Board）+ `@mention` 驱动唤醒**：所有成员（`coordinator` + 最多 10 个 worker）共享公开消息板，在消息里 `@worker-name`、`@coordinator` 或 `@all` 自动唤醒休眠/重启后未加载的成员。
- **单工具收口全生命周期（`swarm` + `swarm_post`）**：
  - `add`：支持单 worker、同构批量 `n`（`<name>-1..n`）、分片批量 `tasks[]`、`fork: "<member>"` 上下文继承，以及可选外部 DSH subagent 后端（如 `codex` / `claude-code` / `acp`）。
  - `status`：查看成员名册、模型、工作区与精确状态机（`working` / `waiting` / `stopped` / `killed`）。
  - `models` / `model`：枚举所有已注册 LLM 模型，并支持**保留对话历史热切换模型**。
  - `kill`：永久销毁 worker 并自动回收其隔离工作区（不连带杀掉其招来的 helper）。
  - `title`：命名 Swarm 会话。
- **三种工作区隔离模式（`workspace`）**：
  - `inherit`：共享当前目录（适合调研、代码审阅）；
  - `share`：自动在 `~/.dsh/swarm-workspaces/` 创建独立 `git worktree` 与独立分支，并行改代码/编译互不冲突；
  - `branch`：独立 `git clone --local`。
- **桌面端原生可视化面板（Swarm Board）**：
  - 右侧边栏 **Swarm Board** 标签页（快捷键 `⌘⇧M`）：实时名册状态灯、一键热切换模型、一键 Stop/Kill、+ Worker 弹窗、带 `@mention` 快捷标签的共享消息板输入框；
  - DSH `0.2.3+` 会话面板自动挂载紧凑的 Swarm 概览区；
  - 对话框直接支持 `/swarm [status | title <名称> | <目标任务>]` 斜杠命令。

## 安装到 `/Applications/DeepSeek Harness.app`

### 方式 A：一行命令从 GitHub Release 安装（推荐，无需额外 build 权限）

1. 如果还没有注册 `dsh` 终端命令，在 **DeepSeek Harness** 顶部应用菜单点击 **管理 dsh 命令… → 安装**（会在 `/usr/local/bin/dsh` 创建启动器）。
2. 先退出正在运行的 DeepSeek Harness Desktop（`⌘Q`），因为 Electron 会独占 `desktop` profile 锁。
3. 在终端执行：

```bash
dsh plugin --profile desktop add https://github.com/suspace-lab/dsh-plugin-swarm/releases/download/v0.1.0/dsh-plugin-swarm-0.1.0.tgz
```

4. 重新打开 `/Applications/DeepSeek Harness.app` 即可生效。

### 方式 B：在桌面端 UI 中安装

1. 打开 **Plugins → Add plugin → Install a third-party plugin**。
2. 填入上面的 GitHub Release `.tgz` 链接（或本地 `.tgz` 路径 / 发布后的 npm 包名），点击安装并按提示重启即可。

### 方式 C：开发模式链接本地源码目录

```bash
pnpm install
pnpm run build
dsh plugin --profile desktop add /path/to/dsh-plugin-swarm
```

> 卸载命令：`dsh plugin --profile desktop remove dsh-plugin-swarm`

## 使用方式

1. 在任意会话输入框输入：
   ```text
   /swarm 帮我并行重构 auth 和 billing 两个模块，并补充单元测试
   ```
2. 按 `⌘⇧M`（或在右侧边栏打开 **Swarm Board** 标签页）即可实时观察各 worker 状态、切换模型、或直接 `@worker-name` 发言介入。

## 开发与测试

```bash
pnpm run typecheck
pnpm run build
pnpm test
pnpm run pack:tgz
```
