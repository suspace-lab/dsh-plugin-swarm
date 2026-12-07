# dsh-plugin-swarm Host 扩展点审计

- 审计对象：`dsh-plugin-swarm` v0.1.2（仓库 `/Users/qiaosu/codes/dsh-plugin-swarm`）
- 运行环境：DeepSeek Harness Desktop 0.2.2-rc.5（`DSH_INSTALL_DIR=$DSH_INSTALL_DIR`，位于 `app.asar` 内）
- 审计范围：`src/host/{index,service,routes,tools,command,projection,workspace}.ts`、`src/shared/{types,names}.ts`、`cordis.patch.yml`
- 方法：源码逐行核对 + `cordis_inspect_query(platform=host, provider=Service)` 取得运行时精确方法表 + 官方包 `README`/`src`/`docs` 对照 + 对真实会话日志做只读扫描与**副本**修复验证
- 约束遵守：未修改 `src/`、未安装依赖、未改 DSH profile；仅新增本报告文件，修复脚本与验证都在 `/tmp` 的副本上完成

> 官方包根目录记为 **G**：
> `G = /Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai`
> 以下官方证据都写成相对 G 的包路径（如 `dsh-session/src/index.ts:540`），便于复核。
> 文档（dsh-doc skill）根目录记为 **R**：`G/dsh-agent-preset/skills/dsh-doc/references/`。

---

## 摘要（最重要的 6 条）

1. **P0 / 违反**：`SwarmService` 把 `swarm/activate`、`swarm/title`、`swarm/member-*`、`swarm/post` 等**自定义 type** 直接写进 root Session 日志（`src/host/service.ts:424,448,463,687,868,989,1271,1279,1283,1337`）。`Session.append()` 不能带 `ignorable`，而 DSH 读取存档日志时对「未知 type 且非 ignorable」直接抛 `SessionFormatUnsupportedError`，**该会话从此无法在重启后打开**。这与 `R/practices.md:21` 和官方 `dsh-session/src/known-event-types.ts:9-21`、`dsh-session-persistence/src/storage-contract.ts:75-79`、`dsh-session-format-v3-to-v4/src/validation.ts:59-63` 完全冲突。本机已实测到 **4 个真实会话日志**被污染（含当前会话）。
2. **P0 / 存量修复不在插件能力范围内**：被污染的日志在插件加载**之前**就被持久化层拒绝，插件侧无法兜底；必须停机后对日志做一次外科手术（给 `swarm/*` 行补 `"ignorable":true`）。本报告第 1b 节给出了已在本机 4 个日志**副本**上通过官方 `restoreReleasedV4Artifact` 全量校验的脚本、执行顺序与风险。
3. **P1 / 自造轮子**：roster 与 board 的“强语义”官方事件已经存在：`subagent/descriptor`、`subagent/catalog`（`dsh-subagent/src/descriptor.ts:38`、`catalog.ts:52`）与 `team/task`、`team/member`（`dsh-agent-team/src/types.ts:179-181`）；工具调用本身也会写入 `tool/call.arguments`（`dsh-session/src/types.ts:369`），`tool/result.meta` 还能持久化插件结构化数据（`dsh-tools/src/contracts.ts:17-40`、`pipeline.ts:557-572`）。现有 `swarm/*` 是对官方持久化能力的重复实现且不合规。
4. **P1 / 部分符合**：`subagents.startActivation / sendMessage / interrupt / rootOf / namesOf / getProvider` 都是官方 API，用法基本正确；但 `subagents.selectModel` **在 0.2.2-rc.5 根本不存在**（`cordis_inspect_query` 的 `subagents` 方法表无此方法），`subagentModelSelection` 也不是热切换入口，而是「是否允许委派时选模型」的设置所有者（`dsh-tool-subagent/src/model-selection-settings.ts:1,36-60`）。worker 名校验（`src/shared/names.ts:9`）与官方 `^[a-z][a-z0-9-]{0,31}$`、≠`lead`（`dsh-subagent/src/names.ts:13-24`）不一致，会把 `my_worker`、`1worker`、25–32 字符等名字送进 `startActivation` 并抛 `INVALID_AGENT_NAME`。
5. **P1 / 自造轮子**：`src/host/workspace.ts` 用 `node:child_process` 直跑 `git worktree/clone`，绕开了官方 `ctx.worktrees`（挂载文件系统 + sandbox policy、写 Session 日志、会话归档时回收：`dsh-experimental-worktree/src/index.ts:81-88,146-158`）。同时 `ctx.connection.fetch.register` 没有按官方模式包进 `ctx.effect`（注册实际挂在 Connection service 的 context 上，`dsh-client-connection/src/rpc-host.ts:104-119,234-250`），插件卸载后路由残留，重新启用时报 “already registered”。这两处都属“生命周期/扩展点用错”，而不只是风格问题。
6. **P2 / 部分符合**：工具注册、`systemPrompt.section()`、`commands.register()`、`ctx.provide()` 的用法本身正确（都是 fiber effect 所有）；`command.ts` 的 `CommandDefinition` 字段与官方契约逐项吻合。但工具定义里的 `environment:'independent'` 不是官方字段（`dsh-llm/src/types.ts:517-528`），`output.schema` 一律 `{type:'string'}` 放弃结构化输出，`rawArgs` 手工校验与官方 `defineTool` 校验重复；投影状态里 board **无上限增长**、`wire.view` 每次新建对象、`apply` 用 `Date.now()`，都违反 `dsh-session-projection` 的「whole-value / 引用稳定 / 纯折叠」约定。

---

## 一、逐项发现

### 1. 自定义 Session 事件 `swarm/*` — **P0，违反官方硬契约**

**证据（本项目）**

| 位置 | 行为 |
|---|---|
| `src/host/projection.ts:19-27` | 定义 9 个 `swarm/*` type |
| `src/host/service.ts:424` | `activate()`：`session.append(SWARM_EVENT_ACTIVATE, …)` |
| `src/host/service.ts:448`、`:687` | `SWARM_EVENT_MEMBER_ADDED`（coordinator / worker） |
| `src/host/service.ts:463` | `SWARM_EVENT_TITLE` |
| `src/host/service.ts:868` | `SWARM_EVENT_MEMBER_MODEL` |
| `src/host/service.ts:989` | `SWARM_EVENT_MEMBER_KILLED` |
| `src/host/service.ts:1271`、`:1279`、`:1283` | `MEMBER_READ` / `MEMBER_NUDGED` / `MEMBER_WAIT` |
| `src/host/service.ts:1337` | `SWARM_EVENT_POST`（board 每条消息一行） |
| `src/host/projection.ts:99-220` | 把这些事件折叠成 `swarm` projection state |
| `src/host/index.ts:19-26` | `inject` 依赖 `sessionProjections`，把上述状态当“可重开会话恢复”的持久层 |

**官方依据**

- `R/practices.md:21`：**“Do not append session events with a new `type`. Readers accept an unknown stored event only when its envelope carries `ignorable: true`, and live `Session.append()` cannot set that marker, so the Session would refuse to reopen.”**
- 运行时机制：`dsh-session/src/index.ts:540-545` 的 `createAppendEvent()` 只构造 `{type,seq,time,data,surface…}`，**没有** `ignorable`；只有 `appendPluginRecord()` 在 `dsh-session/src/index.ts:936-942` 加 `ignorable:true`。
- 读取拒绝链：
  - `dsh-session/src/known-event-types.ts:9-21`：`KNOWN_SESSION_EVENT_TYPES` 是“本 build 认识的完整事件词汇表”，日志里出现集合外 type 且未标 ignorable 时**拒绝解释**；
  - `dsh-session-persistence/src/storage-contract.ts:69-80`：`validateStoredEvents()` 对每个事件执行 `if (!KNOWN_SESSION_EVENT_TYPES.has(type) && event.ignorable !== true) throw unsupported("… refusing to interpret the log …")`；
  - `dsh-session-format-v3-to-v4/src/validation.ts:58-65`：`restoreReleasedV4Artifact()` 同样在未知且非 ignorable 时抛 `SessionFormatUnsupportedMigrationError`，仅对 `ignorable === true` 的未知事件执行 `continue` 跳过；
  - `dsh-session-projection` 的回复路径需要能**重放整条日志**才能 `stateOf()`，而重放首先要求日志可打开。
- `appendPluginRecord` 不是出路：`dsh-session/README.md:72` 明确 “**Plugins outside this repository must not call it either**”，且它只面向 `packages/experimental/`，跨格式迁移仅 best-effort（同 README`:76`）。

**影响**

- 任何触发过 `/swarm`、`swarm_post`、`swarm_read`、`swarm_wait` 的会话，在**重启 DSH 后**会打不开/无法 resume；fork 继承同一前缀，**fork 也一起坏**。
- 冷启动时 session list / 历史列表对该会话报失败；`sessionProjectionCache` 无法救（它在日志读取之后）。
- 本机实测：`~/.dsh/sessions/--Users-qiaosu-codes-dsh-plugin-swarm--/` 下 4 个 `session.v4.jsonl.zstd` 含 `swarm/*`（详见 §1b），包含**当前这个会话**。

**修复建议**

> 目标不是“少写几个 type”，而是**不再把插件状态写进 Session 事件流**。两条路线：

**方案 A（推荐，改动最小，先止血）**：board/roster/cursor 移到 `ctx.storageDomain`（官方、schema 校验、durable、写后可见：`G/dsh-storage-domain/README.md:30-58`），删除全部 `session.append(SWARM_EVENT_*)`。

```diff
- const state = this.stateOf(root.session)          // projection
+ const state = await this.store.load(root.id)       // storageDomain / 内存 Map
...
- root.session.append(SWARM_EVENT_POST, { post })
+ await this.store.append(root.id, post)
```

- `storageDomain` 是可选服务：`ctx.inject(['storageDomain'], …)` 注入，缺失时降级为进程内 `Map`（不能持久，但不再破坏日志）。
- client 侧当前走 `fetch('/api/swarm.state')`（`src/client/api.ts:64`），不依赖 `sessionProjections.wire`，改成读 service 内存/域状态即可，**无需保持 projection**；若仍要 projection，只保留 host-only（去掉 `wire`）或直接不注册。
- 模型可见性不受影响：模型通过 `tool/result` 看到 `swarm_post`/`swarm` 的结果，这些结果本来就被官方日志记录（`tool/call` + `tool/result`），满足 practices #1「session log 是唯一真相」对“模型看到什么”的要求。

**方案 B（协议最纯，但工作量大）**：不新增 type，改为把插件记录塞进**已有官方事件**，再由 projection 折叠：

1. 把 4 个工具的输出 schema 改成结构化对象，并加官方 `output.presentationMeta`（`dsh-tools/src/contracts.ts:17-40`；它会被持久化进 `tool/result.meta`，见 `dsh-tools/src/pipeline.ts:557-572`）：
   ```ts
   output: {
     schema: { type: 'object', additionalProperties: false, required: ['post'],
       properties: { post: postSchema, dispatched: { type: 'array', items: { type: 'string' } } } },
     render: (_args, v) => [{ type: 'text', text: `Board #${v.post.seq} posted by @${v.post.author}.` }],
     presentationMeta: (_args, v) => ({ v: 1, kind: 'swarm/post', post: v.post }),
   }
   ```
2. projection 改为折叠 `tool/result`（`event.data.meta?.kind === 'swarm/post'` → 追加 post；`'swarm/roster'` → member 变更），时间用 `event.time` 而非 `Date.now()`，`seq` 由折叠顺序确定性分配；这样不写任何新 type。
3. UI 触发的动作（enable/title/post/add/model/kill/interrupt）改为**官方 command**（见 §5/§6）：`ctx.remote.commands.execute(agent, '/swarm …')`，持久记录是已有的 `command/run`（含 `args`）和 `command/done`；projection 折叠 `command/run` 即可重建“用户发起的板贴/操作”，或用 handler 的 `CommandResult.sourceEventSeq` 指向真实域事件。
4. 自动 mirror（`service.ts:1444-1580`）改为折叠 `assistant/message`（worker 最终文本本来就在日志里），不再需要 `swarm/post`；未读游标由 `tool/call`（`swarm_read`/`swarm_wait` 的参数）推导或保留在 host 内存。

**注意**：`swarm/*` 事件本身是**增量（bare delta）**（`member-read`、`title`、`post`），即使忽略兼容性也违反 projection 的 “state-carrying log event MUST carry the complete post-change state, never a bare delta”（`dsh-session-projection/src/index.ts:13-15`）。所以方案 B 里折叠 `tool/result`/`command/run` 时，应把它当“命令记录”而不是“状态事件”，由 reduction 维护完整状态。

---

### 1b. 存量日志修复（Coordinator 要求补充）— **P0 的必要收尾**

> 我已在**副本**上实际执行并通过官方校验；真实日志**尚未修改**（仍处于运行中，不能改）。下面是可直接照做的流程。

#### 1b.1 现状实测

扫描 `~/.dsh/sessions` 全部 `*.jsonl.zstd`（按官方 frame 结构解码，见附录 A）：

| 会话日志 | 行数 | `swarm/*` 行数 |
|---|---|---|
| `--Users-qiaosu-codes-dsh-plugin-swarm--/session-14e29ed0-…/session.v4.jsonl.zstd` | 67 | 2 |
| `--Users-qiaosu-codes-dsh-plugin-swarm--/session-28b73e95-…/session.v4.jsonl.zstd` | 824（仍在增长） | 13→14 |
| `--Users-qiaosu-codes-dsh-plugin-swarm--/session-3dc7c16b-…/session.v4.jsonl.zstd` | 849 | 36 |
| `--Users-qiaosu-codes-dsh-plugin-swarm--/session-9e925391-…/session.v4.jsonl.zstd` | 39 | 2 |

扫描期间 `session-28b73e95` 的行数从 817 涨到 827，证明**运行中的会话仍在追加**：修复必须停机，且要先让插件不再写 `swarm/*`（方案 A/B 落地或临时禁用插件），否则修完又会被污染。

#### 1b.2 官方日志结构要点（决定修复方式）

- 每个会话目录：`session.lock`（0 字节）+ `session.vN.jsonl.zstd`；**v4 是当前代**，文件名版本必须等于文件头版本（`dsh-session-persistence-jsonl/README.md` “On-disk layout”）。
- 物理编码是**多个独立、带 checksum 的 zstd frame 顺序拼接**；每帧一个 header 或一批事件行；写入是 append + fsync，已提交事件**永不被后端重写**（同上 “Durability and crash semantics”；`dsh-session-persistence-jsonl/src/zstd.ts:1-8,30-60`）。
- 每行是扁平 `SessionEvent`：`{"type":…,"seq":…,"time":…,"data":…}`；v4 restore 要求 `event.seq === index`（`dsh-session-format-v3-to-v4/src/validation.ts:64`）。
- 因此**最小、最安全的修复**是：只对包含 `swarm/*` 的 frame 解码 → 在对应行的 `{` 后插入 `"ignorable":true,` → 用同参数（checksum flag）重压该 frame → 其余 frame **一字节不动** → 原子替换文件。这样 `seq`、`data`、header、时间、行顺序全部不变，所有投影 checkpoint（见下）继续有效。
- **不要**重写整份日志、不要重排/去重、不要改 `seq`：那会让 `sessionProjectionCache` 的 watermark 与 `session-log-deepseek/delivery-accepted` 的 `throughSeq` 失配。
- `session.lock` 用 POSIX `flock` 持有（`dsh-session-persistence-jsonl/src/lease.ts:1-16`）：**不要删除/重建 lock 文件**；修复只换日志文件，lock 文件 inode 保持不变即可。停机后 lock 自然释放（文件保留是官方的正常状态）。
- 投影缓存：`~/.dsh/storages/session_projcache/sessions/<sessionId>.json`，记录 `{version:7, record:{identity:{formatVersion,createdAt,cwd,isSeeded,inheritedEventCount}, rows:{key:{ver,seq,val}}}}`。四个会话都有 `rows.swarm`（ver=1，seq 分别为 826/847/65/37）。因为修复**不改变 seq、不改 identity、不改 data 语义**，缓存行仍然有效、**无需删除**；若任何一步不放心，停机后删除对应 cache 文件即可（冷启动会重放重建，安全但有一次性成本）。

#### 1b.3 可执行步骤（按顺序）

1. **先止血**：部署方案 A/B（或临时在 profile 里禁用本插件），确保重启后不再产生 `swarm/*`。否则第 6 步之后又会被写脏。
2. **完全退出 DSH**（Desktop 与任何 `dsh web` 进程），确认没有写入者：
   ```bash
   pgrep -fl "DeepSeek Harness|dsh " || true
   lsof ~/.dsh/sessions/*/*/session.v4.jsonl.zstd 2>/dev/null || true
   ```
3. **备份**整个受影响会话目录（至少 `.zstd` 与 `session.lock`）：
   ```bash
   cp -p session.v4.jsonl.zstd session.v4.jsonl.zstd.bak-$(date +%Y%m%d-%H%M%S)
   ```
4. **定位**（只读）：用附录 A 脚本的 `scan` 模式（不带 `apply`）列出所有含 `swarm/*` 的日志与行数，确认没有 `tornStart`（尾部撕裂帧）。若有 torn：先正常启动一次 DSH 让官方恢复截断，再退出重来；**不要**手工截断。
5. **dry-run**：逐个跑脚本（不带 `apply`）。输出必须同时出现 `"restore":"ok"` 且 `changedRows` 等于该文件 `swarm` 行数；否则停下。
6. **apply**：确认第 2 步无进程、第 5 步全绿后，对每个文件跑 `apply`。脚本自带 TOCTOU 守卫（`size/mtime` 变化即拒绝）和 `fsync + rename` 原子替换。
7. **复核**：再跑一次脚本（应 `changedFrames:0`、`restore:"ok"`）；可选地用官方 `validateStoredEvents()` 抽查（已在副本上验证 `adoptSessionEvent` + `validateStoredEvents` 对 `ignorable` 行通过）。
8. **启动 DSH，逐个打开这 4 个会话**，确认能 resume；检查 `sessionProjectionCache` 里 `swarm` 状态是否与修复前一致（应一致）。
9. **保留备份**至少一个版本周期；确认无误后再删。

#### 1b.4 风险清单

| 风险 | 说明 / 缓解 |
|---|---|
| 运行中写入 → 丢追加 | 必须停机；脚本 TOCTOU 守卫会拒绝；不要用 `--force`。 |
| 尾部 torn frame | 脚本拒绝修复；交给官方恢复后再做（README “crash semantics”）。 |
| 改坏 checksum/frame | 只重压被改的 frame，使用官方相同的 `ZSTD_c_checksumFlag=1`；其余 frame 原样复制；脚本在写入前用官方 `restoreReleasedV4Artifact` 全量校验。 |
| seq / 缓存 watermark 失配 | 本方案不改 seq、不删行、不重排，理论上无失配；保守做法是同时删对应 `session_projcache` 文件。 |
| fork 继承 | fork 是**完整前缀拷贝**，每个 fork 自己有一份日志；对父日志修复不会影响已存在的子 fork。扫描时必须把所有受影响 fork 都列入（当前 4 个都未被 fork 到）。修复后**新** fork 继承的是带 `ignorable` 的行，天然安全。 |
| v3/v2 历史日志 | 本方案示例只覆盖 v4（当前 4 个都是 `session.v4…`）。若存在带 `swarm/*` 的 v3 日志，需要按 v3 codec 的 row 形状验证后再改；不要用本脚本直接套。 |
| 违反“已提交事件不重写”后端不变量 | 这是唯一的例外手术：官方没有提供“给未知事件补 ignorable”的迁移工具，插件加载前就会被拒。它不改变逻辑事件内容，只加 envelope 兼容标记；风险接受需记录在案。 |
| 未来 DSH 升级 | 升级后 `KNOWN_SESSION_EVENT_TYPES` 仍不含 `swarm/*`；`ignorable` 行会被永久保留并跳过（`dsh-session/README.md:76`），不会再坏。 |

> 结论：**先把写入源修掉，再做日志修复**；顺序反了会反复。修复脚本见附录 A（已在本机 4 个日志副本上实测：`restore:"ok"`、幂等）。

---

### 2. 工具定义方式 — **P1/P2，部分符合**

**证据（本项目）**：`src/host/tools.ts`

- 4 个工具统一 `ctx.tools.register({ name, environment:'independent', parameters, output:{schema,render}, execute })`（`:56-70`, `:249-265`, `:283-311`, `:345-368`, 注册 `:404-407`）。
- `environment` 是自造字段（`:58`、`:251`、`:285`、`:347`）。
- `output.schema` 全部 `{ type:'string' }`（`:136`, `:267`, `:313`, `:370`），但 `execute` 又 `JSON.stringify(...)` 返回值（`:152-182`, `:327-341`, `:386-400`）：模型看到的是“JSON 字符串的文本”，而不是结构化对象。
- `execute(rawArgs)` 里手工 `asString/asPositiveInt/asWorkspaceMode/...` 校验（`:21-53`, `:139-245`），与 JSON Schema 重复。
- `description` 长达 12 行，且与系统提示 `service.ts:1075-1082` 重复同一批规则；参数描述又重复工具描述（`:81-133`）。

**官方依据**

- `ToolDefinition extends ToolSchema`，`ToolSchema` 只有 `deferLoading? / name / description / parameters`（`dsh-llm/src/types.ts:517-528`）；`ToolDefinition` 额外要求 `output: { schema, render, presentationMeta? }` 和 `execute`（`dsh-tools/src/contracts.ts:17-40`）。**没有 `environment`**；`schemas()` 只白名单 `name/description/parameters`，该字段会被静默忽略。
- 官方第一方工具用 `defineTool`：`parameters` 是类型化 spec、`output.schema` 是 value spec，`execute` 前由框架校验并抛 `ToolArgsError`（`dsh-tools/src/schema.ts:548-603`），不需要手写 `asString` 那一套。
- 结构化输出 + `render` 才是官方推荐形态：`wait_agent` 用 `output.schema:{type:'object',…}` + `render`（`dsh-tool-subagent-control/src/wait-agent.ts:90-117`）；`tool-design.md` 要求 “bounded outputs / 说一次就够 / 参数规则放参数上”。
- `output.presentationMeta` 会被持久化进 `tool/result.meta`（`dsh-tools/src/pipeline.ts:557-572`），是**方案 B 的关键替代**。

**影响**

- `environment` 误导后续维护者（以为有独立执行环境语义，实际没有）；不同版本的 `ToolSchema` 若加严未知键，可能被 lint/校验挑出。
- 字符串化输出：Client 无法直接消费结构化字段（现在 client 完全不用工具输出，靠 route，所以暂时没爆炸），模型也得多解析一层转义；`swarm_read/wait` 的 messages 是天然对象。
- 手写校验与 schema 漂移（例如 schema 允许 `additionalProperties:false` 但 execute 不校验未知键；类型错误信息与官方 `ToolArgsError` 风格不一致）。

**修复建议（P1→P2 级别）**

1. 删除 `environment`；若要表达“不依赖工作区”，改用 `description` 或 `presentCall` 呈现。
2. 迁移到 `defineTool`（从 `@deepseek-ai/dsh-tools` 导入；第三方包需要在 `package.json` 声明依赖或由宿主 frame 暴露——**注意**：当前 profile 的 `node_modules/@deepseek-ai` 只有少量包，直接 import 官方宿主包大概率解析失败。若不能 import，就保留手写 schema，但**必须删掉重复校验**或让校验与 schema 一一对应）。
3. `swarm_read`/`swarm_wait`/`swarm` 的 `status` 改成结构化 `output.schema`：
   ```ts
   output: {
     schema: { type: 'object', additionalProperties: false, required: ['head','members'],
       properties: { head: {type:'integer'}, totalPosts:{type:'integer'}, members:{type:'array', items:{…}} } },
     render: (_a, v) => [{ type: 'text', text: renderStatus(v) }],
   }
   ```
   变更类工具（post/add/kill/model/title）保留简洁文本 + `presentationMeta` 供 UI 卡片。
4. description 只留“做什么/何时用/边界”，删除与系统提示重复的协议细节（practices #13 “Say each fact once”）；把 `workspace`/`model`/`n`/`tasks` 的规则留在各自参数 description。

---

### 3. subagents 使用 — **P1，部分符合**

**证据（本项目）**

- `startActivation` 参数：`provider/label/name/cwd/prompt/parent/signal/delivery/agentOptions/maxDepth:4`（`service.ts:638-655`）。
- `sendMessage(sender,targetId,content,{signal})`（`:780-785`, `:883-892`, `:1500-1508`, `:1562-1572`）。
- `interrupt(targetSessionId, authority)`（`:964`, `:1022`），authority 在 UI 用 `{kind:'user'}`、agent 用 `{kind:'ancestor',agent}`（`:950-952`）。
- `rootOf`（`:172-178`）、`namesOf`（`:200-204`）。
- `selectModel` 可选调用（`:852-866`）；`DshSubagentRuntime.selectModel?` 是手写结构类型（`src/shared/types.ts:285-290`）。
- activation 保存进 `this.activations`（`:666`, `:130`），只在 kill 时 `dispose()`（`:968-972`）；`watchActivation` 是空实现（`:1431-1437`）。
- `maxDepth: 4` 硬编码（`:654`）。

**官方依据**

- `SubagentActivationSpec` 字段与官方一致（`dsh-subagent/src/types.ts:28-46`）；`SubagentActivation` 是 `{childId,name,messageId?,result,dispose()}`（`:48-66`）。`maxDepth` 合法（`:184-190`），但官方工具是 `ctx.subagents.resolveMaxDepth(config.maxDepth)` 后再传（`dsh-tool-subagent/src/index.ts:316-323`），以尊重用户设置与 provider 能力；不支持的 provider 会直接拒绝 `maxDepth`。
- 名字规则：**1–32 位小写字母/数字/`-`，首字符必须是字母，且不能是 `lead`**（`dsh-subagent/src/names.ts:13-24`, `types.ts:34-39`）；`startActivation` 在非法名时抛 `INVALID_AGENT_NAME`（`names.ts:76-97`）。
- `sendMessage` 语义：必须精确 live sender、同一 root tree 的 target Session；运行中变 Steer，只有 absent 才 cold resume（`docs/subsystems/subagent.md:198`；`dsh-subagent/src/types.ts:85-89`）。现在的用法符合。
- `interrupt` authority 语义正确（`types.ts:76-83`）。
- 生命周期：一个本地 child 同时**至多一个 live activation**；`dispose()` 只释放该次执行，cold resume 不受影响（`docs/subsystems/subagent.md:140`）。`waitForTreeWork`、`drainDescendants`、`listDescendants` 是官方的树级等待/清理/枚举入口（`docs/subsystems/subagent.md:405,506,548`）。
- `subagents` 服务在 0.2.2-rc.5 的方法表（`cordis_inspect_query` 实测）**没有 `selectModel`**；`subagentModelSelection` 只是设置所有者：`enabled/allowedModels` + 给 `agent/created` 写 `subagent/model-selection-policy`（`dsh-tool-subagent/src/model-selection-settings.ts:1,36-60`），不是切换 API。真正可用的 agent 级切换是 `agent.model.select()`（`dsh-agent/src/runtime-types.ts:54-72`），且官方注明 **“Callers own model availability and capability validation”**。

**影响**

- `switchModel` 对 stopped worker 走不通（`:857-866` 直接抛错，提示升级），对 live worker 走 `agent.model.select()` 可用，但 `resolveModelSpec` 的 fallback 接受任意 `provider/model`（`service.ts:1382-1391`），不做 catalog/capability 校验，可能把 worker 切到不可用路由。
- 名字不匹配会导致 `add` 在运行期失败（用户体验最差的那种“工具描述允许、执行报错”）。
- `activations` 永不清理：每次 spawn 都留一个 `Promise` + 闭包，长会话/多次 spawn 后内存只增不减；插件卸载也不 `dispose()`，子 agent 可能继续跑。官方工具不保留 settlement 后的 activation（`dsh-tool-subagent/src/index.ts:326-334` 只返回 name），由 manager 负责终态。
- `maxDepth:4` 忽略用户配置，且对不支持 depthLimit 的外部 provider（codex/claude-code/acp）可能直接失败。

**修复建议（P1）**

1. 名字校验对齐官方：
   ```ts
   const WORKER_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;
   if (name === 'lead' || RESERVED.has(name)) invalid;
   ```
   并把错误文案改成官方 `INVALID_AGENT_NAME` 的说法；`expandRosterNames` 的 24 字符上限改为 32。
2. `maxDepth` 改为：`const maxDepth = this.ctx.subagents.resolveMaxDepth?.(configured) ?? undefined`，再按 provider 能力决定是否传；`Config` 增加 `maxDepth`。
3. 删除 `selectModel` 分支（运行时不存在，纯死代码），保留 `agent.model.select()` 路径；切换前用 `llm.isModelInCatalog`（若可用）或 `listModels` 校验，失败早报。
4. activation 生命周期：
   ```ts
   ctx.effect(() => () => { for (const a of this.activations.values()) void a.dispose() }, 'swarm activations')
   ```
   在 `subagent/end` 里删除对应 activation（注意不要 dispose 已结束的，只丢引用）；kill 时继续显式 `interrupt + dispose`；插件卸载时用 `drainDescendants([root])`（可选）保证子树 quiescent。
5. 若要“等全部 worker 结束”，用官方 `waitForTreeWork(root)`（返回 boolean）替代 `watchActivation` 空实现。

---

### 4. worktrees — **P1，违反（自造轮子）**

**证据（本项目）**：`src/host/workspace.ts`

- `execFile('git', ['worktree','add','-b',…,'HEAD'])`（`:86-88`）、`git clone --local`（`:89-92`），全部直接跑宿主 `git`，不经过 `ctx.fs/subprocess/sandboxPolicy`。
- 清理只在 `kill` 时进行（`service.ts:976-986`）；没有“创建记录”，也没有会话归档回收。
- 默认目录 `~/.dsh/swarm-workspaces`（`:52-56`），与官方默认 `.agents/worktrees` 不同。

**官方依据**

- `ctx.worktrees`（`dsh-experimental-worktree`，服务名 `worktrees`）：“Creates retained Git worktrees under the mounted filesystem and sandbox providers, records each creation in the Session log, and reclaims a clean, unreferenced checkout when the Session that created it is archived.”（`G/dsh-experimental-worktree/src/index.ts:81-88`；`Service.inject = ['workingDirectory','fs','subprocess','sandbox','sandboxPolicy','sessionProjections']`，`:86-88`）；创建会**切换调用 agent 的 cwd** 并写日志（`:146-158`）；`restore` 不切换 cwd（`:176-189`）；`cleanupOf` 读取归档回收状态（`:207-216`）。
- 请求/结果类型见 `G/dsh-experimental-worktree/src/types.ts:5-46`；官方有 `CREATED_RECORD`/projection（`src/index.ts:20,32`），因此可重开、可回收。
- 第三方插件可以直接用（服务在运行时存在），但该插件包属于 experimental 组合，**不是所有 profile 都挂载**，必须 optional inject。

**影响**

- 在 sandbox/远程 profile 下，宿主机 `git` 不受 policy 约束，`share/branch` 可能写到策略之外；官方 worktree 的 file policy 也丢失。
- 会话归档后 worktree 不回收：`~/.dsh/swarm-workspaces` 永久增长；用户“删会话”也清不掉。
- 不写 Session 日志：重启/冷恢复后无法知道“这个会话创建过哪些 checkout”，无法恢复/回收；fork 也不继承。
- `branch` 的 full clone 官方没有等价物；要么保留 DIY（但仍应走 `ctx.subprocess` + 记录），要么砍掉该模式。

**修复建议**

1. **`share` 迁移到 `ctx.worktrees`**，用 `ctx.inject(['worktrees'], …)` 可选挂载：
   - 难点：`create(agent,…)` 会切换**调用者** cwd（`src/index.ts:153-157`），而 swarm 需要给 child 准备 cwd 而不是切父 cwd。可行路径：
     a) 先 `startActivation`（cwd 默认继承父）→ 在 `agent/created`/worker 首个 step 前对 **child agent** 调 `worktrees.create(child, {name,from})`，让 child 自己的 cwd 进入 worktree（初始 prompt 里已写明 workspace，可在第一个 step 前完成）；
     b) 或向上游提议 `create` 增加 “don't enter” 选项。
   - 迁移后清理交给 `cleanupOf`/归档回收，`kill` 里只做 `interrupt/dispose`，不再 `rm -rf`。
2. 短期不能迁移时：把 `git` 也走 `ctx.subprocess.resolveExecutable/spawn`（`G/dsh-subprocess`）并套 `sandboxPolicy`；在投影/日志里记录 provisionedRoot（方案 A 的 storageDomain），在 `ctx.effect` 卸载时提供 best-effort 清理提示；至少在 `README` 明确“不会随会话归档自动回收”。
3. `branch` 模式建议删除或标 experimental：官方 worktree + 后续 merge 已够；full clone 与 DSH 的 fs/sandbox 组合更复杂。

---

### 5. 客户端可调用入口 `ctx.connection.fetch` — **P2 架构问题 + P1 生命周期**

**证据（本项目）**：`src/host/routes.ts`

- 注册 3 条精确路由 `/api/swarm.state`（GET）、`/api/swarm.messages`（GET）、`/api/swarm.action`（POST）（`:44-194`）。
- 用 `ctx.inject(['connection'], …)`，没把 `register()` 的返回 disposer 包进 `ctx.effect`；只建了一个 `AbortController` 并在 effect 里 abort（`:41-42`）。
- 路由从 query/body 拿 `sessionId`，再 `connCtx.agents.get(sessionId)`（`:60-63`, `:93-96`, `:120-123`）；错误直接 `error.message` 回传（`:74`, `:105`, `:191`）。
- client 用裸 `fetch('/api/swarm.*')` + `credentials:'same-origin'`（`src/client/api.ts:64,92,104`）。

**官方依据**

- `ctx.connection.fetch` 是官方扩展点，但定位明确：**“Host registry for exact Fetch routes that cannot use JSON Remote invocation”**、`ConnectionFetchRoute.fetch` 注释 **“Only owner Peers reach an exact route; the shared handler answers 403 for every other principal.”**（`dsh-client-connection/src/rpc.ts:152-176`）。
- 安全边界：精确路由**不过 Gateway 的 Remote access 检查**，实现里 `if (peer.principal.kind !== 'owner') return 403`（`dsh-client-connection/src/rpc-host.ts:215-230`）；`dsh-api-remote-access/README.md:86` 明确 “Exact Connection Fetch routes do not pass through the Gateway; the shared Fetch handler refuses them to every non-owner Peer with 403 until each route declares its own access rule.”
- 官方推荐形态：Host service 方法 + Client-callable 入口（如 session command，经 `ctx.remote.commands.execute()`），由 `@Remote`/Typert 生成绑定（`R/user-actions.md:5-9`；`G/dsh-api-remotes`、`G/dsh-typert-registry`）。官方路由注册的写法都是 `ctx.effect(() => ctx.connection.fetch.register({...}))`（`G/dsh-api-session-controller/src/media-references.ts:77`；`G/dsh-deepseek-chat-import/src/index.ts:94`）。

**判断**

- **“是否被认可的扩展点？”**：是，但只适合 streaming / 浏览器原生响应；这里三条都是普通 JSON 请求-响应，更适合 `@Remote` 或 command。现状能工作，属于“非首选 seam”，不是安全漏洞（owner-only）。
- **安全**：传输层已做 peer 鉴权（非 owner 403），但没有 per-session 资源鉴权 —— 任何 owner 页面（同源脚本/其他窗口）都能用任意 `sessionId` 操纵任何会话；在 owner 单用户模型下风险有限，但违背官方 `resources: { session: … }` 的授权模型（`dsh-api-remote-access/README.md:33-40`；`dsh-subagent/src/index.ts` 的 `@Remote` 就声明了 `resources`）。
- **P1 生命周期 bug**：`registerFetchRoute(owner, …)` 的 `owner` 是 **Connection service 自己的 ctx**（`rpc-host.ts:104-119`），不是插件 ctx；`owner.effect(...)` 决定其生命周期。插件没调用返回的 disposer，也没包 effect，因此卸载后路由仍在，且重新启用时同 path 二次注册抛 `already registered`（`rpc-host.ts:244-250`）。热重载/HMR 场景必现。

**修复建议**

1. 短期（保持 fetch 方案）：改成官方写法
   ```ts
   ctx.inject(['connection'], (connCtx) => {
     connCtx.effect(() => connCtx.connection.fetch.register(stateRoute), 'swarm state route')
     connCtx.effect(() => connCtx.connection.fetch.register(actionsRoute), 'swarm action route')
   })
   ```
   注意 `register` 返回 `() => Promise<void>`，effect disposer 可以返回它（Cordis 接受 async cleanup）。
2. 中期：把 3 条 route 收敛为 **一个 service + 两种入口**：
   - Client 侧：`ctx.remote.swarm.state(...)`/`swarm.act(...)`（需要 typert 类生成绑定；如果第三方包生成不了，就退而用 `/swarm` command）。
   - 具体动作：`enable/title/post/add/model/kill/interrupt` 全部做成 `/swarm` 子命令，client 调 `ctx.remote.commands.execute(agent, '/swarm …')`（官方唯一稳妥的 client→host 入口，且自带 `command/run`/`command/done` 持久记录）。
   - 只读状态若是流式/大分页，再保留一条 fetch 路由，并声明 `resources` 规则或保持 owner-only 并在文档说明。
3. 错误回传不要直接 `error.message`：区分用户错误与内部错误，内部错误记录到 `ctx.logger`，对外返回固定 code（避免把 `workspace.ts:73` 这类绝对路径/内部信息回给浏览器）。

---

### 6. `/swarm` command — **符合（P2 细节）**

**证据（本项目）**：`src/host/command.ts`

- `definitionId/name/description/input{hint,attachments}/handler` 与官方 `CommandDefinition` 字段一致（`:20-24`）。
- `handler({agent,rawInput,attachments})` 与官方 `CommandInvocation` 一致（`dsh-commands/src/index.ts:41-58`）。
- 但 handler 没解构/使用 `signal`（`:25`），长耗时 `activate/add` 等不响应取消。
- kick-off 用 `root.steer({ id: randomUUID(), role:'user', content, source:{kind:'user'} })`（`:72-82`）。

**官方依据**

- `CommandDefinition`：`definitionId?`, `name`（lowercase，`/^[a-z][a-z0-9_-]*$/`）, `description`, `input?: CommandInputDescriptor {hint, attachments?}`, `recordInput?`, `handler(invocation): CommandResult | Promise<…>`（`dsh-commands/src/index.ts:61-78`）；`CommandResult` 是 success/error + text（`src/types.ts:20-43`）。
- 官方命令注入 prompt 的写法：`createUserMessage({content, source:{kind:'user'}})` + `agent.followup()`（`G/dsh-command-goal/src/index.ts:117-123`）或 `agent.steer(...)`（`G/dsh-plan-mode/src/index.ts:262-267`）；`steer` 语义是“插入最近 step；idle driver 会开新 turn”（`dsh-agent/src/runtime-types.ts:247-267`），这里用 steer 是合理的。
- `commands.register()` 是 effect-owned（`dsh-commands/src/index.ts:280-292`），插件卸载会移除，OK。

**建议（P2）**

1. `handler` 使用 `invocation.signal`：传给 `swarm.activate/addWorkers/...` 或至少 `signal.throwIfAborted()`。
2. 用官方 `createUserMessage`（若可 import）替代手工 `{id: randomUUID(), role:'user'}`；若不能 import，抽一个本地 `createUserMessage` 保持身份生成在一处。
3. 把 UI 需要的动作扩成子命令（`/swarm post <text>`、`/swarm add <name> <brief>`、`/swarm kill <name>`、`/swarm model <name> <model>`），这样 §5 的 route 可以整体退役，并且这些用户动作自动获得 `command/run` + `command/done` 的持久记录（也满足方案 B 的日志折叠）。
4. kick-off 文本里重复了工具描述（`:62-70` 与 `tools.ts:59-70`、`service.ts:1075-1082`）；建议只保留“本轮目标 + 让 coordinator 用工具”的最短引导，细节由工具描述/系统提示提供。

---

### 7. Config — **P1/P2，部分违反**

**证据（本项目）**

- `cordis.patch.yml` 的 config：`maxLiveWorkers: 10`、`autoOpenBoard: true`、`enableWorkspaces: true`（`:4-7`）。
- 代码读取：`maxLiveWorkers`（`service.ts:146`）、`enableWorkspaces`（`:147`, 使用于 `:566`）、`defaultSpawnProvider/defaultForkProvider`（`:148-149`, `:577`）、`maxBoardPosts`（`:150`, `:156`）、`rateLimitPerMinute`（`:151`）。
- `autoOpenBoard` 在 `src/` 中**没有任何读取**（grep 全仓无命中）；也不在 `SwarmPluginConfig`（`src/shared/types.ts:140-153`）。
- `index.ts` 没有 `export const Config`（only `apply`/`inject`，`:18-34`）。

**官方依据**

- `R/host-plugin.md:62,65`：Host plugin 的导出形式之一是 `apply/config`，可带 `export const Config`；**“A plugin that declares `Config` validates the row's `config` at activation”**；写已安装插件 config 前应通过 `Config.listConfigs` 读取 schema。
- `R/practices.md:22`：**“Put tunable values in the plugin's `Config` so users change them in `cordis.patch.yml`”**。

**影响**

- 没有 schema：`maxLiveWorkers: "abc"` 或 `-1` 之类错误值不会被 Loader 拦截，可能在 `activate()` 写入 projection state 时触发 `swarmStateSchema`（`min(1)`）失败，报错点远离配置源。
- `autoOpenBoard` 是**死配置**：用户以为能控制面板自动打开，实际无效果；README 也没提。
- `maxLiveWorkers` 只在 `activate()` 时写入 state（`service.ts:424-427`），之后改 Config 对已激活的 swarm 无效（必须重新 activate 或新会话）；`maxBoardPosts` 只影响 wire window，不影响状态内存（见 §9）。
- `defaultSpawnProvider`/`defaultForkProvider`/`maxBoardPosts`/`rateLimitPerMinute` 有默认值但未写进 patch 示例，可发现性差。

**修复建议**

1. `src/host/index.ts` 增加：
   ```ts
   import { z } from 'zod' // 或 schemastery，取决于宿主可用包；官方 Host 插件用 schemastery
   export const Config = z.object({
     maxLiveWorkers: z.number().int().min(1).max(32).default(10),
     enableWorkspaces: z.boolean().default(true),
     defaultSpawnProvider: z.string().default('spawn'),
     defaultForkProvider: z.string().default('fork'),
     maxBoardPosts: z.number().int().min(20).default(300),
     rateLimitPerMinute: z.number().int().min(0).default(30),
     maxDepth: z.number().int().min(1).optional(),
     autoOpenBoard: z.boolean().default(true), // 要么实现，要么删掉
   })
   ```
   （本项目当前选择 zod 的原因是 `projection.ts` 已经依赖 zod；若改为 schemastery 需评估 profile 可解析性。）
2. 实现 `autoOpenBoard`：client 在 `openSwarmTab` 时读取该配置（通过 Remote/service 或 route 返回），否则**删除**并从 `cordis.patch.yml`、`SwarmPluginConfig`、README 一起移除。
3. 把 `maxLiveWorkers` 从“激活时快照”改为“每次 `add` 时读 service 当前值”（`state.maxLiveWorkers` 只作为展示上限），或提供 `/swarm limit <n>` 更新。
4. patch 示例只保留真正的可调项，并给 README 的配置表（含默认值/范围）。

---

### 8. 生命周期与清理 — **P1，部分符合**

**证据（本项目）**

- `ctx.provide('swarm', swarm)`（`index.ts:38-40`），带 `typeof ctx.provide === 'function'` 冗余守卫。
- `apply` 中 `await swarm.init()` 后注册 tools/command/routes（`index.ts:34-44`）。
- tools/commands/systemPrompt 都是直接 `ctx.tools.register` / `commands.register` / `ctx.systemPrompt.section`，这些服务内部都用 `this.layers.effect(this.ctx, …)` 绑定调用者 fiber（`dsh-tools/src/index.ts:128-153`；`dsh-commands/src/index.ts:285-292`；`dsh-system-prompt/src/index.ts:485-494`），所以**卸载时会移除**，这点是对的。
- `init()` 的 `ctx.on('subagent/end')` / `ctx.on('subagent/start')`（`service.ts:161-168`）是 effect-owned，OK。
- `routes` 的 `register` 未包 effect、未保存 disposer（见 §5）。
- `waiters`（`service.ts:136`, `:384-417`）没有插件 lifetime 中止；`swarm_wait` 的 Promise 在插件卸载/会话 dispose 后不会 settle。
- `handleSubagentEnd` 用 `new AbortController().signal` 发消息（`:1507`, `:1571`），永不取消。
- `activations` 不清理（§3）。
- `ctx.provide` 语义：`reflect.ts:32-46,281-326` 说明 provide 是 fiber-owned service，fiber unload 时注销；用法正确。但没有 `declare module '@deepseek-ai/cordis'` 的 `Context` 扩增，其他插件只能 `ctx.get('swarm')` 弱类型访问；也没有用 `Service` 基类，无法表达 readiness/依赖（官方 Host 插件也允许 `apply` 形式，所以不算错）。
- `inject` 列表：`agents/sessions/sessionProjections/subagents/tools/systemPrompt` 是 required；`commands`、`connection` 通过 `ctx.inject` 可选注入（`command.ts:16`, `routes.ts:37`），符合 practices #20。但 `llm`、`workingDirectory` 是 `ctx.get` 读取（`service.ts:470`, `:1342`），可选处理正确。
- `init()` 竞态：`apply` 是 async，`init` 先注册 projection 再注册 listener，然后 `apply` 才注册工具；在 `init` 完成前 `ctx.provide('swarm')` 不会暴露给依赖者，OK。但 `apply` 没有把 `SwarmService` 的 activation/waiter 清理挂到 `ctx.effect`，卸载时只靠服务自己；见上。

**官方依据**

- `R/practices.md:2`：注册是 context 拥有的 effect；卸载/agent dispose/档位补丁都会移除对应注册；在别的 context 注册时要自己保留 disposer。
- `R/practices.md:20`：可选服务放 `inject` 或 `ctx.inject`。
- `R/host-plugin.md:65`：**“Register every resource inside `apply` with `ctx.effect` or `ctx.on` and return its cleanup.”**
- 官方 wait 模式：`G/dsh-tool-subagent-control/src/wait-agent.ts:36-88`（lifetime abort + `agent/disposed` + timeout + 订阅先于读 pending）；`:84-117` 用 `ctx.effect` 注册插件卸载时 abort 所有等待。

**建议**

1. **P1**：`waiters` 生命周期对齐 `wait-agent.ts`：
   ```ts
   const lifetime = new AbortController()
   ctx.effect(() => () => {
     lifetime.abort(new Error('swarm plugin unloaded'))
     for (const bucket of this.waiters.values()) for (const w of bucket) w.reject(...)
     this.waiters.clear()
   }, 'swarm waits')
   ```
   `waitForBoard` 里同时监听 `exec.signal`、`lifetime.signal`、`ctx.on('agent/disposed', …)`，并加超时参数（官方 `timeout_ms` 10s–1h，默认 30s）。
2. 所有 `new AbortController().signal` 换成插件 lifetime 或 exec signal。
3. `activations` 清理（见 §3）；`killWorker` 里对 group 中每个 target 都清理 `deliveredDirectSeqs/postedInCurrentTurn`（已做）。
4. 路由注册包 effect（见 §5）。
5. 给 `Context` 做模块扩增（可选）：
   ```ts
   declare module '@deepseek-ai/cordis' { interface Context { swarm: SwarmService } }
   ```
   这样其他官方/第三方代码可以类型安全地 `ctx.swarm`；第三方不能 import cordis 时保持 `ctx.get` 也行。

---

### 9. projection / board / 其他 — **P1/P2**

**证据与问题**

1. **board 无上限增长（P1）**：`projection.ts:201-215` 明确 “retain full board history”，`state.posts` 只增不减；`maxBoardPosts` 只在 `wire.view` 窗口（`:233-236`）。每个 post 的 `content` 又是完整正文。projection state 会被**每个 checkpoint 完整写入** `session_projcache`，长板 = O(n²) 总写入量 + 内存膨胀；同时每条 post 在 Session 日志里还有一份（`swarm/post`），双重存储。修复：状态里只保留有界窗口（如 300）+ `truncatedBefore` 元数据，或把 board 放到 `storageDomain` 分页表（方案 A 天然解决）。
2. **`wire.view` 引用不稳定（P2）**：`projection.ts:232-246` 每次返回新对象、新数组、新 member/post 映射；官方要求 “an object or array view must reuse its reference to suppress publication across internal-only state changes”（`dsh-session-projection/README.md:54`；`docs/subsystems/session-projection.md:77-88`）。现在每次 state 变化都会发布，即便 wire 值等价。修复：缓存上次 view，比较内容（或按 state 版本）后复用引用；`members`/`posts` 尽量直接复用 state 中的数组，只在长度/内容变化时新建。
3. **`apply` 非纯（P2）**：`projection.ts:148` `Date.now()` 作为 `killedAt` fallback。写入方总是带 `killedAt`，所以目前是死分支；但一旦触发，cold replay 与 live fold 会得到不同 state，违反 projection 纯函数要求（`dsh-session-projection/README.md:54`）。删掉 fallback，缺失即忽略事件。
4. **`stateVersion`/schema 演进（P2）**：`stateVersion=1`、`swarmStateSchema` 是 zod object 但未 `.strict()`；加字段/改语义时需 bump 并写迁移测试（README:36）。当前字段与 fold 语义一旦变，旧 checkpoint 会被丢弃（可接受）。
5. **`init` 忽略 `header/inheritedEventCount`（P2）**：fork 会继承父会话的 `swarm/*`（如果父有）并折叠出 `active`、members、posts；对“普通 fork 是否该继承 swarm”没有显式策略。官方 `subagent/catalog` projection 用 `event.seq < state.inheritedEventCount` 过滤继承前缀（`dsh-subagent/src/projection.ts:135`），这里没有。建议显式决定：fork 继承（则文档说明）或 `apply` 跳过 `event.seq < inheritedEventCount` 的 roster/board（需要把 init 的 cut 存进 state）。
6. **未读游标写日志（P2）**：每次 `swarm_read` 都 append `member-read` 并 `flush`（`service.ts:322-325,1266-1272`），读操作造成日志写入和 projection 出版；官方 `team` 没有“未读”概念，`wait_agent` 也不写日志（`wait-agent.ts`）。建议未读状态保存在 host 内存/storageDomain，或从 `tool/call` 折叠，不写 Session。
7. **`swarm_wait` 的语义与状态机不一致（P2）**：等待中的 agent 在 DSH 里是 `running`（工具执行中），但 `computeMemberState` 会显示 `working`（`service.ts:208-213`），`stallWarning` 又只在全员非 working 时才提示（`:1182-1187`）；一个正在 `swarm_wait` 的成员既不算 waiting 也抑制 stall。建议把 `waitSince !== undefined && wakeMode !== 'working'` 视为 `waiting`，并纳入 stall 判定。
8. **kill 非强制（P2）**：`killWorker` 只是 `interrupt + activation.dispose` + roster tombstone，子 Session 仍存在；任何成员用官方 `send_message` 或冷 resume 仍可唤起它，官方没有“永久销毁子会话”的 API（`dsh-subagent` 只有 `dispose`，`drainDescendants`）。README/工具描述里 “permanently destroys” 应改成“从 roster 移除并释放当前 activation；会话仍可被官方通道冷恢复”。
9. **错误信息泄漏（P3/P2）**：`workspace.ts:73` 把绝对 `baseCwd` 拼进错误；`service.ts` 的 view 把每个成员的绝对 `workspacePath` 返回给模型/client（`:1110-1140`）；`routes.ts:74,105,191` 回传原始 `error.message`。模型本来能看到 cwd，但仍建议错误信息用相对路径/固定 code，客户端只显示摘要。
10. **`maxLiveWorkers` 的配置快照（P2）**：见 §7。

---

## 二、官方扩展点对照表

| 能力 | 当前实现 | 官方 API / 契约 | 判定 |
|---|---|---|---|
| 持久化 roster/board | 自定义 `swarm/*` Session 事件（`service.ts:424…1337`） | **不要新 type**（`R/practices.md:21`）；从已有事件派生，或 `ctx.storageDomain`（`G/dsh-storage-domain/README.md:30-58`）；`appendPluginRecord` 禁止第三方（`dsh-session/README.md:72`） | **违反（P0）** |
| 客户端读模型 | `sessionProjections.register` + `wire.view`（`projection.ts:222-249`） | `ctx.sessionProjections` 是正确的 unit 机制，但要求 whole-value/纯折叠/引用复用（`dsh-session-projection/README.md:36-58`；`src/index.ts:13-15`） | **部分符合（P1/P2）** |
| 工具注册 | `ctx.tools.register({name,environment,parameters,output,execute})` | `ToolDefinition extends ToolSchema`（无 `environment`），`output` 必填，`defineTool` 负责参数校验（`dsh-tools/src/contracts.ts:16-40`；`schema.ts:548-603`） | **部分符合（P1/P2）** |
| 子 agent 创建/消息/中断 | `startActivation/sendMessage/interrupt`（`service.ts:638-667,780-791,963-972`） | 官方三件套 + `rootOf/namesOf/resolveName/listDescendants/waitForTreeWork/drainDescendants`（`dsh-subagent/src/types.ts:28-90`；`docs/subsystems/subagent.md:198,405,506,548`） | **符合主体；生命周期 P1** |
| 子 agent 模型切换 | `subagents.selectModel?` + `agent.model.select()`（`:846-866`） | 0.2.2-rc.5 **无** `selectModel`；`agent.model.select()` 是官方 agent 级入口（`dsh-agent/src/runtime-types.ts:54-72`）；`subagentModelSelection` 只是设置（`model-selection-settings.ts:1,36-60`） | **部分符合（P1，含死代码）** |
| 工作区隔离 | 自跑 `git worktree/clone`（`workspace.ts:86-92`） | `ctx.worktrees.create/restore/cleanupOf`（`dsh-experimental-worktree/src/index.ts:81-88,146-216`）：fs/sandbox、写日志、归档回收 | **违反（P1，自造轮子）** |
| Client→Host 入口 | 3 条 `connection.fetch` 路由（`routes.ts:44-194`） | 精确 Fetch 只用于 streaming/浏览器原生（`dsh-client-connection/src/rpc.ts:152-176`）；普通 JSON 用 `@Remote` 或 `ctx.remote.commands.execute`（`R/user-actions.md:5-9`） | **部分符合（P2 架构；P1 注册生命周期）** |
| 斜杠命令 | `commands.register({definitionId,name,description,input,handler})`（`command.ts:20-89`） | `CommandDefinition`/`CommandInvocation`/`CommandResult` 完全一致（`dsh-commands/src/index.ts:41-78`；`types.ts:20-43`） | **符合（P2 细节）** |
| Config | TS 接口 + `cordis.patch.yml` 原始对象 | 导出 `Config` schema，激活时校验（`R/host-plugin.md:62,65`；`R/practices.md:22`） | **部分违反（P1/P2）** |
| 生命周期 | tools/commands/prompt effect-owned；routes/waiters/activations 未完全托管 | `ctx.effect`/`ctx.on` 托管一切注册；官方 wait 模式有 lifetime/disposed/timeout（`R/host-plugin.md:65`；`wait-agent.ts:36-88`） | **部分符合（P1）** |
| Host service 暴露 | `ctx.provide('swarm', swarm)`（`index.ts:38-40`） | Cordis `ctx.provide` 是官方 fiber-owned service 注册（`cordis/src/reflect.ts:32-46,281-326`）；也可用 `Service` 默认导出（`R/host-plugin.md:60-65`） | **基本符合（P2：无类型扩增/无 readiness）** |
| 消息板 | 自造 board（`swarm/post`） | 官方有 `agentTeams` task board（`dsh-agent-team/README.md:71-77`）与 `subagent` 消息路由；Team 不提供自由文本消息板且不提供 worktree，可作为“任务/依赖”层的替代，不能完整替代本插件的自由讨论板 | **可复用部分（建议混合）** |

---

## 三、验证记录（本次实测）

1. **运行时方法表**：`cordis_inspect_query(platform=host, provider=Service)` 确认 `subagents` 方法为 `resolveMaxDepth/startActivation×2/rootOf/namesOf/resolveName/waitForTreeWork/sendMessage/interrupt/drainDescendants/listDescendants/@Remote prompt/@Remote interruptByUser/registerProvider/getProvider` —— **没有 `selectModel`**。
2. **会话日志**：扫描 `~/.dsh/sessions` 所有 `*.jsonl.zstd`，4 个文件含 `swarm/*`（§1b.1）；运行中仍在增长（817→827 行），已据此确定必须停机修复。
3. **修复脚本**：在 4 个真实日志的**副本**上 dry-run，均输出 `"restore":"ok"`；对 `session-9e925391` 的副本执行 `apply` 并二次跑：`changedFrames:0`（幂等）、`restore:"ok"`；文件从 20705B → 20729B（仅重压 2 帧）。
4. **官方读取校验**：`adoptSessionEvent({type:'swarm/post',…,ignorable:true})` 通过；`validateStoredEvents(header, events)` 通过（不予信任的类型也因 ignorable 被接受）。
5. **未改动真实数据**：真实 `~/.dsh/sessions` 4 个文件、`session.lock`、`~/.dsh/storages/session_projcache` 均未修改；仓库 `src/` 未改。

复现命令（只读）：

```bash
# 列出含 swarm/* 的日志（需要 Electron 的 Node + 内置 zstd；见附录 A 的扫描逻辑）
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" /tmp/find-swarm-logs.mjs "$HOME/.dsh/sessions"

# 查看某个会话 projection cache 中的 swarm 行
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" -e '
const fs=require("fs");
const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
console.log(j.record.identity, JSON.stringify(j.record.rows.swarm));
' "$HOME/.dsh/storages/session_projcache/sessions/session-3dc7c16b-0662-42b0-8231-70c29432c998.json"
```

---

## 附录 A：存量日志修复脚本（已实测，仅限 v4、停机执行）

> 使用前提：DSH 已退出、无进程持有日志、没有尾部 torn frame、文件名为 `session.v4.jsonl.zstd`。
> 不带 `apply` 是 dry-run；带 `apply` 才会原子替换。脚本只插入 `"ignorable":true`，不改其它字节/seq/data。
> `appBase` 需按本机安装路径调整（默认就是本机 Desktop 路径）。

```js
// /tmp/repair-swarm-log.mjs — dry-run: node repair-swarm-log.mjs <file>  |  apply: ... <file> apply
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { pathToFileURL } from 'node:url'

const ZSTD_MAGIC = 0xFD2FB528
const CHECKSUM = { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } }

function scanFrames(buffer) {
  const frames = []; let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`bad magic at ${offset}`)
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const d = buffer.readUInt8(offset); offset += 1
    if ((d & 0x18) !== 0) throw new Error('reserved bit')
    const csf = d >>> 6, ss = (d & 0x20) !== 0, cs = (d & 0x04) !== 0, df = d & 0x03
    const db = df === 3 ? 4 : df
    const csb = csf === 0 ? (ss ? 1 : 0) : 1 << csf
    offset += (ss ? 0 : 1) + db + csb
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const bh = buffer.readUIntLE(offset, 3); offset += 3
      const last = (bh & 1) !== 0, bt = (bh >>> 1) & 0x03, bs = bh >>> 3
      if (bt === 0x03) throw new Error('reserved block type')
      offset += bt === 0x01 ? 1 : bs
      if (last) break
    }
    if (cs) offset += 4
    frames.push({ start, end: offset })
  }
  return { frames }
}

function rewrite(line) {
  const row = JSON.parse(line)
  if (typeof row.type !== 'string' || !row.type.startsWith('swarm/') || row.ignorable === true) return null
  if (!line.startsWith('{')) throw new Error('unexpected row prefix')
  return '{"ignorable":true,' + line.slice(1)
}

const [file, mode] = process.argv.slice(2)
const before = fs.statSync(file)
const buf = fs.readFileSync(file)
const { frames, tornStart } = scanFrames(buf)
if (tornStart !== undefined) throw new Error('refusing to repair a torn final frame')
const parts = []; let changedFrames = 0; let changedRows = 0
for (const f of frames) {
  const frame = buf.subarray(f.start, f.end)
  const text = zlib.zstdDecompressSync(frame).toString('utf8')
  if (!text.includes('"type":"swarm/')) { parts.push(frame); continue }
  const lines = text.split('\n')
  const out = []
  let frameChanged = false
  for (const line of lines) {
    if (!line) { out.push(line); continue }
    const next = rewrite(line)
    if (next === null) { out.push(line); continue }
    out.push(next); frameChanged = true; changedRows += 1
  }
  if (!frameChanged) { parts.push(frame); continue }
  parts.push(zlib.zstdCompressSync(Buffer.from(out.join('\n'), 'utf8'), CHECKSUM))
  changedFrames += 1
}
const result = Buffer.concat(parts)

// Verify: decoding all frames, dense seq, unknown swarm rows now ignorable.
const check = scanFrames(result)
const rows = []
for (const f of check.frames) {
  const text = zlib.zstdDecompressSync(result.subarray(f.start, f.end)).toString('utf8')
  for (const line of text.split('\n')) if (line) rows.push(JSON.parse(line))
}
const headerRow = rows[0]
if (headerRow.type !== 'session' || headerRow.version !== 4) throw new Error('unexpected header row')
const events = rows.slice(1)
events.forEach((e, i) => { if (e.seq !== i) throw new Error(`event ${i} has seq ${e.seq}`) })
const swarmRows = events.filter(e => e.type.startsWith('swarm/'))
if (swarmRows.some(e => e.ignorable !== true)) throw new Error('unrepaired swarm row remains')

// Full official restore validation, resolved from the running installation.
const appBase = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai'
const formatUrl = pathToFileURL(path.join(appBase, 'dsh-session-format-v3-to-v4/lib/index.js')).href
const sessionUrl = pathToFileURL(path.join(appBase, 'dsh-session/lib/index.js')).href
const [{ restoreReleasedV4Artifact }, { KNOWN_SESSION_EVENT_TYPES }] = await Promise.all([import(formatUrl), import(sessionUrl)])
const { type: _t, ...header } = headerRow
restoreReleasedV4Artifact({ header, inheritedEventCount: header.isSeeded ? events.findIndex(e => e.type === 'session/end-seed') + 1 : 0, events }, KNOWN_SESSION_EVENT_TYPES)

console.log(JSON.stringify({ file, frames: frames.length, changedFrames, changedRows, rows: rows.length, swarm: swarmRows.length, restore: 'ok' }))
if (mode === 'apply') {
  // TOCTOU guard: refuse if a live writer appended or replaced the file.
  const after = fs.statSync(file)
  if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) throw new Error('log changed during repair; stop DSH and retry')
  const target = path.join(path.dirname(file), `.${path.basename(file)}.repair-${process.pid}`)
  const fd = fs.openSync(target, 'w', 0o600)
  fs.writeFileSync(fd, result)
  fs.fsyncSync(fd); fs.closeSync(fd)
  fs.renameSync(target, file)
  console.log('applied')
}
```

执行顺序（摘要）：退出 DSH → 备份 → 逐个 dry-run（必须 `restore:"ok"`）→ 无写入者时 `apply` → 复核幂等 → 启动 DSH 打开会话 → 保留备份。**不要**在 DSH 运行中执行；**不要**批量循环 `apply` 前跳过 dry-run。

---

## 附录 B：建议的落地顺序（给 coordinator 排期用）

1. **P0 止血（半天）**：先禁用插件或合入“方案 A 骨架”（去掉所有 `session.append(swarm/*)`，board/roster 进 `storageDomain`/内存；`index.ts` 去掉 `sessionProjections` 依赖或保留 host-only）。
2. **P0 日志修复（30 分钟，停机窗口）**：按 §1b 修复 4 个日志；验证能打开；之后再启用新版本。
3. **P1 修复（1–2 天）**：routes 包 effect；names 对齐官方；删 `selectModel` 死分支；`maxDepth` 走 `resolveMaxDepth`；waiters/activations 生命周期。
4. **P1 架构（2–4 天）**：worktrees 迁移或至少 `ctx.subprocess` + 记录/归档回收；routes→commands/Remote 收敛。
5. **P2**：Config schema、结构化输出、projection 有界状态/引用复用、描述去重。

---

*报告完。所有官方引用路径均可在 `$DSH_INSTALL_DIR/..`（即 `G`）下用 read 工具复核；`cordis_inspect_query` 的原始返回保存在本次会话的临时 spill 文件中（见会话工具输出）。*
