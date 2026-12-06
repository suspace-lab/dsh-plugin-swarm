# 02 · Board Sidecar 逆向分析（Antigravity builtin swarm · `swarm/swarm_board`）

> 分析对象：`/Users/qiaosu/.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board/`
> 分析方式：纯读。目标源码、运行日志、`events/*.json`、`config.json`、`language_server` 字符串表；未修改 `~/.gemini/**` 与 `/Applications/Antigravity.app/**` 任何文件。
> 证据等级：**[实读]** = 直接读到源码/日志/JSON；**[二进制]** = `strings` 命中 Go 二进制字符串（无行号，附命中片段）；**[推断]** = 由多份证据组合得出，文中单独标注。

---

## 0. 结论速览

1. `swarm_board` 是一个 **Node ESM 常驻进程**，由 language_server 以 `node main.mjs` 拉起，绑定 `127.0.0.1:<注入端口>`；`sidecar.json` 声明 `restart_policy: "always"`、`has_web_ui: true`、AUX_PANE 入口、`allows_user_interactions: false`（`sidecar.json:1-26`）。
2. 它 **完全只读**：不写文件、不注册自己的 POST 路由、不给 agent 发消息（`main.mjs:1-13`、`README.md:385-386`；全文件搜索无 `writeFile/appendFile/mkdir/unlink`，唯一的子进程是远程 board CLI）。
3. 鉴权分层：SDK 只对 **非 GET** 请求校验 `x-sidecar-token`/`?token`；**GET 全部绕过**（`sidecar_sdk/index.mjs:139-143,218-224`；`app.js:106` 明确写道 “GET routes bypass token auth”）。`ANTIGRAVITY_CSRF_TOKEN` 在启动时被要求存在，但 SDK 代码里没有参与请求校验。
4. 没有 WebSocket/SSE；UI 以 1.5s（本地）/5s（远程）轮询 `GET /api/swarm`，用 `etag`、`since/known/rosterKey` 做增量（`app.js:15-18,443-514`；`main.mjs:1573-1617`）。
5. `events/*.json` **不是 board 写入事件，也不是 board 审计快照**，而是 **sidecar 目录下每次 agentapi 调用的审计文件**（[二进制] “For every agentapi call, a timestamped .json file is created in the events/ subdirectory”）；实际 439 个文件里 437 个 payload 是 `conversationMetadata`，2 个是 `NotFound` 错误，没有一条 board 消息。
6. board 的真实数据在 `~/.gemini/antigravity/brain/<coordConv>/.system_generated/swarm/{board.jsonl,members.json,swarm.json}`，由 Go 侧 native swarm board 包写入；sidecar 只读（`main.mjs:4-7`、`README.md:19-28`，实测样本见 §3）。
7. `channels.mjs` 是 Go `board/mentions.go`、`ChannelsAt`、`Member.Sees` 的 JS 镜像：`@` 必须在词首、大小写不敏感、`foo-3` 可用 `@foo` 前缀命中、`@all` 对所有人成立；`#main` 是全员可见的主通道，`@#main` 不点名任何人；“main/all/here” 是保留字（`channels.mjs:22-60,119-150`）。
8. `board_cache.mjs` 没有磁盘持久化，全是进程内 Map：board 按 inode + 头/尾 64B anchor + 字节偏移增量 tail；transcript 有 1024 行/256KB/2MB/64MB/4096 条上限；derived board 缓存 64 个 swarm（`board_cache.mjs:17-22,80-119,189-214,320-340,762-813`）。
9. UI 没有侧栏、没有发帖输入框、没有日志面板；它是 “header + 5 个 tab + 内容区” 的 aux pane。唯一输入框是 Board 搜索框和 Members 搜索框；“log” 就是 Board feed（`index.html:36-194`、`app.js:1130-1367`、`hive.js:459-570`）。
10. 在 sidecar JS 里 **找不到成员数量上限、消息长度上限**（这些应由 Go board/`swarm` 工具限制）；能找到的硬上限是渲染/缓存/文件大小类常量，完整表见 §7。

---

## 1. sidecar 声明与生命周期

### 1.1 插件与 sidecar 声明

插件 manifest 极简：只有 `name/displayName/description/logo`，没有 tools/slash commands/permissions（这些在 Go 侧与 skills 里，见 `01-plugin-surface.md`）：

```json
// plugin.json:1-6
{
  "name": "swarm",
  "displayName": "Swarm",
  "description": "Unlock the power of agent swarms.",
  "logo": "assets/logo.svg"
}
```

`sidecar.json` 字段逐项：

| 字段 | 值 | 含义 / 证据 |
|---|---|---|
| `command` | `node` | 启动可执行文件（`sidecar.json:2`） |
| `args` | `["main.mjs"]` | 相对 sidecar 目录；embedded 文档说明 CWD = sidecar 目录（[二进制] “Execution CWD …set to the individual sidecar's folder”） |
| `env.SWARM_OVERVIEW` | `${flag:enable-swarm-overview}` | language_server 用 flag 值替换；`main.mjs:124-130` 把它读成 `BUILTIN_OVERVIEW` |
| `env.SWARM_GRAPH_TAB` | `${flag:enable-swarm-graph-tab}` | 同上，`main.mjs:132-135` |
| `env.SWARM_RAW_TAB` | `${flag:enable-swarm-raw-tab}` | 同上，`main.mjs:132-136` |
| `restart_policy` | `always` | 进程退出后由 LS 重启；`sidecar.json:9`。日志里有 35 次 start（`logs/sidecar.log`），二进制另有 `Retrying sidecar %s in %d seconds...` |
| `display_name` / `description` | `Swarm` / 一句话 | UI 标签与插件面板描述（`sidecar.json:10-11`） |
| `has_web_ui` | `true` | 只有为 true 且 `ui_config.views` 指定 AUX_PANE 才显示面板（[二进制] “sidecar has a UI panel only if its `sidecar.json` has `has_web_ui` set to true”） |
| `agent_permissions.allows_user_interactions` | `false` | 该 sidecar 不允许与用户交互（`sidecar.json:13-15`）；SDK 也没有实现任何交互式 API |
| `ui_config.display_name` | `Swarm` | 面板标题（`sidecar.json:16-17`） |
| `ui_config.views[0]` | `{path:"/", entrypoint:"SIDECAR_UI_ENTRYPOINT_AUX_PANE", title:"Swarm"}` | 单视图，挂在 aux pane（`sidecar.json:18-24`）。`entrypoint` 枚举在二进制 schema 里有 `AUX_PANE\|FULL_PANE\|SIDEBAR` 三种 |
| `schemaVersion` | **不在 sidecar.json** | 在 `~/.gemini/config/config.json:35-39` 的 `sidecars["swarm/swarm_board"]` 记录里：`schemaVersion: 1` |
| `permissions` | **sidecar.json 无该字段** | 实际是 `agent_permissions`；持久化解析结果是 `resolvedPermissions: {}`（`config.json:36-38`） |

sidecar id 的命名规则是插件命名空间：`<plugin>/<sidecar-folder>` = `swarm/swarm_board`（[二进制] 文档：“plugin sidecars … whose id is namespaced as `<plugin>/<sidecar-folder>`”）。`package.json` 只有 ESM/名称/版本（`package.json:1-6`）。

配置侧实测：

```json
// ~/.gemini/config/config.json:30-40
"swarm": { "enabled": true }
...
"sidecars": {
  "swarm/swarm_board": {
    "projectId": "7820adbc-ab5a-440c-8a02-22c4670be8e6",
    "resolvedPermissions": {},
    "schemaVersion": 1
  }
}
```

> `projectId` 是 sidecar 所属 project；`resolvedPermissions` 为空说明没有额外权限被授予（该 sidecar 也不需要，因为它只读用户主目录下的 app data）。

### 1.2 language_server 如何拉起它

**入口与端口**

- LS 把内置资源落到 `~/.gemini/antigravity/builtin/`（实测目录存在；二进制字符串里能看到 `assets/shared/plugins/swarm/sidecars/swarm_board/board_cache.mjs` 等内嵌路径，说明这些 JS 是编进 `language_server` 的）。
- LS 注入一个未使用端口 `ANTIGRAVITY_SIDECAR_WEB_PORT`（[二进制] 文档原文：“The server injects this environment variable containing an unused port number. If your sidecar spins up a web server, it should do it on top of this port.”）。
- SDK 把 `BIND_HOST` 写死为 `127.0.0.1`（`sidecar_sdk/index.mjs:22-27`），`server.listen(this.#port, BIND_HOST)`（`index.mjs:207-210`），日志：

```text
=== sidecar "swarm/swarm_board" started at 2026-12-06T18:48:46+08:00 ===
=== sidecar "swarm/swarm_board" runs unsandboxed ===
[swarm_board] app data dirs: /Users/qiaosu/.gemini/antigravity
[sidecar] listening on 127.0.0.1:64294
```
（`logs/sidecar.log:135-138`；端口每次启动随机，历史值如 50898/63596/64294。）

- 前置还有一个 **per-sidecar gateway**：SDK 注释说明“Sidecars serve on loopback only. Remote access is provided by the platform's per-sidecar gateway, which authenticates each request and forwards it here.”（`index.mjs:22-25`）；二进制也有 `Sidecar %s gateway listening on %s, proxying to loopback port %d`。因此浏览器/宿主实际访问的是 gateway，Node 进程只监听 loopback。[推断] gateway 负责把宿主 iframe 的请求代理到该随机端口，并做外层鉴权；具体 gateway 实现不在本 sidecar 内。

**环境变量**

| 变量 | 谁注入 | sidecar 里的用途 | 证据 |
|---|---|---|---|
| `ANTIGRAVITY_LS_ADDRESS` | LS | 仅作启动存在性校验，SDK 后续未使用 | `index.mjs:47-56` |
| `ANTIGRAVITY_CSRF_TOKEN` | LS | 仅作启动存在性校验；**代码中没有任何请求校验使用它** | `index.mjs:48,50-56`；全文再无引用 |
| `ANTIGRAVITY_SIDECAR_WEB_PORT` | LS | 监听端口 | `index.mjs:49,59,207` |
| `ANTIGRAVITY_SIDECAR_UI_TOKEN` | LS | 非 GET 请求 token；`x-sidecar-token` 或 `?token=` | `index.mjs:58,218-224`；`app.js:106` 明确 GET 绕过 |
| `ANTIGRAVITY_CONVERSATION_ID` | LS | 缺省 conversationId（`app.config`） | `index.mjs:62-67`；`main.mjs:1516,1548,1559,1574` |
| `ANTIGRAVITY_PROJECT_ID` | LS | 未在 board 代码中使用 | `index.mjs:64` |
| `ANTIGRAVITY_SIDECAR_APP_DATA_DIR` | LS | 首选 app data 根，必须在其下有 `brain/` | `main.mjs:171-177,180-182` |
| `ANTIGRAVITY_EXECUTABLE_DATA_DIR` | LS | 指向 `<appData>/sidecar_data/swarm/swarm_board/data`，代码向上找到 `sidecar_data` 再取 appData | `main.mjs:183-192` |
| `ANTIGRAVITY_AGENTAPI_EXE` | LS | 用于 `get-conversation-metadata` 标题查询 | `main.mjs:269-283` |

**鉴权细节（重要）**

```js
// sidecar_sdk/index.mjs:139-143
if (req.method !== 'GET' && !this.#validateToken(req, url)) {
  res.writeHead(401, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'unauthorized' }));
  return;
}
```

- 因此 `GET /api/swarm`、`GET /api/swarm/raw`、`GET /api/frame`、静态文件 **在 Node 层不校验 token**；只有 POST（SDK 自带的 `/_sidecar/*`）校验。
- `/preload.js` 永远允许（`index.mjs:219`）。
- token 缺省时 `#validateToken` 直接返回 true（`index.mjs:220`），即没设置 UI token 时连 POST 也不鉴权；LS 正常会设置。
- `?token=` 会被 SDK 从 handler 的 `data` 里剔除（`index.mjs:169-174`），所以业务 handler 永远看不到 token。
- 错误码：非 GET 无 token → 401；方法不匹配 → 405（`index.mjs:195-199`）；handler 抛错 → 500（`index.mjs:189-192`）；未注册路由 → 404。

**CSRF 的实际作用**：SDK 只把 `ANTIGRAVITY_CSRF_TOKEN` 当作“是否运行在 sidecar 环境”的哨兵；代码里没有 `x-antigravity-csrf-token` 校验。二进制里该 header 主要出现在 agentapi 的文档示例中（`-H "x-antigravity-csrf-token: $ANTIGRAVITY_CSRF_TOKEN"`），不是本 JS 的逻辑。结论：**board sidecar 的请求鉴权实际靠 UI token（仅非 GET）+ loopback/gateway，不靠 CSRF**。

### 1.3 日志里的 “runs unsandboxed” 是什么

日志从 2026-11-21 10:15 起每次启动都多一行 `runs unsandboxed`（`logs/sidecar.log:7-10` 起；35 次启动中 33 次带该行，前两次旧版本没有）。它 **不是 sidecar 自己打印的**：`main.mjs` 只打印 `[swarm_board] app data dirs:`（`main.mjs:210`），SDK 只打印 `[sidecar] listening on …`（`index.mjs:208`）。该行由 language_server 打印。

二进制命中：

- `=== sidecar %q runs unsandboxed ===`
- `Sidecar %q runs unsandboxed: its sidecar.json disables the sandbox`
- `Sandboxing sidecars is not supported on %s; running them unsandboxed`
- `=== sidecar %q started at ... ===`（相邻日志格式）

含义：**这个 sidecar 进程没有跑在 sidecar 沙箱里**，而是以当前用户身份直接执行，因此它可以直接 `readdir/readFile` 整个 `~/.gemini/antigravity/brain`（`main.mjs:180-197` 的 app data 探测、`main.mjs:299-305` 的 `withinBrain` 校验都在用户态完成）。它的“只读”是代码自律 + 路径包含校验，不是内核/沙箱强制。

[推断] 本机 `sidecar.json` 没有显式关闭 sandbox 的字段，而 macOS 上出现该行，最可能是二进制里的“平台不支持 sidecar sandbox”分支；无法从 Go 源码确认（二进制只有字符串）。但“进程未沙箱化、可直读 brain”这一结论由日志 + 代码行为可直接证实。

### 1.4 生命周期与运行产物

- **启动顺序**（日志实测）：LS 写 `started at` → 写 `runs unsandboxed` → 子进程 stdout 命中 `[swarm_board] app data dirs`（`main.mjs:210`）→ SDK `listening`（`index.mjs:208`）。
- **重启**：`restart_policy: always`（`sidecar.json:9`）；日志 35 次 start，说明崩溃/退出会自动拉起。远程 watcher 另有 5s 重启节流（`main.mjs:1078-1080`）。
- **运行目录**：`~/.gemini/antigravity/sidecar_data/swarm/swarm_board/`
  - `logs/sidecar.log`：stdout/stderr（实测存在，7.8KB）。
  - `events/*.json`：agentapi 调用审计（见 §3.6），439 个。
  - `data/`：持久化目录，**本 sidecar 为空**（`ls` 0 文件）。
- **sidecar 自己的代码不读 `events/`**：`grep -rn "events" main.mjs board_cache.mjs channels.mjs app.js hive.js` 只命中 README/注释/无关字符串；events 是框架产物，不是 board 数据源。
- **只读性**：
  - 头注释：“Nothing here writes a file or messages an agent.”（`main.mjs:4-12`）
  - README：“The sidecar is read-only: it writes no files, registers no `POST` routes of its own and never messages agents.”（`README.md:385-386`）
  - 实测 `grep -n "writeFile\|appendFile\|createWriteStream\|mkdir\|unlink\|rename\|writeSync"` 在 `main.mjs/board_cache.mjs/channels.mjs` **无命中**；唯一 `spawn` 是远程 board CLI（`main.mjs:1244`）。

---

## 2. HTTP / WS API 全表

### 2.1 路由总表

`SidecarApp` 的路由分三层：SDK 默认页/系统 API、业务页、业务 API。全部业务 API 都是 `GET`（`main.mjs:1477-1629`）。

| # | 方法 | 路径 | 注册处 | 请求字段 | 响应 | 鉴权 |
|---|---|---|---|---|---|---|
| 1 | GET | `/` | `main.mjs:1479` | —（可选 `?conversationId=`、`?tab=`、`?replay=`、`?narrator=plain`） | `index.html`（text/html） | 无（GET 豁免） |
| 2 | GET | `/preload.js` | SDK `index.mjs:123` | — | `preload.js`（text/js） | 永远允许（`index.mjs:219`） |
| 3 | GET | `/styles.css` | `main.mjs:26,1482` | — | CSS | 无 |
| 4 | GET | `/app.js` | `main.mjs:27` | — | JS | 无 |
| 5 | GET | `/gif.js` | `main.mjs:28` | — | JS（GIF 编码器） | 无 |
| 6 | GET | `/hive.js` | `main.mjs:29` | — | JS | 无 |
| 7 | GET | `/hive.css` | `main.mjs:30` | — | CSS | 无 |
| 8 | GET | `/narrator_bootstrap.js` | `main.mjs:31-32` | — | `text/plain`（被 app.js 内联进 srcdoc） | 无 |
| 9 | GET | `/api/swarm` | `main.mjs:1573-1617` | `conversationId`、`etag`、`omitRaw=1`、`tail=N`、`viewKey`、`since`、`known`、`rosterKey` | 见 §2.2 | 无（GET 豁免） |
| 10 | GET | `/api/swarm/messages` | `main.mjs:1558-1564` | `conversationId`、`before`、`beforeSeq`、`rosterKey`、`limit`、`fromSeq` | `{rosterKey,offset,before,totalMessages,messages}` 或 `{stale:true}` / `{notFound:true}` | 无 |
| 11 | GET | `/api/swarm/raw` | `main.mjs:1547-1553` | `conversationId` | `{conversationId,swarm,raw:{members,board,view}}` | 无 |
| 12 | GET | `/api/frame` | `main.mjs:1514-1543` | `conversationId`、`path` | 图片二进制；404 | 无 |
| 13 | POST | `/_sidecar/send-message` | SDK `index.mjs:124-128` | `{conversationId,message,title?,projectId?}` | agentapi 返回 JSON | UI token |
| 14 | POST | `/_sidecar/new-conversation` | SDK `index.mjs:129-131` | `{message,model?,projectId?}` | agentapi 返回 JSON | UI token |
| 15 | POST | `/_sidecar/get-conversation-metadata` | SDK `index.mjs:132-134` | `{conversationId}` | agentapi 返回 JSON | UI token |

补充：

- SDK 在 `run()` 时才注册 `/_sidecar/*` 与 `/preload.js`（`index.mjs:121-135`）；`app.run()` 是最后一行（`main.mjs:1629`）。
- 业务代码 **没有注册任何 POST**；`app.js` 也不调用 `/_sidecar/*`（grep 只命中 `window.sidecar.ui.toggleConversation/toggleAuxPane`，`app.js:333-344,3056`）。所以 13-15 是 SDK 提供的通用能力，本 UI 不使用。
- **没有 WebSocket/SSE**：`grep -rn "WebSocket\|EventSource\|text/event-stream\|upgrade"` 在 sidecar 全部文件无命中；SDK 只有 `node:http` 的 `createServer`，没有 `upgrade` 处理。实时性靠轮询。
- 请求解析：SDK 把 query 参数塞进 `data`（跳过 `token`），若有 body 再 `Object.assign` JSON body（`index.mjs:164-178`）。所以 `GET` 的“请求体”就是 query string；文档里写 `data.xxx`。
- 响应：handler 返回普通对象 → `JSON.stringify` + `Content-Type: application/json`（`index.mjs:187-188`）；返回 `Response` → 自定义 content-type/status/headers（`index.mjs:180-186`）。

### 2.2 `GET /api/swarm` 的响应形态

`main.mjs:1573-1617` 有四种返回：

**(a) 无 swarm**

```json
{"conversationId": "...", "swarm": null, "member": null}
```
（`main.mjs:1575,1577`）

**(b) 未变化**

```json
{"conversationId":"...","swarm":"...","member":"...","unchanged":true,"etag":"<32hex>"}
```
（`main.mjs:1582-1583`）

etag 是 `sha256(swarm | member | snapshot.etag)` 的前 32 hex（`main.mjs:1582`）。`snapshot.etag` 由 sourceKey、title、所有 member transcript 的 cache key、view 文件 etag、plan 文件 stat、allowedFiles key 列表、stuck/failure 状态拼接（`main.mjs:963`）。因此成员 transcript 变化、narrator 的 `view.json/html` 变化、标题异步到达都会改变 etag。

**(c) 全量快照**

顶层字段（`main.mjs:1017-1048`）：

| 字段 | 含义 |
|---|---|
| `id` / `swarm` | swarm id（coordinator 的 conversation id） |
| `title` | roster.title，缺失时异步 agentapi 标题 |
| `appData` / `dir` | app data 根 / swarm 目录 |
| `etag` | 快照 etag |
| `head` | 最后一条消息的 seq（空板 0） |
| `members[]` | 见下表 |
| `messages[]` | `{seq,agent,text,time,ts,mentions[],all,channel?,control?,channel_mentions?,via_channel?}`（`board_cache.mjs:421-463`） |
| `channels?` | 仅当存在非 main 通道：`[{name,topic,created_by,archived}]`（`channels.mjs:206-220`） |
| `edges[]` | `{from,to,count,direct,viaAll}`（`board_cache.mjs:451-458,808`） |
| `narrator` | `{name,conversation_id,state,reason,detail,last_read_seq,transcriptMtime}` 或 `null`（`main.mjs:1028-1036`） |
| `narratorState` | `absent\|killed\|paused\|waiting\|working`（`main.mjs:733-739`） |
| `view` | `{exists,dir,source,json,jsonMtime,jsonError,html,htmlKey,htmlMtime,htmlError}`（`main.mjs:795-815`） |
| `plan?` | 仅 `BUILTIN_OVERVIEW` 时读 `plan.json`（`main.mjs:946-953`） |
| `frames?` | 成员在 board 上 `Screenshot:` 标记的图片，最多 24（`main.mjs:1490-1510`） |
| `builtinOverview?` / `graphTab?` / `rawTab?` | 三个 flag（`main.mjs:1041-1043`） |
| `allowedFiles` | `view.json` 中 `file` action 的白名单 `{target: file://...}`（`main.mjs:818-855`） |
| `urlHosts` | 允许打开的 https host 列表（`main.mjs:121-122`） |
| `systemAttention[]` | 从 transcript 算出的 error/quota/stuck 系统项（`main.mjs:699-731`） |
| `source?` | 远程 board 的来源信息（kind/label/state/owners） |
| `unseen?` | 仅 channels 模式下，当前 member 不可见的 seq 列表（`main.mjs:1619-1627`） |
| `raw?` | 默认内联 `{members,board,view}`；`omitRaw=1` 时省略（`main.mjs:1589`） |
| `rosterKey` | delta/tail 协议用的不透明 token（`main.mjs:1612`） |
| `viewKey` / `firstUnreadSeq` | tail 模式下的 narrator 引用 key / 首个未读 seq（`main.mjs:1605-1614`） |

`members[]` 字段（`main.mjs:983-1010`）：

`name, conversation_id, model, role, wake_mode, status, wait_since, last_read_seq, unread, last_nudged_seq, last_park_blocked_seq, killed, steps, activity, activityKind, replied, replyAsk, narrator, roleWorker, failure, transcriptMtime, workspace_mode?, workspace?, posts, lastPostSeq, lastPostTime, lastPostTs, channels?`，远程成员再加 `phase, owner:{label,kind}, local, last_seen`（`main.mjs:1415-1423`）。

`status` 的判定不是 `wake_mode`，而是 transcript：`killed` 优先；否则 `transcript.idle ? waiting : working`；没有 transcript 才退回 `wake_mode`（`main.mjs:640-645`）。`idle` 的判定是“最后一轮以无 tool_calls 的最终回复结束，或以 `swarm_wait` 且其结果 DONE 结束”（`main.mjs:571-591`）。

**(d) delta / tail**

- `?since=<headSeq>&known=<消息总数>&rosterKey=<key>`：若 `known` 前缀的 seq 与 `since` 对得上、`rosterKey` 相同、且新增消息里 **没有 control 消息**，返回 `{messages: 新增, delta:true, since}`（`main.mjs:1592-1601,1615`）。
- `?tail=N`：非 delta 时只返回最新 N 条，并带 `messagesOffset`、`nonControlCount`、`firstPostTs`、`pinnedMessages`、`extraPosters`、`channelCounts`（`board_cache.mjs:707-731`；`main.mjs:1603-1606`）。
- `?viewKey=V`：当 tail 前缀里 narrator 引用的消息变化时，delta 会附带 `pinnedMessages`（`main.mjs:1607-1608`）。
- `?omitRaw=1`：不序列化 `raw`，轮询更轻（`main.mjs:1584,1589`；`app.js:446` 轮询固定带 `omitRaw=1`）。

### 2.3 `/api/swarm/messages`（历史分页）

- 必须带 `before`（当前已加载前缀长度）、`beforeSeq`（`messages[before].seq`）、`rosterKey`；否则 `{stale:true}`（`board_cache.mjs:735-745`）。
- `limit` 默认 200；`fromSeq` 会按页对齐，使返回页覆盖该 seq（`board_cache.mjs:746-755`）。
- 返回 `{rosterKey,offset,before,totalMessages,messages}`；`fromSeq` 找不到返回 `{notFound:true}`（`board_cache.mjs:749`）。
- 客户端用 `isAnchoredSlice` 校验是否还能拼接到现有前缀，失败会重试/重新 poll（`app.js:622-700` 附近）。

### 2.4 `/api/frame` 与 `/api/swarm/raw`

- `/api/frame?path=<abs>`：只允许 narrator `view.json` 的 `reel.frames` 里列出的图片，或 `BUILTIN_OVERVIEW` 下从 board `Screenshot:` 标记得到的图片；扩展名限 png/jpg/jpeg/webp；必须 `realpath` 在 `<appData>/brain/` 下、普通文件、≤8MB；返回 `Cache-Control: private, max-age=3600`（`main.mjs:1485-1543`）。
- `/api/swarm/raw`：懒加载 Raw tab；返回磁盘原文（remote board 由 watcher 的内存重组）（`main.mjs:1451-1471,1545-1553`）。

### 2.5 路径与 ID 安全

- `ID_RE = /^[0-9a-f-]{8,}$/i`，也支持 `v1/<realm>/<actor>/<leaf>`（`main.mjs:34-45`）。注意这个 ID 正则 **不是严格 UUID**：8 个以上 hex/`-` 都算合法；真正的目录安全依赖 `brainPath` 的 `resolve` 前缀检查（`main.mjs:83-88`）和 `withinBrain` 的 `realpath` 前缀检查 + 2s stat 缓存（`main.mjs:69-80`）。
- `brainPath` 只接受合法 id，`resolvePath(root, ...id.split('/'))` 后必须以 `<appData>/brain/` 开头（`main.mjs:83-88`）。
- `withinBrain` 对文件还检查 `realpath(target).startsWith(prefix)`、inode/dev 缓存、2s TTL（`main.mjs:69-81`）。这防止 symlink 逃逸。
- `canonicalFile` 拒绝 `%`、NUL、反斜杠、`.`/`..` 段，要求绝对路径、realpath 存在、普通文件、在 brain 下（`main.mjs:845-855`）。

---

## 3. 消息板数据模型

### 3.1 磁盘位置

```
~/.gemini/antigravity/brain/<coordinatorConv>/.system_generated/swarm/
  swarm.json     # {version, backend, swarm_id, created_at}
  members.json   # {title, members:{name:{...}}}
  board.jsonl    # append-only，一行一条消息
  view.json      # narrator Overview 数据（可选）
  view.html      # narrator Overview 模板（可选）
  plan.json      # BUILTIN_OVERVIEW 用（可选）
```

证据：`main.mjs:4-7,212,857-868`；`README.md:19-28`；实测目录 `/Users/qiaosu/.gemini/antigravity/brain/32c97120-.../.system_generated/swarm/`（`board.jsonl` 44 行、`members.json`、`swarm.json`）。

**append-only 实测核验**：两个现存 board 的 `seq` 都是 `1..N` 连续、无空行、无截断标记——

- `brain/32c97120-.../swarm/board.jsonl`：44 行，`seq` 1..44，连续；
- `brain/77dc0601-.../swarm/board.jsonl`：33 行，`seq` 1..33，连续。

这与 sidecar 的增量读取假设一致（只从上次换行处往后读；文件缩短/换 inode 才全量重读，`board_cache.mjs:80-119,194-214`）。但样本只有两个，**不能据此断言永久不裁剪/不轮转**；只能说明这两个 board 没有轮转痕迹。若将来出现 seq 断层，sidecar 仍能全量读并 bump epoch，不会崩。

port-diff 在 board #12 独立复核了同一组样本（44 行 / `1..44` / 0 空行；33 行 / `1..33`），并检索 `native_swarm` 字符串未发现 trim/compact/rotate/retain 类裁剪逻辑；两边结论一致：**无裁剪机制、无裁剪痕迹**，但都不对“容量上限”下结论。

### 3.2 `board.jsonl` 真实字段

实测样本（截断文本）：

```json
{"seq":1,"agent":"coordinator","text":"@monitor You are this swarm's stall monitor...","time":"2026-11-29 14:00:46","kind":"brief","request_id":"bf2f0d65-..."}
{"seq":5,"agent":"sim","text":"@coordinator [done] Split ...","time":"2026-11-29 14:04:40","request_id":"7317d778-..."}
{"seq":44,"agent":"coordinator","text":"[done] Phases 1-4 ... complete.","time":"2026-11-29 14:45:21","request_id":"55cad541-..."}
```
（`.../swarm/board.jsonl:1,5,44`，文本已截断。）

| 字段 | 类型 | 说明 |
|---|---|---|
| `seq` | number | 从 1 递增；`head` 即最后 seq；空板 0（`main.mjs:931`） |
| `agent` | string | 发帖成员名（roster key），不在 roster 也能出现（UI 显示 “not on roster”，`app.js:1148`） |
| `text` | string | 消息正文；可含 `@name`/`@#channel`/`#<seq>`/Markdown |
| `time` | string | `YYYY-MM-DD HH:MM:SS`，LS 本地时区；服务端 `Date.parse(t.replace(' ','T'))` 成本地 epoch ms（`main.mjs:647-653`） |
| `request_id` | string | 每次 post 的 UUID（真实样本都有；不是 sidecar 使用字段） |
| `kind` | string? | 实测 `"brief"`（coordinator 的派活）；sidecar 代码不消费消息级 `kind`（grep 无命中），只把它原样传给前端 |
| `channel` | string? | 省略/空 = `main`；否则通道名（`channels.mjs:67`） |
| `control` | object? | 通道控制消息：`{op, channel, topic?, members?, prev?, next?}`（`channels.mjs:70,86-90,164-165,206-217`） |

派生字段（只在 API 响应里，不在磁盘）：`ts`（epoch ms）、`mentions`（文本里点到的 roster 名）、`all`（是否 `@all`）、`channel_mentions`（`@#c` 命中的活跃通道）、`via_channel`（这些通道点到、但正文没直接点名的人）（`board_cache.mjs:421-463`）。

频道 control 的 `op` 语义（代码镜像 Go `board.ApplyControl`）：

- `create`：建通道，`topic`、`created_by=message.agent`、`archived=false`（`channels.mjs:211-212`）。
- `archive`：标记 archived（`channels.mjs:213-217`）。
- `subscribe` / `unsubscribe`：`members` 数组里的人改订阅；`prev`/`next` 是 `{name: array|null}` 映射（`channels.mjs:86-110,222-230`）。

> **未找到真实 channel 样本**：本机两个现存 swarm 的 `board.jsonl` 都没有 `channel`/`control` 行（两份文件的 key 集合只有 `seq/agent/text/time/request_id[/kind]`）。以上字段来自 `channels.mjs`/`board_cache.mjs` 的解析代码与 README，不是实测 JSON。复刻时建议自己造一个带 `control` 的 fixture 验证。

### 3.3 `members.json` 真实字段

实测（`.../swarm/members.json:1-19`）：

```json
{
  "title": "Rust subcrates and >100KB module split",
  "members": {
    "coordinator": {
      "conversation_id": "32c97120-...",
      "role": "coordinator",
      "desired_state": "RUNNING",
      "desired_model": "gemini-4-hydrogen-high",
      "applied_model": "gemini-4-hydrogen-high",
      "workspace_mode": "inherit",
      "phase": "RUNNING",
      "wake_mode": "mentions",
      "wait_since": 44,
      "last_read_seq": 44,
      "last_nudged_seq": 44,
      "last_park_blocked_seq": 0,
      "killed": false,
      "model": "gemini-4-hydrogen-high"
    }
  }
}
```

| 字段 | 含义 / 实测值 |
|---|---|
| `title` | swarm 标题；为空时 sidecar 用 agentapi 查（`main.mjs:930`） |
| `conversation_id` | 该成员的 conversation UUID；UI 用它 `toggleConversation`（`app.js:333-344`） |
| `role` | 实测 `coordinator`/`worker`；narrator/monitor 在旧板上可能仍是 `worker`，靠名字正则/`roleWorker` 识别（`main.mjs:89-107`；`channels.mjs:77-84`） |
| `desired_state` / `phase` | 实测 `RUNNING`/`KILLED`；`killed` 的冗余来源 |
| `desired_model` / `applied_model` / `model` | 模型三元组；UI 用 `model`，去掉 `-dropdown/-high/-medium` 后缀显示（`hive.js:462`） |
| `workspace_mode` | `inherit` 或其它；UI 在成员标签里显示非 inherit 值（`hive.js:444-450`） |
| `workspace` | 仅部分 worker 有（实测 9 个成员里 6 个有），独立 worktree 路径 |
| `wake_mode` | 实测 `mentions`（coordinator）、`anything`（monitor）、`working`（已 kill 的 worker）；见 §4.4 |
| `wait_since` | 最近一次进入 wait 的 seq；唤醒判定和 `pinnedMessages` 用（`board_cache.mjs:592-598`） |
| `last_read_seq` | 已读游标；unread = head - last（无 channels 时，`main.mjs:974`） |
| `last_nudged_seq` | 最近一次被 nudge 的 seq（原样透传，sidecar 不解释） |
| `last_park_blocked_seq` | 最近一次 park 被阻塞的 seq（原样透传） |
| `killed` | 是否已 kill；killed 成员隐藏/置灰 |

> `role` 实测没有 `narrator`/`monitor`：协调者提供的真实样本也确认 narrator/monitor 是 skill 赋予的**行为角色**，roster 里仍是 `worker`，由名字正则识别（`main.mjs:94-107`）。

### 3.4 派生 board 状态与写路径

- **写路径（不在 sidecar）**：`board.jsonl`/`members.json` 由 native swarm 的 Go board 包写入（`main.mjs:4-7` “written by native swarm's board package”）。sidecar 只 `readFileSync`/`readBoardCached`。
- **派生**：`computeDerivedBoard` 把消息加工成 `{messages, posts, edges, channels, frameMap, summary}`（`board_cache.mjs:763-812`）：
  - `posts`：每个 agent 的 `{posts, lastPostSeq, lastPostTime, lastPostTs}`（`board_cache.mjs:444-445`）。
  - `edges`：`from -> to` 的 `{count, direct, viaAll}`；角色 worker（narrator/monitor）不参与（`board_cache.mjs:446-459`）。
  - `channels`：从 control 消息重建的 registry（`channels.mjs:206-220`）。
  - `summary`：tail 模式的摘要（firstPostTs、firstTeamIdx、firstBriefIdx、lastTeamMsgIdx、lastMonStallIdx、channelCounts、monotonicSeqs 等，`board_cache.mjs:477-523`）。
- **只读证据**：`main.mjs:12`；`README.md:385-386`；全后端 grep 无写文件 API。

### 3.5 `events/*.json` 到底是什么（重点澄清）

**结论：它是 sidecar 目录下的 agentapi 调用审计记录，不是 board 写入事件，也不是 board 的审计快照。** 证据链：

1. **框架文档**（[二进制] 原文）：`events/** (Generated): For every agentapi call, a timestamped .json file is created in the events/ subdirectory.`（`strings -a language_server | grep -F "For every agentapi call"` 命中）。
2. **文件命名**：`YYYYMMDD_HHMMSS.mmm_<uuid>.json`，例如 `20261119_215623.160_ac18a624-....json`；`timestampMs` 与文件名时间一致（2026-11-19 21:56:23.160）。
3. **统一 schema**（439/439 文件）：
   ```json
   {"timestampMs":"1795096583160","commandInvocationTimestampMs":"1795096340356","error":"","payload":{"conversationMetadata":{"metadata":{...}}}}
   ```
   （`20261119_215623.160_ac18a624-....json:1`）
4. **内容**：439 个文件中 437 个 `payload` 为 `{conversationMetadata:{metadata:{...}}}`，2 个为 `payload:null` + `error`（11-20 08:05 的 `NotFound ... conversation ... has not been started on the proxy yet`）。**没有任何一条 board 消息、members、channel 或 seq。**
5. **分组**：按 `commandInvocationTimestampMs` 分组得到 29 组，逐组时间与 `logs/sidecar.log` 的 `started at` 精确对应（例：`1796554126265` = 2026-12-06 18:48:46.265，对应 `logs/sidecar.log:135`）。所以该字段是 **产生这批事件的 sidecar 进程启动时刻**；`timestampMs` 是调用完成/落盘时刻。
6. **不是本 sidecar 在写**：`main.mjs` 没有写 `events/` 的代码；它是框架在 `agentapi` 调用时落盘。
7. **与 sidecar 自身调用的关系**：本 JS 唯一的 agentapi 调用是 `fetchTitle` → `agentapi get-conversation-metadata <conv>`（`main.mjs:268-291`，`execFile(... timeout 5000)`）。因此这些事件与标题查询“高度一致”。[推断] 439 个事件中绝大多数来自历次 title 查询（37 个不同 root conversation、40 个 initializationState，说明历史上打开过很多不同 swarm/会话）；但**不能证明每一条都由本 JS 触发**，也可能包含同一 sidecar 命令环境内的其它 agentapi 调用。无论来源，events 都 **不是 board 数据**。

### 3.6 事件字段演化（抽样 6 个时期）

| 文件 | 时间 | 大小 | 结果 | metadata key 数 | `nestingDepth` | `subagentSpec` | `workspaces` 数 | `interactionMode` |
|---|---|---|---|---|---|---|---|---|
| `20261119_215623.160_ac18a624-...json` | 11-19 21:56 | 685 B | ok | 21 | 0 | null | 0 | 无此字段 |
| `20261120_080502.179_d9e41369-...json` | 11-20 08:05 | 292 B | ERROR | — | — | — | — | — |
| `20261120_215340.584_a4a4be65-...json` | 11-20 21:53 | 107762 B | ok | 21 | 1 | worker | 1 | 无此字段 |
| `20261126_230734.803_5e969c71-...json` | 11-26 23:07 | 734 B | ok | 22 | 0 | null | 0 | `INTERACTION_MODE_UNSPECIFIED`（首次出现） |
| `20261129_140206.805_fd23a0d6-...json` | 11-29 14:02 | 2218 B | ok | 22 | 0 | null | 1 | `INTERACTION_MODE_INTERACTIVE` |
| `20261206_225812.944_1ecb257e-...json` | 12-06 22:58 | 2361 B | ok | 22 | 0 | null | 1 | `INTERACTION_MODE_INTERACTIVE` |

演化结论：

- 11-19 ~ 11-25：metadata 21 个 key，没有 `interactionMode`。
- 11-26 起新增 `interactionMode`；取值分布 `INTERACTIVE` 186、`UNSPECIFIED` 89、缺失 164（439 总数）。
- 子代理（worker）事件的 `subagentSpec` / `agentScript` / `staticConfig` 很大（107KB/232KB 样本），`nestingDepth=1`；coordinator 事件 `nestingDepth=0`、`subagentSpec=null`。
- 大事件不是 board 内容膨胀，而是 conversation 的 `staticConfig`/`agentScript`（完整 agent 配置）快照。

---

## 4. `channels.mjs`：@mention、通道与可见性

文件头声明它是 Go `board/mentions.go`、`board.ChannelsAt`、`board.Member.Sees` 的镜像，并用同一张 `board/testdata/sees_cases.json` 做跨语言测试（`channels.mjs:1-10`）。

### 4.1 @mention 解析

```js
// channels.mjs:41-45
function named(lowerText, lowerName) {
  if (namedToken(lowerText, lowerName)) return true;
  const m = lowerName.match(/^(.+)-\d+$/);
  return m ? namedToken(lowerText, m[1]) : false;
}
```

规则（`channels.mjs:22-60`）：

- `@` 必须位于 **词首**：前一个 rune 不能是 `\p{L}\p{Nd}_-`；用 `[...text.slice(i-2,i)].pop()` 处理代理对（`channels.mjs:26-32`）。
- 名字后面必须是 **非 name rune** 或文本结尾（`channels.mjs:33-37`）。
- 大小写不敏感：全部 `toLowerCase()`。
- **编号前缀命中**：成员名 `foo-3` 会被 `@foo` 命中；`named()` 把 `foo-3` 拆成前缀 `foo` 再匹配（`channels.mjs:41-45`）。这用于“一次叫上同一组所有分片”。
- `@all` 是特殊名：`mentions()` 对任何成员都返回 true，只要文本点到 `@all`（`channels.mjs:57-60`）。
- `mentionsOf(text, names)` 返回 `{mentions: 命中的名字[], all: 是否@all}`（`channels.mjs:48-54`）；`board_cache` 用它生成消息的 `mentions`/`all`。

名字 rune 集：`[\p{L}\p{Nd}_-]`（`channels.mjs:22`）。

### 4.2 通道语法、`#main`、保留名

- 消息的 channel：`typeof m.channel === 'string' && m.channel ? m.channel : 'main'`（`channels.mjs:67`）。`""`/缺失都归 main。
- `@#name` 的解析（`channels.mjs:124-139`）：
  - 同样要求 `@#` 在词首；
  - 取后面的 name rune 串；
  - 只接受 `main` 或 `^[a-z][a-z0-9-]{0,23}$`（即 1~24 字符，小写字母开头）；
  - `RESERVED = {main, all, here}` 不能作为普通通道名（`channels.mjs:119-120`）；
  - 按首次出现顺序去重、小写化。
- **`#main` 语义**：
  - `main` 是默认通道，所有成员都能看到（`seesIn`: `if (ch === MAIN) return true`，`channels.mjs:182-187`）。
  - `@#main` 会被识别为 channel mention（`channelMentions` 包含 `main`），但 `mentionsIn` 明确 **不把 main 当作可寻址通道**：`c !== MAIN` 才参与（`channels.mjs:145-150`）。所以 **`@#main` 不点名任何人**。
  - 没有 `@#main` 时，消息自然落在 main。
- **`#all`/`#here`**：保留，不能创建；`#all` 不是“广播通道”的语法（广播是 `@all`），`#here` 也没有实现语义。

### 4.3 可见性、订阅与 unread

- `effectiveChannels(role, set, name)`（`channels.mjs:72-84`）：
  - 若 `members.json` 存了数组，直接用；
  - 否则角色默认：`coordinator`/`narrator`/`monitor` → `["*"]`（所有通道）；
  - 其余（`worker`/无角色）→ `[]`（只看 main）；
  - 旧板/role=worker 的 `narrator-N`/`monitor-N` 名字也按角色算（`ROLE_WORKER_NAME`，`channels.mjs:78-83`）。
- `channelsAt(name, current, msgs)`：从当前 set 反推每条消息时刻的 set；先找第一条 touching control 的 `prev`，之后每个 control 的 `next` 生效（`channels.mjs:98-111`）。
- `activeAt(registry, msgs)`：通道在消息时刻是否活跃；`create` 之后才活跃，`archived` 的通道在 archive 之前才活跃（`channels.mjs:152-177`）。
- `seesIn(name, set, msg, active)`：main 全员可见；自己发的可见；set 含 `*` 或该 channel 可见；否则看 `mentionsIn`（`@name`/`@all`/`@#c` 且 c 在 set 且当时 active）（`channels.mjs:179-187`）。
- `memberView`：返回与 msgs 对齐的 `visible[]`、`unread[]`；control 消息永不算 unread（`channels.mjs:189-201`）。
- `visibleUnread`：`seq > last_read` 且 unread 的数量（`channels.mjs:232-239`）。无 channels 时服务端直接 `head - last`（`main.mjs:974`），有 channels 时用 JS 镜像（`main.mjs:976-982`）。

### 4.4 wake mode（`mentions` / `anything`）判定

**sidecar JS 不决定唤醒；`channels.mjs` 里没有 `wake_mode` 逻辑。** 事实边界：

- `wake_mode` 是 `members.json` 的持久字段，实测值：`mentions`（coordinator）、`anything`（monitor）、`working`（kill 后的 worker）（`.../members.json:12,28,44`）。
- sidecar 只在 **没有 transcript 时** 用 `wake_mode` 推断状态：`mentions`/`anything` → `waiting`，否则 `working`（`main.mjs:640-645`）。
- **明确结论（文档—代码偏差）**：README 声称 `wake_mode` 会用于 “for @mentions / any post” 标签（`README.md:46-49`），但当前 UI **没有任何 wake_mode 渲染**：`app.js` 全文只有 1 处 `wake_mode`，且只作为成员签名的一部分（`app.js:2581`）；`hive.js` 里的 `wake` 全部是“谁把它叫醒的”（`wakeFrom`，`hive.js:985-999`），不是 wake_mode 标签。复现：
  ```bash
  cd /Users/qiaosu/.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board
  grep -rn "wake_mode\|for @mentions\|any post" app.js hive.js styles.css hive.css
  # app.js:2581（wake_mode）+ hive.js:1016（注释里的 "any post"）；styles.css / hive.css 0 处；均非渲染逻辑
  grep -n "wake" hive.js   # 只命中 wakeFrom/wake 变量，不是 wake_mode
  ```
- 唤醒谓词本身在 Go board 包（以下两条为 [推断]，依据 README 语义 + JS 镜像 + 二进制枚举）：
  - `mentions`：等价于 `channels.mjs` 的 `mentions()`/`mentionsIn()`——`@name`、编号前缀、`@all`，以及可见通道的 `@#c`；
  - `anything`：任意一条它可见的非 control 消息；
  - `working`：不是唤醒策略，而是运行态（等待/工作中）的残留值。
  - 二进制枚举 `SWARM_WAKE_MODE_MENTIONS` / `SWARM_WAKE_MODE_ANYTHING` 佐证（`strings ... | grep -F SWARM_WAKE_MODE`）。
- **“anything 的具体判定代码”未找到证据**：不在 sidecar JS 内，Go 源码不可读；上面是基于 README 语义 + `mentions` 镜像 + 枚举名的 [推断]。复刻时建议把 `mentions` 当作唯一需要精确复刻的谓词，`anything` 用“任意非 control 可见消息”实现并自测。

### 4.5 合成 fixture：一条 `#parser` 时间线（**合成样例，非本机真实数据**）

> ⚠️ **合成样例，非本机真实数据。** 本机两个现存 board 的 control 消息数为 **0**：`grep -c '"control"'` 对 `brain/32c97120-.../board.jsonl` 与 `brain/77dc0601-.../board.jsonl` 均为 `0`。因此下面是为说明 `channelsAt`/`activeAt` 手工构造的最小时间线；字段只使用 `channels.mjs:67-70,103-111,206-230` 实际读取的键：`seq / agent / text / time / channel? / control{op,channel,topic?,members?,prev?,next?}`。为可读性省略真实 board 每条都有的 `request_id`（§3.2）。成员设定：`coordinator`（role coordinator）、`worker-a`、`worker-b`、`parser-worker`（均 role worker）。

```jsonl
{"seq":9,"agent":"coordinator","text":"@all stand by","time":"2026-12-01 10:00:00"}
{"seq":10,"agent":"coordinator","text":"created #parser","time":"2026-12-01 10:00:10","control":{"op":"create","channel":"parser","topic":"parser work"}}
{"seq":11,"agent":"coordinator","text":"subscribed worker-a, parser-worker to #parser","time":"2026-12-01 10:00:20","control":{"op":"subscribe","channel":"parser","members":["worker-a","parser-worker"],"prev":{"worker-a":null,"parser-worker":null},"next":{"worker-a":["parser"],"parser-worker":["parser"]}}}
{"seq":12,"agent":"coordinator","text":"@#parser kickoff","time":"2026-12-01 10:01:00","channel":"parser"}
{"seq":13,"agent":"worker-a","text":"@#parser status: 80%","time":"2026-12-01 10:02:00","channel":"parser"}
{"seq":14,"agent":"coordinator","text":"worker-a unsubscribed from #parser","time":"2026-12-01 10:03:00","control":{"op":"unsubscribe","channel":"parser","members":["worker-a"],"prev":{"worker-a":["parser"]},"next":{"worker-a":[]}}}
{"seq":15,"agent":"coordinator","text":"@#parser second round","time":"2026-12-01 10:04:00","channel":"parser"}
{"seq":16,"agent":"coordinator","text":"archived #parser","time":"2026-12-01 10:05:00","control":{"op":"archive","channel":"parser"}}
{"seq":17,"agent":"coordinator","text":"@#parser after archive","time":"2026-12-01 10:06:00","channel":"parser"}
```

把上面 9 条直接喂给 `channels.mjs` 的纯函数（`node --input-type=module` import 该文件即可），输出如下（由实际运行得到，不是手推）：

**频道 registry**（`channelRegistry`，`channels.mjs:206-220`）：

```json
[{"name":"parser","topic":"parser work","created_by":"coordinator","archived":true}]
```

**每条消息时刻的订阅集**（`channelsAt` + `effectiveChannels`；`null` 表示角色默认，worker 默认 `[]`）：

| 消息区间 | worker-a | parser-worker | worker-b | coordinator（effective） |
|---|---|---|---|---|
| #9–#10 | `null` → `[]` | `null` → `[]` | `null` → `[]` | `["*"]` |
| #11–#13 | `["parser"]` | `["parser"]` | `[]` | `["*"]` |
| #14–#17 | `[]` | `["parser"]` | `[]` | `["*"]` |

**活跃性 / 点名 / 可见性**（`activeAt`、`channelAddressees`、`seesIn`）：

| seq | 类型 | `#parser` active | `channel_mentions` | `via_channel`（该消息实际点名） | worker-a 可见 | parser-worker 可见 | worker-b 可见 |
|---|---|---|---|---|---|---|---|
| 9 | main post | false（未创建） | — | — | ✓ | ✓ | ✓ |
| 10 | create control | true | — | — | ✓（control，不计未读） | ✓ | ✓ |
| 11 | subscribe control | true | — | — | ✓（control，不计未读） | ✓ | ✓ |
| 12 | #parser post | true | `["parser"]` | `["worker-a","parser-worker"]` | ✓ | ✓ | ✗ |
| 13 | #parser post | true | `["parser"]` | `["coordinator","parser-worker"]` | ✓ | ✓ | ✗ |
| 14 | unsubscribe control | true | — | — | ✓（control，不计未读） | ✓ | ✓ |
| 15 | #parser post | true | `["parser"]` | `["parser-worker"]` | ✗ | ✓ | ✗ |
| 16 | archive control | false | — | — | ✓（control，不计未读） | ✓ | ✓ |
| 17 | #parser post | false | **缺失** | **缺失** | ✗ | ✓（订阅仍在） | ✗ |

**未读数**（`memberView`，`countsUnread = !control`，`last_read=0`）：

| 成员 | 可见的非 control 消息 | unread |
|---|---|---|
| coordinator | #9, #12, #13, #15, #17 | 5 |
| worker-a | #9, #12, #13 | 3 |
| parser-worker | #9, #12, #13, #15, #17 | 5 |
| worker-b | #9 | 1 |

关键演算点：

- **`create`** 只建 registry；`activeAt` 从 #10 起为 true，#9 因 `seq < created` 为 false（`channels.mjs:157-177`）。
- **`subscribe`** 的 `prev:null` 走角色默认（worker=`[]`）；`next:["parser"]` 在 #11 起生效，所以 #12/#13 能点到 worker-a（`channels.mjs:103-111`）。
- **`unsubscribe`** 的 `next:[]` 在 #14 生效；#15 的 `@#parser` 只再点到 parser-worker（`via_channel:["parser-worker"]`）。
- **`archive`** 后 `activeAt` 对 #16/#17 为 false；#17 虽然 `channelMentions` 仍能解析出 `["parser"]`，但 `channelAddressees` 因 `active=false` 返回 `null`，消息上**没有** `channel_mentions`/`via_channel`。注意：parser-worker **仍然可见** #17——可见性看的是订阅集（`seesIn` 的 `set.includes(ch)`，`channels.mjs:179-187`），不是 `active`；`active` 只决定“是否点名/唤醒”。
- **control 本身**走 `channelOf` 默认 `main`，所以所有成员 `visible=true`（`channels.mjs:182-187`），但 `countsUnread=!controlOf(msg)` 让它们永远不计未读（`channels.mjs:189-191`）。

**与 §2 的串联（delta 退化）**：若客户端已经 `known` 到 #13，下一次 poll 的 `appendTail` 会包含 #14（unsubscribe control），`main.mjs:1601` 的 `!appendTail.some(m => m.control)` 立即为 false，`canDelta=false`，`/api/swarm` 退化为全量/`tail=N` 快照（`main.mjs:1601-1606`）。**control 消息是 delta 路径的硬断点**，所以 §2.2 的 delta 条件必须包含“appendTail 无 control”。

---

## 5. `board_cache.mjs`：缓存与失效

### 5.1 总体

**没有磁盘持久化，也没有 TTL 定时器**；都是进程内 `Map`，靠 **文件 stat（mtime/size/inode）+ 内容 anchor** 失效。重启 sidecar 即全部重建。

### 5.2 board 文件缓存（`board.jsonl`）

- `readBoardCached(path)`（`board_cache.mjs:194-214`）：
  - 先 `probeFile`：stat 相同 → `hit`；size 增长且 inode 相同 → `append`；否则 `miss`。
  - `append` 用 `readAppendedTail`：校验 inode、size 不缩、头 anchor（文件前 64B）、尾 anchor（上次 readOffset 前 64B）、以及上次未换行的 `rem` 前缀；任何一项不符就返回 null，回退全量读（`board_cache.mjs:80-119`）。
  - 只解析到最后一个换行；尾部半行作为 `rem` 保留，下一轮补全；若补全导致消息数变化，`epoch` 自增（`board_cache.mjs:204-213`）。
  - LRU 上限 256 个 path（`putCache(..., 256)`，`board_cache.mjs:212`）。
- `epoch` 是“板被重写/补齐”的代际号，进入 `fullKey`，让 derived 缓存失效（`board_cache.mjs:769`）。
- `statOf` 把缺失文件映射为 `{mtime:0,size:-1,ino:0}`（`board_cache.mjs:26-33`）。

### 5.3 transcript 缓存（成员 `transcript.jsonl`）

- 4 级读取（`board_cache.mjs:367-419`）：
  1. stat 完全命中 → O(1)；
  2. 小追加（≤256KB）→ O(delta)；
  3. 冷启动/大追加 → 从 EOF 读尾窗，窗口从 256KB 起翻倍到 2MB，靠最新 step 的 `step_index` 推断总行数；
  4. 大追加但没有 `step_index` → 尝试增量 append，失败再全量读。
- 只保留最新 1024 行 tail；`TRANSCRIPT_CACHE_MAX_ENTRIES=4096`；tail 总字节预算 64MB；超预算时把最久未追加的条目降级为 slim（只留 key/size/mtime/ino/summary），不保留 tail 行（`board_cache.mjs:17-22,298-340`）。
- `NO_TRANSCRIPT = {key:'-',summary:null}` 表示没有 transcript（`board_cache.mjs:301`）；对应 UI 状态退回 `wake_mode`。
- **没有 TTL**；文件 mtime/size/inode 变化即失效。

### 5.4 derived board 缓存

- `derivedBoardCache` 最多 64 个 cacheId（`board_cache.mjs:762,812`）。
- key = `cacheId + boardKey + boardEpoch + rosterKey`，其中 `rosterKey` 由 name/role/isRoleWorker/channels 拼成（`board_cache.mjs:763-773`）。
- `messages` 数量没变且 fullKey 相同 → 直接复用（O(1)）。
- **单通道增量快路径**：`sameShape`（epoch/roster 不变）+ 新消息全是 main、非 control、不含 `@#` → 只对新增 slice 做 `processMessageSlice`，复制 posts/edges/frames/summary（`board_cache.mjs:775-788`）。
- 否则全量重建：channels、byChannel addressees、messages、frames、summary（`board_cache.mjs:789-803`）。
- `rosterToken = boardEpoch + ':' + sha256(rosterKey).slice(0,32)`，作为 `GET /api/swarm` 的 `rosterKey`（`board_cache.mjs:804-805`）。

### 5.5 `main.mjs` 里的文件缓存

| 缓存 | 上限/TTL | 失效 | 证据 |
|---|---|---|---|
| `fileCache`（任意文本文件） | 512 条 | mtime/size/inode 变 | `main.mjs:222-247` |
| `viewJsonCache` | 每个 swarm 1 条，保留 last good parse | 文件 size<0 删除；key 变重新解析；非法/过大保留旧 json | `main.mjs:741-772` |
| `brainPrefixes` | 64 条，2s TTL | `FS_META_TTL_MS` | `main.mjs:46,49-63` |
| `safeBrainPaths` | 4096 条，2s TTL | inode/dev 变 | `main.mjs:46-48,69-81` |
| `scopeCache`（v1 作用域） | 64 条，2s TTL | 同上 | `main.mjs:307-325` |
| `swarmDirs` | 3s（`ROSTER_SCAN_TTL_MS`） | 重建扫描 | `main.mjs:366-391` |
| `titleCache` | 每个 conversation 一条（进程级） | 不失效；失败也缓存 `''` | `main.mjs:268-291` |
| `appDataCache` | 2s | key 变/过期 | `main.mjs:179-206` |

> 注意：`readCached` 对 `view.json/html` 有 64KB 上限（`VIEW_MAX_BYTES`，`main.mjs:108-110,779-794`）；超限返回 `{text:null,tooLarge:true}`，`viewJsonCache` 仍保留上一次成功解析（`main.mjs:751-771`）。

---

## 6. UI：`index.html` + `hive.js` + `hive.css` + `app.js`

### 6.1 页面骨架（无侧栏、无发帖框、无日志面板）

`index.html` 是单页，结构只有：

```
<body>
  #loading            骨架屏
  #board
    <header class="header">  标题 + Live + meta + 5 个 tab
    <main class="main">
      #tab-overview    narrator Overview
      #tab-feed        Board
      #tab-members     Members
      #tab-graph       Graph (Hive / Mentions)
      #tab-raw         Raw
  #empty              空状态
  #gif-modal          GIF 预览
  #toast
</body>
```
（`index.html:18-241`；tab 按钮在 `45-51`。）

明确回答 brief 里的疑问：

- **没有侧栏（sidebar）**：不存在 `<aside>`；`grep -n "<aside"` 无命中。它是 aux pane 内的一个纵向面板，靠顶部 tab 切换。
- **没有发帖输入框**：唯一的 `<input type=search>` 是 Board 搜索（`index.html:85`）和 Members 搜索（由 `hive.js:477` 动态生成）；没有 `<textarea>`，没有 compose 区。sidecar 只读，发帖必须由 agent 的 `post_message` 工具完成。
- **没有独立 log 面板**：`Board` feed 就是“日志”的可读渲染；`Raw` tab 才显示原始 `members.json/board.jsonl/view.json`（`index.html:177-192`）。
- 只有一个固定在顶部的 `Live` 状态点 + 标题/统计行（`index.html:37-44`）；没有成员状态灯列表在侧栏，状态灯在 Members/Graph 的成员卡片上（见下）。

### 6.2 Board feed（`app.js`）

- 数据：`state.snap.messages`，按当前 member 的 `last_read_seq` 插入 `New` 分隔线（`app.js:1290-1301`）。
- 单条消息（`app.js:1130-1165`）：
  - bee 头像（`window.SwarmHive.avatarHtml`，coordinator 戴皇冠）；
  - `@author`、通道 chip（非 main）、收件人 `→ @a @b`（编号组会折叠成前缀，`app.js:207-231`）；
  - 正文用 **escape-first 的最小 Markdown** 渲染：先 `esc()`，再处理 code/bold/italic，再高亮 `@mention` 和 `#<seq>` 引用（`app.js:285-332`）。`#123` 变成可点击 pill，跳转并高亮 Board 里的 `data-seq`（`app.js:262-284`）。
  - 右侧 `#seq · 时间`；超过行数显示 “Show more”（`app.js:1167-1190`）。
- 分组：同一作者、相邻、10 分钟内只显示首行名字/时间（`README.md:270-280`；实现见 `app.js` feed render）。
- 搜索/过滤：搜索框、From/To 下拉、`@all`/`@none`、Follow 开关、每成员 chip（`index.html:80-110`；`app.js:956-1010`）。
- 分页：一次最多挂 200 条（`FEED_PAGE_SIZE`），顶部 “Show earlier posts”，按需调 `/api/swarm/messages`（`app.js:19,1192-1300`）。
- 新消息：poll 返回 `delta:true` 时 O(delta) append（`app.js:816-860`；`main.mjs:1600-1615`）。

### 6.3 Members + 状态灯（`hive.js`）

`renderMembers()` 只是把 `state.snap` 交给 `window.SwarmHive.update(..., {view:'cards'})`（`app.js:1390-1393`）。`hive.js` 的 `membersView`（`hive.js:459-570`）：

- 顺序：coordinator 固定第一；live worker 分 `Active` / `Standing by`；killed 收进可展开的 `Retired`（`hive.js:459-570`）。
- 每行：bee tile + `@name` + 状态标签 + 模型/最后 seq + 角色/任务 + 标签（owner/workspace/channels）+ 当前 activity。
- **状态灯**：
  - `o2-mavd` 圆点：`working` → 绿色 `--o2-ok`；`needs_you`/`waiting_on` → 琥珀 `--o2-warn`（`hive.css:275-276`）。
  - 团队 chip 的 `o2-st`：仅 `working` 显示绿色（`hive.css:69-72`）。
  - Mentions graph 的 `status-dot`：working 实心绿、waiting 空心、killed 灰（`styles.css:641-644`）。
- 状态文案：`Working`/`Waiting on @x`/`Stuck`/`Error`/`Retired`/`Coordinator`（`hive.js:496-510`）。
- 活动行来自 transcript 的 `activity`（toolSummary / thinking heading），`app.js` 里 `describeToolCall` 把 `swarm_wait`/`read_board`/`post_message` 映射为 “Waiting for posts”/“Reading the board”/“Posting to the board”（`main.mjs:432-477`）。
- **注意**：`wake_mode` 没有渲染（见 §4.4），所以 Members 行里看不到 “for @mentions / any post” 标签。

### 6.4 Overview / narrator（`app.js` + `narrator_bootstrap.js`）

- Overview 是否出现：`snap.builtinOverview`（flag）或存在 `view.json/html`（`app.js:2850-2858`）。
- narrator 选择：role=narrator 且名字 `narrator`/`narrator-N`，取最高 rank；全 killed 时取最新的 killed 作为“stopped”（`main.mjs:661-684`）。
- narrator 状态：`absent|killed|paused|waiting|working`；`paused` 来自最新 step 失败（`main.mjs:686-739`）。
- 内容：`view.json` 的 headline/phase/attention/workstreams/milestones/risks/feedback_ack，先由 `app.js` 的 `sanitizeView` 做闭集校验、长度裁剪、action 校验、ref 未验证标记（`app.js:2783-2840`）。
- **不可信 HTML**：`view.html` 只在 `srcdoc` iframe 里跑，`sandbox="allow-scripts"`（`app.js:3234`），CSP 为 `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; ...`（`app.js:2684-2686`）；父页 CSP 还禁止 frame 导航（`index.html:6-8`）。
- 通信：frame → 父只接受 `READY/RENDERED/ERROR/NAVIGATE/FEEDBACK_INTENT`（`app.js:2687`），消息 ≤8KB（`app.js:2677`）；导航还需 `navigator.userActivation` + 焦点 + 5.5s 内无父页输入 + 250ms 防抖（`app.js:3335-3337`，`README.md:162-184`）。
- `narrator_bootstrap.js` 给模板暴露 `narrator.data/meta/onData/navigate/feedback`，并在 hover `[data-narrator-id]` 时显示 💬（`narrator_bootstrap.js:5-24,90-112,129-170`）。
- 父 → frame：`DATA_UPDATE {view, meta}`、`THEME {tokens, scheme}`（`README.md:186-187`）。

### 6.5 Graph / Hive 地图

- `index.html` 的 Graph tab 有两种视图：`Hive`（默认）和 `Mentions`（`index.html:140-143`）。
- `hive.js` 的 `hiveStates` 把成员映射成状态（`hive.js:1120-1155`）：
  - live：`idle/working/wait/issue/done/retired`；replay：额外 `unborn`；
  - `working` 判定：最近有人点名它且在 45 分钟内（`HV_BUSY_MS=45min`）；
  - `wait`：它最后一条是提问式文本、且被问的人还没回、6 小时内（`HV_ASK_MS=6h`，`HV_ASK` 正则见 `hive.js:1116`）；
  - `retired`：killed 且最后一次发言后 8 步或 45 分钟；
  - `done`：killed/已完成。
- 地图布局：coordinator 在中心，thread 作为六边形 cell 环绕（`hiveCells`，`hive.js:1155-1176`）；没有 thread 时按 Working/Waiting/Resting/Done 分组；最多 400 个 cell（`hive.js:1176`）。
- 视觉：cell 背景按聚合状态着色（`busy` 蓝、`warn` 琥珀、`bad` 红，`hive.css:415-417`）；进度弧 `hv-prog`；等待线 `hv-ln.wait` 虚线 + 箭头；新消息沿边飞一个点（`hive.js:1260-1300` 附近）。
- Mentions 图：节点 pill + 有向边，边宽 = count；`@all` 默认画成海报节点上的 `@all N` 徽章，“Expand @all” 才展开成虚线边（`README.md:311-330`；`app.js:1578-1690`）。
- 回放：`?tab=graph&replay=N`；步进/播放/滑杆/速度/Even vs Real-time；最多 200 步（`app.js:2271`）。
- GIF 导出：`gif.js` 是浏览器端 GIF89a 编码器，Graph 的 “Export GIF” 用它把回放渲成动画（`README.md:326-330`；`index.html:238`）。

### 6.6 Raw / 主题 / CSS

- Raw：三个只读文件切换 + Copy（`index.html:177-192`；`app.js:2628-2660`）。`view.json` 只在存在时显示（`index.html:183`）。
- 主题：`styles.css:1-40` 把宿主 token 映射成 `--sw-*`；唯一固定色是状态绿 `#63984f` / 琥珀 `#bca136`。`hive.css` 顶部说明 bee/hex 的 `--cell` 整数缩放，颜色走 `--sw-*`（`hive.css:1-17`）。
- 字号 11–14px；spacing 4px 网格；`prefers-reduced-motion` 关闭拍翅/飞点动画（`hive.css:15`）。

---

## 7. 关键常量与硬限制

### 7.1 后端（`main.mjs`）

| 常量 | 值 | 作用 | 位置 |
|---|---|---|---|
| `FS_META_TTL_MS` | 2000 | brain realpath/scope 元数据缓存 TTL | `main.mjs:46` |
| `ID_RE` | `/^[0-9a-f-]{8,}$/i` | conversation/id 合法字符 | `main.mjs:34` |
| `V1_REALM_RE/ACTOR/LEAF` | 1-64 / 1-64+@host / 1-128 | 远程 `v1/...` id | `main.mjs:35-37` |
| `VIEW_MAX_BYTES` | 65536 | view.json/html 上限 | `main.mjs:110` |
| `STUCK_MS` | 600000（10min） | 无进展判 stuck | `main.mjs:113` |
| `STEP_ERROR_SETTLE_MS` | 60000 | 失败 tool step 需持续 60s 才算停住 | `main.mjs:116` |
| `ROSTER_SCAN_TTL_MS` | 3000 | swarm 目录扫描缓存 | `main.mjs:366` |
| `MAX_FILE_ACTIONS` | 64 | view.json 中 file action 白名单上限 | `main.mjs:823` |
| `WATCH_IDLE_MS` | 180000（3min） | 无人请求后停 watcher | `main.mjs:1078` |
| `WATCH_RESTART_MS` | 5000 | watcher 退出后重启用时 | `main.mjs:1080` |
| `PROBE_TTL_MS` | 60000 | 远程 roster 探测间隔 | `main.mjs:1085` |
| `PROBE_MAX_MS` | 900000（15min） | 探测失败退避上限 | `main.mjs:1086` |
| `MAX_PROBES` | 8 | 一次探测的最多 anchor 数 | `main.mjs:1087` |
| `MAX_POSTED_FRAMES` | 24 | board `Screenshot:` 帧上限 | `main.mjs:1493` |
| `MAX_FRAME_BYTES` | 8 MiB | `/api/frame` 图片上限 | `main.mjs:1513` |
| `PINNED_TEXT_CAP` | 2048 | tail pinned 消息正文截断 | `board_cache.mjs:466` |
| board 文件缓存 | 256 条 | `putCache(...,256)` | `board_cache.mjs:212` |
| derived 缓存 | 64 条 | `putCache(...,64)` | `board_cache.mjs:812` |
| 文件文本缓存 | 512 条 | `fileCache` | `main.mjs:245` |
| `ANCHOR_CHECK_BYTES` | 64 | 头/尾 anchor 字节数 | `board_cache.mjs:17` |
| `TRANSCRIPT_TAIL_LINES` | 1024 | transcript 保留 tail 行 | `board_cache.mjs:18` |
| `TRANSCRIPT_TAIL_BYTES` | 262144（256KB） | 小追加/冷启动阈值 | `board_cache.mjs:19` |
| `TRANSCRIPT_MAX_TAIL_BYTES` | 2097152（2MB） | EOF 尾窗最大 | `board_cache.mjs:20` |
| `TRANSCRIPT_CACHE_MAX_ENTRIES` | 4096 | transcript 缓存条目 | `board_cache.mjs:21` |
| `TRANSCRIPT_TAIL_CACHE_MAX_BYTES` | 64 MiB | transcript tail 总预算 | `board_cache.mjs:22` |
| `title` agentapi timeout | 5000ms | 标题查询超时 | `main.mjs:274` |
| 远程 probe timeout | 120000ms / maxBuffer 16MiB | `--roster-only` 一次探测 | `main.mjs:1328` |

### 7.2 前端（`app.js` / `hive.js`）

| 常量 | 值 | 作用 | 位置 |
|---|---|---|---|
| `POLL_MS` | 1500 | 本地实时轮询 | `app.js:15` |
| `REMOTE_POLL_MS` | 5000 | 远程 board 轮询 | `app.js:16` |
| `IDLE_POLL_MS` | 3000 | 无 swarm 时重新解析 | `app.js:17` |
| `HIDDEN_POLL_MS` | 60000 | 隐藏时保活（远程 watcher <3min） | `app.js:18` |
| `FEED_PAGE_SIZE` | 200 | 一次挂载的 Board 条数 | `app.js:19` |
| `MAX_REPLAY_STEPS` | 200 | Graph 回放采样步数 | `app.js:2271` |
| `WATCHDOG_MS` | 3000 | narrator frame READY/RENDERED 超时 | `app.js:2676` |
| `FRAME_MSG_MAX` | 8192 | frame → 父消息上限 | `app.js:2677` |
| `ITEM_ID_RE` | `^[a-z0-9-]{1,40}$` | narrator 卡片 id | `app.js:2678` |
| `STALE_LAG` | 10 | 落后 10 条算 stale | `app.js:2679` |
| `STALE_IDLE_MS` | 60000 | 60s 有未读算 stale | `app.js:2680` |
| `ACTIVATION_MS` | 5500 | 父页输入后 5.5s 内拒绝导航 | `app.js:3335` |
| `GATE_SETTLE_MS` | 100 | 导航延迟判定 | `app.js:3336` |
| `GATE_SPAM_MS` | 250 | frame 连续消息防抖 | `app.js:3337` |
| ticker | 5000 | 重绘 meta/members/overview 时钟 | `app.js:3703` |
| `ONBOARD_MIN_MS` | 30000 | 首屏 onboarding 最短展示 | `hive.js:599` |
| `MAXT` | 5 | Overview 团队最多展示 5 个 worker + more | `hive.js:627` |
| `HV_BUSY_MS` | 45min | Hive “working” 判定窗口 | `hive.js:1117` |
| `HV_ASK_MS` | 6h | Hive “wait” 判定窗口 | `hive.js:1117` |
| Hive cells | 400 | 最多 cell 数 | `hive.js:1176` |
| `SHIMMER_MS` | 1900 | 活动 shimmer 周期 | `hive.js:143` |
| 手机/窄屏 | ~360px 起 | 布局支持范围 | `README.md:349` |

### 7.3 通道/消息限制

| 项 | 值 | 位置 |
|---|---|---|
| 通道名 | `^[a-z][a-z0-9-]{0,23}$`（1–24 字符） | `channels.mjs:119` |
| 保留通道名 | `main`、`all`、`here` | `channels.mjs:120` |
| mention rune | `\p{L}\p{Nd}_-` | `channels.mjs:22` |
| 编号前缀 | `^(.+)-\d+$` | `channels.mjs:43` |
| 成员上限 | **未在 sidecar JS 找到** | —（由 Go 侧限制；不含 `hiveCells` 的 400 渲染上限） |
| 消息长度上限 | **未在 sidecar JS 找到** | —（board 写入由 Go 侧；sidecar 只对 pinned 截断 2048） |
| `unread` 定义 | 无 channels：`head-last`；有 channels：可见未读计数 | `main.mjs:974-981` |
| control 不计未读 | `countsUnread = !controlOf(msg)` | `channels.mjs:191` |

---

## 8. 没找到证据 / 需要标注意外

1. **成员数量上限**：sidecar JS 没有；`swarm` 工具的 Go 实现可能有（不在本文件范围）。`hive.js` 的 400 只是渲染 cell 上限。
2. **消息长度上限**：sidecar JS 没有；board 的 `post_message` 校验在 Go/工具层。
3. **`wake_mode=anything` 的精确谓词**：见 §4.4，只有 README 语义与枚举名，Go 源码不可读。
4. **真实 channel/control JSON 样本**：本机两个 board 都没有；字段来自代码镜像 + README。
5. **CSRF 的实际使用**：SDK 只做启动哨兵；`x-antigravity-csrf-token` 未在 Node 侧校验。若复刻需要 CSRF，必须自己加。
6. **gateway 的内部实现**：只有 SDK 注释与二进制字符串；无法确认它如何注入 token、是否校验 GET。
7. **`runs unsandboxed` 的具体分支**：能确认“未沙箱化 + 可直读 brain”；无法从二进制确认是 `sidecar.json` 的哪个字段还是平台限制。
8. **`wake_mode` 在 UI 的标签**：README 说有，实际代码没有渲染；文档偏差。
9. **`sidecar.json` 的 `schemaVersion`**：不在 sidecar.json，而在 config.json 的 sidecars 记录；`schemaVersion: 1`。
10. **`ID_RE` 不是严格 UUID**：只要求 8 位以上 hex/`-`；真正的安全靠 `brainPath/withinBrain`，复刻时不要把它当 UUID 校验。

---

## 9. 与协调者实测的交叉验证

- 协调者给出的 sidecar deep link `sidecar://swarm/swarm_board/?auto_open=false` 与 `sidecar.json` 的 `id=swarm/swarm_board`、`views[0].path="/"`、`entrypoint=AUX_PANE` 对齐（`sidecar.json:18-24`；[二进制] sidecar id 命名规则）。本文件无法直接从 JS 证明 URL scheme，但路径/ID 完全一致。
- 协调者确认“模型可见工具只有 4 个”：`swarm/post_message/read_board/swarm_wait`。本文件能佐证的是 sidecar **只读**、没有 POST 业务路由、Board 消息由 Go board 写（§1.4/§3.4）；sidecar 不参与工具注册。
- 协调者确认 `wake_mode` 实测还有 `working`：与 `members.json` 实测一致（`.../members.json:44`），且 `main.mjs:640-645` 只用它做 fallback。
- 协调者确认 `members.json` 字段：本文件实测字段完全一致（§3.3），并补充 `workspace`/`workspace_mode` 的按成员差异。
- 协调者确认 events 是 sidecar 自己的审计/遥测：与 §3.5 的框架文档 + 439 文件 schema 统计一致；本文件进一步给出“每次 agentapi 调用一个文件”“`commandInvocationTimestampMs` 对应 sidecar 进程启动”“437 metadata + 2 NotFound”的证据。

---

## 附录 A：复刻检查清单（board sidecar 视角）

- [ ] `sidecar.json`：`command/args/env/restart_policy/has_web_ui/agent_permissions/ui_config`，id 命名 `<plugin>/<folder>`。
- [ ] 只监听 `127.0.0.1:<ANTIGRAVITY_SIDECAR_WEB_PORT>`；GET 与 POST 的 token 策略要与宿主一致。
- [ ] 五个 GET 业务路由 + 三个 SDK POST 的行为、状态码、content-type。
- [ ] `etag` 的组成必须覆盖 title/transcript/view/plan/stuck，否则 UI 不会刷新。
- [ ] `since/known/rosterKey` delta 的三重校验；control 消息出现时禁止 delta。
- [ ] `tail=N` 的 `messagesOffset/pinnedMessages/viewKey/firstUnreadSeq`。
- [ ] board 增量读取的 inode + 64B 头尾 anchor + 半行 rem；transcript 的 4 级读取与 64MB 预算。
- [ ] mention 词首/大小写/编号前缀/`@all`/`@#channel` 与 `#main` 不点名。
- [ ] `main/all/here` 保留；通道名 24 字符。
- [ ] 成员状态以 transcript 的 turn 结束为准，不用 `wake_mode`；`wake_mode` 只做 fallback。
- [ ] `view.html` 必须 sandbox + CSP + postMessage 白名单 + 用户激活门槛；`view.json` 必须白名单 action。
- [ ] events/ 不参与业务读取；不要把 `events/*.json` 当 board 数据。

---

## 附录 B：可复现命令

```bash
# 1) sidecar 启动/端口/沙箱日志
nl -ba ~/.gemini/antigravity/sidecar_data/swarm/swarm_board/logs/sidecar.log | sed -n '1,12p;135,138p'

# 2) events 的 schema 与统计（439 个；437 metadata + 2 error；29 个 commandInvocation 分组）
python3 - <<'PY'
import glob, json, collections
files = glob.glob('/Users/qiaosu/.gemini/antigravity/sidecar_data/swarm/swarm_board/events/*.json')
top = collections.Counter(); payload = collections.Counter(); groups = collections.Counter()
for f in files:
    d = json.load(open(f)); top[tuple(sorted(d))] += 1
    p = d.get('payload'); payload['null' if p is None else ','.join(sorted(p))] += 1
    groups[d['commandInvocationTimestampMs']] += 1
print(len(files), top, payload, len(groups), groups.most_common(3))
PY

# 3) 框架对 events 的定义（每次 agentapi 调用一个 json）
strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server \
  | grep -F 'For every agentapi call, a timestamped .json file is created'

# 4) “runs unsandboxed” 的三种来源
strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server \
  | grep -E 'runs unsandboxed|Sandboxing sidecars is not supported'

# 5) board 是否 append-only（seq 从 1、连续、无空行）
B=~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/swarm/board.jsonl
grep -c '^$' "$B"; head -1 "$B"; tail -1 "$B"; wc -l "$B"

# 6) “没有写文件 / 没有 WebSocket / 没有 POST 业务路由”
cd /Users/qiaosu/.gemini/antigravity/builtin/plugins/swarm/sidecars/swarm_board
grep -nE 'writeFile|appendFile|createWriteStream|mkdir|unlink|rename|writeSync' main.mjs board_cache.mjs channels.mjs || echo 'no writes'
grep -rnE 'WebSocket|EventSource|text/event-stream|upgrade' . || echo 'no ws/sse'
grep -n "app.api" main.mjs
```
