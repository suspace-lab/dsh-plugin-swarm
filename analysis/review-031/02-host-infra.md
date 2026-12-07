# dsh-plugin-swarm 0.3.1 审计：插件契约与工程面（routes / 命令 / 工作区 / 配置 / 打包）

- **审计对象**：`dsh-plugin-swarm@0.3.1`，HEAD `c2e10f1`（工作区干净，`lib/` 已跟踪 4 个文件）
- **审计范围（只读）**：`src/host/{index,routes,command,workspace}.ts`、`cordis.patch.yml`、`package.json`、`build.mjs`、`tsconfig.json`、`scripts/`、`tests/{workspace,client-bundle,repair-script}.test.ts`、`README.md`、`docs/`、`.github/`
- **归属不变**：`service.ts/tools.ts/state.ts/store.ts` 由 host-core 负责，`src/client/**` 由 client 负责；本报告只在必须取证处引用这些文件，不覆盖其结论
- **官方真相来源**（DSH 0.2.2-rc.5）：`G = /opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai`（各包自带 `src/`，可逐行核对）；文档根记为 `R = …/dsh-agent-preset/skills/dsh-doc/references/`（`app.asar` 内，用文件读工具读取）
- **方法**：逐行读插件源码 → 在 `G` 中定位官方实现/契约 → 对照 `R/host-plugin.md`、`R/plugin-details.md`、`R/ui-plugin.md`、`R/packages.md` → 用本机已安装副本与 `~/.dsh` 真实产物做旁证 → `pnpm typecheck` / `pnpm test` 实测
- **实测结果**：`tsc --noEmit` 通过（EXIT=0）；`vitest run` 8 个文件 38 个用例全绿（用 Homebrew node 26.4.0；DSH 运行时自带 node 因 hardened-runtime Team ID 限制无法 dlopen rollup 原生二进制，属环境问题、非仓库缺陷）。按要求**未执行** `pnpm run build`

---

## 摘要

| 级别 | 数量 | 一句话 |
|---|---|---|
| **P0** | 2 | ①README 指定的事故修复脚本没进发布白名单，装完就没有；②`/swarm cleanup` 用 `--force` 清孤儿工作区且不做安全校验，会删掉未提交/未合并的代码 |
| **P1** | 8 | 子会话 `cwd` 落到 workspace-write 边界外（`.git` 写入可能被拒）；未复用 `ctx.worktrees`；无 `Config` 导出 + patch 死键 `autoOpenBoard`；硬编码 `maxDepth: 4`/默认 10 worker 越界宿主策略；路由/命令零测试；CI 不校验已提交 `lib/` 与 `src` 一致；`/swarm` 子命令静默丢附件；JSON CRUD 走 exact Fetch + 轮询而非官方通道 |
| **P2** | 13 | 缺 locale/icon/DETAIL；`engines.dsh` 过宽；工作区失败无回滚；`workspace.ts` 公共导出无入参校验；HTTP 语义/错误码；`provide('swarm')` 无类型；`recordInput`；多余 client `inject` 边；工具 schema 不含配置态；CI 单平台/口令漂移/文档与 workflow 不一致；`docs/` 自身规范过期；Desktop 传输注释待复核 |

**最高优先级（建议 0.3.2 先修）**：P0-1、P0-2、P1-6（Config）、P1-7（深度/并发），这四条直接影响“用户数据”与“宿主策略不被绕过”，且改法都很小。

**另**：board #5 转来的两个 worktree 交叉问题（官方 `create` 是否切走调用方目录、归档联动清理差异）已在 **§四 末尾「交叉线索答复」** 逐条用 file:line 回答，结论会同时改变 P1-4 的推荐修法。

---

## 一、打包与清单契约

### P0-1 事故修复脚本不在发布白名单里，按 README 的恢复步骤走必然失败

- **插件侧证据**
  - `package.json:29-36`：`files` 只有 `lib/*.js`、`lib/*.js.map`、`cordis.patch.yml`、`README.md`
  - `package.json:60`：`"repair:swarm-events": "node scripts/repair-session-swarm-events.mjs"`
  - `README.md:29`：0.1.x 旧版本污染的会话“需要先用 `scripts/repair-session-swarm-events.mjs` 修复才能重新打开”
  - `docs/PLUGIN_DEVELOPMENT.md:176` 把该脚本写成破坏性迁移的强制运维手段
- **官方侧证据**
  - `R/host-plugin.md:36`：“Keep the patch, locales, the detail document's directory, icon, and every runtime file in `files`”——`files` 是打包白名单，`npm/pnpm pack` 与 **git 依赖安装**都会应用它
  - `G/dsh-plugin-manager/src/operations.ts:172-183`：git/tarball spec 安装时只能等安装完成后判兼容，说明 git 依赖确实走“打包→安装”链路
- **实测旁证（关键）**：本机桌面 profile 正是用 `github:suspace-lab/dsh-plugin-swarm` 安装（`~/.dsh/profiles/desktop/package.json`）。安装副本 `~/.dsh/profiles/desktop/node_modules/dsh-plugin-swarm/` 只有 `README.md`、`cordis.patch.yml`、`lib/`——**没有 `scripts/`、没有 `docs/`**。也就是说，用户在真正需要修复被污染会话时，README 指的那条路是断的。
- **为什么要改**：这条恢复路径是 0.1.x 数据事故的唯一补救手段；脚本不在包里，`node scripts/repair-session-swarm-events.mjs` 与 `pnpm run repair:swarm-events` 都无从执行，且没有任何 fallback。
- **建议改法**：①`files` 增加 `"scripts"`（`tests/repair-script.test.ts` 已经在维护它，打包成本可忽略）；②同时把 `docs/` 加进去（`R/host-plugin.md:36` 要求 DETAIL 目录随包，见 P2-1）；③CI 增加一条“README/docs 中出现的相对路径都必须存在于打包清单中”的断言（`npm pack --dry-run --json` 的输出可编程校验）。
- **工作量**：S　**【已核实】**（静态 + 安装副本实测）

### P2-1 bundle 展示契约不完整：没有 locale、没有 icon、没有 `meta.detail`

- **插件侧证据**：`package.json:24-28`（`exports` 只有 `.`、`./client`、`./package.json`，无 `./locale/*.json`）、`package.json:29-36`（`files` 无 `locale/`、无 `docs/`、无 `icon.svg`）；仓库里也确实没有 `locale/`、`icon.svg`、`docs/DETAIL.md`（`docs/` 只有一个 `PLUGIN_DEVELOPMENT.md`）
- **官方侧证据**：`R/host-plugin.md:31-52`（`meta.title`/`meta.description` 必须来自导出的 locale；`meta.detail` 或 README 兜底；`./icon` 导出与否影响列表图标）；`R/plugin-details.md:9-21`（`meta.detail` 路径规则与 `files` 要求）；`G/dsh-package-manifest/src/types.ts:43-56,87-99`（`LocalizedText`、`PluginLocalizedMeta`、`DshClientManifest`）；`G/dsh-plugin-detail`（详情文档读取器）
- **为什么改**：现在 Plugins 页/商店里这个插件只能显示 `dsh-plugin-swarm` + 那段很长的英文 `description`，图标用系统默认图，详情页回落到整篇 README（含安装命令、`~/.dsh` 路径等不该出现在详情页的内容）。能力上能用，但“已交付插件的展示契约”缺项，第三方分发时尤其明显。
- **建议改法**：`locale/en.json` + `locale/zh.json` 写 `meta.title` / `meta.description`（一句话说明“在会话里跑多智能体 Swarm、右侧看板” + 用法与限制），可选 `meta.detail: "docs/DETAIL.md"` + 单张 `docs/preview.svg`；画 `icon.svg`；`exports` 增 `"./locale/*.json"`、`"./icon"`，`files` 增 `"locale/*.json"`、`"icon.svg"`、`"docs"`。
- **工作量**：S　**【已核实】**（清单/dir 列表 + 官方 checklist 双向核对）

### P2-2 `engines.dsh` 区间比实际可证范围宽，README 又额外声称未验证的版本

- **插件侧证据**：`package.json:37-40`（`dsh: ">=0.2.0-0 <0.4.0"`）、`README.md:3`（“兼容 `0.2.2-rc.x` 与 `0.2.3-alpha.x`”）、`docs/PLUGIN_DEVELOPMENT.md:160-170`（下界 `-0` 的理由写对了，但上界与实测面没有绑定）
- **官方侧证据**：`G/dsh-app-boot/src/plugin-compatibility.ts:1-15,52-57,75-93`（`engines.dsh` 单独裁决、预发布参与区间判定，不满足即阻止安装/激活）；`G/dsh-package-manifest/src/types.ts:25-26`（“DSH compatibility is declarative until a reader enforces it”）
- **为什么改**：插件实际使用的是 0.2.2-rc.5 时代的 API（`connection.fetch.register`、`storageDomain`、`subagents.startActivation`、`commands.register`、`systemPrompt.section`）。宣称 `>=0.2.0-0` 意味着 0.2.0/0.2.1 上也会被允许安装并激活，但仓库里没有任何针对这些版本的门禁或兼容分支；`0.2.3-alpha.x` 同样只在 README 里出现。
- **建议改法**：把区间收紧到“实测过的窗口”（例如 `">=0.2.2-rc.5 <0.3.0"`），或增加一个 DSH 版本 matrix 的 smoke job 再放宽；README 只保留 CI 真跑过的版本。
- **工作量**：S　**【未核实】**（未取得 0.2.0/0.2.1 的包做 API 差异比对；区间本身可改，需要作者确认支持承诺）

### P1-1 CI 不校验“已提交的 `lib/` 与 `src/` 一致”，而 `github:` 安装吃的正是已提交产物

- **插件侧证据**：`.github/workflows/ci.yml:28-40`（`typecheck → build → test → npm pack --dry-run`，build 后不与 git 比对）；`package.json:55-56`（`build` / `prepack`，无 `prepare`）；`git ls-files lib` = 4 个文件（产物入库）；`README.md:40-44`（推荐 `github:suspace-lab/dsh-plugin-swarm` “仓库已含预构建产物”）
- **官方侧证据**：`G/dsh-plugin-manager/src/operations.ts:172-183,193-206`（git/tarball spec 需要在安装之后才判定，即安装过程直接用仓库内容）
- **为什么改**：`prepack` 只在 `npm pack`/`publish` 时运行，对 git 依赖不生效（git 依赖走 `prepare`）。因此“改了 `src/` 但忘了 `pnpm run build` 就提交”时：CI 全绿（它自己先 build 再测），而所有 `github:` 用户拿到的是旧逻辑。这类漂移在 0.3.x 高频迭代期概率不低。
- **建议改法**：CI 在 build 之后加 `git diff --exit-code -- lib/`（或 `git status --porcelain lib/`）作为门禁；或者补 `"prepare": "node build.mjs"` 并让 README 明确 git 安装会就地构建（二选一，前者更稳）。
- **工作量**：S　**【已核实】**（workflow 与 package.json 静态核对；安装副本 hash 与本仓 `lib/` 相同，说明当前这次没有漂移）

### P2-3 `prepack` 只构建、不校验，打包契约错误要等上线后才暴露

- **插件侧证据**：`package.json:56`（`"prepack": "node build.mjs"`）
- **官方侧证据**：`R/host-plugin.md:36-37`（“For a packed or published bundle, verify the actual packed file list… An accepted filename alone does not establish that its bytes render”）
- **为什么改**：现在 `prepack` 只产出 `lib/`。清单里少一个 `locale/`、`icon` 字节损坏、`docs/DETAIL.md` 缺文件，都不会在打包时被拦住，只会变成运行时的展示诊断。
- **建议改法**：`prepack` 串一个 `scripts/verify-pack.mjs`：跑 `npm pack --dry-run --json`，断言必需文件集合（patch/lib/locale/icon/DETAIL）、`icon` 尺寸与字节可解析、`meta.detail` 指向的文件存在、`README` 引用的相对路径都在包内。
- **工作量**：S　**【已核实】**（脚本内容与官方 checklist 对照）

---

## 二、路由与数据通道

### P1-2 JSON 动作走 exact Fetch 路由 + 客户端轮询，未使用官方 RPC 通道 / 流 / 资源

- **插件侧证据**：`src/host/routes.ts:13-15,29-34,36-229`（3 条 exact Fetch 路由，自定 `{ok,data}` 信封、`cache-control: no-store`、`etag` 走查询参数）；`src/client/api.ts:66-113`（`fetch('/api/swarm.state?...')` 相对路径 + `credentials: 'same-origin'`，增量靠 `etag/since/known/tail` 参数）；`README.md:18`（宣传“增量轮询”）
- **官方侧证据**
  - `G/dsh-client-connection/src/rpc.ts:140-166`：`ConnectionFetchRoute` 的定位是“Exact Fetch routes for streaming or browser-native responses”，`fetch` 只拿到 `request`；鉴权/信任由物理载体完成（同文件 `:150-155` 注释、`G/dsh-client-connection/src/rpc-host.ts:212-232`：只有 `principal.kind === 'owner'` 能进 exact 路由）
  - `G/dsh-client-connection/src/rpc.ts:168-205`：`HostConnectionRpc.handle(channel, handler)` 才是普通 JSON 请求/响应的官方通道（带 `ConnectionRpcHandlerResult`、错误码、`peer`）；`intercept('/api')` 是**单槽**（`rpc-host.ts:286-300` 会对重复注册抛错），第三方插件拿不到
  - `G/dsh-client-connection/package.json` 的 `dsh.client.immediately: true` 与 `client/rpc.ts`：客户端侧对应 `ctx.connection.rpc.call(channel, endpoint, payload)`
  - `R/packages.md:17`（`dsh-api-gateway` = Typert Remote dispatcher + Client API endpoint，负责流）与 `:67`（`dsh-client-resources` = 协议化资源 provider + `useResource`，见 `G/dsh-client-resources/src/client/index.ts:22-43`）
- **为什么要改**
  1. **自造信封**：`{ok:false,error}` + HTTP 状态码混用（400/404/500 的语义还不一致，见 P2-4），客户端要么剥两层，要么猜状态码；
  2. **轮询**：看板状态靠客户端定时拉 + 查询参数 etag，主机侧拿不到“谁在看/什么时候断线”；官方通道与 gateway 流天生带重连与生命周期；
  3. **不能用 `intercept`**：`/api` 只有唯一 interceptor，第三方插件事实上只能走 exact Fetch 或另开通道，这一点现在没写进 README/开发规范，后续维护者容易继续堆路由。
- **建议改法**：保留 `GET /api/swarm.state`（大对象、天然适合 Fetch）作为首屏快照；把 8 个动作（`enable/post/add/model/resume/replace/kill/interrupt/title`）改到 `connection.rpc.handle('/swarm')` + 客户端 `rpc.call`，得到统一错误码与 `peer`；实时更新用 `dsh-api-gateway` 的流或把看板注册成 `ctx.resources` 的 provider（客户端用 `useResource` 消费），去掉手写轮询。
- **工作量**：L　**【已核实】**（两侧源码 + 官方定位注释；迁移收益需要作者评估，故列 P1 而非 P0）

### P2-4 路由的错误码、取消与缓存语义与官方约定不吻合

- **插件侧证据**：`routes.ts:74,105`（解析类失败统一 500）、`:48-72`（GET 不使用 `request.signal`）、`:53,32`（etag 走查询参数 + body 内 `unchanged` 标记，而非 `If-None-Match`/304）、`:44-47`（`requestBody: 'buffered'` 用在 GET 上无意义）
- **官方侧证据**：`G/dsh-client-connection/src/rpc-host.ts:205-232`（exact 路由按 path+method 精确分派，`requestBodyMode` 只对需要体的方法有意义）、`:372-390`（JSON 结果是 `fullResponse`/`errorResponse` 的统一信封）
- **为什么改**：客户端只能靠 `ok:false` 猜性质；GET 请求在页面切走时仍会占着连接（`AbortSignal.any([request.signal, lifetime.signal])` 只用在 action 上）。
- **建议改法**：客户端错误用 4xx（参数缺失 400，会话未加载 404，动作不支持 400，内部错误 500 并附 `code`）；GET 也接 `request.signal`；如果坚持自定义 etag，至少同时支持 `If-None-Match` 并回 304（Fetch 对 304 是透明的）。
- **工作量**：S　**【已核实】**

### P2-5 `ctx.provide('swarm', …)` 没有模块augmentation，服务是“隐形”的

- **插件侧证据**：`src/host/index.ts:38-40`（`if (typeof ctx.provide === 'function') ctx.provide('swarm', swarm)`）；`src/shared/types.ts` 里没有 `declare module '@deepseek-ai/cordis'` 的 `Context.swarm`
- **官方侧证据**：`G/dsh-commands/src/index.ts:126-130`、`G/dsh-sandbox-policy/src/index.ts:88-92`（官方服务一律 `declare module '@deepseek-ai/cordis' { interface Context { x: XService } }`）
- **为什么改**：其他插件可以 `ctx.get('swarm')` 但拿不到类型，也没有文档说明这个服务名是公开契约（它现在只在 `index.ts` 的一行里出现）。
- **建议改法**：在 `shared/types.ts` 补 `declare module` 声明并导出 `SwarmService` 类型；或者干脆不 `provide`（如果没人依赖）。
- **工作量**：S　**【已核实】**

---

## 三、斜杠命令

### P1-3 `/swarm` 声明接受附件，但子命令分支静默丢弃

- **插件侧证据**：`src/host/command.ts:25`（`input: { hint: '…', attachments: true }`）；`command.ts:30-56`（`''`/`status` 分支不使用 `attachments` 直接 success）、`:58-71`（`cleanup`）、`:73-78`（`title`）；只有落到 `:93-102` 的 kickoff 分支才把 `...attachments` 塞进 `steer`
- **官方侧证据**：`G/dsh-commands/src/index.ts:60-70`（`CommandInvocation.attachments`：“The handler owns their model-visible use… a handler whose grammar cannot use them in this invocation returns an error so the dispatching composer retains the originals”）；`G/dsh-commands/src/types.ts:31-38`（`attachments?: boolean` 的语义）+ `index.ts:383-390`（注册表只在 `input.attachments !== true` 时才拒绝）
- **为什么改**：用户拖一张图 + `/swarm status`，注册表会正常接收并持久化附件，handler 返回成功却不消费——附件在 UI 上消失且没有解释。这正是官方注释点名要避免的静默丢失。
- **建议改法**：在非 kickoff 分支开头加 `if (attachments.length > 0) return { kind: 'error', text: '`/swarm ' + sub + '` does not accept attachments.' }`；只有 kickoff 分支保留透传。
- **工作量**：S　**【已核实】**

### P2-6 kickoff 把用户目标写了两遍进 Session 日志

- **插件侧证据**：`command.ts:82-103`（把 `input` 拼进 `kickOff` 文本并 `root.steer({ role:'user', content:[…] })`），同时注册定义没有 `recordInput: false`
- **官方侧证据**：`G/dsh-commands/src/index.ts:283-292`（默认把 `rawInput` 写入 `command/run.args`）；`G/dsh-commands/src/index.ts:88-92`（`recordInput`：“A command whose domain event owns the payload sets this false to avoid duplicating that payload”）；官方范例 `G/dsh-command-feedback/src/index.ts:119-126`（`recordInput: false`）
- **为什么改**：同一段用户目标在日志里出现两次（`command/run.args` + 一条 user 消息），回放/导出/统计都会被计入，长目标还会放大 token 账。
- **建议改法**：`commands.register({ …, recordInput: false })`，并在 kickoff 文本里保留目标（今天已经保留了）。
- **工作量**：S　**【已核实】**

### 正向确认（无需修改）

- 注册方式就是官方推荐形态：`ctx.inject(['commands'])` 可选注入 + `commands.register({definitionId,name,description,input,handler})`（`command.ts:16-26` 对照 `G/dsh-commands/src/index.ts:52-78`、`types.ts:20-43`）；`definitionId` 用 `dsh-plugin-swarm/swarm` 合法（`COMMAND_NAME` 只约束 `name`）。
- 生命周期没问题：Cordis 的 service 追踪代理会把 `this.ctx` 重绑到**调用方 fiber**（`G/cordis/src/service.ts:36-60` 的 `tracker` + `G/cordis/src/utils.ts:118-135,170-230` + `G/cordis/src/reflect.ts:149,171,248`），所以 `commands.register()` 返回的 disposer 由插件 fiber 拥有。**v0.1.2 旧审计第 5 条“routes 未包 `ctx.effect`”在 0.3.1 已修复**（`routes.ts:42,44,77,79,108,110,228` 全部 `connCtx.effect`），不要再按旧结论改。

---

## 四、工作区隔离

### P0-2 `/swarm cleanup` 会强制删除未提交 / 未合并的 worker 工作区

- **插件侧证据**
  - `src/host/workspace.ts:249-266`：对每个“非活跃”目录直接 `git worktree remove --force`（`:255`）+ `rm -rf`（`:258`），**全程没有调用 `inspectWorkspaceSafety`**
  - `src/host/command.ts:58-71`：`/swarm cleanup` 直接调 `swarm.cleanupOrphanWorkspaces(root)` 并展示“Removed N orphaned workspace(s)”
  - 对照：`kill` 路径有安全检查 `src/host/service.ts:1541-1553`（`inspectWorkspaceSafety` + “Refusing to kill @x: … unlanded work”）
  - `README.md:19`：把 `cleanup` 作为常规命令宣传，未提示会丢数据
- **官方侧证据**：`G/dsh-experimental-worktree/src/index.ts:209-215`（`removeCheckout`：“Inspect a recorded checkout … and, when eligible and admitted, remove it and its registration **without force or branch deletion**. A rejection can leave a partial directory; the branch stays.”）；`G/dsh-experimental-worktree/src/removal.ts`（unlocked 注册与干净度门槛）
- **为什么改**：`share/branch` 里的改动本来就是“还没合并的成果”。`/swarm cleanup` 的语义被写成“清理孤儿”，用户会当成清缓存；实际是 `--force` + 递归删除，未提交的编辑和已提交未合并的分支一起没。这是本报告里唯一“一条命令就能造成不可逆数据丢失”的路径。
- **建议改法**：`cleanupOrphanWorkspaces` 增加 `inspectWorkspaceSafety` 门禁（复用 `workspace.ts:116-180`），不安全项默认**跳过**并在结果里列出 `skipped[{path, reason}]`；命令层输出“已跳过 N 个含未落地改动的目录（附 branch/path）”，要删必须显式 `--force`；同时在 README 命令说明里写清这一点。
- **工作量**：M　**【已核实】**（静态调用链；未在真实仓库上复现删除，因为会破坏本工作区）

> 与官方归档联动清理的逐项差异（脏/未跟踪判定、注册与锁检查、非 force 删除、`branch` 模式无分支可救、无 `retainOnArchive`）见 §四 末尾「交叉线索答复」问题 2 的对照表。

### P1-4 `share` 工作区落在 `~/.dsh/`，子会话的 workspace-write 边界变成 worktree，`git` 元数据写不进去

- **插件侧证据**
  - `src/host/workspace.ts:60-64,88-99`：base dir 默认 `$DSH_HOME/swarm-workspaces`（不在仓库内），`git worktree add -b … HEAD` 由宿主进程**无沙箱**执行
  - `src/host/service.ts:749-757`：`startActivation({ …, cwd: provisioned.workspacePath })` → 子会话以 worktree 路径创建
  - `src/host/service.ts:2171-2173`：系统提示要求 worker 收尾时 `git add && git commit`（本会话收到的 playbook 同样如此）
- **官方侧证据**
  - `G/dsh-subagent/src/manager.ts:495-500,838-841`：本地子 agent 走 `workingDirectory.set(child, create.cwd)`，即 `cwd` 成为子会话的**记录 cwd**
  - `G/dsh-sandbox-policy/src/index.ts:196-228`：`resolve()` 的 `workspaceRoot = session.header.cwd`（注释明确 “A session cwd is its workspace-write boundary”）
  - `G/dsh-sandbox-local/src/index.ts:340-410`：bwrap/Seatbelt/Windows ACL 只按 `policy.workspaceRoot` 授权，没有 `.git` 例外
  - 官方做法对照：`G/dsh-experimental-worktree/src/index.ts:110-118,300-330,355-378`（checkout 池在仓库内 `.agents/worktrees`；git 经 `ctx.subprocess` + `sandboxPolicy.resolve({session})` 执行；创建后用 `workingDirectory.set` 切目录，**会话 header.cwd 仍是仓库根**）
- **为什么改**：worktree 的 `.git` 是一个指向 `<repo>/.git/worktrees/<name>` 的文件，`git add/commit` 要写父仓库的 `.git` 与对象库。当子会话 `header.cwd = ~/.dsh/swarm-workspaces/.../x` 时，这些都落在 workspace-write 边界之外：在 `workspace-write`（桌面/本机实测策略）下提交很可能被沙箱直接拒绝，worker 的“commit 再报告”流程因此断掉；同时 `share` 与父仓库的相对关系也让 `git worktree prune` 更脆弱。官方把 checkout 放仓库内、且不改变会话 header.cwd，正是为了保住仓库根这个边界。
- **建议改法**（按优先级）：①注入可选 `worktrees` 服务，改用“**worker 在仓库根 spawn → 对 worker agent 调 `ctx.worktrees.create`**”的官方语义（详见 §四 末尾「交叉线索答复」问题 1，注意该形态有首个 turn 的时序约束且 `worktrees` 在默认 profile 上不存在，只能可选接入）；②暂不迁移时，把 base dir 改为仓库内相对池（`.agents/swarm-worktrees`，对齐 `G/dsh-experimental-worktree/src/index.ts:112` 的 `directory` 默认值），并在 spi 上对子 session 调 `ctx.sandboxPolicy.registerWritableRoot(childSession, repoRoot)`（`G/dsh-sandbox-policy/src/index.ts:244-260`，注意注释：Windows 仅文件工具生效）以放开 `.git`；③若都不做，至少把“`share` 需要 danger-full-access”写进 README 与工具描述。
- **工作量**：L　**【已核实（机制链路）】/【未核实（真实沙箱下 commit 被拒的实测）】**——未在子会话里做沙箱提交实验，避免污染本工作区

### P1-5 未复用 `ctx.worktrees`，自建 git 调用缺少官方那套安全与可观测性

- **插件侧证据**：`workspace.ts:10,19,39-45`（`node:child_process` 直跑 `git`，只有 `maxBuffer`，无超时、无 hooks/fsmonitor 关闭、无 filter override、无冲突探测）；`:94-100`（`worktree add -b` 前没有 `check-ref-format`，也没有 `show-ref` 判分支是否已存在）；`:98-99`（`clone --local --no-hardlinks` + `checkout -b` 两步，无 `--no-recurse-submodules`）
- **官方侧证据**：`G/dsh-experimental-worktree/src/index.ts:96-119`（Config：`gitCommand`/`timeoutMs`/`graceMs`/`maxOutputBytes`/`directory`/`namePrefix`）、`:300-333`（`gitArgv`：`-c core.hooksPath=/dev/null -c core.fsmonitor=false`；`runCommand` 经 `ctx.subprocess` + 沙箱策略；`create` 先 `check-ref-format`、`show-ref` 判冲突、`lstat` 判路径占用）、`:334-360`（`filterOverrides` 关掉 clean/smudge/process filter）
- **为什么改**：不是“风格问题”。缺 `hooksPath=/dev/null` 时仓库的 `post-checkout`/`clean` 钩子会在 provision 时执行任意脚本；缺 timeout 时坏仓库能挂住 add；缺 `show-ref` 判重时同名分支会让整批 `add` 失败（见 P2-7 的回滚问题）。这条与 `analysis/audit/host.md:22` 的旧 P1 同源，**0.3.1 仍未修**。
- **建议改法**：抽一个 `gitRunner` 兼容层：能拿到 `ctx.subprocess`/`ctx.sandboxPolicy` 就走沙箱 + 参数硬化（hooks/fsmonitor/filter），拿不到再退回 `execFile`；分支名冲突在 provision 前显式探测并给出可读错误。
- **工作量**：M　**【已核实】**

### P2-7 工作区分配失败没有回滚，会留下空 session 目录

- **插件侧证据**：`workspace.ts:92-95`（先 `mkdir(baseDir/sessionSeg)`，再 `git worktree add`；抛错直接冒泡，没有清理已建目录或半个 worktree）；`workspace.ts:96-100`（`branch` 模式同理）
- **实测旁证**：本机存在空目录 `~/.dsh/swarm-workspaces/session-3dc7/`（`ls -R` 无内容），正是“session 目录建了、worker 目录没成/已删”的残留形态；`cleanupOrphanWorkspaces` 只在被显式调用时才回收（`command.ts:58`）。
- **官方侧证据**：`G/dsh-experimental-worktree/src/index.ts:326-333`（失败时显式声明“Any created checkout and branch are retained”并把原因包进错误，调用方明确知道留下了什么）
- **为什么改**：失败后既不清理也不告知，磁盘上留下无法归因的空壳；用户下次 reconcile 会看到一堆神秘目录。
- **建议改法**：`provisionWorkerWorkspace` 用 `try/catch` 包住 `worktree add`/`clone`，失败时 `rm -rf targetRoot`（尽力）、必要时把 sessionDir 空目录删掉，再抛出带上下文的错误；`service.ts` 的 `add` 批量循环里对已成功的前几个 worker 做部分回滚或明确报告。
- **工作量**：S　**【已核实】**（代码路径 + 本机残留目录）

### P2-8 `workspace.ts` 是公开导出，但自身不校验入参（路径逃逸只在调用方被间接挡住）

- **插件侧证据**：`src/host/index.ts:32`（`export * from './workspace.ts'`）→ `provisionWorkerWorkspace` 成为包 API；`workspace.ts:89`（`join(baseDir, sessionSeg, `${workerName}-${suffix}`)`，`workerName` 未做任何校验，只有 `sessionId` 经 `sanitizeSegment`）
- **为什么现在还没爆**：`service.ts` 的调用链先过 `validateWorkerName`（`src/shared/names.ts:9-28`，`^[a-z0-9][a-z0-9_-]{0,23}$`），所以 `../`、`/`、`\` 都进不来。
- **官方侧证据**：`G/dsh-experimental-worktree/src/index.ts:104-108,242-247`（`relativePath()` 独立拒绝 `\`、`:`、`.`/`..` 段，且 `branch.startsWith('-')` 也拒绝；注释写明“Reject path traversal independently of Git's branch-name grammar”）
- **为什么改**：包对外声明了这个导出，任何第三方/后续重构都可能带着未清洗的名字直接调入；防御性校验应该落在被调用方。
- **建议改法**：`provisionWorkerWorkspace` 开头对 `workerName` 复用一个 `relativePath()` 式校验（拒绝 `..`、分隔符、前导 `-`），并对 `resolve(targetRoot)` 做“必须位于 `baseDir` 之下”的断言。
- **工作量**：S　**【已核实】**

### P2-9 `cleanupWorkerWorkspace` 用 `--force`，安全判断完全依赖调用方

- **插件侧证据**：`workspace.ts:195`（`worktree remove --force`）；`:211`（`branch` 模式直接 `rm -rf` 目录，**不删分支**，与 `git worktree` 语义不一致）
- **官方侧证据**：`G/dsh-experimental-worktree/src/index.ts:209-215`（移除但不 force、不删分支，且必须先过 inspection/admission）
- **为什么改**：当前 `service.ts` 的 kill 路径确实先检查（`:1541-1553`），但 `workspace.ts` 作为公开 API 时，“force 删除”是默认行为；`branch` 模式删除目录后分支仍在 clone 里、随目录一起消失，用户拿不回分支引用。
- **建议改法**：`cleanupWorkerWorkspace` 增加 `{ force?: boolean }`，非 force 时先自检 dirty/unmerged 并返回结构化原因；`branch` 模式删除前导出分支引用（`git bundle`/记录 commit 到 board 或日志）。
- **工作量**：M　**【已核实】**

### 交叉线索答复（board #5 / @host-core P1-7）：`ctx.worktrees.create` 会不会切走调用方目录？

> 这两问属于 `src/host/workspace.ts` 范围，故由本报告回答；结论**不是**“归 host-core”，因为答案决定的是 `workspace.ts` 的替换路径怎么写。

**问题 1：`ctx.worktrees.create(agent, {name, from}, signal, onPhase)` 是否把调用方 working directory 切到新 worktree？——会，而且这是它的设计目的。**

- `G/dsh-experimental-worktree/src/index.ts:163-173`（`create` 的 JSDoc）：“Create a fresh branch and checkout at a pinned local revision, **then enter it** … The new checkout becomes current only after Git setup succeeds.”
- `G/dsh-experimental-worktree/src/index.ts:280`：`const canonicalPath = await this.ctx.workingDirectory.set(agent, path, signal)`——`create` 的最后一步就是对**传入的 agent** 调 `workingDirectory.set`。
- `G/dsh-working-directory/src/index.ts:186-199`（`set`）：“Change one Session's directory…”，实现是追加持久化 `working-directory/change` 并提交；`G/dsh-working-directory/src/index.ts:105`（投影 `init: header => header.cwd ?? null`）说明 `header.cwd` 不变、当前目录由事件折叠。
- 对比 `restore`：`G/dsh-experimental-worktree/src/index.ts:176-183` 明确写“**The calling Session's working directory does not change.**”，且 `restoreCheckout`（`:340-370`）确实没有 `workingDirectory.set`。

**对替换路径的含义（重要，且与 P1-4 的修法正好咬合）**：

1. 现在的模型是“coordinator 留在主目录、worker 用 `share`”，所以**绝不能用 `create(coordinatorAgent, …)`**——那会把 coordinator 自己的 cwd 挪进 worktree，board/代码检索/相对路径全部错位。
2. 正确形态是 `agent` 传 **worker**：先 `startActivation({ …, cwd: repoRoot })` 让子会话在**仓库根**落地，再 `ctx.agents.get(activation.childId)` 拿到 worker agent，调 `ctx.worktrees.create(workerAgent, { name })`。这样：worker 进入 worktree（`workingDirectory` 变了），而它的 `header.cwd` 仍是仓库根 ⇒ `sandbox-policy` 的 workspace-write 边界仍是仓库根（`G/dsh-sandbox-policy/src/index.ts:196-228`）⇒ `.git`/对象库可写，**同时修掉 P1-4 的越界问题**。
3. 该形态有一个**顺序约束**：`create` 必须在 worker 的第一个 turn 真正动手之前完成，否则 worker 会先按仓库根干活。可行做法是给 `startActivation` 的初始 prompt 只放“等指令”占位、`create` 成功后再 `sendMessage` 下任务；这一点的时序安全性**【未核实】**（未做真机并发实验），需要作者确认或加一次 `swarm_wait` 风格的握手。
4. 可用性前提：`ctx.worktrees` 只在 profile 显式挂 `dsh-experimental-worktree` 时才存在（`G/dsh-experimental-tool-worktree/cordis.patch.yml:1-6`、`G/dsh-experimental-forge-bundle/cordis.patch.yml:1-6`），且该包在 `R/packages.md:228` 归 “experimental”。**本机 desktop profile 的 bundle 列表里没有它**（`~/.dsh/profiles/desktop/package.json` 的 `dsh.profile.bundles` 无 worktree 相关项）⇒ 当前运行时 `ctx.worktrees` 不存在。所以只能 `ctx.inject(['worktrees'], …)` 可选接入 + 保留自建实现兜底，不能硬依赖。

**问题 2：自研版与官方归档联动清理差在哪？——“静默删脏”与“永久残留”两种风险都存在，且方向相反。**

| 维度 | 官方（`G/dsh-experimental-worktree/src/{removal,archive}.ts`） | 插件（`src/host/workspace.ts`） |
|---|---|---|
| 触发 | 归档事件 `workspace/session-archived` 自动回收（`archive.ts:86`），并有 `retainOnArchive` 开关（`archive.ts:31-32,119`） | 只有显式 `/swarm cleanup` 或 `kill`（`service.ts:1633-1647`、`command.ts:58`），**无归档联动、无保留开关** |
| 是否仍被引用 | 逐个检查未归档 Session（含 subagent 祖先链）才回收（`archive.ts:185-208,239-246`） | “活跃集”= 状态里非 killed 成员的 `workspacePath`（`service.ts:1636-1642`）；killed/未记录的目录一律视为孤儿 |
| 脏/未跟踪判定 | `inspectRemoval` 要求 `git status --porcelain=v1 -z --untracked-files=all --ignore-submodules=none` **完全为空**才删（`removal.ts:113-142`） | 清扫路径**完全不检查**（`workspace.ts:249-266`）；`cleanupWorkerWorkspace` 也只被 kill 路径外部保护（`service.ts:1541-1553`），自身默认 `--force`（`workspace.ts:195`） |
| 注册/锁/分离头/submodule | 必须存在 `branch refs/heads/<b>` 注册、非 `locked`/`prunable`/`detached`、`HEAD` 指向该分支，且 admin 目录无 submodule（`removal.ts:113-142`） | 无任何注册检查；`findGitRepoRoot` 失败时直接 `rm -rf`（`workspace.ts:192,202`） |
| 删除方式 | 非 force 的 `git worktree remove --`，**分支永不删除**（`removal.ts:96-101`） | `git worktree remove --force` + `rm -rf` 兜底（`workspace.ts:195,202`） |
| `branch`（独立 clone）模式 | 不适用（官方只有 worktree 池） | `rm -rf` 整个 clone ⇒ **分支引用与对象随 `.git` 一起消失，代码不可恢复**（`workspace.ts:209-212`） |
| 失败处理 | 保留 checkout、记录 `retained` 并 warn（`archive.ts:151-158`） | 失败项收集为 `failed` 列表，但 `rm -rf` 失败后不重试、不告警到 board |

- **“脏工作区被静默删”**：真实存在。①`/swarm cleanup` 清扫（P0-2）；②`branch` 模式任何一次 `cleanupWorkerWorkspace` 都是 `rm -rf` 掉整个独立仓库，没有分支可救（`workspace.ts:211`）。
- **“永久残留”**：同样真实。①没有归档联动，会话归档后 worktree 不会被回收；②`share` 模式删 checkout 但**从不删分支**，父仓库会持续累积 `swarm/<sess>/<worker>-xxxx` 分支（与官方策略相同，但插件没有任何说明/清单）；③失败或中断留下的空 session 目录没人收（本机 `~/.dsh/swarm-workspaces/session-3dc7/` 为空目录即实证，见 P2-7）。
- **结论（供 coordinator 决策）**：`workspace.ts` 的替换不该是“换成 `ctx.worktrees.create`”这一句口号，而是三步：**①先修沙箱边界**（P1-4，池在仓库内 + `registerWritableRoot`，或改成“仓库根 spawn + 对 worker agent 调官方 create”）；**②把安全门禁抽成共用函数**（P0-2/P2-9：非 force 删除必须过 `inspectRemoval` 等价检查，`branch` 模式删除前 `git bundle`/记录 commit）；**③可选接入 `ctx.worktrees`**（存在则用其 create + 归档回收，缺失则用 ② 的自建实现），并补一条 `retainOnArchive` 等价配置。

---

## 五、配置

### P1-6 没有 `export const Config`，行配置不受校验；`cordis.patch.yml` 里的 `autoOpenBoard` 是死键

- **插件侧证据**
  - `src/host/index.ts:18-45`：只有 `name`、`inject`、`apply`，**没有 `Config` 导出**
  - `cordis.patch.yml:1-7`：`maxLiveWorkers: 10`、`autoOpenBoard: true`、`enableWorkspaces: true`
  - `src/shared/types.ts:158-171`：`SwarmPluginConfig` 共 6 个字段，**没有 `autoOpenBoard`**；全仓 `grep -rn autoOpenBoard src tests lib docs README.md` 无任何命中
  - `src/host/service.ts:198-207`：默认值在构造函数里用 `??` 手写一遍（`maxLiveWorkers ?? 10`、`maxBoardPosts ?? 300`…），与类型注释里的默认值重复维护
- **官方侧证据**：`R/host-plugin.md:62-65`（Host 插件三种导出形态之一含 “`export const Config`”，且“A plugin that declares `Config` validates the row's `config` at activation；before writing an installed plugin's `config`, read its schema from `Config.listConfigs`”）；官方范例 `G/dsh-sandbox-policy/src/index.ts:131-170`（schemastery `z.object({... .default(...)})` + 构造期 `Config(config)` 归一化）
- **为什么改**：①`autoOpenBoard` 静默无效，用户按 patch 以为能关掉“自动打开看板”，实际没有任何代码读它；②没有 schema 就没有激活期校验：`maxLiveWorkers: 0`、`"10"`、`maxBoardPosts: -5` 都不会报错（代码里的 `Math.max` 只是静默夹逼）；③`Config.listConfigs`、插件设置页表单、`cordis_inspect_query` 都拿不到字段描述；④默认值散落在两处，改一处就会不一致。
- **建议改法**：在 `index.ts` 导出 `Config`（`@deepseek-ai/schemastery` 的 `z.object`，字段带 `.default()` 与 `.min/.max`，`maxLiveWorkers` 上限对齐宿主容量见 P1-7），构造函数改用归一化后的 config；删掉 `autoOpenBoard` 或在 client 侧实现它（`src/client` 归 client 负责，需与其对齐）；`cordis.patch.yml` 只保留 schema 中真实存在的键。
- **工作量**：M　**【已核实】**

### P1-7 硬编码 `maxDepth: 4` 绕过宿主深度策略；`maxLiveWorkers` 默认 10 超过官方并发默认 8

- **插件侧证据**
  - `src/host/service.ts:763`、`:1327`：两处 `startActivation({ …, maxDepth: 4 })`
  - `src/host/service.ts:198`：`Math.max(1, config.maxLiveWorkers ?? 10)`（无上界）
  - `cordis.patch.yml:4`（`maxLiveWorkers: 10`）、`README.md:7`（“最多 10 个 worker”）
- **官方侧证据**：`G/dsh-subagent/src/index.ts:185-196`（`Config.maxActiveSubagents` 默认 **8**、`maxDepth` 默认 **1**，且都是 `volatile`，即用户在 Settings 里可改）；`G/dsh-subagent/src/index.ts:239-243`（`resolveMaxDepth`：工具显式传了 limit 就优先于用户设置）
- **为什么改**：用户把“Subagent 并行容量”设成 2、深度设成 1，swarm 仍然可以开 10 个 worker，且每个 worker 被授予 4 层下钻权限——这是越过宿主安全/资源策略的硬编码。反过来，容量只有 8 时开第 9 个 worker 会撞官方容量拒绝，错误信息对用户不友好（`subagent/delivery-unavailable` 一类的传播由 host-core 侧负责，但根因在这里的默认值）。`docs/PLUGIN_DEVELOPMENT.md:70` 自己写着“并发上限、深度限制…应遵循宿主约束，不绕过安全策略”。
- **建议改法**：①`maxDepth` 改为不传（让 `subagents` 用自己的默认/用户设置），确实需要时读宿主配置再 `min()`；②`maxLiveWorkers` 默认降到与 `maxActiveSubagents` 一致的量级（并保留给 coordinator 留出的余量），schema 用 `.max()` 夹到安全值；③`add` 容量不足时把官方错误翻译成“当前并发容量 N，已用 M，请先 kill 或调高 Settings → Subagent 容量”。
- **工作量**：M　**【已核实】**（两侧源码；未做真实容量耗尽实验）

### P2-10 `enableWorkspaces: false` 的降级路径存在，但工具 schema 与提示词没有随配置变化

- **插件侧证据**：`src/host/service.ts:658-661`（`add` 时抛 “Workspace mode "x" is disabled by plugin configuration.”）、`:1256`（`replace` 静默降级到 `inherit`）；但 `src/host/tools.ts:118-121`（`workspace` 参数 enum 仍是三种模式，描述仍写 “isolated git worktree/clone”）、`tools.ts:75`（工具描述同）
- **为什么改**：配置关掉后，模型仍会按描述去用 `share`，每次都被拒；`replace` 又会静默变成 `inherit`（行为不一致，用户不知道工作区没了）。
- **建议改法**：`ctx.tools.register` 时按当前 config 生成参数描述（禁用时 enum 只留 `inherit` 并写明原因）；`replace` 的降级要么报错、要么在返回 view 里显式标注 `workspaceMode` 变化。
- **工作量**：S　**【已核实】**

---

## 六、构建 / CI / 测试覆盖

### P1-8 `routes.ts`（230 行）与 `command.ts`（112 行）没有任何测试

- **插件侧证据**：`tests/` 共 8 个文件（`wc -l`：service 1006、workspace 195、store 139、names 94、client-styles 95、repair-script 85、client-bundle 83、session-log-safety 39），`grep -rn "registerSwarmRoutes\|registerSwarmCommand" tests` **无命中**
- **官方侧证据**：`docs/PLUGIN_DEVELOPMENT.md:106-109` 自定“三类核心防护测试”，但实际只覆盖了存储、会话日志安全、client bundle 契约，路由与命令两个入口完全空缺
- **为什么改**：`routes.ts` 是全部 8 个用户动作的唯一入口（含 `kill/force` 这类破坏性动作），`command.ts` 是 `/swarm` 的唯一实现；两者的参数校验、错误码、卸载清理目前只能靠手测。P1-3（附件静默丢弃）就是零测试下必然漏掉的类型。
- **建议改法**：新增 `tests/routes.test.ts`：mock `ctx.inject(['connection'])` + 记录 `fetch.register` 的 route 描述符，断言 3 条路径/方法、`sessionId` 缺失→400、未加载会话→404、未知 action→400、`kill` 三选一校验、effect disposer 被调用；新增 `tests/command.test.ts`：mock `commands.register`，断言 5 个分支的文案/`kind`、附件拒绝（修完 P1-3 后）、`recordInput:false`。
- **工作量**：M　**【已核实】**

### P2-11 CI 单平台、口令与文档不一致；“打包冒烟”并不是真正的冒烟

- **插件侧证据**
  - `.github/workflows/ci.yml:16`（只有 `ubuntu-latest`）、`:40`（`npm pack --dry-run`）
  - `docs/PLUGIN_DEVELOPMENT.md:103`（要求 `pnpm run pack:tgz`）、`:97`（声称“与 ci.yml 保持一致”）
  - `.github/workflows/release.yml:60-70`（release 也只在 ubuntu 跑 typecheck/build/test，未验证已发布 tarball 的可安装性）
  - `package.json:23-28`（`main`/`exports` 指向 `lib/`）
- **官方侧证据**：无直接官方约束；工程面上，`G/dsh-plugin-manager/src/operations.ts:193-206` 表明“安装后判定”是真实链路，值得在 CI 里冒烟一次
- **为什么改**：插件重度依赖 `git` 与路径分隔（`workspace.ts:15,56-58,240-241` 用 `sep`/`relative`），Windows/macOS 的行为无法由 ubuntu 覆盖；CI 的“Verify tarball packaging”只跑 `--dry-run`，既没安装也没加载。
- **建议改法**：matrix 加 `macos-latest`（项目主用户平台）；把 `pack:tgz` 结果解包后 `import('lib/index.js')` + 断言 `name/inject/apply` + client bundle 契约（现在 `tests/client-bundle.test.ts` 已经能做，只需指向解包目录）；文档与 workflow 用同一条命令。
- **工作量**：M　**【已核实】**（文件内容）；`pnpm version: 12` 与运行时自带 11.28.5 的差异 **【未核实】**（未查询 registry）

### P2-12 `docs/PLUGIN_DEVELOPMENT.md` 的打包白名单已与官方要求脱节

- **插件侧证据**：`docs/PLUGIN_DEVELOPMENT.md:24`（白名单“仅包含运行时必需文件：`lib/*`、`cordis.patch.yml`、`README.md`”）——直接排除了 locale/icon/`docs/`，与 P2-1 的需求相反；`:28`（peer 依赖建议）与 `package.json:62-68`（`zod` 标 optional 但 `src/host/state.ts:13` 是真实运行时 import，走 esbuild external，见 `build.mjs:23-27`）
- **官方侧证据**：`R/host-plugin.md:33-50`、`R/plugin-details.md:21`
- **为什么改**：仓库自己的开发规范会把下一轮维护者推向“不写 locale/icon”的结论，与官方安装/展示契约冲突；`zod` 的 optional peer 也需要说明“宿主已提供，故只需声明”。
- **建议改法**：更新 §1.1 白名单与新增一节“bundle 展示资源（locale/icon/DETAIL）”；`zod` 一节补一句“由 DSH 运行时解析，故 external + optional peer”。
- **工作量**：S　**【已核实】**

### P2-13 客户端 `dsh.client.inject` 含疑似未使用的一条依赖边

- **插件侧证据**：`package.json:45-52`（`inject: [conversation, sidebar-right, session]`）；`src/client/index.tsx:17-37`（客户端只 `inject(['slots'])`，随后可选 `sidebarRightTabs`/`sidebarRight`/`shortcuts`，**没有任何 `session` 服务**）
- **官方侧证据**：`G/dsh-client-modules/src/client/manifest.ts:56-66`（`inject` 是“package-name dependency edges used for factory arrival and plugin composition”，会参与 boot 图排序）；`G/dsh-package-manifest/src/types.ts:90-92`（“Informational package-name dependencies, not Cordis service injection”）
- **为什么改**：多一条边就多一次 factory 到达等待与组合排序约束；若真无用，应删。若 `conversation.view` 的 `sessionId` prop 其实由 `dsh-client-ui-session` 提供，则应保留并补注释。
- **建议改法**：确认后删掉 `@deepseek-ai/dsh-client-ui-session`，或在 `package.json` 附近注释其必要性。
- **工作量**：S　**【未核实】**（需要在运行中的页面里确认 slot 归属；`Slots.listSubTree` 检查本次未做）

---

## 七、README 逐条核对（准确性）

| README 位置 | 声明 | 0.3.1 实际 | 结论 |
|---|---|---|---|
| `:3` | 兼容 `0.2.2-rc.x` 与 `0.2.3-alpha.x` | 只在 0.2.2-rc.5 上取证；`engines.dsh` 却是 `>=0.2.0-0 <0.4.0` | **过期/未验证**（见 P2-2） |
| `:7,9` | coordinator + 最多 10 个 worker；工具集 `swarm/swarm_post/swarm_read/swarm_wait` | 4 个工具确实注册（`tools.ts:509-512`）；10 超官方并发默认 8 | **不实**（见 P1-7） |
| `:13-16` | 三种 workspace 模式；`share` 在 `~/.dsh/swarm-workspaces/` 建 worktree；`branch` 是 `git clone --local` | 与 `workspace.ts:60-109` 一致 | **准确** |
| `:15` | “父工作区未提交改动不会带过去” | worktree 从 `HEAD` 建，正确 | **准确** |
| `:17-19` | 两个标签页 + `⌘⇧M` + `/api/swarm.state`/`.messages` 增量轮询 | client 注册 `conversation.view`、`sidebar.right.pane.tab(.title)`、shortcut `primary+shift+KeyM`（`src/client/index.tsx:58-125`）；路由 3 条（`routes.ts:13-15`） | **准确**（“Desktop 走 `dsh-app://app/` IPC”这一说法见下条） |
| `:18` 对应 `routes.ts:2-3` 注释 | “在 Desktop（`dsh-app://app/` IPC）与 `dsh web` 上一致工作” | 客户端用相对路径 `fetch('/api/...')`（`api.ts:66,88,110`），当前桌面 GUI 实际以 `http://127.0.0.1:<port>` 提供页面；`dsh-app://app/` 在该安装里确实作为页面源存在（`G/dsh-client-ui-plugin-market/README.md:46` 提到），但没有代码级证据表明 `/api` 在该源下被转发到同一 `webServer`/Connection 载体 | **未核实**（建议改成“由 Connection 载体统一处理，Desktop/Web 同源”这类可证表述） |
| `:19` | `/swarm [status \| title <名称> \| cleanup \| <目标任务>]` | 与 `command.ts:21-110` 一致，但 `cleanup` 会强制删数据 | **准确但不完整**（见 P0-2） |
| `:23-28` | 状态存 `ctx.storageDomain`（域 `dsh_plugin_swarm`）；卸载不自动清理，删 `~/.dsh/storages/dsh_plugin_swarm/`；无 storageDomain 时降级内存 + 一次警告 | `store.ts:43-51`（域+表）、`:69-71`（警告，测试 stderr 已复现）；本机实测目录正是 `~/.dsh/storages/dsh_plugin_swarm/states/session-*.json` | **准确**（唯一瑕疵：路径只说 `~/.dsh`，实际跟随 `DSH_HOME`，`dsh-base/cordis.patch.yml:185` 写死为 `dshHomePath('storages')`） |
| `:26` | fork 从空看板开始 | 未做 fork 实测 | **未核实** |
| `:29` | 0.1.x 会话需先用 `scripts/repair-session-swarm-events.mjs` 修复 | 脚本没进包 | **不实**（见 P0-1） |
| `:33` | CLI 拒绝 `--profile desktop` | 未执行 `dsh --profile desktop`（会尝试启动桌面 profile） | **未核实** |
| `:38-51` | 桌面 UI 安装：`github:` / Release `.tgz` / 本地绝对路径 | `github:` 简写受支持（`G/dsh-plugin-manager/src/github-connection.ts:43,62` 的 `github:`→`https://` 归一化）；`.tgz`/路径 spec 也受支持（`operations.ts:176-183`） | **准确**（补充：git/tarball 安装**跳过**安装前兼容检查，见 `operations.ts:172-183`，建议 README 提醒优先用 `#v0.3.1` 锁版本） |
| `:56,61` | `dsh plugin --profile web add …` / `remove` | 未逐字执行（会改 profile） | **未核实** |
| `:71-78` | `pnpm run typecheck/build/test/pack:tgz` | 本次 `typecheck` 与 `test` 已实测通过；`build` 按要求未跑 | **部分实测** |

---

## 八、与 v0.1.2 历史审计的关系

| 旧审计条目（`analysis/audit/host.md`） | 0.3.1 状态 | 本报告处理 |
|---|---|---|
| 第 1 条：`swarm/*` 写入 Session 日志（P0） | **已修复**：`store.ts` 改用 `ctx.storageDomain`，`service.ts` 不再 `session.append`（`tests/session-log-safety.test.ts` 守护） | 不再重复；仅保留 P0-1（修复脚本打包） |
| 第 5 条前半：`workspace.ts` 自建 git、绕过 `ctx.worktrees`（P1） | **仍存在** | 本报告 P1-4 / P1-5 / P2-9 升级为“沙箱边界 + 安全/可观测性”的具体缺口 |
| 第 5 条后半：`connection.fetch.register` 未包 `ctx.effect`（P1） | **已修复**：`routes.ts:42-228` 全部 `connCtx.effect` | 明确标注“不要再按旧结论改”，避免下游误改 |
| 第 6 条 `:335` 断言 `commands.register()` 由调用方 fiber 拥有 | **结论正确**，但当时只给了行为结论；本次补上机制证据（cordis 追踪代理） | 见“正向确认” |
| 第 6 条其他（工具 `environment` 字段、投影约定等） | 属 host-core 范围 | 不覆盖 |

---

## 九、验证与限制

**已执行**

```text
node /…/pnpm/bin/pnpm.mjs run typecheck   → tsc --noEmit，EXIT=0
node node_modules/vitest/vitest.mjs run   → 8 files / 38 tests 全绿
```

- 测试运行使用了 Homebrew `node v26.4.0`：DSH 运行时自带的签名 node（TeamID `NAN929V4UM`，hardened runtime）无法 dlopen 从 registry 取回的 `@rollup/rollup-darwin-arm64`（TeamID 不同），属环境签名限制，不是仓库缺陷；已在报告中注明，便于复现者换 node。
- 为跑测试期间 pnpm 因 store 不匹配清理并重建了 `node_modules`（gitignored），并在工作区生成过 `.pnpm-store/`；**已删除**，`git status --short` 最终只体现本报告一个新增文件。
- **未执行**：`pnpm run build`（任务明确禁止）、`dsh plugin …` 任何改 profile 的操作、真实沙箱子会话的 `git commit` 实验（会污染工作区）、浏览器端 UI 验证。
- **因此仍属“未核实”**：P1-4 的沙箱实测结论、P2-2 的 0.2.0/0.2.1 API 差异、P2-13 的 slot 归属、README 表中标 `未核实` 的四行（fork 语义、`--profile desktop` 拒绝、CLI 安装命令逐字、Desktop `dsh-app://` 的 `/api` 转发）。
