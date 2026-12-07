# dsh-plugin-swarm 0.3.1 Host 核心审计（编排 / 工具 / 状态 / 持久化）

- 审计对象：`dsh-plugin-swarm@0.3.1`（HEAD `c2e10f1`），工作区 `/Users/qiaosu/codes/dsh-plugin-swarm`
- 审计人：`@host-core`（只读；本文件是唯一新增产物）
- 范围：`src/host/service.ts`(2547) / `tools.ts`(524) / `state.ts`(116) / `store.ts`(129) / `src/shared/types.ts`(401) / `src/shared/names.ts`(237)，辅以 `tests/*` 作为行为佐证
- 官方真相来源：`DSH 0.2.2-rc.5` 源码 `/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/*/src/**`（下文以 `包/src/文件:行` 引用）
- 基线证据：`npx vitest run` → 8 文件 / 38 测试全绿；`npx tsc --noEmit` → exit 0。**测试全绿不代表本文结论可忽略：下述缺陷均无测试覆盖**（已逐条核对 `tests/service.test.ts`、`tests/store.test.ts`）

## 0. 结论速览

| 优先级 | 数量 | 主题 |
|---|---|---|
| P0 | 3 | ①动态状态写进 system prompt section（全成员前缀缓存每次发帖即失效）②看板无上限 + 全量快照写入（写放大）③持久化失败静默 + seq 复用（数据损坏） |
| P1 | 8 | 工具未走官方 Tool 契约（校验/超时/并发/卡片/可见性门）· 工具全局常驻 ≈2.6k tokens · `swarm_wait` 无界阻塞 · stopReason 误判致假失败告警 · storageDomain 用法与 schema 演进 · 官方 `appendPluginRecord` 结论过时 · worktree 与官方服务重复 · 工具注册未绑效果域 |
| P2 | 12 | 状态机事件驱动缺失 · 提及路由无回执 · 限流可绕过 · 错误无码 · 参数静默降级 · 可观测性 · 工具/路由不对称 · 正文无上限 · 全量扫描定位成员 · 返回值无上限 · `retirement` 无效字段 · 内存常驻所有会话快照 |

**最高优先级**：P0-1（system prompt 动态化，一处改动同时改善成本、缓存命中与稳定性）→ P0-3（持久化一致性）→ P0-2（看板与写入模型）→ P1-1/P1-2（工具契约与可见性门，改动小、收益立竿见影）。

## 1. 官方能力利用度总览

| 官方能力 | 官方证据 | 插件现状 | 结论 |
|---|---|---|---|
| `defineTool`：参数 JSON-Schema 校验 + `ToolArgsError` | `dsh-tools/src/schema.ts:555-603`（`validate` 在 `execute` 包装内，`schema.ts:598-601`） | 手写 `ToolDefinition` 字面量（`tools.ts:67-350`） | **未用**：声明的 `additionalProperties:false`/`enum`/`minimum` 对执行路径**零约束**，只有模型看得到 |
| `timeoutMs` 协作式超时 + `dsh-tool-call-timeout-policy` | `dsh-tools/src/contracts.ts:63-70`；`dsh-tool-call-timeout-policy/README.md`（基座默认启用） | 4 个工具均未声明 | **未用**：`swarm_wait` 可无限阻塞 |
| `isConcurrencySafe` 并行调度 | `dsh-tools/src/contracts.ts:71-84`；`dsh-tools/src/pipeline.ts:100-112`（缺省=exclusive）；`dsh-tools/src/batch.ts:109-200`（exclusive 是屏障） | 均未声明 | **未用**：`swarm_read`/`status` 与同批 `bash` 等被迫串行 |
| 步级工具可见性 `register(tool,{when})` | `dsh-tools/src/contracts.ts:115-125`、`dsh-tools/src/index.ts:128-151`；官方范例 `dsh-tool-agent-team/src/index.ts:141,182,198,234`（`when: ({agent}) => enabled(agent)`） | `tools.ts:509-512` 无条件全局注册 | **未用**：靠 description 里喊"ONLY call this tool when…"（`tools.ts:71`）做软门禁 |
| 卡片呈现 `presentCall`/`presentResult`/`presentationMeta` | `dsh-tools/src/contracts.ts:85-102`；范例 `dsh-tool-subagent/src/index.ts:261-272` | `tools.ts:173-176` 只有 `output.schema={type:'string'}` + `render` | **未用**：转录里只能看到裸文本 |
| `systemPrompt.context`（动态事实，user 角色快照） | `dsh-system-prompt/src/index.ts:42-50,78-95,386-393`；README:68「Put changing facts in context providers」、README:156（任一改动即从首个 token 失去前缀复用） | 动态名册/看板写进 `section`（`tools.ts:518-523` → `service.ts:1663-1792`） | **误用**：section 成了每次都变的高频写点 |
| `agent/status`、`agent/disposed` 事件 | `dsh-agent/src/runtime-types.ts:301-310` | 只用 `subagent/start`/`end`；状态靠 `ctx.agents.get()` 轮询（`service.ts:280-285`） | **部分用** |
| `subagents.listDescendants/listChildren`（含未加载子会话、depth/path） | `dsh-subagent/src/index.ts:427`；`dsh-subagent/src/list-children.ts:1-100` | `ctx.agents.list()` 全表扫描反查（`service.ts:2228-2242,2405-2410`） | **未用** |
| 子代理停止语义词表 | `dsh-subagent/src/types.ts:241-255`（`completed/aborted/error/max-tokens/refusal`） | 自建 `NORMAL_STOP_REASONS`（`service.ts:57-72`） | **冲突**（见 P1-4） |
| `SubagentResult.diagnostic`（provider 撰写的失败详情，≤4096B） | `dsh-subagent/src/types.ts:277-283` | 从 `lastAssistantMessage` 正文里刮错误文本（`service.ts:2398-2415`） | **未用** |
| `storageDomain.defineDomain/domainTable/compatibleVersions/invalidRecords` | `dsh-storage-domain/src/spec.ts:40-72,91-147`；README:32 | 手写 spec 字面量（`store.ts:50-57`），无版本兼容/坏记录策略 | **半用** |
| `session.appendPluginRecord`（`ignorable:true` 的插件日志记录） | `dsh-session/src/index.ts:460-508`；`PluginRecordMap` 开放增强 `dsh-session/src/types.ts:545` | 代码注释与测试断言其"不可行"（`state.ts:1-11`、`tests/session-log-safety.test.ts:13-21`） | **结论过时**（见 P1-6） |
| `ctx.worktrees.create/restore`（沙箱内 git worktree + archive 清理 + 安全删除判定） | `dsh-experimental-worktree/README.md`（`ctx.worktrees.create(agent,{name,from},signal,onPhase)`；archive 时注册清理；tracked/untracked/submodule/lock 等保留规则） | 自研 `workspace.ts` 直调 `git`（不在本审计范围，与 `@host-infra` 交叉） | **未用**（见 P1-7） |
| `HarnessError`/`ToolArgsError`/`SubagentError` 错误码 | `dsh-tools/src/schema.ts:462-471`；`dsh-subagent/src/control-types.ts:110-125`（`not-resumable`/`unauthorized`/`delivery-unavailable`） | 全量 `throw new Error(...)`，`sendMessage` 失败仅字符串化 | **未用**（见 P2-4） |

---

## 2. P0 发现

### [P0] 动态看板状态写进 system prompt `section`，每次发帖/已读都改写提示词头部，全部成员的 KV 前缀缓存失效

- **插件侧证据**：`src/host/tools.ts:518-523`（注册 `swarm:board` section，`text: ({agent}) => swarm.buildPromptSection(agent)`）；`src/host/service.ts:1663-1792` 中 section 文本包含实时状态：名册逐行 `unread=` / `parked=` / `FAILED x2`（1695-1713）、`Board head` 与自己的 `unread`（1779）、`Recent Board Activity` 末 8 帖正文（1715-1720）、capacity 行（1722-1729）。这些量在**几乎每个** `swarm_post`、`swarm_read`、`swarm_wait`、成员状态翻转时都会改变。
- **官方侧证据**：`dsh-system-prompt/src/index.ts:42-50`（`AssembleContext`）、`:53-76`（`PromptSection`：无 `retirement`，text 结果直接进 system prompt）、`:78-95`（`PromptContext` 是"durable user-role snapshot"）；README:68「**Put changing facts in context providers**; registered context text is read again before admission」；README:156「Without `systemPromptUpdate`, non-empty prompt text is consolidated at the first system node through logged per-node replacements, so **a head rewrite loses prefix reuse from its first changed token**」；官方同类实作把静态策略放 section、把 `depth` 这类动态事实放 `context`：`dsh-tool-subagent/src/index.ts:365-391`。
- **为什么改**：插件把"每帖都变"的数据放进了成本最高、最敏感的位置。任何成员的任何一次看板活动，都会让**所有**存活成员（含 coordinator）下一 step 的 system prompt 从 swarm section 起变化；DeepSeek/Anthropic 前缀缓存从首个变更 token 起全部失效，而 system prompt 排在对话最前 → 等于每次都冷启动整个上下文（工具 schema ≈ 数万 token + 历史）。多成员 swarm 的成本随"帖子数 × 成员数"放大，且完全不可见（无日志、无指标）。
- **建议改法**：拆两半——静态部分（身份、playbook、板规、`[done]` 格式）留在 section；**所有会变的量**（head、unread、名册状态、最近 N 帖）改由 `ctx.systemPrompt.context({ name:'swarm:live', order })` 提供（每 step 重新读取，落成 user 角色快照，不动 system 前缀）。若仍嫌 context 抖动，把实时名册降低为"按需拉取"（`swarm({action:'status'})`）+ 在每条投递消息里带增量（`postToBoard` 已经在这么做了：`service.ts:879-882`）。顺带删掉不存在的 `retirement`（见 P2-11）。
- **工作量**：M（service 内拆函数 + 注册 `context` + 调整 8 处测试断言）
- **状态**：【已核实】官方语义与插件写法均已读源码确认；成本影响是按 `dsh-system-prompt/README.md:156` 的机制推演（未做真实缓存命中率测量，测量方法：同一会话连续两次发帖，比较 `request/header` 的 system 节点是否重写、以及 provider 侧 cached-token 计数字段）。

### [P0] 看板无上限 + "整会话快照"写入模型 → 写放大与内存/磁盘双爆炸；`maxBoardPosts` 是死配置

- **插件侧证据**：`service.ts:174,206` 读取 `maxBoardPosts`（默认 300），**全仓库再无使用**（`grep -rn maxBoardPosts src/ tests/` 仅 3 处：字段声明、赋值、`types.ts:168` 的类型）；`state.ts:109-116` `withPost` 只追加不裁剪；`store.ts:102-122` 每次 `update` 都把**整份** `SwarmStateSnapshot`（全部帖子 + 全部成员）`put` 一次；`getStatePayload` 每次轮询都先 `buildFullView` 全量构造再切片（`service.ts:297-341`、`1796-1871`）。
- **官方侧证据**：`dsh-storage-domain/src/spec.ts:40-47`（`per-record` 布局的用途是"records are large, sparse, or individually disposable"，即**每条记录一个文档**）；`:48-56`（`compatibleVersions`）；README:32（每次写入在 resolve 前已持久化）。官方同类把大对象拆成小记录并从事件逐步 fold：`dsh-agent-team/src/projection.ts:1-60`（增量投影）、`dsh-agent-team/src/journal.ts:56-74`（一次事务只追加一条任务修订）。
- **为什么改**：当前模型是"一条会话一个巨型记录、每次状态微变整条重写"。粗算（估算，方法见下）：单条 brief 1.5–3KB，300 帖 ≈ 0.5–1MB；一个 worker 生命周期新增约 6–10 次全量写入（`subagent/start`→`markMemberRunning`、`swarm_wait` 2–3 次、`swarm_post`、`recordMemberRead`、`recordMemberIdle`、镜像帖、`recordMemberDone`、`recordMemberNudged`），5 worker × 20 turn ⇒ 数百 MB 级后端写入，且每次 `put` 都要过 zod 校验；同时 `posts` 进内存、进 `getStatePayload` 的 O(N) 全量构造、进 `swarm_read` 的 `filter`。帖数无上限 ⇒ 长 swarm 会自己把自己拖死（这正是 `maxBoardPosts` 想解决却被漏掉的事）。
- **建议改法**：①真正落实 `maxBoardPosts`（裁剪最旧帖，但 `head` 改用 `nextPostSeq - 1` 而非 `posts[last].seq`，见 `service.ts:380,431,1677,1798`）；②把表拆开：`sessions`（头 + 名册，小）、`posts`（key `${rootId}:${seq}`，一帖一记录，超限时删最旧）；③成员状态写入改为 `domain.table('sessions').update(id, fn)` 走官方写链（插件现在自建 `pendingWrite` 链，见 P1-5）；④`getStatePayload` 分页化，别每次全量构造。
- **工作量**：M（store/state 改造）+ S（裁剪与 head 修正）
- **状态**：【已核实】：`maxBoardPosts` 无使用点、全量 `put`、无裁剪均为源码事实。写放大量级为**估算**（无实测 payload 大小；验证方法：在 `store.persist` 里临时打印 `JSON.stringify(state).length` 与调用次数，跑一次 5 worker × 5 post 的会话即得真值）。

### [P0] 持久化失败对模型完全不可见：内存继续当权威 → 重启回退旧快照、`#seq` 复用、游标全部作废

- **插件侧证据**：`store.ts:102-109`（同步改内存 → 异步落盘）、`:111-122`（写入失败只 `warn`，**不重试、不上抛、不标记降级**）、`:124-128`（`warned` 只保证"只喊一次"）；`service.ts` 全链路把持久化当作已成功：`appendBoardPost`（`2061-2084`）返回 `post` 后立刻被用于 `#seq` 引用、投递文本、`lastReadSeq`（如 `725-731`、`844-850`、`879-882`）。
- **官方侧证据**：`dsh-agent-team/src/journal.ts:56-74`：追加后**必须** `await ctx.sessions.flush()`，失败或"无人参与"就抛 `TEAM_TASK_PERSISTENCE_UNCONFIRMED`，并明确告诉模型"值可见但持久化未确认，重试前先读一遍"；`dsh-storage-domain/README.md`（`invalid-record`/`unknown-state`：拒绝的写入不发布变更；未知结局需关闭重开）。
- **为什么改**：一旦某次 `put` 因 schema 校验（例如某 provider 返回 `reasoningEffort: ''` 触发 `state.ts:19` 的 `min(1)`）、后端 `unknown-state`、磁盘满而失败，插件的行为是"静默继续"：内存里 `nextPostSeq` 继续增长，重启后从旧快照恢复 ⇒ 同一 `#seq` 指向两条不同的帖。这会同时击穿：成员 `lastReadSeq`/`lastNudgedSeq`、`swarm_read({since})`、`waitForBoard` 的 `since` 语义、`#seq` 交叉引用（playbook 明确要求引用 `#seq`，`service.ts:1774`）、以及 `replace` 的"从板历史交接"（`1268-1306`）。属于**静默数据损坏**，比直接报错严重得多。
- **建议改法**：①`update()` 返回持久化句柄（`Promise`），关键写（发帖、kill 墓碑、`doneSeq`）在 tool 返回前 `await`；失败抛 `HarnessError('SWARM_PERSISTENCE_UNCONFIRMED')` 并在文本里给出"值可见但未持久化，重试前先 `swarm_read`"（照抄官方 journal 语义）；②降级到内存时必须让 `swarm({action:'status'})` 与 playbook 显式标注 `durable: false`（现在只有一次 `console.warn`，会话内不可见）；③加一条 zod self-check：写入前用 `swarmStateSchema.safeParse(next)`，失败立即回滚内存并报错（防止内存/磁盘分叉）。
- **工作量**：M
- **状态**：【已核实】（`store.ts` 三条路径均无上抛；无 flush 调用、无 rollback）。触发面（哪个 provider 会产出空 `reasoningEffort`）为**未核实**，验证方法：对 `recordMemberFailed` 前后抓 `swarmStateSchema.safeParse` 失败日志。

---

## 3. P1 发现

### [P1] 四个工具绕过 `defineTool`：`additionalProperties:false`/`enum`/`minimum` 全部形同虚设，非法入参被静默降级为"默认行为"

- **插件侧证据**：`tools.ts:83-172`（`swarm` 手写 19 个扁平属性 + `additionalProperties:false` + `required:['action']`）、`:360-370`/`:395-416`/`:458-473`；执行体自行做"宽容强转"：`asString`/`asPositiveInt`/`asNonNegativeInt`/`asBoolean`（`tools.ts:22-64`），非法类型一律变 `undefined` 后按"未提供"处理（如 `:268` `n: asPositiveInt(args.n)`）。`types.ts:327-336` 的 `DshToolDefinition` 结构里根本没有 `timeoutMs`/`isConcurrencySafe`/`presentCall` 等字段。
- **官方侧证据**：`dsh-tools/src/contracts.ts:27-103`（`ToolDefinition` 的完整能力面）；`dsh-tools/src/schema.ts:578-601`：**参数校验只存在于 `defineTool` 生成的 `execute` 包装内**（`validate(args)` → `ToolArgsError`），裸 `ToolDefinition` 注册不经过任何校验；`ToolArgsError` 带 `INVALID_ARGS` 码（`schema.ts:462-471`），模型据此重试。
- **为什么改**：真实失效场景——模型发 `{"action":"add","name":"coder","brief":"…","n":"3"}` ⇒ `asPositiveInt('3')` 返回 `undefined` ⇒ **只起 1 个 worker**，而工具结果还写"board head…"，模型以为起了 3 个；`{"action":"kill","force":"true"}` ⇒ 布尔被忽略 ⇒ 拒绝执行且提示语与用户意图不符；`{"action":"status","since":-1}` ⇒ 静默忽略。这是"参数 schema 严格度"的直接反例：声明严格、执行宽松。
- **建议改法**：改用 `defineTool({...})`（纯构造器，无运行时依赖新增，见 `dsh-tools/src/schema.ts:555-603`）拿现成校验；`swarm` 的 8 个 action 拆成 `oneOf` 或（更好）按 P1-2 拆分为 2–3 个工具；剩余语义校验（如 `n` 与 `tasks` 互斥）显式 `throw new ToolArgsError([...])`。
- **工作量**：M
- **状态**：【已核实】（官方校验只在 defineTool 包装内；插件为裸定义）

### [P1] 4 个工具全局常驻、无步级可见性门禁 → 每个会话每个 agent 每次请求多付 ≈2.6k tokens

- **插件侧证据**：`tools.ts:509-512` 在插件 ctx 上无条件 `register`，未传 `{ when }`；`swarm` 的 description 自身约 3.9k 字符（`tools.ts:69-82`），靠文字约束"ONLY call this tool when…"（`:71`）；非 swarm 会话也会看到全部 4 个工具（`swarm` 仅在 prompt 里"轻量广告"一次，`service.ts:1668-1672`）。
- **官方侧证据**：`dsh-tools/src/index.ts:128-151`（`register(definition, { when })`，`when:false` ⇒ 既不声明也不派发）；官方范例 `dsh-tool-agent-team/src/index.ts:141,182`（`when: ({ agent }) => enabled(agent)`）+ `:135-139`（同一开关同时控制 section 文本）；`dsh-system-prompt/README.md:166`（schema token 每次请求重复；限制工具可直接省掉该 schema 成本）。
- **为什么改**：实测（esbuild 打包 `tests` 同款模块后 `JSON.stringify({name,description,parameters})`）四个工具合计 **8,989 字符 ≈ 2.6k tokens**（`swarm` 5,965 / `swarm_wait` 1,293 / `swarm_read` 965 / `swarm_post` 766）。这与会话是否使用 swarm 无关，属于对**所有** DSH 会话的固定税；对 compaction/上下文紧张的会话尤其昂贵。同时"仅在 swarm 激活后才有意义"的 `swarm_post/read/wait` 永远可见，是模型误用的诱因（description 里已承认这点）。
- **建议改法**：`swarm_post`/`swarm_read`/`swarm_wait` 用 `{ when: ({agent}) => swarm.isActive(agent) }` 注册；`swarm` 保留常驻但把 description 压缩到"何时用 + 一句能力概述"，详细 playbook 交给只在激活时出现的 section（playbook 本来就在那里）。可选：`deferLoading: true`（`dsh-llm/src/types.ts:513-524`）进一步延后 schema。
- **工作量**：S（门禁）+ S（description 瘦身）
- **状态**：【已核实】体积为实测；`when` 语义为源码确认。

### [P1] `swarm_wait` 无界阻塞：无 `timeoutMs`、无内部超时；阻塞期间会话被判定"活跃"，并反过来麻痹插件自己的停滞检测与槽位回收

- **插件侧证据**：`service.ts:416-486`（返回一个只有 abort 出口的 Promise，无 deadline）、`:450-453`；工具侧 `tools.ts:450-507` 未声明 `timeoutMs`；`:485-490` 直接把 `exec.signal` 交进去。`computeMemberState` 只看 `live.status === 'running'`（`:280-285`），而 parked 状态被写成 `wakeMode:'working'`（`:437-451`）。
- **官方侧证据**：`dsh-tools/src/contracts.ts:63-70`（`timeoutMs` = 协作式超时预算，绝不发给模型）；`dsh-tool-call-timeout-policy/README.md`（基座默认启用，声明了才生效；超时表现为 `Error: tool call timed out after <ms>ms`）；`dsh-agent/src/archive-admission.ts:27-33`（`agent.status === 'running'` ⇒ `workspace/session-activity` 报 `turn` ⇒ 归档/清理被拒）。
- **为什么改**：①一个 `swarm_wait` 可以永久挂住 turn（用户只能自己点停止），期间该会话在 Workspace 眼里"正在跑"，自动归档/清理全部被挡；②正因为 parked 的成员 `status==='running'`，`computeStallWarning` 的"全员 idle"判据（`service.ts:1895`）与 `kill filter:'done'|'failed'` 的 `liveState !== 'working'` 判据（`:1509,1511`）会被 parked 成员骗过：明明在等，却永远不会触发 stall 提示；③对 `swarm_wait` 而言"超时"是正常结果（没新帖），不该变成错误。
- **建议改法**：①`swarm_wait` 内部软超时（例如默认 120–300s）：到点 `resolve({woken:false, timedOut:true, head, since})`，让模型自己决定续等；②参数 `timeoutMs`（上限可配），并同时声明工具级 `timeoutMs` 作兜底；③`swarm({action:'status'})` 与 playbook 里把 `parked` 作为独立状态展示（已收集 `waitSince`/`wakeMode`，只是没参与 `state` 判定）。
- **工作量**：S（软超时）+ S（状态呈现）
- **状态**：【已核实】（无 deadline、无 timeoutMs；`status` 判据见源码）。归档被阻挡为代码路径推演，**建议实测**：parked 状态下尝试归档该会话。

### [P1] stopReason 误判：`aborted`/`refusal` 被当成"异常崩溃"，`kill`/`replace`/用户中断会触发假失败告警（并唤醒 owner、污染 failureCount）

- **插件侧证据**：`service.ts:57-72`（`NORMAL_STOP_REASONS` = `completed/end_turn/stop/done/idle/success/pause_turn`，**不含 `aborted`**，也不含 `refusal`）；`:2211-2218` 与 `:2411-2417` 据此进入 `handleWorkerFailure`；`handleWorkerFailure`（`:2303-2383`）落 `phase:'failed'`、`failureCount+1`、发"stopped abnormally"系统帖并**唤醒 owner**。`killWorker`（`:1573-1585`）先 `interrupt()`+`dispose()`，**之后**才写 `killed:true` 墓碑（`:1600-1609`）；`replaceWorker` 同理（`:1234-1246` → `:1379-1394`）。
- **官方侧证据**：`dsh-subagent/src/types.ts:235-255`：`SubagentStopReasonMap` = `completed | aborted | error | max-tokens | refusal`，**merge-extensible**；`:277-283` `diagnostic` 才是 provider 撰写的失败详情。`dsh-subagent/src/index.ts:377-394`：`interrupt` 是"fire-and-return"，`display` 会走到 `epochStopReason` → `aborted`（`dsh-subagent/src/lifecycle.ts:96-120`）。
- **为什么改**：`aborted` 的官方语义是"被请求信号或 dispose 取消"——恰好是**插件自己**在 `kill`/`replace`/`interrupt` 时制造的。因为 `subagent/end` 与 `activation.result` 都是 fire-and-forget（`service.ts:224-233,2206-2226`），与 `killWorker` 的"写墓碑"形成竞态：失败告警可能先落地 ⇒ 板上出现"@x stopped abnormally (aborted)"与"@x was permanently killed"两条自相矛盾的帖，owner（常常就是执行 kill 的 coordinator）被额外唤醒一次，被杀成员的 `failureCount` 也永久+1，后续 playbook 会据此建议 `replace`（`:2338-2340`）。`max-tokens` 被判异常是对的，但给的建议（`resume`）无效——它需要 `replace`/compact。
- **建议改法**：①按官方的封闭词表分类：`completed` → idle；`aborted` → 若成员已 `killed`/`workspaceTransferred`/正在被 dispose 则**静默**（引入 `interrupting: Set<sessionId>`，在 `kill`/`replace`/`interrupt` 前置位、`subagent/end` 消费）；`refusal` → 记为"declined"，措辞与恢复建议单独一套；`max-tokens` → 建议 `replace`（换更大上下文/compact）而非 `resume`；`error` → 现有逻辑；未知值走 `default` 并按 `diagnostic` 展示。②错误详情优先取 `SubagentResult.diagnostic`，不要再从 `lastAssistantMessage` 刮（`:2398-2415`）。③为此加一条回归测试（movable：mock activation `result` 以 `aborted` settle 后立即 kill）。
- **工作量**：S–M
- **状态**：【已核实】（词表、`aborted` 来源、竞态窗口均为源码可见；竞态实际发生率**未核实**，验证方法：在 `killWorker` 前后打时间戳日志，跑 50 次 kill 统计假告警比例）。

### [P1] `storageDomain` 用法非官方推荐形态：无 schema 演进策略（`compatibleVersions`/`invalidRecords`）、未用 `defineDomain/domainTable/table.update`、自建写链

- **插件侧证据**：`store.ts:50-57`（手写 spec 字面量，仅 `name/version/layout/tables`）、`:24-40`（自造 `SwarmStateTable`（只有 `get/entries/put`）与 `SwarmStorageDomain` 结构类型）、`:59-65`（自建 `pendingWrite` 串行链）、`:74-82`（`open` 失败一律 `warn` + 降级内存）；`state.ts:62-69`（`swarmStateSchema`，字段多为 `.optional()` 但 `active/title/maxLiveWorkers/members/posts/nextPostSeq` 必填）。
- **官方侧证据**：`dsh-storage-domain/src/spec.ts:35-72`：`layout`、**`compatibleVersions`**（"older domain versions whose stored records the current schemas also accept"）、**`invalidRecords: 'backup-and-skip'`**（坏记录挪开后继续 open，适合可弃数据）；`:91-93` `domainTable()`；`:107-147` `defineDomain()` 在模块加载期就大声失败；`domain.ts` 文档（README「One write chain per domain」：`put/delete/update/global.set` 全部排在同一条链上，`update` 的 transform 在链槽位执行，**并发 update 不会交错**）；`dsh-agent-team/src/index.ts:116`（官方把每会话状态写进会话日志，而不是自建域）。
- **为什么改**：①**升级一次 schema 就让所有历史看板失效**——`memberRecordSchema`/`boardPostSchema` 增加必填字段或收紧枚举后，`open()` 因 `invalid-record` 整体拒绝，插件降级内存，用户看到"看板空 + 名册空"，且此后**所有写入都不落盘**（`persist` 在 `domain===undefined` 时直接 return，`store.ts:112-113`）；没有任何迁移钩子或备份。②自建写链重复了域已有的能力；且 `update()` 先改内存再排队写（`:102-109`），与官方"先在链槽位提交、再发布 `domain/changed`"的顺序不同，造成 P0-3 的"内存权威"问题。③未 `await` 任何写入（官方语义是写入 resolve 即持久，但插件从不 resolve 到调用者）。
- **建议改法**：①`defineDomain({ name:'dsh_plugin_swarm', version: 2, compatibleVersions: [1], tables: { sessions: domainTable(...), posts: domainTable(...) } })`，并按官方给"新增字段一律 optional、放宽而非收紧"的规则演进；看板属**可弃派生数据**，可评估 `invalidRecords:'backup-and-skip'`（宁可丢一帖也不 brick 整板）；②改用 `domain.table('x').update(key, fn)` 消除自建 `pendingWrite`；③`open` 失败要能在会话内看见（见 P0-3 的 `durable:false`）。
- **工作量**：S（spec/迁移）+ M（表拆分）
- **状态**：【已核实】（spec 缺省项、写链位置、`persist` 早退均为源码事实）。"schema 变更即 brick"为语义推演，**可实测**：把 `memberRecordSchema.backend` 改成必填不同名，重启后观察 `open()` 是否 `invalid-record`。

### [P1] 插件"不能写会话日志"的前提已过时：0.2.2-rc.5 提供 `appendPluginRecord`（`ignorable:true`），可让看板随 fork 继承、随会话导出

- **插件侧证据**：`state.ts:1-11` 与 `store.ts:1-19` 的注释断言"`Session.append()` 无法设置 `ignorable`，所以持久化会拒绝未知事件类型"；`tests/session-log-safety.test.ts:13-38` 把该结论固化成断言（禁止 `.session.append(`、禁止 `swarm/*` 事件、**强制**必须用 `storageDomain`）。
- **官方侧证据**：`dsh-session/src/index.ts:460-508`：`appendPluginRecord(session, 'plugin:<ns>/<name>', data)` 提交一条 `ignorable: true` 的记录，"a reader that does not recognize the type retains and skips the record… **fork and resume carry it with the rest of the log**"；`dsh-session/src/types.ts:545`：`export interface PluginRecordMap {}`（开放接口，可被任意插件 `declare module` 增强）；`dsh-session/src/index.ts:508-520` `pluginRecordOf()` 反读；对照 `dsh-session-persistence/src/storage-contract.ts:75-78`（未知且非 ignorable 才拒绝整份日志）。
- **为什么改**：这是**架构决策的根据**而不是一个新 bug：storageDomain 带来官方自己列出的三项代价（`store.ts:11-19` 已抄录：fork 不继承、卸载残留、非会话所有），而"会话日志可见性"对多智能体协作恰恰是关键——`#seq` 引用、成员交接、用户回看、导出、`fork` 子会话接续历史，全都依赖"板在日志里"。官方 `dsh-agent-team` 选择会话日志 + 投影（`dsh-agent-team/src/index.ts:116`、`journal.ts:56-74`），正是因为任务板属于会话状态。
- **建议改法**（两选一，先立决策再动代码）：
  - A（低风险，推荐先做）：**保留** storageDomain，但修 P0-2/P0-3/P1-5；同时把"看板摘要"以 `plugin:dsh-plugin-swarm/summary` 形式用 `appendPluginRecord` 写进日志（仅为可读性/导出），真正权威仍在域里。
  - B（一次性对齐官方）：`appendPluginRecord` 作为权威 + `ctx.sessionProjections.register` 增量投影（并可复用官方 `sessionProjectionCache`）；代价是必须依赖 `@deepseek-ai/dsh-session`（插件当前"零内部运行时依赖"的设计要放弃，或用 `await import()` 软探测 + 内存兜底）。迁移成本 L，且需重写 `tests/session-log-safety.test.ts` 的三条断言。
- **工作量**：A = S；B = L
- **状态**：【已核实】`appendPluginRecord`/`PluginRecordMap` 存在且语义如上；**未核实**第三方包能否在 `packages/experimental/` 之外合法调用（官方注释称仓库内有 `verify-plugin-record-callers` 闸门限制**他们自己仓库**的生产代码；对第三方 npm 插件无已知运行时限制，但需实测一次：`appendPluginRecord` → 重启 → `pluginRecordOf` 读回）。

### [P1] 工作区隔离与官方 `ctx.worktrees` 服务重复（与 `@host-infra` 范围交叉，仅给替换路径）

- **插件侧证据**：`service.ts:715-721`（`provisionWorkerWorkspace`）、`:1234-1246`（替换前 dispose）、`:1540-1567`（`inspectWorkspaceSafety` 安全门）、`:1587-1597`（`cleanupWorkerWorkspace`）、`:1633-1647`（孤儿清理）——全部经 `src/host/workspace.ts` 直调 `git`。
- **官方侧证据（已读实现，非 README）**：`dsh-experimental-worktree/src/index.ts:159-177` `create(agent, request, signal, onPhase)`；`:243-246` 仓库源与分支名解析；`:252-288` `createCheckout`：`:258` 源仓库 = **传入 agent 的当前目录**（`workingDirectory.ensure(agent)`），`:280` **`workingDirectory.set(agent, path)` —— 会把"传入的那个 agent"的目录切到新 checkout**，`:281-282` 向**该 agent 的会话**追加 `plugin:worktree/created`；`:276-278` 检出后 `reset --hard`（受沙箱/策略约束的 `gitRunner`，`:259-260`）。对照：`restore()` **不改**调用方目录（`:180-183` 文档明说，实现 `:290-320` 不调用 `set`）。
- **官方侧证据（删除安全，回答"差在哪"）**：`removal.ts:108-141` `inspectRemoval` 在删除前做 7 项判定：池内路径 + 注册项存在且 `branch refs/heads/<branch>` 匹配 + 非 `detached`/`locked*`/`prunable` + `symbolic-ref HEAD` 匹配 + `git status --porcelain=v1 -z --untracked-files=all --ignore-submodules=none` **无任何改动** + 无 submodule 管理目录；`:99-105` 通过后仍走**非 force** 的 `git worktree remove`（IGNORED 文件与 skip-worktree/assume-unchanged 的改动**不计入**，会被 Git 丢弃——这是官方明确的已知取舍）。归档联动：`archive.ts:119-158`，`retainOnArchive` 关闭时注册一次 `scheduled`，结算为 `retained`/`removed`/`failed`（失败保留分支并 `logger.warn`）。每条 git 命令有 `timeoutMs`（默认 5 min）+ 取消（`process.ts`）；`:87` 明确 `inject` 了 `workingDirectory/fs/subprocess/sandbox/sandboxPolicy`，故**所有 git 写都在调用方 sandbox 策略内**。
- **为什么改**：①插件自研版**绕过 DSH 沙箱与 file policy**（`execFile('git', ...)` 用宿主进程权限），与"所有写入受既有沙箱治理"的官方契约不一致，属安全/一致性问题；②官方版已有归档联动清理、7 项安全删除判定、取消与超时、日志可追溯，插件版这些都要自己维护（`kill` 的 `force` 语义正是由此长出来）；③**语义冲突**：`create()` 的"创建即进入"与插件"coordinator 留在主目录、worker 进隔离区"的模型正面冲突（见下方改法）。
- **建议改法**（按风险排序，三者可组合）：
  - **A（推荐，零上游改动）**：**不要**用 `create()` 做供给。保留 `startActivation({cwd})`（`service.ts:747-764`，这是官方支持的每子代理 cwd 接缝），只回收官方已被证明的两块：①`ctx.get('sandboxPolicy').resolve({ session })` + 受策略约束的 git 调用（`process.ts` 同款）替换裸 `execFile('git')`，补上安全缺口；②`appendPluginRecord` + `worktree` 投影（或 `workspaceRegistry`）登记 checkout，使归档联动清理生效。
  - **B（若坚持用 create）**：把 **worker agent** 传进去（`create(childAgent, …)`），即"worker 侧建 worktree"。**但这会把 worker 的首个 turn 暴露在父目录里**——插件必须先 `startActivation` 拿到 child、才能 `create`，而 child 在 `create` 完成前就可能开始执行工具写入共享目录，等于隔离失效；且 `workingDirectory.set` 与正在跑的 turn 竞争。要消除该竞态只能先让 child 停在首步（例如 `agent/pre-step` 门或首条 prompt 明确"等路径指令"），复杂度高于收益。**不建议**。
  - **C（上游提案）**：给 `create()` 增加"不进入"（如 `enter: false`）或 `createCheckoutFor(session, request)` 之类只建不切的 API。上游不在本仓库，只能作为建议记录。
- **工作量**：A = M（仅换 policy 化 git + 登记）；B = L 且带竞态风险；C = 上游
- **归属结论**：问题 1（官方 API 是否切调用方目录）**归本报告**，已在此定论并【已核实】：**会切**（`index.ts:280`），所以"替换路径"必须走 A 或 C，不能直接 `create(coordinator, …)`。问题 2 的**插件侧**实现差异（`workspace.ts` 的 `inspectWorkspaceSafety`/`cleanupWorkerWorkspace`/`cleanupOrphanWorkspaces` 与上表 7 项判定逐条对比）**归 `@host-infra`**（其负责文件），本报告只提供官方对照清单与接缝位置；两方不必互等——上面这份官方清单即为 infra 可直接引用的判定基线。
- **状态**：官方侧两条均【已核实】（直读 `src/index.ts`、`src/removal.ts`、`src/archive.ts`）；插件侧"孤儿清理绕过安全门"已由 infra 范围确认（`workspace.ts:249-264` `git worktree remove --force` + `rm -rf`，无任何改动/锁/submodule 判定），细节留待其报告。

### [P1] 工具与系统提示注册未绑定插件生命周期（未 `ctx.effect` 包裹）→ 插件卸载/HMR 后残留 4 个工具与提示段

- **插件侧证据**：`tools.ts:509-512`（丢弃 `register()` 返回值）、`:518-523`（丢弃 `section()` 返回值）；`service.ts:213-220` 只用 `ctx.effect` 清理了 store/waiters/activations。
- **官方侧证据**：`dsh-tools/src/index.ts:148-151`：`register()` 内部是 `this.layers.effect(**this.ctx**, …)` —— `this.ctx` 是 **ToolsService 自己的 ctx**，因此注册寿命跟服务走，不跟调用方插件走；官方插件因此显式再包一层：`dsh-tool-subagent/src/index.ts:337-344`（`ctx.effect(() => { const unregister = ctx.tools.register(definition); return () => unregister() })`），`dsh-system-prompt` 的 `section()` 同理（`src/index.ts:485-494` 同样用 `this.ctx`）。
- **为什么改**：插件被禁用/热更新/替换版本后，旧工具仍可在会话里被调用，而它们指向的 `SwarmService` 已被清理（`store.close()` 后 `get()` 返回空状态、`waiters` 已 reject）⇒ 模型看到"工具存在但永远返回空 swarm"。这类残留最难排查，且 HMR 是插件的常规开发路径。
- **建议改法**：两处都用 `ctx.effect(() => { const dispose = ...; return () => dispose() })` 包裹（S）。
- **工作量**：S
- **状态**：【已核实】（`register/section` 内部用的是服务 ctx；官方封装写法可见）

---

## 4. P2 发现

### [P2] 状态机靠轮询 + 5 phase × 4 state 交叉，未消费官方 `agent/status` / `agent/disposed`
- 插件：`service.ts:280-285`（每次 build view 时 `ctx.agents.get()` 探测）、`:2228-2242`（`subagent/start` → 仅置 `phase='running'`）、8 个 `recordMember*` 私有方法（`:1996-2033,2244-2297`）分散维护 `phase/doneSeq/failureCount/waitSince/wakeMode/killed`。官方：`dsh-agent/src/runtime-types.ts:310`（`agent/status`：`idle ⇄ running`，含"唤醒投递同步进入 running"语义）、`:301`（`agent/disposed`）。
- 为什么改：`phase` 与实际只在两个子代理事件处纠正，中间完全靠探测；`killed`/`doneSeq`/`failureCount` 是散落的旁路布尔量，没有单一真值表 ⇒ 已出现 P1-4 的矛盾态（killed + failed + failureCount）。建议：订阅 `agent/status`/`agent/disposed` 维护 `sessionId → state` 缓存，把 `state` 收敛成一次纯函数 `derive(member, liveStatus)`，并写一张 phase/state 迁移表 + 表驱动测试。
- 工作量 M｜【已核实】（两侧源码）

### [P2] `@mention` 解析静默丢弃 + 无回执；`@all` 无边界
- 插件：`names.ts:134-163`（只认 `knownNames`/`all`/`coordinator`/shard 前缀，**已 kill 或拼错的名字根本不进 `mentions`**）、`names.ts:170-198`（`@all` 展开成全员）、`service.ts:843-864`（分派后只回报成功唤醒的名字）。官方：`dsh-subagent/src/index.ts:368-375`（投递失败有分类码）；`dsh-subagent/src/control-types.ts:114-125`（`not-resumable`/`unauthorized`/`delivery-unavailable`）。
- 为什么改：`swarm_post` 结果只说"Woke/notified: @a,@b"，模型无法知道 `@carol`（已 kill / 打错）被静默丢弃，于是"我已经通知了"的错觉会直接导致停滞；`@all` 被 worker 使用时会把 coordinator 和所有 peer 全部唤醒（成本 = N 次 turn）。
- 建议：`postToBoard` 返回 `unresolvedMentions` 并在工具文本里明示"@carol 不是存活成员（已 kill / 拼写？）"；`@all` 限制为 coordinator/user，或要求 worker 显式 `@all` 时二次确认（返回错误提示先列出成员）。工作量 S｜【已核实】

### [P2] 限流可被自身镜像路径绕过；两个按会话累积的 Map 永不清理
- 插件：`service.ts:2044-2059`（`checkRateLimit`，仅 `postToBoard` 调用）、`:2423-2438`（`handleSubagentEnd` 自动镜像**不经限流**，作者同样是 worker）、`:190`（`postRateWindows` 无淘汰）、`:186`（`deliveredDirectSeqs` 无淘汰）。
- 建议：镜像帖也走限流（或合并进同一窗口）；`deliveredDirectSeqs`/`postRateWindows` 在成员 kill/会话结束时清；窗口本身已有时间过滤（`:2050`），只需在 bucket 为空时 `delete`。工作量 S｜【已核实】

### [P2] 错误没有分类码：`new Error(...)` 满天飞，官方 `ToolArgsError`/`SubagentError` 码被字符串化丢弃
- 插件：`tools.ts:252,260-261,280,291,302,321-323,347,483`；`service.ts:427,532,535,601-654,964-995,1063-1074,1146-1148,920-931`（`sendMessage` 失败只取 `err.message`）。官方：`dsh-tools/src/schema.ts:462-471`（`INVALID_ARGS`）、`dsh-subagent/src/control-types.ts:114-125`（`subagent/not-resumable`、`subagent/unauthorized`、`subagent/delivery-unavailable`）、`dsh-subagent/src/index.ts:388-394`（`interrupt` 抛 `UNAUTHORIZED`）。
- 为什么改：三件本可自动化的判断现在靠文本猜——"不可续"（该 `replace`）、"无权限"（该换调用者）、"投递不可用"（该等它 idle）。分类码还能让 UI/遥测按错误类型聚合。
- 建议：语义校验用 `ToolArgsError`；业务错误用 `HarnessError(message, 'SWARM_*')`；捕获 `sendMessage` 错误时读 `error.code ?? error.name`，据此选择 resume/replace/kill 建议文案。工作量 S｜【已核实】

### [P2] `swarm` 单工具 8 action / 19 参数：模型选择成本高，且"动作过多"直接影响工具选择正确率
- 插件：`tools.ts:83-172`；`service.ts:182-348` 一个 `switch`。官方把同类能力拆成 `team_task_create/list/get/update` 四个**语义单一**工具（`dsh-tool-agent-team/src/index.ts:117-234`），每个都用 `when` 门控，参数靠 schema 表达必需性。
- 建议：拆为 `swarm`（status/title/models：只读/元信息）+ `swarm_worker`（add/resume/replace/kill/model：改动型）+ 现有 `swarm_post/read/wait`；或在保持单工具时用 `oneOf` 按 action 分别描述参数（当前 19 个参数永远全量发给模型，其中 12 个与当前 action 无关）。工作量 M｜【已核实】

### [P2] 正文无长度上限：`brief`/`swarm_post` 正文被永久存板，并**复制进每个被提及成员的 inbox 消息**
- 插件：`tools.ts:106-109`（`brief` 无 `maxLength`）、`:365-368`（`message` 无上限）；`service.ts:879-882`（投递文本 = 完整正文 + hint）、`:232-240`（每条投递都是新消息，进各成员会话历史）。
- 为什么改：一条 50KB 的 brief × 3 成员 = 150KB 进三个会话的历史（模型每次都要读），同时永久留在看板里（放大 P0-2）。官方对 `diagnostic` 自我限制 4096B（`dsh-subagent/src/types.ts:277-283`），说明"跨 agent 传递的文本要有界"是官方取向。
- 建议：schema `maxLength`（建议 8–16KB）+ `ToolArgsError`；超长投递改"摘要 + `swarm_read({seqs})` 指针"（看板已支持 `seqs`，`service.ts:384-386`）。工作量 S｜【已核实】

### [P2] `swarm_read`/`swarm_wait`/`status` 返回值无上限（可一次塞回数十万字符）
- 插件：`tools.ts:233-238`（`status.recentPosts` 最多 50 条**全文**）、`:432-446`（`swarm_read` 最多 200 条全文）、`:491-506`（`swarm_wait` 返回 `postsAfter` **全部**，`service.ts:1963` 与 `:432-444` 都不按 limit 截断）；对照 `service.ts:1715-1720`（prompt 侧反而做了 280 字符截断）。
- 建议：统一截断策略（每条 ≤1–2KB + `[truncated; call swarm_read({seqs:[n]})]`）、`swarm_wait` 立即返回路径也按 limit 截断；`output.schema` 改成结构化对象以便客户端渲染。工作量 S｜【已核实】

### [P2] `systemPrompt.section({ retirement })` 是官方不存在的字段，被静默忽略
- 插件：`tools.ts:521`（`retirement: 'Swarm mode is no longer active in this session.'`）、`types.ts:383`（自建结构类型里也声明了它，所以类型检查不会报错）。官方：`dsh-system-prompt/src/index.ts:53-76`（`PromptSection` 只有 `name/order/text/interpolate/complete`），`section()` 只校验 `order` 有限（`:485-494`）。
- 建议：删除；"退役提示"用返回空文本表达（现在已是这种行为，`service.ts:1668-1672` 对非 root 返回 `''`）。工作量 S｜【已核实】

### [P2] 成员定位用 `ctx.agents.list()` 全表扫描；官方有目录级 `listDescendants`
- 插件：`service.ts:2228-2242`（`subagent/start` 时遍历**全进程所有** agent 找成员）、`:2405-2410`（`subagent/end` 同样）、`:246-248`（`stateOf` 每次线性查 Map 之外的成员数组）。官方：`dsh-subagent/src/index.ts:427`（`listDescendants(rootSessionId)`）、`dsh-subagent/src/list-children.ts:1-100`（父目录投影，**未加载的子会话也能列出**，带 `depth`/`path`）。
- 为什么改：扫描只覆盖"当前已加载"的 agent（插件自己的注释也承认 stopped 成员不在内存，`service.ts:668-700` 因此写了"cold fork"分支）；而官方目录能给出完整树。建议：维护 `sessionId → rootId` 索引（`subagent/start` 时用 `rootOf` 精确落表），孤儿/交接场景改用 `listDescendants`。工作量 S–M｜【已核实】

### [P2] 可观测性缺失：只有一次 `console.warn`，异步失败全部 `.catch(() => undefined)`
- 插件：`store.ts:124-128`；`service.ts:216,225,767-771,1330-1336,1351-1355,2212-2224,2379-2381,2477-2479,2539-2541`（十余处静默吞错）。官方：`dsh-subagent/src/lifecycle.ts:52-62`（listener 抛错用 `ctx.logger.warn` 记录且不饿死其他 listener）。
- 建议：注入 `ctx.logger`（`DshHostContext` 结构类型加上可选 `logger`），按 `warn/error` 分级记录：投递失败、持久化失败、镜像失败、park-guard 失败、activation 结算异常；`swarm({action:'status'})` 增 `diagnostics` 段（最近 N 条错误）。工作量 S｜【已核实】

### [P2] 工具面与 HTTP 路由面能力不对称
- 插件：`routes.ts:214-218` 暴露 `interrupt`，但 `swarm` 工具**没有** `interrupt` action（`tools.ts:90`，而 `service.interruptWorker` 已实现，`service.ts:1650-1660`）。
- 建议：要么给模型开放 `interrupt`（成本低、能止损一个跑飞的 worker），要么删掉路由侧动作以免语义分裂。工作量 S｜【已核实】

### [P2] 所有会话的历史快照常驻内存，无淘汰、无墓碑清理
- 插件：`store.ts:77`（`for (const [rootId, state] of table.entries()) this.states.set(rootId, state)`）、无任何 `delete`/TTL/上限；`service.ts:1421-1631` kill 只写墓碑（`:1600-1609`），永久保留。
- 为什么改：一个长期使用的 profile 里，每个用过 swarm 的会话都留一份（可能很大的）快照在堆里，且启动时全部读入并逐条 zod 校验。官方域提供 `delete`/`deleteMany`（`dsh-storage-domain/README.md`「put, delete, deleteMany, update, and global.set all queue on it」）。
- 建议：`states` 只在首次触达时惰性加载（现在已惰性读，但 open 时全量预热）；加"最后活跃时间"+ 上限/淘汰；对已 `killed` 且会话归档的板提供显式清理。工作量 S–M｜【已核实】

---

## 5. 与官方能力重复：可执行替换路径与迁移成本

| # | 现自研逻辑 | 应复用官方 | 触发/兼容方式 | 迁移成本 | 收益 |
|---|---|---|---|---|---|
| 1 | 工具定义、参数强转、错误文案（`tools.ts` 全篇） | `defineTool`（`dsh-tools`）+ `ToolArgsError` | 纯构造器，运行时零新依赖 | S–M | 参数严格、`INVALID_ARGS` 可重试、结构化作息 |
| 2 | 工具常驻与"description 里做门禁" | `ctx.tools.register(tool,{when})`（`dsh-tools/src/index.ts:128`） | 直接调用 | S | 每会话省 ≈2.6k tokens；消除误用 |
| 3 | 动态名册/看板塞 system prompt | `ctx.systemPrompt.context()` | 拆静态/动态 | M | 前缀缓存不再每帖失效（P0-1） |
| 4 | 自建写链 + 全量快照 | `domain.table().update()` + 拆分表 + `compatibleVersions` | 同包 | M | 写放大↓、并发不交错、可演进 |
| 5 | 会话内持久化（是否写日志） | `appendPluginRecord` + `sessionProjections.register` | 需放弃"零内部依赖"或 `await import()` 软探测 | L | fork 继承、导出可见、卸载清理 |
| 6 | `workspace.ts` 自研 worktree | `ctx.worktrees.create/restore`（`dsh-experimental-worktree`） | `ctx.get('worktrees')` 软探测，缺则回退 | L（需 API 协商"不切目录"） | 沙箱合规、归档联动清理、安全删除规则免费 |
| 7 | 失败分类 `NORMAL_STOP_REASONS` | `SubagentStopReasonMap` + `diagnostic` | 直接读 `result`/`info` | S | 消除假告警（P1-4） |
| 8 | `ctx.agents.list()` 反查成员 | `ctx.subagents.listDescendants/listChildren` | 直接调用 | S–M | 覆盖未加载成员、去掉 O(全部 agent) 扫描 |
| 9 | 状态轮询 | `agent/status`/`agent/disposed` 事件 | 直接订阅 | M | 状态机收敛、无探测开销 |
| 10 | 超时/中止 | 工具 `timeoutMs` + `dsh-tool-call-timeout-policy` | 加字段即可 | S | 不再无限阻塞 |
| 11 | 中断/模型切换/消息投递 | `subagents.interrupt/sendMessage/selectModel` | **已在用**（`service.ts:747,901,986`） | — | 保持；可删掉 0.2.2-rc.x 的 `agent.model.select` 兼容分支（`service.ts:987-990,1086-1088`） |
| 12 | 任务/看板语义 | `dsh-agent-team` + `dsh-tool-agent-team` | **不替换**：官方任务板无 `@mention` 唤醒、无 `[done]`、无工作区隔离、无模型热切 | — | 但可借鉴：CAS `revision`、`blockedBy`、`writeScopes`/`ready` 与 `ready` 诊断（`dsh-agent-team/src/task-graph.ts`、`task-view.ts`），比现在的 `lastNudgedSeq`+stall 启发式更可解释 |

**边界结论**：swarm 的差异价值是"唤醒式消息板 + `[done]` 契约 + 工作区隔离 + 模型热切 + 停滞检测"，这部分必须自研；而工具契约、提示注入、持久化、子代理树/事件、worktree、超时、错误码这七类属于官方已解决且插件重复实现（或错误实现）的部分，应逐项回收。

## 6. 建议实施顺序

1. **S 级小改（一个 PR 内可完成，风险低）**：P1-2 工具 `when` 门禁 + description 瘦身；P1-4 stopReason 词表 + `interrupting` 集合；P1-8 `ctx.effect` 包裹；P2-7 `retirement` 删除；P2-4 错误码；P2-10 `ctx.logger`；P2-2 未解析提及回执；P1-3 `swarm_wait` 软超时。
2. **M 级**：P0-1 section/context 拆分；P0-2 表拆分 + `maxBoardPosts` 落地 + `head` 用 `nextPostSeq`；P0-3 持久化错误上抛 + 写前自校验；P1-1 `defineTool` 化；P1-5 域 API 对齐；P2-1 状态机事件化。
3. **L 级（需决策）**：P1-6 会话日志方案 A/B；P1-7 官方 worktree 复用（含上游 API 协商）。

## 7. 未核实清单（附验证方法）

| 项 | 验证方法 |
|---|---|
| 前缀缓存失效的实际成本（P0-1） | 同会话连续两帖，比较 `request` 中 system 节点是否被重写；查 provider 返回的 cached-token 计数 |
| 写放大量级（P0-2） | 在 `store.persist` 临时打印 `JSON.stringify(state).length` 与调用次数；跑 5 worker × 5 post |
| `aborted` 假告警发生率（P1-4） | `killWorker` 前后加时间戳日志，重复 kill 50 次统计；或单测 mock `activation.result` 以 `aborted` settle |
| schema 演进是否 brick（P1-5） | 临时收紧 `memberRecordSchema`（如 `backend` 改名/新增必填），重启观察 `open()` 报 `invalid-record` 且写入停止 |
| `appendPluginRecord` 在第三方插件可用（P1-6） | 临时脚本：`appendPluginRecord(session,'plugin:dsh-plugin-swarm/summary',{})` → flush → 重启 → `readEvents` + `pluginRecordOf` 读回 |
| parked 阻塞归档（P1-3） | parked 状态下从 Workspace 归档该会话，应被 `workspace/session-activity` 拒绝 |
| 官方 `worktrees.create` 会切走 coordinator 目录（P1-7） | 读 `dsh-experimental-worktree/src/index.ts`，确认 `workingDirectory.set` 的目标是 `agent.session` 还是子会话 |

## 8. 附：度量与命令

```
npx vitest run          # 8 files / 38 tests 全绿（含 store/service/names/session-log-safety）
npx tsc --noEmit        # exit 0
# 工具 schema 体积（实测）：esbuild 打包 src/host/tools.ts → 调用 registerSwarmTools(mockCtx)
#   swarm 5965 / swarm_post 766 / swarm_read 965 / swarm_wait 1293 = 8989 字符 ≈ 2.6k tokens（chars/3.5 估算）
# 死配置核对：grep -rn maxBoardPosts src/ tests/  → 仅 service.ts:174,206 + types.ts:168
```

> 与 `@host-infra`（`workspace.ts`/`routes.ts`/打包）、`@client`（面板/数据通道）重叠的部分（P1-7 worktree、`getStatePayload` 的 `tail/delta`、HTTP body 上限）本报告只给替换路径与跨面结论，细节由对应负责人的报告展开。
