# Antigravity 内置 swarm 插件 —— 实现分析（本机取证）

本目录是对 **本机 `/Applications/Antigravity.app` 里 Antigravity 内置 swarm 插件**的逆向分析。
所有结论都标注了可复现证据（源码 `文件:行号`、二进制字符串检索命令、或本机运行期真实数据）。
不依赖任何外部文档、不引用网络资料。

## 怎么读

| 文件 | 内容 | 适合谁 |
|---|---|---|
| [`00-overview.md`](./00-overview.md) | **先读这篇**。三层架构地图、数据面/控制面、7 个可迁移设计决策、证据索引 | 所有人 |
| [`01-plugin-surface.md`](./01-plugin-surface.md) | 模型可见的接口面：`plugin.json`（只有 4 个字段）、4 个工具 19 个参数、动态挂载机制、4 个 skill 的分工、`/swarm` 斜杠命令、权限面 | 想抄「工具设计」的人 |
| [`02-board-sidecar.md`](./02-board-sidecar.md) | `swarm_board` sidecar 全文级逆向：sidecar 生命周期与鉴权、4 个 GET API 与 etag/delta 协议、board/members 真实字段、`channels.mjs` 的可见性演算、缓存与常量表、UI 结构 | 想抄「可视化 / 只读投影」的人 |
| [`03-runtime-orchestration.md`](./03-runtime-orchestration.md) | Go 侧编排语义：生命周期状态机、唤醒引擎与四游标、阻塞原语、工作区隔离、权限与配额 | 想抄「运行时」的人 |
| [`04-port-diff.md`](./04-port-diff.md) | 附录：与 `dsh-plugin-swarm`（本仓库）的 10 维逐行对照 + 值得补的改进（按 ROI 排序） | 想改本仓库的人 |

三句话版本：

1. **编排在 Go，UI 在 Node，纪律在 Markdown** —— 三者唯一的耦合面是 `brain/<coordConv>/.system_generated/swarm/` 这个目录。
2. **一个成员 = 一个 `typeName:"worker"` 的 subagent 会话**，brief 就是它的 `initialPrompt`；状态机落在 `members.json` 的 `desired_*`/`phase`/四游标上。
3. **等待不花钱**：`swarm_wait` 把成员 park 住，消息板上的一次 @ 命中会以 `[swarm] new board message #N` 的系统消息把会话唤醒。

## 取证环境

| 项 | 值 |
|---|---|
| Antigravity | `/Applications/Antigravity.app`（Electron，`language_server` 192 MB，Dec 3 2025 构建） |
| 内置资源落盘处 | `~/.gemini/antigravity/builtin/{plugins/swarm, skills/swarm_*}` |
| 插件启用状态 | `~/.gemini/config/config.json` → `plugins.swarm.enabled=true`，`sidecars["swarm/swarm_board"]` |
| 真实 swarm 样本 | `brain/32c97120-09ca-4b8a-a33c-392118cf16a8`（44 条 board 消息、5 个成员，2026-11-29 完整一轮）与 `brain/77dc0601-...`（33 条） |

## 五条可复现命令（不用打开任何 GUI）

```bash
# 1) Go 侧模块划分：pclntab 保留了源文件路径，这是最强的结构证据
strings -a /Applications/Antigravity.app/Contents/Resources/bin/language_server \
  | grep -o 'third_party/jetski/cortex/core/native_swarm/[a-z_/]*\.go' | sort -u | wc -l   # 33

# 2) 状态机字段：从真实名册看
python3 -m json.tool ~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/swarm/members.json

# 3) 消息板是 append-only：seq 连续、无空行
f=~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/swarm/board.jsonl
wc -l "$f"; grep -c '^$' "$f"; head -1 "$f" | cut -c1-40

# 4) 模型实际调了哪些工具（真实 transcript）
grep -o '"name":"[a-z_]*"' ~/.gemini/antigravity/brain/32c97120-09ca-4b8a-a33c-392118cf16a8/.system_generated/logs/transcript.jsonl | sort | uniq -c

# 5) worker 就是 subagent 会话
python3 - <<'PY'
import json,glob
for f in glob.glob("/Users/qiaosu/.gemini/antigravity/sidecar_data/swarm/swarm_board/events/*.json"):
    md=((json.load(open(f)).get("payload") or {}).get("conversationMetadata") or {}).get("metadata") or {}
    if isinstance(md.get("subagentSpec"),dict):
        s=md["subagentSpec"]; print(s["typeName"], s["role"], md["nestingDepth"], md["parentConversationId"])
PY
```

## 边界说明（诚实声明）

- 分析是**黑盒 + 落盘资源**的混合：Go 侧只有字符串级证据（无源码），凡属推断处均标 `[推断]`；`02` 的 control/通道样例是**合成样例**（本机真实 board 里 control 消息数为 0）。
- 本机只存在 2 份真实 swarm board（44 / 33 条），所有"规模相关"的结论都标注了样本局限。
- 未覆盖：市场/远端 swarm 的实际跑通路径（`remote_board.json` 本机不存在）、battle mode 与 swarm 的关系、配额后端细节。
