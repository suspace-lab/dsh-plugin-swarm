# 04 · Antigravity 原生 Swarm ↔ DSH 复刻插件（dsh-plugin-swarm）差异对照

> 附录性质，但定位是**工程对照**：每一行都给两侧证据，并说明"差距值不值得补"。
> 证据纪律：**A 侧 = `~/.gemini/antigravity/builtin/**` 与 `language_server` 二进制字符串中的符号/常量**（可复现命令见 §0.3）；
> **B 侧 = 本仓库 `src/**` 的行号**。凡未取到实证的，一律写"未找到"或标注【推断】。

---

## 0. 范围、版本与取证方法

### 0.1 两侧的快照

| | A 侧（Antigravity 原生） | B 侧（本机复刻） |
|---|---|---|
| 形态 | Language Server（Go，内置插件，192 MB 单体） | 外部 ESM/TS 插件（host + client 双入口） |
| 版本证据 | `/Applications/Antigravity.app/Contents/Resources/bin/language_server`，192 MB，Dec 3 14:51 | `package.json` + `lib/`（预构建产物）+ `src/` |
| A 侧磁盘产物 | `~/.gemini/antigravity/builtin/plugins/swarm/**`、`builtin/skills/{native_swarm,swarm_pane,swarm_monitor,swarm_narrator}/SKILL.md` | `src/host/*.ts`、`src/client/*.tsx`、`tests/*.ts` |
| 运行期状态 | `~/.gemini/antigravity/brain/<coordConv>/.system_generated/swarm/{swarm.json,members.json,board.jsonl}` | DSH session projection（`swarm` key）+ `~/.dsh/swarm-workspaces/<sess>/<name>-<hex>` |

### 0.2 A 侧"插件清单"薄得惊人（这本身是第一手结论）

`plugins/swarm/plugin.json` 全文只有 4 个字段：

```json
{ "name": "swarm", "displayName": "Swarm", "description": "Unlock the power of agent swarms.", "logo": "assets/logo.svg" }
```

没有 `tools`、`permissions`、`commands`、`capabilities`。真正的工具面、唤醒、workspace、kill 全部编译进 `language_server` 的
`third_party/jetski/cortex/core/native_swarm`（Go）里；插件目录只贡献 **UI sidecar**（`sidecars/swarm_board/sidecar.json`：`command: node`、`args:[main.mjs]`、`restart_policy: always`、`has_web_ui: true`、`ui_config.views[0].entrypoint: SIDECAR_UI_ENTRYPOINT_AUX_PANE`）。
即：**A 侧是"Go 子系统 + 一个只读 UI sidecar"，B 侧是"一个完整的外部插件"**——这是后面所有差异的根因。

### 0.3 取证命令（可复现）

```bash
BIN=/Applications/Antigravity.app/Contents/Resources/bin/language_server

# (a) Go 模块划分：pclntab 保留源文件路径 → 等价于模块清单（33 个 .go）
strings -a "$BIN" | grep -oE 'third_party/jetski/cortex/core/native_swarm/[A-Za-z0-9_/]*\.go' | sort -u | wc -l   # 33
strings -a "$BIN" | grep -oE 'third_party/jetski/cortex/core/native_swarm/[A-Za-z0-9_/]*\.go' | sort -u
#    ↳ 若把 core/ 全树按 "swarm" 过滤，则多出 1 个配置门 = 34：
#      third_party/jetski/cortex/core/components/config/native_swarm.go
#      （本报告正文按 33 计，即 native_swarm/ 包内；34 = 33 + 配置门）

# (b) 工具/hook/wake 引擎符号
strings -a "$BIN" | grep -oE 'core/native_swarm/[A-Za-z0-9_]*\.?[A-Za-z0-9_.()*]*' | sort -u

# (c) proto 枚举（wake_mode / channel filter / message kind / member phase）
strings -a "$BIN" | grep -oE 'SWARM_[A-Z_]+' | sort -u

# (d) 运行期真实名册与板子（2026-11-29 一次完整 swarm 运行，44 条消息）
D=~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/swarm
cat "$D"/{swarm.json,members.json}; head -3 "$D"/board.jsonl

# (e) 板子完整性：是否 append-only / 有无裁剪轮转痕迹
wc -l "$D"/board.jsonl; grep -c '^$' "$D"/board.jsonl
grep -oE '"seq":[0-9]+' "$D"/board.jsonl | cut -d: -f2 \
  | awk 'NR==1{p=$1} {if($1!=p+1)print "GAP " p "->" $1; p=$1} END{print "last="p}'

# (f) B 侧
grep -nE '...' src/host/*.ts src/shared/*.ts src/client/*.tsx
```

> 方法论备注（协调者指出、本文采纳）：`strings` 里"出现过某个词"只能证明字符串存在；但 **Go 的 pclntab 保留完整源文件路径**，所以 (a) 得到的是编译期真实文件清单，强度远高于关键词命中——这是本文对 A 侧"模块划分"的取证基石。

交叉验证：协调者已从 coordinator 会话 transcript 取到 4 个工具的真实调用/返回契约（`swarm` / `post_message` / `read_board` / `swarm_wait`），本文引用时标 **【transcript 交叉验证】**，不重复挖。

---

## 1. 总览矩阵（结论先行）

| # | 维度 | A 侧 | B 侧 | 判定 |
|---|---|---|---|---|
| 1 | 插件形态 | 内置 Go 子系统 + node UI sidecar | 外部 TS 插件（host/client） | 形态决定天花板；B 换可移植性 |
| 2 | 工具面 | 4 工具（读/写/等/管）分离 | 2 工具收口（`swarm`/`swarm_post`） | B 省 token，丢"读+等" |
| 3 | 消息板/通道 | append-only 文件 + 通道 + 可见性 + 限流 | 单一公开板，投影内 300 条裁剪 | **裁剪是真缺陷** |
| 4 | 唤醒语义 | 门铃 + wake_mode + 前缀/通道寻址 + nudge 补偿 | @mention → sendMessage，一次投递 | B 缺前缀与重试 |
| 5 | 阻塞原语 | `swarm_wait` 真 park + wait_check + park_guard | 无；turn 结束即 idle | **最大语义落差** |
| 6 | 工作区隔离 | inherit / share / branch（+ fork 工作区） | inherit / share / branch（同名同义） | B 忠实移植，基本对齐 |
| 7 | 模型热切换/fork | 带 quota、双阶段、可从已停成员 fork | 无 quota、单阶段、fork 需目标在内存 | B 欠一层调度语义 |
| 8 | UI 面板 | 5 tab / 增量轮询 / 图 + GIF / 沙箱 narrator（~5.2k 行） | 单 tab / 全量 1500ms 轮询（~0.7k 行） | 功能差一个量级 |
| 9 | 旁白/监控 | narrator + monitor 两个"LLM 角色" + plan.json | 无；用注入 + 自动镜像替代 | B 用 5% 成本拿 80% 效果 |
| 10 | 生命周期/回收 | 组寻址 kill、跨机 kill、fork 链清理、配额坐等 | 同步 kill + workspace 清理，无 orphan/限流 | B 缺运维层 |

---

## 2. 逐维度对照

### 维度 1：插件形态（内置 Go 子系统 vs 外部 TS 插件）

**A 侧证据**
- `plugin.json` 仅 4 字段（§0.2）；无工具声明。
- `language_server` 内的 Go 源文件清单（`strings` 命中 `third_party/jetski/cortex/core/native_swarm/**.go`，**共 33 个**；含配置门 `components/config/native_swarm.go` 则为 34）：
  `manage_swarm.go`、`post_message.go`、`read_board.go`、`wait.go`、`status.go`、`models.go`、`join.go`、`spec.go`、`swarmid.go`、
  `head_hook.go`、`wait_check_hook.go`、`park_guard_hook.go`、`channel_action.go`、`channels.go`、`quota_pause.go`、`prompt_worker.go`、`registry/`、`wake/{engine,wake}.go`，
  以及 `board/{feed,members,mentions,channels,channel_mentions,ratelimit,validate,store,filestore}.go`。
- 工具类符号：`nativeswarm.(*manageSwarmTool)`、`(*postMessageTool)`、`(*readBoardTool)`、`(*swarmWaitTool)` 各带 `Name/Description/ParameterSchema/Execute`——**四个工具在 Go 里是四个独立类型**。
- UI 是独立 node 进程（`sidecar.json`），只读（sidecar README 结尾："The sidecar is read-only: it writes no files, registers no POST routes of its own and never messages agents."）。

**B 侧证据**
- `src/host/index.ts:18-45`：`export const name = 'dsh-plugin-swarm'`、`inject = [agents, sessions, sessionProjections, subagents, tools, systemPrompt]`、`apply()` 组合 tools/command/routes。
- `src/host/service.ts` 全部建立在 DSH 公共 API 之上：`ctx.sessionProjections.register`（95）、`ctx.subagents.startActivation`（398）、`ctx.subagents.sendMessage`（523）、`ctx.subagents.selectModel`（595）。
- 客户端走 DSH 槽位：`src/client/index.tsx:64-96`（右栏 tab + 快捷键 + 会话面板 section）。

**差距**
A 能拿到 agent 生命周期的四个"hook 点"（`NewHeadHook`、`NewWaitCheckHook`、`NewParkGuardStopHook`、`workerPostInvocationHooks`），B 在插件 API 上只有 `subagent/start|end` 事件（`service.ts:100-107`）。**这不是实现细节，是能力边界**：B 无法在"成员即将结束 turn"这一瞬间做裁决（→ 维度 5 的 park_guard 无解），也无法在模型步骤之间注入 head（→ 只能靠 system prompt 注入）。

**结论**：B 用可移植性（跨 DSH 0.2.2/0.2.3）+ 可测试性（vitest，`tests/`）换掉了 A 的深度集成。要追平 hook 类能力，要么向 DSH 提 hook 需求，要么接受"推式注入"的次优解。

---

### 维度 2：工具面（4 工具 vs 2 工具收口）

**A 侧证据**（`native_swarm/SKILL.md:24-30` 的表格 + Go 符号 + 【transcript 交叉验证】）

| 工具 | 参数（取自 skill 正文与 schema 符号） | 语义 |
|---|---|---|
| `swarm` | `action ∈ {status, models, add, model, kill, title}`（条件暴露 `channel`：`channel_action.go`、`listChannels/channelVerb/channelArg`；`join`：`join.go`、`defaultJoinName`） | 管理面 |
| `post_message` | `text`, `channel`（`postMessageTool.channel`） | 写板 |
| `read_board` | `since`, `channel`（含 `channel:"*"`），`status:true` 读成员状态表（`readBoardTool.status`、`readBoardMaxBytes`、`fit`） | 读板 |
| `swarm_wait` | `since`, `mentions_only`（`swarmWaitTool.anythingIn`） | 阻塞 |

`swarm add` 的参数在 skill 里明确：`name`、`brief`、`model`、`workspace`、`fork`、`tasks`（分片）、`n`（同构）、`channels`。
`kill`/`@` 都支持"组寻址"：`kill{name:"<name>"}` 与 `@<name>` 作用于 `<name>-1..k`（skill："`@<name>` and `kill{name:"<name>"}` address the whole group"）。

**B 侧证据**
- `src/host/tools.ts:43-116`：`swarm` 一个工具，`action` 枚举 6 个值（`status/models/add/model/kill/title`），参数 `name, brief, model, workspace, fork, n, tasks, provider, all, title, reason`。
- `src/host/tools.ts:214-246`：`swarm_post{message}`，无 `channel`。
- 读板能力被"塞进返回值"：`status` 附带 `recentPosts` = 最近 10 条（`tools.ts:145-150`）；系统提示每 turn 附最近 8 条（`service.ts:751-773`）。

**差距与优劣**
1. **表达力**：A 的 `read_board{since}` 是随机访问（可 `since:0` 从头读、可按 `#seq` 精确续读），B 只有"最近 N 条"固定窗口。长链路时模型会丢 `#seq` 引用，而 A 的整套协作协议（"用 `#4` 指代别人的报告，不要复述"）就建立在 `#seq` 可寻址上。
2. **B 多出的参数**：`provider`（DSH subagent 后端 spawn/fork/codex/claude-code/acp，`tools.ts:99-102`）是 B 独有的能力，A 没有等价物——这是复刻方按 DSH 生态做的合理扩展。
3. **单 enum 的代价**：B 把 6 个语义差异极大的动作塞进一个 `action`，互斥参数只能运行时校验（`n` 与 `tasks` 互斥在 `shared/names.ts:38-41`，`brief`/`name` 必填在 `tools.ts:172-173`）。好处是 schema token 少、模型不易误调；坏处是错误只能靠运行时抛。
4. **B 没有 `mentions_only` 这类"等待偏好"参数**——因为根本没有等待工具（维度 5）。

**结论**：B 的收口在"一次性编排"场景更省心；A 的四工具在"多轮协作"场景表达力更强。**B 缺读/等两件工具，是它必须靠提示注入补课的原因。**

---

### 维度 3：消息板与通道（channels/#main/topic vs 单一公开板）

**A 侧证据**
- 真实落盘（我直接读的样本会话）：`board.jsonl` 每行
  `{"seq":1,"agent":"coordinator","text":"@monitor ...","time":"2026-11-29 14:00:46","kind":"brief","request_id":"bf2f..."}`
  ——注意有 `kind` 与 `request_id`，但**没有** `conversation_id`（按 swarm 目录归属）。

- **A 侧 append-only 核实记录（2026-12-07 复验，替掉原先的推断）**：本机两个真实 swarm 的 `board.jsonl`——
  - `brain/32c97120-…`：`wc -l` = **44**，`grep -c '^$'` = **0**，seq 从 **1** 连续到 **44**，无断层/空行/截断/轮转标记，文件头即 `seq:1`，体积 72 217 B；
  - `brain/77dc0601-…`：`wc -l` = **33**，seq 从 **1** 连续到 **33**，同样无断层。
  - 侧证 ①：sidecar README 把该文件定义为 "append-only feed"，且**只有视图层**才做 `tail=N` / `/api/swarm/messages?before=` 分页——「存储不裁、读时才裁」的分层只有在这个前提下才成立；
  - 侧证 ②：`native_swarm` 相关字符串中**没有** trim/compact/rotate/retain 之类的板子裁剪逻辑（`grep -niE 'trim|compact|rotat|retain|prune'` 仅命中无关的 `String(...).trim()`）。
  - **结论强度**：可确证「观察到的板子均自 seq 1 连续累计、无任何裁剪痕迹」；本机**不存在 >300 条样本**，故"无容量上限"仍属未证（只证"无裁剪机制"，不证"无上限"）。
- `swarm.json`：`{"version":1,"backend":"local","swarm_id":"<coordConv>","created_at":"..."}`——即便本地也有 `backend` 字段，为多机板留口子（sidecar README 的 `remote_board.json` / `swarm --json --watch`）。
- proto 枚举：`SWARM_MESSAGE_KIND_{POST,CONTROL,BRIEF}`、`SWARM_CHANNEL_FILTER_MODE_{TOPIC,DEFAULT_MAIN,ALL}`、`SWARM_STATE_{ACTIVE,CLOSED}`。
- board 包函数：`ChannelsAt`、`EffectiveChannels`、`DefaultChannels`、`SeesIn`、`(*Member).Sees`、`ChannelMentions`、`CheckChannelMentions`、`BriefChannel`、`InheritChannels`、`ApplyControl`、`HasControl`、`ChannelActive`、`(*View).SelectsMain`、`(*View).Visible`、`(*View).Unread`、`(*View).AnyUnread`。
- `board/ratelimit.go` + `(*RateLimiter).Allow`：板级限流。
- sidecar 侧复刻可见性规则：`channels.mjs:77-84`（`ALL_BY_ROLE = {coordinator, narrator, monitor}`，`ROLE_WORKER_NAME = /^(?:narrator|monitor)(?:-\d+)?$/`）。
- 报错串：`@#%s` addressed nobody (archived channel)、`subscribe to or unsubscribe from channels, one at a time`。

**B 侧证据**
- `src/shared/types.ts:76-88`：`SwarmBoardPost{id,seq,author,authorRole,content,mentions,kind,timestamp}`，`kind ∈ {message,brief,system,model-switch,kill}`——无 `channel`、无 `request_id`。
- `src/host/projection.ts:48-57`（schema）、`146-161`（append + trim）。
- **裁剪**（行号已复核，2026-12-07）：`src/host/projection.ts:151`（`nextPosts = [...state.posts, post]`）→ `:152-154`（`nextPosts.length > maxBoardPosts ? nextPosts.slice(nextPosts.length - maxBoardPosts)`）→ `:158`（`posts: trimmedPosts` 写回状态）；默认值 `projection.ts:168`（`maxBoardPosts = 300`），由 `service.ts:90`（`Math.max(20, config.maxBoardPosts ?? 300)`）与 `:95` 注入投影定义。

**差距**
1. 通道/可见性/控制消息/限流：B 全无（`grep -rniE 'channel' src` 只命中措辞，无实现）。
2. **B 的历史裁剪是真缺陷**：A 的 `board.jsonl` append-only（已复验，见上「核实记录」：seq 1..N 连续、无裁剪痕迹），且只有 UI 才用 `tail=N` + `/api/swarm/messages?before=` 做读时分页；B 把投影状态直接 slice，**事件虽在 session log 里，但投影视图不可回读**，于是 `#12` 这类早期引用在 300 条后失效。这直接违背 A 这套协议的核心承诺（skill："The board outlives the turn... read_board{since:0} from the beginning"）。
3. `request_id` 的缺失影响可观测性（无法把一次模型调用与板上一条消息对应），但不影响功能。

**结论**：通道属于"可接受简化"（A 自己的 skill 都说小 swarm 别拆通道）；**裁剪必须修**（见 §4 改进 4）。

---

### 维度 4：唤醒语义（wake mode / undelivered 补偿 vs @mention 投递）

**A 侧证据**
- proto 枚举：`SWARM_WAKE_MODE_{UNSPECIFIED,MENTIONS,ANYTHING,WORKING}`；实测 `members.json` 中三种真实取值都出现过：`coordinator/wake_mode:"mentions"`、`monitor:"anything"`、被 kill 的 worker（`phase:"KILLED"`）保留 `"working"` 尾巴。
- 唤醒引擎：`wake.(*Engine)` 的 `Park`、`ParkOnStop`、`Nudge`、`MarkRead`、`MarkSeen`、`CheckStop`、`evaluateLocked`、`HasConcerning`、`enqueue`；`nativeswarm.boardLagNudge`、`lastNudgedSeq`、`formatParkedOn`。
- 名字匹配含**前缀组寻址**：`channels.mjs:29-44` 的 `named()` 在 `namedToken` 失败后回退 `lowerName.match(/^(.+)-(\d+)$/)`，即 `@parser` 命中 `parser-1..k`；注释明确"mirroring the native_swarm board package"。
- 门铃纪律（skill 原文）："`@name` is a wakeup doorbell, never a CC."、"Mentions cross channels"、"`@#parser` wakes every member subscribed to `#parser`... `@#main` is refused"。
- 补偿与诊断串（二进制原文）：
  - `native swarm: swarm %s: #%d by %q mentions parked member %q (wake=%s, wait_since=%d, last_read=%d) but rings no doorbell`
  - `native swarm: failed to nudge %s about board message #%d: %v`、`native swarm: no message client to nudge`
  - `native swarm: failed to mark unconfirmed workers`、`native swarm: joined `（`join.go`）

**B 侧证据**
- `src/shared/names.ts:60-77` 先剥代码块/行内代码（比 A 更保守，防 `@decorator` 误唤醒）；`94` 正则 `(?:^|[^a-zA-Z0-9_.-])@([a-z0-9][a-z0-9_-]{0,23})(?![a-zA-Z0-9_-])`——**只有精确名单匹配，没有 `<prefix>-<n>` 前缀回退**。
- `src/shared/names.ts:111-137` `resolveDispatchTargets`：`@all` 展开为全体（排除 sender），其余精确匹配 `activeMemberNames`（排除 sender）。
- `src/host/service.ts:501-543`：逐目标 `ctx.subagents.sendMessage(...)`；**失败只写一条 system 板贴 `Could not wake @x: ...`（536），无重试、无 `last_nudged_seq` 游标**。
- 无 `wake_mode` 字段：`SwarmMemberRecord`（`shared/types.ts:25-48`）只有 `killed/createdAt/killedAt`，状态是**实时计算**的（`service.ts:147-152`：`agents.get` → 不存在=`stopped`，`running`=`working`，否则 `waiting`）。

**差距**
| 能力 | A | B |
|---|---|---|
| 精确 @name 唤醒 | ✅ | ✅ |
| `@all` 广播 | ✅ | ✅ |
| **`@parser` 前缀唤醒 `parser-1..k`** | ✅ | ❌（但 B 的 `add{n:3}` 会生成 `parser-1..3`，于是**生成的名字无法按组唤醒**）】 |
| `@#channel` | ✅ | ❌（无通道） |
| 休眠偏好（mentions_only/anything） | ✅ 成员级 `wake_mode` | ❌ 无 |
| 投递失败补偿 | ✅ `Nudge` + `last_nudged_seq` + `boardLagNudge` | ❌ 单次尽力 |
| 提及 parked 成员的强制门铃校验 | ✅ 日志会记录"rings no doorbell" | ❌ 无此概念 |

**结论**：B 的唤醒是"推送即完成"，A 是"门铃 + 补偿 + 组寻址"。**前缀寻址是纯正确性缺口**（B 自己造了 `-1..n` 名字却叫不醒全组），30 行可修（§4 改进 2）。

---

### 维度 5：阻塞原语（wait_check/park_guard/board_head vs 无）

**A 侧证据**
- `swarm_wait` 是真阻塞：`wait.go`、`NewSwarmWaitTool`（符号 `(*swarmWaitTool).anythingIn`）、`wake.(*Engine).Park/ParkOnStop/CheckStop`、`wait_check_hook.go` 的 `NewWaitCheckHook`，以及 `head_hook.go` 的 `NewHeadHook`（board head 变化时推 head）。
- 唤醒形态【transcript 交叉验证】：调用 `swarm_wait{since:N}` 返回字符串
  `Waiting for a message that calls on you by name, or on @all posted after #N.`；被唤醒时以 **SYSTEM_MESSAGE**（`priority=MESSAGE_PRIORITY_HIGH`）注入 `[swarm] new board message #12`。
- **park_guard**：`park_guard_hook.go` + `NewParkGuardStopHook`（3 个闭包）+ `parkGuardRenderInfo` + `last_park_blocked_seq`。语义（从 skill + 字段名可证）：成员即将结束 turn 时，若板上有未读且点到它的消息，阻止"空 park"并记录被阻塞的 seq，避免"读了却没回应就睡下"。
- `board_head` / 游标字段（实测 `members.json`）：`wait_since`、`last_read_seq`、`last_nudged_seq`、`last_park_blocked_seq`——**四个游标分别对应：睡到哪个 seq、读到哪、提醒到哪、被 guard 拦到哪**。
- `read_board{status:true}` 会给出 `parked on (mentions|anything) after #seq`、`read`、`last post`（`swarm_monitor/SKILL.md` 原文），即 A 把阻塞状态做成了**可观测的一等公民**。

**B 侧证据**
- 全仓无等待原语：`grep -rn 'swarm_wait\|read_board' src` 无实现命中。
- 成员的"等待"不是原语，而是 `computeMemberState` 的副作用：turn 结束 → agent `idle` → 显示 `waiting`（`service.ts:147-152`）。
- 唯一"续跑"路径：`postToBoard` 的 `sendMessage`（523）——即**必须有人先 @ 它**；以及 `add` 时把最近 12 条板贴塞进初始 prompt（`service.ts:393`、`861-905`）。
- 无 `lastReadSeq` 字段：`shared/types.ts:25-48` 名册记录里没有读游标，因此**"未读"无法表达**，UI 也没有未读分隔线。

**差距**
这是 **B 相对 A 最大的一处语义落差**，后果具体：
1. worker 无法"等到下一个与我相关的消息再继续"，只能结束 turn 并期望被正确 @——一旦协调者忘了 @，链路就静默断掉（A 用 monitor 检测 `[stall]`，B 连 stall 都没有）。
2. 协调者无法"睡到 #N 之后"，只能靠每 turn 注入的最近 8 条（`service.ts:751-773`）拼凑上下文。
3. 无 `park_guard`：worker 读完 @ 却没回应就结束 turn，B 不会补一次提醒（A 会 nudge 或记 `last_park_blocked_seq`）。
4. 无 `since` 语义 → 所有"增量"都退化成"窗口"，长会话必然丢信息。

**结论**：这是 §4 的头号改进项。技术上**不需要 Go hook**：DSH 的 tool `execute` 可以 `await` 一个 Promise，在 `postToBoard` 分发时 resolve 匹配的 waiter 即可模拟 park；代价是工具调用期间占用一个 turn（与 A 的"免费睡眠"不同，需在描述里说清）。

---

### 维度 6：工作区隔离（worktree/clone/fork vs inherit/share/branch）

**A 侧证据**
- 三模式：`members.json` 实测字段 `workspace_mode`（样本中全为 `inherit`，但 skill 给出 `share`/`branch` 完整语义）。
- Go 符号：`nativeswarm.workspacePath`、`(*manageSwarmTool).forkWorkspace`、`(*manageSwarmTool).forkWorkspace.func1`、`(*manageSwarmTool).removeForks`、`(*manageSwarmTool).shareNote`、`(*manageSwarmTool).cutNote`。
- skill 语义（可直接引用）：`share` = "each gets its own working copy of your repository"；`branch` = "a fully isolated clone"；`kill` 删除 workspace，"land the change first"；`forkWorkspace` 说明 fork 出来的 worker 也拿自己的 workspace。
- 未取证：share 的**起点**是否包含未提交改动。skill 只说"Where a share does not start from your working copy as it stands, the `swarm` tool's description says where it starts"（`native_swarm/SKILL.md:305-307`）——**具体行为未找到实证，标 未确认**。

**B 侧证据**
- `src/host/workspace.ts:57-100`：
  - `inherit` → 原样返回 `baseCwd`（65-67）；
  - `share` → `git worktree add -b swarm/<sess>/<name>-<hex> <targetRoot> HEAD`（86）；分支名 `swarm/<sessionSeg>/<workerName>-<suffix>`（81）；
  - `branch` → `git clone --local --no-hardlinks` + `checkout -b`（89-90）；
  - 非 git 仓库直接报错并提示用 `inherit`（70-74）；
  - **保留仓库子目录偏移**：`subPath = relative(repoRoot, baseCwd)`，`workspacePath = targetRoot + subPath`（76、93）——这点比"只会用 repo root"的实现更细。
- 清理：`workspace.ts:102-132`（`worktree remove --force` → `prune`，失败回落 `rm -rf`；`branch` 直接 `rm`）；落点 `service.ts:690-702`，且 `cleanedWorkspace` 恒为 true（不核查实际结果）。
- 失败回滚：`service.ts:414-424`（activation 失败即清理已 provision 的 workspace）。
- 目录：`~/.dsh/swarm-workspaces/<sess12>/<name>-<hex>`（`workspace.ts:51-55`，尊重 `DSH_HOME`）。

**差距**
- 三模式**同名同义**，B 是 A 的忠实移植，**这维度基本 done**。
- 差异点：(a) B 固定从 `HEAD` 起，脏工作区不会带过去（A 未确认，见上）；(b) B 无 fork 工作区的独立清理逻辑（fork 复用新 provision 的路径，kill 时按该路径清理，功能上够用）；(c) **B 无 orphan 清理**：宿主崩溃/强杀后 worktree 残留，下次启动不扫（A 侧是否有 sweep 未找到 → 未确认）；(d) `cleanedWorkspace` 未校验真实结果，UI/工具会误报"已清理"。

**结论**：可视为已对齐；只需在文档/描述里写明"share 从 HEAD 起，未提交改动不会带过去"，避免使用者误判。

---

### 维度 7：模型热切换与 fork 上下文

**A 侧证据**
- 配额是核心：`isLowQuota`、`quotaWarning`、`quotaWarningText`、`modelQuotas`、`quotasForModels`、`suggestedQuotaBuckets`、`suggestedModels`、`canUseAICredits`、`checkQuota`、`pauseOnQuota`、`sitOutForQuota`、`quota_pause.go`；skill：`models` 返回 live `quota_remaining`/`quota_resets`，`add`/`model` 拒绝配额耗尽的模型"unless AI credits are paying"。
- 双阶段状态：`members.json` 有 `desired_model` 与 `applied_model` 两个字段 + `phase`；Go 有 `recordAppliedModel`。
- 切换约束：**目标必须 `waiting`**（skill："Switching another worker only works when it is `waiting`"）；自身可切（`setModel`、`runOnModel`、`resumeSelfWhenIdle`/`resumeSelfWhenIdleAsync`、`calledSelfModelSwitch`、`selfModelSwitchNotice`）。
- fork：`resolveForkSource`、`forkSpec`、`forkStep`、`forkNotice`；skill 明确 fork 可用于**替换被 kill 的 worker 并保留其历史**（"replacing a killed worker whose history is worth keeping"）。

**B 侧证据**
- `src/host/service.ts:240-288` `listModels`：查 `ctx.llm.listProviders()/listModels()`，把当前模型补到首位，`!all && >20` 截断到 20 条。**无 quota 字段**（`SwarmModelOption` 见 `shared/types.ts:15-23`）。
- `switchModel`（550-644）：权限（572）→ 目标非 `working`（577-580）→ `subagents.selectModel`（595），否则回落 `agent.model.select`（597-604，0.2.2 兼容）→ 追加 `swarm/member-model` 事件 + system 板贴 + `sendMessage` 通知 worker 继续（622-640）。
- `fork`（`service.ts:330-355`）：要求 `fork` 目标**当前在内存**，否则 `Cannot fork from "x": that member is currently stopped (not loaded in memory).`（347）；fork 时 `spawnParent = forkAgent`，`backend = defaultForkProvider`（默认 `fork`）。
- `add` 的 model 默认继承调用者当前模型（`service.ts:322-325`）。

**差距**
| 能力 | A | B |
|---|---|---|
| 模型目录 | ✅ + live quota | ✅（无 quota） |
| 拒绝配额耗尽 | ✅ | ➖（DSH 无此概念，合理缺失） |
| 目标须 idle 才能切 | ✅ | ✅ |
| 切自己 | ✅（重启自身 turn 续跑） | ✅（发 system 消息续跑） |
| desired/applied 双阶段 + phase | ✅ | ❌ 单一 `model` |
| 从已停止/killed 成员 fork 历史 | ✅ | ❌ 报错 |

**结论**：B 的热切换可用且考虑了两代 DSH 的 API 差异（这点实现质量不错）；真正的缺口是 **fork 不能从已停止成员继续**——而 A 的最佳实践恰恰是"替换被 kill 的 worker 时 fork 它的历史"。这是"可观测的编排能力"差距，不是 API 限制（`fork` 后端理论上可按 sessionId 恢复）。

---

### 维度 8：UI 面板（hive.js/spanner board vs SwarmBoardTab 侧栏）

**A 侧证据**
- sidecar 独立进程（`sidecar.json`），UI 主体：`app.js` 3709 行、`hive.js` 1461 行、`gif.js` 543 行、`narrator_bootstrap.js` 197 行、`channels.mjs` 240 行、`main.mjs` 1629 行（HTTP + 文件读取），合计 ~8.6k 行 JS。
- 轮询常数（`app.js:15-19`）：`POLL_MS=1500`、`REMOTE_POLL_MS=5000`、`IDLE_POLL_MS=3000`、`HIDDEN_POLL_MS=60000`、`FEED_PAGE_SIZE=200`。
- 5 个 tab：Overview（narrator 沙箱 frame）/ Board / Members / Graph / Raw（由 flag `SWARM_OVERVIEW`、`SWARM_GRAPH_TAB`、`SWARM_RAW_TAB` 控制，见 `sidecar.json.env`）。
- 增量协议：`/api/swarm?...&etag=E&omitRaw=1&tail=N&since=H&known=K&rosterKey=R`，支持 `{unchanged:true,etag}`、`delta:true`、以及 `/api/swarm/messages?before=&fromSeq=` 分页。
- 交互：未读分隔线、`#seq` 引用点击跳到并高亮、搜索 + 海报/收件人过滤 + Follow、200 条窗口 + "Show earlier posts"、@mention 图（replay/play/pause/slider/speed、Export GIF via gif.js）、Raw tab（members.json/board.jsonl/view.json 原文 + copy）。
- `hive.js`：像素蜜蜂渲染 + 状态排序 `ORDER = {needs_you:0, working:1, waiting_on:2, parked:3}`（`hive.js:16`）。

**B 侧证据**
- `src/client/SwarmBoardTab.tsx`（463 行）：`setInterval(refresh, 1500)`（65-67，**全量 view 轮询，无 etag/delta**）；名册（状态点 + 模型 select + Stop + Kill + @ 按钮，341-365）；过滤 chips（`filterMember`，86-88、374-392）；板 feed（`#seq` + 时间 + `renderWithMentions`，22-29、397-413）；composer（@ chips + ⌘↵，415-455）。
- `src/client/SwarmPanel.tsx`（55 行）：会话面板紧凑卡（标题 + 容量 + 成员 chips + 最后一条）。
- `src/client/index.tsx:64-112`：右栏 tab + `⌘⇧M`。
- 样式：`src/client/styles.ts`（内联样式表），无主题 token 体系。

**差距**
A 的 UI 是产品级（~5.2k 行前端 + 1.6k 行 sidecar 后端），B 是最小可用（~0.7k 行 TSX）。**逐项**：
- 轮询：A 有 etag/delta/分页，B 每 1.5s 全量 JSON（板子大时是平方级开销）；
- 未读：A 有 `last_read_seq` 分隔线与计数，B 无（因维度 5 没游标）；
- 引用：A 的 `#seq` 可点跳 + 高亮，B 只当文本；
- 图/复盘/GIF：B 无；
- 搜索/分页/窗口化：B 无（一次渲染全部 `view.posts`）；
- 安全叙事：A 用沙箱 srcdoc + postMessage 白名单 + CSP；B 无外来 HTML，攻击面本就小（合理）。

**结论**：不必追 A 的图/GIF；**未读分隔线 + `#seq` 跳转 + 增量轮询**是性价比最高的三件（§4 改进 5）。

---

### 维度 9：旁白/监控（swarm_narrator / swarm_monitor vs 有无对应物）

**A 侧证据**
- `swarm_narrator/SKILL.md`（229 行）：narrator 是一个**普通 worker**，跟 skill 维护 `SWARM_DIR/view.json`（闭合枚举 schema：`headline/phase/attention/workstreams/milestones/risks/feedback_ack`）+ `view.html` + `prefs.md`；`SWARM_DIR = <appData>/brain/<conv>/swarm_view/`。
- `swarm_monitor/SKILL.md`（117 行）：monitor 用 `schedule{CronExpression:"*/3 * * * *", IsDaemon:true}` 定时 tick，`read_board{status:true}` 取"谁 parked/读到哪/最后发言"，判定 stall 后**只发一条** `@coordinator [stall] #N ...`；有 3 次上限、5 tick 静默退场、`@monitor resume` 重启。
- `swarm_pane/SKILL.md`（52 行）：coordinator 写 `plan.json`（goal/tasks/threads）+ 让 worker 用 `Screenshot: <path> | <说明>` 标记截图时间线。
- UI 侧：`main.mjs` 的 `narratorState`（absent/killed/paused/waiting/working）、`systemAttention`（error/quota/stuck）、stale badge 判定（README 详述）。
- 二进制：`The monitor is not supported in this build`、`native swarm: not pausing`——说明这些能力是**构建期可裁剪**的。

**B 侧证据**
- 无 narrator/monitor/plan.json：`grep -rniE 'channel|narrator|monitor' src` 只命中措辞，无实现。
- 最接近的三个替代物：
  1. **动态系统提示注入**：`service.ts:727-773` 每 turn 给成员一段 `## Active Swarm / Roster / Board Rules / Recent Board Activity`；
  2. **自动镜像**：`service.ts:907-967` 监听 `subagent/end`，worker 没显式 `swarm_post` 就把终稿镜像上板，并按 `@mention` 唤醒上级（`postedInCurrentTurn` 防重复，`service.ts:78、106、484、908`）；
  3. **紧凑面板**：`SwarmPanel.tsx` 显示标题/容量/成员/最后一条。

**差距**
A 用"两个额外 LLM 成员"换取"用户视角的叙事 + 停滞检测"；B 用"结构化投影 + 自动镜像"覆盖了同样问题里更便宜的一半（"结果不会丢"），但没有 (a) 停滞检测，(b) 面向用户的摘要视图。

**结论**：**不建议 B 补 narrator**（成本 = 一个常驻 worker + 一套 view schema + 沙箱渲染，收益主要是观感）。**monitor 的廉价版值得做**：在 `swarm` 的 `status` 返回里加一行 stall 提示（全员 `waiting` 且板 head 未动 + 无在跑成员），10 行代码拿到 A 最有运维价值的那条信号。

---

### 维度 10：生命周期与回收（kill/清理/孤儿 helper）

**A 侧证据**
- 组寻址与跨机：`killTargetNames`、`killRemote`、`removeForks`（fork 链清理）、`remoteKillNote`/`remoteKillRenderInfo`。
- 容量预检：`preflightCapRoster`、`CheckLiveWorkerCap`、`NewManageSwarmToolWithMaxLiveWorkers`、`capNote`。
- 双阶段状态：`desired_state`（`RUNNING`/`KILLED`）+ `phase`（`SWARM_MEMBER_PHASE_{STARTING,RUNNING,KILLED,FAILED}`）+ `applied_model`。
- 名字不可复用（skill 原文）："Killed names cannot be reused, so if the user wants a killed narrator back, add `narrator-2`"。
- kill 不连带杀 helper（skill）："when you kill a worker, which does not kill the helpers it added, so kill any it leaves behind"。
- 配额坐等：`pauseOnQuota`、`sitOutForQuota`、`resumeSelfWhenIdle`。
- 限流：`board/ratelimit.go`、`(*RateLimiter).Allow`。

**B 侧证据**
- `killWorker`（`service.ts:646-712`）：拒杀 coordinator（650-652）→ 权限"coordinator 或自己 spawn 的"（666-670）→ `subagents.interrupt` + `activation.dispose()`（674-686）→ workspace 清理（688-702）→ `swarm/member-killed` 墓碑 + system 板贴（704-715）。
- 不连带杀 helper：与 A 一致（`tests/service.test.ts` 覆盖）。
- **名字可复用**：`service.ts:318` 只拦 `!m.killed`，所以 kill 后可以再用同名 `add`——**与 A 相反**。
- 容量：`add` 前检查 `liveWorkers.length + names.length > maxLiveWorkers`（310-315），默认 10（`service.ts:86`）。
- 失败回滚：`service.ts:414-424`。
- 缺：orphan worktree 扫描、per-member 板级限流、`desired/applied` 双阶段、崩溃恢复后对"墓碑 vs 实际进程"的对账。

**差距**
- B 的回收是"同步 + 尽力而为"：`dispose()` 与 `git worktree remove` 都 catch 掉异常，`cleanedWorkspace` 恒 true（`service.ts:703`），失败对调用方不可见。
- 名字复用策略与 A 相反：B 允许复用（实现简单，但对"board 历史归属"是隐患：板上出现两个同名作者）；A 禁止（保证 `#seq` 语义唯一）。
- 无限流：一个死循环 worker 可以把板刷满（每条 `swarm_post` 都触发投影 append + 通知），A 有 `ratelimit.go`。
- 无 desired/applied：UI 无法表达"正在切换/正在启动"。

**结论**：B 的核心回收路径是对的（interrupt → dispose → workspace → 墓碑 → 公告），缺的是**运维层**：orphan 清扫、限流、失败可见性。

---

## 3. B 侧做对了的地方（避免"只讲差距"）

1. **两代 DSH API 兼容**：`subagents.selectModel` 不存在时回落到 `agent.model.select`（`service.ts:591-604`），并有专门测试（`tests/service.test.ts:354` "supports DSH 0.2.2-rc.x fallback model switching"）。
2. **代码块剥离**：`shared/names.ts:60-77` 在提取 `@mention` 前剥掉 fenced/inline code，避免 `@decorator`、`user@host` 误唤醒——比 A 的 `mentions.go` 更保守。
3. **子目录偏移**：`workspace.ts:76、93` 让 worktree 的工作目录落在原仓库的相对子目录，而不是 repo root。
4. **自动镜像 + 防重复**：`handleSubagentEnd` + `postedInCurrentTurn`（`service.ts:78、106、484、907-916`）保证"忘了发板也不会丢结果"。
5. **可测性**：`tests/` 覆盖命名/投影/workspace/端到端（403 行 service 测试含完整生命周期），A 侧只能靠二进制反推（`swarm_board_golden_test.go` 是闭源的）。

---

## 4. B 侧值得补的 3~5 个高价值改进（按投入产出排序）

> 每条的"落点"都指到文件/函数；标注了量级（行）与对应 A 侧能力。

### ① `swarm_wait` + 读游标（最高 ROI，~150 行）
**缺口**：B 没有阻塞原语与未读概念（维度 5），导致"等下一个相关消息"只能靠碰运气被 @。
**落点**：
- `src/shared/types.ts`：`SwarmMemberRecord` 增 `lastReadSeq`、`lastNudgedSeq`；`SwarmHttpActionRequest` 无需改（工具层调用）。
- `src/host/projection.ts`：新增事件 `swarm/member-read`，`applySwarmEvent` 内更新游标（幂等：取 max）。
- `src/host/service.ts`：新增 `waitForBoard(caller, { since, mentionsOnly, signal })` —— 一个 `Promise` 注册表（`Map<sessionId, Waiter[]>`）；`postToBoard` 在追加板贴后，按 `extractMentions`/`@all`/`since < seq` 条件 resolve 匹配的 waiter；`signal` abort 时清理。
- `src/host/tools.ts`：注册 `swarm_wait{since, mentions_only}`，`execute` 里 `await` 上述 Promise（描述里写明"占用当前 turn，直到被点名或 `@all`"）。
**对应 A**：`swarm_wait` + `wait_check_hook` + `board_head`。**收益**：消掉"每 turn 注入最近 8 条"的补丁，worker 能按 `#seq` 精确续跑；协调者不再需要盲等。

### ② 前缀/组寻址 + kill 组寻址（~30 行，纯正确性）
**缺口**：`add{n:3}` 会生成 `parser-1..3`，但 `extractMentions` 只认确切名字（`shared/names.ts:94`），`@parser` 叫不醒任何副本；`kill` 也必须逐个点名。
**落点**：`src/shared/names.ts` 的 `extractMentions`/`resolveDispatchTargets` 增加 `<prefix>-<digits>` 回退（对齐 `channels.mjs:29-44` 的 `named()`）；`src/host/service.ts:killWorker` 支持组名展开（复用 `expandRosterNames` 的反向匹配）。
**对应 A**：`board/mentions.go` 的 `named()` 前缀规则 + `killTargetNames`。

### ③ 未读补偿 / park guard 轻量版（~60 行）
**缺口**：worker 读完 @ 却没回应就结束 turn，B 静默（维度 4/5）。
**落点**：`src/host/service.ts:handleSubagentEnd`（907）在自动镜像之后、结束前，检查该成员 `lastReadSeq < head` 且存在命中它的 mention；若是，则补发一次 `sendMessage`（内容：`[Swarm Board] #N 仍在等你回应`），并把 `lastNudgedSeq` 记入投影防重复（依赖 ① 的游标）。
**对应 A**：`boardLagNudge`、`NewParkGuardStopHook`、`last_park_blocked_seq`。

### ④ 板历史不再在投影里裁剪（~10 行，纯修复）
**缺口**：`projection.ts:152-154` 把状态里的 `posts` 裁到 300，早期 `#seq` 永久不可回读（维度 3）。
**落点**：`src/host/projection.ts` 的 `SWARM_EVENT_POST` 分支保留全量；把裁剪移到 `createSwarmProjectionDefinition().wire.view` 与 `service.getView`（输出层 `slice(-maxBoardPosts)`），并给 `swarm` 工具加 `since` 参数以便按需取更早的段落。
**对应 A**：`board.jsonl` append-only + `/api/swarm/messages?before=` 分页。**收益**：修掉"板子会失忆"这个破坏协议的 bug，成本最小。

### ⑤ UI：未读分隔线 + `#seq` 引用跳转 + 增量轮询（~200 行）
**缺口**：B 每 1.5s 全量拉取并全量渲染（`SwarmBoardTab.tsx:65-67`、397-413），无未读、无引用跳转。
**落点**：
- `src/host/routes.ts`：`GET /api/swarm.state` 增加 `head`/`etag`，接受 `since`/`known`，变化时才回 `posts` 增量；
- `src/client/SwarmBoardTab.tsx`：按 `lastReadSeq` 插 `New` 分隔线；把 `#<seq>` 渲染为可点击 pill（`scrollIntoView` + 短暂高亮）；`visiblePosts` 按窗口挂载（如 200 条）+ "Show earlier"。
**对应 A**：`swarm-unread-divider`、`#seq` pill、`tail=N`/delta 协议。

> 备选（第 6 条，不计入 Top 5）：`postToBoard` 加 per-member 限流（令牌桶，~20 行），对应 A 的 `board/ratelimit.go`；以及 `killWorker` 的 `cleanedWorkspace` 改为真实校验结果（~5 行）。

---

## 5. 不建议追平的部分（明确取舍）

| A 侧能力 | 不追的理由 |
|---|---|
| Channels（创建/订阅/归档/`@#`/topic 过滤） | 只在 >8 worker 或 ≥2 独立工作面时有用（A 自己的 skill 也警告"channel per worker is no channels"）；B 的 10 worker 上限下 ROI 低，且会显著抬高 `postToBoard` 与 UI 复杂度。 |
| Narrator（view.json/view.html + 沙箱 frame） | 需要一个常驻 LLM 成员 + 闭合 schema + 沙箱渲染 + 白名单导航，成本最高、收益偏观感；B 的 `SwarmPanel` + 自动镜像已覆盖"结果可见"。 |
| @mention 图 + replay + GIF 导出 | 纯展示；`gif.js` 依赖 + 500 行渲染逻辑，对 DSH 侧栏尺寸不划算。 |
| 跨机 swarm（`join`/`remote_board.json`/`killRemote`） | DSH 单机运行时没有对等物；要实现等价能力得先有跨机 agent 传输层。 |
| 模型配额感知（quota_remaining/quota_resets） | DSH 的 provider 抽象里没有配额信息（`DshLlmRuntime` 只有 listProviders/listModels），属平台能力缺口，不是插件能补的。 |

---

## 6. 未取证 / 存疑项（诚实清单）

0. **（已核实，2026-12-07）A 的板子是否裁剪**：原推断「永不裁剪」已升级为**在观察范围内确证**——两个真实 swarm 的 `board.jsonl` 均 seq 1..N 连续、无空行/断层/轮转标记，且无 trim/compact 类字符串；但本机无 >300 条样本，"无容量上限"不作断言。详见维度 3 的「append-only 核实记录」。
1. **A 的 `share` 起点**是否包含未提交改动：skill 只说"工具描述里会说明"，二进制未取到明文 → **未确认**。B 固定 `HEAD`（`workspace.ts:86`）。
2. **A 是否清扫崩溃残留的 worktree**：未找到 sweep 相关字符串 → **未确认**；B 明确没有。
3. **A 的 `channel` action 是否在所有构建中暴露**：skill 用"当工具提供 `channel` action 时"的条件语气，且样本会话（4 成员）未使用 → 【推断】默认构建可能按 flag 裁剪；`The monitor is not supported in this build` 证明存在构建期裁剪。
4. **A 的 `swarm_wait` 是否有超时**：返回串只描述"等到被点名或 @all"，未见 timeout 相关字符串 → 未确认。
5. **B 的 `sendMessage` 对 `stopped` 成员是否真能唤起**：`service.ts:523` 依赖 DSH 运行时语义，本仓测试用 mock（`tests/service.test.ts`），未在真实 Desktop 验证 → 【推断】可唤起，但建议实测。

---

## 7. 一句话总结

**A 侧把 swarm 做成了 Language Server 内的一等公民（四个工具 + 四个游标 + park/wake 引擎 + 通道），B 侧用 DSH 插件 API 复刻了其中"编排与管理"的部分，并诚实地用"提示注入 + 自动镜像"补上了没有 hook 的空档；两者最大的可补齐差距不是功能数量，而是 `swarm_wait` 这条阻塞原语——补上它，B 的协作语义就能从"尽力推送"升级到"A 式门铃"。**
