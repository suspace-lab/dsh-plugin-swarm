# Antigravity 内置 swarm 插件：实现总览

> 结论先行：Antigravity 的 swarm **不是**一个独立安装的应用，而是把「编排状态机」做进了 200 MB 的 Go `language_server`，「可视化」做成了一个只读的 Node sidecar，「作业指导」做成了 4 个内置 skill。三者之间**唯一的耦合面是磁盘上的一个目录**——没有数据库、没有 IPC 协议、没有服务端推送。

## 一、三层实现（谁在哪一层）

| 层 | 位置 | 语言/形态 | 职责 |
|---|---|---|---|
| 编排运行时 | `/Applications/Antigravity.app/Contents/Resources/bin/language_server`（内嵌资源，启动时释放到 `~/.gemini/antigravity/builtin/`） | Go，内嵌 `board` 包 | 名册、消息板、@mention 路由、唤醒、工作区隔离、子会话（subagent）生命周期 |
| 可视化 sidecar | `~/.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board/`（`main.mjs` 1629 行 + `app.js` 3709 行 + `hive.js` 1461 行） | Node ESM + `sidecar_sdk` | **只读**读取 board 目录并渲染 AUX_PANE；不写文件、不发消息 |
| 提示词/流程 | `~/.gemini/antigravity/builtin/skills/{native_swarm,swarm_pane,swarm_narrator,swarm_monitor}/SKILL.md` | Markdown | 教 coordinator 怎么带兵、narrator 怎么写 Overview、monitor 怎么破僵局 |

`plugin.json` 只有 6 行，没有 tools 字段——这是**内置插件**而非 marketplace 插件：

```json
{ "name": "swarm", "displayName": "Swarm",
  "description": "Unlock the power of agent swarms.", "logo": "assets/logo.svg" }
```

启用状态记在 `~/.gemini/config/config.json`：`plugins.swarm.enabled = true`，并为 sidecar 单独记账 `sidecars["swarm/swarm_board"] = {projectId, resolvedPermissions:{}, schemaVersion:1}`。功能开关（flag）通过 `sidecar.json` 的 `${flag:...}` 插值注入子进程环境变量。

## 二、数据面：一个目录就是整个总线

swarm 的全部状态在 **coordinator 会话自己的 brain 目录**下：

```
~/.gemini/antigravity/brain/<coordinatorConv>/.system_generated/swarm/
├── swarm.json     # 锚点 {"version":1,"backend":"local","swarm_id":<coordConv>,"created_at":...}
├── board.jsonl    # append-only 消息日志，一行一条 {"seq","agent","text","time","kind"?,"request_id"}
└── members.json   # 名册（cache of log）
```

`board.jsonl` 实测记录（44 条的真实一轮 swarm，会话 `32c97120-...`）：

```json
{"seq":1,"agent":"coordinator","text":"@monitor You are this swarm's stall monitor. ...","time":"2026-11-29 14:00:46","kind":"brief","request_id":"bf2f0d65-..."}
{"seq":5,"agent":"sim","text":"@coordinator [done] Split `engine/simulation/src/kart/mod.rs` ...","time":"2026-11-29 14:04:43","request_id":"..."}
```

`members.json` 是真正的状态机（这份是同一轮的真实内容，已裁剪）：

```json
{"title":"Rust subcrates and >100KB module split","members":{
 "coordinator":{"conversation_id":"32c97120-...","role":"coordinator","desired_state":"RUNNING",
   "desired_model":"gemini-4-hydrogen-high","applied_model":"gemini-4-hydrogen-high",
   "workspace_mode":"inherit","phase":"RUNNING","wake_mode":"mentions",
   "wait_since":44,"last_read_seq":44,"last_nudged_seq":44,"last_park_blocked_seq":0,
   "killed":false,"model":"gemini-4-hydrogen-high"},
 "native-ui":{"role":"worker","desired_state":"KILLED","phase":"KILLED","wake_mode":"working",
   "killed":true,"..."},
 "monitor":{"conversation_id":"dd7e2c03-...","role":"worker","wake_mode":"anything","..."}}}
```

关键点：
- **一个成员 = 一个 subagent 会话**。侧面证据（sidecar 的 agentapi 审计事件）直接给出了 worker 会话的元数据：

  ```json
  {"subagentSpec":{"typeName":"worker","role":"Swarm Worker (native-ui)","initialPrompt":"You own Phase 2 ..."},
   "nestingDepth":1,"parentConversationId":"32c97120-...","rootConversationId":"32c97120-..."}
  ```

  即 `swarm add` 的实现是「以 coordinator 为 parent 建 `typeName:"worker"` 的子会话，brief 作为 `initialPrompt` 注入首条消息」——所以 skill 里那句"brief 就是 worker 拿到的全部"是字面意义上的实现约束，不是修辞。coordinator 自己则是 `nestingDepth:0` / `subagentSpec:null`。
- `desired_*` / `applied_*` / `phase` 三分：改模型是"期望态"先落盘、运行态再追上（热切换靠 `applied_model` 对比）。
- `last_read_seq` / `last_nudged_seq` / `last_park_blocked_seq` 是**游标而非布尔量**：未读数 = head − `last_read_seq`；`last_park_blocked_seq` 防止同一批消息重复唤醒（park guard）。
- `wake_mode` 实测三种：`mentions`（默认，只被 @ 唤醒）、`anything`（板上任何新消息都唤醒）、`working`（**不是可选值**，是"门铃已响、run 还没恢复"的内部态，被 kill 的成员会停在这里）。
- `role` 只有 `coordinator` / `worker`；narrator、monitor 是**行为角色**，靠 name 正则 `^(narrator|monitor)(-\d+)?$` 在视图层识别（`channels.mjs:77-84`、`main.mjs:89-107`）。
- `phase` 的真实枚举是 5 个：`UNSPECIFIED / STARTING / RUNNING / FAILED / KILLED`（`STARTING` 对应 `failed to start worker %q` 这条失败分支）。

## 三、控制面：模型只见 4 个工具

`native_swarm/SKILL.md` 原话：「Your hands are four tools」。实测 transcript 里的 tool_calls 也正好是这四个（Go 内部注册名带前缀 `contrib:swarm_*`，下发给模型时被裁剪）：

| 工具 | 参数 | 实测返回 |
|---|---|---|
| `swarm` | `action` ∈ `status·models·add·model·kill·title·channel·join`；另有 `name` `brief` `workspace` `model` `fork` `tasks` `n` `channels` `title` `op` `backend` 等（四工具合计 **26 个参数**，见 01 §2.6） | `{"status":"added","name":"sim","model":"...","model_display_name":"...","conversation_id":"<uuid>","open_board":"[Open the Swarm UI](sidecar://swarm/swarm_board/?auto_open=false)","note":"..."}` |
| `post_message` | `text`（可选 `channel`） | `{"status":"posted","seq":6}` |
| `read_board` | `since`（可选 `channel`） | `{"messages":[{"seq":5,"agent":"sim","text":"...","time":"...","request_id":"..."}]}` |
| `swarm_wait` | `since`、`mentions_only` | 字符串 `Waiting for a message that calls on you by name, or on @all posted after #N.` |

`swarm_wait` 的唤醒不是轮询：被唤醒时以 SYSTEM_MESSAGE 注入（`priority=MESSAGE_PRIORITY_HIGH`）：

```
<SYSTEM_MESSAGE>
[Message] timestamp=2026-11-29T06:15:38Z sender=system priority=MESSAGE_PRIORITY_HIGH
content=[swarm] new board message #12
</SYSTEM_MESSAGE>
```

这是整套设计里最值得抄的一点：**agent 休眠是零成本的，唤醒由消息板上的一场"门铃"事件驱动**（`board.jsonl` 追加 → Go 侧比对每个成员游标与 wake_mode → 命中则注入系统消息）。`swarm_wait` 只是把"我要睡"这个意图登记到 `wait_since`。

### 真正被低估的部分：四个钩子，而不是四个工具

工具只是入口；让"多 agent 协作"不翻车的是挂在**回合边界**上的四个钩子（`third_party/jetski/cortex/core/native_swarm/` 下的同名 `.go`，全部在 pclntab 里可证）：

| 钩子 | 干什么 | 缺了会怎样 |
|---|---|---|
| `head_hook` | 每回合把板头（`head: #N`）注入上下文 | 模型算不出 `since`，`read_board` 只能从头读 |
| `wait_check_hook` | 真正的 park 之前先检查"我名下有没有未投递消息" | **lost wakeup**：检查完、睡下去之间到达的消息永久丢失（实测串 `Wait cancelled (agent already has undelivered messages from %s).`） |
| `park_guard_hook` | 回合结束时守卫"停放"这个动作，拦在 `last_park_blocked_seq`，防止"没读就睡" | agent 不读板就休眠，板上的 @ 白响 |
| `MessageContinueCheck`（posthook） | 回合结束后再查一次 `undelivered/`，命中就继续执行 | 崩溃 / working / 跨机路径上的消息没人兜 |

再叠一条 `undelivered` 标记目录（`creating/writing/removing/deleting undelivered marker`）：**快路径靠阻塞，慢路径靠 marker + 后置钩子**。消息不丢、空闲不烧 token、唤醒不重不漏——这才是 Antigravity 这套东西真正的工程含量。

一个已知时序坑（skill 里明写）：**board 工具晚一轮生效**。第一次 `swarm add` 的那一轮里 `post_message` / `read_board` / `swarm_wait` 还没挂上，`add` 的返回 `note` 也在提示这一点——所以"建群的那一轮只建群，然后结束回合"。机制上是 `nativeswarm.ensureToolItems` 在下一回合把这三个工具项插入 prompt 的工具区，`swarm` 本身常驻。

## 四、通道模型（channels）

比"一个公共板"复杂一档，`channels.mjs` 逐行镜像了 Go 的 `board/channels.go`（注释写明用 `board/testdata/sees_cases.json` 双向钉住，防漂移）：

- 每条消息有 `channel`（`""`/缺省 = `main`）或 `control`（`{op, channel, topic, members, prev, next}`，op ∈ `create·archive·subscribe·unsubscribe`）。
- 成员的可见集 `channels`：`null` = 按 role 默认（coordinator/narrator/monitor 看全部 `["*"]`，其他人只看 `main`）；也可是显式数组。
- **历史可见性按消息序号回放**：`channelsAt(name, current, msgs)` 从最后一条触及该成员的 control 往前推 `prev/next`，所以"订阅之后的才看得见"不是靠运行时过滤，而是靠**在消息序上求值**。
- `@#channel` 是通道级门铃：唤该通道（或 `*`）里所有成员，且要求该 channel 在那一刻存在且未归档（`activeAt`）。`@#main` 被拒（那是因为它就是 `@all`）。保留名：`main`、`all`、`here`；通道名 `^[a-z][a-z0-9-]{0,23}$`。
- 未读 = 可见 ∧ 非 control ∧ `seq > last_read_seq`。

## 五、角色 worker：narrator 与 monitor

这是 Antigravity swarm 与我们常见"多 agent 编排"最大的不同：**除了干活的 worker，还有两个常驻的元 worker**，它们不是靠代码硬编码，而是靠 skill 存在性 + brief 触发：

- **narrator**：普通 worker，但 brief 是"你是本 swarm 的旁白"，任务是维护 `view.json` + `view.html`（给用户看的实时 Overview）。它**不 post_message**，产物是文件。`view.json` 是闭合枚举的强 schema（`attention[]` / `workstreams[]` / `milestones[]` / `risks[]`，每个条目带 `refs`），并且必须引用真实的 `#seq` 或成员名——不引用就标 *uncited*，`seq > head` 标 *unverified*。
- **monitor**：只在"整个 swarm 停下来"时发一条 `@name [stall] #14 (14:15:56) is for you`。它读 `read_board{since:0}` 追平，只在检测到僵局时破局，且**只点名一个人**。

两者都被排除在"任务 worker 计数"、状态统计和 @mention 图之外，UI 上给 role badge。narrator 的产物在沙箱 iframe 里渲染（`sandbox="allow-scripts"`，CSP `default-src 'none'`），parent 只接受 5 种消息类型、每条 ≤ 8 KB，`NAVIGATE` 还要校验用户手势（`navigator.userActivation` + 5.5 s 内无父文档输入）。**这是个"AI 写的 HTML 但当成不可信第三方内容"的范本。**

## 六、sidecar：只读、无状态、无 POST

`swarm_board` 是 `SIDECAR_UI_ENTRYPOINT_AUX_PANE`（对话右侧的 auxiliary pane），`restart_policy: always`，`agent_permissions.allows_user_interactions: false`。它：

- 每次轮询都**重新解析** conversation → swarm，所以 pane 打开后才 `/swarm` 起来的 swarm 会自动出现；
- 只注册 GET：`/api/swarm`（主数据 + etag/delta/`tail` N/pin）、`/api/swarm/messages`（向前翻页）、`/api/swarm/raw`（Raw 标签页懒加载）、`/api/frame`（narrator 的进度截图，**路径必须在 `brain/` 下且被 view.json 或 worker 的 `Screenshot:` 行列出**）；
- 用 sha256 摘要做 etag；`?since=&known=&rosterKey=` 命中原样前缀时只回新增消息（delta），带 control 消息的批次则退化为全量快照；
- 一个远端 board 变体：放 `remote_board.json` 就退化为"用 CLI 以 viewer 模式拉取多机 swarm"（`<cli> swarm --json --watch <swarm_id>`），文件 board 与远端 board 用 golden test 钉住同一份 UI。
- **鉴权口径值得注意**：`sidecar_sdk` 只对**非 GET** 请求校验 `x-sidecar-token`（`index.mjs:139-143`），GET 全放行；`ANTIGRAVITY_CSRF_TOKEN` 只作为启动哨兵、不参与请求校验。安全性依赖"只绑 127.0.0.1 + 外层 gateway"，而不是 sidecar 自己验权（`02` §1.3 / §2 有完整证据）。

`sidecar_data/swarm/swarm_board/events/*.json`（441 个）**不是**消息板数据，而是 sidecar 自己的审计/遥测事件（含 `conversationMetadata` 快照与 `commandInvocationTimestampMs`）——别把它当 board。

## 七、这一套设计里可迁移的 7 个决策

1. **文件即总线**：`board.jsonl` append-only + `members.json` 缓存的组合，让"消息顺序"和"成员状态"都能被外部进程只读消费（UI 才可能无状态）。
2. **游标代替布尔**：未读、唤醒、park 全部用 seq 游标表达，天然幂等、天然可重放。
3. **阻塞代替轮询**：`swarm_wait` + 系统消息注入，把 agent 的等待成本降到 0。
4. **brief 必须自包含**：worker 是全新会话，`add` 的 brief 会公开贴到板上（"the brief is public"），逼 coordinator 写清楚所有权与验收标准。
5. **@mention 是门铃不是抄送**：每次 @ 都烧一次 turn，这条纪律直接写在 skill 里。
6. **角色靠 skill 而非硬编码**：narrator/monitor 是"写对了 brief 的普通 worker"，产品侧用 name 正则兜底旧数据。
7. **AI 产出当不可信内容**：narrator 的 HTML 进 sandbox iframe，六重校验后才允许导航。

## 八、证据索引（可直接复查）

| 证据 | 路径 / 命令 |
|---|---|
| 插件清单 | `~/.gemini/antigravity/builtin/plugins/swarm/plugin.json` |
| sidecar 声明 | `.../sidecars/swarm_board/sidecar.json` |
| sidecar 现代码与规格 | `.../sidecars/swarm_board/{main.mjs,channels.mjs,board_cache.mjs,app.js,hive.js,README.md}` |
| 通道语义的"真值表"镜像 | `channels.mjs:1-11`（说明它镜像 `board/mentions.go`、`board.ChannelsAt`、`board.Member.Sees`） |
| 作业指导 | `~/.gemini/antigravity/builtin/skills/native_swarm/SKILL.md`（375 行） |
| 真实一轮 swarm | `~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/swarm/{board.jsonl,members.json,swarm.json}` |
| 工具调用/返回 | 同目录 `../logs/transcript.jsonl`、`transcript_full.jsonl` |
| Go 侧字符串 | `strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server \| grep -i swarm` |

分章细节见 `01-plugin-surface.md`（接口面）、`02-board-sidecar.md`（sidecar 代码）、`03-runtime-orchestration.md`（Go 侧编排）、`04-port-diff.md`（与本机 DSH 复刻插件对照）。

## 附：已知缺口（诚实声明，不要当成结论）

- **Go 侧只有字符串级证据**：`park_guard` 的具体拦截条件、`board/ratelimit.go` 的阈值、门铃（ring）的四个判定条件的精确顺序，都需要反汇编才能定论；`03` 的 §11 / §12 把它们单列为「推断」与「未取证」。
- **`control` 消息无真实样本**：本机两份真实 board 里 control 消息数都是 0，所以通道部分（create/archive/subscribe/unsubscribe）的语义来自代码 + `02` §4.5 的**合成样例**，不是观测数据。
- **Spanner 后端未实测**：`backend:"spanner"` 与 `native-swarm-spanner-board` 的证据链只到字符串级（`open spanner swarm board`、`cannot create the board in Spanner`、`SpannerSupported/SpannerWanted/chooseBackend` 符号），本机两份 board 都是 `backend:"local"`。
- **样本很小**：「板子永不裁剪」只有 44 条 / 33 条两份样本支撑，只能断言"无裁剪机制、无裁剪痕迹"，不能断言"无容量上限"。
- **未覆盖**：`/swarm join` 的跨机路径、battle mode 与 swarm 的关系、配额后端细节、`swarm_pane` 的 `plan.json` 产物在真实 UI 里的呈现（本机没有带 narrator 的 swarm 样本）。
