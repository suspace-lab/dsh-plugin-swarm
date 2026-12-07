# dsh-plugin-swarm 审计总结 —— 官方能力利用度 & Board 滚动修复

- 审计对象：`dsh-plugin-swarm@0.1.2`（本仓库，HEAD `ffea84e` + 本次修复）
- 运行环境：DeepSeek Harness **0.2.2-rc.5**（Desktop，官方包在 `app.asar/dsh/node_modules/@deepseek-ai/`）
- 审计方式：只读源码核对 + `cordis_inspect_query`（Host `Service`/`Slots`/`Theme`/`Tool`）+ 官方包 `src`/`README` 对照 + 本机 54 个真实会话日志解码扫描
- 分报告：
  - [host.md](host.md) —— Host 扩展点逐项审计（工具/subagents/worktrees/routes/commands/Config/生命周期/投影/存量日志修复脚本）
  - [client.md](client.md) —— Client 扩展点逐项审计（模块包装/Slot/Theme/Locale/数据通道/可访问性）
  - [official-stack.md](official-stack.md) —— 官方多智能体栈 vs 插件：18 项能力对照 + 三条迁移路线 + 重复度判断

---

## 0. 一句话结论

**没有利用好官方能力，而是在官方多智能体栈旁边平行造了一整套；并且这套平行实现里有一个 P0：它把自定义 `swarm/*` 事件写进会话日志，会让用过插件的会话在重启后打不开。** 本次已修复用户报的滚动 bug，并实现了 P0 修复（停止写 Session 事件，看板/名册迁入 `ctx.storageDomain`）；存量日志修复脚本已就绪，但真实日志仍需停机执行（未擅自改真实日志）。

---

## 1. 本次实际改动

### 1.1 Board 从会话界面进入后滚轮无效（已修复）

**根因（双重）**

1. `conversation.view` 里没有 `data-conversation-composer-overlay` 时，宿主 `.viewArea` 是 `flex:1 0 auto; min-height:auto`（`dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css:508-512`），`.sw-root { height:100% }` 百分比解析成 `auto`，`.sw-feed` 的 `flex:1` 没有可分配高度 → **feed 自身不可滚**，整块 Board 把宿主 transcript 滚动体撑高。
2. `.sw-feed` 同时带着 `overscroll-behavior: contain`。按 CSS Overscroll 规范与 Chrome 官方说明，`overscroll-behavior` 对**不可滚动的 scroll container 同样生效**，`contain` 会切断滚动链，于是滚轮手势在 feed 上被吞掉，到不了真正能滚的宿主滚动体；而拖右侧滚动条是直接操作那个滚动体，所以“能用”。这正是用户描述的现象。

**修复（`src/client/styles.ts`）**

```css
.sw-root {
  /* 宿主 ConversationContent 在 scrollBody 上发布这两个测量值 */
  height: calc(var(--dsh-conversation-viewport-height, 100%) - var(--dsh-composer-height, 0px));
  min-height: 0;
}
.sw-feed { flex: 1; min-height: 0; overflow-y: auto; /* 不再写 overscroll-behavior: contain */ }
```

- 有宿主变量时：Board 精确占住“viewport − 宿主 composer”这一条带，`.sw-feed` 变成真正的滚动容器，滚轮/触控板正常滚动，header 与 Board composer 钉住。
- 无宿主变量时（右侧栏 tab、首帧、旧版本宿主）：回退 `100%`，由祖先滚动（且已去掉 `contain`，滚轮仍可用）。
- 为什么不用官方 `data-conversation-composer-overlay` 契约：该契约要求 View **不自带 composer**（Trajectory 就是范例），而本 Board 自带输入框；两者叠用会被宿主常驻 composer 覆盖。取舍表见 [client.md §P1-2](client.md)。中期建议：`conversation.view` 改为只读视图，完整交互只留右侧栏 tab，再切回 overlay 契约。

**验证**

- `pnpm typecheck` 通过；`pnpm test` **18/18 通过**（新增 `tests/client-styles.test.ts` 两条回归断言：根节点必须读取两个宿主变量；`.sw-feed` 不得出现 `overscroll-behavior`）。
- `pnpm build` 重新产出 `lib/client.js`（仓库内提交预构建产物），并已同步到本机已安装副本（`~/.dsh/profiles/desktop/node_modules/dsh-plugin-swarm/lib/client.js`，原文件备份为 `*.bak-before-scroll-fix`）。**重启 DSH 桌面端后生效。**
- 未做浏览器内视觉验证（本会话无浏览器控制能力）；结论基于已安装宿主源码与实时 Slot/Theme 取证。

### 1.2 P0 代码修复（已实现，未发版）

- 删除 `src/host/projection.ts` 与全部 `session.append('swarm/...')` 写入点（9 种自定义事件）。
- 新增 `src/host/store.ts`：`SwarmStore` 以 **`ctx.storageDomain`** 域 `dsh_plugin_swarm`（`layout: 'per-record'`，表 `states`，按 root SessionId 分键，`swarmStateSchema` 校验）持久化看板/名册；服务不可用时退化为进程内 Map 并在 Host 控制台警告一次。域名字符集受 storage 后端约束（`^[a-z][a-z0-9_]*$`，不能用连字符）。
- `src/host/service.ts` 的所有状态变更改为纯快照迁移（`upsertMember`/`patchMember`/`withPost`），去掉 10 处 `sessions.flush(root.session)`。
- `routes.ts` 的 3 条 Fetch 路由改为 `ctx.effect(() => connection.fetch.register(...))`，插件卸载/热重载不再残留注册。
- 删除从未落地的 `conversation.session.panel.section` 注册与 `SwarmPanel.tsx`（0.2.2-rc.5 没有该 Slot）。
- 移除工具定义里非官方的 `environment` 字段。
- 回归护栏：`tests/session-log-safety.test.ts` 断言 `src/host` 不出现 `session.append` / `swarm/*` 事件常量 / `sessionProjections`；`tests/service.test.ts` 断言全生命周期 `sessionAppends` 为空；`tests/store.test.ts` 覆盖存储域与内存回退。
- 行为取舍（已写入 README）：fork 从空看板开始；卸载插件不清理域数据；旧版本已写入的看板不会自动迁移（日志修复后仍保留在日志里但不再展示）。

### 1.3 存量日志修复脚本

`scripts/repair-session-swarm-events.mjs`（`pnpm repair:swarm-events`）—— 见 §2.4。

---

## 2. P0（已修复代码，存量数据待修复）：插件会让会话在重启后打不开

### 2.1 证据链（已逐条核对安装版本源码）

1. `SwarmService` 把 9 种自定义类型写进根会话：`swarm/activate`、`swarm/title`、`swarm/member-added`、`swarm/member-model`、`swarm/member-killed`、`swarm/member-read`、`swarm/member-nudged`、`swarm/member-wait`、`swarm/post`（`src/host/projection.ts:19-27`；写入点 `src/host/service.ts:424,448,463,687,868,989,1271,1279,1283,1337`）。
2. `Session.append(type, data)` 构造事件时**没有** `ignorable` 字段（`dsh-session/src/index.ts:540-545`）；只有 `appendPluginRecord()` 会写 `ignorable: true`（`:929-945`）。
3. 存档读取时，未知类型且非 ignorable 直接拒绝：
   - `dsh-session-persistence/src/storage-contract.ts:75-79` —— `refusing to interpret the log`
   - `dsh-session-persistence-jsonl/src/format.ts:493-496` —— 每个事件行都过 `assertV4RowAdmission`
   - `dsh-session-format-v3-to-v4/src/validation.ts:59-64`
4. `KNOWN_SESSION_EVENT_TYPES` 不含 `swarm/*`（`dsh-session/src/known-event-types.ts:22-86`）。
5. 官方文档明确禁止：`dsh-doc/references/practices.md:21` —— “Do not append session events with a new `type` … the Session would refuse to reopen.”

### 2.2 本机实测影响面

解码 `~/.dsh/sessions` 下全部 54 个 v4 日志（多 zstd frame 拼接），**4 个会话已被污染**，其中包括当前会话与上一次真实跑过 swarm 的会话（36 条 `swarm/*`）。这些会话在下次启动 DSH 后会被持久化层拒绝打开；fork 继承同一前缀，fork 也会一起坏。

### 2.3 正确方向（已按 A 实现）

- **A（推荐，先止血）**：不再把 Board 状态写会话日志。Board/roster/cursor 移到 `ctx.storageDomain`（官方服务）或进程内 + 磁盘 JSON；模型可见性不受影响——`swarm_post`/`swarm` 的工具结果本来就有官方 `tool/call` + `tool/result` 记录。
- **B**：折叠已有官方事件（`tool/result.meta` 的 `presentationMeta`、`command/run`、`assistant/message`），不新增 type。详见 [host.md §1](host.md) 方案 B。
- **C（不推荐）**：伪装成 `team/task` —— 会绕过 Team 的 CAS/journal，污染任务板。
- `appendPluginRecord` 是技术上唯一能写“自定义 ignorable 记录”的入口，但：`dsh-session/README.md` 明确第三方不得调用、仅 `packages/experimental/` 可用；且当前 profile 的 `node_modules` 没有 `@deepseek-ai/dsh-session`，**直接 import 会解析失败**（插件目前也没有任何 `@deepseek-ai/*` 运行时 import）。

### 2.4 存量日志修复（必须停机执行）

脚本会在**不改变行序、`seq`、`data`、时间戳**的前提下，只给 `swarm/*` 行补 `"ignorable":true`，并且只重压包含这些行的 zstd frame；其余 frame 字节原样保留。已在本机 4 个日志**副本**上通过官方 `restoreReleasedV4Artifact` 全量校验，且幂等。

```bash
# 1) 先彻底退出 DSH（Desktop 与 dsh web 都退出）
pgrep -fl "DeepSeek Harness|dsh " || true

# 2) 备份受影响的会话目录（脚本只会在 --apply 时改写）
cd ~/.dsh/sessions/--Users-qiaosu-codes-dsh-plugin-swarm--
for d in session-14e29ed0-12ae-4373-a844-e3f15e43ee8b \
         session-28b73e95-ed4d-44a3-9a72-74f50ab9d16f \
         session-3dc7c16b-0662-42b0-8231-70c29432c998 \
         session-9e925391-fcfd-4a16-8f58-458068a690f8; do
  cp -Rp "$d" "$d.bak-$(date +%Y%m%d-%H%M%S)"
done

# 3) 在仓库里先 dry-run（会打印 restore=ok），再 --apply
cd ~/codes/dsh-plugin-swarm
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/repair-session-swarm-events.mjs
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/repair-session-swarm-events.mjs --apply
```

> 顺序很重要：**先让新版本不再写 `swarm/*`，再修复日志**，否则修完又被写脏。当前会话仍在写入，必须停机。脚本对 `session.lock`、TOCTOU（修复期间文件变化）、尾部 torn frame 都会拒绝执行；`--force` 只在确认无写入者后使用。

---

## 3. 官方能力利用度

| 官方能力 | 插件现状 | 判定 |
|---|---|---|
| `ctx.subagents` 派生/消息/中断（`startActivation`/`sendMessage`/`interrupt`/`rootOf`/`namesOf`） | 用了，语义正确 | ✅ 基本符合 |
| `ctx.sessionProjections` | 注册了 `swarm` 投影，但 `init` 忽略 fork 继承切点、`wire.view` 每次新建对象、状态无上限、未设 `wire.summary:false` | ⚠️ 形似 |
| `ctx.commands`（`/swarm`） | `CommandDefinition` 逐字段符合官方契约 | ✅ 符合 |
| `ctx.worktrees`（sandbox 感知、写日志、归档回收） | 自跑 `git worktree/clone` + `rm -rf` | ❌ 没用 |
| 官方 Agent Teams（`agentTeams` + `team_task_*` 任务板/CAS/依赖） | 自造自由文本 board 替代任务板 | ❌ 没用 |
| `list_agents` / `wait_agent` / `send_message`（官方控制面） | 平行实现 `swarm_*` 工具 | ⚠️ 重复 |
| `subagent/model-selection-policy` + `list_subagent_models`（模型授权） | 直接 `llm.listProviders` 全量列、直接塞 `agentOptions` | ❌ 绕过策略 |
| `ctx.subagents.selectModel` | **0.2.2-rc.5 不存在**，代码里是死分支（fallback 到 `agent.model.select`，只对 live agent 有效） | ❌ 死代码 |
| Client Slot `conversation.session.panel.section` | 实时 Slot 树里**不存在**这个 slot → 注册永久空转（`inject` 等不到声明直接 return） | ❌ 空转 |
| `useProjection` 推送 | Board 用 1.5s HTTP 轮询（`/api/swarm.state`） | ⚠️ 反向 |
| Theme token `--dsw-alias-*` | 全用不存在的 `--color-*`/`--font-*`，回退到 `Canvas`/`currentColor`/硬编码色 | ❌ 没用 |
| `ctx.locale` | 全部硬编码英文 | ❌ 没用 |
| live 模型热切 / 公共消息板 / 未读游标 / 批量分片 / 按 worker 预置工作区 | 官方没有等价物或只有部分等价 | ✅ 真增量（保留） |

### 3.1 其他必须修的硬问题（P1）

1. **worker 名校验与官方不一致**：插件 `^[a-z0-9][a-z0-9_-]{0,23}$`（`src/shared/names.ts:9`）允许数字开头/下划线/24 字符；官方是 `^[a-z][a-z0-9-]{0,31}$` 且 `lead` 保留。`swarm add name="2fast"`/`code_reviewer` 会通过插件校验、在 `startActivation` 处报 `INVALID_AGENT_NAME`。
2. **`maxDepth: 4` 写死**（`src/host/service.ts:654`），绕过 Host 策略；应用 `ctx.subagents.resolveMaxDepth()`。
3. **限额自造**：插件默认 10，官方 `maxActiveSubagents` 默认 8、按树共享；达到官方上限后第 9/10 个 worker 会失败。
4. **routes 注册未包 `ctx.effect`**（`src/host/routes.ts:44-194`）：`connection.fetch.register` 绑定在 Connection service 的 ctx 上，插件热重载后同 path 二次注册会抛 “already registered”。
5. **waiters / activations 无生命周期**：插件卸载后 `swarm_wait` 的 Promise 不 settle，`activations` 只增不减；`handleSubagentEnd` 用永不取消的 `new AbortController().signal`。官方 `wait_agent` 有 lifetime/disposed/timeout 处理，可直接对照。
6. **Config 无 schema**：`index.ts` 没有 `export const Config`，错误配置要到 projection 里才炸；`cordis.patch.yml` 的 `autoOpenBoard` 是死配置（全仓无读取）。
7. **投影状态无上限 + 双重存储**：所有 post 常驻 projection state 并随 checkpoint 全量写 `session_projcache`，同时日志里还有一份 `swarm/post`。
8. **`swarm kill` 名不副实**：只做 `interrupt + dispose + roster tombstone`，子会话仍可被官方 `send_message` 冷恢复；工具描述 “permanently destroys” 过度承诺。
9. **UI 入口重复**：`conversation.view` 大 tab + 右侧栏 tab + 已空转的 session panel，而官方 Subagent 面板已在 `conversation.session.header.actions.subagent.footer` 展示同一批子代理。
10. **主题/本地化**：见 [client.md §P1-4/P1-5](client.md)（含完整 token 映射表与硬编码色清单）。

---

## 4. 建议的落地顺序

1. ~~**止血**：停止写 `swarm/*`（storageDomain），去掉 `sessionProjections`。~~ **已实现**（见 §1.2），待发布/重装。
2. **修数据**：按 §2.4 修复 4 个存量日志；启动确认可打开。
3. **对齐身份/限额/模型策略**（1–2 天，低风险高收益）：名字正则、`maxActiveSubagents`、`resolveMaxDepth`、`list_subagent_models`、删 `selectModel` 死分支。
4. **生命周期**：routes 包 effect、waiters/activations 托管、`ctx.effect` 清理。
5. **架构**：任务归 `agentTeams`，控制归官方 subagent 工具，board 定位为“讨论层”；迁移路线 A/B/C 见 [official-stack.md §4](official-stack.md)。
6. **UI**：删空转 slot；Board 主入口收敛到右侧栏；接入 `--dsw-alias-*` 与 `ctx.locale`。

---

## 5. 验证与未验证

**已验证**：`pnpm typecheck`；`pnpm test`（**25/25**：滚动回归、store 域/内存回退、会话日志安全护栏、全生命周期集成）；`pnpm build`；`lib/index.js` 仅 import node 内置模块与 `zod`，无 `session.append` / `sessionProjections` / `swarm/*` 事件；已安装副本与仓库构建产物 SHA-256 一致；修复脚本在 4 个日志副本上通过官方 `restoreReleasedV4Artifact` 且幂等；本机 54 个日志的扫描结果。

**未验证**：浏览器内视觉效果（无浏览器控制能力）；`--dsw-conversation-viewport-height` 在用户实际窗口中的像素表现（仅按宿主源码推导，并有 `100%` 兜底）；第三方插件 import `@deepseek-ai/*` 的加载器解析（静态证据表明不可行，未实测改造）。
