# DeepSeek Harness (DSH) 插件开发与版本演进规范

本规范适用于 `dsh-plugin-swarm` 及同系列 DeepSeek Harness（DSH）第三方插件的开发、测试、打包与版本发布，结合 Cordis 运行时契约、DSH Desktop/WebUI 客户端加载机制与本仓库实际审计经验制定。

---

## 1. 命名与目录结构规范

### 1.1 包命名与 `package.json` 元信息

- **包名**：统一采用 `dsh-plugin-<name>`（或带 scope 的 `@org/dsh-plugin-<name>`），全小写、连字符分隔。
- **关键词**：`keywords` 建议包含 `dsh-plugin`、`deepseek-harness`、`cordis`。
- **模块导出**：统一使用 ESM（`"type": "module"`），通过 `exports` 明确暴露入口：
  ```json
  {
    "main": "lib/index.js",
    "exports": {
      ".": "./lib/index.js",
      "./client": "./lib/client.js",
      "./package.json": "./package.json"
    }
  }
  ```
- **发布白名单（`files`）**：仅包含运行时必需文件（`lib/index.js`、`lib/index.js.map`、`lib/client.js`、`lib/client.js.map`、`cordis.patch.yml`、`README.md`），避免将测试、分析文档或临时文件打进 `.tgz`。
- **DSH 扩展字段**：
  - `dsh.bundle.patch`：指向默认挂载配置文件（如 `./cordis.patch.yml`）。
  - `dsh.client`：声明客户端平台（`platform: "web"`）及依赖注入的前端包列表（`inject`）。
- **Peer 依赖**：将 `react`、`zod` 等宿主共享依赖声明在 `peerDependencies`，并在 `peerDependenciesMeta` 中标记 `"optional": true`，避免安装 `.tgz` 时触发不必要的 peer 冲突。

### 1.2 推荐目录结构

```text
dsh-plugin-<name>/
├── src/
│   ├── host/        # Node 侧 Cordis 插件（服务、工具、命令、路由、存储）
│   ├── client/      # 浏览器/Desktop 侧 UI 插件（Slots、组件、样式）
│   └── shared/      # Host/Client 共享的类型、命名校验、常量
├── lib/             # 构建产物（index.js / client.js 及 sourcemap）
├── tests/           # 单元测试、打包契约测试、会话安全测试
├── scripts/         # 数据迁移、存量修复等运维脚本
├── docs/            # 开发规范与设计文档
├── cordis.patch.yml # 默认插件挂载与初始配置
├── build.mjs        # esbuild 双端构建脚本
└── package.json
```

---

## 2. Host 侧开发规范（Cordis Runtime）

### 2.1 服务注入与降级
- 顶层 `export const inject = [...]` **仅放强依赖服务**（缺失时插件无法正常工作）。
- 可选服务（如 `commands`、`connection`、`storageDomain`、`llm`、`workingDirectory` 等）必须通过 `ctx.inject(['svc'], cb)` 或 `ctx.get('svc')` 按需挂载并做好降级，禁止把可选服务放进顶层 `inject` 导致整个插件静默不启动。

### 2.2 数据持久化红线（P0）
- **严禁通过 `session.append()` 写入自定义事件类型**（例如 `swarm/*`）。DSH 持久化层在加载存档会话时会校验所有事件，遇到「未知且未标记 `ignorable: true`」的事件会直接拒绝打开整个会话，且 fork 会将坏事件扩散到子会话。
- **禁止调用仅供官方 `packages/experimental/` 使用的内部记录接口**（如 `appendPluginRecord`）。
- 插件自有持久化状态统一使用 **`ctx.storageDomain`**（按插件独立命名域，如 `dsh_plugin_swarm`）；当运行环境缺少 `storageDomain` 时降级为进程内状态，并在 Host 控制台输出一次警告。
- 必须在 `README.md` 中说明：
  1. 数据持久化位置与卸载后的手动清理路径；
  2. 会话 `fork` 时插件状态是否继承；
  3. 若存在历史版本遗留数据，需说明迁移或修复方式。

### 2.3 生命周期与副作用管理
- 路由注册（`ctx.connection.fetch.register`）、事件监听、定时器、子进程等副作用**必须**通过 `ctx.effect(() => { ...; return () => dispose() })` 注册清理函数。
- 确保插件停用、卸载或热重载后无路由/监听残留，避免重新启用时报 `already registered` 或内存泄漏。

### 2.4 复用官方能力与策略边界
- 优先复用 DSH 官方服务（`ctx.subagents`、`ctx.agentTeams`、`ctx.worktrees`、`ctx.commands`、`ctx.sessionProjections` 等），避免平行造轮子。
- 命名规则、并发上限、深度限制、模型选择策略应遵循宿主约束，不绕过安全策略。
- 对不同 DSH 版本间可能存在差异的方法做运行时特性探测（feature detection），缺失时走兼容分支或返回明确错误信息。

---

## 3. Client 侧开发规范（Desktop / WebUI）

### 3.1 ModuleLoader 打包契约
- 参照 [`build.mjs`](../build.mjs)，`lib/client.js` 必须输出 CJS 格式，并包裹在 `window.__ModuleLoader__.load({ id, factory })` 工厂闭包中。
- 所有平台模块（`react`、`react/jsx-runtime`、`react-dom`、`react-dom/client`、`@deepseek-ai/*`、`zod`）必须设为 `external`，严禁将 React 重复打包进插件产物。

### 3.2 Slot 注册与 UI 基础设施
- 只向目标 DSH 版本真实存在的 Slot 注册（如 `conversation.view`、`sidebar.right.pane.tab` 等），避免静默空转。
- Keyed Slot 使用插件包名或带插件前缀的唯一 ID 作为 `key`，避免与其他插件冲突。
- 快捷键等非核心 UI 能力通过 `ctx.inject(['shortcuts'], ...)` 可选注册。
- 样式优先使用 DSH 官方 Theme CSS 变量（`--dsw-alias-*`），禁止硬编码主题色或引用不存在的 CSS 变量；动态挂载的 `<style>` 标签必须由 `ctx.effect` 托管并在卸载时移除。
- 面向用户的多语言文案建议接入 `ctx.locale.register`。

### 3.3 前后端状态同步
- 优先复用官方投影推送（`useProjection`）或命令通道（`ctx.remote.commands.execute`）。
- 若使用自定义 HTTP 路由，应实现增量拉取（`etag` / `since` 游标）与历史分页，避免全量高频轮询。

---

## 4. 构建、测试与提交规范

### 4.1 本地必过检查命令
每次提交 PR 或发版前必须通过以下全部检查（与 [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) 保持一致）：

```bash
pnpm run typecheck   # TypeScript 类型检查
pnpm run build       # 构建 lib/index.js 与 lib/client.js
pnpm test            # 运行全部测试
pnpm run pack:tgz    # 校验 npm/pnpm tarball 打包产物
```

### 4.2 三类核心防护测试
1. **业务与存储测试**：覆盖核心状态机、边界条件及 `storageDomain` 持久化读写。
2. **会话日志安全测试**：断言插件不会向 `session.append` 写入非法自定义事件（参照 [`tests/session-log-safety.test.ts`](../tests/session-log-safety.test.ts)）。
3. **Client Bundle 契约测试**：校验 `lib/client.js` 的 `window.__ModuleLoader__.load` 包装、`external` 依赖、合法 Slot 白名单及样式 token 合规性（参照 [`tests/client-bundle.test.ts`](../tests/client-bundle.test.ts)）。

### 4.3 Commit Message 规范（Conventional Commits）
格式：`<type>(<scope>): <subject>`

| Type | 说明 |
|---|---|
| `feat` | 新增功能 |
| `fix` | 修复缺陷 |
| `refactor` | 代码重构（不改变外部行为） |
| `perf` | 性能优化 |
| `docs` | 文档更新 |
| `test` | 新增或修改测试 |
| `build` | 构建脚本或打包配置变更 |
| `ci` | CI/CD 工作流变更 |
| `chore` | 发版、依赖维护等杂项 |

- **破坏性变更**：在 `type` 后追加 `!`（如 `feat(storage)!: migrate board state from session log to storageDomain`），并在 commit 正文末尾写明 `BREAKING CHANGE:` 及迁移指引。

---

## 5. 版本号演进规范

遵循 **Semantic Versioning 2.0.0（`MAJOR.MINOR.PATCH`）**，并结合 `0.x` 孵化期特点、DSH 宿主版本及持久化 Schema 制定演进规则。

### 5.1 孵化期版本规则（`0.x.y`）

在 `1.0.0` 正式稳定前，保持“可预期的快速迭代”语义：

| 变更级别 | 版本变化示例 | 适用场景 |
|---|---|---|
| **PATCH（补丁）** | `0.1.2 → 0.1.3` | Bug 修复、UI 样式/交互修正、可选服务兼容修补、文档更新；**无破坏性变更** |
| **MINOR（次版本）** | `0.1.x → 0.2.0` | 新增重要能力（新工具、新 UI 面板、新配置项），**或破坏性变更**（存储介质切换、删除旧路由/旧 Slot、配置项不兼容变更、提高 `engines.dsh` 最低版本） |

> **硬规则**：在 `0.x` 阶段，只要涉及**数据存储迁移、不兼容配置变更或移除公开接口**，必须升级 **MINOR**（例如从 Session 事件迁移到 `ctx.storageDomain` 的版本应发布 `0.2.0` 而非 `0.1.3`）。

### 5.2 稳定期版本规则（`>= 1.0.0`）

当工具契约、配置 schema、存储格式与 DSH 宿主接口趋于稳定后发布 `1.0.0`，此后严格遵守：
- **PATCH（`1.0.x`）**：完全向后兼容的缺陷修复与内部优化。
- **MINOR（`1.x.0`）**：向后兼容的新功能、新增可选参数/配置项、新增 UI 入口。
- **MAJOR（`x.0.0`）**：不兼容变更——重命名或移除工具/必填参数、移除旧配置项、不兼容的存储格式变更、放弃旧版 DSH 兼容。

### 5.3 预发布版本（Pre-release）

用于大改动灰度验证或提前适配 DSH `alpha`/`rc` 版本：
- `x.y.z-alpha.N`：内部联调与早期实验，允许频繁破坏性调整；
- `x.y.z-beta.N`：功能基本冻结，开放测试反馈；
- `x.y.z-rc.N`：发布候选，仅修复阻断性问题。
- 若同步发布到 npm，预发布版必须指定 dist-tag（如 `--tag next` / `--tag rc`），禁止覆盖 `latest`。

### 5.4 与宿主 DSH 的兼容区间（`engines.dsh`）

- 在 [`package.json`](../package.json) 中显式声明宿主与 Node 兼容范围：
  ```json
  "engines": {
    "dsh": ">=0.2.0-0 <0.4.0",
    "node": ">=20.0.0"
  }
  ```
- **预发布下界注意**：DSH 存在 `0.2.2-rc.x`、`0.2.3-alpha.x` 等预发布版本，区间下界需带 `-0`（如 `>=0.2.0-0`），否则 SemVer 解析器会将 `0.2.2-rc.5` 判定为不满足 `>=0.2.2`。
- 宿主 API 演进时优先通过运行时探测保持向后兼容；无法兼容时同步收紧 `engines.dsh`，按规则升级 MINOR（`0.x`）或 MAJOR（`>= 1.0`），并在 Release Notes 中标明最低 DSH 版本要求。

### 5.5 持久化数据 Schema 演进

- 写入 `ctx.storageDomain` 或本地文件的持久化结构**必须**包含显式版本字段（如 `schemaVersion: 1`）。
- **向后兼容变更**：新增字段统一提供默认值，读取旧数据时自动补齐，无需递增 `schemaVersion`。
- **破坏性结构变更**：递增 `schemaVersion` 并提供幂等的升级函数（`v1 → v2`）；若涉及插件内无法自动恢复的历史数据（例如旧版写入 Session 日志的事件），必须提供独立运维修复脚本（如 [`scripts/repair-session-swarm-events.mjs`](../scripts/repair-session-swarm-events.mjs)），并在 Release Notes 中醒目说明执行步骤。

---

## 6. 标准发布流程（Release Checklist）

结合本仓库自动化发布流 [`.github/workflows/release.yml`](../.github/workflows/release.yml)：

1. **全量自检**：在 `main` 分支确认工作区干净，并执行：
   ```bash
   pnpm run typecheck && pnpm run build && pnpm test && pnpm run pack:tgz
   ```
2. **同步版本号与文档**：
   - 更新 `package.json` 的 `version`；
   - 更新 `README.md` 中的安装链接（GitHub Release `.tgz` 与 `github:<owner>/<repo>#vX.Y.Z`）；
   - 若支持 `github:` 零编译安装，确保 `lib/` 已按最新代码重新构建并一并提交；
   - 记录本版本变更说明（含 Breaking Changes 与迁移步骤）。
3. **提交并打 Annotated Tag**：
   ```bash
   git commit -am "chore(release): v0.2.0"
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin main --follow-tags
   ```
4. **自动发布**：推送 `v*.*.*` 标签后，GitHub Actions 自动执行类型检查、构建、测试、打包 `.tgz`、生成 `SHA256SUMS` 并发布 GitHub Release（若已配置 `NPM_TOKEN` 或 `ENABLE_NPM_PUBLISH=true` 则同步发布到 npm）。
5. **版本不可变原则**：已发布的 Git tag 与 `.tgz` **严禁删除重建或 force-push 覆盖**；如发布后发现问题，一律递增补丁版本号（如 `v0.2.1`）重新发布。
