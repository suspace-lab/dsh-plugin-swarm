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

> 注意：DSH CLI 会拒绝 `--profile desktop`（`profile "desktop" is managed exclusively by the Electron application`），桌面端请直接在 App 界面内安装。

### 方式 A：在 DeepSeek Harness 桌面端 UI 中安装（推荐）

1. 打开 `/Applications/DeepSeek Harness.app`。
2. 进入 **插件（Plugins）→ 添加插件（Add plugin）→ 安装第三方插件（Install a third-party plugin）**。
3. 粘贴以下任一地址并点击安装（推荐第一个，直接拉取预构建 `.tgz`，无需克隆仓库或审批 build 脚本）：
   - **GitHub Release 预构建包（推荐）**：
     ```text
     https://github.com/suspace-lab/dsh-plugin-swarm/releases/download/v0.1.2/dsh-plugin-swarm-0.1.2.tgz
     ```
   - **GitHub 仓库标签**：
     ```text
     github:suspace-lab/dsh-plugin-swarm#v0.1.2
     ```
   - **本机绝对路径**（克隆仓库到本地后）：
     ```text
     /绝对路径/to/dsh-plugin-swarm
     ```
4. 安装完成后在插件列表中启用，按提示重启（或热加载生效）即可。

### 方式 B：命令行安装（仅限 `web` 或自定义 profile）

```bash
dsh plugin --profile web add https://github.com/suspace-lab/dsh-plugin-swarm/releases/download/v0.1.2/dsh-plugin-swarm-0.1.2.tgz
```

> 卸载：桌面端在 **Plugins** 页面直接卸载；CLI profile 使用 `dsh plugin --profile web remove dsh-plugin-swarm`。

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
