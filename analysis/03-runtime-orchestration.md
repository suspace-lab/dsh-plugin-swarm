# 03 — Antigravity native swarm：运行时编排语义（Go 侧 language_server）

> 分析对象：`/Applications/Antigravity.app/Contents/Resources/bin/language_server`（Go，201 MB，含 pclntab 符号与源文件路径）
> 方法：`strings -a` 全量落地后按关键词分桶；**只用可复现命令 + 命中串**作证据；无法取证的单列 §11。
> 标注约定：**【确证】**=二进制/磁盘文件里直接读到；**【推断】**=由符号名 + 字段 + 提示词语义推出，未直接读到实现。

---

## 0. 证据基线与可复现命令

### 0.1 主证据：二进制字符串

```bash
mkdir -p /tmp/swarm-runtime
strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server > /tmp/swarm-runtime/ls_strings.txt
wc -l /tmp/swarm-runtime/ls_strings.txt      # 1,044,987 行
```

后续所有「命中串」均可用下列形式复现（`<PAT>` 换成正文里给出的字面量）：

```bash
grep -n '<PAT>' /tmp/swarm-runtime/ls_strings.txt | head
# 取上下文（比 grep -oE '.{0,N}PAT' 快约 1000×，单次 ~0.25s）
perl -e 'while(<>){ while(/<PAT>/g){ my $s=pos($_)-length($&)-120; $s=0 if $s<0;
  print substr($_,$s,length($&)+240),"\n"; } }' /tmp/swarm-runtime/ls_strings.txt | sort -u
```

### 0.2 **最强结构证据：pclntab 保留了 Go 源文件路径**

Go 二进制把编译期源文件路径留在 pclntab 里，等于直接给出**模块划分**：

```bash
strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server \
  | grep -oaE 'third_party/jetski/cortex/core/native_swarm/[A-Za-z0-9_/]*\.go' | sort -u | wc -l
# → 33
```

**【确证】** 恰好 **33** 个文件（= 下表全部行相加；去重后用 `| sort -u | wc -l` 复核；`grep -o` 不去重会重复计数），包路径为 `google3/third_party/jetski/cortex/core/native_swarm/nativeswarm`：

| 层 | 文件 |
|---|---|
| 顶层工具 | `manage_swarm.go` `post_message.go` `read_board.go` `wait.go` `status.go` `models.go` `join.go` |
| 顶层机制 | `channels.go` `channel_action.go` `spec.go` `swarmid.go` `prompt_worker.go` `quota_pause.go` `registry.go` |
| **生命周期钩子** | `head_hook.go` `wait_check_hook.go` `park_guard_hook.go` |
| 板存储 | `board/store.go` `board/feed.go` `board/members.go` `board/channels.go` `board/channel_mentions.go` `board/mentions.go` `board/validate.go` `board/ratelimit.go` |
| 落盘实现 | `board/filestore/filestore.go` `board/filestore/members_file.go` |
| 注册/可达性 | `registry/registry.go` `registry/hooks.go` `registry/join.go` `registry/unreachable.go` |
| **唤醒引擎** | `wake/engine.go` `wake/wake.go` |

旁证（同法可得，**包外**）：`cortex/core/components/config/native_swarm.go`（特性开关宿主）——所以口径是「33 = 包内，34 = 33 + 1 个包外配置门」。
**方法学提示**：源文件路径 > 符号名 > 字符串出现，是本任务里信噪比最高的证据层级。

### 0.3 次证据：真实运行态文件

| 文件 | 用途 |
|---|---|
| `~/.gemini/antigravity/brain/<conv>/.system_generated/swarm/swarm.json` | 板锚点 |
| `.../swarm/members.json` | 名册（14 字段） |
| `.../swarm/board.jsonl` | 消息流（append-only NDJSON） |
| `~/.gemini/config/config.json` | `plugins.swarm.enabled`、`sidecars["swarm/swarm_board"]` |
| `~/.gemini/antigravity/builtin/skills/native_swarm/SKILL.md` | 375 行协调者作业指导书 |

实测样本：`brain/32c97120-09ca-4b8a-a33c-392118cf16a8`（5 成员、44 条板消息）、`brain/77dc0601-...`（10 成员）。

---

## 1. 数据模型

### 1.1 板锚点 `swarm.json`【确证】

`brain/32c97120-.../.system_generated/swarm/swarm.json:1`

```json
{"version":1,"backend":"local","swarm_id":"32c97120-09ca-4b8a-a33c-392118cf16a8","created_at":"2026-11-29T06:00:42Z"}
```

- `swarm_id` **就是 coordinator 会话 id** —— 即「一个会话一个 swarm」，板挂在协调者会话下。
- `backend ∈ {auto, spanner, local}`：`grep 'backend must be auto, spanner or local, got %q'` **【确证】**
- `version` 用于 schema 迁移（`nativeswarm.spec.go`）。

**后端选择的完整证据链【确证】**（`swarm` 工具显式参数 → 特性开关 → 建板错误串 → 落盘字段）：

```
swarm{action:"add", backend:"auto"|"spanner"|"local"}     ← 工具参数（skill 未提，属隐藏能力）
backend must be auto, spanner or local, got %q            ← 取值校验
native-swarm-spanner-board                                ← 特性开关（config/native_swarm.go）
nativeswarm.{SpannerSupported, SpannerWanted, chooseBackend}
nativeswarm.{maybeStartSpannerWarmup, forceStartSpannerWarmup, waitSpannerWarmup, waitSpannerReady}
open local swarm board: %w  /  open spanner swarm board: %w        ← 两条平行的开板路径
create swarm directory: %w  /  cannot create the board in Spanner: %w
cannot create the board in Spanner: %s: %w                ← 带原因的变体
board storage unavailable                                 ← 两后端共用失败码
cannot join: the Spanner board is not ready: %s: %w
```
→ `swarm.json` 的 `backend` 字段就是这条链的**落盘终点**。`chooseBackend` + `SpannerSupported/SpannerWanted` 说明 `auto` 是**能力探测**：有 Spanner 且开关开则用 Spanner，否则回落 `local`。`waitSpannerReady`/`waitSpannerWarmup` 表明 Spanner 板有**冷启动延迟**，因此 `join` 需要「未就绪」这一独立错误分支。

### 1.2 名册 `members.json`【确证】

`brain/32c97120-.../.system_generated/swarm/members.json:4-19` 实测 14 个字段：

```json
{"title":"Rust subcrates and >100KB module split",
 "members":{"coordinator":{
   "conversation_id":"32c97120-09ca-4b8a-a33c-392118cf16a8",
   "role":"coordinator","desired_state":"RUNNING","desired_model":"gemini-4-hydrogen-high",
   "applied_model":"gemini-4-hydrogen-high","workspace_mode":"inherit","phase":"RUNNING",
   "wake_mode":"mentions","wait_since":44,"last_read_seq":44,"last_nudged_seq":44,
   "last_park_blocked_seq":0,"killed":false,"model":"gemini-4-hydrogen-high"}}}
```

字段语义（结合 §10 的枚举与钩子文件）：

| 字段 | 语义 | 证据 |
|---|---|---|
| `conversation_id` | 该成员**自己的会话 id**（worker 是 coordinator 的子会话） | members.json + coordinator 已证的 `subagentSpec` |
| `role` | `coordinator` / `worker` | `SWARM_MEMBER_ROLE_*` |
| **`desired_state`** | **期望态**（`RUNNING` / `KILLED`），声明式 | members.json:7,39 |
| `phase` | **实际态**，`SWARM_MEMBER_PHASE_*` 枚举 | members.json:11 |
| `desired_model` / `applied_model` | 期望模型 / 已生效模型（异步切换的两端） | `nativeswarm.recordAppliedModel`、`switched worker %q to %s but failed to record it on the roster: %w` |
| `model` | 当前展示用模型 | `m.model \|\| m.applied_model \|\| m.desired_model`（sidecar） |
| `workspace_mode` | `inherit` / `share` / `branch` | members.json:10；`workspace:"share"` 提示词 |
| `wake_mode` | `mentions` / `anything` / `working` | `SWARM_WAKE_MODE_*` |
| **`wait_since`** | 停放时刻的板 seq（停在哪条之后） | sidecar `wakeFrom = max(wait_since, lastPost.seq)` |
| **`last_read_seq`** | 已读游标 | `read_board{since}` 去重 |
| **`last_nudged_seq`** | 上次「催读」到的 seq（防重复催） | `nativeswarm.boardLagNudge`、`last_nudged_seq` 3 处 |
| **`last_park_blocked_seq`** | 上次**被 park guard 拦住**时的 seq | `park_guard_hook.go` + 该字段 |
| `killed` | 墓碑位（`kill` 永久，名字不可复用） | SKILL.md:98,328 |

> **关键**：`desired_state` 与 `phase` **分离**是整套状态机的骨架 —— 所有操作先写 `desired_*`，再由引擎收敛到 `phase`/`applied_*`。这解释了为什么 `failed to start worker %q` / `failed to switch %q to %s` 是两类独立错误。

### 1.3 消息流 `board.jsonl`【确证】

`brain/32c97120-.../.system_generated/swarm/board.jsonl`：
- 44 行，`seq` **从 1 连续到 44，无断层、无轮转标记**；
- 每行固定 6 键：`{seq, agent, text, time, kind, request_id}`；
- `kind` 只在 4 条启动 brief 上出现（`"kind":"brief"`），其余行省略 —— 即 **`kind` 缺省 = `post`**，与 `SWARM_MESSAGE_KIND_{BRIEF,POST,CONTROL}` 三值一致；
- `channel` 字段**全缺省** —— 单频道 swarm 不写 channel 键（默认 `main`）；
- `time` 为 LS 本地时间字符串 `YYYY-MM-DD HH:MM:SS`（sidecar 注释：`// Board times are "YYYY-MM-DD HH:MM:SS" in the LS's local time`）。

---

## 2. 完整生命周期状态机

### 2.1 四态语义（模型可见）【确证】SKILL.md:142-151

```
- `waiting`: asleep on the board, costing nothing until somebody posts. It will
  not stir for anything that does not name it, so it is to hand work to by name
- `working`: somewhere in a turn — thinking, running a tool, waiting on the model.
  Post to it and it will see the post when it finishes, but do not expect a reply now.
- `stopped`: not loaded, e.g. after a restart. A post naming it revives it
- `killed`:  gone for good.
```

**【确证】这四个是「派生视图」，不是名册字段**。名册里只有 `phase` + `wake_mode` + `killed`；
sidecar 的 `statusOf()`（main.mjs，二进制内嵌）给出派生规则：

```js
// A member's state, as `manage_swarm status` reports it (board.StateOf):
// waiting when its own run has stopped, working when it is mid-turn. The
// roster's wake_mode is not the state: a member parked by swarm_wait and then
// woken by something other than a board post (a background task, a subagent,
// the user) is working while wake_mode still says `mentions`; and a member a
// post has rung (wake_mode `working`) is still waiting until its run resumes.
function statusOf(m, tr) {
  if (m.killed) return 'killed';
  if (typeof tr?.idle === 'boolean') return tr.idle ? 'waiting' : 'working';
  if (m.wake_mode === 'mentions' || m.wake_mode === 'anything') return 'waiting';
  return 'working';
}
```

**工程含义**：`waiting`/`working` 的判据是**会话 transcript 的 idle 位**，不是名册。名册的 `wake_mode` 只是**兜底启发式**。`stopped` 由 Go 侧 `nativeswarm.memberState` 判定「run 是否被加载」。

### 2.2 `phase` 枚举【确证】

`grep -n 'SWARM_MEMBER_PHASE_' ls_strings.txt` → 第 213969-213973 行**逐行独立**（Go 枚举名表）：

```
SWARM_MEMBER_PHASE_UNSPECIFIED
SWARM_MEMBER_PHASE_STARTING
SWARM_MEMBER_PHASE_RUNNING
SWARM_MEMBER_PHASE_FAILED
SWARM_MEMBER_PHASE_KILLED
```

注意 brief 里只列了 `{RUNNING,FAILED,KILLED}`，实测还有 **`STARTING`** —— 即 `add` 之后有一个**启动中**窗口，对应 `failed to start worker %q: %w` 的失败面。

### 2.3 状态机（含失败分支）

```
                    swarm{action:"add"}
                            │
      ┌─────────────────────┴─────────────────────┐
      │ 前置校验（全部有错误串佐证）                │
      │ • brief 必填   : "brief is required: a worker starts fresh and does nothing without one"
      │ • 名字唯一     : "name already used in this swarm"
      │ • 名字保留     : "whole member name reserved" / "channel name %q is reserved" / "^[a-zA-Z0-9_-]{1,64}$"
      │ • 名字长度     : "%w: member name %q is longer than %d"
      │ • 存活上限     : "%w: cannot add %d worker(s): swarm already has %d live worker(s) (limit %d); kill a finished worker to free a slot"
      │ • 非自身会话   : "swarm %s is this conversation's own; add a worker to start it instead"
      │ • 协调者身份   : "no swarm yet; only the coordinator can start one"
      └─────────────────────┬─────────────────────┘
                            │ 写 desired_state=RUNNING, phase=STARTING
                            ▼
   ┌──────────────► STARTING ───(启动失败)──► FAILED
   │                  │  spawn 子会话(subagentSpec{typeName:"worker"}) + 注入 brief 为首条消息
   │                  │  失败串: "failed to start worker %q: %w"
   │                  ▼
   │              RUNNING ────(一轮结束/空转)────► waiting  ←── swarm_wait{since} 停放
   │                  │                       ▲
   │                  │   @mention / @all     │  ring 成功 → 唤醒
   │                  └───────────────────────┘
   │                  │
   │                  ├──(模型切换) setModel → desired_model ≠ applied_model
   │                  │      失败: "failed to switch %q to %s: %w"
   │                  ├──(配额耗尽) quota_pause → sitOutForQuota
   │                  │      "native swarm: %s ran out of quota; it sits out until the swarm moves past #%d"
   │                  └──(服务重启) RUNNING → stopped   (run 不再加载)
   │
   └── kill(desired_state=KILLED, killed=true, phase=KILLED) ──► KILLED（终态，名字不可复用）
            失败: "no agent manager is available to kill a worker"
                  "failed to kill the orphaned worker conversation %s: %w"
                  "native swarm: failed to mark unconfirmed workers %v killed: %v"
```

**独立分支（kill 只写期望态）**：`desired_state:"KILLED"` 与 `phase:"KILLED"` 同时落盘，说明 kill 是**声明式墓碑**：写 `killed=true` 后，引擎负责回收会话；`failed to kill the orphaned worker conversation` 表明回收是**异步、可失败**的（会话成为 orphan）。

**`stop` 不是 `kill`**：`stopped` 只需一次 `@name` 提及即可复活（`A post naming it revives it`），零成本；`kill` 永久。**这就是为什么 `wait` 是默认停放手段而 `kill` 只用于收尾**。

**被 kill 之后仍有能力边界【确证】**：`you were killed and cannot add workers: %w` —— 墓碑态成员**无法再 add**，但仍可能被唤醒（`killed` 与 `stopped` 的权限残留不同）。这条串是「kill 之后行为退化」的唯一直接证据，也说明 `killed` 判定被接入了 `add` 的**前置校验**（与 §3.1 三道闸门并列的第四道）。

---

## 3. 名册与角色：coordinator / worker / helper 的权限差异

### 3.1 三道权限闸门（全部【确证】错误串）

| 闸门 | 错误串 | 触发 |
|---|---|---|
| 成员资格 | `not a member of this swarm` | 非本 swarm 成员操作板 |
| 协调者专属 | `%w: %q is not the coordinator`<br>`no swarm yet; only the coordinator can start one`<br>`swarm %s is this conversation's own; add a worker to start it instead` | 非 coordinator 调 `title` / 首次建板 / 对协调者会话本身 `add` |
| **归属（who added whom）** | `%w: %q was not added by %q`<br>`you may %s only the workers you added, not %s; ask @%s on the board`<br>`you cannot %s @%s; you may %s only the workers you added` | worker 试图 kill/model 非自己添加的成员 |

`%q was not added by %q` 以 `%w: ` 前缀出现（`grep '%w: %q was not added by %q'`），说明它是**被包装后抛给模型**的底层错误；模型实际看到的是后两条更友好的变体（`may %s` 的 `%s` 填 `kill`/`model`）。

### 3.1.1 协调者不可被 kill：硬保护 + 提示性保护

**【确证】** 三条串，恰好对应三个层次：

```
only the coordinator may do this                                  ← 通用闸门（title/首次建板等）
the coordinator is this conversation and cannot be killed         ← kill 的硬拒绝
@%s is the coordinator and cannot be killed, %d stopped (a post naming one revives it)
                                                                  ← kill 的「部分成功」结果消息
```

- 第三条最有信息量：它是 **kill 的返回值模板**，把「未受影响」的成员数一并汇报 —— 说明 `kill` 支持**批量目标**（`killTargetNames`），且**部分成功也返回正常结果**而非错误。
- 符号 `nativeswarm.(*manageSwarmTool).refuseCoordinatorTarget` 证明该拒绝是**在参数解析阶段**做的（早于执行），而不是事后检查。
- 与之互锁的语义：`killed names cannot be reused`（SKILL.md:98）⇒ 协调者若可被 kill，整个 swarm 的 `swarm_id`（= 协调者会话 id）将无法重建 —— 这是「不可 kill」的**结构性理由**，不是礼貌性约束。

### 3.2 权限矩阵【确证】SKILL.md:344-352 + 上述错误串

| 动作 | coordinator | worker | helper（worker 添加的 worker） |
|---|---|---|---|
| `add` 新成员 | ✅ 任意 | ✅ **只能加 helper** | ✅ 仅限？未取证（推断：同 worker） |
| `kill` | ✅ 任意 worker | ⚠️ **只能 kill 自己加的 helper** | 仅自己加的 |
| `model` 切换 | ✅ 自己 + 任意 worker | ⚠️ **自己 + 自己加的 helper** | 仅自己/自己加的 |
| `title` | ✅ **独占** | ❌ | ❌ |
| `channel op` | ✅ 任意成员 | ✅ 自己 + 自己 helper（`worker may move itself and its own helpers`） | 同 worker |
| `join` | ✅ | ✅（`/swarm join`） | — |

SKILL.md:352-356 原文：
```
- **Workers can add workers, and kill or switch the model of their own.** A
  worker may `swarm{action:"add"}` helpers for its own piece ... A worker may
  `kill` only the helpers it added, and `model` itself or the helpers it added;
  you can `kill` any worker and `model` yourself or any worker, and `title` is yours alone.
```

**「helper 不随父死」**（SKILL.md:363-364）：`you kill a worker, which does not kill the helpers it added, so kill any it leaves behind` —— 层级只是**责任归属**，不是级联生命周期。

### 3.3 角色 vs 行为角色

- `role` 只有两值：`coordinator` / `worker`（`SWARM_MEMBER_ROLE_{UNSPECIFIED,COORDINATOR,WORKER}`）。
- `narrator` / `monitor` **不是角色枚举**，只是**命名约定** + skill 存在性：
  - `^(narrator|monitor)(?:-\d+)?$`（**确证**，二进制内嵌正则）
  - `narratorRank()`：`"narrator"→1, "narrator-<N>"→N`
  - coordinator 侧规则：**只有 `swarm_narrator` skill 出现在自己 skill 列表里才允许加 narrator**（SKILL.md:127-130），monitor 同理（SKILL.md:137-139）。这是**能力发现驱动的可选角色**，不是硬编码。

---

## 4. 唤醒机制（wake engine）

### 4.1 三种 wake_mode【确证】

```
SWARM_WAKE_MODE_UNSPECIFIED / MENTIONS / ANYTHING / WORKING
```
- `mentions`（默认）：只被 `@自己的名字` / `@自己的前缀`（编号组）/ `@all`（/`@#channel`）唤醒。
- `anything`：本人所在频道 + `main` 的任何新帖都唤醒（工具参数 `mentions_only:false` 的落点）。
- **`working`**：**不是模型可选值，是内部态** ——「已被点名、但 run 还没恢复」。SKILL/注释：`a member a post has rung (wake_mode 'working') is still waiting until its run resumes`。实测 5 个被 kill 的 worker 全部停在 `wake_mode:"working"`（members.json:44,60,76）。

> 这是整套设计里最容易被误读的一点：**`working` 是「门铃已响」的证据，不是「正在干活」**。真正的「正在干活」要看 transcript idle 位。

### 4.2 门铃（doorbell）语义

**【确证】** 命名学 + 提示词 + 诊断日志三处对齐：

- 提示词：`@name is a wakeup doorbell, never a CC. Every @mention wakes that agent and costs it a turn.`（SKILL.md:286 起；另一处 `- @name is a wakeup doorbell, never a CC.`）
- 代码符号：`nativeswarm.(*swarmEngine).ring`（**ring = 按门铃**）、`nativeswarm.(*swarmEngine).idle`
- 遥测键：`*wake.doorbell`、`*[]wake.doorbell`
- **失败诊断**（最有价值的一条）：
  ```
  native swarm: swarm %s: #%d by %q mentions parked member %q
  (wake=%s, wait_since=%d, last_read=%d) but rings no doorbell
  ```
  这条日志**同时打印了判定唤醒所需的全部四个变量**，等于把 `ring()` 的判据写在了明面上：
  `swarm_id, seq, 作者, 被点名者, wake_mode, wait_since, last_read_seq`。

**推论（【推断】，依据充分）**：`ring()` 的判定是
```
should_wake = (被 @ 命中 or @all)
        and  (wait_since < seq)          # 停放之后的新消息
        and  (last_read_seq < seq)       # 还没读过
        and  member.state != working     # 不在回合内（working 由 idle 位决定）
```
若 `mentions` 命中但 `ring` 没触发，就落上面那条日志 —— 说明**「被点名」是必要不充分条件**，还要过游标与 idle 两道闸。

### 4.3 `undelivered` 标记：消息补偿投放【确证】

`strings` 里一组完整生命周期串（同一条字符串行内连续出现）：

```
creating undelivered directory
writing undelivered marker
removing undelivered marker %s
deleting undelivered marker %s
failed to get item path for %s
```

配套：
```
failed to list undelivered messages: %w
failed to get undelivered directory
message file for %s (recipient %s) is missing; dropping its undelivered marker
reading undelivered directory
Number of undelivered maps, pending:
```
以及消费端（**关键**）：
```
MessageContinueCheck: failed to check for undelivered messages: %w
MessageContinueCheck: undelivered messages found, continuing execution
```
符号：`google3/third_party/jetski/cortex/core/posthooks/posthooks.NewMessageContinueCheckHook`
（另有 `cortex/executors/posthooks/posthooks.NewMessageContinueCheck`）

**机制（【确证】串 + 符号；【推断】时序）**：
1. `post_message` 写板成功后，若目标成员**不在可唤醒态**（`working` / `stopped` / 通道外），写一个 **undelivered marker** 到 `undelivered/` 目录（按 recipient 分文件）。
2. 每次 agent **回合结束**时，`NewMessageContinueCheckHook`（posthook）扫 `undelivered/`；发现本条目的未投递消息 → **强制继续下一轮**（`continuing execution`），从而把消息补齐。
3. 消费后 `removing`/`deleting undelivered marker`；若消息体已不存在，则 `dropping its undelivered marker`（防悬空 marker 死循环）。

**这是「不以轮询换阻塞」的补偿腿**：阻塞等待（§5）负责快路径，undelivered marker + posthook 负责**慢路径与崩溃恢复** —— 即「消息绝不丢，最多晚一轮」。

### 4.4 定向催读（nudge / board lag）【确证】

```
native swarm: failed to nudge %s about board message #%d: %v
native swarm: no message client to nudge %s about board message #%d
```
符号：`nativeswarm.boardLagNudge`、`nativeswarm.(*swarmEngine)`、字段 `last_nudged_seq`（3 处）。
另有通用 idle 催办：`agentexecutor.idleNudger`、`background_task_idle_nudge: failed to nudge %s: %w`、flag `background-task-idle-nudge-seconds`。

**分工**：`ring` 是「叫醒」；`nudge` 是「已醒但游标落后」时插入一条**提示读板**的消息（用 `last_nudged_seq` 去重，避免每轮都催）。

---

## 5. 阻塞原语：把「轮询」换成「阻塞等待」的工程手法

四个工具/钩子构成一套闭环，命名即设计意图：

| 机制 | 符号 | 角色 | 证据 |
|---|---|---|---|
| **`swarm_wait`** | `nativeswarm.(*swarmWaitTool)`、`wait.go` | 阻塞等待；参数 `{since(必填), mentions_only=true}` | `"required": ["since"]`、`"mentions_only"` |
| **`wait_check`** | `nativeswarm.NewWaitCheckHook`、`wait_check_hook.go` | 停放**前置检查**：真有必要停车吗？ | 符号 + `Wait cancelled (...)` |
| **`park_guard`** | `nativeswarm.NewParkGuardStopHook`、`park_guard_hook.go` | **stop hook**：回合结束时若还有未读点名，阻止「睡过去」 | 符号 + `last_park_blocked_seq` + `parkGuardRenderInfo` |
| **`board_head`** | `nativeswarm.NewHeadHook`、`head_hook.go` | 把**板头 seq** 注入上下文，使 `since` 永远可用 | 符号 + `head: #%d` + `nativeswarm.swarmWaitArgs` |

### 5.1 为什么需要 `board_head`（设计意图，【推断】但有强证据）

`swarm_wait{since:N}` 的 `N` **必须是「你真正看到的最大 seq」**，SKILL.md:317-320 明确警告：

```
Call `swarm_wait{since:N}` rather than polling `read_board` in a loop. Waiting
is free: a waiting agent is asleep on the board, costing nothing until somebody
posts. Pass the highest sequence number you have actually seen as `since` —
not the board's head — so that a message posted while you were busy wakes you
instead of being slept through.
```

`NewHeadHook` 的职责就是让模型**不用猜**当前板头（`head: #%d`），从而正确算出 `since`。这是**为 LLM 提供的「无状态纠偏」输入**：每次回合都重新告知板头，模型无需在上下文里维护计数器。

### 5.2 `wait_check`：把「真停车」和「假停车」区分开【确证】

```
Wait cancelled (agent already has undelivered messages).
Wait cancelled (agent already has undelivered messages%s).
Wait cancelled (agent already has undelivered messages from %s).
Wait cancelled (task %s has already finished).
```
**语义【确证】+【推断】**：调用 `swarm_wait` 时若**已经有未投递消息**（§4.3）落在自己名下，等待会被**立即取消并返回**（附带来源成员名），而不是睡死。这是典型的 **lost-wakeup 防护**：如果先检查「有消息吗」（无）→ 再进入睡眠，中间窗口到达的消息会丢失；`undelivered` + `wait_check` 把这两步做成原子/可补偿。

### 5.3 `park_guard`：dsh 里最值得抄的一条

- 它是 **Stop Hook**（回合结束钩子），不是工具。
- `last_park_blocked_seq` 字段证明它会**记录「拦在哪一条」**。
- SKILL.md:128-130 说明设计前提：`Ending a turn already parks you, so a turn that answers the user needs no swarm_wait`。
  → **回合结束 = 停放**。所以「回合结束」这个动作必须被守卫，否则 agent 会「没读就睡」。
- 失败旁证：`native swarm: joined %s as %s but could not park it; a post naming it may not wake it: %v` —— **park 本身也可能失败**，失败后果是「叫不醒」。

**工程手法总结（可直接移植）**：
1. 用**阻塞等待原语**（`swarm_wait`）替代轮询 → 空闲零成本；
2. 用**前置检查钩子**（`wait_check`）避免丢唤醒；
3. 用**停止钩子**（`park_guard`）避免「过早睡眠」，并记录拦截点（seq）以便去重；
4. 用**板头注入钩子**（`head_hook`）给模型提供无状态校正量；
5. 用**未投递标记 + 回合后置钩子**（`undelivered` + `MessageContinueCheck`）兜住所有异常路径（崩溃、working、跨机）。
   五层叠加后：**消息不丢、空闲不烧 token、唤醒不重不漏**。

---

## 6. 工作区隔离：`inherit` / `share` / `branch`

### 6.1 三档语义【确证】SKILL.md:243-252 + 工具提示词

```
- **Give authors their own workspace.** Workers share your working copy by
  default. Add authors who edit or build at the same time as others with
  `workspace:"share"`: each gets its own working copy of your repository.
  `"branch"` is a fully isolated clone. Leave readers and verifiers on
  `inherit`. ...
```
工具描述（**确证**，二进制内嵌 JSON）：
```
`"branch"` gives an isolated clone; readers and verifiers keep the default `inherit`.
```
实测：`members.json` 同时存在 `inherit`（即 active 的 coordinator/monitor/verifier）与 `share`（改代码的 hud-direct/item-ecs/static-tables/story-items/integrator/wasm-cleanup），**没有人用 `branch`**（`brain/77dc0601-...`）。

### 6.2 实现痕迹

```
GIT_CLONE_STRATEGY_UNSPECIFIED / GIT_CLONE_STRATEGY_OVERLAY / GIT_CLONE_STRATEGY_CLONE
failed to create worktree directory: %w
failed to get worktree directory: %w
worktree not available in a bare repository
failed to remove git clone %s
%s workspace not supported for VCS type %v
failed to create target directory for fork
failed to apply workspace changes from %q to %q     ← share → 父工作区 的合并路径
failed to replay uncommitted changes into worktree %s: %w
```
符号：`nativeswarm.workspacePath`、`(*manageSwarmTool).forkWorkspace`、`(*manageSwarmTool).shareNote`、`(*manageSwarmTool).removeForks`、`(*manageSwarmTool).forkSpec`、`(*manageSwarmTool).resolveForkSource`。

**映射（【推断】，证据：两条策略枚举 + 三档语义紧密对应）**：
| `workspace_mode` | git 策略 | 说明 |
|---|---|---|
| `inherit` | 无 | 直接共享父工作副本 |
| `share` | `GIT_CLONE_STRATEGY_OVERLAY` | 覆盖式克隆（叠加在父工作副本之上，含未提交改动） |
| `branch` | `GIT_CLONE_STRATEGY_CLONE` | 完整独立 clone / 新分支 |

**目录位置【确证】**：`~/.gemini/antigravity/worktrees/<swarm_id>/`
（实测 `~/.gemini/antigravity/worktrees/77dc0601-dc2a-40f4-87c7-0b131d48a6bf/` 存在但**已空** —— 成员全 `KILLED`，工作区已按 `kill` 语义回收；目录本身不删，与 `Sidecar %s removed from directory, stopping...` 之类「留壳」风格一致）。

### 6.3 `fork` 与工作区是两个正交维度

- `fork:"<member>"` → **继承对话上下文**（`subagentSpec` 层面），`resolveForkSource` / `cannot fork %q: no swarm member with that name`。
- `workspace:"share"` → **继承/隔离文件系统**。
- 两者可组合；`fork` 的收益是「热上下文」，`workspace` 的收益是「并行写不打架」。

**代价【确证】**：`kill` 会删工作区（SKILL.md:253-258：`kill` deletes the workspace, so land the change first）。这与 DSH 的 share worktree 同构，也是**必须「先落地再 kill」的根因**。

---

## 7. sidecar 生命周期与权限

### 7.1 声明（`sidecar.json`，【确证】）

`~/.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board/sidecar.json`：

```json
{"command":"node","args":["main.mjs"],
 "env":{"SWARM_OVERVIEW":"${flag:enable-swarm-overview}",
        "SWARM_GRAPH_TAB":"${flag:enable-swarm-graph-tab}",
        "SWARM_RAW_TAB":"${flag:enable-swarm-raw-tab}"},
 "restart_policy":"always","has_web_ui":true,
 "agent_permissions":{"allows_user_interactions":false},
 "ui_config":{"views":[{"path":"/","entrypoint":"SIDECAR_UI_ENTRYPOINT_AUX_PANE"}]}}
```
- `restart_policy: always` → **崩溃自愈**（对比 `failed to start gateway for sidecar %s` / `Sidecar %s manual restart requested.`）。
- `env` 用 `${flag:...}` **模板注入特性开关** → 单一二进制 + 运行时 flag 控制 UI 能力。
- `has_web_ui` + `SIDECAR_UI_ENTRYPOINT_AUX_PANE` → 侧边栏面板；deep link `sidecar://swarm/swarm_board/`。

### 7.2 projectId 绑定【确证】

`~/.gemini/config/config.json`：
```json
"sidecars": {"swarm/swarm_board": {
  "projectId":"7820adbc-ab5a-440c-8a02-22c4670be8e6",
  "resolvedPermissions":{},
  "schemaVersion":1}}
```
- **每个 sidecar 拥有一个托管 project** —— 这就是它能被授予文件读写权限的载体。
- 对应错误串：`%w: sidecar %q references project %q`、`sidecar does not own the project it references`、`sidecar_managed_project_delete*`（4 个）→ project 生命周期被 LS 托管，sidecar 无权冒用别人的 project。
- `resolvedPermissions:{}` **为空**，说明 sidecar 默认**不申请** 任何模型侧权限；它能读板是因为「读板是文件系统操作」（`agent_permissions.allows_user_interactions:false` 表明它不向用户提问）。

### 7.3 为什么「unsandboxed」【确证，含日志原文】

```
=== sidecar %q runs unsandboxed ===
=== sidecar %q sandbox policy: %s ===
Sidecar %q runs unsandboxed: its sidecar.json disables the sandbox
Sandboxing sidecars is not supported on %s; running them unsandboxed
sandboxing sidecars is not supported on this platform
disable_sidecar_sandbox / allow_all_sidecars        ← flag
```
**两条不同成因（【确证】串本身即区分）**：
1. **声明式**：`sidecar.json` 里显式关闭沙箱（`its sidecar.json disables the sandbox`）；
2. **平台不支持**：`Sandboxing sidecars is not supported on %s` —— 该平台上根本没有 sidecar 沙箱原语。

**为什么必须 unsandboxed（【推断】）**：sidecar 的职责是**只读**遍历 `brain/<conv>/.system_generated/swarm/`（sidecar README 原文：`Reads native swarm's on-disk state, read-only`），并要读**任意会话**的目录（`findAppDataDirs()` 扫多个 appData 根）、起 git CLI 读远端 swarm（`<cli> swarm --json --watch --db <db>`）。这类跨目录、跨进程的访问在「按 projectId 绑定单一目录」的沙箱模型里无法表达，所以只能整个进程 unsandboxed —— 用**只读实现**而非**沙箱**来兜底风险。这解释了 `agent_permissions` 里为什么只有 `allows_user_interactions:false`：它连写权限都不申请。

---

## 8. 配额暂停（quota pause）：一种「不杀不睡」的第三态

**【确证】**
```
native swarm: failed to fetch model quota: %v
native swarm: failed to read the board head: %v
native swarm: %s ran out of quota; it sits out until the swarm moves past #%d
native swarm: %s resumes after its quota pause
native swarm: %s resumes from its quota pause: cannot read the board head: %v
native swarm: not pausing %s after it ran out of quota: %v
native swarm: failed to resume %q on model %s: %v
native swarm: resumed %q on model %s but failed to record it: %v
native swarm: failed to mark %s working after an interrupted wait: %v
native swarm: failed to mark %s working in a chained execution: %v
model %s is out of quota until %s; pick another from swarm{action:"models"}
```
符号：`nativeswarm.quotaPause`、`pauseOnQuota`、`sitOutForQuota`、`withQuota`、`quotaWarning`、`quotaWarningText`、`quotasForModels`、`modelQuota`、`isLowQuota`、`canUseAICredits`、`resumeSelfWhenIdleAsync`、`pendingSelfSwitch`、`selfModelSwitchNotice`、`calledSelfModelSwitch`、`cancelSelfSwitch`。

**机制【确证】+【推断】**：配额耗尽时**不 kill、不无限重试**，而是进入 `sitOut`：记下当前板头 `#N`，**等整个 swarm 推进过 #N 后才恢复**。
- 恢复锚点是 **板头**而非时间 —— 避免「无进展的忙等」；
- `cannot read the board head` 是恢复失败的致命分支（说明「板头」是恢复的**必要输入**，再次印证 `head_hook` 的中心地位）；
- `failed to mark %s working after an interrupted wait` 说明存在「等待被打断」的第三条唤醒路径，且**状态标记可能失败**（容忍）。

**工程价值**：这是「失败即状态」的第三档 —— 介于 `waiting`（无活可干）与 `killed`（永久移除）之间的**资源性暂停**，且其恢复条件是**系统进展**而非时钟。LLM 编排里很少见。

---

## 9. 与 DSH / Harness 生态的对照点

| 能力 | Antigravity native swarm | DSH 对应 | 差异要点 |
|---|---|---|---|
| 通信 | 共享 board（`board.jsonl`，append-only，seq） | `swarm_post` 共享 message board | **同构**；AG 的板带 `channel` 二维扩展 |
| 唤醒 | `@mention` 门铃 + `wake_mode` 三态 | `@<name>` 提及唤醒 | AG 多了 `working` 内部态与 `undelivered` 补偿 |
| 阻塞 | `swarm_wait{since}` + 4 个钩子 | 无（回合结束后等待新输入） | **AG 明显更强**：wait/park_guard/wait_check/head_hook 四件套 |
| 隔离工作区 | `workspace: inherit/share/branch` | `workspace: inherit/share/branch` | **命名与语义完全一致** |
| 存活上限 | `NewManageSwarmToolWithMaxLiveWorkers` + `live worker limit reached` | live worker cap 10 | 同构，均限制并发活体 |
| 助手层级 | worker 可 add helper，归属权限 | 同（workers may add helpers） | 同构 |
| 频道 | `#channel` + `@#channel` + `SWARM_CHANNEL_FILTER_MODE_*` | 无 | **AG 独有** |
| 板后端可插拔 | `backend: local / spanner` | 仅本地 | **AG 独有**（跨机 swarm） |
| 远端只读视图 | `--json --watch --db` NDJSON 订阅 | 无 | **AG 独有** |
| 配额暂停 | `sitOutForQuota`（锚定板头） | 无 | **AG 独有** |
| 可选角色 | skill 存在性决定是否加 narrator/monitor | 无 | **AG 独有**（能力发现驱动） |
| 团队流水线 | `enable-teamwork-subagent` + `swarm_blackboard_updater` / `teamwork_victory_auditor` | 无 | **AG 独有**的「验证者编排」范式 |

### 9.1 独有能力的开关证据【确证】

```
enable-native-swarm                 ← 总闸（无此开关则 LS 不加载 nativeswarm）
native-swarm-spanner-board          ← Spanner 板后端
native-swarm-channels-local         ← 本地频道
native-swarm-channels-spanner       ← Spanner 频道
native-swarm-suggested-models       ← 建议模型清单
enable-swarm-overview / enable-swarm-graph-tab / enable-swarm-raw-tab / enable-swarm-monitor
enable-teamwork-subagent
swarm_blackboard_updater
teamwork_victory_auditor
```
`native_swarm` 插件 doctrine（二进制内嵌）：
```
native swarm is (`enable-native-swarm`); without it, the Language Server ...
```
两条 teamwork 源文件路径【确证】：
```
third_party/jetski/cortex/customizations/builtin/teamwork/swarm_blackboard_updater.go
third_party/jetski/cortex/customizations/builtin/teamwork/{swarm_orchestrator,swarm_follower,swarm_synthesizer,pipeline_blackboard_updater}.go
```
`teamwork_victory_auditor` 的行为（提示词原文，**确证**）：worker 声称完成前必须**自己跑一次 blocking 的 `teamwork_victory_auditor`（最多两次审计）**，"if its completion report cites `VICTORY CONFIRMED`, run `Sentinel Monitoring` `Cleanup` ...; if it claims victory without citing `VICTORY CONFIRMED`, spawn `teamwork_victory_auditor` yourself"。
→ 这是**「完成声明需二次独立审计」**的范式，与 DSH 的 verifier 分工思路一致但更硬（强制、有界次数）。

### 9.2 gRPC 面【确证】

```
JetskiRemoteAgentProxyService/AppendAgentCoordinationMessage
JetskiRemoteAgentProxyService/ListAgentCoordinationMessages
JetskiRemoteAgentProxyService/AckAgentCoordinationMention     ← 「已读回执」
JetskiRemoteAgentProxyService/GetSwarmOverview
JetskiRemoteAgentProxyService/ListSwarmMembers
JetskiRemoteAgentProxyService/ListSwarmMessages
LanguageServerService/ListAgentCoordinationMessages
proto: google.gca.aicode.v1main.{SwarmMemberRole,SwarmMemberPhase,SwarmWakeMode,
       SwarmMessageKind,SwarmState,SwarmChannelSummary,SwarmMemberSummary,
       ListSwarmMembersRequest/Response,ListSwarmMessagesRequest/Response}
字段: swarm_id(bytes,1) / member_name(bytes,6) / channel_name(bytes,5,4,9) /
      wake_mode(varint,8,enum=SwarmWakeMode) / phase(varint,5,enum=SwarmMemberPhase) /
      phase_filters(varint,4,rep,packed) / swarm_context(bytes,10,json=swarmContext) /
      last_read_time(bytes,3,5,6)
```
**`AckAgentCoordinationMention` 是关键**：把「@mention 已读」显式建模为可确认的 RPC，这正是 `last_read_seq` 在多端/多机场景下的一致性来源。`SwarmState{ACTIVE,CLOSED}` 给出板的**生命周期终点**（`CLOSED`），对应 `the swarm was deleted: %w: %w`。

---

## 10. 完整枚举与常量清单【确证】

```bash
grep -o 'SWARM_[A-Z0-9_]*' /tmp/swarm-runtime/ls_strings.txt | sort -u
```
```
SWARM_STATE_{UNSPECIFIED,ACTIVE,CLOSED}
SWARM_MEMBER_ROLE_{UNSPECIFIED,COORDINATOR,WORKER}
SWARM_MEMBER_PHASE_{UNSPECIFIED,STARTING,RUNNING,FAILED,KILLED}
SWARM_WAKE_MODE_{UNSPECIFIED,MENTIONS,ANYTHING,WORKING}
SWARM_MESSAGE_KIND_{UNSPECIFIED,BRIEF,POST,CONTROL}
SWARM_CHANNEL_FILTER_MODE_{UNSPECIFIED,ALL,TOPIC,DEFAULT_MAIN}
REMOTE_AGENT_BRAIN_STYLE_{UNSPECIFIED,DISPATCHER,ONESWARM,OTTO}
AGENT_BRAIN_STYLE_{UNSPECIFIED,DISPATCHER,ONESWARM,OTTO}
GIT_CLONE_STRATEGY_{UNSPECIFIED,OVERLAY,CLONE}
SWARM_DIR / SWARM_OVERVIEW / SWARM_GRAPH_TAB / SWARM_RAW_TAB / SWARM_BACKEND
SWARM_LIBRARY_EXAMPLE(_READONLY) / SWARM_BESTBUY(_READONLY)   ← 提示词示例常量
```
> `REMOTE_AGENT_BRAIN_STYLE_ONESWARM` **确证存在**，且 `SWARM_MEMBER_PHASE_RUNNING` 与它出现在**同一条 proto 字符串表**里 —— 说明 swarm 与远端 agent 的 brain style 是同一套会话模型的两个投影（`ONESWARM` = 所有成员共享一个 brain）。

### 10.1 错误串全表（按生命周期阶段归置）【确证】

| 阶段 | 错误串 |
|---|---|
| 建板 | `failed to create the swarm board: %w`、`native swarm: failed to open the swarm board: %v`、`board storage unavailable`、`create swarm directory: %w`、`open local swarm board: %w`、`no swarm yet; only the coordinator can start one` |
| add 校验 | `brief is required: ...`、`name already used in this swarm`、`%w: member name %q is longer than %d`、`%w: cannot add %d worker(s): ...`、`live worker limit reached`、`swarm %s is this conversation's own; add a worker to start it instead` |
| 启动 | `failed to start worker %q: %w`、`failed to brief worker %q: %w`、`native swarm: failed to mark %s working in a chained execution: %v` |
| 唤醒 | `... but rings no doorbell`、`native swarm: wake engine for %s starts without a snapshot (retried lazily): %v`、`native swarm: failed to nudge %s about board message #%d: %v`、`native swarm: no message client to nudge %s about board message #%d` |
| 停放 | `record the wait for %q: %w`、`failed to record the wait: %w`、`native swarm: joined %s as %s but could not park it; a post naming it may not wake it: %v`、`native swarm: failed to mark %s working after an interrupted wait: %v` |
| 模型 | `failed to switch %q to %s: %w`、`failed to switch worker %q to %s: %w`、`switched worker %q to %s but failed to record it on the roster: %w`、`no agent manager is available to switch a worker's model`、`no model in the user's model dropdown can run a worker`、`your own model (%s) cannot be given to a worker; %s`、`%s is not a suggested worker model (%s)`、`native swarm: failed to read the model dropdown: %v` |
| kill | `no agent manager is available to kill a worker`、`failed to kill the orphaned worker conversation %s: %w`、`%w: %q is %s, not running`、`native swarm: failed to mark unconfirmed workers %v killed: %v`、`the coordinator is this conversation and cannot be killed`、`@%s is the coordinator and cannot be killed, %d stopped (a post naming one revives it)` |
| 权限 | `not a member of this swarm`、`no swarm member named %q`、`%w: %q was not added by %q`、`you may %s only the workers you added, not %s; ask @%s on the board`、`%w: %q is not the coordinator`、`swarm %s is this conversation's own; ...` |
| 频道 | `channel is required for op %q`、`every member is always in #main`、`%w: channel name %q is reserved`、`%w: #%s (active channels: %s)`、`%w: #%s was created by %q`、`[channel] %s archived #%s`、`native swarm: channel schema edit matches %d times, want 1: %q` |
| 板读 | `failed to read the roster: %w`、`read roster to ring %q: %w`、`%w: member %q has no conversation ID`、`Only the oldest %d of %d messages fit in the output` |
| 删除 | `the swarm was deleted: %w: %w`、`%w: conversation %q is not %q` |
| 远端 | `cannot join: the Spanner board is not ready: %s: %w`、`cannot join: this language server has no swarm node id: %w`、`backend must be auto, spanner or local, got %q`、`native swarm requires an environment with a file system` |
| 配额 | 见 §8 |

### 10.2 `swarm` 工具的 action 全集【确证，由符号反推】

`nativeswarm.(*manageSwarmTool)` 的方法名直接给出 action 集合与方法边界：

```
add        addFollowUp   join        kill        setModel    models
status     title         channelAction           bind        ensureSwarm
forkSpec   resolveForkSource   forkWorkspace    removeForks
shareNote  capNote       boardPointer/boardRef  isCoordinator  refuseCoordinatorTarget
managerOf  workerSwarm   ownModelName  modelOverride  dropdownModels
resolveModelOrDefault  runOnModel  resumeSelfWhenIdle  subagentInteractionTimeout
inheritParentConfig    joinedResult   modelDescriptions  splitByOwner
```
→ 对外 action = **`add` `join` `kill` `model` `models` `status` `title` `channel`**，
`brief` 是 `add` 的**参数**（`failed to brief worker %q` + `brief is required`），
`fork` / `workspace` / `channels` / `tasks` / `n` / `model` 是 `add` 的修饰参数。
与 coordinator 的实测工具面（`swarm` / `post_message` / `read_board` / `swarm_wait`）**完全一致** —— 四个工具，无冗余。

---

## 11. 推断（明确标注，未直接读到实现）

以下为**基于符号名/字段/提示词语义的合理推断**，未在二进制里找到直接实现证据：

1. **`ring()` 的判据**（§4.2）—— 四条件合取。（依据：诊断日志打印了恰好这四个变量 + `wake/engine.go` 存在）
2. **`workspace_mode` ↔ `GIT_CLONE_STRATEGY` 的一一映射**（§6.2）—— 依据是「两条策略枚举」与「三档语义」数量的紧耦合（OVERLAY/CLONE vs share/branch，inherit 走无克隆路径）。未找到明确的 switch 分支串。
3. **`park_guard` 的拦截条件** —— 推断为「回合结束 & 存在未读点名 & seq > last_park_blocked_seq」。依据：stop hook 性质 + `last_park_blocked_seq` 字段 + SKILL「结束回合即停放」。
4. **`head_hook` 注入形式** —— 推断为向上下文注入一行 `head: #N`（`head: #%d` 串存在，但归属（sidecar UI 标签 or 提示词注入）未定）。
5. **sidecar unsandboxed 的动机**（§7.3）—— 推断为「跨 appData 根只读盘点 + git CLI 子进程」，非能力缺失。
6. **`undelivered` marker 的物理形态** —— 推断为「按 recipient 分文件」；`message file for %s (recipient %s) is missing` 说明存在「marker → 消息体」两级引用。
7. **helper 的 add 权限** —— 推断与 worker 同（仅 SKILL 说 worker 可 add；未找到 helper 层级限制串）。
8. **`SWARM_STATE_CLOSED` 与 `the swarm was deleted` 的对应** —— 推断 CLOSED 是删除后的墓碑态。

## 12. 未取证 / 已知缺口（诚实清单）

| 缺口 | 说明 |
|---|---|
| `park_guard_hook.go` 的**具体拦截条件** | 只有符号 + 字段 + 渲染器名，没有条件串。要证实需反汇编。 |
| `wake/engine.go` 的**队列/去重结构** | `swarmEngine.ring` / `.idle` 方法名已知，内部结构未知。 |
| **`STOPPED` 没有对应枚举** | 四态里 `stopped` 只出现在提示词与 sidecar 派生逻辑；`phase` 枚举无 `STOPPED`。推断 `stopped` 由「run 未加载」实时判定，非持久相位。 |
| **`CONTROL` 消息的实际用法** | `SWARM_MESSAGE_KIND_CONTROL` 确证存在，但 `board.jsonl` 44 条里未出现 `kind:"control"`。可能是「系统控制」通道（kill/quit 等），未观测到样本。 |
| **`SWARM_BESTBUY` / `SWARM_LIBRARY_EXAMPLE`** | 确证是提示词里的**示例常量**（`_READONLY` 变体），用途是 few-shot 示例，非运行时枚举。 |
| **max live workers 的具体数值** | `NewManageSwarmToolWithMaxLiveWorkers(…)` 是注入参数；`live worker(s) (limit %d)` 的实参未在字符串里固化。DSH 侧为 10，可对照但不可等同。 |
| **`enable-native-swarm` 关闭后的行为** | 仅知「LS 不加载 nativeswarm」（提示词断言），未验证残留副作用。 |
| **multi-machine（Spanner）路径** | 只从 sidecar 注释与错误串确认协议（`--json --watch --db` NDJSON），未有任何跨机实测样本。 |
| **`board/ratelimit.go` 的限流参数** | 文件存在（确证），阈值未取证。 |

---

## 13. 一页速查（给复刻者）

```
包:      google3/third_party/jetski/cortex/core/native_swarm/nativeswarm   (33 files 包内 / +1 包外 config gate)
工具:    swarm / post_message / read_board / swarm_wait                   (仅 4 个)
钩子:    NewHeadHook(板头注入) NewWaitCheckHook(防丢唤醒)
         NewParkGuardStopHook(防早睡) NewWorkerPromptSection(<swarm_worker>)
唤醒:    wake/engine.go (ring/idle) + undelivered marker + nudge + AckMention
状态:    desired_state(声明) → phase(实际) → UI 四态(waiting/working/stopped/killed)
         waiting/working 由 transcript idle 判定; wake_mode 仅兜底
隔离:    workspace inherit | share(OVERLAY) | branch(CLONE)
         目录 ~/.gemini/antigravity/worktrees/<swarm_id>/  (kill 即回收)
板:      brain/<conv>/.system_generated/swarm/{swarm.json,members.json,board.jsonl}
         或 Spanner(backend=spanner) / 远端 NDJSON watch
配额:    sitOutForQuota —— 锚定板头 #N 而非时钟
```

**一句话结论**：Antigravity 的 swarm 不是「多 agent 聊天室」，而是一个**以 append-only 板为唯一事实源、以 seq 游标为唯一同步原语、用四个钩子把 LLM 的「回合边界」改造成可阻塞/可守卫/可补偿的调度点** 的运行时。它最值得复刻的不是工具，而是那四个钩子所代表的**「在 LLM 回合边界上做状态机」**的工程范式。
