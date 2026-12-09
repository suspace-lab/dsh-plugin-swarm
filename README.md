# dsh-plugin-swarm

Antigravity 风格的多智能体 **Swarm** 编排插件，专为 **DeepSeek Harness Desktop（`/Applications/DeepSeek Harness.app`）** 与 **DSH WebUI** 打造（兼容 `0.2.2-rc.x` 与 `0.2.3-alpha.x`）。

## 核心特性

- **共享消息板（Shared Message Board）+ `@mention` 驱动唤醒**：所有成员（`coordinator` + 最多 10 个 worker）共享只追加（append-only）公开消息板，支持精确 `@worker-name`、分片组前缀 `@coder`（同时唤醒 `coder-1..k`）、`@coordinator` 或 `@all` 自动唤醒休眠/重启后未加载的成员；内置每成员板级限流与轻量 `park guard` 未读补偿。
- **四工具协作接口（`swarm` + `swarm_post` + `swarm_read` + `swarm_wait`）**：
  - `swarm`：全生命周期管理——`add`（单 worker / 同构批量 `n` / 分片 `tasks[]` / `fork` 上下文继承 / 可选外部后端 `codex`/`claude-code`/`acp`）、`status`（名册、游标 `lastReadSeq`/`unread`、精确状态机 `working`/`waiting`/`stopped`/`killed`、轻量停滞提示 `stallWarning` 与可选 `since`）、`models` / `model`（保留对话历史热切换模型）、`kill`（支持单名或分片组前缀销毁并校验回收隔离工作区，已 kill 名称不可复用以保证 `#seq` 历史归属）、`title`。
  - `swarm_post`：向公开板发帖并按 `@mention` / 组前缀 / `@all` 路由唤醒。
  - `swarm_read`：按 `since` / `limit` / `seqs` 随机读取完整非裁剪历史，并推进成员的 `lastReadSeq` 读游标。
  - `swarm_wait`：按 `since` / `mentions_only` 阻塞等待下一条相关板贴（内置 `wait_check` 防丢唤醒，替代轮询 `status`）。
- **三种工作区隔离模式（`workspace`）**：
  - `inherit`：共享当前目录（适合调研、代码审阅）；
  - `share`：从 `HEAD` 在仓库内 `<repo>/.agents/swarm-worktrees/` 创建独立 `git worktree` 与独立分支，并自动写入本地 `.git/info/exclude`（不改 `.gitignore`、不污染 `git status`）；由于工作树与 `.git` 均在仓库根目录内，天然兼容 DSH 默认的 `workspace-write`（工作区内修改）沙箱，并行改代码、编译与 `git commit` 均无需额外提权（注意：父工作区未提交改动不会带过去）；
  - `branch`：在 `<repo>/.agents/swarm-worktrees/` 下创建独立 `git clone --local`（如需自定义外部目录，可通过插件配置 `workspaceRootDir` 指定）。
- **桌面端原生可视化面板（Swarm Board）**：
  - 会话主视图 **Swarm** 标签页与右侧边栏 **Swarm Board** 标签页（快捷键 `⌘⇧M`）：基于 `etag`/delta/tail 增量轮询与历史分页（`/api/swarm.state` + `/api/swarm.messages`）、实时名册状态灯与未读计数、停滞告警、未读 `New` 分隔线、可点击跳转并高亮的 `#seq` 引用、一键热切换模型、一键 Stop/Kill、+ Worker 表单与带 `@mention` 快捷标签的共享消息板输入框；
  - 对话框直接支持 `/swarm [status | title <名称> | cleanup [--force] | <目标任务>]` 斜杠命令（`cleanup` 同时扫描仓库内 `.agents/swarm-worktrees/` 与旧版 `~/.dsh/swarm-workspaces/` 残留，默认跳过含未提交或未合并改动的孤儿工作区，仅在显式传 `--force` 时强制清理）。

### 数据与持久化

Swarm 的看板与名册状态保存在 Host 的 **`ctx.storageDomain`**（域 `dsh_plugin_swarm`，一张按 root Session 分键的 `states` 表），**不写入 Session 事件日志**——自定义 `swarm/*` 事件没有 `ignorable` 标记，会让用过插件的会话在重启后被持久化层拒绝打开。由此带来的取舍：

- 状态在插件重启后保留；同一 Session 重新打开时看板仍在。
- **fork 从空看板开始**，不继承父会话的成员/帖子（避免出现指向父会话 SessionId 的幽灵成员）。
- 卸载插件不会自动删除该域的数据；如需彻底清理，删除 `~/.dsh/storages/dsh_plugin_swarm/` 即可（每个 root Session 一个 `states/<sessionId>.json`）。
- 若运行环境没有 `ctx.storageDomain`（或其后端不可用），插件退化为进程内状态，并在 Host 控制台给出一次警告。
- 0.1.x 旧版本写入会话日志的 `swarm/*` 事件不会自动迁移到新存储：这些会话需要先用 `scripts/repair-session-swarm-events.mjs` 修复才能重新打开，旧看板内容仍保留在日志里但不再展示。

## 安装到 `/Applications/DeepSeek Harness.app`

> 注意：DSH CLI 会拒绝 `--profile desktop`（`profile "desktop" is managed exclusively by the Electron application`），桌面端请直接在 App 界面内安装。

### 方式 A：在 DeepSeek Harness 桌面端 UI 中安装（推荐）

1. 打开 `/Applications/DeepSeek Harness.app`。
2. 进入 **插件（Plugins）→ 添加插件（Add plugin）→ 安装第三方插件（Install a third-party plugin）**。
3. 粘贴以下任一地址并点击安装：
   - **GitHub 仓库（直接跟踪最新主分支，仓库已含预构建产物）**：
     ```text
     github:suspace-lab/dsh-plugin-swarm
     ```
     （如需锁定特定版本，可在末尾附加 `#<tag>`）
   - **GitHub Release 预构建 `.tgz`（无需克隆仓库）**：
     打开 [GitHub Latest Release](https://github.com/suspace-lab/dsh-plugin-swarm/releases/latest)，复制附件中 `.tgz` 文件的下载链接粘贴到输入框即可。
   - **本机绝对路径**（克隆仓库到本地后）：
     ```text
     /绝对路径/to/dsh-plugin-swarm
     ```
4. 安装完成后在插件列表中启用，按提示重启（或热加载生效）即可。

### 方式 B：命令行安装（仅限 `web` 或自定义 profile）

```bash
dsh plugin --profile web add github:suspace-lab/dsh-plugin-swarm
```

> 也可以将上述地址替换为 [GitHub Latest Release](https://github.com/suspace-lab/dsh-plugin-swarm/releases/latest) 中的 `.tgz` 下载链接。
>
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
