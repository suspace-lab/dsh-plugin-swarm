# 03 · Web 客户端审计 — dsh-plugin-swarm 0.3.1（对照 DSH 0.2.2-rc.5 官方 Client 契约）

审计对象：`src/client/**`（10 文件 3259 行）、`tests/client-styles.test.ts`、`tests/client-bundle.test.ts`、`lib/client.js`（预构建产物）。
官方真相来源：`/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/**` 的 **src**（非 lib）、`dsh-cordis-client-runner/src/client/slot-catalog.ts`（本机唯一可读的 Slot 注册契约目录）、dsh-doc skill 的 `references/{ui-plugin,practices,host-plugin}.md`。
HEAD `c2e10f1`，工作区起始 `git status` 干净。

---

## 0. 结论摘要

| 级别 | 数量 | 主旨 |
|---|---|---|
| P0 | **0** | 未发现「功能不可用」级缺陷；0.1.2 审计的 P1-1（Slot 不存在）与 P1-2（高度/滚动模型）在 0.3.1 **已修**。 |
| P1 | **6** | 主题 token 全错、未接 Locale、数据通道仍轮询、`view` 变体浮层被宿主 composer 遮挡、可访问性、右侧栏 tab 契约利用不全。 |
| P2 | **9** | 死代码/死导出、30s 定时器打穿 memo、无驻留上限、焦点环覆盖官方 focus.css、构建 externals 膨胀、增量签名不完整、错误/空态、键盘与 `title` 原生提示、草稿写放大。 |

**最高优先级三件**：
1. **P1-1 主题 token**——`styles.ts` 引用的 11 个 `--color-*` / `--font-*` 名字在 DSH 里**一个都不存在**（0 处定义），整套色板实际落在硬编码 hex/`currentColor` mix 上；官方正解是 `--dsw-alias-*`。改动面集中在一个文件的 `:root` 层（S）。
2. **P1-2 Locale**——仓库**没有 `locale/` 目录**，客户端 0 次 `ctx.locale.register`，slot 注册无 `locale` 字段，~60 处英文文案硬编码；而 README 是中文。
3. **P1-3 数据通道**——`conversation.view` 与 `sidebar.right.pane.tab` 各跑一条 1.5s 轮询链，无共享 store；官方同形态面板（agent-team）用「一个 snapshot store + 槽位 `inject` hooks」共享。

---

## 1. 取证环境、方法与限制（诚实声明）

已完成（可复现）：
- 读 `src/client/**` 全文 + `lib/client.js` 真实 `require` 清单：`react`(×6)、`react/jsx-runtime`(×7)，**仅两个平台模块**。
- 全量对照主题包 `dsh-client-ui-theme/src/styles/*.css` 的 token 定义与深/浅色选择器（`body` / `body[data-ds-dark-theme]`）。
- 用 `dsh-cordis-client-runner/src/client/slot-catalog.ts` 校准 `conversation.view`（第 2472 行起）与 `sidebar.right.pane.tab`（第 4429 行起）的 `registerOptions` / `ownerProps` / `standardProps` / `hookContext` / `slotInject`。
- `npx tsc --noEmit` → **0 error**；`npx vitest run tests/client-{styles,bundle}.test.ts` → **5 passed**；`lib/client.js` 的 127 个 `sw-*` 类与 `src/client/styles.ts` 完全一致（产物与源码同步）。

未能完成（不掩盖）：
- **在线 inspect 不可用**：`cordis_inspect_query(platform=client, Theme.listTokens / Slots.listSubTree)` 两次均 `timed out after 10000ms`（本会话页面未连上）。因此「token 名比对」与「Slot 活树」全部改用本机官方 **src** 取证，标注为【已核实-源码级】，不含在线校验。
- `@deepseek-ai/dsh-client-ui-primitives` / `dsh-client-ui-slots` / `dsh-client-store` **不在本机 CLI 副本磁盘上**（由浏览器 `PLATFORM_MODULES` 模块表提供），故无法读 `StateDot`/`Tooltip` 的 CSS 原值；相关结论只用「官方页面 CSS 已用 token」这类可读证据，不臆造组件内部实现。
- 无浏览器控制：所有渲染/遮挡结论为**源码与 CSS 级**推断，未在真机截图验证（P1-4 明确标注）。

---

## 2. 旧审计（v0.1.2，`analysis/audit/client.md`）复核

| 旧编号 | 结论 | 0.3.1 状态 | 证据 |
|---|---|---|---|
| P1-1 `conversation.session.panel.section` 不存在 | 空转注册 | **已修**：改用 `conversation.view` + `sidebar.right.pane.tab`，均为真实 Slot | `index.tsx:58,84,92`；`slot-catalog.ts:2472,4429` |
| P1-2 高度/滚动模型错、双输入框 | feed 无滚动容器 | **已修**：`data-conversation-composer-overlay` + 自身唯一滚动器 + `padding-bottom: var(--dsh-composer-height)` | `SwarmBoardTab.tsx:183`；`styles.ts:42-70`；`conversation/ConversationRoot.module.css:553-580`；测试 `client-styles.test.ts:69-94` |
| P1-3 轮询替代 Projection 推送 | 1.5s 轮询 | **仍存**（见 P1-3），且新增第二处挂载点 | `useSwarmState.ts:5,157-188` |
| P1-4 主题 token 名全错 | 11/11 不存在 | **仍存**（见 P1-1） | `styles.ts:12-39` |
| P1-5 未接 Locale | 全英文 | **仍存**（见 P1-2） | 无 `locale/`；`grep ctx.locale` = 0 |
| P1-6 手写松类型掩盖契约漂移 | `Record<string, unknown>` | **仍存**：`DshClientContext` 仍自声明、`register(meta: Record<string, unknown>)` | `index.tsx:17-37` |
| P1-7 测试把不存在的 Slot 断言成成功 | 假绿 | **已修**：断言三个真实 Slot，且校验 bundle 只 require 平台模块 | `client-bundle.test.ts:44-80` |
| 2.8.1 build externals 与 `dsh.client.external` 不一致 | 潜在炸弹 | **仍存**（见 P2-5） | `build.mjs:39-52`；`package.json:44-53` |
| 2.8.2 `sidebar.right.pane.tab` body 未用 `useTabInfo()` | 未用钩子 | **仍存**（见 P1-6） | `index.tsx:84-90` |
| 2.8.3 `openTab(kind, sessionId)` 误用 | 参数错 | **已修**：`commandTarget` → `openTabFromTarget`（官方 sidebar 同款） | `index.tsx:115-123`；`sidebar-right/src/client/shortcuts.ts:38-42` |
| 2.8.4 快捷键 `regions` 缺 `'terminal'` | — | **仍存**（见 P1-6） | `index.tsx:113` |
| 2.8.5 `fetchSwarmState` 死导出 | — | **仍存** | `api.ts:73-81`（全仓仅定义处） |
| 2.8.6 可访问性 | 部分 | **仍存 + 新增**（见 P1-5） | — |
| 2.8.8 双轮询器 | — | **仍存**（见 P1-3） | `SwarmBoardTab.tsx:114` 两处挂载各调一次 |
| 2.8.9 手动/首次刷新拉全量模型 | — | **仍存**：`refresh(true)` 每次点都丢 etag 拉模型目录 | `SwarmBoardTab.tsx:315`；`useSwarmState.ts:116` |
| 2.8.10 `signatureOf` 不完整 | — | **仍存 + 下修**（见 P2-6） | `useSwarmState.ts:10-28` |
| 2.8.11 `SwarmProjectionWireView` 跨层类型导入 | — | **已消失**（0.3.1 无 projection 类型） | `grep WireView` = 0 |
| 2.8.12 插件显示元数据缺失 | `locale/en.json` 无 `meta.title` | **仍存**，归 `@host-infra` 面（`locale/` 目录整体缺失与 P1-2 同根） | `ls locale` → 无 |

---

## 3. 逐条发现

### [P1] P1-1 主题 token 全部命中不存在的变量名，整块色板退化为硬编码

**插件侧证据**
- `src/client/styles.ts:12` `--sw-accent: var(--color-accent, var(--color-brand, #4d6bfe))`
- `src/client/styles.ts:16-19` `--color-text-primary/secondary/tertiary`、`--color-bg-primary`
- `src/client/styles.ts:22-25` `--color-bg-elevated/secondary`、`--dsw-alias-bg-layer-1/2`（只有这两个名字是真的）
- `src/client/styles.ts:29` `--color-border-subtle`；`styles.ts:39` `var(--font-mono,…)`；`styles.ts:58` `var(--font-sans,…)`
- 硬编码色：`styles.ts:13`（`#fff`）、`styles.ts:31-35`（`#3b82f6/#10b981/#f59e0b/#9ca3af/#ef4444`）、`styles.ts:362-363`（`hsl(var(--sw-hue) 62% 48%)` 头像按名哈希取色）、`styles.ts:707`（`#facc15` 搜索高亮）、`styles.ts:36-37`（`--sw-radius: 8px / --sw-radius-sm: 6px`）
- 统计：`grep -o 'var(--dsh-' styles.ts` = **2 处**（且都合法：`--dsh-composer-height`、`--dsh-composer-card-max-width`）；`--dsw-alias-*` = **0 处**；`font-size: Npx` 字面量 **52 处**；`!important` **31 处**。

**官方侧证据**
- `practices.md:34`：「Style with the theme tokens (`--dsw-alias-*`) that … `Theme` lists when available; literal colors are for artwork only. **A renamed token degrades appearance but never breaks rendering.**」→ 这条同时定义了本条为何是 P1 而非 P0。
- 定义位置：`dsh-client-ui-theme/src/styles/design-platform.css:177-197,215,259-262,277-297`（浅色），`:329-349,367,411-414,429-449`（`body[data-ds-dark-theme]`）；`base.css:7-19`（字体栈）、`base.css:21-24`（`--dsw-radius-xs/sm/md/lg/xl`）；`focus.css:1-21`（焦点环 token）。
- 反证：`grep -rn "--color-text-primary\s*:" @deepseek-ai` 在整个安装目录里**只命中** `dsh-experimental-inspector/lib/devtools/application_tokens.css:77`（DevTools 自己的皮肤），**不在产品主题里**；`--font-sans` / `--font-mono` **零定义**。
- 官方同形态面板参照（右侧栏 body）：`dsh-client-ui-sidebar-files/src/client/FilesBody.module.css:9-10`（`color: var(--dsw-alias-label-primary)` + `font-size: var(--dsh-content-font-size-secondary, 13px)`）、`:115-116`（`border-radius: var(--dsw-radius-lg)` + `--dsw-elevation-stroke-color: var(--dsw-alias-border-l2)`）、`:249,296,300`。

**为什么必须改**：现在 `--sw-accent` 永远等于 `#4d6bfe`（品牌色改了、浅/深主题切了都不会变）；所有中性色靠 `color-mix(currentColor …)` 硬凑，能看但对不齐宿主；字号/圆角/状态色自成一套，与相邻的会话与右侧栏面板一眼可辨。且 31 处 `!important` 正是为压制宿主 `button`/`color` 继承而堆出来的，根因就是没接 token。

**建议改法**（全部集中在 `styles.ts:11-40` 的 `:root` 层 + 少量字面量替换，S 工作量）：

| 插件现用 | 官方正解 |
|---|---|
| `--color-text-primary/secondary/tertiary` | `--dsw-alias-label-primary/secondary/tertiary` |
| `--color-bg-primary` / `--color-bg-secondary` / `--color-bg-elevated` | `--dsw-alias-bg-base` / `--dsw-alias-bg-layer-1` / `--dsw-alias-bg-layer-2`；浮层（菜单/弹层）用 `--dsw-alias-bg-overlay` |
| `--color-border-subtle`、自算 `--sw-border-strong` | `--dsw-alias-border-l1` / `--dsw-alias-border-l2`（面板描边走 `--dsw-elevation-stroke-color`） |
| `--color-accent` / `--color-brand` / `#4d6bfe` | `--dsw-alias-state-business-primary`（焦点环同源）或 `--dsw-alias-button-primary-fill`；前景 `--dsw-alias-label-on-color` |
| `--color-text-*` 兜底 hex | 全部删除，保留一层 `color-mix(in srgb, var(--dsw-alias-label-secondary) 60%, transparent)` 级别的兜底即可 |
| `#3b82f6/#10b981/#f59e0b/#9ca3af/#ef4444` | `--dsw-alias-state-business-primary` / `-success-primary` / `-warn-primary` / `-idle-primary` / `-error-primary` |
| `var(--font-sans, …)` | `var(--dsw-font-family)`（`base.css:9,30`） |
| `var(--font-mono, …)` | `var(--ds-font-family-code)`（`base.css:13,31`） |
| `--sw-radius: 8px` / `--sw-radius-sm: 6px` / 字面 `4px/7px/9px/11px/14px` | `--dsw-radius-sm`(8) / `--dsw-radius-xs`(4)；胶囊维持 999px，`14px`→`--dsw-radius-md`(12) |
| `font-size: 12.5px` 基准 + 52 处 px | 基准 `var(--dsh-content-font-size-secondary, 13px)`（官方 sidebar body 同款），次级文案沿用该 token 体系 |
| `#facc15` 搜索高亮 | `color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent)` |

配套：把 `styles.test.ts` 增加一条断言「`css` 中不出现 `--color-`/`--font-sans` 前缀，且不含裸 hex（除 `#fff/#000` 与 artwork）」，防回归。

工作量：**S**（1 文件约 40 行改动 + 1 条测试）。【已核实（源码级：token 定义与官方用法均已读源码；未做在线 Theme 校验）】

---

### [P1] P1-2 客户端未接 Locale：0 注册、0 `locale` 字段、~60 处英文硬编码

**插件侧证据**
- 仓库根**没有 `locale/` 目录**（`ls locale` → 不存在），`package.json` 的 `files`/`exports` 也没有 `./locale/*.json`。
- `index.tsx:63` `label: () => 'Swarm'`、`index.tsx:75` `title: () => 'Swarm Board'`、`index.tsx:79-80`（guide 的 title/description）、`index.tsx:104` 快捷键 `label: () => 'Open Swarm Board'`、`index.tsx:117` `reason: 'No active session'` —— 全是裸字符串，**三个 `slots.register` 都没有 `locale` 字段**。
- 组件内文案：`SwarmBoardTab.tsx`（`'Swarm Board'`/`'Start a swarm'`/`'Refresh'`/`'Add worker'`/`'Nudge lead'`/`'Events'`/`'Search board'`/`'Load earlier messages'` 等）、`MemberRoster.tsx:186-228`（`'Members'`/`'Prune {n} done'`/`'Kill?'`）、`AddWorkerSheet.tsx:23-27,70,158`、`Composer.tsx:206,233-234,241`、`ui.tsx:137-142`（`STATE_LABEL`）、`BoardFeed.tsx:109-113`（`EVENT_LABEL`）、`BoardFeed.tsx:264,285`（`'Loading…'`/`'New'`）。
- 计数：`title=|aria-label=|placeholder=` 属性字面量 **20 处**，可见文本节点 **18 处**，再加 5 张常量表/空态片段。

**官方侧证据**
- `ui-plugin.md:13`：「**Route visible UI text through the Client locale service.**」
- `practices.md:12`：插件 UI 就是 Harness UI 的一部分，要跟随宿主的主题、**locale**、布局。
- 官方同形态实现：`dsh-client-ui-trajectory/src/client/index.ts:63`（`ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }))`）→ `:74` `const t = ctx.locale.bind(NS)` → `:80-88` `ctx.slots.register({ …, locale: NS, label: () => t('view.trajectory') })`；`dsh-client-ui-agent-team/src/client/mount.ts:27` 同样，且组件用 `PropsLocale<typeof NS>` + `t()`（`TeamBoard.tsx:15,44`）。
- 注册位置：`dsh-client-locale/src/client/index.ts:390-404`（`register(ns, dicts)`）、`:452-460`（`bind(ns)`）；`slot-catalog.ts:2500` 明确 label 是 thunk「**re-read on every projection, so localized text follows the active locale without re-registering**」。
- locale 文件名规范：`host-plugin.md:33,36`（`locale/en.json` 的 `meta.title`）与官方包实际布局 `dsh-client-ui-trajectory/locale/{en,zh,ja,…}.json`。

**为什么必须改**：README 全中文、目标用户中文，但 UI 100% 英文；且 `label`/`title` 是「注册时求值」的字符串，切语言后不会刷新——不是纯文案问题，是**注册方式**问题。

**建议改法**
1. 新建 `src/client/locales.ts`：`export const NS = 'swarm'` + `zh`（键集基准）+ `en`，`declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { swarm: SwarmKey } }`。
2. `index.tsx`：`export const inject = ['slots', 'locale']`；`const t = ctx.locale.bind(NS)`；四处注册全部加 `locale: NS`，文案改 `() => t('…')`（`UiPrefs` 的 `showEvents` 之类内部键不动）。
3. 组件改为接收 `t`：`SwarmBoardTab`/`MemberRoster`/`Composer`/`AddWorkerSheet`/`BoardFeed` 从 props 拿 `t`（或用 `PropsLocale`），把 `STATE_LABEL`/`EVENT_LABEL`/`WORKSPACES` 的 label/hint 改成 `(t) => t('…')` 形式。
4. 补 `locale/en.json` + `locale/zh.json` 的 `meta.title/meta.description`（与 `@host-infra` 的打包面协同），`package.json` 加 `"./locale/*.json": "./locale/*.json"` 与 `files`。
5. `formatRelative`（`ui.tsx:127-135`）的 `'now'` 与 `formatClock` 的 `toLocaleTimeString([])` 换成 `Intl` 显式 locale（宿主当前语言），否则 `'now'` 永远是英文。

工作量：**M**（新增 1 文件 + 6 文件文案搬迁）。【已核实（源码级）】

---

### [P1] P1-3 数据通道：两处挂载各跑一条 1.5s 轮询，无共享 store，官方推送通道未利用

**插件侧证据**
- `useSwarmState.ts:5` `POLL_VISIBLE_MS = 1500`；`:157-188` `setTimeout` 自链 + `visibilitychange`；`:110-122` `fetchSwarmStatePayload`（`/api/swarm.state`）。
- 挂载点两处，各自独立实例、各自轮询：`SwarmBoardTab.tsx:114`（每个 `SwarmBoardTab` 一份 `useSwarmState`） ← `index.tsx:44`（`conversation.view`）与 `index.tsx:49`（`sidebar.right.pane.tab`）。两个面板同时可见时 = **2×40 req/min**，且两份互不共享的 `view` 状态（一个面板删了 worker，另一个要等下个 tick）。
- 无 `AbortController` 取消：`useSwarmState.ts:157-188` 的 `disposed` 只挡定时器，不挡已发出的 `fetch`；`api.ts` 支持 `signal` 但客户端从不传（`SwarmBoardTab` 卸载后 in-flight 仍会 `setView`）。
- 未用槽位给的可见性/数据钩子：`index.tsx:84-90` 注册 `sidebar.right.pane.tab` 时**没有消费 `useTabInfo`**（官方 body 靠它拿 `visible`/`refreshShortcut`）；`slot-catalog.ts:4429-4470` 的 `standardProps` 里还给了 `useSession`、`useSessions`、`useSessionStatus`、`useProjection`、`usePanelInfo`——当前一个都没用。
- `signatureOf`（`useSwarmState.ts:10-28`）在 etag 存在时只用 `etag + posts.length + models.length` 判「无变化」。
- Host 侧已具备条件（非本次改动面，仅说明可行）：`src/host/routes.ts:44-81` 支持 `etag/since/known/tail`；`src/host/store.ts:1-20` 明确看板走 `ctx.storageDomain` **刻意不写 Session 日志**。

**官方侧证据**
- 官方 panel 的共享状态写法：`dsh-client-ui-agent-team/src/client/mount.ts:9,31,44-50`（`createSnapshotStore` + 通过槽位 `inject` 把 store 交给组件），`TeamBoard.tsx:24` 用 legacy 标准钩子读；即**一个包一个 store，多个挂载点共享**。
- 推送通道的两条官方路径，以及本条为何只能选其一：
  1. `wire.view` + `useProjection`（push 模型）：`practices.md:38`「When the Client needs a value derived from a session, declare `wire.view` on the Host projection. The value reaches the Client already computed」；`dsh-api-session-controller/src/client/sessions/projection-store.ts:1-18` 说明「host is the only computation site … No client-side domain folding」；`slot-catalog.ts:2472-2500` 的 `standardProps` 含 `useProjection`。**但 projection 只能折叠 Session 事件**，而 0.3.1 的看板按设计不进 Session 日志（`store.ts:1-20`），所以这条**在现状下不适用**——是设计取舍，不是遗漏，不要按「改成 projection」硬推。
     **补充（交叉线索，来自 `@host-core` #4）**：那条「不能写日志」的前提已被官方 API 松动——`dsh-session/src/index.ts:460-508` 的 `appendPluginRecord(session, 'plugin:…', data)` 会写 `ignorable: true` 的 `plugin:` 记录，fork/resume 会带走；但同一份 docblock 明写「**Only production source under `packages/experimental/` may call this function**」，`practices.md:21` 也写「reserved for DSH's experimental packages … 迁移只 best-effort」。⇒ 通道**技术上存在、第三方可用性待上游确认**；是否切换是 Host 侧决策（`@host-core` 方案 A：storageDomain + 摘要入日志 / 方案 B：日志为权威 + projection）。**客户端只需要「状态可达」，两种方案都不改本报告的结论**：方案 A 继续走 HTTP（本报告 P1-3 的共享 store 改法有效）；方案 B 才轮到把 `useSwarmState` 换成 `useProjection`（届时删掉轮询链即可，接口面不变）。
  2. `ctx.remote.<ns>`（typert RPC）：`agent-team` 走 `ctx.inject(['remote','remote.agentTeams'])`（`mount.ts:36-47`），但 remote namespace 由 `dsh-api-remotes/src/client/index.ts:198-214` 的**固定数组**装配，第三方插件无注册入口；因此插件的 HTTP 路由（`ctx.connection.fetch`，`routes.ts:2,44`）是**当前唯一可用的官方通道**，继续用是对的。
- 结论：本条的改法是「把已有通道用对、用少」，而不是换通道。

**为什么必须改**：40 次/分 × 2 面板 = 每个打开的会话约 4800 次/时；Host 每次都要 `swarm.getStatePayload`（含 `rootOf` + 序列化全量 view），在 10 worker 的板上是纯浪费；两个面板状态漂移会出现「这边刚 kill，那边还显示 working」。

**建议改法**（按投入产出排序）
1. **抽成模块级单例 store**（`useSyncExternalStore` 或官方风格的 `createSnapshotStore` 等价物）：
   `swarmStateStore.ts` 导出 `subscribe(sessionId, cb)` / `getSnapshot(sessionId)` / `retain(sessionId)`（引用计数），轮询链只在**首个 retainer** 启动、**归零**时停止。`useSwarmState` 变成薄 hook，`SwarmBoardTab` 两处挂载共享同一份 `SwarmView`。预计请求量 -50%（S/M）。
2. **可见性收口**：在 `pane` 分支用槽位给的 `useTabInfo` 的 `tab.visible`，在 `view` 分支用 `usePanelInfo(info => info.activePanelId === null)`（官方 `RightbarRoot.tsx:35` 同款用法）；不可见时把周期放到 15–30s 或直接停（`document.visibilityState` 只覆盖「窗口最小化」，覆盖不了「被同窗口面板盖住」）。
3. **请求随组件生命周期取消**：`useSwarmState` 内建 `AbortController`，`useEffect` 清理时 `abort()`，并把 `signal` 传给 `fetchSwarmStatePayload`（`api.ts` 已支持）。
4. **别在每次手动刷新拉模型目录**：`refresh(true)` 改为「首次 tick + 用户在 AddWorker 面板展开时」才 `includeModels`，其他情况带 etag（`useSwarmState.ts:116,315`）。
5. 周期建议：活动看板 1.5s → **3s**；`view.active === false` 时降到 10s（现在也是 1.5s 白跑）。

工作量：**M**（1 新文件 + `useSwarmState` 重写约 120 行）。【已核实（源码级；请求量数字为静态推算）】

---

### [P1] P1-4 `view` 变体的「New worker」浮层会钻到宿主 composer 底下

**插件侧证据**
- `styles.ts:277-283`：`.sw-overlay { position: absolute; inset: 52px 0 0 0; z-index: 10; }` —— `bottom: 0` 落在 `.sw-root`（`styles.ts:43` `position: relative`）的**border box 底边**。
- `styles.ts:68-70`：`.sw-root[data-sw-variant="view"] { padding-bottom: var(--dsh-composer-height, 0px) }` —— 这段内边距是为「宿主 composer 浮在底部」预留的；而绝对定位元素是相对 padding box 定位的，**不会**受 padding-bottom 保护。
- `SwarmBoardTab.tsx:351-365`：sheet 就挂在这个 `.sw-overlay` 里；sheet 自身 `padding: 8px 10px 12px`（`styles.ts:288-298`）与 `.sw-sheet-foot`（`styles.ts:301`）在最底部，即「Spawn」按钮落在被遮挡区。

**官方侧证据**
- `dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css:569-580`：view 区 `flex: 1 1 0; min-height: 0; overflow: hidden`，而 `.composerSeat` 是 `position: absolute; right/bottom/left: 0`——**composer 座位浮在 view 区之上并覆盖底部一条带**；`ConversationContent.tsx:44-60` 把座位高度发布为 `--dsh-composer-height` 就是让 view 自己让出这条带。
- `StatsView.tsx:198-205`：官方 view 的滚动器带 `role="region"` + `aria-label` + `tabIndex={0}`，且**整个 view 根都带 `data-conversation-composer-overlay`**——官方从不把「可交互区域」铺到 composer 带下面。

**为什么必须改**：在会话主视图（默认入口，README 首推）里点「+ Worker」，sheet 底部约 100–150px（正好是 Spawn/Cancel 行与 Workspace 提示）被宿主输入卡压住，用户看到的是「表单被截断/点不到提交」。窄窗口更糟。

**建议改法**（二选一，S）
- 保守（S）：`styles.ts:279-282` 改 `inset: 52px 0 var(--dsh-composer-height, 0px) 0;`（`--dsh-composer-height` 已由宿主写在滚动体上，`.sw-root` 内可继承）。
- 更符合官方形态（M，可选）：把 sheet 换成 portal 到 `document.body` 的对话框，并注册 `shell.overlay` 槽位（`agent-team/mount.ts:35-47` 就是这么弹确认框的）；官方对所有浮层的硬性要求是「fixed overlays must portal to the document body because the docked composer contains them」（`slot-catalog.ts:301-315` 各 input/dock 槽位注释同句）。
- 顺带补 `role="dialog" aria-modal="true"` + `aria-labelledby`（当前 `styles.ts:279` 只有背景遮罩 + 手动 Esc）。

工作量：**S**（保守解）/ **M**（portal 解）。【已核实（源码 + CSS 级；未在真机截图确认遮挡像素，属源码推断）】

---

### [P1] P1-5 可访问性：非法 ARIA 嵌套、无 live region、重命名不可键盘、补全无 activedescendant

**插件侧证据**
- **非法嵌套**：`MemberRoster.tsx:65-77` 成员行是 `div role="button" tabIndex={0}`，内部 `:106-165` 又塞了 4–6 个 `<button>`/`<select>`。`role="button"` 的可访问性树会把后代交互元素压成「按钮文本」，屏幕阅读器无法逐项聚焦（官方不用这种结构）。
- **无 live region**：`BoardFeed.tsx:258-309` 的滚动器与 `:268-301` 的消息列表都没有 `role="log"`/`aria-live`；新帖只能靠视觉，键盘/读屏用户拿不到通知。官方 chat 用 `role="status" aria-live="polite" aria-atomic="true"`（`dsh-client-ui-chat/.../RunningStatus.tsx:39`、`TurnProcessNodeView.tsx:36`）。
- **重命名只能双击**：`SwarmBoardTab.tsx:88` `onDoubleClick` 是唯一入口，键盘/触摸无法触发；`:99-110` 的 input 也没有 `aria-label`。
- **补全无 ARIA 连接**：`Composer.tsx:171-191` 菜单有 `role="listbox"`/`role="option"`，但 textarea（`:202-221`）没有 `aria-expanded`/`aria-controls`/`aria-activedescendant`，焦点始终在 textarea，读屏不会播报高亮项。
- **输入无标签**：`SwarmBoardTab.tsx:387-393` 搜索框、`Composer.tsx:206` 的 textarea 只有 `placeholder`，无 `aria-label`。
- **刷新按钮两处无 `aria-keyshortcuts`**：`SwarmBoardTab.tsx:310-318`。
- 反向亮点：`MemberRoster.tsx:73-77` 处理了 Enter/Space；`styles.ts:169-172` 有 `:focus-visible`；`styles.ts:990-993` 有 `prefers-reduced-motion`。

**官方侧证据**
- `practices.md:35`：复刻宿主控件时要保留用户依赖的行为——原文举例就是「**Modal focus and Escape handling, `role="switch"` with `aria-checked`, and Tooltip placement**」。
- 官方 body 的完整可访问结构：`StatsView.tsx:198-205`（`role="region"` + `aria-label={t('view.stats')}` + `tabIndex={0}`）；`dsh-client-ui-sidebar-files/src/client/FilesBody.tsx:84-93`（每个 icon 按钮 `aria-label={t('reload')}` + `aria-keyshortcuts={tab.refreshShortcut?.aria}` + `aria-pressed` for 自动刷新）。
- 官方不把可点行做成 `role=button` 包按钮：`TeamBoard.tsx:52-66` 用真 `<button>` + `aria-expanded` + `aria-controls`，子交互独立成 `<li>`。

**为什么必须改**：这是「同一应用」体验里最容易失分的一类；且 `role=button` 包按钮在部分读屏（VoiceOver）下会直接吞掉内层按钮，等于把「Mention/模型切换/Kill」做成不可达操作。

**建议改法**
1. 成员行拆结构：外层 `<li>`/`<div className={css.row}>`，行内放一个 `<button>` 只负责「筛选」+ 一段静态信息块，操作按钮独立成同级 `<button>`（`aria-pressed={selected}` 保留）。
2. `BoardFeed`：滚动器加 `role="region" aria-label={t('board.feed')}`；给「新帖数量」加一个视觉隐藏的 `role="status" aria-live="polite"`（复用 `sw-unread` 的计数即可），列表本身不用 `aria-live`（会播报整板）。
3. `EditableTitle`：加一个 `aria-label={t('board.rename')}` 的图标按钮 + `h3` 上 `tabIndex={0}` + `onKeyDown` 进编辑；input 加 `aria-label`。
4. `Composer`：textarea 加 `role="combobox"`（或至少 `aria-autocomplete="list" aria-expanded={mentionOpen} aria-controls="sw-mention-list" aria-activedescendant={activeId}`），菜单项给稳定 `id`。
5. 搜索框、composer 补 `aria-label`；刷新按钮补 `aria-keyshortcuts`（见 P1-6 的 `refreshShortcut`）。
6. 5 个 `title=` 原生提示（`title="Refresh (reloads model list)"` 等）换成可聚焦提示（官方 `Tooltip` 形态：`label` + `shortcutKeys` + `side`），至少不要用 `title` 承载**必要信息**（`title` 在键盘聚焦时不显示）。

工作量：**M**。【已核实（源码级）】

---

### [P1] P1-6 右侧栏 tab 与快捷键：注册成功但契约只用了三分之一

**插件侧证据**
- `index.tsx:76-81` 的 `guide` 条目没有 `commandId`（官方条目结构允许并推荐把快捷键挂到 guide 卡片上）。
- `index.tsx:92-98` 注册了 `sidebar.right.pane.tab.title` 渲染固定文本 `Swarm Board`——按官方语义这是给「**动态标题**」用的插槽（终端名、chat 首行），当前标题是静态的，属于**冗余注册**（官方：不注册就用 `title(address)` 打开时捕获的文本）。
- `index.tsx:84-90` 的 body 注册没有 `inject`，因此拿不到 `useTabInfo`（`tab.visible`、`tab.refreshShortcut`、`tab.actions`）。
- `index.tsx:113` `regions: ['page', 'editable']`，缺 `'terminal'`（官方 sidebar 命令三个 region 全占）。
- `SwarmBoardTab.tsx:310-318` 刷新按钮用硬编码 `title`，未用 `tab.refreshShortcut.keys/aria`。
- `index.tsx:32-34,101-126` 依赖 `shortcuts` 服务但并不在 `export const inject` 里（靠 `ctx.inject` 兜底，可运行，但与官方 `inject` 显式列举风格不一致，见反例 `dsh-client-ui-deliverables/src/client/index.ts:46`）。

**官方侧证据**
- `slot-catalog.ts:4429-4470`：`sidebar.right.pane.tab` 是 `keyed` Slots，`hookContext: 'TabHookContext'`、`slotInject: 'SidebarRightTabInjected'`，`standardProps` 含 `usePanelInfo/useSession/useSessions/useSessionStatus/useProjection`。
- `dsh-client-ui-sidebar-right/src/client/tab-info.ts:20-52`：`useTabInfo()` 返回 `{ sidebar, panel, tab }`，其中 `tab.visible`（`visible = active && (float || expanded...)`）与 `tab.refreshShortcut`（`shortcuts.find(row => row.id === 'page.refresh')`）就是「该不该干活 / 刷新该显示什么键」的官方答案。
- `dsh-client-ui-sidebar-right/src/client/shortcuts.ts:26-45`：官方命令 `regions: ['page','editable','terminal']`、`modals: []`、`resolve` 里先取 target 再 `isTargetCurrent` 兜底；插件 `index.tsx:115-123` 缺 `isTargetCurrent` 校验（切会话后旧 target 仍会 `openTabFromTarget`）。
- `dsh-client-ui-sidebar-right/src/client/tab-registry.ts:98-152`：`title(address)` 是「opening 时捕获」的静态面，`keepMounted`/`multiple`/`patterns`/`canOpen` 各有用处；`SidebarRight.tsx:208` 显示 `keepMounted === true` 才保留 body。
- `dsh-client-ui-sidebar-right/src/client/shell/*.css:183`：官方 tab 区字号 `var(--dsh-content-font-size-secondary, 13px)`（与 P1-1 的类型尺度呼应）。

**为什么必须改**：
- 冗余的 `title` 注册意味着每个 tab chip 渲染都白跑一层 React，且以后想改标题会「改了注册表不生效」的错觉；
- 没有 `useTabInfo` → 面板被折叠/浮窗遮挡时仍以 1.5s 轮询（P1-3 的直接成因）；
- 刷新不显示官方 `⇧⌘R` 之类绑定时，用户以为没快捷键；
- `resolve` 缺 `isTargetCurrent`，在「切会话后按 ⌘⇧M」会往旧 target 开会话的 board。

**建议改法**（S，半小时级）
1. 删掉 `index.tsx:92-98` 的 `.tab.title` 注册（除非将来做动态标题）。
2. body 注册加 `inject: () => ({ hooks: { tabInfo } })` 或直接在组件里用标准 props 的 `useTabInfo`，把 `tab.visible` 传给 `useSwarmState(sessionId, { enabled: visible })`。
3. 刷新按钮改 `aria-keyshortcuts={tab.refreshShortcut?.aria}` + 提示文案带 `tab.refreshShortcut?.keys`。
4. `regions: ['page','editable','terminal']`；`resolve` 里补 `if (!scope.sidebarRight.isTargetCurrent(resolved)) return`（参考官方 `shortcuts.ts:38-42`）。
5. guide 条目加 `commandId: 'dsh-plugin-swarm.open-board'`（`tab-registry.ts:62-64` 明确该字段就是「显示已注册快捷键」）。
6. `export const inject = ['slots', 'locale', 'shortcuts']`（`shortcuts` 与 `sidebarRight*` 按 `ctx.inject` 可选依赖保留亦可，但官方常态是显式列出）。

工作量：**S**。【已核实（源码级）】

---

### [P2] P2-1 死代码：8 个无用 CSS 类 + 1 个死导出

**插件侧证据**：`styles.ts:946-980` 整块 `.sw-compact{,-head,-title,-count,-members,-member,-latest}`（外加 `styles.ts:11,80,991` 三处选择器里的 `.sw-compact`）没有任何组件渲染；`styles.ts:122` `.sw-btn-sm` 未被使用；`api.ts:73-81` `fetchSwarmState` 全仓无调用方。
**官方侧证据**：`practices.md:35` 要求自绘控件「keep only what users rely on」；死 CSS 会随主题迁移一起被误改。
**为什么改**：约 35 行 CSS + 9 行导出是纯维护负担，且 `--sw-compact` 的存在会让人误以为有「紧凑模式」这个入口（README 未提）。
**建议**：删 `.sw-compact*` 块与三处选择器、删 `.sw-btn-sm` 与 `fetchSwarmState`（保留 `fetchSwarmStatePayload`）；顺带把 `styles.ts:24` `--sw-base` 的 `Canvas` 兜底删掉（该行注释明确说「never fall back to the UA Canvas colour」，代码却仍留着，自相矛盾）。
工作量：**S**。【已核实（脚本比对 127 个类：8 个 dead）】

---

### [P2] P2-2 `useNow(30s)` 打穿 `PostItem` memo，隐藏页仍在滴答

**插件侧证据**：`useSwarmState.ts:258-266`（30s `setInterval`，未判 `document.hidden`）；`SwarmBoardTab.tsx:115` 取 `now` 后一路透传到 `BoardFeed.tsx:103-115` 的 `PostItem` props；`PostItem = memo(...)`（`BoardFeed.tsx:115`）因此**每 30 秒整体重新渲染一次全部可见帖子**（500 帖即 500 次组件调用），`formatRelative` 也每次全量重算。
**官方侧证据**：`practices.md:26-29` 的取向是「订阅最小切片、纯函数折叠、引用不变则零成本」；官方把「相对时间」这类高频小值放在叶子（`RunningStatus.tsx` 单独组件 + 单独 store）。
**建议**：把 `<time>` 抽成 `<RelativeTime ts={post.timestamp} />` 叶子组件，由它自己 `useNow()`；`PostItem` 去掉 `now` prop，`memo` 重新生效。`useNow` 加 `visibilitychange` 暂停。
工作量：**S**。【已核实（源码级）】

---

### [P2] P2-3 无驻留上限：`loadEarlier` 可无限前置，整板常驻 DOM

**插件侧证据**：`useSwarmState.ts:190-210` / `:212-234` 每次前置 200 条且没有上限；`BoardFeed.tsx:271-301` 全量 `posts.map` 渲染；冷启动 `COLD_TAIL = 200`（`useSwarmState.ts:7`）。
**官方侧证据**：官方视图用「驻留上限 + loadOlder」而不是无限增长：`dsh-client-ui-trajectory/src/client/TrajectoryView.tsx:37`（`HISTORY_PAGE_NODES = 50`）+ `:538-542`（`loadEarlierHistory` 只加 50 个节点）。官方没有 DOM 虚拟化工具包（`dsh-chunked-list` 是 projection 的不可变列表结构，`README.md:1-3` 明确用途），所以窗口化要自写。
**建议**：给 `posts` 加两侧驻留窗（例如保留「当前视口 ± 200 条」），把更远的分页结果标记为「可重新拉取」；或给 `BoardFeed` 加简单的等高行窗口化（帖子高度不定，建议先做驻留窗，成本更低）。同时把 `postsOffset` 语义改为「已加载窗口起点」，跳转 `#seq` 仍走 `loadToSeq`。
工作量：**M**。【已核实（源码级）】

---

### [P2] P2-4 自绘焦点环覆盖官方 `focus.css`，且会给鼠标用户画环

**插件侧证据**：`styles.ts:169-172` `.sw-root :focus-visible { outline: 2px solid var(--sw-accent-line); outline-offset: 1px }`；`:174-179` 再把一批输入框的 outline 关掉换容器环。
**官方侧证据**：`dsh-client-ui-theme/src/styles/focus.css:1-12`（`--dsw-focus-ring-width: 2px`、`:focus-visible { outline-color: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)) }`）+ `:18-21`（`html[data-input-modality='pointer'] body :focus-visible:not(:read-write) { --dsw-focus-ring-color: transparent }` → **指针操作不画环**）。
**为什么改**：插件重新声明 `outline` 后，宿主的「鼠标点击不显示焦点框」策略对板内全部控件失效，与相邻聊天区行为不一致；颜色也绕过了 `--dsw-focus-ring-color`（用户自定义焦点色不生效）。
**建议**：删掉 `styles.ts:169-172`，只保留「容器代理聚焦」的那几条（`:174-179` 用 `outline: none` 但对**容器**加 `--dsw-focus-ring-color` 驱动的 ring，或直接用 `box-shadow: 0 0 0 var(--dsw-focus-ring-width) var(--dsw-alias-state-business-primary)`）。
工作量：**S**。【已核实（源码级）】

---

### [P2] P2-5 构建面：externals 14 项 vs 实际 require 2 项；无 `dsh.client.external`；多注入一个无用包

**插件侧证据**：`lib/client.js` 真实 `require` 只有 `react`(×6)、`react/jsx-runtime`(×7)；`build.mjs:39-52` 却把 `react-dom`、`@deepseek-ai/cordis`、`zod`、`dsh-client-store`、`dsh-client-ui-slots`、`dsh-client-ui-primitives`、`dsh-client-ui-dockkit`、`dsh-client-ui-sidebar-right`、`dsh-client-ui-session` 全列 external；`package.json:44-53` 的 `dsh.client` 只有 `platform`/`inject`，**没有 `external`**；`package.json:49-53` 注入了 `@deepseek-ai/dsh-client-ui-session`，但客户端代码未用该包任何能力（0 处 `sessions`/`session` 服务消费）。
**官方侧证据**：`ui-plugin.md:9`「declare non-baseline runtime imports in `dsh.client.external`」；`practices.md:35`「Do not `require('@deepseek-ai/dsh-client-ui-primitives')` or load any other Harness Client package as a module; `dsh.client.inject` entries only order activation」。
**为什么改**：现在两份清单（esbuild externals 与 `dsh.client.external`）**既不一致也不存在**，将来任何人一写 `import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'`，会得到一个「构建能过、运行期模块表里未必有」的隐雷；而 `ui-session` 的注入是白等一次激活顺序。
**建议**：`build.mjs` 的 `clientExternals` 收敛为 `['react','react/jsx-runtime']`（与真实 require 同步，并在注释里写「新增平台模块必须同步 `dsh.client.external`」）；`package.json` 的 `dsh.client.inject` 去掉 `ui-session`，保留 `conversation`（`conversation.view` 的 owner）与 `sidebar-right`（`sidebarRight*` 提供者）；给 `client-bundle.test.ts` 加一条「`clientExternals` 与 bundle 实际 require 集合相等」的断言。
工作量：**S**。【已核实（构建产物 + build 脚本 + manifest 三方比对）】

---

### [P2] P2-6 `signatureOf` 在 etag 路径下只看「帖子数 + 模型数」，成员态变化可能被吞

**插件侧证据**：`useSwarmState.ts:10-28`：有 etag 时签名 = `e:${etag}:${posts.length}:${models.length}`，仅当无 etag 才把 `members`（state/unread/postCount/gitBranch）、`stallWarning`、`title` 等拼进签名；`commit`（`:101-108`）靠这个签名跳过 `setView`。
**官方侧证据**：官方对「值未变」的判定基于**引用稳定**而非摘要（`practices.md:26`「returns the same reference for events it ignores … which suppresses publication」；`projection-store.ts:1-18` 同思路）。
**为什么改**：如果 host 的 etag 只覆盖「帖子流」（很可能：`getStatePayload` 的 etag 由帖子派生更自然），那么 worker 从 `working`→`stopped`、`unread` 变化、`stallWarning` 出现时，只要帖子数与模型数不变，客户端**不会重渲染**名册——看板会「卡在 working」。这条现在无法从客户端代码证明是否发生，取决于 host etag 语义（`src/host/service.ts`，属 `@host-core` 面）。
**建议**：客户端把签名改为「etag + 名册摘要 hash（members 已拼接的字符串）+ posts.length」，或在 host 侧把 `members/title/stallWarning` 一并纳入 etag（两处任选其一即可消除该风险）。同时把 `refresh(true)` 丢 etag 的行为（P1-3 第 4 项）收敛。
工作量：**S**。**【未核实】**——需与 `@host-core` 确认 etag 的派生字段；本条只声明「客户端判定过弱」这一端。

---

### [P2] P2-7 错误/空态：无重试、warn 横幅无 `role`、骨架屏无 `aria-busy`

**插件侧证据**：`SwarmBoardTab.tsx:332-340` 错误横幅有 `role="alert"` + Dismiss，但**没有重试**（只能等轮询或点刷新）；`:341-349` 停滞横幅无 `role`（`role="status"` 更合适）；`:257-269` 骨架屏 `.sw-skeleton` 无 `aria-busy`/`role="status"`、无文案；`:417-419` 的 `sw-feed-count` 用 `title` 承载「可见/已加载」解释。
**官方侧证据**：官方 body 的空/错态是「结构化容器 + 本地化文案 + 带 label 的控件」（`FilesBody.tsx:64-70` 的 `data-files-state` 容器 + `t('noWorkspace')`）；`RunningStatus.tsx:39` 用 `role="status" aria-live="polite"` 播报状态。
**建议**：错误横幅加「Retry」按钮（调 `refresh()`）；停滞横幅 `role="status"`；骨架屏外层 `aria-busy="true" aria-live="polite"` 并加一句 `t('board.loading')`。
工作量：**S**。【已核实（源码级）】

---

### [P2] P2-8 板内键盘处理绕开官方输入模态，`/` 与 `Esc` 语义不统一

**插件侧证据**：`SwarmBoardTab.tsx:185-199` 用 `el.addEventListener('keydown')` 挂在 root 上处理 `/`（聚焦搜索）与 `Esc`（清筛选），依赖 `[search, filterMember, showAdd]` 每次变化**重挂监听**（`:199`）；`BoardFeed` 无 ↑↓ 行间导航；`MemberRoster` 无列表语义（`role=""`）。
**官方侧证据**：官方把可注册的快捷键统一进 `shortcuts` 服务（`dsh-client-shortcuts/src/client/types.ts:1-36` 的 `regions`/`modals`/`resolve`），而 `Esc` 属保留键（`configuration.ts:110-113` 的 `reserved` 判定含 `Escape`）→ **`Esc` 留在本地是对的**，`/` 则可以注册为命令（获得可配置绑定 + 冲突检测 + 菜单展示）。官方还通过 `[data-dsh-automatic-focus]` / `data-input-modality` 统一输入模态（`base.css:37-39`、`focus.css:18-21`）。
**建议**：`/` 注册成 `shortcuts.register({ id: 'swarm.search', regions: ['page'], modals: [] })`，`resolve` 里 `document.querySelector('[data-sw-root] input')?.focus()`（或用 ref 通信）；本地监听仅保留 `Esc`，并用 `useEffect` 依赖收敛（或用 `useRef` 存最新值避免重挂）。
工作量：**S**。【已核实（源码级）】

---

### [P2] P2-9 草稿写入放大 + 每键一次 `sessionStorage`

**插件侧证据**：`Composer.tsx:56-57`：`useEffect(() => writeDraft(sessionId, draft), [sessionId, draft])` —— 每敲一个字符同步写一次 `sessionStorage`（`:35-42` 内部再 `setItem`/`removeItem`），长草稿（几百字）时是可感知的主线程抖动；`Composer.tsx:219` 的 `onBlur` 用 `setTimeout(…,120)` 关补全，未清理定时器。
**官方侧证据**：官方草稿走 Session 输入 store 的 `persistDraft()`（`ConversationContent.tsx:40-46`，由 Conversation 层统一节流/绑定），不在每次键入时落盘。
**建议**：`writeDraft` 加 300–500ms 去抖（`useRef` + `setTimeout`，卸载时 flush）；`onBlur` 定时器存 ref 并在卸载/重新聚焦时清理。
工作量：**S**。【已核实（源码级）】

---

## 4. Token 映射表（可直接照抄的替换清单）

完整对照见 P1-1 表格；补充三条容易踩的：
1. **深色切换不需要插件写任何 `dark` 分支**：官方在 `body` / `body[data-ds-dark-theme]` 两级重绑 `--dsw-alias-*`（`design-platform.css:176` vs `:328`），插件只要不自带 `@media (prefers-color-scheme)` 就会自动跟随——当前 `styles.ts` 里**没有任何** `prefers-color-scheme`/`data-ds-dark-theme` 分支（这是对的，务必保持）。
2. **弹层背景用 `--dsw-alias-bg-overlay`**（`design-platform.css:191` 浅 / `:343` 深），当前 `--sw-popover` 的 `color-mix(currentColor 7%, base)` 在深色下会偏亮。
3. **描边/分隔线用 `--dsw-alias-border-l1/l2`**，`--sw-border-strong` 的自算 20% 与官方 `l2`（浅 10% 黑 / 深 12% 白）不等价，是「板和宿主看着像两个产品」的主要来源之一。

---

## 5. 官方能力对照表

| 官方能力 | 插件现状 | 结论 |
|---|---|---|
| `conversation.view` Slot 注册（`{name,id,order,label}`） | `index.tsx:58-66` 用对 | ✅ 保留；补 `locale` |
| `data-conversation-composer-overlay` + `--dsh-composer-height` | `SwarmBoardTab.tsx:183` + `styles.ts:68-70` | ✅ 官方同款（`TrajectoryView.tsx:545`、`StatsView.tsx:198`） |
| `sidebar.right.pane.tab` / `.title` keyed Slot | `index.tsx:84-98` | ⚠️ key 用对，`.title` 冗余（P1-6） |
| `sidebarRightTabs.register(def)`（`id/kind/priority/keepMounted/title/guide`） | `index.tsx:70-82` 字段全部合法 | ✅ 保留；`guide` 可加 `commandId` |
| `shortcuts.register`（`defaults/regions/modals/resolve`） | `index.tsx:102-125` 结构对 | ⚠️ 缺 `isTargetCurrent`、缺 `terminal`、label 未本地化 |
| `ctx.locale.register/bind` + Slot `locale` | 未使用 | ❌ P1-2 |
| `--dsw-alias-*` / `--dsh-*` 主题 token | 11 个名字全部不存在 | ❌ P1-1 |
| `--dsw-focus-ring-*` + `data-input-modality` | 自绘 outline 覆盖 | ❌ P2-4 |
| `useTabInfo()`（`visible`/`refreshShortcut`/`actions`） | 未使用 | ❌ P1-3 / P1-6 |
| `usePanelInfo` / `useProjection` / `useSessionStatus`（standardProps） | 未使用 | ⚠️ `usePanelInfo` 可用于可见性；`useProjection` 因「看板不落 Session 日志」暂不可用（属设计取舍） |
| `ctx.connection.fetch` 认证路由 | `routes.ts:44` 用了 | ✅ 第三方插件唯一可用的自定义通道 |
| `ctx.remote.<ns>` RPC | 不可用（`api-remotes` 固定装配表） | — 不是遗漏 |
| `shell.overlay` Slot（浮层） | 未使用，浮层自绘在 root 内 | ⚠️ P1-4 的可选解 |
| 平台模块导入纪律（禁止 require 其他 client 包） | 只 require `react`/`jsx-runtime` | ✅ 做对了（官方明确禁止，`practices.md:35`）——**不要**为了「用官方 panel/card 组件」去 import `dsh-client-ui-primitives`；正确做法是照抄它的 markup/CSS |
| Tooltip（`label` + `shortcutKeys`） | 5 处原生 `title=` | ⚠️ P1-5 / P2-7 |
| `aria-live` / `role="status"` 播报 | 无 | ❌ P1-5 |

---

## 6. 落地顺序建议

1. **P1-1 token 层**（S）→ 一次性把 `styles.ts:11-40` 换成 `--dsw-alias-*`，视觉立刻对齐宿主，后续改动都在正确地基上。
2. **P1-4 浮层遮挡**（S）→ 一行 `inset` 修正，立刻消除「加 worker 点不到提交」。
3. **P1-6 契约补齐**（S）→ 删冗余 title 注册、接 `useTabInfo`、补 `isTargetCurrent`/`terminal`/`commandId`。
4. **P1-3 共享 store + 可见性 + abort**（M）→ 请求量与状态漂移一起解决；依赖 P1-6 的 `visible`。
5. **P1-2 Locale**（M）→ 与 `locale/en.json`（`meta.*`）一起做，跨 `@host-infra` 的打包面。
6. **P1-5 可访问性**（M）→ 结构改动最大，放最后一批但必须做。
7. P2 九条按「P2-1 死代码 → P2-4 焦点环 → P2-6 签名 → P2-2 now → P2-9 草稿」顺序清（都是 S），P2-3 驻留窗单独排期（M）。

不改但需记住的两条**反向**结论（避免下一位审计者「优化错方向」）：
- **不要**为了「统一组件」而 import `dsh-client-ui-primitives`/`dsh-client-ui-dockkit`（`practices.md:35` 明令禁止；构建 externals 里出现它们只是模板遗留）。
- **不要**简单地把看板改成 Session Projection（`practices.md:38` 看起来很像答案）：0.3.1 的看板刻意不写 Session 日志（`store.ts:1-20`），而 projection 只能折叠日志事件，因此在**现状下**不可行。但注意这条前提正在被 `@host-core` #4 挑战：`appendPluginRecord`（`dsh-session/src/index.ts:460-508`，`ignorable` 记录）技术上已存在，只是官方限定给 experimental 包（`practices.md:21`）。若 Host 侧最终选「方案 B：日志为权威」，客户端把 `useSwarmState` 的轮询链替换成 `useProjection('swarm')` 即可，组件层不用改——**所以现在先做 P1-3 的共享 store，不会白做**（它同样是方案 B 的过渡形态）。

---

## 7. 证据索引（可复现）

```bash
# 1) 插件侧 token 现状
grep -o 'var(--dsh-[a-z0-9-]*' src/client/styles.ts | sort | uniq -c     # => 2 处
grep -c -- '--dsw-alias-' src/client/styles.ts                          # => 0
grep -o '#[0-9a-fA-F]\{3,8\}\b' src/client/styles.ts | sort | uniq -c    # => 7 处
grep -o "font-size: [0-9.]*px" src/client/styles.ts | wc -l             # => 52
grep -o "!important" src/client/styles.ts | wc -l                       # => 31

# 2) 官方 token 定义（浅/深两套）
sed -n '177,197p;259,262p;277,297p' \
  /opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-ui-theme/src/styles/design-platform.css
sed -n '329,349p;411,414p;429,449p' <同上>

# 3) 插件用的 --color-*/--font-* 在官方存在吗？
grep -rn -- "--color-text-primary\s*:" /opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai
#   => 仅 dsh-experimental-inspector/lib/devtools/application_tokens.css:77（DevTools 皮肤）
grep -rn -- "--font-sans\s*:" /opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai  # => 0

# 4) 官方 Slot 契约（本机唯一可读目录）
sed -n '2472,2540p' .../dsh-cordis-client-runner/src/client/slot-catalog.ts   # conversation.view
sed -n '4429,4470p' .../dsh-cordis-client-runner/src/client/slot-catalog.ts   # sidebar.right.pane.tab

# 5) bundle 真实依赖 & 死 CSS
grep -o 'require("[^"]*")' lib/client.js | sort | uniq -c                     # => react, react/jsx-runtime
node -e '…比对 styles.ts 与 *.tsx 的 sw-* 类…'                                  # => 8 个 dead（sw-compact* + sw-btn-sm）

# 6) 验证
npx tsc --noEmit                                   # 0 error
npx vitest run tests/client-styles.test.ts tests/client-bundle.test.ts   # 5 passed
```

官方源码行号速查：`practices.md:12,26,34,35,38` · `ui-plugin.md:9,13` · `host-plugin.md:33,36` · `focus.css:1-21` · `base.css:7-24,37-39` · `design-platform.css:177-197,259-297,329-349,411-449` · `ConversationRoot.module.css:413,553-604` · `ConversationContent.tsx:40-60` · `TrajectoryView.tsx:37,545,538-542` · `StatsView.tsx:198-205` · `sidebar-right/src/client/tab-info.ts:20-52` · `sidebar-right/src/client/shortcuts.ts:26-45` · `sidebar-right/src/client/tab-registry.ts:93-152` · `sidebar-right/src/client/shell/SidebarRight.module.css:183` · `agent-team/src/client/mount.ts:9,27,31,35-47` · `agent-team/src/client/TeamBoard.tsx:15,52-66` · `sidebar-files/src/client/FilesBody.tsx:64-93` · `api-remotes/src/client/index.ts:198-214` · `api-session-controller/src/client/sessions/projection-store.ts:1-18` · `client-locale/src/client/index.ts:390-404,452-460`。
