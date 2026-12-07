# dsh-plugin-swarm 0.3.1 审计合并裁决（最终路线图）

- 裁决人：`@verify`（只读独立复核 + 合并，不实现修复）
- 对象：`dsh-plugin-swarm@0.3.1`，HEAD `c2e10f1`，工作区 `/Users/qiaosu/codes/dsh-plugin-swarm`
- 输入：`analysis/review-031/01-host-core.md`（P0 3 / P1 8 / P2 12）、`02-host-infra.md`（P0 2 / P1 8 / P2 13）、`03-client.md`（P0 0 / P1 6 / P2 9）
- 官方真相来源：DSH `0.2.2-rc.5`，`G = /opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai`
- 复核标记：**【独立复核】**= 我本人重读了两侧源码并给出行号；**【采信】**= 未独立复核，沿用分区报告结论（报告本身已注明未核实处）
- 基线：`npx tsc --noEmit` exit 0、`vitest run` 8 文件 / 38 用例全绿（两份报告一致，我未重跑；本轮工作区只新增本文件）

---

## §1 一句话结论与总表

**一句话**：0.3.1 的架构与差异化（唤醒式看板 + `[done]` 契约 + 工作区隔离 + 停滞检测）是对的，六成"未利用官方能力"只是风格差异；真正值得先修的是**四条会伤人或伤数据的 P0**（`/swarm cleanup` 无安全门强删、修复脚本没进包、持久化静默失败导致 `#seq` 复用、动态状态写进 system prompt），其余按"收益/成本"排进 0.3.2–0.4.0。

| 级别 | 最终数量 | 三份报告合计 | 差异与原因 |
|---|---|---|---|
| **P0** | **4** | 5 | 01-P0-2（看板无上限）**降 P1**：无静默损坏、量级需长会话才成立，且与 P0-3 同一处重构 |
| **P1** | **18** | 22 | 02-P1-7 前半误报撤销、02-P1-2 降 P2、01-P1-5 降 P2、02-P1-3 降 P2、01-P1-7 与 02-P1-5 合并、01-P1-6 重定性为决策项 |
| **P2** | **30** | 34 | 03-P2-6 误报撤销、02-P2-13 与 03-P2-5 去重合并、多条同根条目并条 |
| 合计 | 52 | 61 | 撤销 2 误报、降级 4 条、合并 3 组、重定性 1 条 |

**推翻/降级清单（9 条）**

| # | 原报告结论 | 我的裁决 | 依据 |
|---|---|---|---|
| 1 | 02-P1-7 前半"`maxLiveWorkers` 默认 10 超过官方并发默认 8，用户设 2 也照开 10" | **误报，撤销**（仅 `maxDepth:4` 成立，降为 P1 单点） | `src/host/service.ts:198-202`：`hostCap = ctx.subagents.maxActiveSubagents`，`maxLiveWorkers = min(configuredMax, hostCap)` —— 已被宿主容量夹逼**【独立复核】** |
| 2 | 03-P2-6"`signatureOf` 只看帖子数+模型数，成员态变化会被吞" | **误报，撤销**（host 已覆盖） | `service.ts:1873-1884` `computeViewEtag` 摘要含 `title/maxLiveWorkers/head/posts.length/stallWarning` + 每成员 `name:state:phase:doneSeq:failureCount:lastError:modelLabel:lastReadSeq:waitSince:wakeMode`**【独立复核】** |
| 3 | 02-P1-2"应把 8 个动作迁到 `connection.rpc.handle('/swarm')`" | **降 P2**（技术上可行，但 L 成本 ≫ 收益；见 §2 附注） | `G/dsh-client-connection/src/rpc.ts:168-205` 确认 `rpc.handle` 对第三方可用；官方对 exact Fetch 的定位是"streaming or browser-native responses"，JSON 也能跑；真正痛点是错误码/取消（另列 P2）**【独立复核】** |
| 4 | 03 §5"`ctx.connection.fetch` 是第三方插件唯一可用的自定义通道" | **不准确，更正** | `rpc.handle(channel, handler)` 是可用的第二通道（同文件 `:168-178`）；只有 `intercept('/api')` 是单槽（`rpc-host.ts:286-300`）**【独立复核】** |
| 5 | 01-P0-2 看板无上限 + 全量快照写 | **降 P1**（并入持久化重构） | 事实成立（`maxBoardPosts` 无使用点、`withPost` 不裁剪、`put` 全量），但无损坏、量级需长会话**【独立复核】** |
| 6 | 01-P1-5 `storageDomain` 无 `compatibleVersions`/演进策略 | 降 **P2** | 属"未来改 schema 才会 brick"的健壮性债；看板是可弃派生数据，非当前缺陷**【独立复核】** |
| 7 | 01-P1-6 / 03 §5"`appendPluginRecord` 结论过时" | **重定性为决策项 P2**，最终裁 **A 方案**（见 §4） | `G/dsh-session/src/index.ts:471-500` docblock：`Only production source under packages/experimental/ may call this function`，且"session format migration retains records on a best-effort basis"**【独立复核】** |
| 8 | 02-P1-3 `/swarm` 丢附件 | 降 **P2**（S 修复，路径罕见） | 事实成立（`command.ts:25` 声明 `attachments:true`，仅 kickoff 分支消费）**【采信】** |
| 9 | 01-P1-7 与 02-P1-5 两条"worktree 应换官方 `ctx.worktrees`" | **合并为 1 条 P1**，并**否决"改用 `create()`"作为替换路径** | `G/dsh-experimental-worktree/src/index.ts:280` `workingDirectory.set(agent, path)` 会把传入 agent 的 cwd 挪走**【独立复核】**；详见 §2-1、§4 |

**两处矛盾的最终口径**

- (i) **worktree 是否换官方 `ctx.worktrees`** → **不换（否决 01-P1-7 的替换路径，采纳 02 的结构性结论并收紧）**。官方 `create()` 的语义是"创建即进入"（`G/dsh-experimental-worktree/src/index.ts:163-173,280`），对 coordinator 调用会挪走主会话目录、对 worker 调用则有"首 turn 先落地再进 worktree"的竞态；且 `ctx.worktrees` 只在挂了 `dsh-experimental-worktree` 的 profile 存在（本机 desktop profile 未挂，`R/packages.md:228` 归 experimental）。**正确做法是"回收能力，不回收入口"**：沙箱化 git 调用 + 硬化参数 + 安全删除判定 + `retainOnArchive` 等价配置，`ctx.inject(['worktrees'])` 仅作可选增强。
- (ii) **`appendPluginRecord` 第三方可用性** → **运行期无拦截，但官方定位是"DSh experimental 包专用 + best-effort 保留"，所以不据此改架构**。A/B 取舍见 §4 第 2 条（选 A）。
- 追加第三条（我发现的矛盾）：**数据通道**。02 主张迁 RPC / 走 gateway 流，03 主张"HTTP 是唯一通道、把轮询用对用少"。裁决：**03 的方向正确，02 的措辞需更正**——`rpc.handle` 确实可用（所以"唯一通道"不准确），但迁移收益不抵成本，先做 03 的共享 store + 可见性收口 + abort（S/M）；错误码/304/取消语义按 P2 单点修。

---

## §2 Top 10 必做清单（按收益/成本排序）

> 工作量：S ≤ 半天、M ≤ 2 天、L > 2 天。依赖列写"必须先做"的前置条目。

| # | 问题 | 证据 | 改法 | 量 | 依赖 |
|---|---|---|---|---|---|
| 1 | **装包后事故修复脚本不存在**，README 的 0.1.x 恢复路径是断的 | `package.json:29-36`（`files` 无 `scripts`）；`README.md:29`；本机安装副本 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-swarm/` 只有 `README.md`/`cordis.patch.yml`/`lib`**【独立复核】** | `files` 加 `"scripts"`（`tests/repair-script.test.ts` 已在维护该脚本）；CI 加"README 提到的相对路径必须存在"断言 | **S** | 无 |
| 2 | **`/swarm cleanup` 强删未落地代码**，一条命令造成不可逆丢失 | `workspace.ts:249-266`（`worktree remove --force` + `rm -rf`，**不调用** `inspectWorkspaceSafety`）；`command.ts:58-71`；对照 `service.ts:1543` kill 路径有安全门**【独立复核】** | 清扫前过 `inspectWorkspaceSafety`，不安全项 `skipped[{path,reason}]` 默认跳过；`--force` 需显式；`branch`（本地 clone）模式删除前 `git bundle`/记录 commit（该模式删目录=分支与对象一起消失） | **M** | 12（先有测试） |
| 3 | **动态状态写进 system prompt section**，每次发帖让全员从该段之后（含整段消息历史）失去前缀缓存 | `tools.ts:518-523`（`text: ({agent}) => swarm.buildPromptSection(agent)`）；`service.ts:1695-1731`（roster 逐行 `unread=`/`parked=`/`FAILED`）、`:1715-1720`（末 8 帖正文）、`:1778-1789`（head/unread/capacity/roster/recent）**【独立复核】**；官方 `G/dsh-system-prompt/src/index.ts:53-76`（`PromptSection` 无 `retirement`）、`:78-95`（`PromptContext` = "durable user-role snapshot"）**【独立复核】** | 拆两半：静态身份/playbook/板规留 `section`；`head`/`unread`/名册态/最近 N 帖改走 `ctx.systemPrompt.context({name:'swarm:live',order,text})`（每 step 重读、落 user 角色快照、不动 system 前缀）；顺带删 `retirement` | **M** | 无（但改后需重测 P0-3 相关断言） |
| 4 | **4 个工具全局常驻、无步级可见性门禁**，≈2.6k tokens 的固定税 | `tools.ts:509-512`（无条件 `register`，未传 `when`）；`tools.ts:69-82`（`swarm` 描述自力 2.6k 字符级）；官方 `G/dsh-tools/src/index.ts:128-151`（`{when}`）**【独立复核：注册点与无 when】** | `swarm_post/read/wait` 加 `{ when: ({agent}) => swarm.isActive(agent) }`（`service.ts:259` 已有 `isActive`）；`swarm` 描述瘦身到"何时用 + 一句概述"，playbook 留在激活态 section | **S** | 3（同文件拆分，先做 3 再瘦身更省事） |
| 5 | **stopReason 误判**：`aborted`/`refusal` 当崩溃，`kill`/用户中断产生"stopped abnormally"假帖并唤醒 owner | `service.ts:66-72`（`NORMAL_STOP_REASONS` 无 `aborted`/`refusal`）；`:2303-2383`（`handleWorkerFailure`）；官方 `G/dsh-subagent/src/types.ts:241-255`（词表含 `aborted`/`refusal`/`max-tokens`）、`:277-283`（`diagnostic`）**【独立复核】** | 按官方向表分类；`aborted` 时若该成员已 killed/transferring 则静默（`interrupting: Set`）；`refusal` → declined；`max-tokens` → 建议 `replace` 而非 `resume`；错误详情改取 `result.diagnostic` | **S–M** | 12 |
| 6 | **持久化失败对模型完全不可见** → 重启回退旧快照、`#seq` 复用、游标全作废 | `store.ts:102-109`（先改内存）、`:111-122`（失败仅 `warn`，不重试不上抛不回滚）；`service.ts:2061-2084` 发帖后立即用 `post.seq`**【独立复核】**；官方语义 `G/dsh-agent-team/src/journal.ts:56-74`（`await flush()` + `TEAM_TASK_PERSISTENCE_UNCONFIRMED`）**【采信】** | 关键写（发帖/kill 墓碑/`doneSeq`）返回句柄并在 tool 返回前 `await`；失败抛 `SWARM_*` 码并在文本里说"值可见但未持久化，先 `swarm_read`"；写前 `safeParse` 自校验 + 失败回滚内存；降级内存时 `status` 显式标 `durable:false` | **M** | 12 |
| 7 | **工具绕过 `defineTool`**：`additionalProperties:false`/`enum`/`minimum` 对执行路径零约束，非法入参静默降级 | `tools.ts:83-172`（手写 schema）+ `:22-64`（`asString/asPositiveInt` 宽容强转）；官方 `G/dsh-tools/src/schema.ts:578,598-601`（校验**只在** `defineTool` 生成的 `execute` 内）**【独立复核】** | 换 `defineTool({...})`（纯构造器，无新运行时依赖），拿 `INVALID_ARGS` 自动重试语义；剩余语义校验显式 `throw new ToolArgsError` | **M** | 4（同文件；先 4 后 7 避免重复改描述） |
| 8 | **`swarm_wait` 无界阻塞**：无 deadline、无 `timeoutMs`，阻塞期会话被判"活跃"，反麻痹自身 stall 检测与槽位回收 | `service.ts:416-486`（只有 abort 出口）；`tools.ts:450-507`（无 `timeoutMs`）；官方 `G/dsh-tools/src/contracts.ts:63-70`**【采信】** | 内部软超时（默认 120–300s）→ `resolve({woken:false,timedOut:true,head,since})`；加 `timeoutMs` 参数与工具级 `timeoutMs` 兜底；`status` 把 `parked` 作为独立状态展示 | **S** | 无 |
| 9 | **客户端主题 token 11/11 不存在**，整套色板退化为硬编码 + 31 处 `!important` | `styles.ts:12-39`；官方定义为 `--dsw-alias-*`（`dsh-client-ui-theme/src/styles/design-platform.css:177-197,329-349`）**【采信：03 已给 grep 反证】** | 按 03 的映射表（`--color-text-*`→`--dsw-alias-label-*`、`--color-bg-*`→`--dsw-alias-bg-*`、`--sw-accent`→`--dsw-alias-state-business-primary`、`--font-*`→`--dsw-font-family`/`--ds-font-family-code`、字面 hex→状态色 token），并加一条"禁止 `--color-`/裸 hex"的样式测试 | **S** | 无 |
| 10 | **`share` 子会话 cwd 越界 → worker 的 `git add && git commit` 落在沙箱 workspace-write 边界外**（playbook 要求它们提交，流程断） | `workspace.ts:60-64,88-99`（base dir 在 `$DSH_HOME`，在仓库外）；`service.ts:749-757`（`cwd: provisioned.workspacePath`）；`service.ts:2171-2173`（要求 commit）；官方 `G/dsh-sandbox-policy/src/index.ts:196-228`（`sessionWorkspaceRoot = session.header.cwd`）**【独立复核：resolve 确实取 header.cwd】** | 二选一：①base dir 改仓库内 `.agents/swarm-worktrees`（对齐官方池）②对子 session 调 `ctx.sandboxPolicy.registerWritableRoot(childSession, repoRoot)`；**兜底**：不改则把"`share` 需 danger-full-access"写进 README + 工具描述（S） | **L（①②）/ S（兜底）** | 无 |

**Top 10 之外的"顺手做"（S，可在同批 PR 落地）**：`ctx.effect` 包裹工具/section 注册（`tools.ts:509-523` 丢弃返回值 → 卸载/HMR 后残留 4 个工具）；删 `retirement` 死字段（`tools.ts:521`，官方 `PromptSection` 无此字段）→ 它同时也是"`swarm({action:'status'})` 之外的一次多余配置"；CI 加 `git diff --exit-code -- lib/` 防 `github:` 安装吃到旧逻辑。

---

## §3 按主题分组的完整清单（每条一句话 + 级别）

### 3.1 编排与提示词
1. **[P0]** 动态名册/看板塞 system prompt section → 每次看板活动让全员失去该段之后的前缀复用（§2-3）。
2. **[P1]** 4 工具全局常驻、无 `when` 门禁，≈2.6k tokens 对所有会话收税（§2-4）。
3. **[P2]** 状态机靠 `ctx.agents.get()` 轮询探测 + 5 phase × 4 state 交叉，未消费 `agent/status`/`agent/disposed`（`service.ts:280-285`；官方 `dsh-agent/src/runtime-types.ts:301-310`）。
4. **[P2]** `@mention` 已 kill/拼错的名字被静默丢弃且无回执，`@all` 对 worker 无边界（`names.ts:134-198`、`service.ts:843-864`）——建议返回 `unresolvedMentions`。
5. **[P2]** 限流可被自身镜像帖绕过，`postRateWindows`/`deliveredDirectSeqs` 两个 Map 永不淘汰（`service.ts:186,190,2044-2059,2423-2438`）。
6. **[P2]** 错误无分类码：`new Error(...)` 满天飞，官方 `INVALID_ARGS`/`delivery-unavailable` 等码被字符串化丢弃。
7. **[P2]** `swarm` 单工具 8 action / 19 参数，模型选择成本高（建议拆 `swarm` + `swarm_worker`）。
8. **[P2]** `brief`/正文无 `maxLength`，一条 50KB brief × N 成员会进 N 份会话历史并永久留板（官方对跨 agent 文本自带 4096B 上限取向）。
9. **[P2]** `swarm_read`/`swarm_wait`/`status.recentPosts` 返回值无上限（`tools.ts:233-238,432-446,491-506`；`swarm_wait` 连 limit 都不截）。
10. **[P2]** `swarm_wait` 之外，成员定位用 `ctx.agents.list()` 全表扫描而非 `subagents.listDescendants`（`service.ts:2228-2242,2405-2410`）。
11. **[P2]** 可观测性缺失：十余处 `.catch(() => undefined)`，仅一次 `console.warn`；建议注入 `ctx.logger` + `status` 增 `diagnostics`。
12. **[P2]** 工具面与路由面不对称：路由有 `interrupt`，工具没有（`routes.ts:214-218` vs `tools.ts:90`）。

### 3.2 持久化与数据安全
13. **[P0]** 持久化失败静默 + 内存权威 → 重启 `#seq` 复用、`lastReadSeq`/`since` 语义全作废（§2-6）。
14. **[P1]** 看板无上限（`maxBoardPosts` 是死配置）+ 每次 `update` 全量 `put` 整份快照 + `getStatePayload` 每次轮询先全量构造（`service.ts:174,206`；`state.ts:109-116`；`store.ts:102-122`；`service.ts:297-341,1796-1871`）——【由 01-P0-2 降级】，与 18 同一处重构。
15. **[P2]** `storageDomain` 无 `compatibleVersions`/`invalidRecords`、自建 `pendingWrite` 链（`store.ts:24-65`）——schema 收紧一次就让历史板 `invalid-record` → 降级内存且此后再不落盘。
16. **[P2]** 所有会话快照常驻内存、无 TTL/淘汰；kill 只写墓碑永久保留（`store.ts:77`、`service.ts:1600-1609`）。
17. **[P2]** `state.ts:1-11`、`store.ts:1-19`、`tests/session-log-safety.test.ts:13-38` 的"不能写会话日志"断言已与官方 API 现状脱节（**仅修注释/文档，不据此改架构**，见 §4-2）。

### 3.3 工具契约与成本
18. **[P1]** 未走 `defineTool`，参数声明严格、执行宽松（§2-7）。
19. **[P1]** `swarm_wait` 无界阻塞（§2-8）。
20. **[P1]** 工具/section 注册未包 `ctx.effect` → 插件卸载/HMR 后残留 4 个工具 + 1 个提示段（`tools.ts:509-523`；官方 `G/dsh-tools/src/index.ts:148-151` 用服务自身 ctx）。
21. **[P1]** `isConcurrencySafe` 未声明（缺省 = exclusive 屏障），`swarm_read`/`status` 与同批 `bash` 被迫串行。
22. **[P2]** `presentCall`/`presentResult`/`presentationMeta` 未用，转录里只有裸文本（`tools.ts:173-176`）。
23. **[P2]** `swarm` 未声明 `timeoutMs`，与 19 同根。
24. **[P2]** 工具 schema 不随配置变化：`enableWorkspaces:false` 后 `workspace` enum 仍是三模式（`tools.ts:118-121`），`replace` 又静默降级 `inherit`（`service.ts:1256`）。

### 3.4 工作区与沙箱
25. **[P0]** `/swarm cleanup` 无安全门强删（§2-2）。
26. **[P1]** `share` 子会话 cwd 越界导致 commit 写不进（§2-10）。
27. **[P1]** 自研 git 调用未沙箱化/未硬化：无 `core.hooksPath=/dev/null`、无 `core.fsmonitor=false`、无 timeout、provision 前不做 `check-ref-format`/`show-ref` 判重（`workspace.ts:10,19,39-45,94-100`；官方 `G/dsh-experimental-worktree/src/index.ts:300-360`）。
28. **[P2]** `cleanupWorkerWorkspace` 默认 `--force`（`workspace.ts:195`），`branch` 模式 `rm -rf` 不删分支导致分支引用随目录消失（`:209-212`）。
29. **[P2]** 工作区分配失败无回滚，留空 session 目录（`workspace.ts:92-100`；本机 `~/.dsh/swarm-workspaces/session-3dc7/` 为空目录即实证）。
30. **[P2]** `workspace.ts` 经 `index.ts:32` 对外导出但自身不校验 `workerName`（`workspace.ts:89`），防御性校验应落在被调方。

### 3.5 打包与发布
31. **[P0]** 修复脚本不在 `files`（§2-1）。
32. **[P1]** CI 不校验"已提交 `lib/` 与 `src/` 一致"，而 `github:` 安装吃的正是已提交产物（`.github/workflows/ci.yml:28-40`、`package.json:55-56`）。
33. **[P2]** 无 locale / icon / `meta.detail`，插件页只能显示裸名 + 超长英文 description（`package.json:24-36`；官方 `R/host-plugin.md:31-52`）。
34. **[P2]** `engines.dsh: ">=0.2.0-0 <0.4.0"` 比实测窗口宽，README 又声称未验证的 `0.2.3-alpha.x`（`package.json:37-40`、`README.md:3`）。
35. **[P2]** `prepack` 只构建不校验（`package.json:56`）——缺 locale/坏 icon/DETAIL 缺失都要到运行时才暴露。
36. **[P2]** CI 单平台（仅 ubuntu）、`npm pack --dry-run` 不算真冒烟；`docs/PLUGIN_DEVELOPMENT.md:97,103` 与 workflow 命令不一致。
37. **[P2]** `docs/PLUGIN_DEVELOPMENT.md:24` 的白名单"仅 lib/patch/README"与官方展示契约相反，会把下一位维护者推向"不写 locale"。

### 3.6 客户端 UI 与主题
38. **[P1]** 主题 token 全错（§2-9）。
39. **[P1]** 两处挂载各跑一条 1.5s 轮询、无共享 store、无 `AbortController`、不消费槽位给的 `useTabInfo`/`usePanelInfo` 可见性（`useSwarmState.ts:5,157-188`、`SwarmBoardTab.tsx:114`）。
40. **[P1]** `view` 变体「New worker」浮层被宿主 composer 压住，Spawn 按钮点不到（`styles.ts:277-283` 绝对定位不受 `styles.ts:68-70` 的 `padding-bottom` 保护）——一行 `inset: 52px 0 var(--dsh-composer-height,0px) 0` 可修。
41. **[P1]** 右侧栏 tab 契约只用 1/3：`.tab.title` 冗余注册、无 `useTabInfo`、`regions` 缺 `terminal`、`resolve` 缺 `isTargetCurrent`、`guide` 缺 `commandId`。
42. **[P2]** 死代码：`.sw-compact*` 8 个类 + `.sw-btn-sm` + `api.ts:73-81` 死导出。
43. **[P2]** `useNow(30s)` 打穿 `PostItem` memo，500 帖每 30s 全量重渲染（`useSwarmState.ts:258-266`）→ 抽 `<RelativeTime>` 叶子。
44. **[P2]** 无驻留上限，`loadEarlier` 可无限前置、整板常驻 DOM（`useSwarmState.ts:190-234`；官方 `TrajectoryView.tsx:37` 用 50/页窗口）。
45. **[P2]** 自绘 `:focus-visible { outline: 2px }` 覆盖官方 `focus.css`，且给鼠标用户画环（`styles.ts:169-172` vs `focus.css:1-21`）。
46. **[P2]** 构建 externals 14 项 vs 实际 require 2 项，且**没有** `dsh.client.external`；`dsh.client.inject` 多一条 `ui-session`（与 02-P2-13 同一条，去重）。
47. **[P2]** 错误/空态缺重试，骨架屏无 `aria-busy`，停滞横幅无 `role`。
48. **[P2]** 板内 `/` `Esc` 绕开官方输入模态与 `shortcuts` 服务（`Esc` 保留在本地是对的）。
49. **[P2]** 草稿每键入一次同步 `sessionStorage`（`Composer.tsx:56-57`），`onBlur` 定时器未清理。

### 3.7 i18n 与可访问性
50. **[P1]** 客户端 0 次 `ctx.locale.register`、slot 注册无 `locale` 字段、~60 处英文硬编码；`label`/`title` 是注册时求值的字符串，切语言不刷新（`index.tsx:63-125`）。
51. **[P1]** 可访问性：`role="button"` 包 4–6 个按钮（`MemberRoster.tsx:65-165`，VoiceOver 会吞掉内层操作）、无 live region、重命名只能双击、补全无 `aria-activedescendant`、搜索框/textarea 无 `aria-label`。
52. **[P2]** `formatRelative` 的 `'now'` 与 `toLocaleTimeString([])` 未用 `Intl` 显式 locale。

### 3.8 测试与 CI
53. **[P1]** `routes.ts`（230 行）与 `command.ts`（112 行）零测试，而全部 8 个用户动作与 `kill/force` 都从这两个入口进（`grep registerSwarmRoutes\|registerSwarmCommand tests` 无命中）。
54. **[P2]** 缺"phase/state 迁移表 + 表驱动测试"，这正是 5 能长期存在的土壤。
55. **[P2]** 缺 client bundle 与 `clientExternals` 一致性断言（现只断言 require 平台模块）。

---

## §4 明确「不建议做」清单

1. **不建议把 `workspace.ts` 换成 `ctx.worktrees.create()`。** 理由：`create()` 的设计就是"创建即进入"（`G/dsh-experimental-worktree/src/index.ts:163-173,280`），对 coordinator 调用会挪走主会话目录；对 worker 调用需"先 spawn 在仓库根、等首 turn 之前 create"，插件当前没有"停在首步"的握手点，竞态风险高于收益；且该服务只在显式挂载 `dsh-experimental-worktree` 的 profile 存在（experimental 归类见 `R/packages.md:228`）。**要做的是回收能力**（policy 化 git + 硬化参数 + 安全删除判定 + 归档联动/`retainOnArchive` 等价配置），入口保留。
   - 若将来上游提供 `create(..., {enter:false})` 或"只建不切"的 API，再评估替换——把它记成上游提案，不要在 0.3.x 里自造。

2. **不建议把看板改成"会话日志为权威 + Session Projection"（B 方案）。** 理由三条：①`appendPluginRecord` 是**自由函数**且导出在 `@deepseek-ai/dsh-session`（`G/dsh-session/src/index.ts:496-503`），插件要用就得引入内部运行时依赖（或 `await import()` 软探测），放弃现在"零内部依赖"的设计；②docblock 明写 `Only production source under packages/experimental/ may call this function`，且"session format migration retains records on a **best-effort** basis, so a record holds plugin-owned state that its owner can **lose**"——把编排真值放到会丢的地方，比现在更危险；③迁移是 L 级重写（含 `tests/session-log-safety.test.ts` 三条断言）。
   - **最终选 A**：保留 `storageDomain` 为权威，修 P0-C/P1-14/P2-15；可选（P2 之后、软探测）把"看板摘要"以 `plugin:dsh-plugin-swarm/summary` 写进日志，**只为可读性/导出/fork 可见性，不作为真值**。

3. **不建议为了"统一组件"去 import `dsh-client-ui-primitives`/`dsh-client-ui-dockkit`。** 官方明令禁止（`practices.md:35`）；正确做法是照抄其 markup/CSS 并按 `--dsw-alias-*` 取色。构建 externals 里出现它们只是模板遗留，应删除而非"补齐 manifest"。

4. **不建议现在把 8 个动作迁到 `connection.rpc.handle('/swarm')` / gateway 流。** 技术上可行（`rpc.ts:168-205`），但收益只是"统一错误码 + peer"，成本 L 且要重写客户端调用面；先把错误码、`request.signal`、`If-None-Match`/304 三个单点修掉（S），轮询用 03 的共享 store + 可见性收口（M）。看板大对象继续走 `exact Fetch` 是官方认可形态。

5. **不建议为"消除重复"去替换 `dsh-agent-team` 的任务板、或删掉自研的 `lastNudgedSeq`+stall 启发式。** 官方任务板没有 `@mention` 唤醒、`[done]` 契约、工作区隔离、模型热切；可借鉴的只有 `revision` CAS、`blockedBy`/`writeScopes` 与 ready 诊断（作为 P2 增强，不是替代）。

6. **不建议按 01-P1-7 的 B 路线（把 worker agent 传进 `create()`）做 worktree 供给**（与第 1 条同源，单独点名避免被当成"低风险选项"）。

---

## §5 与旧审计（analysis/audit/，v0.1.2）的差异

| 旧条目 | 0.3.1 状态 | 证据 |
|---|---|---|
| **已修**：`swarm/*` 直接写 Session 日志（旧 P0） | 已修 | `store.ts` 改 `ctx.storageDomain`；`tests/session-log-safety.test.ts` 守护 |
| **已修**：`connection.fetch.register` 未包 `ctx.effect` | 已修 | `routes.ts:42,44,77,79,108,110,228` 全 `connCtx.effect`——**不要再按旧结论改** |
| **已修**：客户端用了不存在的 Slot `conversation.session.panel.section` | 已修 | 改用 `conversation.view` + `sidebar.right.pane.tab`（`slot-catalog.ts:2472,4429`） |
| **已修**：view 高度/滚动模型错、双输入框 | 已修 | `data-conversation-composer-overlay` + 自身滚动器 + `--dsh-composer-height` |
| **已修**：`openTab(kind, sessionId)` 误用 | 已修 | `openTabFromTarget`（官方 sidebar 同款） |
| **已修**：测试把不存在的 Slot 断言成成功（假绿） | 已修 | `client-bundle.test.ts:44-80` 断言三个真实 Slot |
| **仍未修**：`workspace.ts` 自建 git、绕过 `ctx.worktrees` | 仍在，且**升级定性** | 现在是"沙箱边界（P1-26）+ 参数硬化（P1-27）+ 强删（P0-25）"三个具体缺口 |
| **仍未修**：主题 token 名全错（11/11） | 仍在 | `styles.ts:12-39`；`--dsw-alias-*` 命中 0 |
| **仍未修**：未接 Locale | 仍在，且扩展到 bundle `meta.*` | 无 `locale/` 目录 |
| **仍未修**：轮询替代 Projection（旧 P1-3） | 仍在，且**新增第二处挂载点** | `useSwarmState.ts:157-188` + `SwarmBoardTab.tsx:114` 两处 |
| **仍未修**：`fetchSwarmState` 死导出、`signatureOf` | 仍在（但 signatureOf 经复核**不再是问题**，见 §1 #2） | `api.ts:73-81` |
| **仍未修**：`sidebar.right.pane.tab` body 未用 `useTabInfo` | 仍在 | `index.tsx:84-90` |
| **新出现（0.3.x）** | ①`/swarm cleanup` 强删路径（P0-25）②修复脚本没进包（P0-31）③持久化静默失败 + 内存权威（P0-13）④`maxBoardPosts` 死配置（P1-14）⑤`maxDepth:4` 硬编码（P1-10）⑥`retirement` 死了的 API 面（P2）⑦无 `Config` 导出 + `autoOpenBoard` 死键（P1-9）⑧CI 不校验 `lib/` 漂移（P1-32）⑨`share` cwd 越界（P1-26）⑩无 locale/icon/DETAIL 的展示契约缺口 |
| **旧结论被推翻** | "`scaffold` 阶段必须先手写 tool 定义"一类说法不再成立（`defineTool` 是纯构造器）；"不能写会话日志"（见 §4-2） | `schema.ts:555-603`；`dsh-session/src/index.ts:460-508` |

---

## §6 仍需上游确认的开放问题

1. **`appendPluginRecord` 是否允许第三方 npm 插件调用？** 问法：docblock 的 `Only production source under packages/experimental/ may call this function` 是仅约束 DSH 仓库 CI（`verify-plugin-record-callers`），还是运行期/发布策略？第三方用 `plugin:<ns>/<name>` 写 `ignorable` 记录，是否受支持并在 fork/resume 中保证保留？→ 决定 §4-2 的 A 方案是否需要"摘要入日志"这一可选增强。

2. **`ctx.experimentalWorktrees.create` 是否会提供"只建不切目录"的形态？** 问法：`create(agent, ...)` 的最后一步固定 `workingDirectory.set(agent, path)`（`index.ts:280`），插件需要"给 worker 建 checkout 但不切主会话 / 且在首 turn 前完成"的接缝，是否有计划提供 `enter: false` 或 `createCheckoutFor(session, request)`？

3. **`ctx.connection.rpc.handle` 对第三方 Host 插件是否是正式契约？** 现文档把 exact Fetch 定位为"streaming or browser-native"，把 `rpc.handle` 描述为"logical RPC channels"，但没说第三方插件的推荐用途；同时 `intercept('/api')` 单槽是否永久？

4. **`systemPrompt.context` 的"admission refresh"成本**：把高频变化的看板状态放 `context` 会每 step 重读并落 user 角色快照，是否会在长会话里引入额外的 compaction/prefix 成本？官方是否推荐"context 只放低频事实"（README:68 只说 "Put changing facts in context providers"，未给频率上限）？

5. **`engines.dsh` 的实测窗口**：0.2.0/0.2.1 是否仍导出 `subagents.startActivation`、`storageDomain`、`connection.fetch.register`、`systemPrompt.section`？上游若给一份"API 引入版本表"（或允许按包 `engines`），插件才能自信收紧区间。

6. **子会话 `header.cwd` 与沙箱边界的关系是否会被上游调整**：当前 `workspaceRoot = session.header.cwd`（`dsh-sandbox-policy/src/index.ts:196-228`），而 `workingDirectory.set` 改的是"当前目录"（事件折叠）不改 header——这个不对称是插件 P1-26 的根。若上游计划让 `resolve()` 改用折叠后的当前目录，插件的修法要从"改池位置"换成"注册可写根"。

---

## 附录 A：复核明细（我读了什么）

| 断言 | 我核对的插件侧 | 我核对的官方侧 | 结论 |
|---|---|---|---|
| 01-P0-1 动态状态在 section 内 | `tools.ts:518-523`、`service.ts:1663-1791` | `dsh-system-prompt/src/index.ts:53-95`（`PromptSection` 无 `retirement`；`PromptContext`=user 快照） | 成立；但机制表述需更正：**不是"从首个 token 起整份失效"，而是"swarm section 之后的 system 段 + 全部消息历史"失效**（作者已把静态段放前面，`service.ts:1759` 注释可见，这部分前缀仍能命中） |
| 02-P0-1 修复脚本不在包内 | `package.json:29-36`；`~/.dsh/.../dsh-plugin-swarm/` 目录列表 | `R/host-plugin.md:36` | 成立（安装副本实测无 `scripts/`） |
| 02-P0-2 cleanup 强删 | `workspace.ts:249-266`、`command.ts:58-71`、`service.ts:1543`（对照有门的 kill） | `dsh-experimental-worktree/src/index.ts:209-215`、`removal.ts` | 成立；补充：`share` 模式丢未提交改动（分支仍在），`branch`（本地 clone）模式连分支与对象一起丢 |
| 01-P0-2 看板上限 | `service.ts:174,206`（`maxBoardPosts` 仅 3 处引用）、`state.ts:109-116`、`store.ts:102-122`、`service.ts:297-341` | `dsh-storage-domain` 的 per-record 布局建议 | 事实成立，级别降 P1（无损坏、需长会话） |
| 01-P0-3 持久化静默 | `store.ts:102-128` | `dsh-agent-team/src/journal.ts:56-74` | 成立（无上抛/无 flush/无回滚） |
| 01-P1-1 未走 defineTool | `tools.ts:83-172,22-64` | `schema.ts:555-601`（校验只在 `defineTool` 包装的 `execute` 内） | 成立 |
| 01-P1-4 stopReason | `service.ts:66-72`（无 `aborted`/`refusal`） | `dsh-subagent/src/types.ts:241-255`（含 `aborted`/`refusal`/`max-tokens`） | 成立 |
| 02-P1-7 容量/深度 | `service.ts:198-202`（有 `min(hostCap)` 夹逼）、`:763,1327`（`maxDepth:4`） | `dsh-subagent/src/index.ts:185-196`（默认 8 / 1，均 volatile） | **前半误报**（容量已夹逼）；`maxDepth:4` 成立 |
| 03-P2-6 签名 | `service.ts:1873-1884`（etag 覆盖成员态/title/stallWarning） | — | **误报**，撤销 |
| 03-P1-1 token | `styles.ts:12-39`（03 已给 grep：`--dsw-alias-` 0 命中、`--font-sans` 0 定义） | `design-platform.css:177-197,329-349` | 采信（未重跑 grep） |
| 02-P1-4 cwd 边界 | `workspace.ts:60-64,88-99`、`service.ts:749-757,2171-2173` | `dsh-sandbox-policy/src/index.ts:196-228`（`sessionWorkspaceRoot = session.header.cwd`） | 机制成立（真实沙箱下 commit 被拒未实测） |
