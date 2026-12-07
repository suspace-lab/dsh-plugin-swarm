# dsh-plugin-swarm 客户端能力审计（对照 DSH 0.2.2-rc.5 官方 Client 插件契约）

> 审计对象：`dsh-plugin-swarm@0.1.2`（HEAD `ffea84e`）的 `src/client/*`、`package.json` 的 `dsh.client`/`exports`、`build.mjs`。
> 审计方式：只读。未改 `src/`、未装依赖、未改 profile。
> 取证基线：本机运行中的 **DeepSeek Harness 0.2.2-rc.5**，官方包位于
> `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/`（下文简写 `@deepseek-ai/<pkg>`，行号均指该安装目录内的文件）。
> 仓库行号以 **HEAD `ffea84e`** 为准；审计期间工作区已有 `@coordinator` 未提交的 Board 滚动修复（`src/client/styles.ts` / `lib/client.js`），见 P1-2 的专门说明。

---

## 0. 结论摘要

**总体判断：客户端“入口形状”基本正确，但只利用了 DSH Client 能力面的约一半。**
模块加载器包装、`dsh.client` 声明、`conversation.view` 与 `sidebar.right.pane.tab` 的 Slot 注册方式、`ctx.slots.inject(owner, factory)` 的归属模型都是对的；问题集中在**注册到了不存在的 Slot、把推送型 projection 当成 HTTP 轮询、没有接入 Theme/Locale 两套官方 UI 基础设施、以及手写松类型掩盖了契约漂移**。

| 级别 | 数量 | 条目 |
|---|---|---|
| **P0** | 0 | 没有发现会导致崩溃/丢数据的客户端缺陷（真正 P0 在 Host 侧：`swarm/*` 非 ignorable 事件导致会话打不开，见 Board #4，不在本报告范围） |
| **P1** | 7 | ①`conversation.session.panel.section` 不存在、注册永久空转；②`conversation.view` 高度/滚动模型错误 + 双 composer；③HTTP 轮询取代 projection 推送；④Theme token 全部走不存在的 `--color-*`/`--font-*`；⑤完全没有 Locale 接入；⑥手写松类型导致契约漂移无法被类型检查发现；⑦测试把“不存在的 Slot”断言为成功 |
| **P2** | 13 | 见 §2.8 起的逐条 |

**最高价值的 5 条修复**（按 ROI 排序）：

1. 删除 `conversation.session.panel.section` 注册（或改挂到真实存在的 `conversation.session.header.utilities`），并让测试只允许“已声明 Slot 白名单”（P1-1 / P1-7）。
2. `useSwarmState` 改为 `useProjection('swarm')` 驱动，HTTP 仅保留“模型列表/运行时状态”按需刷新（P1-3）。
3. `styles.ts` 的 token 层整体换成 `--dsw-alias-*`（映射表见 §3），消除 `Canvas`/`currentColor`/硬编码状态色（P1-4）。
4. 接入 `ctx.locale.register(NS, {zh, en})` + 每次 `slots.register` 带 `locale: NS`，先覆盖 30 个高频文案（P1-5）。
5. 把 `DshClientContext` 换成官方 `Context` + 各 owner 包的 `declare module` 类型，让 `openTab(kind, sessionId)`、不存在的 Slot 这类错误在 `tsc` 阶段失败（P1-6）。

---

## 1. 取证环境、方法与限制（诚实声明）

### 1.1 已完成的静态取证

```bash
# 列官方包（asar 内必须用 Electron 的 Node）
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" -e \
  "console.log(require('fs').readdirSync(process.env.DSH_INSTALL_DIR + '/node_modules/@deepseek-ai').join('\n'))"
# => 340 个 @deepseek-ai/* 包；其中没有 dsh-client-ui-slots 的独立目录（官方只做 type-only import）；
#    dsh-client-store / dsh-client-ui-primitives / dsh-client-ui-dockkit 也不在磁盘上，
#    但官方 bundle 直接 require 它们 —— 由浏览器 PLATFORM_MODULES 模块表提供。

# 检查构建产物的真实 require
node -e "const s=require('fs').readFileSync('lib/client.js','utf8'); console.log([...new Set([...s.matchAll(/require\(\"([^\"]+)\"\)/g)].map(m=>m[1]))])"
# => [ 'react', 'react/jsx-runtime' ]   （仅两个平台模块）
```

对照的官方源码/README（全部在 `@deepseek-ai/<pkg>/` 下）：

- `dsh-client-ui-sidebar-right/README.md`、`src/client/contract/slots.ts`、`src/client/tab-registry.ts`、`src/client/service.ts`、`src/client/shortcuts.ts`
- `dsh-client-ui-conversation/src/client/contract/slots.ts`、`skeleton/ConversationRoot.module.css`、`skeleton/ConversationContent.tsx`
- `dsh-client-ui-trajectory/src/client/TrajectoryView.tsx`、`src/client/views.module.css`
- `dsh-client-ui-renderer/src/client/registry.ts`、`src/client/scoped-slots.tsx`（Slot 运行时）
- `dsh-client-ui-session/src/client/index.ts`（Session 标准 props）
- `dsh-client-shortcuts/src/client/types.ts`、`src/binding.ts`
- `dsh-client-locale/README.md`、`dsh-client-ui-chat/src/client/apply.ts`（Locale 官方写法）
- `dsh-client-modules/README.md`（模块表 / `external` 语义）
- `dsh-client-ui-theme/src/styles/base.css`、`design-platform.css`（token 的唯一来源）

必读文档：`dsh-doc` 技能的 `references/ui-plugin.md`、`practices.md`、`plugin-development.md`、`verification.md`、`host-plugin.md` 均已读。

### 1.2 未能完成的实时取证（重要）

本会话中我自己的 **Client 侧 Cordis Inspect 调用不可用**：

- `cordis_inspect_query(platform=client, provider=Theme|Service, method=listTokens|listService)` → `timed out after 10000ms`；
- `provider=Slots, method=listSubTree` → `Slots.listSubTree rejected input: "input" must be an object`（工具入参被序列化成字符串，属于当前 harness 的调用层问题，非 Slot 树的返回）。

**但 `@coordinator` 已在同一台机器上取得实时 Slot 树/Theme token，以下作为已确认事实直接引用**（本报告不再重复探测）：

- `conversation` 子树下**没有** `conversation.session.panel.section`；实时树里只有
  `conversation.session`、`conversation.session.header`、`conversation.session.header.actions.subagent.footer`、
  `conversation.session.header.corner`、`conversation.session.header.lineage`、`conversation.session.header.utilities`、
  `conversation.session.header.views.actions`、`conversation.view`、`conversation.chat.*`。
  → `SwarmPanelSection` 的注册从未发生（表现上等价于“被静默丢弃”；更精确的机制见 P1-1 的 `inject` 语义）。
- `sidebar.right.pane.tab` 是 **keyed** Slot，实时树显示 `keyDomain: open, none taken yet`。
  → 插件用 `key = 'dsh-plugin-swarm'`（= 自己的 tab definition `id`）是合法且首占，key 域选对了（§P1-1 之外的一个“做对了”的点）。
- Theme 实时 token **只有** `--dsw-alias-*` + `--dsw-specific-sidebar-fill`，
  **没有** `--color-*` / `--font-*`。→ 与 §3 的源码结论（design-platform.css 中的 alias 全集）一致。

其余结论来自 **0.2.2-rc.5 安装目录内的官方源码与 README**（对“当前版本契约”而言这是权威来源），并用静态推理给出“注册是否会落地”的证明。
按 `references/verification.md` 的要求，这里明确：**未做浏览器内视觉验证**，也不声称做过。

### 1.3 审计期间工作区有并发改动

`git status` 显示 `src/client/styles.ts`、`lib/client.js`、`lib/client.js.map` 已被修改（Board 滚动修复，未提交），新增 `tests/client-styles.test.ts`、`scripts/`。本报告对 `styles.ts` 的引用行号以 **HEAD** 为准，并在 P1-2 单独评价这次修复的方向与“calc vs 官方 overlay 契约”的取舍。

---

## 2. 逐项发现

### P1-1 `conversation.session.panel.section` 在 0.2.2-rc.5 中根本不存在 → 注册永久空转

**证据**

- `src/client/index.tsx:134-149`：

  ```ts
  // 2. Compact Session Panel Section (auto-activates on DSH >= 0.2.3-alpha)
  ctx.slots?.inject('conversation.session.panel.section', () => ctx.slots!.register(
    { name: 'conversation.session.panel.section', id: 'dsh-plugin-swarm', order: 240, label: () => 'Swarm' },
    (props) => <SwarmPanelSection ... />,
  ))
  ```

- 对安装目录内 **340 个 `@deepseek-ai/*` 包的全部 `src/`** 做字面量搜索：`conversation.session.panel.section` **0 命中**（脚本见 §8）。
- Slot 运行时的语义（`dsh-client-ui-renderer/src/client/registry.ts:194-270`）：
  `inject(key, callback)` 先 `subscribeDeclaration(key)`，再 `reconcile()`；`specDynamic(key) === undefined` 时**直接 return**，callback 永远不执行；等一个永远不出现的声明，也不会报错。
  即：**静默不注册**，不是“注册后被丢弃”。
- 对照官方真实 Slot 表：`dsh-client-ui-conversation/src/client/contract/slots.ts:285` 有 `'conversation.view'`，但整个 `SlotMap` 里没有 `session.panel.section`；官方 session 面板的扩展位是 `conversation.session.header.actions/utilities/corner`（同文件 253-281）。

**影响**

- `SwarmPanelSection`、其 `useProjection('swarm')`、以及 `onOpenBoard` 全部是死代码；README/注释宣称的“DSH >= 0.2.3 自动激活的紧凑面板”在 0.2.2-rc.5（本机运行版本）不存在。
- 不会崩溃、不会报错，所以测试与人工都容易误判为“已生效”。

**修复建议**

1. 若目标版本就是 0.2.2-rc.5：删除这段注册与 `SwarmPanel.tsx`；把“紧凑入口”改挂到真实存在的 `conversation.session.header.utilities`（一个 24px 图标按钮，点击 `sidebarRight.openTab('swarm')`），或只保留右侧栏 tab。
2. 若要兼容未来版本：用 `ctx.slots.spec('conversation.session.panel.section')` 先探测再注册；但 `spec()` 是 0.2.2 已存在的运行时方法（`registry.ts:452-454`），可以安全做特性探测。

**补丁草案**

```ts
// src/client/index.tsx —— 删除 134-149 行；需要紧凑入口时改为：
ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
  name: 'conversation.session.header.utilities',
  id: 'swarm-open',
  order: 30,
  locale: NS, // 见 P1-5
}, SwarmOpenButton))
// SwarmOpenButton 只渲染一个带 aria-label 的图标按钮：
// onClick={() => ctx.sidebarRight.openTab('swarm')}
```

---

### P1-2 `conversation.view` 的高度/滚动模型错误：Board 的 feed 没有滚动容器，且与宿主 composer 形成“双输入框”

**证据**

- `src/client/styles.ts:37-49`（HEAD）：

  ```css
  .sw-root { position: relative; display:flex; flex-direction:column; height:100%; min-height:0; ... }
  .sw-feed { flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; ... }  /* 556-563 */
  .sw-composer { ... border-top:1px solid var(--sw-border); flex-shrink:0; }            /* 695-700 */
  ```

- `conversation.view` 的容器不是“有确定高度的面板”，而是宿主 transcript 滚动体里的一个 flex 子项：
  - `ConversationRoot.module.css:508-512`：active 阶段 `.viewArea { flex:1 0 auto; min-height:auto; }`
  - `ConversationRoot.module.css:485-500`：`.scrollBody { flex:1; min-height:0; overflow-y:auto; }`
  - `ConversationRoot.module.css:554-589`：**只有** View 在自己的根节点上声明 `data-conversation-composer-overlay` 时，宿主才把 `.viewArea` 改成 `flex:1 1 0; min-height:0; overflow:hidden`，并把 composer seat 绝对定位叠在 View 上。
- 官方 View 的做法：`dsh-client-ui-trajectory/src/client/TrajectoryView.tsx:545` 的根节点带 `data-conversation-composer-overlay=""`；`views.module.css:1-25` 的 `.root` 自己 `height:100%; min-height:0; overflow:hidden`，并用 `--dsh-composer-height` 给底部留出 `calc(var(--dsh-composer-height,152px) + 16px)` 的 clearance。
- 宿主会发布两个测量值：`ConversationContent.tsx:45-66` 在 composer seat 的父节点（scrollBody）上写 `--dsh-composer-height` 和 `--dsh-conversation-viewport-height`。
- 宿主 composer 对**所有** View 都是常驻的：`ConversationContent.tsx:140-147` 明确注释 “The bar is ONE session-maybe slot rendered unconditionally”，`conversation.composer.bar` 不随 View 切换消失。

**影响（用户可见）**

- 没有 `data-conversation-composer-overlay` 时，`.viewArea` 高度是 auto，`.sw-root { height:100% }` 百分比解析为 auto；`.sw-feed` 的 `flex:1` 没有可分配高度，**整块 Board（header+roster+所有消息+composer）被撑高，滚动发生在宿主的 `.scrollBody` 上**，而不是 Board 自己的 feed。表现为：Board 头部/输入框随 transcript 一起滚走；宿主 composer 是 sticky 的，会盖住 Board 底部。
- 即使给 `.sw-root` 一个确定高度，宿主 composer 仍然常驻（所有 View 共享 resident composer），而 Board 又渲染了自己的 `.sw-composer` → 同一屏出现**两个输入框**（一个发给 agent，一个发到 board），用户无法区分。
- 这正是审计期间未提交修复在处理的“滚轮无效、拖右滚动条才行”现象：`overscroll-behavior: contain` 在自身不可滚动的容器上吞掉了滚轮事件。

**对进行中修复的评价**

未提交的 `height: calc(var(--dsh-conversation-viewport-height, 100%) - var(--dsh-composer-height, 0px))` 方向是**正确**的：
它读的是官方 `ConversationContent` 真实发布的两个变量（0.2.2-rc.5 已存在），能给出确定高度，并让 feed 真正可滚。它也正确删掉了 `.sw-feed` 的 `overscroll-behavior: contain`——非滚动容器上的 `contain` 会吞 wheel，正是“滚轮无效、拖右滚动条才行”的直接原因。

**与官方 `data-conversation-composer-overlay` 契约的取舍（重点）**

| 维度 | 官方 overlay 契约（Trajectory） | 当前 calc 方案 |
|---|---|---|
| 根节点 | `data-conversation-composer-overlay=""`（`TrajectoryView.tsx:545`） | 无属性，只读两个变量 |
| 宿主布局 | `.viewArea` 被改成 `flex:1 1 0; min-height:0; overflow:hidden`（`ConversationRoot.module.css:570-574`），composer seat 绝对定位叠在 View 上（`:576-589`） | `.viewArea` 仍是 `flex:1 0 auto; min-height:auto`（`:508-512`），Board 用 calc 自己占住 composer 之上的带 |
| 底部留白 | View 自己写 `--dsh-trajectory-bottom-clearance: calc(var(--dsh-composer-height,152px) + 16px)`（`views.module.css:30-31`），内容在浮层 composer 下滚过 | 不需要留白：宿主 composer 在 Board 下方，不覆盖 |
| 滚动归属 | View 拥有自己的 scroller（官方注释：`ConversationRoot.module.css:562-564` “The view owns its own scrollers”） | Board 的 `.sw-feed` 拥有 scroller，但外层 `.scrollBody` 仍是 `overflow-y:auto`；靠高度精确相等避免双滚动 |
| 依赖 | 公开属性 + 公开变量 | 两个**非公开**的 inline 变量（`ConversationContent.tsx:59-63` 的 `style.setProperty`），属于实现细节，跨版本有漂移风险 |
| 双 composer | 若 View 自己还有 composer，会被宿主 composer 覆盖得更糟 | 宿主 composer 在下方，两个 composer 并排但至少都可见 |
| 适用前提 | **View 没有自己的 composer**（Trajectory 正是如此） | View 需要保留自己的 composer |

**结论**：在“Board 必须自带 composer”的前提下，calc 方案是当前版本更务实、用户可见效果更好的选择，修复方向正确；官方 overlay 方案则是“View 不应自带 composer”的契约，Trajectory 就是范例。
因此建议：**短期保留 calc（并保留 `100%` 兜底）；中期按 P1-2 方案 B 把完整交互移入右侧栏 tab、让 `conversation.view` 变成无 composer 的只读视图，再切回官方 overlay 契约**。
注意：**不要同时**加 `data-conversation-composer-overlay` 和 calc（会双重扣减 composer 高度，内容被裁掉）；若切 overlay，应把根高度改回 `100%` 并用 `padding-bottom: calc(var(--dsh-composer-height,0px) + 8px)` 留白。

**修复建议（二选一）**

- 方案 A（保留 View，最小改动）：保留 calc 修复；同时把 Board 自己的 composer 从 View 中移除，改为只读 feed + 一个 “Compose” 按钮（打开右侧栏 tab 并在那里输入），或在 `conversation.input.dock` 注册一个紧凑的 board 输入条（注意它是 session 级、所有 View 都可见）。
- 方案 B（推荐，入口职责单一）：`conversation.view` 只做“Board 只读视图”（成员摘要 + 最新 N 条 + “Open board”），完整交互（composer/roster/actions）只放在 `sidebar.right.pane.tab`——右侧栏没有宿主 composer，不存在双输入框。

**补丁草案（方案 A 的最小 CSS 部分，建立在现有未提交修复上）**

```css
/* src/client/styles.ts */
.sw-root {
  display: flex;
  flex-direction: column;
  /* 0.2.2-rc.5: ConversationContent 在 scrollBody 上发布这两个值 */
  height: calc(var(--dsh-conversation-viewport-height, 100%) - var(--dsh-composer-height, 0px));
  min-height: 0;
  /* 允许子项收缩，否则 feed 仍会被内容撑开 */
  overflow: hidden;
}
.sw-feed { flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: auto; }
/* 若改用 overlay 方案，则根节点加 data-conversation-composer-overlay，
   并给 .sw-feed 增加 padding-bottom: calc(var(--dsh-composer-height, 0px) + 8px)。 */
```

> 注意：`--dsh-conversation-viewport-height` 只在 composer seat 挂载后由 `ResizeObserver` 写入；首帧前会回退 `100%`，因此必须保留 `100%` 兜底（当前修复已保留）。

---

### P1-3 数据通道：1.5s HTTP 轮询取代了 DSH 的 Session Projection 推送

**证据**

- `src/client/useSwarmState.ts:5-7,109-121,155-187`：`setTimeout` 链，`POLL_VISIBLE_MS = 1500`，每次 `fetch('/api/swarm.state?...')`；`includeModels` 为真时还会全量拉模型列表。
- `src/client/api.ts:52-81`：自定义 `etag` / `since`+`known` / `tail` 条件协议；`fetchSwarmState` 已无人调用（`grep` 只有定义）。
- Host 侧 **已经注册了推送型 projection**：`src/host/projection.ts:222-248` 有 `wire.viewSchema` + `wire.view`，key 为 `'swarm'`；`src/host/service.ts:155` 用 `ctx.sessionProjections.register(...)` 注册。官方语义：`dsh-session-projection/README.md:32,36,47-50`——“clients should see without re-deriving it”，“optional `wire` block projects state to a client view”。
- 客户端每个 session 作用域 Slot 都自带 `useProjection`：`dsh-client-ui-session/src/client/index.ts:166-175`（`SessionStandardProps` 含 `sessionId`、`useProjection`、`useSession`、`useAccess`）；`conversation.view` 的 scope 是 `session`（`dsh-client-ui-conversation/src/client/contract/slots.ts:285`），`sidebar.right.pane.tab` 也是 `session`（`dsh-client-ui-sidebar-right/src/client/contract/slots.ts:59-64`）。
- `practices.md:38`：“When the Client needs a value derived from a session, declare `wire.view` on the Host projection. The value reaches the Client already computed; the Client does not fold session events itself.”

**影响**

- 每个打开的 Board 每 1.5s 一次 HTTP；`includeModels` 首次/手动刷新会遍历所有 provider 调 `llm.listModels`（`service.ts:469-497`），可能打到模型目录。
- Host 的 `getStatePayload` 先 `buildFullView`（`service.ts:225-270`）再判断 etag/delta：**“unchanged” 也付出了全量构造成本**，且 `buildFullView` 对每个成员做 `posts.filter(...)` 计算 unread（`service.ts:1115`）→ O(members×posts)/1.5s。
- 两个入口（conversation.view + 右侧栏 tab）同时打开时，会有两个独立轮询器（各自 `useSwarmState`），请求量翻倍。
- 与“会话日志是唯一事实来源、由框架驱动”的 DSH 模型相反：客户端自己维持一份缓存、自己合并 delta，容易与日志分叉。

**为什么不建议“直接换掉全部”**

`swarmWireViewSchema`（`projection.ts:76-84`）里的 `members` 是**原始 `SwarmMemberRecord`**，没有 HTTP 视图的 `state`（working/waiting/stopped）、`modelLabel`、`unread`、`postCount`、`stallWarning`、`liveWorkers`。其中 `unread/postCount/stallWarning/liveWorkers` 可由日志派生，应补进 `wire.view`；`state/modelLabel` 依赖运行时 `ctx.agents`，纯 `view(state)` 拿不到。所以正确做法是“projection 为主 + 少量运行时刷新”，而不是假装 wire view 已经等价。

**修复建议**

1. Host：扩展 `createSwarmProjectionDefinition().wire.view`，补 `liveWorkers`、`stallWarning`、`head`、`totalPosts`，以及每个成员的 `unread`、`postCount`（均为纯日志派生，`apply` 里顺手维护计数器可避免每次重算）。
2. Client：`useSwarmState(sessionId, useProjection)`，用 `useProjection('swarm')` 作为唯一数据源；`postSwarmAction` 之后不再 `applyView`（日志提交后下一帧 projection 会到达）。
3. HTTP 只保留两件事：`includeModels` 的模型列表（用户点刷新/打开 Add worker 时按需），以及可选的 `state/modelLabel` 5–10s 慢刷新（或干脆在 UI 上用 `useSession` 的 agent 状态替代）。
4. 关闭轮询；保留 `visibilitychange` 时的一次强制刷新即可。

**补丁草案（客户端骨架）**

```ts
// src/client/useSwarmState.ts
export function useSwarmState(sessionId: string, useProjection: UseProjection): SwarmStateHandle {
  // 'swarm' 是 host projection key；wire view 已在下一轮补上 liveWorkers/stallWarning/unread/postCount
  const wire = useProjection('swarm')
  const view = useMemo<SwarmView | null>(() => wire ? toBoardView(sessionId, wire) : null, [sessionId, wire])
  // 仅模型列表仍走 HTTP，且只在用户显式刷新时
  const refreshModels = useCallback(async () => { /* fetch /api/swarm.state?includeModels=1，只取 availableModels */ }, [sessionId])
  return { view, error: null, refreshing, loadingEarlier: false, refresh: refreshModels, applyView: noop, loadEarlier: noop, setError: () => {} }
}
```

> 在 `conversation.view` 和 `sidebar.right.pane.tab` 的注册组件里直接解构 `useProjection`（`PropsRuntime<...>` 已含），不需要自造 `(key: string) => any`。

**etag/增量协议是否必要？**
在 projection 成为主通道后**不必要**；如果保留 HTTP 兜底，才有意义。但即使保留，Host 也应在 `buildFullView` **之前**用便宜的签名判断 `etag`，否则“条件请求”只省了响应字节、没省 CPU。

---

### P1-4 主题与样式：所有 token 名都是 0.2.2-rc.5 不存在的遗留变量

**证据**

- `src/client/styles.ts:11-35`（HEAD）整个 token 层：
  `--color-accent`、`--color-brand`、`--color-text-primary/secondary/tertiary`、`--color-bg-primary/elevated/secondary`、`--color-border-subtle`、`--font-mono`、`--font-sans`。
- 官方 Theme 的实际 token 清单来自 `dsh-client-ui-theme/src/styles/design-platform.css`（132 个 `--dsw-alias-*`）与 `base.css`（字体）：
  - `base.css:6-21`：文本字体 `--dsw-font-family`、代码字体 `--ds-font-family-code`（没有 `--font-sans` / `--font-mono`）；
  - `design-platform.css:177-209`（light）/ `329-367`（dark）：`--dsw-alias-bg-base`、`bg-layer-1/2/3`、`bg-overlay`、`border-l1..l4`、`brand-primary`、`label-primary/secondary/tertiary/on-color` 等。
- 对 `dsh-client-ui-theme/src/styles/*.css` 的字面量搜索：`--color-accent`、`--color-text-primary`、`--color-bg-primary`、`--color-bg-elevated`、`--color-border-subtle`、`--font-mono`、`--font-sans` **全部 0 命中**。
- `--dsw-alias-brand-primary` 的真实值不是品牌蓝：light = `neutral-bluish-1000`（近黑），dark = `neutral-bluish-50`（近白）（`design-platform.css:203,355`）。host 的蓝色强调是 `--dsw-alias-state-business-primary`（deepseek-500/400，`:277,429`）或 `--dsw-alias-link`（`:264,416`）。
- 硬编码颜色：`styles.ts:13`（`#fff`）、`:26-30`（`#3b82f6/#10b981/#f59e0b/#9ca3af/#ef4444`）、`:274`/`:327`/`:769`（`rgba(0,0,0,…)` 阴影）、`:637`（`#facc15`）、`:340-341`（头像 `hsl()`）、`:98/:214/:744`（`color-mix(..., black)`）。

**影响**

- `var(--color-accent, var(--color-brand, #4d6bfe))` 永远落到 `#4d6bfe`：**light/dark 都是同一个蓝**，与宿主主题无关。
- `--sw-elev` 回退到 `Canvas`：这是**操作系统**的系统色，不是 DSH 主题色。用户在 DSH 里选 dark、而 OS 是 light 时，卡片/菜单会保持浅色（或反之）。
- `--sw-bg` 回退 `transparent`：Board 背景直接透出宿主的 transcript 背景，看似“融合”，但在右侧栏与 conversation view 下语义不同，无法区分 `bg-base` / `bg-layer-1` / `--dsw-specific-sidebar-fill`。
- `--sw-fg/muted/faint` 回退 `currentColor` + 透明度：能“凑合”，但对比度不随主题 token 校准；在 `--sw-banner-error` 这类已经改了 `color` 的子树里，`--sw-muted`/`--sw-surface` 会**重新按危险色解析**（见下）。
- `color-mix(..., black)` 做 hover：dark 主题下越 hover 越黑，而官方是 `--dsw-alias-interactive-bg-hover`（light 6% / dark 8% 白）。视觉上会“越点越脏”。
- 硬编码状态色与宿主的 `state-*` 语义色不一致（比如 DSH 用 deepseek 蓝表示 working/business，插件用 Tailwind 蓝 `#3b82f6`）。

**`color-mix(currentColor …)` 的实际后果（重点）**

`--sw-surface: color-mix(in srgb, currentColor 4%, transparent)` 这类声明，`currentColor` **不在 `:root` 解析**；CSS 自定义属性按 token 流继承，`var()` 在使用点替换，`currentColor` 在**使用它的元素**上解析。于是：

1. 同一个 `--sw-surface` 在 `.sw-root` 上是“正文色 4%”，在 `.sw-banner-error` 子树里（该元素 `color: var(--sw-danger)`）就变成“红色 4%”。
2. `--sw-muted` 本身就依赖 `currentColor`；嵌套在已经 `color: var(--sw-muted)` 的元素里再取 `--sw-muted`，会得到二次衰减的颜色。
3. 它无法区分 light/dark 的**表面语义**（base / layer-1 / layer-2 / overlay），只是把文字色当颜料，最终与宿主页面的层次不一致。

**修复建议**

- 用 §3 的映射表替换 `styles.ts:11-35` 的 token 层；**不要**再定义 `--color-*`/`--font-*`。
- 状态色一律用 `--dsw-alias-state-*`；按钮填充用 `--dsw-alias-button-info-fill` / `--dsw-alias-button-primary-fill`；白色前景用 `--dsw-alias-label-on-color`。
- hover/active 用 `--dsw-alias-interactive-bg-hover` / `-active`；卡片面用 `--dsw-alias-bg-layer-2`；浮层用 `--dsw-alias-bg-overlay`；右侧栏用 `--dsw-specific-sidebar-fill`（`design-platform.css:320,471`）。
- 阴影用 `--dsw-elevation-panel` / `--dsw-elevation-soft`（`gradient-shadow-text.css` 定义），不要 `rgba(0,0,0,…)`。
- 头像的 hue 属于“身份/插画”语义，可以保留，但文字色建议 `--dsw-alias-label-on-color` 或 `color-mix` 到 `--dsw-alias-label-primary`，避免 dark 下 `hsl(h 62% 48%)` 对比度不足。

---

### P1-5 本地化：客户端 UI 文案 100% 硬编码英文，未接 Locale 服务

**证据**

- `src/client/*.tsx` 与 `ui.tsx` 中可直接看到的用户文案（约 80 条），例如：
  - `index.tsx:41,59,80,84-85,109`：`Swarm Board`、`Swarm`、`Shared message board, worker roster & git worktrees`、`Open Swarm Board`；
  - `SwarmBoardTab.tsx:43-46,234-247,271-282,345-372,388-389`：`working/idle/stopped/No members yet`、`Start a swarm`、`Search board`、`Events` …；
  - `MemberRoster.tsx:77,124,160,186`：`Working/Idle/Stopped/Killed`、`Kill?`、`Members`；
  - `AddWorkerSheet.tsx:23-27,70-71,132-144,148,158-163`：`New worker/Inherit/Worktree/Clone/Model/Context/Brief/Cancel/Spawn`；
  - `Composer.tsx:180,201,208-210`：`Message the board…`、`Send`、`Enter send`；
  - `ui.tsx:128-141`：`now`、`m/h`、`Working/Idle/Stopped/Killed`；`:148-149` 的校验错误也是英文。
- 官方要求：`dsh-client-locale/README.md:42-50` —— `ctx.locale.register(ns, { zh, en, … })`（**必须同时有 `zh` 和 `en`**），`ctx.locale.bind(ns)`，或 Slot 注入的 `t` seat；`ui-plugin.md:13` “Route visible UI text through the Client locale service”；`practices.md:12` “plugin uses the host's theme tokens, locale, and layout patterns”。
- 官方写法样板：`dsh-client-ui-chat/src/client/apply.ts:140-141`：

  ```ts
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-chat: dictionaries')
  const t = ctx.locale.bind(NS)
  ```

  并在 `conversation.view` 注册里带 `locale: NS`、`label: () => t('view.chat')`（`dsh-client-ui-chat/src/client/apply.ts` 中 `conversation.view` 注册段）。
- 插件的 `slots.register` 元数据全部没有 `locale` 字段（`index.tsx:54-62,75-103,135-149`），因此即使注册了字典，Slot 的 `t` seat 也不会绑定到插件命名空间。

**影响**

- 中文用户在 DSH 里切到中文后，Board 仍是英文；`sidebarRightTabs.title`、guide 的标题/描述、快捷键 `label` 也都是英文。
- Plugin Manager 的显示元数据同样缺失：`package.json:24-36` 没有 `./locale/*.json`、`./icon` 导出，`files` 也没有 `locale/`；按 `host-plugin.md:29-52` 会回退到包名/描述和默认图标。

**最小合规方案（建议分两步）**

1. **先做客户端 UI**：新增 `src/client/locales.ts`：

   ```ts
   export const NS = 'dshPluginSwarm'
   export const en = { 'tab.title': 'Swarm', 'board.empty': 'The board is quiet…', /* … */ }
   export const zh = { 'tab.title': '集群', 'board.empty': '消息板很安静…', /* … */ }
   ```

   `apply(ctx)` 里 `ctx.effect(() => ctx.locale.register(NS, { zh, en }))`，`const t = ctx.locale.bind(NS)`；每个 `slots.register` 加 `locale: NS`；组件内优先用 props 的 `t`，非 React 的 `title()/label()` 用闭包 `t`。
2. **再做 bundle 显示元数据**：`locale/en.json` + `locale/zh.json` 写 `meta.title/meta.description`，`package.json` 加 `"./locale/*.json": "./locale/*.json"`、`"./icon": "./icon.svg"`，`files` 补 `locale/*.json`、`icon.svg`。

**工作量估算**

- 客户端文案约 80 条 × 2 语言 ≈ 160 条；其中高频（tab/空态/错误/composer/roster 状态）约 30 条。**最小合规 1 天**；全量 1.5–2 天（含中文校对）。
- 建议先做 §7 的 P1 项，再把 Locale 作为独立 PR，避免与滚动修复混杂。

---

### P1-6 手写松类型掩盖了契约漂移（根因）

**证据**

- `src/client/index.tsx:18-38` 自定义 `DshClientContext`：

  ```ts
  slots?: { inject(slotName: string, factory: …): …; register(meta: Record<string, unknown>, component: …): … }
  sidebarRightTabs?: { register(def: Record<string, unknown>): … }
  sidebarRight?: { openTab?(kind: string, sessionId?: string): void; commandTarget?(element: unknown): unknown; … }
  shortcuts?: { register(def: Record<string, unknown>): … }
  ```

  `Record<string, unknown>` 让**任何** Slot 名/字段都能通过 `tsc`；`openTab?(kind, sessionId?)` 也更宽于官方签名。
- 官方签名对比：
  - `sidebarRight.openTab<K>(kind: K, options?: SidebarRightOpenTabOptions<K>)`（`dsh-client-ui-sidebar-right/src/client/service.ts:390`；`contract/slots.ts:179`）；
  - `commandTarget(element?: Element | null)`（`service.ts:643`）；
  - `shortcuts.register(command: ShortcutCommand)`（`dsh-client-shortcuts/src/client/types.ts`，`ShortcutCommand` 定义见同文件 17-40）。
- 后果 1：`index.tsx:72` `openTab?.(SWARM_TAB_KIND, sessionId)` 把 `sessionId` 当成 options 传入。运行时 `placeTab` 只读 `options.params/replaceTab/paneId/preferNewPane`（`service.ts:474-484,487-518`），字符串的属性都是 `undefined`，所以**不报错**，但 `sessionId` 被静默忽略；`openTab` 实际作用于“当前在屏 session”。如果将来从非前台 session 触发（例如死代码里的 `onOpenBoard(sessionId)`），会开在错误的 session。
- 后果 2：`conversation.session.panel.section` 这种不存在的 Slot 名无法被类型检查发现（P1-1）。
- 后果 3：`sidebarRight.commandTarget(target: unknown)` 与官方 `Element | null` 不一致；`resolve` 里 `target` 是 `Element | null`，运行时没问题，但类型没有约束。
- 仓库 `tsconfig.json` 是 `strict: true`，但 `pnpm exec tsc --noEmit`（实际用 `./node_modules/.bin/tsc`）**0 error**——正是因为松类型。

**修复建议**

- 引入官方类型（仅 type-only，运行时会被擦除，不违反“不要 require Client 包”的规则）：

  ```ts
  import type { Context } from '@deepseek-ai/cordis'
  import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'   // ctx.slots
  import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
  import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
  import type {} from '@deepseek-ai/dsh-client-ui-session/client'
  import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
  ```

  由于 profile/仓库没有装这些包，可选：
  1. 在 `devDependencies` 里加 `@deepseek-ai/*`（若可发布/可解析），或
  2. 在 `tsconfig.json` 的 `paths` 指向本机安装目录（仅开发机），或
  3. 维护一个 `src/client/contract.d.ts`：用 `declare module '@deepseek-ai/dsh-client-ui-slots'` 增补 `SlotMap`（从官方 `contract/slots.ts` 复制），至少把 Slot 名收窄成 union。

- 在 CI 加一条“Slot 名必须在白名单内”的静态检查（见 P1-7）。

---

### P1-7 测试把“不存在的 Slot”断言成成功，掩盖了 P1-1

**证据**

- `tests/client-bundle.test.ts:47-76` 的 mock：

  ```ts
  slots: { inject(_name, fn) { fn(); return () => undefined }, register(meta) { registeredSlots.push(meta.name); return () => undefined } }
  …
  expect(registeredSlots).toContain('conversation.session.panel.section')   // :74
  ```

  mock 的 `inject` 无条件执行 callback，`register` 无条件记录，**没有模拟“未声明 Slot 时 inject 不执行”**，因此测试通过反而固化了错误。
- 真实运行时：`registry.ts:229-245` 在 `specDynamic(key) === undefined` 时不会执行 callback。

**修复建议**

- 测试的 mock 维护一个“已声明 Slot 集合”，只对集合内的 key 执行 callback；集合来自官方 `SlotMap` 的一份快照（`conversation.view`、`sidebar.right.pane.tab`、`sidebar.right.pane.tab.title`、`conversation.session.header.utilities` 等）。
- 删除 `:74` 的断言；新增断言：**未知 Slot 不会被注册**，且 `apply()` 不抛错。

---

### P2 级发现

> 以下每条都给出证据；影响较小的按主题合并。

#### 2.8.1 构建 externals 与 `dsh.client.external` 不一致（潜在运行时炸弹）

- `build.mjs:36-49` 的 `clientExternals` 列了 12 个模块，其中 `@deepseek-ai/dsh-client-ui-slots` 在安装目录**没有对应包**（340 个包里 0 命中；官方只用它做 type-only import，见 `dsh-client-ui-sidebar-right/src/client/contract/slots.ts:24,30`）；`@deepseek-ai/cordis`、`react-dom` 是否在浏览器模块表内也未在本插件中验证。
- 当前 `lib/client.js` 实际只 `require('react')` 和 `require('react/jsx-runtime')`（已实测），所以**今天不会炸**；但任何人未来 `import { something } from '@deepseek-ai/dsh-client-ui-primitives'` 等，esbuild 会生成 `require(...)`，而 `package.json` 没有 `dsh.client.external` 声明（`package.json:45-52`），compose 阶段会因“missing supplier”失败（`dsh-client-modules/README.md:55-57`）。
- 建议：externals 只保留真实 import 的 `react` / `react/jsx-runtime`；若确实要跨插件 require，必须在 `dsh.client.external` 里逐条声明；并加测试“产物里的每个 `require` 都在平台白名单”。另外 `@deepseek-ai/dsh-client-ui-slots` 应从 externals 删除（它不应出现在运行时代码里）。

#### 2.8.2 `sidebar.right.pane.tab` body 未使用 `useTabInfo()`

- 官方 body 通过 `useTabInfo()` 读 `{ sidebar, panel, tab }`（`sidebar-right/README.md:86`；`contract/slots.ts:184-215`），包括 `tab.visible`、`tab.actions`、`tab.signal`。该 hook 由 Slot 定义自带的 `inject` face 提供（`SidebarRightTabInjected`，`contract/slots.ts:218-220`），body 组件从 **props 直接解构 `useTabInfo`**（与 `FilesTitle.tsx:17` 相同），**不需要**注册方额外写 `inject`。
- 插件只用了 `props.sessionId`（`index.tsx:44-46`），能渲染，但拿不到“当前 tab 是否可见 / 是否 floating / 关闭信号”，未来要做“仅前台轮询”“关闭时取消请求”就没有依据。当前 `keepMounted:false` 让它影响很小；建议把 body 的 props 类型改为 `PropsRuntime<'sidebar.right.pane.tab'>` 并按需解构 `useTabInfo`。

#### 2.8.3 `openTab(kind, sessionId)` 参数误用

见 P1-6。补丁：`scope.sidebarRight?.openTab?.(SWARM_TAB_KIND)`；若确实要指定 session，官方公开面只有 `openTab`（作用于在屏 session），`openTabIn` 不在 `ISidebarRight` 上（`service.ts:395-419` 注释“Not part of ISidebarRight”），不要依赖。

#### 2.8.4 快捷键 `regions` 缺少 `'terminal'`

- `index.tsx:118` `regions: ['page','editable']`；`ShortcutRegion` 三个值 `'page' | 'editable' | 'terminal'`（`dsh-client-shortcuts/src/client/types.ts:8`）。
- 官方 side-bar 的三个命令都写 `regions: ['page','editable','terminal']`（`dsh-client-ui-sidebar-right/src/client/shortcuts.ts:36,51,72`）。
- 影响：焦点在右侧栏终端时 `Cmd/Ctrl+Shift+M` 不触发。补上 `'terminal'` 即可（是否希望终端内拦截可再权衡，但与官方一致更安全）。

#### 2.8.5 `fetchSwarmState` 是死导出

- `src/client/api.ts:73-81` 定义后无人调用（`grep` 仅定义处）。删掉或标注 `@deprecated`，避免误用（它会对 `unchanged` 抛错）。

#### 2.8.6 可访问性（只列有明确依据的）

| 位置 | 问题 | 依据 |
|---|---|---|
| `MemberRoster.tsx:59-70` | `div role="button"` 内含 `<select>` 和多个 `<button>`（`:89-138`）——交互控件嵌套在 button role 内，ARIA 无效，读屏会把整行当按钮 | WAI-ARIA：button 不应有交互后代；应改为 `<li>` + 行内独立按钮 |
| `MemberRoster.tsx:91-135` | 仅图标按钮只有 `title`，没有 `aria-label`（Mention/Stop/Kill/Model） | `title` 不是可靠的 accessible name（WCAG 4.1.2） |
| `SwarmBoardTab.tsx:341-355` | 搜索框只有 `placeholder`，无 `<label>`/`aria-label` | WCAG 1.3.1 / 4.1.2 |
| `Composer.tsx:155-174` | `role="listbox"` 里放 `<button role="option">`；textarea 无 `role="combobox"`、`aria-expanded`、`aria-activedescendant`、`aria-controls` | ARIA combobox pattern；option 不应是 button |
| `SwarmBoardTab.tsx:79-83` | 标题重命名只绑 `onDoubleClick`，`h3` 无 `tabIndex`/键盘路径 | WCAG 2.1.1 键盘可操作 |
| `SwarmBoardTab.tsx:309-323` + `AddWorkerSheet.tsx:60-75` | 浮层无 `role="dialog"`/`aria-modal`/`aria-labelledby`；无 focus trap；Escape 只在 form 内生效，点外关闭靠 mousedown | 模态对话框 a11y 基本要求 |
| `SwarmBoardTab.tsx:363-372` | `Events` 切换用 `data-active`，无 `aria-pressed` | 切换按钮语义 |
| `SwarmBoardTab.tsx:299-307` | `stallWarning` 横幅无 `role="status"`/`aria-live` | 动态状态通知 |

#### 2.8.7 客户端副作用与存储清理

- `installSwarmStyles()` 通过 `ctx.effect` 清理（`index.tsx:51`；`styles.ts:866-879`），**正确**。
- 轮询的 `setTimeout`、`visibilitychange`、`useNow` 的 `setInterval` 都在 effect cleanup 中清理（`useSwarmState.ts:156-187,232-239`），**正确**；但 in-flight `fetch` 没有 `AbortController`，卸载后仍可能 `setState`（React 18+ 会忽略，但请求还在）。建议在 poll effect 里创建 `AbortController`，cleanup 时 abort，并把 `signal` 传进 `fetchSwarmStatePayload`（`api.ts` 已支持 `signal` 参数，只是调用方没用）。
- `Composer.tsx:193` 的 `onBlur` 用 `setTimeout(..., 120)` **未清理**；组件卸载后可能对已卸载组件 `setState`。用一个 ref 存 timer 并在 effect cleanup 清除。
- `localStorage['dsh-swarm-ui-prefs']`（`SwarmBoardTab.tsx:15,24,31`）与 `sessionStorage['dsh-swarm-draft:<sessionId>']`（`Composer.tsx:23-42`）：没有 `ctx.effect` 清理（存储本身不需要），但**草稿按 sessionId 永久累积**，且绕过了官方 conversation store 的草稿持久化（`ConversationStoreState.draft`，`dsh-client-ui-conversation/src/client/contract/views.ts`）。建议：要么改用官方 `bindDraftPersistence` 的机制（仅对 Chat 的 composer 有效，Board 是第二个 composer，需自管），要么在 session 删除/成员 kill 时清理 key，并给 key 加版本前缀。
- `installSwarmStyles` 的固定 `STYLE_ID`（`styles.ts:8,866-879`）：HMR 下新旧实例会互相覆盖，旧实例 dispose 时会把新实例的 `<style>` 删掉。建议 `ctx.effect` 里用 `document.querySelectorAll('style[data-dsh-plugin="swarm"]')` 或按实例唯一 id 管理。

#### 2.8.8 双轮询器

`conversation.view` 与 `sidebar.right.pane.tab` 同时挂载 `SwarmBoardTab` → 两个 `useSwarmState` 各自 1.5s 轮询。projection 化后自然消失；若暂时保留 HTTP，应把轮询提升为模块级单例（按 sessionId 引用计数）。

#### 2.8.9 首次/手动刷新会拉全量模型目录

`useSwarmState.ts:180` `void tick(true)` 每次挂载都 `includeModels=true`，Host `listModels` 遍历所有 provider 调 `llm.listModels`（`service.ts:469-497`）。建议只在用户打开 Add worker 或点刷新时拉，并在内存缓存 30s。

#### 2.8.10 `signatureOf` 的变更检测不完整

`useSwarmState.ts:10-28` 的签名包含 members 的 `name|state|modelLabel|unread|postCount|gitBranch`，但没有 `wakeMode/waitSince/forkedFrom/workspacePath`，也没有 `availableModels` 的**内容**（只算长度）。如果 host 只改这些字段，UI 不会刷新。projection 化后由 `Object.is` 引用比较解决；若保留轮询，应把字段补全或用 `etag` 作为唯一签名。

#### 2.8.11 `SwarmProjectionWireView` 跨层类型导入

`SwarmPanel.tsx:2` `import type { SwarmProjectionWireView } from '../host/projection.ts'`——客户端组件引用 Host 模块类型（type-only 会被擦除，运行时无害），但把 `zod`/Host 依赖拖进类型图，且 `useProjection` 没有做 `SessionProjectionMap` 增补（`index.tsx:142` 用 `(key: string) => any` 绕过）。建议把 wire view 类型移入 `src/shared/types.ts`，并在客户端 `declare module '@deepseek-ai/dsh-session-projection/types'` 增补 `swarm` key。

#### 2.8.12 插件显示元数据缺失

`package.json:24-36` 没有 `./locale/*.json` / `./icon`，`files` 也不含 `locale/`、`icon.svg`；按 `host-plugin.md:29-52`，Plugin Manager 会回退包名/描述/default 图标。与 P1-5 一起做。

#### 2.8.13 右侧栏 tab 在后台 session 的可用性

`rightbar.session` 只为 `keepMounted` 的 body 挂载后台 session（`sidebar-right/README.md:63,112`）；插件 `keepMounted:false`（`index.tsx:79`），所以后台 session 不会挂 body，这一条影响很小。但若未来改成 `keepMounted:true`，body 会对后台 session 调 `/api/swarm.state`，而 route 要求 `connCtx.agents.get(sessionId)` 已加载（`src/host/routes.ts` 404 分支），会报 “not currently loaded”。projection 化可顺带解决（日志派生数据不要求 agent 在内存）。

---

## 3. Token 映射表

> 左列是 `styles.ts`（HEAD）当前使用的名字；中间是该名字在 0.2.2-rc.5 的**实际解析结果**；右列是建议替换。所有 `--dsw-alias-*` 均来自 `dsh-client-ui-theme/src/styles/design-platform.css`。

| 当前（`styles.ts`） | 0.2.2-rc.5 实际解析 | 建议替换 | 说明 |
|---|---|---|---|
| `--sw-accent: var(--color-accent, var(--color-brand, #4d6bfe))` `:12` | 两个 `--color-*` 都不存在 → 永远 `#4d6bfe` | `--dsw-alias-state-business-primary`（蓝色强调/链接）或 `--dsw-alias-button-info-fill`（实心按钮） | host 的强调蓝是 deepseek-500/400（`:277,429`），不是 `brand-primary` |
| `--sw-accent-fg: #fff` `:13` | 固定白 | `--dsw-alias-label-on-color` | 深色主题下也保持“在色块上的白字”语义（`:254,406`） |
| `--sw-accent-soft` `:14` | `#4d6bfe` 13% | `--dsw-alias-state-business-tertiary`（deepseek-100/800 的浅/深强调底） | `:278,430`，语义上就是 12–13% 的强调底（实色，不是 alpha） |
| `--sw-accent-line` `:15` | `#4d6bfe` 38% | `color-mix(in srgb, var(--dsw-alias-state-business-primary) 38%, transparent)` | 官方没有 38% 的语义 token；允许在 token 上 mix |
| `--sw-fg` `:16` | `currentColor` | `--dsw-alias-label-primary` | `:259,411` |
| `--sw-muted` `:17` | `currentColor` 58% | `--dsw-alias-label-secondary` | `:260,412` |
| `--sw-faint` `:18` | `currentColor` 50% | `--dsw-alias-label-tertiary`（小字可用 `--dsw-alias-label-caption`） | `:262,414` |
| `--sw-bg` `:19` | `transparent` | conversation view：`--dsw-alias-bg-base`；右侧栏：`--dsw-specific-sidebar-fill` | `:177,329`；`:320,471` |
| `--sw-elev` `:20` | `Canvas`（OS 系统色） | `--dsw-alias-bg-layer-2`（卡片） / `--dsw-alias-bg-overlay`（浮层） | `:182,334`、`:191,343`；`Canvas` 不跟随 DSH 主题 |
| `--sw-surface` `:21` | `currentColor` 4% | `--dsw-alias-bg-layer-1`（面）或 `--dsw-alias-bg-module-platform`（chip/tag） | `:181,333`、`:189,341` |
| `--sw-hover` `:22` | `currentColor` 7% | `--dsw-alias-interactive-bg-hover` | `:242,394`（light 6% / dark 8%） |
| `--sw-active` `:23` | `currentColor` 11% | `--dsw-alias-interactive-bg-active` | `:238,390`（light 10% / dark 14%） |
| `--sw-border` `:24` | `currentColor` 12% | `--dsw-alias-border-l1`（4%/6%）或 `-l2`（10%/12%） | `:195,197,347,349` |
| `--sw-border-strong` `:25` | `currentColor` 20% | `--dsw-alias-border-l3`（12%/16%） | `:198,350` |
| `--sw-working: #3b82f6` `:26` | 固定蓝 | `--dsw-alias-state-business-primary` | 与“运行中”语义一致 |
| `--sw-waiting: #10b981` `:27` | 固定绿 | `--dsw-alias-state-success-primary` | `:291,443` |
| `--sw-stopped: #f59e0b` `:28` | 固定琥珀 | `--dsw-alias-state-warn-primary` | `:295,447` |
| `--sw-killed: #9ca3af` `:29` | 固定灰 | `--dsw-alias-state-idle-primary` 或 `--dsw-alias-label-tertiary` | `:290,442` |
| `--sw-danger: #ef4444` `:30` | 固定红 | `--dsw-alias-state-error-primary` | `:288,440` |
| `--sw-mono` `:34` | `--font-mono` 不存在 → `ui-monospace` | `--ds-font-family-code` | `base.css:12-13` |
| `font-family: var(--font-sans, …)` `:43` | `--font-sans` 不存在 → 系统栈 | `--dsw-font-family` | `base.css:7` |
| `color-mix(... var(--sw-accent) 88%, black)` `:98,214,744` | 越 hover 越黑 | `--dsw-alias-button-info-hover`（deepseek-400/500） | `:213,365`；dark 下 host 是变亮 |
| `.sw-hl` `#facc15` 45% `:637` | 固定黄 | `color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent)` | 或 `--dsw-alias-markdown-code-segment-selected`；不要固定 hex |
| `rgba(0,0,0,.4/.12/.35)` `:274,327,769` | 固定黑影 | `--dsw-elevation-panel` / `--dsw-elevation-soft` / `--dsw-shadow-lv*` | `gradient-shadow-text.css` 的 elevation 体系 |
| 头像 `hsl(...)` `:340-341` | 固定 HSL | 保留 hue（身份色）但用 `--dsw-alias-label-on-color`/`--dsw-alias-label-primary` 参与前景 | 头像属于 artwork，可按 `ui-plugin.md:13` 保留自有颜色；注意 dark 对比度 |

**关于 `--dsw-alias-brand-primary` 的坑**

不要把“品牌蓝”映射到 `--dsw-alias-brand-primary`：它在 light 下是 `neutral-bluish-1000`（近黑），dark 下是 `neutral-bluish-50`（近白），是**高对比前景/主按钮填充**（`--dsw-alias-button-primary-fill: var(--dsw-alias-brand-primary)`，`:215,367`），不是蓝色。蓝色强调用 `--dsw-alias-state-business-primary`；链接用 `--dsw-alias-link`；实心蓝按钮用 `--dsw-alias-button-info-fill`。

**关于 `--dsw-specific-sidebar-fill`**

右侧栏的 ground 是 `--dsw-specific-sidebar-fill`（light `neutral-bluish-50` / dark `neutral-bluish-900`，`:320,471`）。Board 在 `sidebar.right.pane.tab` 里应使用它作为底层背景；在 `conversation.view` 里则用 `--dsw-alias-bg-base`/`bg-layer-1`。当前 `.sw-root` 一律 `transparent`，两种表面无法区分。

---

## 4. 硬编码颜色 / 非 token 清单

| 文件:行（HEAD） | 值 | 用途 | 处理 |
|---|---|---|---|
| `styles.ts:13` | `#fff` | accent 前景 | `--dsw-alias-label-on-color` |
| `styles.ts:26` | `#3b82f6` | working | `--dsw-alias-state-business-primary` |
| `styles.ts:27` | `#10b981` | waiting | `--dsw-alias-state-success-primary` |
| `styles.ts:28` | `#f59e0b` | stopped | `--dsw-alias-state-warn-primary` |
| `styles.ts:29` | `#9ca3af` | killed | `--dsw-alias-state-idle-primary` |
| `styles.ts:30` | `#ef4444` | danger | `--dsw-alias-state-error-primary` |
| `styles.ts:274` | `rgba(0,0,0,.4)` | sheet 阴影 | `--dsw-elevation-panel` |
| `styles.ts:327` | `rgba(0,0,0,.12)` | segment 阴影 | `--dsw-elevation-soft` |
| `styles.ts:769` | `rgba(0,0,0,.35)` | mention menu 阴影 | `--dsw-elevation-panel` |
| `styles.ts:637` | `#facc15` | 搜索高亮 | `color-mix(state-warn-primary 30%)` |
| `styles.ts:340-341` | `hsl(h 62% 48%)` / `hsl(h 75% 55% / .16)` | 头像 | 保留 hue，前景改用 token |
| `styles.ts:98,214,744` | `black` | hover 变暗 | `--dsw-alias-button-info-hover` |

---

## 5. 官方能力对照表

| 能力 | 官方机制（证据） | 插件现状 | 结论 | 建议 |
|---|---|---|---|---|
| Client manifest | `dsh.client { platform, immediately?, inject?, external? }` + `./client` export（`dsh-client-modules/README.md:32-60`） | `package.json:24-28,45-52` 有 `platform/inject`、`./client`；无 `external` | **基本正确** | 补 `external` 或把 externals 收敛到真实 import（§2.8.1） |
| 模块加载器 | `window.__ModuleLoader__.load({id,factory})`；React 来自模块表（`ui-plugin.md:9`；官方 bundle 头 `dsh-client-ui-sidebar-right/lib/client.js:1`） | `build.mjs:64-68` 包装；产物只 require `react`/`react/jsx-runtime` | **正确** | 加“require 白名单”测试 |
| Slot 归属 | `ctx.slots.inject(ownerKey, () => ctx.slots.register(...))`，随声明折叠/卸载自动撤销（`practices.md:36`；`registry.ts:194-270`） | `index.tsx:54-62,75-103,135-149` 全部用 inject | **正确**（除了注册到不存在的 Slot） | 删除 panel section（P1-1） |
| `conversation.view` | list / session / `ConvViewOwnerProps`；官方 chat/trajectory 注册 `{id,order,label,locale,inject,store,children}`（`contract/slots.ts:285,455-467`） | `index.tsx:54-62` 用 `{name,id:'swarm',order:20,label}` | **结构正确，缺 locale** | 补 `locale: NS` + `t()`（P1-5） |
| View 高度/滚动 | `data-conversation-composer-overlay` + 宿主在 scrollBody 发布 `--dsh-composer-height`/`--dsh-conversation-viewport-height`（`ConversationRoot.module.css:554-589`；`ConversationContent.tsx:45-66`；`TrajectoryView.tsx:545`） | `styles.ts:38-41` `height:100%`，未用两个变量/属性 | **未利用** | 采用官方发布的高度变量（进行中修复方向正确），并解决双 composer（P1-2） |
| 右侧栏 tab 类型 | `ctx.sidebarRightTabs.register({id,kind,priority,keepMounted,title,guide})`（`sidebar-right/README.md:85`；`tab-registry.ts:94-139`） | `index.tsx:75-87` 字段齐全 | **正确** | guide `title/description` 本地化 |
| 右侧栏 body/title | `ctx.slots.register({name:'sidebar.right.pane.tab', key: definition.id}, Body)`；title 同 key；body 从 props 取 `useTabInfo()`（`contract/slots.ts:59-78,184-215`） | `index.tsx:89-103` key=`SWARM_TAB_ID` 正确（实时树：keyDomain open，首占）；body 只用 `sessionId` | **key 域正确，未用 useTabInfo** | props 类型改 `PropsRuntime<'sidebar.right.pane.tab'>`，按需用 `useTabInfo`（§2.8.2） |
| 打开右侧栏 | `openTab(kind, options?)` / `openTabFromTarget(kind,target)` / `commandTarget()` / `isExpanded()` / `toggleExpanded()`（`sidebar-right/README.md:95-105`；`service.ts:390,643,661`） | `index.tsx:68-73,121-127` 都在用 | **API 正确，参数误用** | `openTab(kind)`，去掉 sessionId 实参（§2.8.3） |
| 快捷键 | `ctx.shortcuts.register(ShortcutCommand)`：`id/label/aliases/defaults/regions/modals/resolve`（`dsh-client-shortcuts/src/client/types.ts:17-40`） | `index.tsx:106-131` 字段齐全 | **基本正确** | `regions` 补 `terminal`（§2.8.4）；label 本地化 |
| Locale | `ctx.locale.register(ns,{zh,en})` / `ctx.locale.bind(ns)` / Slot `locale`（`dsh-client-locale/README.md:42-50`；`ui-chat/apply.ts:140-141`） | 无 | **未接入** | P1-5 |
| Theme | 只用 `--dsw-alias-*`（`practices.md:34`；`dsh-client-ui-theme/src/styles/*`） | `--color-*`/`--font-*`/`Canvas`/hex | **未接入** | §3 映射表 |
| Projection 推送 | Host `wire.view`；Client `useProjection(key)`（`practices.md:38`；`dsh-session-projection/README.md:32-50`；`ui-session/src/client/index.ts:166-175`） | Host 有 `wire.view`（`projection.ts:222-248`）；Client 轮询 | **未利用** | P1-3 |
| UI→Host 动作 | 一个 Host 服务方法，UI 与 tool 共用；Client 侧通过可调用的 Host 入口（`user-actions.md:5-9`） | `api.ts:100-111` → `connection.fetch.register` 路由 → `SwarmService` | **可接受**（`connection.fetch` 是官方 API，多个官方包在用） | 若第三方 `@Remote` 可用，优先 `@Remote`；否则保留 fetch route |
| 静态资源/样式清理 | `ctx.effect` 返回 disposer；全局样式由插件拥有并在卸载时移除（官方 ui-theme 也这样做） | `index.tsx:51` + `styles.ts:866-879` | **正确** | 固定 STYLE_ID 的 HMR 竞态需处理（§2.8.7） |
| Plugin Manager 元数据 | `locale/en.json` `meta.title/description` + `./icon` + `files`（`host-plugin.md:29-52`） | 缺失 | **未接入** | 与 P1-5 一起做 |
| 可访问性 | 官方组件按 ARIA 模式实现（如 `role="switch"` + `aria-checked`，见 `practices.md:35`） | 多处缺失（§2.8.6） | **有差距** | 按表格修复 |

---

## 6. 补丁草案（P1）

### 6.1 `styles.ts` token 层替换（P1-4）

```css
/* src/client/styles.ts —— 替换 HEAD 的 11-35 行 */
.sw-root, .sw-compact {
  /* 颜色只消费 DSH 0.2.2-rc.5 的 --dsw-alias-*；不再出现 --color-* / --font-* */
  --sw-accent: var(--dsw-alias-state-business-primary);
  --sw-accent-fg: var(--dsw-alias-label-on-color);
  --sw-accent-soft: var(--dsw-alias-state-business-tertiary);
  --sw-accent-line: color-mix(in srgb, var(--dsw-alias-state-business-primary) 38%, transparent);
  --sw-fg: var(--dsw-alias-label-primary);
  --sw-muted: var(--dsw-alias-label-secondary);
  --sw-faint: var(--dsw-alias-label-tertiary);
  --sw-bg: var(--dsw-alias-bg-base);
  --sw-elev: var(--dsw-alias-bg-layer-2);
  --sw-surface: var(--dsw-alias-bg-module-platform);
  --sw-hover: var(--dsw-alias-interactive-bg-hover);
  --sw-active: var(--dsw-alias-interactive-bg-active);
  --sw-border: var(--dsw-alias-border-l1);
  --sw-border-strong: var(--dsw-alias-border-l2);
  --sw-working: var(--dsw-alias-state-business-primary);
  --sw-waiting: var(--dsw-alias-state-success-primary);
  --sw-stopped: var(--dsw-alias-state-warn-primary);
  --sw-killed: var(--dsw-alias-state-idle-primary);
  --sw-danger: var(--dsw-alias-state-error-primary);
  --sw-radius: var(--dsw-radius-md, 12px);
  --sw-radius-sm: var(--dsw-radius-sm, 8px);
  --sw-ease: var(--ds-ease-in-out, cubic-bezier(.4, 0, .2, 1));
  --sw-mono: var(--ds-font-family-code);
}
/* 右侧栏 tab 的 ground 单独覆盖（不要用 bg-base） */
.sw-root[data-surface='sidebar'] { --sw-bg: var(--dsw-specific-sidebar-fill); }
/* .sw-btn-primary hover：不要 mix black */
.sw-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-info-hover); }
/* 搜索高亮 */
.sw-hl { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent); }
/* 阴影统一走 elevation */
.sw-sheet { box-shadow: var(--dsw-elevation-panel); }
.sw-mention-menu { box-shadow: var(--dsw-elevation-panel); }
```

> 字体：`.sw-root { font-family: var(--dsw-font-family); }`，`code/kbd { font-family: var(--ds-font-family-code); }`。
> 头像前景改用 `--dsw-alias-label-on-color`（有底色时）或 `--dsw-alias-label-primary`（中性时）。

### 6.2 `useSwarmState` 接入 projection（P1-3）

```ts
// src/client/useSwarmState.ts（示意，需配合 Host wire view 扩展）
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client'

export function useSwarmState(sessionId: string, useProjection: UseProjection): SwarmStateHandle {
  const wire = useProjection('swarm')            // 日志提交后由 Host 推送，无需轮询
  const view = useMemo(() => wire ? toView(sessionId, wire) : null, [sessionId, wire])
  const [models, setModels] = useState<SwarmModelOption[] | undefined>(wire?.availableModels)
  // 仅“模型列表”按需拉取；不再 1.5s 轮询
  const refresh = useCallback(async (includeModels = false) => {
    if (!includeModels) return
    const full = await fetchSwarmState(sessionId, true)
    setModels(full.availableModels)
  }, [sessionId])
  return { view, error: null, refreshing: false, loadingEarlier: false, refresh,
           applyView: () => {}, loadEarlier: async () => {}, setError: () => {} }
}
```

```ts
// Host: src/host/projection.ts 的 wire.view 增补（纯日志派生，不读 ctx.agents）
view: (state) => ({
  active: state.active, title: state.title, maxLiveWorkers: state.maxLiveWorkers,
  head, totalPosts: state.posts.length, liveWorkers: state.members.filter(m => m.role === 'worker' && !m.killed).length,
  members: state.members.map(m => ({ ...m, unread: countUnread(state, m), postCount: countPosts(state, m) })),
  posts: windowedPosts,
})
```

> `state/modelLabel` 依赖运行时 agent；建议 UI 用 `useSession` 的 agent 状态补，或接受 ≤10s 的慢刷新，不要为了它们保留 1.5s 轮询。

### 6.3 `index.tsx` 注册修正（P1-1 / P1-6 / §2.8.3 / §2.8.4）

```ts
// 删除 134-149 的 conversation.session.panel.section 注册。
// 删除 72 行第二个实参：
scope.sidebarRight?.openTab?.(SWARM_TAB_KIND)
// 快捷键补 terminal：
regions: ['page', 'editable', 'terminal'],
// 每个 slots.register 增加 locale：
ctx.slots.inject('conversation.view', () => ctx.slots.register({
  name: 'conversation.view', id: 'swarm', order: 20, locale: NS, label: () => t('tab.title'),
}, SwarmTabBody))
```

```ts
// src/client/index.tsx —— 用官方类型替换手写 DshClientContext（type-only，不产生 require）
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
export function apply(ctx: Context): void { /* … */ }
```

> 若无法在仓库解析官方包：至少把 Slot 名收窄为 `'conversation.view' | 'sidebar.right.pane.tab' | 'sidebar.right.pane.tab.title' | …` 的 union，并给 `openTab` 用 `(kind: string) => void`，避免再次传错。

### 6.4 测试修正（P1-7）

```ts
// tests/client-bundle.test.ts
const DECLARED = new Set(['conversation.view', 'sidebar.right.pane.tab', 'sidebar.right.pane.tab.title'])
const mockClientCtx = {
  slots: {
    inject(name: string, fn: () => unknown) { if (DECLARED.has(name)) fn(); return () => undefined },
    register(meta: { name: string }) {
      if (!DECLARED.has(meta.name)) throw new Error(`undeclared slot: ${meta.name}`)
      registeredSlots.push(meta.name); return () => undefined
    },
  },
  // …
}
// 删除 expect(...).toContain('conversation.session.panel.section')
```

### 6.5 `build.mjs` externals 收敛（§2.8.1）

```js
const clientExternals = ['react', 'react/jsx-runtime'] // 只列真实 import 的平台模块
// 若未来 import 其他平台包，必须同时写进 package.json 的 dsh.client.external
```

```ts
// tests/client-bundle.test.ts 增加：
const PLATFORM = new Set(['react', 'react/jsx-runtime', 'react-dom', 'zod', '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-ui-dockkit'])
expect(requested.every(s => PLATFORM.has(s))).toBe(true)
```

---

## 7. 工作量与优先级

| 项 | 级别 | 改动面 | 估算 | 风险 |
|---|---|---|---|---|
| 删除/重挂 panel section + 测试白名单 | P1 | `index.tsx`、测试 | 0.5 天 | 低（删死代码） |
| Board 高度/滚动（进行中）+ 双 composer 方案 | P1 | `styles.ts`、`SwarmBoardTab.tsx` | 1–2 天（含设计决策） | 中（入口取舍） |
| projection 化数据通道 | P1 | `useSwarmState.ts`、`projection.ts`、`service.ts` | 2–3 天 | 中（wire view 字段扩展） |
| Theme token 替换 | P1 | `styles.ts` | 0.5–1 天 | 低（纯 CSS） |
| Locale 接入（高频 30 条） | P1 | 新增 `locales.ts`、全部注册/组件 | 1 天 | 低 |
| 全量 Locale + bundle meta/icon | P1/P2 | 文案、`package.json`、`locale/`、`icon.svg` | +1–1.5 天 | 低 |
| 官方类型接入 | P1 | `tsconfig`/`devDeps`/`index.tsx` | 0.5–1 天 | 中（包解析） |
| a11y 修复 | P2 | `MemberRoster/Composer/SwarmBoardTab/AddWorkerSheet` | 1–2 天 | 低 |
| 清理/存储/构建守卫 | P2 | `useSwarmState`、`Composer`、`build.mjs`、测试 | 0.5 天 | 低 |

**建议顺序**：P1-1（半天，先止血）→ P1-4 + P1-5 高频（1.5 天，用户立即有感）→ P1-3（2–3 天，架构正确性）→ P1-2 的设计取舍（可与 P1-3 并行）→ P1-6/P1-7（0.5–1 天，防回归）→ P2。

---

## 8. 证据索引（可复现）

### 8.1 关键命令

```bash
# 官方包列表（340 个）
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" -e \
  "console.log(require('fs').readdirSync('/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai').length)"

# 搜索整个安装目录的 src（证明 conversation.session.panel.section 不存在）
cat > /tmp/findslot.js <<'EOF'
const fs=require('fs');
const base='/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai';
const needle='conversation.session.panel.section';
let found=0;
for(const n of fs.readdirSync(base)){
  const src=base+'/'+n+'/src'; if(!fs.existsSync(src)) continue;
  const stack=[src];
  while(stack.length){ const f=stack.pop();
    for(const e of fs.readdirSync(f)){ const q=f+'/'+e; const st=fs.statSync(q);
      if(st.isDirectory()){ stack.push(q); continue; }
      if(fs.readFileSync(q,'utf8').includes(needle)){ console.log('FOUND '+q); found++; } } }
}
console.log('found', found); // => found 0
EOF
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" /tmp/findslot.js

# 构建产物真实 require
node -e "const s=require('fs').readFileSync('lib/client.js','utf8'); console.log([...new Set([...s.matchAll(/require\(\"([^\"]+)\"\)/g)].map(m=>m[1]))])"
# => [ 'react', 'react/jsx-runtime' ]

# 类型检查（松类型下 0 error）
./node_modules/.bin/tsc --noEmit; echo $?
# => 0
```

### 8.2 官方源码/文档行号

| 主题 | 路径:行 |
|---|---|
| Slot inject 语义 | `@deepseek-ai/dsh-client-ui-renderer/src/client/registry.ts:194-270` |
| 未声明 Slot 的 register 校验 | `@deepseek-ai/dsh-client-ui-renderer/src/client/registry.ts:487-490` |
| session 作用域注入 `sessionId` | `@deepseek-ai/dsh-client-ui-renderer/src/client/scoped-slots.tsx:179-184` |
| Session 标准 props（`useProjection`/`sessionId`/`useSession`） | `@deepseek-ai/dsh-client-ui-session/src/client/index.ts:166-175`，`:273` |
| `conversation.view` Slot 声明 | `@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts:285` |
| `ConvViewOwnerProps` / `ConvViewProps` | 同上 `:454-467` |
| View 区高度规则 | `@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css:508-512` |
| composer overlay 契约 | 同上 `:554-589` |
| 宿主发布两个高度变量 | `@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/ConversationContent.tsx:45-66` |
| 官方 View 使用 overlay | `@deepseek-ai/dsh-client-ui-trajectory/src/client/TrajectoryView.tsx:545`；`views.module.css:1-25` |
| 右侧栏 tab 类型注册 | `@deepseek-ai/dsh-client-ui-sidebar-right/README.md:83-90`；`src/client/tab-registry.ts:94-139` |
| 右侧栏 body/title key 域 | `@deepseek-ai/dsh-client-ui-sidebar-right/src/client/contract/slots.ts:41-78` |
| `TabInfo` / `useTabInfo` | 同上 `:184-215` |
| `openTab` / `openTabFromTarget` / `commandTarget` | `@deepseek-ai/dsh-client-ui-sidebar-right/src/client/service.ts:390,643,661`；`contract/slots.ts:179` |
| 快捷键 `ShortcutCommand` | `@deepseek-ai/dsh-client-shortcuts/src/client/types.ts:8-40` |
| 快捷键 profile 全集 | `@deepseek-ai/dsh-client-shortcuts/src/binding.ts:7-11` |
| 官方快捷键含 terminal | `@deepseek-ai/dsh-client-ui-sidebar-right/src/client/shortcuts.ts:36,51,72` |
| Locale 契约 | `@deepseek-ai/dsh-client-locale/README.md:42-50` |
| 官方 Locale 写法 | `@deepseek-ai/dsh-client-ui-chat/src/client/apply.ts:140-141` |
| 模块表 / external | `@deepseek-ai/dsh-client-modules/README.md:32-60` |
| 主题 token（132 个 alias） | `@deepseek-ai/dsh-client-ui-theme/src/styles/design-platform.css:177-367` |
| 字体 token | `@deepseek-ai/dsh-client-ui-theme/src/styles/base.css:6-21` |
| 官方 client bundle 头 | `@deepseek-ai/dsh-client-ui-sidebar-right/lib/client.js:1` |
| projection wire | `@deepseek-ai/dsh-session-projection/README.md:32-50` |
| user actions | `dsh-doc/references/user-actions.md:5-9` |
| 实践规则 | `dsh-doc/references/practices.md:21,34-38`；`ui-plugin.md:9-13` |

### 8.3 未验证项（明确声明）

1. 我自己的实时 Client Slot 树 / Theme token 探测：Cordis Client Inspect 超时或入参被拒（§1.2），**未**取得；`@coordinator` 已取得实时树/token（§1.2 引用），本报告直接引用其结论。
2. 浏览器内视觉/交互验证：未运行浏览器控制，**未**做。
3. 0.2.3-alpha 是否新增 `conversation.session.panel.section`：本机只有 0.2.2-rc.5，无法验证；但“在 0.2.2-rc.5 上它是死代码”已由 0 命中 + inject 语义证明。
4. 其他插件是否依赖 `dsh-plugin-swarm` 的 DOM/样式：未查（超出范围）。
