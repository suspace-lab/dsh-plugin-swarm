// dsh-plugin-swarm host bundle (ESM)

// src/host/command.ts
import { randomUUID } from "node:crypto";
function registerSwarmCommand(ctx, swarm) {
  ctx.inject(["commands"], (commandCtx) => {
    const commands = commandCtx.get("commands");
    if (!commands) return;
    commands.register({
      definitionId: "dsh-plugin-swarm/swarm",
      name: "swarm",
      description: "Start or manage a multi-agent Swarm on a shared message board",
      input: { hint: "[status | title <name> | <task to orchestrate>]", attachments: true },
      handler: async ({ agent, rawInput, attachments }) => {
        const root = swarm.rootOf(agent);
        const input = rawInput.trim();
        if (input === "" && attachments.length === 0) {
          const view2 = await swarm.activate(root);
          return {
            kind: "success",
            text: `Swarm "${view2.title}" active (${view2.liveWorkers}/${view2.maxLiveWorkers} live workers). Open the Swarm tab in the right sidebar to inspect the shared message board.`
          };
        }
        if (input === "status") {
          const view2 = await swarm.getView(root);
          if (!view2.active) {
            return { kind: "success", text: "Swarm is not active in this session yet. Run `/swarm <goal>` to start one." };
          }
          const lines = view2.members.map(
            (m) => `- @${m.name} (${m.role}) [${m.state}] model=${m.modelLabel} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ""} unread=${m.unread}`
          );
          const stallLine = view2.stallWarning ? `
Warning: ${view2.stallWarning}` : "";
          return {
            kind: "success",
            text: `Swarm "${view2.title}" \u2014 ${view2.liveWorkers}/${view2.maxLiveWorkers} live workers (head #${view2.head}, ${view2.totalPosts} posts):
${lines.join("\n")}${stallLine}`
          };
        }
        if (input.startsWith("title ")) {
          const newTitle = input.slice("title ".length).trim();
          if (!newTitle) return { kind: "error", text: "Usage: /swarm title <new title>" };
          const view2 = await swarm.setTitle(root, newTitle, true);
          return { kind: "success", text: `Swarm renamed to "${view2.title}".` };
        }
        const view = await swarm.activate(root);
        const kickOff = [
          `[Swarm Mode Activated \u2014 "${view.title}"]`,
          "The user invoked `/swarm` with the following goal. Act as `@coordinator`:",
          '1. Set a concise swarm title with `swarm({ action: "title", title: "..." })`.',
          '2. Spawn focused workers with `swarm({ action: "add", name, brief, workspace: "share"|"inherit", ... })` (note: `share` starts from `HEAD`).',
          "3. Coordinate through the shared board using `swarm_post` with `@mentions` (or shard group prefixes like `@coder`), read full history with `swarm_read({ since })`, and block for replies with `swarm_wait({ since })` instead of polling.",
          "",
          `User goal:
${input}`
        ].join("\n");
        if (typeof root.steer === "function") {
          root.steer({
            id: randomUUID(),
            role: "user",
            content: [
              ...attachments,
              { type: "text", text: kickOff }
            ],
            source: { kind: "user" }
          });
        }
        return {
          kind: "success",
          text: `Swarm "${view.title}" started. Coordinator is planning and dispatching workers.`
        };
      }
    });
  });
}

// src/host/routes.ts
var SWARM_STATE_PATH = "/api/swarm.state";
var SWARM_MESSAGES_PATH = "/api/swarm.messages";
var SWARM_ACTION_PATH = "/api/swarm.action";
function parseNonNegativeIntParam(raw) {
  if (raw === null || raw.trim() === "") return void 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : void 0;
}
function parsePositiveIntParam(raw) {
  if (raw === null || raw.trim() === "") return void 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : void 0;
}
function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" }
  });
}
function registerSwarmRoutes(ctx, swarm) {
  ctx.inject(["connection"], (connCtx) => {
    const connection = connCtx.get("connection");
    if (!connection) return;
    const lifetime = new AbortController();
    connCtx.effect(() => () => {
      lifetime.abort();
    }, "dsh-plugin-swarm: routes lifetime");
    connection.fetch.register({
      path: SWARM_STATE_PATH,
      methods: ["GET"],
      requestBody: "buffered",
      fetch: async (request) => {
        try {
          const url = new URL(request.url);
          const sessionId = url.searchParams.get("sessionId")?.trim();
          const includeModels = url.searchParams.get("includeModels") === "1";
          const etag = url.searchParams.get("etag")?.trim() || void 0;
          const since = parseNonNegativeIntParam(url.searchParams.get("since"));
          const known = parseNonNegativeIntParam(url.searchParams.get("known"));
          const tail = parsePositiveIntParam(url.searchParams.get("tail"));
          if (!sessionId) {
            return jsonResponse({ ok: false, error: "Missing required `sessionId` query parameter." }, 400);
          }
          const agent = connCtx.agents.get(sessionId);
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${sessionId}" is not currently loaded.` }, 404);
          }
          const root = swarm.rootOf(agent);
          const payload = await swarm.getStatePayload(root, {
            includeModels,
            ...etag ? { etag } : {},
            ...since !== void 0 ? { since } : {},
            ...known !== void 0 ? { known } : {},
            ...tail !== void 0 ? { tail } : {}
          });
          return jsonResponse({ ok: true, data: payload });
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500);
        }
      }
    });
    connection.fetch.register({
      path: SWARM_MESSAGES_PATH,
      methods: ["GET"],
      requestBody: "buffered",
      fetch: async (request) => {
        try {
          const url = new URL(request.url);
          const sessionId = url.searchParams.get("sessionId")?.trim();
          const beforeSeq = parsePositiveIntParam(url.searchParams.get("beforeSeq"));
          const fromSeq = parsePositiveIntParam(url.searchParams.get("fromSeq"));
          const limit = parsePositiveIntParam(url.searchParams.get("limit"));
          if (!sessionId) {
            return jsonResponse({ ok: false, error: "Missing required `sessionId` query parameter." }, 400);
          }
          const agent = connCtx.agents.get(sessionId);
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${sessionId}" is not currently loaded.` }, 404);
          }
          const root = swarm.rootOf(agent);
          const page = swarm.getMessagesPage(root, {
            ...beforeSeq !== void 0 ? { beforeSeq } : {},
            ...fromSeq !== void 0 ? { fromSeq } : {},
            ...limit !== void 0 ? { limit } : {}
          });
          return jsonResponse({ ok: true, data: page });
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500);
        }
      }
    });
    connection.fetch.register({
      path: SWARM_ACTION_PATH,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        try {
          const payload = await request.json();
          if (!payload || typeof payload.sessionId !== "string" || !payload.sessionId.trim()) {
            return jsonResponse({ ok: false, error: "Missing `sessionId`." }, 400);
          }
          const agent = connCtx.agents.get(payload.sessionId.trim());
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${payload.sessionId}" is not currently loaded.` }, 404);
          }
          const root = swarm.rootOf(agent);
          const signal = AbortSignal.any([request.signal, lifetime.signal]);
          switch (payload.action) {
            case "enable": {
              const view = await swarm.activate(root, payload.title);
              return jsonResponse({ ok: true, data: view });
            }
            case "title": {
              if (typeof payload.title !== "string") {
                return jsonResponse({ ok: false, error: "Missing `title`." }, 400);
              }
              const view = await swarm.setTitle(root, payload.title, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "post": {
              if (typeof payload.content !== "string") {
                return jsonResponse({ ok: false, error: "Missing `content`." }, 400);
              }
              const { view } = await swarm.postToBoard(root, payload.content, signal, { isUser: true });
              return jsonResponse({ ok: true, data: view });
            }
            case "add": {
              if (typeof payload.name !== "string" || typeof payload.brief !== "string") {
                return jsonResponse({ ok: false, error: "Missing `name` or `brief`." }, 400);
              }
              const { view } = await swarm.addWorkers(root, {
                name: payload.name,
                brief: payload.brief,
                ...payload.model ? { model: payload.model } : {},
                ...payload.workspace ? { workspace: payload.workspace } : {},
                ...payload.fork ? { fork: payload.fork } : {},
                ...payload.n !== void 0 ? { n: payload.n } : {},
                ...payload.tasks ? { tasks: payload.tasks } : {},
                ...payload.provider ? { provider: payload.provider } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "model": {
              if (typeof payload.model !== "string") {
                return jsonResponse({ ok: false, error: "Missing `model`." }, 400);
              }
              const { view } = await swarm.switchModel(root, {
                ...payload.name ? { name: payload.name } : {},
                model: payload.model,
                ...payload.reason ? { reason: payload.reason } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "kill": {
              if (typeof payload.name !== "string") {
                return jsonResponse({ ok: false, error: "Missing `name`." }, 400);
              }
              const { view } = await swarm.killWorker(root, payload.name, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "interrupt": {
              if (typeof payload.name !== "string") {
                return jsonResponse({ ok: false, error: "Missing `name`." }, 400);
              }
              const view = await swarm.interruptWorker(root, payload.name);
              return jsonResponse({ ok: true, data: view });
            }
            default:
              return jsonResponse({ ok: false, error: `Unknown action "${String(payload.action)}".` }, 400);
          }
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 400);
        }
      }
    });
  });
}

// src/host/service.ts
import { createHash, randomBytes as randomBytes2 } from "node:crypto";

// src/shared/names.ts
var COORDINATOR_NAME = "coordinator";
var RESERVED_NAMES = /* @__PURE__ */ new Set(["all", "user", "system", "lead", "coordinator"]);
var WORKER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
function validateWorkerName(name2) {
  const trimmed = name2.trim();
  if (trimmed !== name2) {
    return { ok: false, error: `Worker name ${JSON.stringify(name2)} must not have leading or trailing whitespace.` };
  }
  if (!WORKER_NAME_RE.test(name2)) {
    return {
      ok: false,
      error: `Invalid worker name ${JSON.stringify(name2)}: must be 1\u201324 chars of lowercase a-z, 0-9, '-', '_', starting with a letter or digit.`
    };
  }
  if (RESERVED_NAMES.has(name2) || name2.startsWith("coordinator-")) {
    return {
      ok: false,
      error: `Reserved worker name ${JSON.stringify(name2)}: cannot use "all", "user", "system", "lead", "coordinator", or "coordinator-*".`
    };
  }
  return { ok: true };
}
function expandRosterNames(baseName, count, tasks) {
  if (count !== void 0 && tasks !== void 0) {
    return { ok: false, error: "Specify either `n` or `tasks`, not both." };
  }
  if (tasks !== void 0) {
    if (tasks.length === 0) {
      return { ok: false, error: "`tasks` must contain at least one target." };
    }
    const names = [];
    for (let i = 1; i <= tasks.length; i += 1) {
      const candidate = `${baseName}-${i}`;
      const check2 = validateWorkerName(candidate);
      if (!check2.ok) return check2;
      names.push(candidate);
    }
    return { ok: true, names };
  }
  if (count !== void 0) {
    if (!Number.isInteger(count) || count < 1) {
      return { ok: false, error: "`n` must be a positive integer." };
    }
    if (count === 1) {
      const check2 = validateWorkerName(baseName);
      return check2.ok ? { ok: true, names: [baseName] } : check2;
    }
    const names = [];
    for (let i = 1; i <= count; i += 1) {
      const candidate = `${baseName}-${i}`;
      const check2 = validateWorkerName(candidate);
      if (!check2.ok) return check2;
      names.push(candidate);
    }
    return { ok: true, names };
  }
  const check = validateWorkerName(baseName);
  return check.ok ? { ok: true, names: [baseName] } : check;
}
function stripCodeBlocks(text) {
  return text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
}
function matchesRosterName(mention, memberName) {
  const lowerMention = mention.toLowerCase();
  const lowerMember = memberName.toLowerCase();
  if (lowerMember === lowerMention) return true;
  const shard = lowerMember.match(/^(.+)-\d+$/);
  return shard ? shard[1] === lowerMention : false;
}
function resolveGroupTargets(targetName, activeMemberNames) {
  const trimmed = targetName.trim().toLowerCase();
  if (!trimmed) return [];
  const exact = activeMemberNames.find((name2) => name2.toLowerCase() === trimmed);
  if (exact) return [exact];
  const prefix = `${trimmed}-`;
  const matched = activeMemberNames.filter((name2) => {
    const lower = name2.toLowerCase();
    if (!lower.startsWith(prefix)) return false;
    return /^\d+$/.test(lower.slice(prefix.length));
  }).sort((a, b) => {
    const numA = Number(a.slice(prefix.length));
    const numB = Number(b.slice(prefix.length));
    return numA - numB;
  });
  return matched;
}
function extractMentions(text, knownNames) {
  const cleaned = stripCodeBlocks(text);
  const mentionRe = /(?:^|[^a-zA-Z0-9_.-])@([a-zA-Z0-9][a-zA-Z0-9_-]{0,23})(?![a-zA-Z0-9_-])/g;
  const lowerKnown = /* @__PURE__ */ new Set();
  const groupPrefixes = /* @__PURE__ */ new Set();
  for (const name2 of knownNames) {
    const lower = name2.toLowerCase();
    lowerKnown.add(lower);
    const shard = lower.match(/^(.+)-\d+$/);
    if (shard?.[1]) groupPrefixes.add(shard[1]);
  }
  const found = [];
  const seen = /* @__PURE__ */ new Set();
  let match;
  while ((match = mentionRe.exec(cleaned)) !== null) {
    const target = match[1].toLowerCase();
    if (seen.has(target)) continue;
    if (target === "all" || target === COORDINATOR_NAME || lowerKnown.has(target) || groupPrefixes.has(target)) {
      seen.add(target);
      found.push(target);
    }
  }
  return found;
}
function resolveDispatchTargets(mentions, senderName, activeMemberNames) {
  const lowerSender = senderName.toLowerCase();
  const targets = [];
  const seen = /* @__PURE__ */ new Set();
  for (const mention of mentions) {
    const lowerMention = mention.toLowerCase();
    if (lowerMention === "all") {
      for (const name2 of activeMemberNames) {
        if (name2.toLowerCase() !== lowerSender && !seen.has(name2)) {
          seen.add(name2);
          targets.push(name2);
        }
      }
      continue;
    }
    for (const name2 of activeMemberNames) {
      if (name2.toLowerCase() === lowerSender || seen.has(name2)) continue;
      if (matchesRosterName(lowerMention, name2)) {
        seen.add(name2);
        targets.push(name2);
      }
    }
  }
  return targets;
}

// src/host/projection.ts
import { z } from "zod";
var SWARM_PROJECTION_KEY = "swarm";
var SWARM_PROJECTION_VERSION = 1;
var SWARM_EVENT_ACTIVATE = "swarm/activate";
var SWARM_EVENT_TITLE = "swarm/title";
var SWARM_EVENT_MEMBER_ADDED = "swarm/member-added";
var SWARM_EVENT_MEMBER_MODEL = "swarm/member-model";
var SWARM_EVENT_MEMBER_KILLED = "swarm/member-killed";
var SWARM_EVENT_MEMBER_READ = "swarm/member-read";
var SWARM_EVENT_MEMBER_NUDGED = "swarm/member-nudged";
var SWARM_EVENT_MEMBER_WAIT = "swarm/member-wait";
var SWARM_EVENT_POST = "swarm/post";
var modelRefSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  reasoningEffort: z.string().min(1).optional()
});
var memberRecordSchema = z.object({
  name: z.string().min(1),
  sessionId: z.string().min(1),
  role: z.enum(["coordinator", "worker"]),
  spawnedBy: z.string().min(1).optional(),
  backend: z.string().min(1),
  model: modelRefSchema.optional(),
  workspaceMode: z.enum(["inherit", "share", "branch"]),
  workspacePath: z.string(),
  gitBranch: z.string().optional(),
  brief: z.string().optional(),
  forkedFrom: z.string().optional(),
  killed: z.boolean(),
  createdAt: z.number(),
  killedAt: z.number().optional(),
  lastReadSeq: z.number().int().nonnegative().optional(),
  lastNudgedSeq: z.number().int().nonnegative().optional(),
  waitSince: z.number().int().nonnegative().optional(),
  wakeMode: z.enum(["mentions", "anything", "working"]).optional()
});
var boardPostSchema = z.object({
  id: z.string().min(1),
  seq: z.number().int().nonnegative(),
  author: z.string().min(1),
  authorRole: z.enum(["user", "coordinator", "worker", "system"]),
  content: z.string(),
  mentions: z.array(z.string()),
  kind: z.enum(["message", "brief", "system", "model-switch", "kill"]),
  timestamp: z.number()
});
var swarmStateSchema = z.object({
  active: z.boolean(),
  title: z.string(),
  maxLiveWorkers: z.number().int().min(1),
  members: z.array(memberRecordSchema),
  posts: z.array(boardPostSchema),
  nextPostSeq: z.number().int().min(1)
});
var swarmWireViewSchema = z.object({
  active: z.boolean(),
  title: z.string(),
  maxLiveWorkers: z.number().int().min(1),
  head: z.number().int().nonnegative(),
  totalPosts: z.number().int().nonnegative(),
  members: z.array(memberRecordSchema),
  posts: z.array(boardPostSchema)
});
function emptySwarmState(defaultMaxLiveWorkers = 10) {
  return {
    active: false,
    title: "Swarm",
    maxLiveWorkers: defaultMaxLiveWorkers,
    members: [],
    posts: [],
    nextPostSeq: 1
  };
}
function applySwarmEvent(state, event) {
  if (!event.type.startsWith("swarm/")) return state;
  const data = event.data;
  if (typeof data !== "object" || data === null) return state;
  switch (event.type) {
    case SWARM_EVENT_ACTIVATE: {
      const title = typeof data.title === "string" && data.title.trim() !== "" ? data.title.trim() : state.title;
      const maxLiveWorkers = typeof data.maxLiveWorkers === "number" && Number.isInteger(data.maxLiveWorkers) && data.maxLiveWorkers >= 1 ? data.maxLiveWorkers : state.maxLiveWorkers;
      return { ...state, active: true, title, maxLiveWorkers };
    }
    case SWARM_EVENT_TITLE: {
      if (typeof data.title !== "string") return state;
      const trimmed = data.title.trim();
      if (trimmed === "") return state;
      return { ...state, active: true, title: trimmed };
    }
    case SWARM_EVENT_MEMBER_ADDED: {
      const parsed = memberRecordSchema.safeParse(data.member);
      if (!parsed.success) return state;
      const member = parsed.data;
      const existingIndex = state.members.findIndex((m) => m.name === member.name);
      const members = existingIndex >= 0 ? state.members.map((m, i) => i === existingIndex ? member : m) : [...state.members, member];
      return { ...state, active: true, members };
    }
    case SWARM_EVENT_MEMBER_MODEL: {
      const name2 = typeof data.name === "string" ? data.name : void 0;
      const parsedModel = modelRefSchema.safeParse(data.model);
      if (!name2 || !parsedModel.success) return state;
      const model = parsedModel.data;
      const members = state.members.map((m) => m.name === name2 ? { ...m, model } : m);
      return { ...state, members };
    }
    case SWARM_EVENT_MEMBER_KILLED: {
      const name2 = typeof data.name === "string" ? data.name : void 0;
      if (!name2) return state;
      const killedAt = typeof data.killedAt === "number" ? data.killedAt : Date.now();
      const members = state.members.map((m) => m.name === name2 ? { ...m, killed: true, killedAt, wakeMode: "working" } : m);
      return { ...state, members };
    }
    case SWARM_EVENT_MEMBER_READ: {
      const name2 = typeof data.name === "string" ? data.name : void 0;
      const seq = typeof data.seq === "number" && Number.isInteger(data.seq) && data.seq >= 0 ? data.seq : void 0;
      if (!name2 || seq === void 0) return state;
      const members = state.members.map((m) => m.name === name2 ? { ...m, lastReadSeq: Math.max(m.lastReadSeq ?? 0, seq) } : m);
      return { ...state, members };
    }
    case SWARM_EVENT_MEMBER_NUDGED: {
      const name2 = typeof data.name === "string" ? data.name : void 0;
      const seq = typeof data.seq === "number" && Number.isInteger(data.seq) && data.seq >= 0 ? data.seq : void 0;
      if (!name2 || seq === void 0) return state;
      const members = state.members.map((m) => m.name === name2 ? { ...m, lastNudgedSeq: Math.max(m.lastNudgedSeq ?? 0, seq) } : m);
      return { ...state, members };
    }
    case SWARM_EVENT_MEMBER_WAIT: {
      const name2 = typeof data.name === "string" ? data.name : void 0;
      const wakeMode = data.wakeMode === "mentions" || data.wakeMode === "anything" || data.wakeMode === "working" ? data.wakeMode : void 0;
      const waitSince = typeof data.waitSince === "number" && Number.isInteger(data.waitSince) && data.waitSince >= 0 ? data.waitSince : void 0;
      if (!name2 || !wakeMode && waitSince === void 0) return state;
      const members = state.members.map((m) => m.name === name2 ? {
        ...m,
        ...wakeMode ? { wakeMode } : {},
        ...waitSince !== void 0 ? { waitSince } : {}
      } : m);
      return { ...state, members };
    }
    case SWARM_EVENT_POST: {
      const parsed = boardPostSchema.safeParse(data.post);
      if (!parsed.success) return state;
      const post = parsed.data;
      if (state.posts.some((p) => p.id === post.id)) return state;
      const nextPosts = [...state.posts, post];
      return {
        ...state,
        active: true,
        posts: nextPosts,
        nextPostSeq: Math.max(state.nextPostSeq, post.seq + 1)
      };
    }
    default:
      return state;
  }
}
function createSwarmProjectionDefinition(defaultMaxLiveWorkers = 10, maxBoardPosts = 300) {
  return {
    key: SWARM_PROJECTION_KEY,
    stateVersion: SWARM_PROJECTION_VERSION,
    stateSchema: swarmStateSchema,
    init: () => emptySwarmState(defaultMaxLiveWorkers),
    apply: (state, event) => applySwarmEvent(state, event),
    wire: {
      viewSchema: swarmWireViewSchema,
      view: (state) => {
        const windowedPosts = state.posts.length > maxBoardPosts ? state.posts.slice(state.posts.length - maxBoardPosts) : state.posts;
        const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
        return {
          active: state.active,
          title: state.title,
          maxLiveWorkers: state.maxLiveWorkers,
          head,
          totalPosts: state.posts.length,
          members: [...state.members],
          posts: windowedPosts.map((p) => ({ ...p, mentions: [...p.mentions] }))
        };
      }
    }
  };
}

// src/host/workspace.ts
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
async function runGit(args, cwd) {
  const { stdout } = await execFileAsync("git", [...args], {
    cwd,
    maxBuffer: 4 * 1024 * 1024
  });
  return stdout.trim();
}
async function findGitRepoRoot(cwd) {
  try {
    const top = await runGit(["rev-parse", "--show-toplevel"], cwd);
    return top === "" ? void 0 : top;
  } catch {
    return void 0;
  }
}
function sanitizeSegment(input) {
  return input.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 32) || "swarm";
}
function defaultWorkspaceBaseDir() {
  const dshHome = process.env.DSH_HOME?.trim();
  if (dshHome) return join(dshHome, "swarm-workspaces");
  return join(homedir(), ".dsh", "swarm-workspaces");
}
async function provisionWorkerWorkspace(options) {
  const { mode, baseCwd, sessionId, workerName } = options;
  if (mode === "inherit") {
    return { mode: "inherit", workspacePath: baseCwd };
  }
  const repoRoot = await findGitRepoRoot(baseCwd);
  if (repoRoot === void 0) {
    throw new Error(
      `Workspace mode "${mode}" requires a Git repository, but "${baseCwd}" is not inside a Git repo. Use workspace="inherit" instead.`
    );
  }
  const subPath = relative(repoRoot, resolve(baseCwd));
  const sessionSeg = sanitizeSegment(sessionId.slice(0, 12));
  const suffix = randomBytes(3).toString("hex");
  const baseDir = options.workspaceRootDir ?? defaultWorkspaceBaseDir();
  const targetRoot = join(baseDir, sessionSeg, `${workerName}-${suffix}`);
  const branchName = `swarm/${sessionSeg}/${workerName}-${suffix}`;
  await mkdir(join(baseDir, sessionSeg), { recursive: true });
  if (mode === "share") {
    await runGit(["worktree", "add", "-b", branchName, targetRoot, "HEAD"], repoRoot);
  } else {
    await runGit(["clone", "--local", "--no-hardlinks", repoRoot, targetRoot], repoRoot);
    await runGit(["checkout", "-b", branchName], targetRoot);
  }
  const workspacePath = subPath && !subPath.startsWith("..") ? join(targetRoot, subPath) : targetRoot;
  return {
    mode,
    workspacePath,
    provisionedRoot: targetRoot,
    gitBranch: branchName
  };
}
async function cleanupWorkerWorkspace(options) {
  const { mode, workspacePath, baseCwd } = options;
  if (mode === "inherit") return false;
  if (mode === "share") {
    const repoRoot = await findGitRepoRoot(baseCwd);
    const workerRepoRoot2 = await findGitRepoRoot(workspacePath) ?? workspacePath;
    if (repoRoot !== void 0) {
      try {
        await runGit(["worktree", "remove", "--force", workerRepoRoot2], repoRoot);
        await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
        return !existsSync(workerRepoRoot2);
      } catch {
      }
    }
    await rm(workerRepoRoot2, { recursive: true, force: true }).catch(() => void 0);
    if (repoRoot !== void 0) {
      await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
    }
    return !existsSync(workerRepoRoot2);
  }
  const workerRepoRoot = await findGitRepoRoot(workspacePath) ?? workspacePath;
  await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => void 0);
  return !existsSync(workerRepoRoot);
}

// src/host/service.ts
var SwarmService = class {
  constructor(ctx, config = {}) {
    this.ctx = ctx;
    this.maxLiveWorkers = Math.max(1, config.maxLiveWorkers ?? 10);
    this.enableWorkspaces = config.enableWorkspaces !== false;
    this.defaultSpawnProvider = config.defaultSpawnProvider ?? "spawn";
    this.defaultForkProvider = config.defaultForkProvider ?? "fork";
    this.maxBoardPosts = Math.max(20, config.maxBoardPosts ?? 300);
    this.rateLimitPerMinute = Math.max(0, config.rateLimitPerMinute ?? 30);
  }
  maxLiveWorkers;
  enableWorkspaces;
  defaultSpawnProvider;
  defaultForkProvider;
  maxBoardPosts;
  rateLimitPerMinute;
  projection;
  /** Live child activations keyed by child sessionId (used for clean teardown on kill). */
  activations = /* @__PURE__ */ new Map();
  /** Tracks worker sessionIds that explicitly posted during their current turn to avoid duplicate auto-mirrors. */
  postedInCurrentTurn = /* @__PURE__ */ new Set();
  /** Tracks board seqs directly delivered to idle members via `sendMessage` for park-guard accounting. */
  deliveredDirectSeqs = /* @__PURE__ */ new Map();
  /** Active `swarm_wait` waiters keyed by root sessionId. */
  waiters = /* @__PURE__ */ new Map();
  /** Sliding-window timestamps per `${rootId}:${author}` for per-member board rate limiting. */
  postRateWindows = /* @__PURE__ */ new Map();
  /** Optional workspace base directory override (used in tests). */
  workspaceRootDir;
  async init() {
    this.projection = await this.ctx.sessionProjections.register(
      createSwarmProjectionDefinition(this.maxLiveWorkers, this.maxBoardPosts)
    );
    this.ctx.on("subagent/end", (info) => {
      void this.handleSubagentEnd(info).catch(() => void 0);
    });
    this.ctx.on("subagent/start", (info) => {
      this.postedInCurrentTurn.delete(info.id);
    });
  }
  /** Resolve the live root Agent for a caller (coordinator or worker). */
  rootOf(caller) {
    try {
      return this.ctx.subagents.rootOf(caller);
    } catch {
      return caller;
    }
  }
  /** Read durable Swarm state for a root session. */
  stateOf(rootSession) {
    if (!this.projection) return emptySwarmState(this.maxLiveWorkers);
    return this.projection.stateOf(rootSession);
  }
  /** Check whether a swarm is active on the caller's root session. */
  isActive(caller) {
    const root = this.rootOf(caller);
    return this.stateOf(root.session).active;
  }
  /** Resolve the roster name of a live Agent (`coordinator` or its registered worker name). */
  rosterNameOf(agent) {
    const root = this.rootOf(agent);
    if (agent.id === root.id) return COORDINATOR_NAME;
    const state = this.stateOf(root.session);
    const found = state.members.find((m) => m.sessionId === agent.id);
    if (found) return found.name;
    try {
      const names = this.ctx.subagents.namesOf(agent);
      return names.self;
    } catch {
      return agent.id;
    }
  }
  /** Compute live lifecycle state for a member record. */
  computeMemberState(member) {
    if (member.killed) return "killed";
    const live = this.ctx.agents.get(member.sessionId);
    if (!live) return "stopped";
    return live.status === "running" ? "working" : "waiting";
  }
  /** Build a complete client/tool view of the swarm for a root agent. */
  async getView(root, includeModels = false) {
    const payload = await this.getStatePayload(root, { includeModels });
    if ("unchanged" in payload) {
      return this.buildFullView(root, includeModels);
    }
    return payload;
  }
  /** Build a conditional / delta / tail-windowed Swarm state payload for HTTP polling. */
  async getStatePayload(root, options = {}) {
    const state = this.stateOf(root.session);
    const fullView = await this.buildFullView(root, options.includeModels === true);
    if (options.etag && !options.includeModels && options.etag === fullView.etag) {
      return {
        sessionId: root.id,
        unchanged: true,
        etag: fullView.etag
      };
    }
    if (options.since !== void 0 && options.known !== void 0 && Number.isInteger(options.known) && options.known >= 0 && options.known <= state.posts.length) {
      const anchorOk = options.known === 0 ? options.since === 0 : state.posts[options.known - 1]?.seq === options.since;
      if (anchorOk) {
        return {
          ...fullView,
          delta: true,
          since: options.since,
          posts: state.posts.slice(options.known)
        };
      }
    }
    if (options.tail !== void 0 && Number.isInteger(options.tail) && options.tail > 0 && state.posts.length > options.tail) {
      const offset = state.posts.length - options.tail;
      return {
        ...fullView,
        postsOffset: offset,
        posts: state.posts.slice(offset)
      };
    }
    return fullView;
  }
  /** Fetch an earlier slice of board messages for UI pagination or `#seq` jump. */
  getMessagesPage(root, options = {}) {
    const state = this.stateOf(root.session);
    const limit = Math.min(500, Math.max(1, options.limit ?? 200));
    const posts = state.posts;
    let endIdx = posts.length;
    if (options.beforeSeq !== void 0) {
      const idx = posts.findIndex((p) => p.seq >= options.beforeSeq);
      endIdx = idx === -1 ? posts.length : idx;
    }
    let startIdx = Math.max(0, endIdx - limit);
    if (options.fromSeq !== void 0) {
      const targetIdx = posts.findIndex((p) => p.seq >= options.fromSeq);
      if (targetIdx >= 0 && targetIdx < startIdx) {
        startIdx = targetIdx;
      }
    }
    return {
      sessionId: root.id,
      totalPosts: posts.length,
      offset: startIdx,
      ...options.beforeSeq !== void 0 ? { beforeSeq: options.beforeSeq } : {},
      posts: posts.slice(startIdx, endIdx)
    };
  }
  /** Read messages from the full append-only board and advance caller's `lastReadSeq` cursor. */
  async readBoard(caller, params = {}) {
    const root = this.rootOf(caller);
    const state = this.stateOf(root.session);
    const callerName = this.rosterNameOf(caller);
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
    const limit = Math.min(200, Math.max(1, params.limit ?? 20));
    let selected;
    if (params.seqs && params.seqs.length > 0) {
      const wanted = new Set(params.seqs);
      selected = state.posts.filter((p) => wanted.has(p.seq));
    } else if (params.since !== void 0) {
      selected = state.posts.filter((p) => p.seq > params.since).slice(0, limit);
    } else {
      selected = state.posts.slice(-limit);
    }
    const maxReturnedSeq = selected.length > 0 ? selected[selected.length - 1].seq : 0;
    if (state.active && maxReturnedSeq > 0) {
      this.recordMemberRead(root, callerName, maxReturnedSeq);
      await this.ctx.sessions.flush(root.session);
    }
    const updatedState = this.stateOf(root.session);
    const updatedMember = updatedState.members.find((m) => m.name === callerName);
    const lastReadSeq = updatedMember?.lastReadSeq ?? maxReturnedSeq;
    const unread = updatedState.posts.filter((p) => p.seq > lastReadSeq).length;
    return {
      head,
      totalPosts: updatedState.posts.length,
      lastReadSeq,
      unread,
      posts: selected
    };
  }
  /**
   * Block until a matching board message arrives after `since` (or return immediately if one
   * already exists — `wait_check` prevents lost wakeups).
   */
  async waitForBoard(caller, params) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const callerName = this.rosterNameOf(caller);
    const mentionsOnly = params.mentionsOnly !== false;
    const since = Math.max(0, Math.floor(params.since));
    const state = this.stateOf(root.session);
    const selfRecord = state.members.find((m) => m.name === callerName);
    if (selfRecord?.killed) {
      throw new Error(`Member "@${callerName}" has been killed and cannot wait on the board.`);
    }
    const activeNames = state.members.filter((m) => !m.killed).map((m) => m.name);
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
    const postsAfter = state.posts.filter((p) => p.seq > since);
    const alreadyMatching = postsAfter.some((p) => this.postMatchesWaiter(p, callerName, mentionsOnly, activeNames));
    if (alreadyMatching) {
      this.recordMemberRead(root, callerName, head);
      this.recordMemberWait(root, callerName, "working", since);
      await this.ctx.sessions.flush(root.session);
      return {
        woken: true,
        immediate: true,
        head,
        since,
        posts: postsAfter
      };
    }
    params.signal.throwIfAborted();
    const wakeMode = mentionsOnly ? "mentions" : "anything";
    this.recordMemberWait(root, callerName, wakeMode, since);
    await this.ctx.sessions.flush(root.session);
    return new Promise((resolve2, reject) => {
      let bucket = this.waiters.get(root.id);
      if (!bucket) {
        bucket = /* @__PURE__ */ new Set();
        this.waiters.set(root.id, bucket);
      }
      const onAbort = () => {
        waiter.cleanup();
        this.recordMemberWait(root, callerName, "working");
        void this.ctx.sessions.flush(root.session).catch(() => void 0);
        const reason = params.signal.reason;
        reject(reason instanceof Error ? reason : new Error("Swarm wait aborted."));
      };
      const waiter = {
        memberName: callerName,
        sessionId: caller.id,
        since,
        mentionsOnly,
        resolve: resolve2,
        reject,
        cleanup: () => {
          params.signal.removeEventListener("abort", onAbort);
          bucket?.delete(waiter);
          if (bucket && bucket.size === 0) {
            this.waiters.delete(root.id);
          }
        }
      };
      bucket.add(waiter);
      params.signal.addEventListener("abort", onAbort, { once: true });
    });
  }
  /** Activate Swarm on a root session and ensure `coordinator` is on the roster. */
  async activate(root, title) {
    const state = this.stateOf(root.session);
    if (!state.active || title && title.trim() && title.trim() !== state.title) {
      root.session.append(SWARM_EVENT_ACTIVATE, {
        ...title && title.trim() ? { title: title.trim() } : {},
        maxLiveWorkers: this.maxLiveWorkers
      });
    }
    const afterActivate = this.stateOf(root.session);
    if (!afterActivate.members.some((m) => m.name === COORDINATOR_NAME)) {
      const cwd = this.cwdOf(root);
      const model = this.modelRefOf(root);
      const head = afterActivate.posts.length > 0 ? afterActivate.posts[afterActivate.posts.length - 1].seq : 0;
      const coordRecord = {
        name: COORDINATOR_NAME,
        sessionId: root.id,
        role: "coordinator",
        backend: "root",
        ...model ? { model } : {},
        workspaceMode: "inherit",
        workspacePath: cwd,
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: head,
        lastNudgedSeq: 0,
        wakeMode: "mentions"
      };
      root.session.append(SWARM_EVENT_MEMBER_ADDED, { member: coordRecord });
    }
    await this.ctx.sessions.flush(root.session);
    return this.getView(root);
  }
  /** Set the Swarm title (coordinator or user only). */
  async setTitle(caller, title, isUser = false) {
    const root = this.rootOf(caller);
    if (!isUser && caller.id !== root.id) {
      throw new Error("Only the coordinator (or user) can change the swarm title.");
    }
    const trimmed = title.trim();
    if (!trimmed) throw new Error("Swarm title must not be empty.");
    await this.activate(root, trimmed);
    root.session.append(SWARM_EVENT_TITLE, { title: trimmed });
    await this.ctx.sessions.flush(root.session);
    return this.getView(root);
  }
  /** List available models across all registered DSH LLM providers. */
  async listModels(caller, all = false) {
    const llm = this.ctx.get("llm");
    const current = this.modelRefOf(caller);
    const results = [];
    const seen = /* @__PURE__ */ new Set();
    if (llm) {
      const providers = llm.listProviders();
      for (const provider of providers) {
        try {
          const models = await llm.listModels(provider.id);
          for (const model of models) {
            const key = `${provider.id}/${model.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            results.push({
              provider: provider.id,
              providerName: provider.name,
              id: model.id,
              name: model.name,
              ...model.description ? { description: model.description } : {},
              display: key
            });
          }
        } catch {
        }
      }
    }
    if (current) {
      const key = `${current.provider}/${current.model}`;
      if (!seen.has(key)) {
        results.unshift({
          provider: current.provider,
          providerName: current.provider,
          id: current.model,
          name: current.model,
          display: key
        });
      }
    }
    if (!all && results.length > 20) {
      return results.slice(0, 20);
    }
    return results;
  }
  /** Spawn one or more workers (`single`, `n`, or `tasks[]`) and post their public brief on the board. */
  async addWorkers(caller, params, signal, isUser = false) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const brief = params.brief?.trim() ?? "";
    if (!brief) {
      throw new Error("`brief` is required when adding a worker: describe what it owns and what done looks like.");
    }
    const expanded = expandRosterNames(params.name, params.n, params.tasks);
    if (!expanded.ok) throw new Error(expanded.error);
    const workerNames = expanded.names;
    const state = this.stateOf(root.session);
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    const callerRecord = state.members.find((m) => m.name === callerName);
    if (!isUser && callerRecord?.killed) {
      throw new Error(`Permission denied: @${callerName} was killed and cannot add workers.`);
    }
    const liveWorkers = state.members.filter((m) => m.role === "worker" && !m.killed);
    if (liveWorkers.length + workerNames.length > state.maxLiveWorkers) {
      throw new Error(
        `Swarm worker limit reached (${liveWorkers.length}/${state.maxLiveWorkers} live). Cannot add ${workerNames.length} worker(s); kill finished workers first.`
      );
    }
    for (const workerName of workerNames) {
      const existing = state.members.find((m) => m.name === workerName);
      if (existing) {
        if (existing.killed) {
          throw new Error(
            `Worker name "${workerName}" was already used and killed in this swarm. Killed names cannot be reused (to preserve #seq board history); pick a new name such as "${workerName}-2".`
          );
        }
        throw new Error(`Worker "${workerName}" already exists in this swarm. Pick a different name or message @${workerName}.`);
      }
    }
    const workspaceMode = params.workspace ?? "inherit";
    if (workspaceMode !== "inherit" && !this.enableWorkspaces) {
      throw new Error(`Workspace mode "${workspaceMode}" is disabled by plugin configuration.`);
    }
    const resolvedModel = params.model ? await this.resolveModelSpec(caller, params.model) : this.modelRefOf(caller);
    let spawnParent = caller;
    let backend = params.provider ?? this.defaultSpawnProvider;
    let forkedFrom;
    if (params.fork) {
      const forkTargetName = params.fork.trim();
      const forkMember = state.members.find((m) => m.name === forkTargetName && !m.killed);
      if (!forkMember) {
        throw new Error(`Cannot fork from "${forkTargetName}": no active member with that name exists.`);
      }
      const forkAgent = this.ctx.agents.get(forkMember.sessionId);
      if (!forkAgent) {
        throw new Error(`Cannot fork from "${forkTargetName}": that member is currently stopped (not loaded in memory).`);
      }
      spawnParent = forkAgent;
      backend = params.provider ?? this.defaultForkProvider;
      forkedFrom = forkTargetName;
    }
    const baseCwd = this.cwdOf(caller);
    const spawnedRecords = [];
    for (let idx = 0; idx < workerNames.length; idx += 1) {
      signal.throwIfAborted();
      const workerName = workerNames[idx];
      const shardTarget = params.tasks?.[idx];
      const assignmentText = shardTarget ? `${brief}

Assigned slice: ${shardTarget}` : brief;
      const provisioned = await provisionWorkerWorkspace({
        mode: workspaceMode,
        baseCwd,
        sessionId: root.id,
        workerName,
        ...this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}
      });
      const boardMessage = `@${workerName} ${assignmentText}`;
      const post = this.appendBoardPost(root, {
        author: isUser ? "user" : callerName,
        authorRole: isUser ? "user" : callerName === COORDINATOR_NAME ? "coordinator" : "worker",
        content: boardMessage,
        mentions: [workerName],
        kind: "brief"
      });
      const initialPrompt = this.buildWorkerInitialPrompt({
        workerName,
        spawnedBy: callerName,
        title: this.stateOf(root.session).title,
        workspaceMode: provisioned.mode,
        workspacePath: provisioned.workspacePath,
        gitBranch: provisioned.gitBranch,
        assignment: assignmentText,
        boardSeq: post.seq,
        recentPosts: this.stateOf(root.session).posts.slice(-12)
      });
      let activation;
      try {
        activation = await this.ctx.subagents.startActivation({
          provider: backend,
          label: `swarm:${workerName}`,
          name: workerName,
          cwd: provisioned.workspacePath,
          prompt: [{ type: "text", text: initialPrompt }],
          parent: spawnParent,
          signal,
          delivery: "caller",
          ...resolvedModel ? {
            agentOptions: {
              provider: resolvedModel.provider,
              model: resolvedModel.model,
              ...resolvedModel.reasoningEffort ? { reasoningEffort: resolvedModel.reasoningEffort } : {}
            }
          } : {},
          maxDepth: 4
        });
      } catch (error) {
        await cleanupWorkerWorkspace({
          mode: provisioned.mode,
          workspacePath: provisioned.workspacePath,
          baseCwd
        }).catch(() => void 0);
        throw error;
      }
      this.activations.set(activation.childId, activation);
      this.watchActivation(activation);
      const record = {
        name: workerName,
        sessionId: activation.childId,
        role: "worker",
        spawnedBy: callerName,
        backend,
        ...resolvedModel ? { model: resolvedModel } : {},
        workspaceMode: provisioned.mode,
        workspacePath: provisioned.workspacePath,
        ...provisioned.gitBranch ? { gitBranch: provisioned.gitBranch } : {},
        brief: assignmentText,
        ...forkedFrom ? { forkedFrom } : {},
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: post.seq,
        lastNudgedSeq: 0,
        wakeMode: "working"
      };
      root.session.append(SWARM_EVENT_MEMBER_ADDED, { member: record });
      spawnedRecords.push(record);
    }
    await this.ctx.sessions.flush(root.session);
    const view = await this.getView(root);
    const spawnedSet = new Set(spawnedRecords.map((r) => r.name));
    return {
      spawned: view.members.filter((m) => spawnedSet.has(m.name)),
      view
    };
  }
  /**
   * Post a message onto the public shared message board and wake/steer any `@mentioned` members.
   */
  async postToBoard(caller, content, signal, options = {}) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const trimmed = content.trim();
    if (!trimmed) throw new Error("Message content must not be empty.");
    const state = this.stateOf(root.session);
    const activeMembers = state.members.filter((m) => !m.killed);
    const activeNames = activeMembers.map((m) => m.name);
    const activeNameSet = new Set(activeNames);
    const isUser = options.isUser === true;
    const authorName = isUser ? "user" : this.rosterNameOf(caller);
    const authorRole = isUser ? "user" : authorName === COORDINATOR_NAME ? "coordinator" : "worker";
    if (!isUser && options.kind !== "system") {
      this.checkRateLimit(root.id, authorName);
    }
    if (!isUser && authorRole === "worker") {
      this.postedInCurrentTurn.add(caller.id);
    }
    const mentions = extractMentions(trimmed, activeNameSet);
    const post = this.appendBoardPost(root, {
      author: authorName,
      authorRole,
      content: trimmed,
      mentions,
      kind: options.kind ?? "message"
    });
    await this.ctx.sessions.flush(root.session);
    const wokenByWait = this.notifyWaiters(root, post);
    const dispatchTargets = resolveDispatchTargets(mentions, authorName, activeNames);
    const delivered = [...wokenByWait];
    const deliveredSet = new Set(wokenByWait);
    const senderAgent = isUser ? root : caller;
    for (const targetName of dispatchTargets) {
      if (deliveredSet.has(targetName)) continue;
      const target = activeMembers.find((m) => m.name === targetName);
      if (!target) continue;
      const targetState = this.computeMemberState(target);
      const notificationText = `[Swarm Board #${post.seq}] @${authorName} posted:

${trimmed}

(You were @mentioned as @${targetName}. Respond on the shared board using \`swarm_post\` and @mention whoever should act next.)`;
      try {
        if (target.role === "coordinator" && isUser) {
          if (typeof root.steer === "function") {
            root.steer({
              id: `swarm-msg-${post.id}`,
              role: "user",
              content: [{ type: "text", text: notificationText }],
              source: { kind: "user" }
            });
            delivered.push(targetName);
            deliveredSet.add(targetName);
            if (targetState !== "working") {
              this.recordDirectDelivery(target.sessionId, post.seq);
            }
          }
        } else {
          await this.ctx.subagents.sendMessage(
            senderAgent,
            target.sessionId,
            [{ type: "text", text: notificationText }],
            { signal }
          );
          delivered.push(targetName);
          deliveredSet.add(targetName);
          if (targetState !== "working") {
            this.recordDirectDelivery(target.sessionId, post.seq);
          }
        }
      } catch (err) {
        this.appendBoardPost(root, {
          author: "system",
          authorRole: "system",
          content: `Could not wake @${targetName}: ${err instanceof Error ? err.message : String(err)}`,
          mentions: [],
          kind: "system"
        });
      }
    }
    await this.ctx.sessions.flush(root.session);
    return { post, dispatched: delivered, view: await this.getView(root) };
  }
  /**
   * Hot-switch a waiting/stopped worker's (or own) model while preserving its full conversation history.
   */
  async switchModel(caller, params, signal, isUser = false) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const state = this.stateOf(root.session);
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    const targetName = params.name?.trim() || callerName;
    const target = state.members.find((m) => m.name === targetName);
    if (!target) {
      throw new Error(`No swarm member named "${targetName}".`);
    }
    if (target.killed) {
      throw new Error(`Cannot switch model for killed worker "${targetName}".`);
    }
    if (!isUser && callerName !== COORDINATOR_NAME && targetName !== callerName && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} can only change the model of itself or helpers it added.`);
    }
    const liveState = this.computeMemberState(target);
    if (liveState === "working" && targetName !== callerName) {
      throw new Error(`Worker "${targetName}" is currently working. Wait until it is waiting (idle) before switching its model.`);
    }
    const nextModel = await this.resolveModelSpec(caller, params.model);
    const targetAgent = this.ctx.agents.get(target.sessionId);
    if (target.role === "coordinator") {
      if (!targetAgent?.model) {
        throw new Error("Coordinator model selection API is unavailable in this runtime.");
      }
      targetAgent.model.select(nextModel);
      await this.ctx.sessions.flush(targetAgent.session);
    } else if (typeof this.ctx.subagents.selectModel === "function") {
      const authority = isUser ? { kind: "user" } : { kind: "ancestor", agent: callerName === COORDINATOR_NAME ? root : caller };
      await this.ctx.subagents.selectModel(target.sessionId, nextModel, authority, signal);
    } else if (targetAgent?.model) {
      targetAgent.model.select(nextModel);
      await this.ctx.sessions.flush(targetAgent.session);
    } else {
      throw new Error(
        `Worker "${targetName}" is stopped and this DSH runtime does not expose cold subagent model selection. Wake @${targetName} first or upgrade DSH to >=0.2.3.`
      );
    }
    root.session.append(SWARM_EVENT_MEMBER_MODEL, { name: targetName, model: nextModel });
    const modelLabel = `${nextModel.provider}/${nextModel.model}`;
    const reasonSuffix = params.reason ? ` (${params.reason})` : "";
    this.appendBoardPost(root, {
      author: "system",
      authorRole: "system",
      content: `Switched @${targetName} to model \`${modelLabel}\`${reasonSuffix}.`,
      mentions: [targetName],
      kind: "model-switch"
    });
    await this.ctx.sessions.flush(root.session);
    if (target.role === "worker" && targetName !== callerName) {
      try {
        await this.ctx.subagents.sendMessage(
          isUser ? root : caller,
          target.sessionId,
          [{
            type: "text",
            text: `[Swarm System] Your model has been switched to ${modelLabel}${reasonSuffix}. Your conversation history is intact; resume any unfinished work and report on the board via \`swarm_post\`.`
          }],
          { signal }
        );
      } catch {
      }
    }
    const view = await this.getView(root);
    const updated = view.members.find((m) => m.name === targetName);
    return { member: updated, view };
  }
  /**
   * Permanently kill a worker (or a numbered shard group `<name>-1..k`) and delete its
   * provisioned `share`/`branch` workspace. Killing a worker does NOT kill helpers it added.
   */
  async killWorker(caller, name2, isUser = false) {
    const root = this.rootOf(caller);
    const state = this.stateOf(root.session);
    const targetName = name2.trim();
    if (targetName === COORDINATOR_NAME) {
      throw new Error("Cannot kill the coordinator.");
    }
    const exact = state.members.find((m) => m.name === targetName);
    let targets;
    if (exact) {
      if (exact.killed) {
        return { killed: targetName, killedNames: [], cleanedWorkspace: false, view: await this.getView(root) };
      }
      targets = [exact];
    } else {
      const liveNames = state.members.filter((m) => !m.killed && m.role === "worker").map((m) => m.name);
      const groupNames = resolveGroupTargets(targetName, liveNames);
      if (groupNames.length === 0) {
        throw new Error(`No swarm worker named "${targetName}".`);
      }
      targets = groupNames.map((n) => state.members.find((m) => m.name === n && !m.killed)).filter((m) => m !== void 0);
    }
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    for (const target of targets) {
      if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
        throw new Error(`Permission denied: @${callerName} may only kill helpers it added (cannot kill @${target.name}).`);
      }
    }
    const authority = isUser ? { kind: "user" } : { kind: "ancestor", agent: callerName === COORDINATOR_NAME ? root : caller };
    const killedNames = [];
    let hadIsolatedWorkspace = false;
    let allWorkspacesCleaned = true;
    for (const target of targets) {
      this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} was killed while waiting.`);
      try {
        this.ctx.subagents.interrupt(target.sessionId, authority);
      } catch {
      }
      const activation = this.activations.get(target.sessionId);
      if (activation) {
        this.activations.delete(target.sessionId);
        await activation.dispose().catch(() => void 0);
      }
      this.deliveredDirectSeqs.delete(target.sessionId);
      this.postedInCurrentTurn.delete(target.sessionId);
      let cleanedThis = false;
      if (target.workspaceMode !== "inherit") {
        hadIsolatedWorkspace = true;
        cleanedThis = await cleanupWorkerWorkspace({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          baseCwd: this.cwdOf(root)
        });
        if (!cleanedThis) allWorkspacesCleaned = false;
      }
      root.session.append(SWARM_EVENT_MEMBER_KILLED, { name: target.name, killedAt: Date.now() });
      this.appendBoardPost(root, {
        author: "system",
        authorRole: "system",
        content: `Worker @${target.name} was permanently killed by @${isUser ? "user" : callerName}` + (target.workspaceMode !== "inherit" ? cleanedThis ? " (isolated workspace removed)." : " (warning: isolated workspace could not be fully removed)." : "."),
        mentions: [],
        kind: "kill"
      });
      killedNames.push(target.name);
    }
    await this.ctx.sessions.flush(root.session);
    const cleanedWorkspace = hadIsolatedWorkspace && allWorkspacesCleaned;
    return {
      killed: killedNames.join(", "),
      killedNames,
      cleanedWorkspace,
      view: await this.getView(root)
    };
  }
  /** Softly interrupt a working member's current turn without killing it. */
  async interruptWorker(root, name2) {
    const state = this.stateOf(root.session);
    const target = state.members.find((m) => m.name === name2 && !m.killed);
    if (!target) throw new Error(`No active member named "${name2}".`);
    if (target.role === "coordinator") {
      root.cancel?.("user", { keepInbox: true });
    } else {
      this.ctx.subagents.interrupt(target.sessionId, { kind: "user" });
    }
    return this.getView(root);
  }
  /** Build the dynamic Swarm system-prompt section for coordinator or worker agents. */
  buildPromptSection(agent) {
    if (!agent) return "";
    const root = this.rootOf(agent);
    const state = this.stateOf(root.session);
    if (!state.active) {
      if (agent.id !== root.id) return "";
      return [
        "Swarm orchestration (`swarm`, `swarm_post`, `swarm_read`, `swarm_wait`) is installed.",
        "Only start or use a swarm when the user explicitly invokes `/swarm` or asks you to spin up a multi-agent swarm."
      ].join("\n");
    }
    const selfName = this.rosterNameOf(agent);
    const selfRecord = state.members.find((m) => m.name === selfName);
    const activeMembers = state.members.filter((m) => !m.killed);
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
    const selfReadSeq = selfRecord?.lastReadSeq ?? 0;
    const selfUnread = state.posts.filter((p) => p.seq > selfReadSeq).length;
    const rosterLines = activeMembers.map((m) => {
      const liveState = this.computeMemberState(m);
      const modelStr = m.model ? `${m.model.provider}/${m.model.model}` : "default";
      const wsInfo = m.workspaceMode === "inherit" ? "inherit" : `${m.workspaceMode}:${m.gitBranch ?? m.workspacePath}`;
      const unreadCount = state.posts.filter((p) => p.seq > (m.lastReadSeq ?? 0)).length;
      const parkHint = m.waitSince !== void 0 && m.wakeMode && m.wakeMode !== "working" ? `, parked=${m.wakeMode}@#${m.waitSince}` : "";
      return `- @${m.name} (${m.role}, ${liveState}, model=${modelStr}, workspace=${wsInfo}, unread=${unreadCount}${parkHint})`;
    });
    const recentBoard = state.posts.slice(-8).map((p) => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 280)}`);
    const lines = [
      `## Active Swarm: "${state.title}"`,
      `Your roster name is \`@${selfName}\` (role: ${selfName === COORDINATOR_NAME ? "coordinator" : "worker"}).`,
      `Board head: #${head} (your last_read_seq: #${selfReadSeq}, unread: ${selfUnread}).`,
      ...selfRecord?.spawnedBy ? [`You were spawned by \`@${selfRecord.spawnedBy}\`. Report back to \`@${selfRecord.spawnedBy}\` on the board when done.`] : [],
      ...selfRecord?.workspaceMode && selfRecord.workspaceMode !== "inherit" ? [`Your isolated workspace (${selfRecord.workspaceMode}) is at \`${selfRecord.workspacePath}\` on branch \`${selfRecord.gitBranch ?? "HEAD"}\`.`] : [],
      "",
      "### Swarm Roster",
      ...rosterLines,
      "",
      "### Shared Message Board Rules",
      "- Use `swarm_post` to post progress, questions, or results to the public shared board.",
      "- `@<name>` is a wakeup doorbell (not a CC). Supports exact names, shard group prefixes (`@coder` wakes `coder-1..k`), and `@all`.",
      "- Use `swarm_read({ since, limit, seqs })` to read full board history from any `#seq` without losing old posts; reference earlier posts by `#seq` rather than repeating them.",
      '- Use `swarm_wait({ since, mentions_only })` to block for the next relevant post instead of polling `swarm({ action: "status" })` in a loop (pass the highest `#seq` you have actually read).',
      '- Use `swarm` with `action: "status" | "models" | "add" | "model" | "kill" | "title"` to manage workers (`kill` also accepts a group prefix like `coder`).',
      '- Note: `workspace: "share"` creates a git worktree starting from `HEAD` (uncommitted changes in the parent working tree are not copied).',
      '- Workers may add helpers (`action: "add"`) and manage only helpers they added; `coordinator` manages everyone.',
      "- Live worker cap is " + state.maxLiveWorkers + " (waiting/stopped workers still count until killed). Killed names cannot be reused; always land/merge work before `kill`."
    ];
    if (recentBoard.length > 0) {
      lines.push("", "### Recent Board Activity", ...recentBoard);
    }
    return lines.join("\n");
  }
  // ---- Internal helpers ----
  async buildFullView(root, includeModels) {
    const state = this.stateOf(root.session);
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
    const postStats = /* @__PURE__ */ new Map();
    for (const post of state.posts) {
      const prev = postStats.get(post.author);
      if (prev) {
        prev.count += 1;
        prev.lastSeq = post.seq;
      } else {
        postStats.set(post.author, { count: 1, lastSeq: post.seq });
      }
    }
    const members = state.members.map((member) => {
      const live = this.ctx.agents.get(member.sessionId);
      const currentModel = live?.model?.current() ?? member.model ?? this.modelRefOf(live);
      const modelLabel = currentModel ? `${currentModel.provider}/${currentModel.model}` : "default";
      const lastReadSeq = member.lastReadSeq ?? 0;
      const unread = member.killed ? 0 : state.posts.filter((p) => p.seq > lastReadSeq).length;
      const stats = postStats.get(member.name);
      return {
        name: member.name,
        sessionId: member.sessionId,
        role: member.role,
        ...member.spawnedBy ? { spawnedBy: member.spawnedBy } : {},
        backend: member.backend,
        ...currentModel ? { model: currentModel } : {},
        workspaceMode: member.workspaceMode,
        workspacePath: member.workspacePath,
        ...member.gitBranch ? { gitBranch: member.gitBranch } : {},
        ...member.brief ? { brief: member.brief } : {},
        ...member.forkedFrom ? { forkedFrom: member.forkedFrom } : {},
        createdAt: member.createdAt,
        ...member.killedAt !== void 0 ? { killedAt: member.killedAt } : {},
        ...member.lastReadSeq !== void 0 ? { lastReadSeq: member.lastReadSeq } : {},
        ...member.lastNudgedSeq !== void 0 ? { lastNudgedSeq: member.lastNudgedSeq } : {},
        ...member.waitSince !== void 0 ? { waitSince: member.waitSince } : {},
        ...member.wakeMode ? { wakeMode: member.wakeMode } : {},
        state: this.computeMemberState(member),
        modelLabel,
        unread,
        postCount: stats?.count ?? 0,
        ...stats ? { lastPostSeq: stats.lastSeq } : {}
      };
    });
    const liveWorkers = state.members.filter((m) => m.role === "worker" && !m.killed).length;
    const stallWarning = this.computeStallWarning(state, members);
    const etag = this.computeViewEtag(state, members, head, stallWarning);
    const availableModels = includeModels ? await this.listModels(root, true) : void 0;
    return {
      sessionId: root.id,
      active: state.active,
      title: state.title,
      maxLiveWorkers: state.maxLiveWorkers,
      liveWorkers,
      head,
      totalPosts: state.posts.length,
      etag,
      ...stallWarning ? { stallWarning } : {},
      members,
      posts: state.posts,
      ...availableModels ? { availableModels } : {}
    };
  }
  computeViewEtag(state, members, head, stallWarning) {
    const memberSig = members.map((m) => `${m.name}:${m.state}:${m.modelLabel}:${m.lastReadSeq ?? 0}:${m.waitSince ?? ""}:${m.wakeMode ?? ""}`).join("|");
    const raw = `${state.active ? 1 : 0}|${state.title}|${state.maxLiveWorkers}|${head}|${state.posts.length}|${stallWarning ?? ""}|${memberSig}`;
    return createHash("sha256").update(raw).digest("hex").slice(0, 32);
  }
  /** Lightweight stall detector (cheap monitor equivalent without an extra LLM worker). */
  computeStallWarning(state, members) {
    if (!state.active || state.posts.length === 0) return void 0;
    const liveMembers = members.filter((m) => m.state !== "killed");
    const liveWorkers = liveMembers.filter((m) => m.role === "worker");
    if (liveWorkers.length === 0) return void 0;
    if (liveMembers.some((m) => m.state === "working")) return void 0;
    const lastNonSystem = [...state.posts].reverse().find((p) => p.kind === "message" || p.kind === "brief");
    if (!lastNonSystem) return void 0;
    if (lastNonSystem.author === COORDINATOR_NAME && /^\s*\[done\]/i.test(lastNonSystem.content)) {
      return void 0;
    }
    const activeNames = liveMembers.map((m) => m.name);
    for (const member of liveMembers) {
      const lastRead = member.lastReadSeq ?? 0;
      const unreadMention = [...state.posts].reverse().find(
        (p) => p.seq > lastRead && p.author !== member.name && (p.kind === "message" || p.kind === "brief") && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(member.name)
      );
      if (unreadMention) {
        return `Possible stall: all members are idle, and @${member.name} has an unread mention in #${unreadMention.seq}.`;
      }
    }
    if (lastNonSystem.author !== COORDINATOR_NAME) {
      return `Possible stall: all workers are idle after #${lastNonSystem.seq} from @${lastNonSystem.author}; @coordinator may need to assign next steps or wrap up.`;
    }
    return void 0;
  }
  postMatchesWaiter(post, memberName, mentionsOnly, activeMemberNames) {
    if (post.author === memberName) return false;
    if (post.kind === "system" || post.kind === "kill" || post.kind === "model-switch") return false;
    if (!mentionsOnly) return true;
    return resolveDispatchTargets(post.mentions, post.author, activeMemberNames).includes(memberName);
  }
  notifyWaiters(root, post) {
    const bucket = this.waiters.get(root.id);
    const woken = /* @__PURE__ */ new Set();
    if (!bucket || bucket.size === 0) return woken;
    const state = this.stateOf(root.session);
    const activeNames = state.members.filter((m) => !m.killed).map((m) => m.name);
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : post.seq;
    for (const waiter of [...bucket]) {
      if (post.seq <= waiter.since) continue;
      if (!this.postMatchesWaiter(post, waiter.memberName, waiter.mentionsOnly, activeNames)) continue;
      waiter.cleanup();
      woken.add(waiter.memberName);
      this.recordMemberRead(root, waiter.memberName, head);
      this.recordMemberWait(root, waiter.memberName, "working");
      const posts = state.posts.filter((p) => p.seq > waiter.since);
      waiter.resolve({
        woken: true,
        immediate: false,
        head,
        since: waiter.since,
        posts
      });
    }
    return woken;
  }
  rejectWaitersForMember(rootId, memberName, message) {
    const bucket = this.waiters.get(rootId);
    if (!bucket) return;
    for (const waiter of [...bucket]) {
      if (waiter.memberName !== memberName) continue;
      waiter.cleanup();
      waiter.reject(new Error(message));
    }
  }
  recordMemberRead(root, name2, seq) {
    if (seq <= 0) return;
    const state = this.stateOf(root.session);
    const member = state.members.find((m) => m.name === name2);
    if (!member || (member.lastReadSeq ?? 0) >= seq) return;
    root.session.append(SWARM_EVENT_MEMBER_READ, { name: name2, seq });
  }
  recordMemberNudged(root, name2, seq) {
    if (seq <= 0) return;
    const state = this.stateOf(root.session);
    const member = state.members.find((m) => m.name === name2);
    if (!member || (member.lastNudgedSeq ?? 0) >= seq) return;
    root.session.append(SWARM_EVENT_MEMBER_NUDGED, { name: name2, seq });
  }
  recordMemberWait(root, name2, wakeMode, waitSince) {
    root.session.append(SWARM_EVENT_MEMBER_WAIT, {
      name: name2,
      wakeMode,
      ...waitSince !== void 0 ? { waitSince } : {}
    });
  }
  recordDirectDelivery(sessionId, seq) {
    let set = this.deliveredDirectSeqs.get(sessionId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.deliveredDirectSeqs.set(sessionId, set);
    }
    set.add(seq);
  }
  checkRateLimit(rootId, authorName) {
    if (this.rateLimitPerMinute <= 0) return;
    const now = Date.now();
    const cutoff = now - 6e4;
    const key = `${rootId}:${authorName}`;
    const prev = this.postRateWindows.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= this.rateLimitPerMinute) {
      throw new Error(
        `Board rate limit exceeded for @${authorName} (${this.rateLimitPerMinute} posts/min). Wait briefly or batch your updates into a single \`swarm_post\`.`
      );
    }
    recent.push(now);
    this.postRateWindows.set(key, recent);
  }
  appendBoardPost(root, input) {
    const state = this.stateOf(root.session);
    const post = {
      id: `post-${state.nextPostSeq}-${randomBytes2(3).toString("hex")}`,
      seq: state.nextPostSeq,
      author: input.author,
      authorRole: input.authorRole,
      content: input.content,
      mentions: [...input.mentions],
      kind: input.kind,
      timestamp: Date.now()
    };
    root.session.append(SWARM_EVENT_POST, { post });
    return post;
  }
  cwdOf(agent) {
    const wd = this.ctx.get("workingDirectory");
    return wd?.get(agent.session) ?? agent.session.header.cwd ?? process.cwd();
  }
  modelRefOf(agent) {
    if (!agent) return void 0;
    const cur = agent.model?.current();
    if (cur?.provider && cur.model) {
      return {
        provider: cur.provider,
        model: cur.model,
        ...cur.reasoningEffort ? { reasoningEffort: cur.reasoningEffort } : {}
      };
    }
    if (agent.options?.provider && agent.options.model) {
      return {
        provider: agent.options.provider,
        model: agent.options.model,
        ...agent.options.reasoningEffort ? { reasoningEffort: agent.options.reasoningEffort } : {}
      };
    }
    return void 0;
  }
  /** Resolve `provider/model`, raw model id, or display name against available models. */
  async resolveModelSpec(caller, raw) {
    const spec = raw.trim();
    if (!spec) throw new Error("Model specifier must not be empty.");
    const catalog = await this.listModels(caller, true);
    const lower = spec.toLowerCase();
    const byDisplay = catalog.find((m) => m.display.toLowerCase() === lower);
    if (byDisplay) return { provider: byDisplay.provider, model: byDisplay.id };
    const byId = catalog.find((m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower);
    if (byId) return { provider: byId.provider, model: byId.id };
    const slash = spec.indexOf("/");
    if (slash > 0 && slash < spec.length - 1) {
      return { provider: spec.slice(0, slash), model: spec.slice(slash + 1) };
    }
    const current = this.modelRefOf(caller);
    if (current) {
      return { provider: current.provider, model: spec };
    }
    throw new Error(`Unknown model "${spec}". Run \`swarm({ action: "models", all: true })\` to list available models.`);
  }
  buildWorkerInitialPrompt(info) {
    const lines = [
      `You are worker \`@${info.workerName}\` in Swarm "${info.title}".`,
      `Spawned by: \`@${info.spawnedBy}\`.`,
      `Workspace (${info.workspaceMode}): \`${info.workspacePath}\`${info.gitBranch ? ` (branch: \`${info.gitBranch}\`)` : ""}.`,
      "",
      `### Assignment (Board #${info.boardSeq})`,
      info.assignment,
      "",
      "### Collaboration Protocol",
      `- Post updates, questions, and final deliverables to the shared board using \`swarm_post\`.`,
      `- Always \`@${info.spawnedBy}\` (or other relevant members) when you need someone to review, merge, or act next.`,
      `- Use \`swarm_read({ since })\` to read earlier or missed board messages by \`#seq\`, and \`swarm_wait({ since })\` to wait for the next mention instead of polling.`,
      `- You can inspect teammates with \`swarm({ action: "status" })\` or spawn helpers with \`swarm({ action: "add", ... })\`.`
    ];
    if (info.recentPosts.length > 1) {
      lines.push(
        "",
        "### Recent Shared Board Context",
        ...info.recentPosts.slice(0, -1).map((p) => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 300)}`)
      );
    }
    return lines.join("\n");
  }
  watchActivation(activation) {
    void activation.result.then(() => {
    }, () => {
    });
  }
  /**
   * Auto-mirror a swarm worker's final assistant output onto the shared board
   * if the worker ended its turn without explicitly calling `swarm_post`,
   * then run lightweight park-guard compensation for any unread `@mentions`.
   */
  async handleSubagentEnd(info) {
    const didPostExplicitly = this.postedInCurrentTurn.has(info.id);
    if (didPostExplicitly) {
      this.postedInCurrentTurn.delete(info.id);
    }
    const text = (info.lastAssistantMessage ?? []).filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").trim();
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session);
      if (!state.active) continue;
      const member = state.members.find((m) => m.sessionId === info.id && !m.killed);
      if (!member) continue;
      let didRespond = didPostExplicitly;
      if (!didPostExplicitly && text) {
        const activeMembers = state.members.filter((m) => !m.killed);
        const activeNames2 = new Set(activeMembers.map((m) => m.name));
        const mentions = extractMentions(text, activeNames2);
        const fallbackMention = mentions.length > 0 ? mentions : member.spawnedBy ? [member.spawnedBy] : [COORDINATOR_NAME];
        const content = mentions.length > 0 ? text : `@${fallbackMention[0]} ${text}`;
        const post = this.appendBoardPost(agent, {
          author: member.name,
          authorRole: "worker",
          content,
          mentions: fallbackMention,
          kind: "message"
        });
        await this.ctx.sessions.flush(agent.session);
        didRespond = true;
        const wokenByWait = this.notifyWaiters(agent, post);
        const targets = resolveDispatchTargets(
          fallbackMention,
          member.name,
          activeMembers.map((m) => m.name)
        );
        const workerAgent = this.ctx.agents.get(member.sessionId) ?? agent;
        for (const targetName of targets) {
          if (wokenByWait.has(targetName)) continue;
          const target = activeMembers.find((m) => m.name === targetName);
          if (!target) continue;
          const targetState = this.computeMemberState(target);
          try {
            await this.ctx.subagents.sendMessage(
              workerAgent,
              target.sessionId,
              [{
                type: "text",
                text: `[Swarm Board #${post.seq}] @${member.name} reported:

${content}`
              }],
              { signal: new AbortController().signal }
            );
            if (targetState !== "working") {
              this.recordDirectDelivery(target.sessionId, post.seq);
            }
          } catch {
          }
        }
      }
      const directDelivered = this.deliveredDirectSeqs.get(info.id);
      if (didRespond && directDelivered && directDelivered.size > 0) {
        let maxDelivered = 0;
        for (const seq of directDelivered) {
          if (seq > maxDelivered) maxDelivered = seq;
        }
        directDelivered.clear();
        if (maxDelivered > 0) {
          this.recordMemberRead(agent, member.name, maxDelivered);
          await this.ctx.sessions.flush(agent.session);
        }
      }
      const latestState = this.stateOf(agent.session);
      const latestMember = latestState.members.find((m) => m.name === member.name && !m.killed);
      if (!latestMember) return;
      const lastRead = latestMember.lastReadSeq ?? 0;
      const lastNudged = latestMember.lastNudgedSeq ?? 0;
      const activeNames = latestState.members.filter((m) => !m.killed).map((m) => m.name);
      const unreadMentions = latestState.posts.filter(
        (p) => p.seq > lastRead && p.seq > lastNudged && p.author !== member.name && (p.kind === "message" || p.kind === "brief") && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(member.name)
      );
      if (unreadMentions.length > 0) {
        const newestUnread = unreadMentions[unreadMentions.length - 1];
        this.recordMemberNudged(agent, member.name, newestUnread.seq);
        await this.ctx.sessions.flush(agent.session);
        const seqList = unreadMentions.map((p) => `#${p.seq} (@${p.author})`).join(", ");
        const preview = unreadMentions.slice(-3).map((p) => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 240)}`).join("\n");
        try {
          await this.ctx.subagents.sendMessage(
            agent,
            latestMember.sessionId,
            [{
              type: "text",
              text: `[Swarm Park Guard] You ended your turn with unread board message(s) mentioning you: ${seqList}.

${preview}

Read full context with \`swarm_read({ since: ${lastRead} })\` and reply via \`swarm_post\` if action is needed.`
            }],
            { signal: new AbortController().signal }
          );
        } catch {
        }
      }
      return;
    }
  }
};

// src/host/tools.ts
function requireAgent(agent, toolName) {
  if (!agent) {
    throw new Error(`${toolName} requires an active calling Agent.`);
  }
  return agent;
}
function asString(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
function asPositiveInt(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : void 0;
}
function asNonNegativeInt(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : void 0;
}
function asPositiveIntArray(value) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "number" && Number.isInteger(item) && item >= 1)) {
    throw new Error("`seqs` must be an array of positive integers.");
  }
  return value;
}
function asStringArray(value) {
  if (!Array.isArray(value)) return void 0;
  if (!value.every((item) => typeof item === "string")) {
    throw new Error("`tasks` must be an array of strings.");
  }
  return value;
}
function asWorkspaceMode(value) {
  if (value === void 0) return void 0;
  if (value === "inherit" || value === "share" || value === "branch") return value;
  throw new Error(`Invalid workspace mode ${JSON.stringify(value)}; expected "inherit", "share", or "branch".`);
}
function registerSwarmTools(ctx, swarm) {
  const swarmTool = {
    name: "swarm",
    environment: "independent",
    description: 'Manage the multi-agent Swarm on the shared message board. Actions: `add` spawns one or more workers (single `name`, homogeneous `n`, or sharded `tasks[]`) and posts `brief` publicly as an @mention; pass `workspace: "share"` for an isolated git worktree starting from `HEAD` (uncommitted working-tree edits are not copied), `"branch"` for an isolated clone, or omit (`"inherit"`) for read-only work; pass `fork: "<member>"` (or `"coordinator"`) to inherit that member\'s conversation history; pass `model` to pin a specific provider/model (defaults to your current model); `status` lists every member, its model, workspace, cursors (`lastReadSeq`, `unread`), live state (`working`, `waiting`, `stopped`, `killed`), and any stall warning (optionally pass `since` to inspect board posts after `#since`); `models` lists available LLM routes (`all: true` for full catalog); `model` hot-switches a waiting worker (or yourself) to another model while preserving conversation history; `kill` permanently destroys a worker (or shard group prefix such as `coder` -> `coder-1..k`) and deletes its `share`/`branch` workspace (land/merge work first! Killed names cannot be reused); `title` names the swarm for the UI (coordinator only).',
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: {
          type: "string",
          enum: ["status", "models", "add", "model", "kill", "title"],
          description: "Lifecycle action to perform."
        },
        name: {
          type: "string",
          description: "Worker roster name (lowercase a-z, 0-9, -, _, max 24 chars) for add, model, or kill."
        },
        brief: {
          type: "string",
          description: "Public assignment posted on the board for `add`: what the worker owns and what done looks like."
        },
        model: {
          type: "string",
          description: "Model route (`provider/model`, model id, or display name) for `add` or `model`."
        },
        workspace: {
          type: "string",
          enum: ["inherit", "share", "branch"],
          description: "Workspace mode for `add`: inherit (shared cwd), share (git worktree), branch (isolated clone)."
        },
        fork: {
          type: "string",
          description: 'Optional existing member name (or "coordinator") whose history the new worker forks from.'
        },
        n: {
          type: "integer",
          minimum: 1,
          description: "Spawn `n` homogeneous workers (`<name>-1` .. `<name>-<n>`) sharing one brief."
        },
        tasks: {
          type: "array",
          items: { type: "string" },
          description: "Per-worker slice targets for sharded `add` (`<name>-1` .. `<name>-<k>`)."
        },
        provider: {
          type: "string",
          description: "Optional DSH subagent backend provider (default `spawn`, or `fork`, `codex`, `claude-code`, `acp`)."
        },
        all: {
          type: "boolean",
          description: "For `models`: return every model across all registered providers."
        },
        title: {
          type: "string",
          description: "Short swarm title for `title`."
        },
        reason: {
          type: "string",
          description: "Optional reason for switching models in `model`."
        },
        since: {
          type: "integer",
          minimum: 0,
          description: "Optional for `status`: return board posts strictly after this `#seq` instead of the default last 10."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    },
    async execute(rawArgs, exec) {
      const args = typeof rawArgs === "object" && rawArgs !== null ? rawArgs : {};
      const caller = requireAgent(exec.agent, "swarm");
      const action = asString(args.action);
      switch (action) {
        case "status": {
          const root = swarm.rootOf(caller);
          const view = await swarm.getView(root);
          const since = asNonNegativeInt(args.since);
          const selectedPosts = since !== void 0 ? view.posts.filter((p) => p.seq > since).slice(0, 50) : view.posts.slice(-10);
          return JSON.stringify({
            active: view.active,
            title: view.title,
            head: view.head,
            totalPosts: view.totalPosts,
            capacity: `${view.liveWorkers}/${view.maxLiveWorkers} live workers`,
            ...view.stallWarning ? { stallWarning: view.stallWarning } : {},
            members: view.members.map((m) => ({
              name: m.name,
              role: m.role,
              state: m.state,
              model: m.modelLabel,
              workspace: m.workspaceMode,
              ...m.gitBranch ? { branch: m.gitBranch } : {},
              workspacePath: m.workspacePath,
              ...m.spawnedBy ? { spawnedBy: m.spawnedBy } : {},
              backend: m.backend,
              lastReadSeq: m.lastReadSeq ?? 0,
              unread: m.unread,
              ...m.waitSince !== void 0 && m.wakeMode && m.wakeMode !== "working" ? { parkedOn: `${m.wakeMode} after #${m.waitSince}` } : {},
              ...m.lastPostSeq !== void 0 ? { lastPostSeq: m.lastPostSeq } : {}
            })),
            recentPosts: selectedPosts.map((p) => ({
              seq: p.seq,
              author: p.author,
              mentions: p.mentions,
              content: p.content
            }))
          }, null, 2);
        }
        case "models": {
          const models = await swarm.listModels(caller, args.all === true);
          if (models.length === 0) return "No models advertised by registered LLM providers.";
          return models.map((m) => `${m.display} \u2014 ${m.name}${m.description ? `: ${m.description}` : ""}`).join("\n");
        }
        case "title": {
          const title = asString(args.title);
          if (!title) throw new Error('`title` is required for action="title".');
          const view = await swarm.setTitle(caller, title);
          return `Swarm title set to "${view.title}".`;
        }
        case "add": {
          const name2 = asString(args.name);
          const brief = asString(args.brief);
          if (!name2) throw new Error('`name` is required for action="add".');
          if (!brief) throw new Error('`brief` is required for action="add".');
          const { spawned, view } = await swarm.addWorkers(caller, {
            name: name2,
            brief,
            ...asString(args.model) ? { model: asString(args.model) } : {},
            ...asWorkspaceMode(args.workspace) ? { workspace: asWorkspaceMode(args.workspace) } : {},
            ...asString(args.fork) ? { fork: asString(args.fork) } : {},
            ...asPositiveInt(args.n) !== void 0 ? { n: asPositiveInt(args.n) } : {},
            ...asStringArray(args.tasks) ? { tasks: asStringArray(args.tasks) } : {},
            ...asString(args.provider) ? { provider: asString(args.provider) } : {}
          }, exec.signal);
          const summary = spawned.map((m) => `- @${m.name} [${m.state}] model=${m.modelLabel} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ""} cwd=${m.workspacePath}`).join("\n");
          return `Spawned ${spawned.length} worker(s) (${view.liveWorkers}/${view.maxLiveWorkers} live):
${summary}`;
        }
        case "model": {
          const model = asString(args.model);
          if (!model) throw new Error('`model` is required for action="model".');
          const { member } = await swarm.switchModel(caller, {
            ...asString(args.name) ? { name: asString(args.name) } : {},
            model,
            ...asString(args.reason) ? { reason: asString(args.reason) } : {}
          }, exec.signal);
          return `Switched @${member.name} to model ${member.modelLabel} (conversation history preserved).`;
        }
        case "kill": {
          const name2 = asString(args.name);
          if (!name2) throw new Error('`name` is required for action="kill".');
          const { killed, killedNames, cleanedWorkspace, view } = await swarm.killWorker(caller, name2);
          if (killedNames.length === 0) {
            return `Worker @${killed} was already killed. Live workers: ${view.liveWorkers}/${view.maxLiveWorkers}.`;
          }
          const formatted = killedNames.map((n) => `@${n}`).join(", ");
          return `Permanently killed ${formatted}${cleanedWorkspace ? " and removed isolated workspace(s)" : ""}. Live workers: ${view.liveWorkers}/${view.maxLiveWorkers}.`;
        }
        default:
          throw new Error(`Unknown swarm action ${JSON.stringify(action)}. Expected: status, models, add, model, kill, title.`);
      }
    }
  };
  const swarmPostTool = {
    name: "swarm_post",
    environment: "independent",
    description: "Post a public message to the Swarm shared message board. Include `@<member>` (exact name like `@coordinator`, `@worker-1`, shard group prefix like `@coder` for `coder-1..k`, or `@all`) to wake sleeping/waiting members or steer active ones.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["message"],
      properties: {
        message: {
          type: "string",
          description: "Message text to post on the shared board. Include @mentions for members who should respond or act."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }]
    },
    async execute(rawArgs, exec) {
      const args = typeof rawArgs === "object" && rawArgs !== null ? rawArgs : {};
      const caller = requireAgent(exec.agent, "swarm_post");
      const message = asString(args.message);
      if (!message) throw new Error("`message` is required.");
      const { post, dispatched } = await swarm.postToBoard(caller, message, exec.signal);
      const routed = dispatched.length > 0 ? `Woke/notified: ${dispatched.map((n) => `@${n}`).join(", ")}.` : "Posted publicly (no @mentions routed).";
      return `Board #${post.seq} posted by @${post.author}. ${routed}`;
    }
  };
  const swarmReadTool = {
    name: "swarm_read",
    environment: "independent",
    description: "Read messages from the full append-only Swarm message board, oldest first, and advance your `lastReadSeq` cursor. Pass `since` to read only messages posted after a sequence number, or `seqs` to read specific `#seq` references (ignoring `since` and `limit`). Without `since` or `seqs`, returns the most recent messages.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        since: {
          type: "integer",
          minimum: 0,
          description: "Return oldest messages with sequence number strictly greater than `since` (0 reads from the beginning)."
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 200,
          description: "Maximum number of messages to return (default 20, max 200)."
        },
        seqs: {
          type: "array",
          items: { type: "integer", minimum: 1 },
          description: "Return only messages matching these exact sequence numbers, ignoring `since` and `limit`."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    },
    async execute(rawArgs, exec) {
      const args = typeof rawArgs === "object" && rawArgs !== null ? rawArgs : {};
      const caller = requireAgent(exec.agent, "swarm_read");
      const since = asNonNegativeInt(args.since);
      const limit = asPositiveInt(args.limit);
      const seqs = asPositiveIntArray(args.seqs);
      const result = await swarm.readBoard(caller, {
        ...since !== void 0 ? { since } : {},
        ...limit !== void 0 ? { limit } : {},
        ...seqs ? { seqs } : {}
      });
      return JSON.stringify({
        head: result.head,
        totalPosts: result.totalPosts,
        lastReadSeq: result.lastReadSeq,
        unread: result.unread,
        messages: result.posts.map((p) => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: p.content,
          timestamp: p.timestamp
        }))
      }, null, 2);
    }
  };
  const swarmWaitTool = {
    name: "swarm_wait",
    environment: "independent",
    description: 'Block the current turn until another swarm member posts a relevant message after `since` (instead of polling `swarm({ action: "status" })`). If a matching post already arrived after `since`, returns immediately (`wait_check` prevents lost wakeups). Pass the highest `#seq` you have actually seen as `since` (not the board head) so messages posted while you were working are not missed. Note: in DSH this tool holds the current turn open until woken or interrupted.',
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["since"],
      properties: {
        since: {
          type: "integer",
          minimum: 0,
          description: "Wake for messages posted strictly after this sequence number (pass the highest #seq you have seen; 0 waits for the whole board)."
        },
        mentions_only: {
          type: "boolean",
          description: "If true (default), wake only when called by name, shard prefix, or `@all`. Set false to wake on any non-system board post."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    },
    async execute(rawArgs, exec) {
      const args = typeof rawArgs === "object" && rawArgs !== null ? rawArgs : {};
      const caller = requireAgent(exec.agent, "swarm_wait");
      const since = asNonNegativeInt(args.since);
      if (since === void 0) {
        throw new Error("`since` (non-negative integer) is required for swarm_wait.");
      }
      const mentionsOnly = args.mentions_only !== false;
      const result = await swarm.waitForBoard(caller, {
        since,
        mentionsOnly,
        signal: exec.signal
      });
      return JSON.stringify({
        woken: result.woken,
        immediate: result.immediate,
        head: result.head,
        since: result.since,
        messages: result.posts.map((p) => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: p.content,
          timestamp: p.timestamp
        }))
      }, null, 2);
    }
  };
  ctx.tools.register(swarmTool);
  ctx.tools.register(swarmPostTool);
  ctx.tools.register(swarmReadTool);
  ctx.tools.register(swarmWaitTool);
  const order = typeof ctx.systemPrompt.getSectionOrder === "function" ? ctx.systemPrompt.getSectionOrder("TEAM_POLICY") + 1 : 650;
  ctx.systemPrompt.section({
    name: "swarm:board",
    order,
    retirement: "Swarm mode is no longer active in this session.",
    text: ({ agent }) => swarm.buildPromptSection(agent)
  });
}

// src/host/index.ts
var name = "dsh-plugin-swarm";
var inject = [
  "agents",
  "sessions",
  "sessionProjections",
  "subagents",
  "tools",
  "systemPrompt"
];
async function apply(ctx, config = {}) {
  const swarm = new SwarmService(ctx, config);
  await swarm.init();
  if (typeof ctx.provide === "function") {
    ctx.provide("swarm", swarm);
  }
  registerSwarmTools(ctx, swarm);
  registerSwarmCommand(ctx, swarm);
  registerSwarmRoutes(ctx, swarm);
}
export {
  COORDINATOR_NAME,
  RESERVED_NAMES,
  SWARM_EVENT_ACTIVATE,
  SWARM_EVENT_MEMBER_ADDED,
  SWARM_EVENT_MEMBER_KILLED,
  SWARM_EVENT_MEMBER_MODEL,
  SWARM_EVENT_MEMBER_NUDGED,
  SWARM_EVENT_MEMBER_READ,
  SWARM_EVENT_MEMBER_WAIT,
  SWARM_EVENT_POST,
  SWARM_EVENT_TITLE,
  SWARM_PROJECTION_KEY,
  SWARM_PROJECTION_VERSION,
  SwarmService,
  apply,
  applySwarmEvent,
  cleanupWorkerWorkspace,
  createSwarmProjectionDefinition,
  defaultWorkspaceBaseDir,
  emptySwarmState,
  expandRosterNames,
  extractMentions,
  findGitRepoRoot,
  inject,
  matchesRosterName,
  name,
  provisionWorkerWorkspace,
  resolveDispatchTargets,
  resolveGroupTargets,
  swarmStateSchema,
  swarmWireViewSchema,
  validateWorkerName
};
//# sourceMappingURL=index.js.map
