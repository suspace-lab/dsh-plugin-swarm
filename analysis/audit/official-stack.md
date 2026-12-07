# 官方多智能体栈 vs `dsh-plugin-swarm` —— 能力对照、重复度与迁移建议

> 审计对象：`/Users/qiaosu/codes/dsh-plugin-swarm`（`dsh-plugin-swarm@0.1.2`）  
> 运行环境：DeepSeek Harness `0.2.2-rc.5`（Desktop，`app.asar` 内 `dsh/`）  
> 审计方式：只读。Live 取证来自 `cordis_inspect_query`（Host `Service` 目录、`Tool` 清单、`Config` 目录）；精确类型与语义来自已安装包的 `src/`、`README.md`；插件实现来自本仓库源码。未改 `src/`、未装依赖、未改 profile。  
> 交叉引用：Board `#4` 已由 `@coordinator` 实测确认“`swarm/*` 会让存档会话打不开”；存量日志修复步骤属于 `host.md`，本文不重复给修复命令。

---

## 0. 结论先行

**没有利用好官方栈，而是在官方栈旁边平行造了一套。** 插件确实接了三个官方缝：`ctx.subagents`（子代理运行时）、`ctx.sessionProjections`（投影注册）、`ctx.commands`（`/swarm` 斜杠命令）；但官方 0.2.2-rc.5 已经自带 Agent Teams、`subagent`/`subagent_fork`、`list_agents`/`send_message`/`wait_agent`、`team_task_*`、`subagent/model-selection-policy` + `list_subagent_models`、`ctx.worktrees`、`ctx.storageDomain`、action card 与完整的 Subagent/Team 前端入口。插件在任务板、名册、消息、等待、模型选择、UI 入口、UI→Host 操作通道、工作区八条线上重复实现；更严重的是把自定义 `swarm/*` 写进根会话日志，违反 0.2.2-rc.5 的“未知事件必须 `ignorable:true`”存档规则，导致重启后会话无法打开（P0）。官方 Team 任务板、模型授权策略、`subagentCatalog` 投影和官方 UI 入口基本没有用上。

真正属于插件增量价值的只有五点：**公共消息板（含 `#seq` 全量历史/`@mention` 路由）**、**按成员的已读/未读游标**、**批量/分片派发糖**、**运行中子代理的热模型切换**、**按 worker 的 git 工作区隔离与回收**。其中后两点目前还有策略绕过；前三点中的“等待”与“消息”也大部分可用官方 `wait_agent`/`send_message` 承担。

按优先级给出 5 条最高价值改进：

1. **P0：停止写 `swarm/*` 会话事件。** 改用官方 Team 任务事件（通过 `ctx.agentTeams`）、`appendPluginRecord`（技术上可行但仅限 experimental 包，见 §4.4）或 `ctx.storageDomain`（插件自有数据）。没有这一步，任何“重启可恢复”的宣传都不成立。
2. **P1：把“工作任务”迁到官方 `agentTeams` + `team_task_*`。** 插件 board 只保留“讨论/播报”语义；任务认领、依赖、CAS、写冲突提示交给 Team，避免把聊天当任务板。
3. **P1：名册/身份/限额对齐官方。** 根名从 `coordinator` 映射为官方 `lead`；worker 名正则对齐 `^[a-z][a-z0-9-]{0,31}$`；读取 Host 的 subagent 限额（`maxActiveSubagents` 默认 8）与 `maxDepth`（默认 1），不要自己写死 10/4。
4. **P1：模型选择走官方策略。** 新建 worker 用 `subagent/model-selection-policy` + `list_subagent_models` 校验；运行中切换用 `agent.model.select()`；删除不存在的 `ctx.subagents.selectModel` 分支（0.2.2-rc.5 没有该方法），冷 worker 切换在当前版本明确报“不支持”。
5. **P2：UI 改为官方组合。** 用 `useProjection('swarm')` 接收推送、把 board 放到官方 `conversation.session.header.actions.subagent.footer` 或 `conversation.session.panel.section`，写操作走 `commands.register` + `ctx.remote.commands.execute`；删掉 1.5s 轮询和 `/api/swarm.action` 自定义写通道，并给投影加 `wire.summary: false`。

---

## 1. 官方栈在 0.2.2-rc.5 的实际组成

### 1.1 已挂载的包与入口

`@deepseek-ai/dsh-base` 的 patch 已经把官方多智能体栈挂进基础组合：

- `dsh-subagent`、`dsh-agent-team`、`dsh-tool-agent-team`、`dsh-subagent-spawn-in-process`、`dsh-subagent-fork-in-process`、`dsh-tool-subagent-control`、`dsh-tool-subagent`（`subagent` 与 `subagent_fork` 两个实例）——`dsh-base/cordis.patch.yml:363-405`。
- `dsh-web-app` 又挂了 `subagent-model-selection-settings`、`dsh-client-ui-agent-team`、`dsh-client-ui-subagent`、`dsh-client-ui-settings-subagent`——`dsh-web-app/cordis.patch.yml:58,412-416,481-482`。
- Web/Desktop 的 `standard` preset 对 `subagent` 打开 `modelSelection: true` 与 `modelDiscovery: true`；`subagent_fork` 不开放模型选择（保持 fork 前缀复用）——`dsh-web-app/presets/standard.patch.yml:95-110`。

Live `Tool` 清单（本会话 `cordis_inspect_query`）同时可见：`subagent`、`subagent_fork`、`subagent_codex`、`list_agents`、`send_message`、`wait_agent`、`team_task_create/list/get/update`、`list_subagent_models`，以及插件的 `swarm`、`swarm_post`、`swarm_read`、`swarm_wait`。这直接证明官方控制面与插件控制面在同一 Agent 上并存。

> 取证限制：本次 Client `Slots.listSubTree` inspect 超时，UI slot 结论来自官方 `src/client/mount.ts`、官方 README 与插件 `src/client/index.tsx` 的源码，未用 live slot 树二次复核；Host Service/Tool/Config 为 live inspect。

### 1.2 三个关键“默认值”事实

- **Team 模式默认关闭。** 新会话（包括普通 fork）默认 `defaultEnabled: false`；用户需在根会话的模型/推理菜单里打开 “Use Agent Teams”，或由 `ctx.agentTeams.setEnabled(root, true)` 显式开启（`dsh-agent-team/README.md:28`）。任务 mutation 在 Team 关闭时直接报 `TEAM_DISABLED`（`dsh-agent-team/src/task-board.ts:43`）。
- **`interrupt_agent` 在标准 preset 中默认关闭。** `standard.patch.yml:95-98` 设置 `tool-subagent-control.config.interrupt: false`；本会话的 Tool 清单也确实没有 `interrupt_agent`。官方把“停止子代理”视为需要用户/配置授权的危险操作；插件却把 `kill` 暴露给模型。
- **Kill 不是官方一等能力。** 官方模型工具只有 `interrupt_agent`（默认关闭）与宿主侧 `ctx.subagents.interrupt()`；没有“永久销毁并禁止复用名字”的模型工具。插件的 `kill` 是宿主级 `interrupt + activation.dispose() + 工作区清理`，属于增量，但必须与官方“停当前 turn”区分，并加确认/配置门。

### 1.3 精确服务签名（Live Service 目录）

| 服务 | 关键方法（0.2.2-rc.5 实测） |
|---|---|
| `ctx.subagents` | `startActivation(spec)`、`rootOf(caller)`、`namesOf(agent)`、`resolveName(caller,name,signal)`、`waitForTreeWork(root)`、`sendMessage(sender,targetId,content,{signal})`、`interrupt(targetSessionId, authority)`、`drainDescendants(parents)`、`listDescendants(rootSessionId,signal?)`、`@Remote prompt`、`@Remote interruptByUser`、`registerProvider`、`getProvider`、`resolveMaxDepth` |
| `ctx.agentTeams` | `isEnabled(caller)`、`@Remote setEnabled(agent,enabled,signal?)`、`createTask(caller,request,signal?)`、`getTask(caller,id)`、`listTasks(caller)`、`updateTask(caller,request,signal?)` |
| `ctx.worktrees` | `create(agent,{name?,from?},signal?,onPhase?)`、`restore(agent,{path,branch,baseCommit,repositoryRoot},...)`、`cleanupOf(session,revision|null)` |
| `ctx.sessionProjections` | `register(definition)`、`snapshot(session,keys?)`、`onChanged`、`onEventChanged`、`checkpoint`、`restore`、`hydrate`、`summaryKeys()` |
| `ctx.agentDefaultModel` | `currentSelection()`、`saveSelection(next)` |
| `subagentModelSelection` | 无方法，是 Host 设置服务；配置 `enabled`/`allowedModels`，在 `agent/created` 时给新会话追加 `subagent/model-selection-policy` |
| `ctx.storage` / `ctx.storageDomain` | `storage.form(...)`、`storageDomain.open(spec)`、`get(name)`、`closeAll()` |
| `ctx.actionCards` | `register(kind)`、`record(agent,decision)`、`view(session)`、`@Remote act(agent,callId,verb,payload?)` |
| `ctx.commands` | `register(definition)`、`find(agent,name)`、`@Remote list(agent)`、`@Remote execute(agent,line,attachments,signal)` |

**重要缺口：** Live `ctx.subagents` 方法列表里**没有 `selectModel`**。插件 `service.ts:852` 的 `typeof this.ctx.subagents.selectModel === 'function'` 在 0.2.2-rc.5 恒为 false，实际走 `targetAgent.model.select()` 兼容分支（`service.ts:857-860`）；该分支只对“当前仍 live 的 Agent”有效，stopped worker 会直接报错（`service.ts:862-865`）。插件 README 说“热切换模型”，在 rc.5 上只对 live 子代理成立。

---

## 2. 能力对照表

> 重复度：高 = 官方已有同等/更强能力；中 = 语义重叠但插件有局部增量；低 = 仅少量重叠；无 = 官方确实没有。  
> 建议：直接复用 / 适配（包一层官方能力，保留插件糖）/ 保留（真增量）/ 移除 / 新增。

| # | 能力 | 官方 API / 工具（证据） | 插件实现（证据） | 重复度 | 建议 |
|---|---|---|---|---|---|
| 1 | 共享任务板（认领/完成/依赖/写范围/CAS） | `ctx.agentTeams` + `team_task_create/list/get/update`；`agentTeam` 投影；UI 在 Subagent 头部面板下方（`dsh-agent-team/src/index.ts:94-161`、`dsh-tool-agent-team/src/index.ts:117-234`、`dsh-client-ui-agent-team/README.md:28-40`） | 完全没有任务模型；只有自由文本 board（`SwarmBoardPost`，`projection.ts:56-65`）和 `swarm_post`/`swarm_read`（`tools.ts:249-343`） | 无（但插件用聊天代替了任务板） | **新增/适配**：工作任务走 Team；board 只做讨论层，不要宣称可替代任务板 |
| 2 | 队员发现与名册 | `list_agents` + `ctx.subagents.listDescendants()` + `subagentCatalog` 投影（`dsh-tool-subagent-control/src/list-agents.ts:44-97`、`dsh-subagent/src/projection-types.ts:92-108`） | 自维护 `members[]`、`lastReadSeq`、`unread`、`waitSince`、`killed`（`projection.ts:35-54`；`service.ts:1094-1162`） | 高（名册）/ 中（未读游标） | **适配**：名册从官方 catalog 派生；只把未读游标留在插件状态 |
| 3 | 派生子代理（名称/标签/cwd/预设/模型/深度） | `subagent` / `subagent_fork` 工具；`ctx.subagents.startActivation({provider,label,name,cwd,agentPreset,prompt,parent,delivery,agentOptions,maxDepth,signal})`（`dsh-tool-subagent/README.md:58-79`、`dsh-subagent/src/types.ts:1094-1160`） | `swarm add` 直接调 `startActivation`，自己实现批量/分片/fork/provider；`maxDepth: 4`、直接传 `agentOptions`（`service.ts:638-655`） | 高 | **适配**：保留批量/分片糖；其余参数与校验全部委托官方工具语义，不绕过策略 |
| 4 | 点对点消息/唤醒 | `send_message` + `ctx.subagents.sendMessage()`；inbox 投递；冷恢复由运行时负责（`dsh-tool-subagent-control/README.md:45-47`、`dsh-subagent/README.md:78`） | `swarm_post` 先写 board，再按 `@mention` 对目标 `sendMessage`；用户 mention coordinator 用 `root.steer`（`service.ts:703-805`） | 高（投递）/ 无（公开 board） | **适配**：投递/冷恢复复用官方；board 作为可选公共层，不替代 `send_message` |
| 5 | 等待 | `wait_agent`（下一 step inbox；10s–1h；清理/取消/插件卸载都处理；`dsh-tool-subagent-control/src/wait-agent.ts:84-117`） | `swarm_wait`：进程内 `waiters` Map，按 `since`/`mentions_only` 自建唤醒（`service.ts:345-418`） | 高（可被 `wait_agent` 覆盖） | **移除/适配**：先 `wait_agent`；若保留“任意 board 贴”语义，先把 board 提及转成 `sendMessage`，再等官方 inbox |
| 6 | 中断/停止 | `interrupt_agent`（祖先权限，标准 preset 默认关）+ `ctx.subagents.interrupt(target,{kind:'user'|'ancestor',agent})`；浏览器 Stop 走 `subagents/interruptByUser`（`dsh-tool-subagent-control/README.md:49-51`、`dsh-subagent/README.md:78`） | `swarm kill`：interrupt + `activation.dispose()` + 工作区删除 + 永久 tombstone；`/api/swarm.action` 还有 `interrupt`（`service.ts:907-1025`、`routes.ts:180-185`） | 中（软停是官方）/ 增量（硬销毁） | **拆分**：`stop` 复用 `interrupt_agent`；`kill` 作为 Host 高级操作，默认关、需确认、不可被普通 worker 调用 |
| 7 | 新建子代理的模型选择 | `subagent/model-selection-policy` + `list_subagent_models` + `subagent` 的 `provider/model/reasoning_effort` 字段；无 policy 时只允许父路由（`dsh-tool-subagent/README.md:77-79`、`dsh-tool-subagent/src/model-selection.ts:136-150`） | `swarm models` 直接 `llm.listProviders/listModels` 列全部；`swarm add model` 直接解析并塞 `agentOptions`（`service.ts:469-516,570-573,646-653`） | 高（列表/选择） | **适配**：删 `swarm models` 的全量列法，改用 `list_subagent_models`；`add` 前按 policy 校验，禁止越权路由 |
| 8 | 运行中子代理热切模型 | 官方没有模型级“热切”工具；`agent.model.select()` 是 Host API，写入 `model/selection`，只对 live Agent 的下一步生效（`dsh-agent/README.md:45-52`） | `swarm model`：先试不存在的 `ctx.subagents.selectModel`，再 fallback `targetAgent.model.select()`；stopped 报错（`service.ts:811-901`） | 中（`agent.model.select` 官方）/ 增量（模型面工具） | **适配**：保留为 opt-in 的“live 热切”；删除假 `selectModel` 分支；冷切换在 rc.5 明确 unsupported；切换前用官方 policy 校验 |
| 9 | 工作区隔离 | `ctx.worktrees.create/restore/cleanupOf`：从本地 commit 创建、进入当前 Session cwd、会话日志记录、Session 归档时回收；spawn 只接受 `cwd`（`dsh-experimental-worktree/README.md:35-41`、`src/types.ts:4-49`） | 直接 `execFile('git', ...)`：`worktree add` / `clone --local` 到 `~/.dsh/swarm-workspaces`，kill 时 `worktree remove`/`rm`（`workspace.ts:10,31-37,86-100,103-133`） | 中（Git worktree 概念）/ 增量（按 worker 预配） | **适配**：Git 走 `ctx.subprocess`/sandbox；记录创建；复用官方 `cleanupOf` 的归档语义；官方没有“给子代理预配 worktree”的 API，这点可作为增量保留并向上游提议 |
| 10 | 会话日志/投影持久化 | 官方事件词汇 + `ctx.sessionProjections`（`stateVersion`、`wire.view`、`init(header,inheritedEventCount)`、`wire.summary:false`）+ `ctx.storageDomain`（`dsh-session-projection/README.md:26-30,54,100,106`、`dsh-storage/README.md:12`） | 自定义 `swarm/*` 事件直接 `session.append()`；注册 `swarm` 投影；`init` 忽略 `inheritedEventCount`；`view` 每次新建对象；未设 `wire.summary:false`（`projection.ts:19-27,222-248`、`service.ts:155-157`） | 高（投影 API）/ 无（事件类型） | **替换**：禁止 `swarm/*`；工作状态走 `team/task`，board 走 storage 或 `plugin:` 记录；`wire.summary:false`；处理 fork 继承 |
| 11 | 前端入口 | Team 开关在模型/推理菜单；board 在根会话 Subagent 头部面板下方（`conversation.session.header.actions.subagent.footer`）；子代理导航由 `ui-subagent` 负责（`dsh-client-ui-agent-team/README.md:28-30`、`src/client/mount.ts:68-70`） | 另加 `conversation.view` 的 “Swarm” 大 tab、右侧栏 “Swarm Board” tab、`conversation.session.panel.section` 紧凑区（`client/index.tsx:54-62,75-103,135-149`） | 中（面板重叠/入口重复） | **适配**：board 放进官方 subagent footer 或 session panel；去掉/默认关闭独立大 tab；保留右侧栏作为可选 |
| 12 | UI→Host 操作通道 | 官方模式：Host service 方法 + 会话命令 `ctx.remote.commands.execute(sessionId,line,attachments)`；`@Remote` + `resources` 做权限（`dsh-client-ui-commands/src/client/service.ts:418-424`、`dsh-typert-protocol/README.md:30-45`） | 自定义 `/api/swarm.state`、`/api/swarm.messages`、`/api/swarm.action` 三个 fetch 路由；action 路由只按 body 的 `sessionId` 找 Agent（`routes.ts:44-195`） | 高（操作语义）/ 中（transport） | **适配**：写操作改注册内部命令并走 `commands.execute`；读用 projection + 历史分页路由；删除自定义 action 写路由 |
| 13 | 动作卡片 | `ctx.actionCards.register(kind)` + `propose_action`；卡片由模型在加载对应 skill 后提出，只在根会话、每 turn 一张、用户确认后才执行（`dsh-action-cards/README.md:38-46`） | 插件 UI 的 add/kill/model/post 是用户直接控制，不是模型提议 | 低 | **不适用**：管理面板不应走 action card；用命令/服务方法 |
| 14 | Agent 预设 | `subagent` 的 `agentPreset` / `allowedAgentPresets`；`ctx.agentPresets` 注册表（`dsh-tool-subagent/README.md:69-73`、`dsh-subagent/README.md:74`） | `swarm add` 只传 prompt，不接受 preset（`service.ts:519-698`） | 无 | **新增**：`swarm add` 增加 `preset` 参数，按角色复用官方 preset（reviewer/coder 等） |
| 15 | 根/子代理身份 | 根固定 `lead`；子代理名 1–32 位小写字母/数字/连字符、字母开头、`lead` 保留；全名是 `reviewer/checker`（`dsh-subagent/README.md:68`） | 根叫 `coordinator`；worker 正则允许数字开头/下划线、上限 24（`names.ts:6-9`） | 高（身份体系） | **适配**：`coordinator`↔`lead` 映射；名正则/保留字对齐官方；否则 `startActivation` 会拒绝 `2fast`/`code_reviewer` |
| 16 | 容量/深度 | Host `maxActiveSubagents` 默认 8（每棵树共享）；`maxDepth` 默认 1，工具可覆盖（`dsh-subagent/README.md:49,53`） | 自己 `maxLiveWorkers` 默认 10；`startActivation` 写死 `maxDepth: 4`（`service.ts:146,654`） | 高（限额）/ 冲突 | **适配**：读取官方限额；插件名额不得超过 `maxActiveSubagents`；`maxDepth` 不得越过 Host 策略 |
| 17 | 斜杠命令 | `ctx.commands.register` + `@Remote execute`（`dsh-commands`） | `/swarm [status|title|goal]`（`command.ts:15-91`） | 无（正确复用） | **保留**，并把它扩展成 UI 也能调用的内部命令族 |
| 18 | 完成通知 | 子代理 settle 后自动给父 Agent 发 completion notice；`subagent/end` 可观察（`dsh-subagent/README.md:171-185`） | `subagent/end` 监听：自动把最后文本镜像到 board，并做 “park guard” 补提醒（`service.ts:159-168,1439-1581`） | 中（通知）/ 增量（board 镜像） | **适配**：board 镜像保留；park guard 前先判断官方 completion notice 是否已唤醒，避免重复唤醒 |

### 2.1 重复度判断

- **高重复，应当直接复用或改为薄适配：** 任务板（1）、名册（2）、派生（3）、消息投递（4）、等待（5）、模型列表/新建模型选择（7）、UI 操作通道（12）、投影机制（10）、容量/深度（16）。
- **有真实增量，但必须包在官方能力上：** 公共消息板（4 的 board 部分）、未读游标（2）、批量/分片（3）、live 热切（8）、按 worker 工作区（9）、UI 可视化（11）。
- **官方没有、插件也没有：** 任务认领/CAS/依赖/写冲突提示（1）——这是最大的功能缺口；插件当前的自由文本 board 无法替代。
- **看起来像增量、实际与官方冲突：** `coordinator` 身份（15）、`interrupt + dispose` 的 kill（6）、`maxLiveWorkers/maxDepth`（16）。

### 2.2 官方 `team/*` 事件能否直接承载 board 语义（回应 Board `#4`）

结论：**不能直接承载“公共消息板”。** 官方事件词汇里只有任务板语义，没有自由消息板；而且 `team/*` 的写入方是 TeamService 的 journal，第三方不应绕过服务直接 `session.append`。

| 官方事件 | 载荷（`dsh-agent-team/src/types.ts:174-191`） | 能否当 board | 原因 |
|---|---|---|---|
| `team/task` | `{version:2, teamId, task:{id,revision,subject,description,status,ownerId?,ownerName?,blockedBy,writeScopes}}` | **只能当任务板，不能当聊天板** | 整快照 + 单调 revision + CAS；没有 author/mentions/消息类型；`subject` 上限 200、`description` 上限 16384（`task-board.ts` 的 `requiredText`）；UI 按任务列表渲染；直接 append 会绕过 journal 的授权/CAS，revision 不连续或依赖图非法时投影进入 `failure` |
| `team/member` | 历史 roster 快照（`version:2`） | **不能** | 已是历史记录；Team 投影明确忽略 roster/mailbox 记录（`dsh-agent-team/README.md:130-134`）；当前队员来自 `subagent/catalog` |
| `team/message/queued` / `team/message/delivered` | 历史 mailbox | **不能** | README：历史 queued 消息“remain readable but are never delivered or acknowledged”（`dsh-agent-team/README.md:203`）；当前发送走目标 Agent inbox，不再走 Team mailbox |
| `team/mode` | `{enabled:boolean}` | **不能** | 只是 Team 开关 |
| `subagent/catalog` | 子代理目录（父 Session 拥有） | **不能** | 名册/身份，不是消息 |
| `plugin:*` + `ignorable:true` | 插件自有记录（`appendPluginRecord`） | **技术上可以**，但仅限 experimental 包 | 见 §4.4；是“自定义持久记录”的唯一安全通道，但政策上保留给 `packages/experimental/` |
| `ctx.storageDomain` | 非会话 app data | **可以，但不是会话日志** | 官方推荐用于 workspace/session sidecar 等；需要自己定义 domain；模型可见内容仍需通过工具结果/官方事件进入会话 |

补充：

- `ctx.agentTeams` 是**唯一正确写入** `team/task` 的入口；它负责 Team 模式检查、CAS、journal、flush。直接 `session.append('team/task', ...)` 虽然事件类型已知、不会触发“打不开”，但会破坏 Team 的 revision/授权不变量，**不要做**。
- 如果目标是“任务 + 讨论”双板，正确拆分是：**Team tasks 承载可认领的工作项**，**board 承载讨论/播报**；board 不应伪装成 `team/task`，也不应把 `team/task.description` 当聊天内容。
- 如果一定要“消息板也进会话日志”，当前 0.2.2-rc.5 没有官方事件词汇；只能走 `plugin:` 记录（政策风险）或 storage（非会话）。这是产品层取舍，不是实现细节。

### 2.3 插件真正的增量价值（建议保留清单）

1. **公共消息板 + `@mention` 路由 + `#seq` 全量历史**：官方 `send_message` 是点对点 inbox，Team tasks 不是聊天；官方 UI 明确“No mailbox timeline”。这是最强的增量，但应定位为“讨论层”，并解决持久化合规。
2. **每成员 `lastReadSeq`/`unread`/stall hint**：官方只有 running/inactive 状态与任务状态，没有未读游标；可保留在插件自有状态。
3. **批量/分片派发糖**：`n`/`tasks[]` 是官方多工具调用的便捷封装；保留为纯 sugar，不另建生命周期。
4. **live 热切模型**：官方没有模型面工具；保留为 opt-in，但必须用 `agent.model.select` + 官方 policy，不伪造 `selectModel`。
5. **按 worker 工作区**：官方 `worktrees` 是“当前 Session 进入新 worktree”，没有“给子代理预配 worktree”的 API；保留，但 Git 必须走 `ctx.subprocess`/sandbox，且要能被官方归档回收。
6. **可视化**：官方 Team board 只读、无消息时间线；插件的 board 视图是增量，但入口应借用官方位置，而不是再造一个大 tab。

---

## 3. 关键缺陷与证据

### 3.1 P0：自定义 `swarm/*` 让存档会话打不开

证据链（与 Board `#4` 一致，补充精确行号）：

1. `Session.append(type,data)` 的 `createAppendEvent()` 只构造 `{type,seq,time,data,...surface}`，**没有 `ignorable`**（`dsh-session/src/index.ts:540-545`）。
2. 只有 `appendPluginRecord()` 的 `#appendRecord()` 会写 `ignorable: true`（`dsh-session/src/index.ts:498-502,929-943`）。
3. JSONL 读取每行都过 `assertV4RowAdmission(decoded, KNOWN_SESSION_EVENT_TYPES)`（`dsh-session-persistence-jsonl/src/format.ts:493-496`）；共享契约对未知且非 ignorable 的事件直接 `SessionFormatUnsupportedError`，消息是 “refusing to interpret the log”（`dsh-session-persistence/src/storage-contract.ts:75-77`）。
4. v3→v4 迁移同样拒绝未知非 ignorable 事件（`dsh-session-format-v3-to-v4/src/validation.ts:59-61`）。
5. `KNOWN_SESSION_EVENT_TYPES` 里没有 `swarm/*`（`dsh-session/src/known-event-types.ts`；Team 事件在 66-70 行，`swarm/*` 不在其中）。

插件把 `swarm/activate`、`swarm/title`、`swarm/member-added`、`swarm/member-model`、`swarm/member-killed`、`swarm/member-read`、`swarm/member-nudged`、`swarm/member-wait`、`swarm/post` 全部写进根会话（`projection.ts:19-27`；写入点如 `service.ts:424,448,463,687,868,989,1271-1288,1329-1337`）。`@coordinator` 已实测本机 54 个 session 中 4 个含 `swarm/*`，重启后将无法打开。

**影响：** 不只是“board 丢失”，而是整个会话（含根对话历史）无法加载；fork 继承更会把坏事件扩散到子会话。**任何功能改进都必须排在修复/迁移之后。**

**修复方向（三选一，按风险从低到高）：**

- **A（推荐，最小）：** 不再把 board 写会话日志；改内存 + `ctx.storageDomain`（或 `$DSH_HOME` JSON）保存，UI 继续走 GET 路由。代价是 board 不参与会话 fork/回放，但不会破坏会话。
- **B（技术可行、政策保留）：** 若必须进会话日志，用 `appendPluginRecord(session, 'plugin:swarm/...', data)`，它写 `ignorable:true`，可安全重开；但源码注释明确“Only production source under `packages/experimental/` may call this function”（`dsh-session/src/index.ts:482`），且格式迁移只 best-effort 保留（478-479）。第三方使用需要上游确认。
- **C（不推荐）：** 把 board 伪装成 `team/task`；见 §2.2，会污染任务板并绕过 CAS。

存量日志修复（给已写入的 `swarm/*` 行补 `ignorable:true`、处理 lock/投影缓存/fork）见 `host.md`；本文只强调：**新版必须先阻止继续写入，再执行修复，否则修了又写。**

### 3.2 模型选择策略被绕过

- 官方新建子代理的模型选择有 Session 授权：`subagent/model-selection-policy` 由 `subagentModelSelection` 在 `agent/created` 时写入；没有记录时只允许父路由；非法路由在工具边界被 `assertAllowedModelSelection()` 拒绝（`dsh-tool-subagent/src/model-selection-settings.ts:54-76`、`model-selection.ts:136-150`）。
- 插件 `addWorkers()` 直接把 `agentOptions` 传给 `ctx.subagents.startActivation()`（`service.ts:646-653`），**没有**读取 policy，也没有调用 `list_subagent_models` 的授权交集。任何能调用 `swarm add` 的 Agent 都可以给子代理选一个未被 Session 授权的路由。
- 插件 `swarm models` 直接枚举 `llm.listProviders()`/`listModels()`（`service.ts:469-516`），会显示未授权路由；官方 `list_subagent_models` 会按 Session policy 过滤（`dsh-tool-subagent/README.md:152-160`）。
- `ctx.subagents.selectModel` 在 0.2.2-rc.5 不存在（Live Service 目录）；插件 fallback 到 `agent.model.select()`（`service.ts:852-866`）虽能用，但只对 live Agent；stopped worker 直接报“upgrade to >=0.2.3”，与 README 的“热切换”承诺不一致。

### 3.3 身份/名称/限额与官方不一致

- 官方根名 `lead`，子代理名规则 1–32 位小写字母/数字/连字符、字母开头、`lead` 保留（`dsh-subagent/README.md:68`）。插件根名 `coordinator`，正则 `^[a-z0-9][a-z0-9_-]{0,23}$` 允许数字开头、下划线（`names.ts:6-9`）。
  - **具体 bug：** `swarm add name="2fast"` 或 `name="code_reviewer"` 能通过插件校验，但 `startActivation` 会以 `INVALID_AGENT_NAME` 拒绝；`name="lead"` 插件保留但官方 root 也叫 lead，语义冲突。
  - **身份分叉：** 插件系统提示让 worker `@coordinator`；官方 `send_message`/`list_agents` 只认 `lead`/全名/Session id。模型在同一会话里会看到两套称呼。
- 官方容量：`maxActiveSubagents` 默认 8，按树共享（`dsh-subagent/README.md:53`）；插件 `maxLiveWorkers` 默认 10（`service.ts:146`）。当官方先达到 8 时，插件仍会尝试第 9/10 个，收到 `ACTIVATION_LIMIT_REACHED`。注意：Live Service 目录没有直接列出 `maxActiveSubagents` 读取方法，不能假设 `ctx.subagents.maxActiveSubagents` 一定存在；保守做法是读取 Host 的 `subagent` 设置/配置，读不到就按 8 封顶。
- 官方深度：Host `maxDepth` 默认 1，工具可配（`dsh-subagent/README.md:49`）；插件写死 `maxDepth: 4`（`service.ts:654`），绕过 Host 策略，允许 worker 继续派生 helper。`ctx.subagents.resolveMaxDepth()` 是 live 方法，应优先用它。

### 3.4 投影用法只“形似”

- 官方要求 `init(header, inheritedEventCount)` 接收 fork 继承切点；`apply` 对非本单元事件返回**同一引用**；`wire.view()` 在值未变时返回**同一引用**；大视图用 `wire.summary:false` 排除出 Session 列表摘要（`dsh-session-projection/README.md:54,106`；官方 Team 投影实现见 `dsh-agent-team/src/projection.ts:107-124,210-217`）。
- 插件 `init: () => emptySwarmState(...)` 忽略 `inheritedEventCount`，fork 会把父会话的 board/member（含父会话的 child SessionId）整体继承；`wire.view` 每次都 `{...}` 新建（`projection.ts:222-248`）；`swarm` 视图没有 `wire.summary:false`，300 条 posts 会进入 Session 列表摘要，列表接口会被放大。
- 这不只是“性能”：fork 继承的 member 记录指向父树的 Session，`ctx.agents.get()` 找不到，`rootOf()` 也无效，UI 会显示幽灵成员；`stateVersion` 也没有随字段/语义变化升级的迁移策略。

### 3.5 UI 入口与操作通道重复/低效

- 官方入口：模型/推理菜单的 Team 开关 + 根会话 Subagent 头部面板（队员在上、共享任务在下）——`dsh-client-ui-agent-team/README.md:28-40`、`src/client/mount.ts:57-70`。官方明确 board 只读、无消息时间线、无 spawn/kill/模型控制（`dsh-client-ui-agent-team/README.md:89-90`）。
- 插件入口：`conversation.view` 大 tab（`client/index.tsx:54-62`）、右侧栏 tab（75-103）、`conversation.session.panel.section`（135-149）。同一屏出现“Swarm”大 tab + 右侧栏 Swarm Board + session panel Swarm，而官方 Subagent 面板又展示同一批子代理，信息重复、入口竞争。
- 读路径：`useSwarmState` 每 1.5s `fetch('/api/swarm.state')`，etag/delta/tail 只是降低开销（`useSwarmState.ts:5-7,156-187`）；官方投影本来就有 `onChanged`/`onEventChanged` 推送，客户端 slot props 也直接给 `useProjection`（官方 `TeamBoard.tsx:82-86` 即用 `useProjection('agentTeam')`）。插件的 session panel 已经用了 `useProjection('swarm')`（`SwarmPanel.tsx:17-19`），但 board tab 没有。
- 写路径：`/api/swarm.action` 只按 body 的 `sessionId` 取 Agent（`routes.ts:120-125`），没有 `@Remote` 的 `resources`/`remoteAccess` 检查；Desktop owner-only 场景可接受，共享 Host 场景是权限缺口。官方 `subagents.prompt` 的 live 签名显式带 `resources: { session: request => request.childSessionId }`，可作为对照。
- `actionCards` 不适用：它是“模型在加载 skill 后提出一张可选卡、用户确认后执行”的机制，只对根 Agent 生效（`dsh-action-cards/README.md:42-46`）；插件的 add/kill/model/post 是用户直接控制面板，正确通道是命令/服务，不是 action card。

### 3.6 工作区：概念对，通道不对

- 官方 `ctx.worktrees.create(agent,{name?,from?})` 会在调用者 Session 的当前 checkout 下创建 `.agents/worktrees/<name>`，通过 `ctx.workingDirectory.set()` **让当前 Session 进入该目录**；它记录到 Session 日志，归档时按策略回收（`dsh-experimental-worktree/README.md:35-41`）。它没有“给子代理创建但不改变当前 Session”的模式，因此插件的“按 worker 预配”确有增量。
- 但插件用 Node `execFile('git')`（`workspace.ts:10,31-37`），绕过 `ctx.subprocess`/`ctx.sandboxPolicy`/`ctx.fs`；在只读沙箱、受限文件策略或非本地执行世界里，行为与 Host 不一致。官方 worktree 的 README 明确“Git 和目录分配走 mounted subprocess/sandbox provider”（`dsh-experimental-worktree/README.md:51`）。
- `cleanupWorkerWorkspace()` 直接 `rm -rf`/`git worktree remove --force`（`workspace.ts:111-133`），没有官方“保留未提交改动/子模块/锁/ detached HEAD”的保护；误删风险高于官方 `cleanupOf()`。

---

## 4. 三条迁移路线

> 工作量按 1 名熟悉 DSH 的工程师估算，含测试/文档，不含存量日志修复。  
> “兼容性”只针对 0.2.2-rc.5；0.2.3+ 的 `selectModel` 等能力可能变化，需 feature-detect。

### 路线 A：最小改动（先止血，1–3 人日）

**目标：** 不再产生坏日志；保留现有 board UI/功能，但明确“board 不是会话日志的一部分”。

**改动：**

1. 删除 `projection.ts` 中 `swarm/*` 事件定义与 `sessionProjections.register`（`service.ts:155-157`）；新增 `SwarmStore`（进程内 Map + 可选 `$DSH_HOME/swarm/<rootId>.json`），`stateOf()` 从 store 读。
2. 所有 `root.session.append(SWARM_EVENT_*, ...)` 改为 store 写入；`ctx.sessions.flush` 调用保留与否按 store 实现决定。grep 验收：`rg "session\.append\(SWARM_EVENT|swarm/" src/host` 无命中。
3. UI 继续用现有 `/api/swarm.state` / `/api/swarm.messages` / `/api/swarm.action`（读路径不动）；board tab 改 `useProjection` 不可用（已无 projection），改为现有轮询；session panel 的 `useProjection('swarm')` 删除或置空。
4. 修 3 个硬 bug：worker 名正则对齐官方（`names.ts:9`）；`maxLiveWorkers` 改为读取 Host `subagent` 限额并保守按 8 封顶；`maxDepth` 不写死 4（优先用 `ctx.subagents.resolveMaxDepth()`）。
5. `swarm add`/`swarm model` 前读取 `subagent/model-selection-policy` 并按官方规则校验；`swarm models` 改用 `list_subagent_models` 的授权交集（若服务不可用则只显示父路由）。
6. README 去掉“持久化/across restarts”承诺；说明 board 为进程内协调层，重启丢失。存量日志修复按 `host.md` 执行，且必须先于新版本写入。

**风险：** board 重启丢失；现有用户 board 历史无法恢复（只能从坏日志中人工导出）；UI 仍是 1.5s 轮询。  
**兼容性：** 不引入任何 `@deepseek-ai/*` import，0.2.2-rc.5 可直接跑；`@Remote`/typert 不涉及。  
**验收：** 新 session 的 JSONL 无 `swarm/*`；重启后根会话可打开；board 仍可 post/read；Team 工具不受影响。

### 路线 B：中等（适配官方栈，2–3 周）

**目标：** 任务归 Team，讨论归 board，控制归官方 subagent 工具；插件变成“Swarm 视图 + 少量糖”。

**改动：**

1. **任务层：** `swarm add` 成功后可选调用 `ctx.agentTeams.createTask()`（需先 `setEnabled(root,true)`，并提示用户 Team 模式会加 `team:policy` 与任务 token）；`swarm status` 合并 `team_task_list` + `listDescendants` + board 未读；`kill` 前提示未完成任务。
2. **名册：** 删除自维护 `members[]` 作为权威源；从 `ctx.subagents.listDescendants(root.id)` + `subagentCatalog` 投影派生名称/标签/状态；插件只保存 `lastReadSeq`/`unread`/`wakeMode` 等 board 游标，key 用 `sessionId`。
3. **消息/等待：** 保留 `swarm_post` 的 board 写入 + `@mention` 投递；`swarm_wait` 改为 `wait_agent`（board mention 已经 `sendMessage`，官方 inbox 会醒）；删除进程内 waiter Map。
4. **模型：** 新建走官方 policy + `list_subagent_models`；live 热切保留 `agent.model.select`，冷切换明确报错；删除 `ctx.subagents.selectModel` 假分支。
5. **UI：** board 主体放进 `conversation.session.header.actions.subagent.footer`（与官方 TeamBoard 同级/相邻）或 `conversation.session.panel.section`；独立大 tab 默认关闭/移除；live 数据用 `useProjection('swarm')`（若保留小投影）或官方 `useSessions`；写操作注册 `swarm-ui` 命令，客户端 `ctx.remote.commands.execute(sessionId, '/swarm-ui ...')`。
6. **持久化：** 采用 `ctx.storageDomain` 的 `swarmBoard` domain（帖子、seq、author、mentions）或 `appendPluginRecord`（若上游允许）；不再写 `swarm/*`。若保留投影，只放小视图并 `wire.summary:false`。
7. **工作区：** Git 改走 `ctx.subprocess`/sandbox；保留按 worker 预配；记录 `worktree` 创建以便归档；或对 root-level 场景改用 `ctx.worktrees`。

**风险：** Team 模式切换会改变系统提示/工具集与 token；board 迁移需要一次性导入；UI 重写；`storageDomain`/`defineDomain` 需要新增 host 依赖并验证解析。  
**兼容性：**

- `ctx.agentTeams`、`ctx.subagents`、`ctx.commands`、`ctx.storageDomain` 在 0.2.2-rc.5 均 live。
- `ctx.worktrees` live，但“给子代理预配”仍需自建。
- `@Remote` 的 Host marker 可用；**typed client `/remote` 生成物不可用**（见 §4.4），所以 UI 写操作优先走 `commands.execute`。
- 需要新增 `@deepseek-ai/dsh-storage-domain`（以及可能的 `dsh-session`）peer/dev 依赖；当前插件没有声明，profile `node_modules` 也没有这些包（只有 `dsh-tool-subagent` 等少数），不能假定能 import。

**验收：** 同一任务既能通过 `team_task_*` 认领，也能在 board 讨论；`list_agents` 与插件 roster 名称一致；`wait_agent` 能等到 board mention；UI 只有一个主入口；新日志只有官方事件/`plugin:` 记录。

### 路线 C：彻底（薄适配/上游，4–6 周）

**目标：** 官方状态是唯一权威；插件只保留“Swarm 编排糖 + 视图”，或把“公共消息板”作为 DSH 上游能力贡献。

**改动：**

1. 删除插件自有 roster/board 持久化/投影；所有 durable state 只用 `team/task` + `subagent/catalog` + 可选 `plugin:` 记录。
2. `swarm` 工具退化为官方工具的批量/分片封装（内部调用同一 Host service，不另建生命周期）；`swarm_post`/`swarm_read` 只读写 board 存储；`swarm_wait` 删除，统一 `wait_agent`。
3. 模型/工作区/预设全部走官方：`subagent` route fields、`agent.model.select`、`ctx.worktrees`、`agentPreset`。
4. 前端只做两个官方 slot 的贡献（subagent footer + session panel），不做大 tab；所有写操作走命令；读用 projection。
5. 如果“公共消息板”确实是产品必需，向 DSH 提议一个官方 `message board` 能力（事件词汇 + 投影 + 权限 + UI），而不是第三方自定义事件。

**风险：** 最高；用户可见行为变化（根名、任务板、入口）；依赖上游 API 稳定性；可能失去 Antigravity 风格的自由聊天板。  
**兼容性：** 0.2.2-rc.5 只能做到“薄适配 + storage”，做不到“完全无自建持久化”之外的上游级复用；`@Remote` typed client 仍需上游 generator 或 vendoring。  
**验收：** 卸载插件后，官方 Team/Subagent 仍完整可用；插件重装不迁移任何私有事件。

---

### 4.4 兼容性专答：`@Remote` 与 typert 生成对第三方开放吗？

**Host 侧：部分开放。** `@deepseek-ai/dsh-typert-protocol` 是已安装包，`@Remote`/`@RemoteScope` 只是把 marker 写到 Service prototype；Gateway 的 source-mode fallback 会读 `remoteMethods(service)`（`dsh-typert-protocol/README.md:30-45,104-108`）。因此第三方**理论上**可以声明 Host `@Remote` 方法，并让 Gateway 通过 SRC marker 调用。

**Client 侧：不完整。** 官方 Client 只能调用 `ctx.remote` 上由 `./remote` 产物 `$mount()` 进来的 namespace（`dsh-typert-protocol/README.md:88`、`dsh-typert.md` 的 Consumer Remote 段）。生成这些产物需要 Typert generator；运行中的 `@deepseek-ai` 包列表里**没有 generator**（只有 protocol/registry/loader），文档指向源码仓库 `packages/typert/generator`。没有 generator，就没有 typed client 方法；第三方要自己 hand-write contribution 或 vendoring 生成物，成本和版本风险都高。

**Typert loader：** 它只自动注册能 resolve 且导出 `./typert` 的包（`dsh-typert-loader/README.md:28-53`）。第三方 bundle 若没有生成物，不会得到 strict 注册；Gateway 会用 SRC fallback，但这不解决 Client namespace 缺失。

**因此本报告的建议是：**

- **UI→Host 写操作优先 `commands.register` + `ctx.remote.commands.execute`**。`commands.execute` 是官方已生成、所有 Web/Desktop Client 都可用的入口；客户端实现见 `dsh-client-ui-commands/src/client/service.ts:418-424`。这正好符合 `references/user-actions.md` 的“一个操作、两个调用者”：Host service 方法 + 命令 + Agent tool。
- **需要强类型/流式/权限资源时再考虑 `@Remote`**；采用前先确认能否接受 vendoring 生成物或推动上游；不要假设第三方可以 `import '@deepseek-ai/dsh-typert-protocol'`——当前插件没有声明该依赖，profile 也没有对应包，Node 解析不会自动落到 `app.asar/dsh/node_modules`。
- **`appendPluginRecord` 的第三方可用性：** 函数本身是 export（`dsh-session/src/index.ts:498`），但源码注释明确只允许 `packages/experimental/` 调用（482 行），且格式迁移只 best-effort 保留（478-479）。加上 `@deepseek-ai/dsh-session` 当前不在 profile `node_modules`，直接 import 会失败；除非声明 peer/dev 依赖并实测 loader 解析。**不建议把它当作 0.2.2-rc.5 第三方稳定 API。**
- **`ctx.subagents.selectModel`：** 0.2.2-rc.5 **不存在**。任何“冷切换模型”的实现都必须 feature-detect；当前版本只能对 live Agent 调 `agent.model.select`（`dsh-agent/README.md:45-52`）。
- **`ctx.worktrees`：** live，但 API 是“当前 Session 进入 worktree”；给子代理预配仍需自建，且要走 sandbox/subprocess。

---

## 5. 建议实施顺序（把风险摊开）

1. **第 0 步（阻断）：** 加日志扫描/启动自检：发现 `swarm/*` 就警告并引导 `host.md` 修复；新代码禁止 `session.append('swarm/...')`。CI 加一条 grep 门禁。
2. **第 1 步（P0）：** 路线 A 的 1–3 项（store 化 + 去掉 projection/事件）。先让“重启能开”成立，再谈功能。
3. **第 2 步（P1）：** 身份/限额/模型策略对齐（A 的 4–5 项），这三个是低工作量、高收益，能立刻减少与官方栈的冲突。
4. **第 3 步（P1）：** 任务层接 `agentTeams`，board 明确定位为讨论层；`swarm_wait` → `wait_agent`。
5. **第 4 步（P2）：** UI 入口与写通道迁移到官方 slot/命令；删除轮询与自定义 action 路由。
6. **第 5 步（P2）：** 工作区走 sandbox/subprocess；评估是否把“按 worker worktree”贡献给官方。

---

## 6. 证据索引

### 6.1 Live 取证（本机 0.2.2-rc.5）

- `cordis_inspect_query` Host `Service` 目录：`subagents`、`agentTeams`、`worktrees`、`sessionProjections`、`agentDefaultModel`、`subagentModelSelection`、`storageDomain`、`actionCards`、`commands`、`tools` 的方法签名（见 §1.3）。
- `cordis_inspect_query` Host `Tool` 清单：`team_task_create/list/get/update`、`subagent`、`subagent_fork`、`list_agents`、`send_message`、`wait_agent`、`list_subagent_models` 与插件 `swarm*` 并存；标准 preset 下无 `interrupt_agent`。
- `cordis_inspect_query` Host `Config` 目录：`dsh-typert-loader` 等已挂载；`subagent`/Team 相关 row 存在。

### 6.2 官方包/源码

- 组合：`dsh-base/cordis.patch.yml:363-405`；`dsh-web-app/cordis.patch.yml:58,412-416,481-482`；`dsh-web-app/presets/standard.patch.yml:95-110`。
- 事件词汇：`dsh-session/src/known-event-types.ts:66-70`；`dsh-session/src/index.ts:478-502,540-545,929-943`。
- 存档拒绝：`dsh-session-persistence/src/storage-contract.ts:75-77`；`dsh-session-persistence-jsonl/src/format.ts:493-496`；`dsh-session-format-v3-to-v4/src/validation.ts:59-61`。
- Team：`dsh-agent-team/src/index.ts:46-161`；`src/types.ts:174-191`；`src/projection.ts:107-124,210-217`；`src/task-board.ts:43,128-130`；`dsh-tool-agent-team/src/index.ts:117-234`；`dsh-agent-team/README.md:28,38,73-83,130-134,195-203`。
- 子代理：`dsh-subagent/README.md:49,53,61,68,74,78,171-185`；`dsh-subagent/src/types.ts:1094-1160`；`dsh-tool-subagent/README.md:58-79,152-160`；`dsh-tool-subagent/src/model-selection-settings.ts:54-76`；`dsh-tool-subagent/src/model-selection.ts:136-150`；`dsh-tool-subagent-control/src/list-agents.ts:44-97`；`src/wait-agent.ts:84-117`；`README.md:45-60`。
- Agent/模型：`dsh-agent/README.md:28,45-52`。
- 工作区：`dsh-experimental-worktree/README.md:35-41,51,85-92`；`src/types.ts:4-49`。
- 投影/存储：`dsh-session-projection/README.md:26-30,54,100,106`；`dsh-storage/README.md:12,28-32`；`dsh-storage-domain/README.md:28-32,49-55`。
- 动作卡片：`dsh-action-cards/README.md:38-46`；`dsh-client-ui-action-cards/README.md:30-32`。
- UI：`dsh-client-ui-agent-team/README.md:28-40,89-90`；`src/client/mount.ts:57-70`；`src/client/TeamBoard.tsx:82-86`；`dsh-client-ui-subagent/README.md:28-40`。
- 命令/Remote：`dsh-client-ui-commands/src/client/service.ts:418-424`；`dsh-typert-protocol/README.md:30-45,88,104-108`；`dsh-typert-loader/README.md:28-53`；`dsh/docs/subsystems/typert.md`。
- 第三方依赖规则：`dsh/docs/user/develop/basic/publish.md:105-107`。

### 6.3 插件源码

- 事件/投影：`src/host/projection.ts:19-27,56-65,99-220,222-248`；`src/host/service.ts:155-157,424,448,463,687,868,989,1271-1288,1329-1337`。
- 派生/模型/kill：`src/host/service.ts:469-516,519-698,703-805,811-901,907-1025`；`src/shared/types.ts:235-292`。
- 工作区：`src/host/workspace.ts:10,31-37,86-100,103-133`。
- UI/路由：`src/host/routes.ts:44-195`；`src/client/index.tsx:54-62,75-103,135-149`；`src/client/useSwarmState.ts:5-7,156-187`；`src/client/SwarmPanel.tsx:17-19`。
- 名称/工具：`src/shared/names.ts:6-9`；`src/host/tools.ts:56-134,249-343,345-402`；`README.md:7-20`。

---

## 7. 一句话给 `@coordinator`

**先把 `swarm/*` 从会话日志里拿掉（P0），再把“任务”交给官方 Team、“控制”交给官方 subagent 工具、“讨论”留成可选的 board 存储；插件真正的卖点只剩公共消息板/未读游标/批量派发/live 热切/按 worker 工作区，而不是一套平行多智能体栈。**
