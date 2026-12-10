// dsh-plugin-swarm host bundle (ESM)

// src/host/command.ts
import { randomUUID } from "node:crypto";
function registerSwarmCommand(ctx, swarm) {
  ctx.inject(["commands"], (commandCtx) => {
    const commands = commandCtx.get("commands");
    if (!commands) return;
    commandCtx.effect(() => commands.register({
      definitionId: "dsh-plugin-swarm/swarm",
      name: "swarm",
      description: "Start or manage a multi-agent Swarm on a shared message board",
      input: { hint: "[status | title <name> | cleanup [--force] | <task to orchestrate>]", attachments: true },
      recordInput: false,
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
          if (attachments.length > 0) {
            return { kind: "error", text: "`/swarm status` does not accept attachments." };
          }
          const view2 = await swarm.getView(root);
          if (!view2.active) {
            return { kind: "success", text: "Swarm is not active in this session yet. Run `/swarm <goal>` to start one." };
          }
          const lines = view2.members.map((m) => {
            const flags = [];
            if (m.isolated) flags.push("isolated");
            if (m.readOnly) flags.push("read-only");
            if (m.phase === "failed") flags.push(`failed${m.lastError ? `: ${m.lastError.slice(0, 80)}` : ""}`);
            if (m.doneSeq !== void 0 && m.state !== "working") flags.push(`done@#${m.doneSeq}`);
            const flagStr = flags.length > 0 ? ` (${flags.join(", ")})` : "";
            const effortStr = m.reasoningEffort ? ` effort=${m.reasoningEffort}` : "";
            return `- @${m.name} (${m.role}) [${m.state}]${flagStr} model=${m.modelLabel}${effortStr} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ""} unread=${m.unread}`;
          });
          const durableLine = view2.durable === false ? "\nWarning: Storage domain unavailable \u2014 swarm state is in-memory only." : "";
          const stallLine = view2.stallWarning ? `
Warning: ${view2.stallWarning}` : "";
          return {
            kind: "success",
            text: `Swarm "${view2.title}" \u2014 ${view2.liveWorkers}/${view2.maxLiveWorkers} live workers (head #${view2.head}, ${view2.totalPosts} posts):
${lines.join("\n")}${durableLine}${stallLine}`
          };
        }
        if (input === "cleanup" || input === "cleanup --force") {
          if (attachments.length > 0) {
            return { kind: "error", text: "`/swarm cleanup` does not accept attachments." };
          }
          const force = input === "cleanup --force";
          const result = await swarm.cleanupOrphanWorkspaces(root, { force });
          if (result.removed.length === 0 && result.skipped.length === 0 && result.failed.length === 0) {
            return { kind: "success", text: "No orphaned swarm workspaces found for this session." };
          }
          const parts = [];
          if (result.removed.length > 0) {
            parts.push(`Removed ${result.removed.length} orphaned workspace(s).`);
          }
          if (result.skipped.length > 0) {
            const detail = result.skipped.map((s) => `${s.path}${s.branch ? ` [${s.branch}]` : ""} (${s.reason})`).join("; ");
            parts.push(
              `Skipped ${result.skipped.length} workspace(s) with unlanded work: ${detail}. Land/merge changes first, or run \`/swarm cleanup --force\` to permanently discard them.`
            );
          }
          if (result.failed.length > 0) {
            parts.push(`Failed to remove ${result.failed.length}: ${result.failed.join(", ")}`);
          }
          return { kind: result.failed.length > 0 ? "error" : "success", text: parts.join(" ") };
        }
        if (input === "title" || input.startsWith("title ")) {
          if (attachments.length > 0) {
            return { kind: "error", text: "`/swarm title` does not accept attachments." };
          }
          const newTitle = input.slice("title".length).trim();
          if (!newTitle) return { kind: "error", text: "Usage: /swarm title <new title>" };
          const view2 = await swarm.setTitle(root, newTitle, true);
          return { kind: "success", text: `Swarm renamed to "${view2.title}".` };
        }
        const view = await swarm.activate(root);
        swarm.markGoalActive?.(root);
        const kickOff = [
          `[Swarm Mode Activated \u2014 "${view.title}"]`,
          "You are `@coordinator`. Follow the Coordinator Playbook in your system prompt and launch this swarm now:",
          "1. Do NOT implement the task yourself \u2014 only run 1\u20132 quick read-only lookups if needed to plan a clean, non-overlapping split (stay lean: usually 2\u20134 workers; pair authors with a read-only verifier).",
          '2. Set a concise swarm title with `swarm({ action: "title", title: "..." })`.',
          '3. Spawn workers with `swarm({ action: "add", name, brief, workspace: "share"|"inherit" })` (`"share"` for parallel authors, `"inherit"` for readers/verifiers). Every `brief` must be self-contained (owned files, do-not-touch boundaries, key context, and done criteria requiring `@coordinator [done] <summary>`). Leave `model` and `provider` unset unless the user explicitly asked.',
          "4. After spawning workers, briefly reply to the user with your plan and end your turn \u2014 worker `@coordinator` posts will wake you automatically. (Avoid calling `swarm_wait` unless you explicitly need to block inside the same turn.)",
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
    }), "dsh-plugin-swarm: /swarm command");
  });
}

// src/host/state.ts
import { z } from "zod";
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
  wakeMode: z.enum(["mentions", "anything", "working"]).optional(),
  phase: z.enum(["starting", "running", "idle", "failed", "killed"]).optional(),
  lastStopReason: z.string().optional(),
  lastError: z.string().optional(),
  failureCount: z.number().int().nonnegative().optional(),
  doneSeq: z.number().int().positive().optional(),
  replacedBy: z.string().min(1).optional(),
  workspaceTransferred: z.boolean().optional(),
  isolated: z.boolean().optional(),
  readOnly: z.boolean().optional(),
  spawnSeq: z.number().int().positive().optional()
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
function upsertMember(members, member) {
  const index = members.findIndex((item) => item.name === member.name);
  if (index < 0) return [...members, member];
  return members.map((item, at) => at === index ? member : item);
}
function patchMember(members, name2, patch) {
  let changed = false;
  const next = members.map((member) => {
    if (member.name !== name2) return member;
    const updated = patch(member);
    if (updated !== member) changed = true;
    return updated;
  });
  return changed ? next : members;
}
function headSeqOf(state) {
  const tailSeq = state.posts.length > 0 ? state.posts[state.posts.length - 1].seq : 0;
  return Math.max(tailSeq, state.nextPostSeq - 1, 0);
}
function withPost(state, post, maxPosts) {
  const appended = [...state.posts, post];
  const posts = maxPosts !== void 0 && maxPosts > 0 && appended.length > maxPosts ? appended.slice(appended.length - maxPosts) : appended;
  return {
    ...state,
    active: true,
    posts,
    nextPostSeq: Math.max(state.nextPostSeq, post.seq + 1)
  };
}

// src/host/store.ts
var SwarmPersistenceError = class extends Error {
  code = "SWARM_PERSISTENCE_UNCONFIRMED";
  constructor(message, options) {
    super(message, options);
    this.name = "SwarmPersistenceError";
  }
};
var SWARM_DOMAIN_SPEC = {
  name: "dsh_plugin_swarm",
  version: 1,
  // One document per root Session: a board write touches that Session's record
  // only, instead of republishing every Session's state on each write.
  layout: "per-record",
  // One corrupt record backs up and skips rather than bricking every session's board.
  invalidRecords: "backup-and-skip",
  tables: { states: { valueSchema: swarmStateSchema } }
};
var SwarmStore = class {
  constructor(defaultMaxLiveWorkers) {
    this.defaultMaxLiveWorkers = defaultMaxLiveWorkers;
  }
  states = /* @__PURE__ */ new Map();
  domain;
  logger;
  pendingWrite = Promise.resolve();
  warned = false;
  lastPersistenceError;
  /** True when backed by an open storage domain with no unrecovered persistence failure. */
  get isDurable() {
    return this.domain !== void 0 && this.lastPersistenceError === void 0;
  }
  /** Most recent storage persistence error message, if any. */
  get lastError() {
    return this.lastPersistenceError;
  }
  /** Open the durable domain (best effort) and hydrate the in-memory index. */
  async open(ctx) {
    this.logger = ctx.get("logger");
    const storage = ctx.get("storageDomain");
    if (!storage) {
      this.lastPersistenceError = "`ctx.storageDomain` is not available in this profile";
      this.warn(this.lastPersistenceError);
      return;
    }
    try {
      const domain = await storage.open(SWARM_DOMAIN_SPEC);
      const table = domain.table("states");
      for (const [rootId, state] of table.entries()) this.states.set(rootId, state);
      this.domain = domain;
      this.lastPersistenceError = void 0;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.lastPersistenceError = `storage domain is unavailable (${msg})`;
      this.warn(this.lastPersistenceError);
    }
  }
  /** Drain pending writes and close the domain so a later plugin mount can reopen it. */
  async close() {
    const domain = this.domain;
    this.domain = void 0;
    await this.pendingWrite.catch(() => void 0);
    if (domain) await domain.close().catch(() => void 0);
  }
  /** Read one root's snapshot, returning an inert empty state when absent. */
  get(rootId) {
    return this.states.get(rootId) ?? emptySwarmState(this.defaultMaxLiveWorkers);
  }
  /**
   * Apply a pure snapshot transition, validating against `swarmStateSchema` before
   * mutating memory so memory and disk can never silently diverge on a schema error.
   * For critical mutations (board posts, kill tombstones, member spawns), call
   * `updateDurable` or `await flush()` to confirm durable storage before returning.
   */
  update(rootId, transition) {
    const { snapshot, write } = this.applyTransition(rootId, transition);
    void write.catch(() => void 0);
    return snapshot;
  }
  /**
   * Apply a snapshot transition and await its durable write.
   * If the storage domain rejects the write, rolls back the in-memory snapshot
   * (when no newer write superseded it) and throws `SwarmPersistenceError` (`SWARM_PERSISTENCE_UNCONFIRMED`).
   */
  async updateDurable(rootId, transition) {
    const { snapshot, write } = this.applyTransition(rootId, transition);
    await write;
    return snapshot;
  }
  /** Wait for all queued writes to settle; rejects if the latest write failed. */
  async flush() {
    await this.pendingWrite;
  }
  applyTransition(rootId, transition) {
    const hadPrevious = this.states.has(rootId);
    const current = this.get(rootId);
    const next = transition(current);
    if (next === current) {
      return { snapshot: current, write: Promise.resolve() };
    }
    const parsed = swarmStateSchema.safeParse(next);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`).join("; ");
      throw new SwarmPersistenceError(
        `Refusing to commit invalid swarm state for ${rootId}: ${detail}`
      );
    }
    this.states.set(rootId, next);
    const write = this.enqueuePersist(rootId, next, hadPrevious ? current : void 0);
    return { snapshot: next, write };
  }
  enqueuePersist(rootId, state, previous) {
    const domain = this.domain;
    if (!domain) return Promise.resolve();
    const write = async () => {
      try {
        await domain.table("states").put(rootId, state);
        if (this.lastPersistenceError !== void 0) {
          this.lastPersistenceError = void 0;
        }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        this.lastPersistenceError = detail;
        if (this.states.get(rootId) === state) {
          if (previous !== void 0) this.states.set(rootId, previous);
          else this.states.delete(rootId);
        }
        this.warn(`failed to persist swarm state for ${rootId}: ${detail}`, true);
        throw new SwarmPersistenceError(
          `Swarm state change could not be persisted (${detail}). Read current state via \`swarm_read\` or \`swarm({ action: "status" })\` before retrying.`,
          { cause: error }
        );
      }
    };
    const resultPromise = this.pendingWrite.then(write, write);
    this.pendingWrite = resultPromise.catch(() => void 0);
    return resultPromise;
  }
  warn(message, alwaysLog = false) {
    if (!alwaysLog && this.warned) return;
    this.warned = true;
    const full = `[dsh-plugin-swarm] ${message}; swarm state will not survive a restart.`;
    if (typeof this.logger?.warn === "function") {
      this.logger.warn(full);
    } else {
      console.warn(full);
    }
  }
};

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
function jsonResponse(body, status = 200, extraHeaders) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...extraHeaders }
  });
}
function stripEtagQuotes(raw) {
  if (!raw) return void 0;
  const trimmed = raw.trim().replace(/^W\//, "").replace(/^"|"$/g, "").trim();
  return trimmed || void 0;
}
function registerSwarmRoutes(ctx, swarm) {
  ctx.inject(["connection"], (connCtx) => {
    const connection = connCtx.get("connection");
    if (!connection) return;
    const lifetime = new AbortController();
    connCtx.effect(() => () => {
      lifetime.abort();
    }, "dsh-plugin-swarm: routes lifetime");
    connCtx.effect(() => connection.fetch.register({
      path: SWARM_STATE_PATH,
      methods: ["GET"],
      requestBody: "buffered",
      fetch: async (request) => {
        if (request.signal?.aborted || lifetime.signal.aborted) {
          return jsonResponse({ ok: false, error: "Request aborted." }, 499);
        }
        try {
          const url = new URL(request.url);
          const sessionId = url.searchParams.get("sessionId")?.trim();
          const includeModels = url.searchParams.get("includeModels") === "1";
          const queryEtag = url.searchParams.get("etag")?.trim() || void 0;
          const headerEtag = stripEtagQuotes(request.headers.get("if-none-match"));
          const etag = queryEtag ?? headerEtag;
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
          if ("unchanged" in payload && !queryEtag && headerEtag) {
            return new Response(null, {
              status: 304,
              headers: { "cache-control": "no-store", etag: `"${payload.etag}"` }
            });
          }
          const responseEtag = "etag" in payload && payload.etag ? { etag: `"${payload.etag}"` } : void 0;
          return jsonResponse({ ok: true, data: payload }, 200, responseEtag);
        } catch (error) {
          const status = error instanceof URIError ? 400 : 500;
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status);
        }
      }
    }), "dsh-plugin-swarm: state route");
    connCtx.effect(() => connection.fetch.register({
      path: SWARM_MESSAGES_PATH,
      methods: ["GET"],
      requestBody: "buffered",
      fetch: async (request) => {
        if (request.signal?.aborted || lifetime.signal.aborted) {
          return jsonResponse({ ok: false, error: "Request aborted." }, 499);
        }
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
          const status = error instanceof URIError ? 400 : 500;
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status);
        }
      }
    }), "dsh-plugin-swarm: messages route");
    connCtx.effect(() => connection.fetch.register({
      path: SWARM_ACTION_PATH,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        try {
          let payload;
          try {
            payload = await request.json();
          } catch {
            return jsonResponse({ ok: false, error: "Invalid JSON request body." }, 400);
          }
          if (!payload || typeof payload !== "object" || typeof payload.sessionId !== "string" || !payload.sessionId.trim()) {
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
                ...typeof payload.reasoningEffort === "string" && payload.reasoningEffort.trim() ? { reasoningEffort: payload.reasoningEffort.trim() } : {},
                ...payload.workspace ? { workspace: payload.workspace } : {},
                ...payload.fork ? { fork: payload.fork } : {},
                ...typeof payload.isolated === "boolean" ? { isolated: payload.isolated } : {},
                ...typeof payload.readOnly === "boolean" ? { readOnly: payload.readOnly } : {},
                ...payload.n !== void 0 ? { n: payload.n } : {},
                ...payload.tasks ? { tasks: payload.tasks } : {},
                ...payload.provider ? { provider: payload.provider } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "model": {
              const hasModel = typeof payload.model === "string" && payload.model.trim() !== "";
              const hasEffort = typeof payload.reasoningEffort === "string" && payload.reasoningEffort.trim() !== "";
              if (!hasModel && !hasEffort) {
                return jsonResponse({ ok: false, error: "Missing `model` or `reasoningEffort`." }, 400);
              }
              const { view } = await swarm.switchModel(root, {
                ...payload.name ? { name: payload.name } : {},
                ...hasModel ? { model: payload.model.trim() } : {},
                ...hasEffort ? { reasoningEffort: payload.reasoningEffort.trim() } : {},
                ...payload.reason ? { reason: payload.reason } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "resume": {
              if (typeof payload.name !== "string") {
                return jsonResponse({ ok: false, error: "Missing `name`." }, 400);
              }
              const { view } = await swarm.resumeWorker(root, {
                name: payload.name,
                ...typeof payload.message === "string" ? { message: payload.message } : {},
                ...typeof payload.model === "string" ? { model: payload.model } : {},
                ...typeof payload.reasoningEffort === "string" && payload.reasoningEffort.trim() ? { reasoningEffort: payload.reasoningEffort.trim() } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "replace": {
              if (typeof payload.name !== "string") {
                return jsonResponse({ ok: false, error: "Missing `name`." }, 400);
              }
              const { view } = await swarm.replaceWorker(root, {
                name: payload.name,
                ...typeof payload.newName === "string" ? { newName: payload.newName } : {},
                ...typeof payload.brief === "string" ? { brief: payload.brief } : {},
                ...typeof payload.model === "string" ? { model: payload.model } : {},
                ...typeof payload.reasoningEffort === "string" && payload.reasoningEffort.trim() ? { reasoningEffort: payload.reasoningEffort.trim() } : {},
                ...typeof payload.preserveWorkspace === "boolean" ? { preserveWorkspace: payload.preserveWorkspace } : {},
                ...typeof payload.isolated === "boolean" ? { isolated: payload.isolated } : {},
                ...typeof payload.readOnly === "boolean" ? { readOnly: payload.readOnly } : {},
                ...typeof payload.provider === "string" ? { provider: payload.provider } : {}
              }, signal, true);
              return jsonResponse({ ok: true, data: view });
            }
            case "kill": {
              const hasName = typeof payload.name === "string" && payload.name.trim() !== "";
              const hasNames = Array.isArray(payload.names) && payload.names.length > 0;
              const hasFilter = payload.filter === "done" || payload.filter === "failed" || payload.filter === "stopped";
              if (!hasName && !hasNames && !hasFilter) {
                return jsonResponse({ ok: false, error: "Missing `name`, `names`, or `filter`." }, 400);
              }
              const { view } = await swarm.killWorker(root, {
                ...hasName ? { name: payload.name } : {},
                ...hasNames ? { names: payload.names } : {},
                ...hasFilter ? { filter: payload.filter } : {},
                ...typeof payload.force === "boolean" ? { force: payload.force } : {},
                isUser: true
              });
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
          const status = error instanceof SwarmPersistenceError ? 500 : 400;
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status);
        }
      }
    }), "dsh-plugin-swarm: action route");
  });
}

// src/host/service.ts
import { createHash, randomBytes as randomBytes2 } from "node:crypto";
import { existsSync as existsSync2 } from "node:fs";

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
function resolveDispatchTargets(mentions, senderName, activeMemberNames, options = {}) {
  const lowerSender = senderName.toLowerCase();
  const targets = [];
  const seen = /* @__PURE__ */ new Set();
  for (const mention of mentions) {
    const lowerMention = mention.toLowerCase();
    if (lowerMention === "all") {
      for (const name2 of activeMemberNames) {
        if (options.excludeFromAll?.has(name2)) continue;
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
function isDonePost(content) {
  return /^(?:\s*(?:@[a-zA-Z0-9][a-zA-Z0-9_-]{0,23}|[*_~]+))*\s*\[done\](?:$|[\s*_~:.,;!?-]|[^\x00-\x7F])/i.test(content);
}
function isCoordinatorDonePost(content) {
  return /^(?:\s*(?:@all\b|[*_~]+))*\s*\[done\](?:$|[\s*_~:.,;!?-]|[^\x00-\x7F])/i.test(content);
}
function suggestReplacementName(originalName, usedNames) {
  const lowerUsed = /* @__PURE__ */ new Set();
  for (const name2 of usedNames) lowerUsed.add(name2.toLowerCase());
  const match = originalName.trim().toLowerCase().match(/^(.+?)(?:-(\d+))?$/);
  const rawBase = match?.[1] || "worker";
  const startNum = match?.[2] ? Math.max(2, Number(match[2]) + 1) : 2;
  for (let num = startNum; num < startNum + 1e3; num += 1) {
    const suffix = `-${num}`;
    const maxBaseLen = Math.max(1, 24 - suffix.length);
    const base = rawBase.slice(0, maxBaseLen).replace(/[-_]+$/, "") || "w";
    const candidate = `${base}${suffix}`;
    if (!lowerUsed.has(candidate) && validateWorkerName(candidate).ok) {
      return candidate;
    }
  }
  for (let i = 1; i < 1e4; i += 1) {
    const candidate = `w-${i}`;
    if (!lowerUsed.has(candidate)) return candidate;
  }
  return `w-${Date.now().toString(36).slice(-6)}`;
}

// src/host/workspace.ts
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, lstat, mkdir, readdir, readFile, rm, rmdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var GIT_TIMEOUT_MS = 6e4;
var GIT_SAFE_CONFIG_ARGS = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false"
];
var REPO_WORKTREE_REL_DIR = ".agents/swarm-worktrees";
async function runGit(args, cwd, timeoutMs = GIT_TIMEOUT_MS) {
  const { stdout } = await execFileAsync("git", [...GIT_SAFE_CONFIG_ARGS, ...args], {
    cwd,
    timeout: timeoutMs,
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
function isSameOrWithinPath(baseDir, targetPath) {
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(targetPath);
  const rel = relative(resolvedBase, resolvedTarget);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
}
function isStrictlyWithinPath(baseDir, targetPath) {
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(targetPath);
  const rel = relative(resolvedBase, resolvedTarget);
  return rel !== "" && rel !== "." && !rel.startsWith("..") && !isAbsolute(rel);
}
function sanitizeSegment(input) {
  return input.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 32) || "swarm";
}
function assertSafeWorkerSegment(workerName) {
  const trimmed = workerName.trim();
  if (!trimmed || trimmed.startsWith("-") || trimmed === "." || trimmed === ".." || /[\\/:]/.test(trimmed) || trimmed.includes("..")) {
    throw new Error(`Invalid worker name ${JSON.stringify(workerName)} for workspace provisioning.`);
  }
  return trimmed;
}
function assertPathWithinBase(baseDir, targetPath) {
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(targetPath);
  if (!isStrictlyWithinPath(resolvedBase, resolvedTarget)) {
    throw new Error(`Resolved workspace path "${resolvedTarget}" escapes base directory "${resolvedBase}".`);
  }
}
function repoWorkspaceBaseDir(repoRoot) {
  return join(repoRoot, ".agents", "swarm-worktrees");
}
function legacyWorkspaceBaseDir() {
  const dshHome = process.env.DSH_HOME?.trim();
  if (dshHome) return join(dshHome, "swarm-workspaces");
  return join(homedir(), ".dsh", "swarm-workspaces");
}
function defaultWorkspaceBaseDir(repoRoot) {
  if (repoRoot) return repoWorkspaceBaseDir(repoRoot);
  return legacyWorkspaceBaseDir();
}
function resolveConfiguredBaseDir(repoRoot, workspaceRootDir) {
  const trimmed = workspaceRootDir?.trim();
  if (!trimmed) return repoWorkspaceBaseDir(repoRoot);
  return isAbsolute(trimmed) ? resolve(trimmed) : resolve(repoRoot, trimmed);
}
async function ensureGitInfoExclude(repoRoot, baseDir) {
  if (!isStrictlyWithinPath(repoRoot, baseDir)) return;
  const relPosix = relative(resolve(repoRoot), resolve(baseDir)).split(sep).join("/").replace(/\/+$/, "");
  if (!relPosix) return;
  const anchoredPattern = `/${relPosix}/`;
  const unanchoredPattern = `${relPosix}/`;
  try {
    const rawCommonDir = await runGit(["rev-parse", "--git-common-dir"], repoRoot);
    if (!rawCommonDir) return;
    const commonDir = resolve(repoRoot, rawCommonDir);
    const infoDir = join(commonDir, "info");
    const excludeFile = join(infoDir, "exclude");
    const existing = await readFile(excludeFile, "utf8").catch(() => "");
    const lines = existing.split(/\r?\n/).map((line) => line.trim());
    if (lines.includes(anchoredPattern) || lines.includes(unanchoredPattern) || lines.includes(relPosix)) {
      return;
    }
    await mkdir(infoDir, { recursive: true });
    const prefix = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    const entry = `${prefix}# Managed by dsh-plugin-swarm (isolated worker workspaces)
${anchoredPattern}
`;
    await appendFile(excludeFile, entry, "utf8");
  } catch {
  }
}
async function detectIsolatedWorkspaceMode(candidateRoot) {
  try {
    const stat = await lstat(join(candidateRoot, ".git"));
    if (stat.isFile()) return "share";
    if (stat.isDirectory()) return "branch";
    return void 0;
  } catch {
    return void 0;
  }
}
async function removeEmptyDir(dir) {
  const remaining = await readdir(dir).catch(() => null);
  if (remaining && remaining.length === 0) {
    await rmdir(dir).catch(() => void 0);
  }
}
async function pruneEmptyWorkspaceAncestors(targetRoot, repoRoot) {
  const sessionDir = dirname(targetRoot);
  await removeEmptyDir(sessionDir);
  if (!repoRoot) return;
  const poolRoot = resolve(repoWorkspaceBaseDir(repoRoot));
  const agentsDir = resolve(repoRoot, ".agents");
  const baseDir = resolve(dirname(sessionDir));
  if (baseDir === poolRoot) {
    await removeEmptyDir(poolRoot);
    await removeEmptyDir(agentsDir);
  }
}
async function resolveIsolatedWorkerRoot(workspacePath, repoRoot) {
  const resolvedWorkspace = resolve(workspacePath);
  const found = await findGitRepoRoot(resolvedWorkspace);
  if (!found) return resolvedWorkspace;
  const resolvedFound = resolve(found);
  if (repoRoot && isSameOrWithinPath(resolvedFound, resolve(repoRoot))) {
    return resolvedWorkspace;
  }
  return resolvedFound;
}
function assertSafeRemovalTarget(candidatePath, repoRoot) {
  if (!repoRoot) return;
  const resolvedCandidate = resolve(candidatePath);
  const resolvedRepo = resolve(repoRoot);
  if (isSameOrWithinPath(resolvedCandidate, resolvedRepo)) {
    throw new Error(`Refusing to remove parent repository or ancestor path "${resolvedCandidate}".`);
  }
  const poolRoot = resolve(repoWorkspaceBaseDir(resolvedRepo));
  const agentsDir = resolve(resolvedRepo, ".agents");
  if (resolvedCandidate === poolRoot || resolvedCandidate === agentsDir) {
    throw new Error(`Refusing to remove workspace pool directory "${resolvedCandidate}".`);
  }
}
async function provisionWorkerWorkspace(options) {
  const { mode, baseCwd, sessionId } = options;
  if (mode === "inherit") {
    return { mode: "inherit", workspacePath: baseCwd };
  }
  const workerName = assertSafeWorkerSegment(options.workerName);
  const repoRoot = await findGitRepoRoot(baseCwd);
  if (repoRoot === void 0) {
    throw new Error(
      `Workspace mode "${mode}" requires a Git repository, but "${baseCwd}" is not inside a Git repo. Use workspace="inherit" instead.`
    );
  }
  const subPath = relative(repoRoot, resolve(baseCwd));
  const sessionSeg = sanitizeSegment(sessionId.slice(0, 12));
  const suffix = randomBytes(3).toString("hex");
  const baseDir = resolveConfiguredBaseDir(repoRoot, options.workspaceRootDir);
  const sessionDir = join(baseDir, sessionSeg);
  const targetRoot = join(sessionDir, `${workerName}-${suffix}`);
  assertPathWithinBase(baseDir, targetRoot);
  const branchName = `swarm/${sessionSeg}/${workerName}-${suffix}`;
  await runGit(["check-ref-format", "--branch", branchName], repoRoot);
  if (mode === "share") {
    const existingRef = await runGit(["show-ref", "--verify", "--quiet", `refs/heads/${branchName}`], repoRoot).then(() => true, () => false);
    if (existingRef) {
      throw new Error(`Branch "${branchName}" already exists; retry provisioning.`);
    }
  }
  await ensureGitInfoExclude(repoRoot, baseDir);
  await mkdir(sessionDir, { recursive: true });
  try {
    if (mode === "share") {
      await runGit(["worktree", "add", "-b", branchName, targetRoot, "HEAD"], repoRoot);
    } else {
      await runGit(["clone", "--local", "--no-hardlinks", "--no-recurse-submodules", repoRoot, targetRoot], repoRoot);
      await runGit(["checkout", "-b", branchName], targetRoot);
    }
  } catch (error) {
    if (mode === "share") {
      await runGit(["worktree", "remove", "--force", targetRoot], repoRoot).catch(() => void 0);
      await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
    }
    await rm(targetRoot, { recursive: true, force: true }).catch(() => void 0);
    await pruneEmptyWorkspaceAncestors(targetRoot, repoRoot);
    throw error;
  }
  const workspacePath = subPath && !subPath.startsWith("..") ? join(targetRoot, subPath) : targetRoot;
  return {
    mode,
    workspacePath,
    provisionedRoot: targetRoot,
    repoRoot,
    gitBranch: branchName
  };
}
async function inspectWorkspaceSafety(options) {
  const { mode, workspacePath, gitBranch, baseCwd } = options;
  if (mode === "inherit") {
    return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 };
  }
  if (!existsSync(workspacePath)) {
    return { safe: true, exists: false, dirtyFiles: 0, unmergedCommits: 0 };
  }
  const repoRoot = await findGitRepoRoot(baseCwd);
  const workerRoot = await resolveIsolatedWorkerRoot(workspacePath, repoRoot);
  const detectedMode = await detectIsolatedWorkspaceMode(workerRoot);
  if (!detectedMode) {
    const entries = await readdir(workerRoot).catch(() => []);
    if (entries.length > 0) {
      return {
        safe: false,
        exists: true,
        dirtyFiles: 0,
        unmergedCommits: 0,
        reason: "isolated workspace is missing .git metadata"
      };
    }
    return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 };
  }
  let dirtyFiles = 0;
  let statusError;
  try {
    const statusOut = await runGit(["status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"], workerRoot);
    if (statusOut !== "") {
      dirtyFiles = statusOut.split("\n").filter((line) => line.trim() !== "").length;
    }
  } catch (err) {
    statusError = `unable to inspect git status (${err instanceof Error ? err.message : String(err)})`;
  }
  if (statusError) {
    return {
      safe: false,
      exists: true,
      dirtyFiles: 0,
      unmergedCommits: 0,
      reason: statusError
    };
  }
  let unmergedCommits = 0;
  let resolvedBranch = gitBranch;
  try {
    if (!resolvedBranch) {
      const headBranch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], workerRoot).catch(() => "");
      if (headBranch && headBranch !== "HEAD") resolvedBranch = headBranch;
    }
    if (mode === "share") {
      if (repoRoot) {
        const ref = resolvedBranch || await runGit(["rev-parse", "HEAD"], workerRoot);
        if (ref) {
          const countRaw = await runGit(["rev-list", "--count", `HEAD..${ref}`], repoRoot);
          const parsed = Number.parseInt(countRaw, 10);
          if (Number.isFinite(parsed) && parsed > 0) unmergedCommits = parsed;
        }
      }
    } else {
      const parentHead = await runGit(["rev-parse", "HEAD"], baseCwd).catch(() => "");
      const baseRef = parentHead || "origin/HEAD";
      const countRaw = await runGit(["rev-list", "--count", `${baseRef}..HEAD`], workerRoot);
      const parsed = Number.parseInt(countRaw, 10);
      if (Number.isFinite(parsed) && parsed > 0) unmergedCommits = parsed;
    }
  } catch {
  }
  if (dirtyFiles > 0 || unmergedCommits > 0) {
    const parts = [];
    if (dirtyFiles > 0) parts.push(`${dirtyFiles} uncommitted file(s)`);
    if (unmergedCommits > 0) {
      parts.push(`${unmergedCommits} unmerged commit(s)${resolvedBranch ? ` on ${resolvedBranch}` : ""}`);
    }
    return {
      safe: false,
      exists: true,
      dirtyFiles,
      unmergedCommits,
      reason: parts.join(", ")
    };
  }
  return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 };
}
async function cleanupWorkerWorkspace(options) {
  const { mode, workspacePath, baseCwd, force = true } = options;
  if (mode === "inherit") return false;
  if (!force) {
    const safety = await inspectWorkspaceSafety({ mode, workspacePath, baseCwd });
    if (!safety.safe) return false;
  }
  const repoRoot = await findGitRepoRoot(baseCwd);
  const workerRepoRoot = await resolveIsolatedWorkerRoot(workspacePath, repoRoot);
  assertSafeRemovalTarget(workerRepoRoot, repoRoot);
  if (mode === "share") {
    if (repoRoot !== void 0) {
      try {
        const removeArgs = force ? ["worktree", "remove", "--force", workerRepoRoot] : ["worktree", "remove", workerRepoRoot];
        await runGit(removeArgs, repoRoot);
        await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
        const removed3 = !existsSync(workerRepoRoot);
        if (removed3) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot);
        return removed3;
      } catch {
        if (!force) return false;
      }
    }
    await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => void 0);
    if (repoRoot !== void 0) {
      await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
    }
    const removed2 = !existsSync(workerRepoRoot);
    if (removed2) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot);
    return removed2;
  }
  await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => void 0);
  const removed = !existsSync(workerRepoRoot);
  if (removed) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot);
  return removed;
}
async function cleanupOrphanWorkspaces(options) {
  const repoRoot = await findGitRepoRoot(options.baseCwd);
  const sessionSeg = sanitizeSegment(options.sessionId.slice(0, 12));
  const baseDirs = [];
  const seenBaseDirs = /* @__PURE__ */ new Set();
  const pushBaseDir = (dir) => {
    const resolved = resolve(dir);
    if (seenBaseDirs.has(resolved)) return;
    seenBaseDirs.add(resolved);
    baseDirs.push(resolved);
  };
  const configuredRoot = options.workspaceRootDir?.trim();
  if (configuredRoot) {
    pushBaseDir(repoRoot ? resolveConfiguredBaseDir(repoRoot, configuredRoot) : resolve(configuredRoot));
  } else {
    if (repoRoot) pushBaseDir(repoWorkspaceBaseDir(repoRoot));
    pushBaseDir(legacyWorkspaceBaseDir());
  }
  const force = options.force === true;
  const normalizedActive = [...options.activeWorkspacePaths].map((p) => resolve(p));
  const isActiveRoot = (candidateRoot) => {
    const resolvedRoot = resolve(candidateRoot);
    const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
    return normalizedActive.some((active) => active === resolvedRoot || active.startsWith(prefix));
  };
  const removed = [];
  const skipped = [];
  const failed = [];
  let inspectedAnyDir = false;
  for (const baseDir of baseDirs) {
    const sessionDir = join(baseDir, sessionSeg);
    if (!existsSync(sessionDir)) continue;
    inspectedAnyDir = true;
    const entries = await readdir(sessionDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const candidateRoot = join(sessionDir, entry.name);
      if (isActiveRoot(candidateRoot)) continue;
      assertSafeRemovalTarget(candidateRoot, repoRoot);
      const detectedMode = await detectIsolatedWorkspaceMode(candidateRoot);
      if (!force && detectedMode) {
        const branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], candidateRoot).then((b) => b && b !== "HEAD" ? b : void 0, () => void 0);
        const safety = await inspectWorkspaceSafety({
          mode: detectedMode,
          workspacePath: candidateRoot,
          ...branch ? { gitBranch: branch } : {},
          baseCwd: options.baseCwd
        });
        if (!safety.safe) {
          skipped.push({
            path: candidateRoot,
            reason: safety.reason ?? "unlanded changes",
            ...branch ? { branch } : {}
          });
          continue;
        }
      }
      if (repoRoot !== void 0 && detectedMode !== "branch") {
        const removeArgs = force ? ["worktree", "remove", "--force", candidateRoot] : ["worktree", "remove", candidateRoot];
        await runGit(removeArgs, repoRoot).catch(() => void 0);
      }
      if (existsSync(candidateRoot)) {
        if (!force && detectedMode === "share") {
          skipped.push({
            path: candidateRoot,
            reason: "git worktree remove refused (worktree may be locked or dirty)"
          });
          continue;
        }
        await rm(candidateRoot, { recursive: true, force: true }).catch(() => void 0);
      }
      if (existsSync(candidateRoot)) {
        failed.push(candidateRoot);
      } else {
        removed.push(candidateRoot);
      }
    }
    await removeEmptyDir(sessionDir);
    if (repoRoot && resolve(baseDir) === resolve(repoWorkspaceBaseDir(repoRoot))) {
      await removeEmptyDir(repoWorkspaceBaseDir(repoRoot));
      await removeEmptyDir(resolve(repoRoot, ".agents"));
    }
  }
  if (repoRoot !== void 0 && inspectedAnyDir) {
    await runGit(["worktree", "prune"], repoRoot).catch(() => void 0);
  }
  return { removed, skipped, failed };
}

// src/host/service.ts
var DEFAULT_WAIT_TIMEOUT_MS = 12e4;
var MAX_WAIT_TIMEOUT_MS = 3e5;
var NORMAL_STOP_REASONS = /* @__PURE__ */ new Set([
  "completed",
  "end_turn",
  "stop",
  "done",
  "idle",
  "success",
  "pause_turn"
]);
var READ_ONLY_BLOCKED_TOOLS = /* @__PURE__ */ new Set([
  "write",
  "edit",
  "multi_edit",
  "multiedit",
  "apply_patch",
  "patch",
  "delete",
  "remove",
  "move",
  "rename",
  "mkdir",
  "notebook_edit",
  "write_file",
  "edit_file",
  "delete_file",
  "create_file",
  "remove_file",
  "move_file",
  "rename_file",
  "replace_file_content",
  "multi_replace_file_content",
  "write_to_file",
  "append_file",
  "save_file",
  "patch_file",
  "str_replace_editor",
  "insert_text"
]);
var READ_ONLY_BLOCKED_TOOL_PREFIXES = [
  "write_",
  "edit_",
  "delete_",
  "create_",
  "remove_",
  "move_",
  "rename_",
  "patch_",
  "apply_patch"
];
var READ_ONLY_BLOCKED_TOOL_KINDS = /* @__PURE__ */ new Set(["edit", "delete", "move"]);
var SHELL_TOOL_NAMES = /* @__PURE__ */ new Set(["bash", "pwsh", "powershell", "shell", "run_command", "terminal", "pty"]);
function stripShellQuotedStrings(command) {
  return command.replace(/'[^']*'/g, "''").replace(/"(?:\\.|[^"\\])*"/g, '""');
}
function extractShellCommandText(args) {
  if (typeof args === "string") return args;
  if (!args || typeof args !== "object") return void 0;
  const rec = args;
  for (const key of ["command", "cmd", "CommandLine", "script", "input"]) {
    if (typeof rec[key] === "string" && rec[key].trim()) return rec[key];
  }
  return void 0;
}
function findMutatingShellOperation(args) {
  const raw = extractShellCommandText(args);
  if (!raw) return void 0;
  const unquoted = stripShellQuotedStrings(raw);
  const gitWrite = unquoted.match(
    /(?:^|[;&|\n]\s*)git(?:\s+-[cC]\s+\S+)*\s+(add|commit|push|merge|rebase|reset|checkout|switch|cherry-pick|revert|clean|apply|am|stash|tag|rm|mv)\b/i
  );
  if (gitWrite) return `git ${gitWrite[1].toLowerCase()}`;
  if (/(?:^|[;&|\n]\s*)git(?:\s+-[cC]\s+\S+)*\s+branch\s+-[dDmM]\b/i.test(unquoted)) {
    return "git branch mutation";
  }
  const fsCmd = unquoted.match(
    /(?:^|[;&|\n]\s*)(?:sudo\s+)?(rm|mv|cp|mkdir|rmdir|touch|truncate|chmod|chown|install|dd|tee)\b/
  );
  if (fsCmd) return fsCmd[1];
  const inplace = unquoted.match(/(?:^|[;&|\n]\s*)(sed|perl)\b[^\n;&|]*\s-i(?:\b|\S)/);
  if (inplace) return `${inplace[1]} -i`;
  const pkgMut = unquoted.match(
    /(?:^|[;&|\n]\s*)(?:sudo\s+)?(npm|pnpm|yarn|bun|pip|pip3|uv|cargo|apt|apt-get|brew)\s+(install|i|add|remove|rm|uninstall|update|upgrade|publish|link|unlink)\b/i
  );
  if (pkgMut) return `${pkgMut[1].toLowerCase()} ${pkgMut[2].toLowerCase()}`;
  const redir = unquoted.match(/(?:^|[^0-9&])(>>?)\s*(?!&|\/dev\/null\b)(\S+)/);
  if (redir) return `output redirection (${redir[1]})`;
  return void 0;
}
function isMutatingToolName(toolName, toolKind) {
  if (toolKind && READ_ONLY_BLOCKED_TOOL_KINDS.has(toolKind.toLowerCase())) return true;
  const normalized = toolName.trim().toLowerCase();
  if (READ_ONLY_BLOCKED_TOOLS.has(normalized)) return true;
  return READ_ONLY_BLOCKED_TOOL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
function classifyStopReason(stopReason) {
  if (!stopReason) return "normal";
  const normalized = stopReason.trim().toLowerCase();
  if (!normalized || NORMAL_STOP_REASONS.has(normalized)) return "normal";
  if (normalized === "aborted" || normalized === "cancelled" || normalized === "canceled") return "aborted";
  if (normalized === "refusal" || normalized === "declined") return "refusal";
  if (normalized === "max-tokens" || normalized === "max_tokens" || normalized === "length") return "max-tokens";
  return "error";
}
function normalizeReasoningEffort(raw) {
  if (typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : void 0;
}
function isResetReasoningEffort(raw) {
  return raw.trim().toLowerCase() === "default";
}
function sanitizeModelRef(ref) {
  if (!ref?.provider || !ref.model) return void 0;
  const effort = normalizeReasoningEffort(ref.reasoningEffort);
  return {
    provider: ref.provider,
    model: ref.model,
    ...effort ? { reasoningEffort: effort } : {}
  };
}
function extractModelReasoningMeta(entry) {
  let efforts;
  if (entry.reasoningEfforts === false) {
    efforts = [];
  } else if (Array.isArray(entry.reasoning?.efforts)) {
    efforts = entry.reasoning.efforts.map((v) => typeof v === "string" ? v.trim() : "").filter(Boolean);
  } else if (Array.isArray(entry.reasoningEfforts)) {
    efforts = entry.reasoningEfforts.map((v) => typeof v === "string" ? v.trim() : "").filter(Boolean);
  } else if (entry.reasoningEfforts && typeof entry.reasoningEfforts === "object") {
    efforts = Object.keys(entry.reasoningEfforts).map((k) => k.trim()).filter(Boolean);
  }
  const uniqueEfforts = efforts ? [...new Set(efforts)] : void 0;
  const defaultEffort = normalizeReasoningEffort(entry.reasoning?.defaultEffort ?? entry.defaultReasoningEffort);
  return {
    ...uniqueEfforts !== void 0 ? { reasoningEfforts: uniqueEfforts } : {},
    ...defaultEffort ? { defaultReasoningEffort: defaultEffort } : {}
  };
}
function formatModelRouteLabel(ref) {
  return ref.reasoningEffort ? `${ref.provider}/${ref.model} (effort=${ref.reasoningEffort})` : `${ref.provider}/${ref.model}`;
}
var DEFAULT_COORDINATOR_GUARD_DELAY_MS = 400;
var DEFAULT_MAX_COORDINATOR_NUDGES = 2;
function extractAgentStatusEvent(args) {
  const first = args[0];
  if (!first || typeof first !== "object") return void 0;
  const obj = first;
  const second = args[1];
  const rawId = typeof obj.id === "string" ? obj.id : typeof obj.sessionId === "string" ? obj.sessionId : typeof obj.agent?.id === "string" ? obj.agent.id : void 0;
  const rawStatus = second === "idle" || second === "running" ? second : obj.status === "idle" || obj.status === "running" ? obj.status : obj.agent?.status === "idle" || obj.agent?.status === "running" ? obj.agent.status : void 0;
  if (!rawId || !rawStatus) return void 0;
  return { id: rawId, status: rawStatus };
}
function extractAgentIdEvent(args) {
  const first = args[0];
  if (typeof first === "string" && first) return first;
  if (!first || typeof first !== "object") return void 0;
  const obj = first;
  if (typeof obj.id === "string") return obj.id;
  if (typeof obj.sessionId === "string") return obj.sessionId;
  if (typeof obj.agent?.id === "string") return obj.agent.id;
  return void 0;
}
var SwarmService = class {
  constructor(ctx, config = {}) {
    this.ctx = ctx;
    const configuredMax = Math.max(1, config.maxLiveWorkers ?? 10);
    const hostCap = typeof ctx.subagents.maxActiveSubagents === "number" && ctx.subagents.maxActiveSubagents >= 1 ? ctx.subagents.maxActiveSubagents : void 0;
    this.maxLiveWorkers = hostCap !== void 0 ? Math.min(configuredMax, hostCap) : configuredMax;
    this.enableWorkspaces = config.enableWorkspaces !== false;
    this.defaultSpawnProvider = config.defaultSpawnProvider ?? "spawn";
    this.defaultForkProvider = config.defaultForkProvider ?? "fork";
    this.maxBoardPosts = Math.max(20, config.maxBoardPosts ?? 300);
    this.rateLimitPerMinute = Math.max(0, config.rateLimitPerMinute ?? 30);
    if (typeof config.maxDepth === "number" && Number.isInteger(config.maxDepth) && config.maxDepth >= 1) {
      this.maxDepth = config.maxDepth;
    }
    const configuredWorkspaceRoot = config.workspaceRootDir?.trim();
    if (configuredWorkspaceRoot) {
      this.workspaceRootDir = configuredWorkspaceRoot;
    }
    this.store = new SwarmStore(this.maxLiveWorkers);
  }
  maxLiveWorkers;
  enableWorkspaces;
  defaultSpawnProvider;
  defaultForkProvider;
  maxBoardPosts;
  rateLimitPerMinute;
  maxDepth;
  /** Durable board/roster state (storage domain, memory fallback). */
  store;
  /** Live child activations keyed by child sessionId (used for clean teardown on kill). */
  activations = /* @__PURE__ */ new Map();
  /** Tracks worker sessionIds that explicitly posted during their current turn to avoid duplicate auto-mirrors. */
  postedInCurrentTurn = /* @__PURE__ */ new Set();
  /** Tracks worker sessionIds that posted a `[done]` or `@mention` handoff during their current turn. */
  actionablePostInTurn = /* @__PURE__ */ new Set();
  /** Counts consecutive premature stops (no `[done]` / no `@mention` handoff) per worker sessionId. */
  workerPrematureStops = /* @__PURE__ */ new Map();
  /** Deduplicates crash alerts when both `activation.result` and `subagent/end` fire for the same failure. */
  reportedFailureForTurn = /* @__PURE__ */ new Set();
  /** Tracks worker sessionIds intentionally interrupted/disposed by kill, replace, or interrupt. */
  interrupting = /* @__PURE__ */ new Set();
  /** Tracks board seqs directly delivered to idle members via `sendMessage` for park-guard accounting. */
  deliveredDirectSeqs = /* @__PURE__ */ new Map();
  /** Active `swarm_wait` waiters keyed by root sessionId. */
  waiters = /* @__PURE__ */ new Map();
  /** Sliding-window timestamps per `${rootId}:${author}` for per-member board rate limiting. */
  postRateWindows = /* @__PURE__ */ new Map();
  /** Per-root coordinator continuation guard state (prevents premature idle stalls with 0 working workers). */
  coordinatorGuards = /* @__PURE__ */ new Map();
  /** Tracks root sessionIds whose coordinator has entered `running` so direct board deliveries can be marked read on turn end. */
  coordinatorRunning = /* @__PURE__ */ new Set();
  /** Optional workspace base directory override (used in tests). */
  workspaceRootDir;
  /** Debounce delay before nudging an idle coordinator with 0 working workers (overridable in tests). */
  coordinatorGuardDelayMs = DEFAULT_COORDINATOR_GUARD_DELAY_MS;
  /** Maximum automatic continuation nudges per stall episode before disarming. */
  maxCoordinatorNudges = DEFAULT_MAX_COORDINATOR_NUDGES;
  /** Maximum automatic continuation nudges for a worker that ends a turn prematurely without `[done]` or `@mention`. */
  maxWorkerNudges = DEFAULT_MAX_COORDINATOR_NUDGES;
  async init() {
    await this.store.open(this.ctx);
    this.ctx.effect(() => () => {
      this.rejectAllWaiters("Swarm plugin unloaded.");
      this.clearAllCoordinatorGuards();
      this.coordinatorRunning.clear();
      this.deliveredDirectSeqs.clear();
      this.workerPrematureStops.clear();
      this.actionablePostInTurn.clear();
      for (const activation of this.activations.values()) {
        void activation.dispose().catch(() => void 0);
      }
      this.activations.clear();
      return this.store.close();
    }, "dsh-plugin-swarm: store & waiters");
    this.ctx.on("subagent/end", (info) => {
      void this.handleSubagentEnd(info).catch(() => void 0);
    });
    if (typeof this.ctx.tools.guard === "function") {
      this.ctx.effect(
        () => this.ctx.tools.guard((execution) => this.guardToolExecution(execution)),
        "dsh-plugin-swarm: tool guard"
      );
    }
    this.ctx.on("subagent/start", (info) => {
      this.postedInCurrentTurn.delete(info.id);
      this.actionablePostInTurn.delete(info.id);
      this.reportedFailureForTurn.delete(info.id);
      this.interrupting.delete(info.id);
      this.markMemberRunning(info.id);
      const childAgent = this.ctx.agents.get(info.id);
      if (childAgent && this.isReadOnly(childAgent)) {
        void this.applyReadOnlySandbox(info.id);
      }
    });
    this.ctx.on("agent/status", (...args) => {
      this.handleAgentStatus(args);
    });
    this.ctx.on("agent/disposed", (...args) => {
      const id = extractAgentIdEvent(args);
      if (id) {
        this.clearCoordinatorGuard(id);
        this.coordinatorRunning.delete(id);
        this.deliveredDirectSeqs.delete(id);
        this.workerPrematureStops.delete(id);
        this.actionablePostInTurn.delete(id);
      }
    });
  }
  /** Mark a root session's swarm goal as actively in flight (resets continuation-guard nudge budget). */
  markGoalActive(root, options = {}) {
    const existing = this.coordinatorGuards.get(root.id);
    if (existing?.timer !== void 0) {
      clearTimeout(existing.timer);
      existing.timer = void 0;
    }
    const goalStartSeq = headSeqOf(this.stateOf(root.session));
    this.coordinatorGuards.set(root.id, {
      goalActive: true,
      awaitingInitialSpawn: options.awaitingInitialSpawn !== false,
      goalStartSeq,
      nudgesSent: 0
    });
  }
  /**
   * Transition the coordinator continuation guard once workers have been spawned.
   * Preserves `nudgesSent` on agent-initiated spawns so a guard-triggered respawn cannot
   * infinitely reset the nudge budget; only explicit user spawns (`isUser: true`) reset it.
   */
  recordWorkersSpawned(root, isUser) {
    const existing = this.coordinatorGuards.get(root.id);
    if (existing) {
      if (existing.timer !== void 0) {
        clearTimeout(existing.timer);
        existing.timer = void 0;
      }
      existing.goalActive = true;
      existing.awaitingInitialSpawn = false;
      if (isUser) {
        existing.nudgesSent = 0;
      }
      return;
    }
    this.coordinatorGuards.set(root.id, {
      goalActive: true,
      awaitingInitialSpawn: false,
      goalStartSeq: headSeqOf(this.stateOf(root.session)),
      nudgesSent: 0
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
  /** Read the current swarm snapshot for a root session (synchronous, in memory). */
  stateOf(rootSession) {
    return this.store.get(rootSession.id);
  }
  /** Apply one pure snapshot transition for a root agent. */
  updateState(root, transition) {
    return this.store.update(root.id, transition);
  }
  /** Apply one pure snapshot transition and await durable confirmation from the storage domain. */
  updateStateDurable(root, transition) {
    return this.store.updateDurable(root.id, transition);
  }
  /** True when board/roster writes are backed by an active storage domain without unrecovered errors. */
  get isDurable() {
    return this.store.isDurable;
  }
  /** Most recent storage persistence error message, if any. */
  get persistenceError() {
    return this.store.lastError;
  }
  /** Check whether a swarm is active on the caller's root session. */
  isActive(caller) {
    const root = this.rootOf(caller);
    return this.stateOf(root.session).active;
  }
  /** Look up the Swarm member record for a live Agent, if registered in an active swarm. */
  memberRecordOf(agent) {
    if (!agent) return void 0;
    const root = this.rootOf(agent);
    const state = this.stateOf(root.session);
    if (!state.active) return void 0;
    return state.members.find((m) => m.sessionId === agent.id);
  }
  /** True when the calling agent is a worker running in isolated (blind / zero-context) mode. */
  isIsolated(caller) {
    return this.memberRecordOf(caller)?.isolated === true;
  }
  /** True when the calling agent is a worker running in host-enforced read-only mode. */
  isReadOnly(caller) {
    return this.memberRecordOf(caller)?.readOnly === true;
  }
  /** Monotonic host-side tool guard enforcing `read_only` and `isolated` boundaries. */
  guardToolExecution(execution) {
    const agent = execution.agent;
    if (!agent) return void 0;
    const member = this.memberRecordOf(agent);
    if (!member || member.killed) return void 0;
    const normalizedName = execution.name.trim().toLowerCase();
    if (member.isolated && normalizedName === "swarm_read") {
      return `Isolated worker @${member.name} cannot read board history via "swarm_read".`;
    }
    if (member.readOnly) {
      if (isMutatingToolName(execution.name, execution.definition?.kind)) {
        return `Read-only worker @${member.name} cannot invoke mutating tool "${execution.name}".`;
      }
      if (SHELL_TOOL_NAMES.has(normalizedName)) {
        const mutatingOp = findMutatingShellOperation(execution.arguments ?? execution.args);
        if (mutatingOp) {
          return `Read-only worker @${member.name} cannot execute mutating shell command (${mutatingOp}). Only read-only inspection and verification commands are permitted.`;
        }
      }
    }
    return void 0;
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
    const selfRecord = state.members.find((m) => m.name === callerName);
    if (selfRecord?.isolated) {
      throw new Error(`Permission denied: @${callerName} is running in isolated (blind) mode and cannot read board history.`);
    }
    const head = headSeqOf(state);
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
    const state = this.stateOf(root.session);
    const selfRecord = state.members.find((m) => m.name === callerName);
    if (selfRecord?.killed) {
      throw new Error(`Member "@${callerName}" has been killed and cannot wait on the board.`);
    }
    const isIsolated = selfRecord?.isolated === true;
    const mentionsOnly = isIsolated ? true : params.mentionsOnly !== false;
    const since = isIsolated ? Math.max(0, Math.floor(params.since), selfRecord?.spawnSeq ?? 0) : Math.max(0, Math.floor(params.since));
    const activeMembers = state.members.filter((m) => !m.killed);
    const activeNames = activeMembers.map((m) => m.name);
    const isolatedNames = new Set(activeMembers.filter((m) => m.isolated).map((m) => m.name));
    const head = headSeqOf(state);
    const postsAfter = state.posts.filter((p) => p.seq > since);
    const visiblePostsAfter = isIsolated ? postsAfter.filter((p) => this.postMatchesWaiter(p, callerName, true, activeNames, isolatedNames)) : postsAfter;
    const alreadyMatching = visiblePostsAfter.some((p) => this.postMatchesWaiter(p, callerName, mentionsOnly, activeNames, isolatedNames));
    if (alreadyMatching) {
      this.recordMemberRead(root, callerName, head);
      this.recordMemberWait(root, callerName, "working", since);
      return {
        woken: true,
        immediate: true,
        head,
        since,
        posts: visiblePostsAfter
      };
    }
    params.signal.throwIfAborted();
    const rawTimeout = params.timeoutMs;
    const timeoutMs = typeof rawTimeout === "number" && Number.isFinite(rawTimeout) && rawTimeout > 0 ? Math.min(MAX_WAIT_TIMEOUT_MS, Math.floor(rawTimeout)) : DEFAULT_WAIT_TIMEOUT_MS;
    const wakeMode = mentionsOnly ? "mentions" : "anything";
    this.recordMemberWait(root, callerName, wakeMode, since);
    return new Promise((resolve2, reject) => {
      let bucket = this.waiters.get(root.id);
      if (!bucket) {
        bucket = /* @__PURE__ */ new Set();
        this.waiters.set(root.id, bucket);
      }
      let timer;
      const onAbort = () => {
        waiter.cleanup();
        this.recordMemberWait(root, callerName, "working");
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
          if (timer !== void 0) {
            clearTimeout(timer);
            timer = void 0;
          }
          params.signal.removeEventListener("abort", onAbort);
          bucket?.delete(waiter);
          if (bucket && bucket.size === 0) {
            this.waiters.delete(root.id);
          }
        }
      };
      timer = setTimeout(() => {
        waiter.cleanup();
        this.recordMemberWait(root, callerName, "working");
        const latestState = this.stateOf(root.session);
        resolve2({
          woken: false,
          immediate: false,
          timedOut: true,
          head: headSeqOf(latestState),
          since,
          posts: []
        });
      }, timeoutMs);
      bucket.add(waiter);
      params.signal.addEventListener("abort", onAbort, { once: true });
    });
  }
  /** Activate Swarm on a root session and ensure `coordinator` is on the roster. */
  async activate(root, title) {
    const state = this.stateOf(root.session);
    const nextTitle = title?.trim();
    const needsHeaderUpdate = !state.active || Boolean(nextTitle) && nextTitle !== state.title || state.maxLiveWorkers !== this.maxLiveWorkers;
    const needsCoordinator = !state.members.some((m) => m.name === COORDINATOR_NAME);
    if (needsHeaderUpdate || needsCoordinator) {
      const coordRecord = needsCoordinator ? {
        name: COORDINATOR_NAME,
        sessionId: root.id,
        role: "coordinator",
        backend: "root",
        ...this.modelRefOf(root) ? { model: this.modelRefOf(root) } : {},
        workspaceMode: "inherit",
        workspacePath: this.cwdOf(root),
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: headSeqOf(state),
        lastNudgedSeq: 0,
        wakeMode: "mentions"
      } : void 0;
      this.updateState(root, (current) => ({
        ...current,
        active: true,
        ...nextTitle ? { title: nextTitle } : {},
        maxLiveWorkers: this.maxLiveWorkers,
        ...coordRecord && !current.members.some((m) => m.name === COORDINATOR_NAME) ? { members: upsertMember(current.members, coordRecord) } : {}
      }));
    }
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
    const stateBefore = this.stateOf(root.session);
    const shouldArmKickoffGuard = !isUser && !this.coordinatorGuards.has(root.id) && stateBefore.title === "Swarm" && stateBefore.members.every((m) => m.role !== "worker");
    const view = await this.activate(root, trimmed);
    if (shouldArmKickoffGuard) {
      this.markGoalActive(root, { awaitingInitialSpawn: true });
      return this.getView(root);
    }
    return view;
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
            const reasoningMeta = extractModelReasoningMeta(model);
            results.push({
              provider: provider.id,
              providerName: provider.name,
              id: model.id,
              name: model.name,
              ...model.description ? { description: model.description } : {},
              display: key,
              ...reasoningMeta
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
      const doneNames = liveWorkers.filter((m) => m.doneSeq !== void 0 && this.computeMemberState(m) !== "working").map((m) => `@${m.name}`);
      const failedNames = liveWorkers.filter((m) => m.phase === "failed").map((m) => `@${m.name}`);
      const stoppedNames = liveWorkers.filter((m) => this.computeMemberState(m) === "stopped" && m.phase !== "failed").map((m) => `@${m.name}`);
      const hints = [];
      if (doneNames.length > 0) {
        hints.push(`Finished ([done]): ${doneNames.join(", ")} \u2014 free slots with \`swarm({ action: "kill", filter: "done" })\``);
      }
      if (failedNames.length > 0) {
        hints.push(`Failed: ${failedNames.join(", ")} \u2014 recover with \`resume\`, hand off with \`replace\` (0 net slots), or free with \`swarm({ action: "kill", filter: "failed" })\``);
      }
      if (stoppedNames.length > 0) {
        hints.push(`Stopped: ${stoppedNames.join(", ")} \u2014 revive with \`resume\`, hand off with \`replace\`, or free with \`kill\``);
      }
      if (hints.length === 0) {
        hints.push("Kill finished/unneeded workers first, or use `replace` to swap a worker at 0 net slots");
      }
      throw new Error(
        `Swarm worker limit reached (${liveWorkers.length}/${state.maxLiveWorkers} live). Cannot add ${workerNames.length} worker(s). ${hints.join(". ")}.`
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
    const callerIsIsolated = !isUser && callerRecord?.isolated === true;
    const callerIsReadOnly = !isUser && callerRecord?.readOnly === true;
    if (callerIsIsolated && params.isolated === false) {
      throw new Error(`Permission denied: isolated worker @${callerName} cannot spawn non-isolated helpers.`);
    }
    if (callerIsReadOnly && params.readOnly === false) {
      throw new Error(`Permission denied: read-only worker @${callerName} cannot spawn writable helpers.`);
    }
    const isolated = params.isolated === true || callerIsIsolated;
    const readOnly = params.readOnly === true || callerIsReadOnly;
    if (isolated && params.fork?.trim()) {
      throw new Error("Cannot combine `isolated: true` with `fork`: isolated workers start with zero conversation and board context.");
    }
    const workspaceMode = params.workspace ?? "inherit";
    if (readOnly && workspaceMode !== "inherit") {
      throw new Error(`Read-only workers must use \`workspace: "inherit"\` (got "${workspaceMode}").`);
    }
    if (workspaceMode !== "inherit" && !this.enableWorkspaces) {
      throw new Error(`Workspace mode "${workspaceMode}" is disabled by plugin configuration.`);
    }
    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: this.modelRefOf(caller)
    });
    const resolvedModel = modelSelection.modelRef;
    const resolvedAgentOptions = modelSelection.agentOptions;
    let spawnParent = caller;
    let backend = params.provider ?? this.defaultSpawnProvider;
    let forkedFrom;
    let coldForkContext;
    if (params.fork) {
      const forkTargetName = params.fork.trim();
      const forkMember = state.members.find((m) => m.name === forkTargetName);
      if (!forkMember) {
        throw new Error(`Cannot fork from "${forkTargetName}": no swarm member with that name exists.`);
      }
      const forkAgent = this.ctx.agents.get(forkMember.sessionId);
      forkedFrom = forkTargetName;
      if (forkAgent) {
        spawnParent = forkAgent;
        backend = params.provider ?? this.defaultForkProvider;
      } else {
        const sourcePosts = state.posts.filter((p) => p.author === forkTargetName || p.mentions.includes(forkTargetName)).slice(-15);
        coldForkContext = {
          sourceName: forkTargetName,
          sourceState: forkMember.killed ? "killed" : "stopped",
          ...forkMember.brief ? { sourceBrief: forkMember.brief } : {},
          sourcePosts
        };
      }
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
      const post = await this.appendBoardPostDurable(root, {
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
        ...isolated ? { isolated: true } : {},
        ...readOnly ? { readOnly: true } : {},
        ...coldForkContext ? { coldForkContext } : {}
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
          ...resolvedAgentOptions ? { agentOptions: resolvedAgentOptions } : {},
          ...this.maxDepth !== void 0 ? { maxDepth: this.maxDepth } : {}
        });
      } catch (error) {
        await cleanupWorkerWorkspace({
          mode: provisioned.mode,
          workspacePath: provisioned.workspacePath,
          baseCwd
        }).catch(() => void 0);
        throw error;
      }
      if (provisioned.mode !== "inherit") {
        this.registerWorkspaceWritableRoots(root, activation.childId, {
          mode: provisioned.mode,
          ...provisioned.repoRoot ? { repoRoot: provisioned.repoRoot } : {},
          workspacePath: provisioned.workspacePath,
          ...provisioned.provisionedRoot ? { provisionedRoot: provisioned.provisionedRoot } : {}
        });
      }
      if (readOnly) {
        await this.applyReadOnlySandbox(activation.childId);
      }
      this.activations.set(activation.childId, activation);
      this.watchActivation(root, workerName, activation);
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
        ...isolated ? { isolated: true } : {},
        ...readOnly ? { readOnly: true } : {},
        spawnSeq: post.seq,
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: post.seq,
        lastNudgedSeq: 0,
        wakeMode: "working",
        phase: "running"
      };
      await this.updateStateDurable(root, (current) => ({ ...current, active: true, members: upsertMember(current.members, record) }));
      spawnedRecords.push(record);
    }
    this.recordWorkersSpawned(root, isUser);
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
    const post = await this.appendBoardPostDurable(root, {
      author: authorName,
      authorRole,
      content: trimmed,
      mentions,
      kind: options.kind ?? "message"
    });
    if (authorRole === "worker" && (options.kind ?? "message") === "message" && isDonePost(trimmed)) {
      this.recordMemberDone(root, authorName, post.seq);
    }
    if (authorRole === "coordinator" && (options.kind ?? "message") === "message" && isCoordinatorDonePost(trimmed)) {
      this.clearCoordinatorGuard(root.id);
    } else if (isUser) {
      this.resetCoordinatorNudgeBudget(root.id);
    }
    const wokenByWait = this.notifyWaiters(root, post);
    for (const wokenName of wokenByWait) {
      if (options.kind !== "system") {
        this.clearMemberDone(root, wokenName);
      }
    }
    const isolatedNames = new Set(activeMembers.filter((m) => m.isolated).map((m) => m.name));
    const dispatchTargets = resolveDispatchTargets(mentions, authorName, activeNames, { excludeFromAll: isolatedNames });
    if (!isUser && authorRole === "worker" && (isDonePost(trimmed) || dispatchTargets.length > 0)) {
      this.actionablePostInTurn.add(caller.id);
      this.workerPrematureStops.delete(caller.id);
    }
    const delivered = [...wokenByWait];
    const deliveredSet = new Set(wokenByWait);
    const senderAgent = isUser ? root : caller;
    for (const targetName of dispatchTargets) {
      if (deliveredSet.has(targetName)) continue;
      const target = activeMembers.find((m) => m.name === targetName);
      if (!target) continue;
      const targetState = this.computeMemberState(target);
      const targetOwner = target.spawnedBy ?? COORDINATOR_NAME;
      const recipientHint = target.role === "coordinator" ? `(Board head is now #${post.seq}. Judge this update: assign follow-up work via \`swarm_post\`, land/merge and \`kill\` finished workers, or post \`[done] <summary>\` (no \`@\`) and report to the user if all work is complete.)` : `(You were @mentioned as @${targetName} at #${post.seq}. Execute this immediately with your tools \u2014 do NOT just acknowledge and stop. Post your update or handoff via \`swarm_post\` \u2014 start completion posts with \`@${targetOwner} [done] <summary>\` \u2014 then end your turn; do NOT call \`swarm_wait\` after finishing.)`;
      const notificationText = `[Swarm Board #${post.seq}] @${authorName} posted:

${trimmed}

` + recipientHint;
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
          if (target.role === "worker" && options.kind !== "system") {
            this.clearMemberDone(root, targetName);
            this.workerPrematureStops.delete(target.sessionId);
            if (target.phase === "failed" || targetState === "stopped") {
              this.recordMemberHealthyRunning(root, targetName);
            }
          }
          if (targetState !== "working") {
            this.recordDirectDelivery(target.sessionId, post.seq);
          }
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (target.role === "worker") {
          this.recordMemberFailed(root, targetName, "wake_failed", errMsg);
        }
        this.appendBoardPost(root, {
          author: "system",
          authorRole: "system",
          content: `Could not wake @${targetName}: ${errMsg}. Try \`swarm({ action: "resume", name: "${targetName}" })\`, \`swarm({ action: "replace", name: "${targetName}" })\` (0 net slots), or \`swarm({ action: "kill", name: "${targetName}" })\`.`,
          mentions: [],
          kind: "system"
        });
      }
    }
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
    if (!params.model?.trim() && !params.reasoningEffort?.trim()) {
      throw new Error("Specify `model`, `reasoning_effort`, or both when switching model settings.");
    }
    const targetAgent = this.ctx.agents.get(target.sessionId);
    const previousModel = sanitizeModelRef(targetAgent?.model?.current()) ?? target.model ?? this.modelRefOf(targetAgent);
    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: previousModel ?? this.modelRefOf(caller)
    });
    const nextModel = modelSelection.modelRef;
    if (!nextModel) {
      throw new Error(`Cannot change reasoning effort for @${targetName}: current model is unknown. Specify \`model\` explicitly.`);
    }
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
      const replaceArgs = [
        `action: "replace"`,
        `name: "${targetName}"`,
        ...params.model?.trim() ? [`model: "${params.model.trim()}"`] : [],
        ...params.reasoningEffort?.trim() ? [`reasoning_effort: "${params.reasoningEffort.trim()}"`] : []
      ].join(", ");
      throw new Error(
        `Worker "${targetName}" is stopped and this DSH runtime does not expose cold subagent model selection. Use \`swarm({ ${replaceArgs} })\` to switch while preserving its workspace (0 net slots), or resume @${targetName} first.`
      );
    }
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, targetName, (member) => ({ ...member, model: nextModel }))
    }));
    const modelRouteLabel = formatModelRouteLabel(nextModel);
    const modelChanged = !previousModel || previousModel.provider !== nextModel.provider || previousModel.model !== nextModel.model;
    const reasonSuffix = params.reason ? ` (${params.reason})` : "";
    const switchSummary = modelChanged ? `Switched @${targetName} to model \`${modelRouteLabel}\`${reasonSuffix}.` : nextModel.reasoningEffort ? `Switched @${targetName} reasoning effort to \`${nextModel.reasoningEffort}\` (model \`${nextModel.provider}/${nextModel.model}\`)${reasonSuffix}.` : `Reset @${targetName} reasoning effort to default (model \`${nextModel.provider}/${nextModel.model}\`)${reasonSuffix}.`;
    this.appendBoardPost(root, {
      author: "system",
      authorRole: "system",
      content: switchSummary,
      mentions: [targetName],
      kind: "model-switch"
    });
    if (target.role === "worker" && targetName !== callerName) {
      const targetOwner = target.spawnedBy ?? COORDINATOR_NAME;
      const switchNotice = modelChanged ? `Your model has been switched to ${modelRouteLabel}${reasonSuffix}.` : nextModel.reasoningEffort ? `Your reasoning effort has been switched to ${nextModel.reasoningEffort} (model ${nextModel.provider}/${nextModel.model})${reasonSuffix}.` : `Your reasoning effort has been reset to default (model ${nextModel.provider}/${nextModel.model})${reasonSuffix}.`;
      const readMissedHint = target.isolated ? "" : `read any missed posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\`, `;
      try {
        await this.ctx.subagents.sendMessage(
          isUser ? root : caller,
          target.sessionId,
          [{
            type: "text",
            text: `[Swarm System] ${switchNotice} Your conversation history is intact; ${readMissedHint}resume unfinished work, report via \`swarm_post\` (use \`@${targetOwner} [done] <summary>\` when finished), and end your turn.`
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
   * Attempt to revive a `stopped`, `failed`, or idle worker in place (0 extra slots)
   * using DSH's cold/hot `sendMessage` resume, preserving its session and workspace.
   */
  async resumeWorker(caller, params, signal, isUser = false) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const state = this.stateOf(root.session);
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    const targetName = params.name.trim();
    const target = state.members.find((m) => m.name === targetName);
    if (!target) {
      throw new Error(`No swarm member named "${targetName}".`);
    }
    if (target.role === "coordinator") {
      throw new Error("Cannot resume the coordinator.");
    }
    if (target.killed) {
      throw new Error(
        `Worker "@${targetName}" was permanently killed and cannot be resumed. Use \`swarm({ action: "add", name: "${suggestReplacementName(targetName, new Set(state.members.map((m) => m.name)))}", brief: "...", fork: "${targetName}" })\` to continue from its board history.`
      );
    }
    if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} may only resume helpers it added (cannot resume @${targetName}).`);
    }
    const liveState = this.computeMemberState(target);
    if (liveState === "working") {
      throw new Error(`Worker "@${targetName}" is already working. Use \`swarm_post\` with \`@${targetName}\` to steer it.`);
    }
    let nextModelLabel;
    if (params.model?.trim() || params.reasoningEffort?.trim()) {
      const targetAgent = this.ctx.agents.get(target.sessionId);
      const fallbackModel = sanitizeModelRef(targetAgent?.model?.current()) ?? target.model ?? this.modelRefOf(targetAgent) ?? this.modelRefOf(caller);
      const modelSelection = await this.resolveModelSelection(caller, {
        model: params.model,
        reasoningEffort: params.reasoningEffort,
        fallbackModel
      });
      const nextModel = modelSelection.modelRef;
      if (!nextModel) {
        throw new Error(`Cannot change reasoning effort for @${targetName}: current model is unknown. Specify \`model\` explicitly.`);
      }
      if (typeof this.ctx.subagents.selectModel === "function") {
        const authority = isUser ? { kind: "user" } : { kind: "ancestor", agent: callerName === COORDINATOR_NAME ? root : caller };
        await this.ctx.subagents.selectModel(target.sessionId, nextModel, authority, signal);
      } else if (targetAgent?.model) {
        targetAgent.model.select(nextModel);
        await this.ctx.sessions.flush(targetAgent.session);
      } else {
        const replaceArgs = [
          `action: "replace"`,
          `name: "${targetName}"`,
          ...params.model?.trim() ? [`model: "${params.model.trim()}"`] : [],
          ...params.reasoningEffort?.trim() ? [`reasoning_effort: "${params.reasoningEffort.trim()}"`] : []
        ].join(", ");
        throw new Error(
          `Cannot switch model/effort for stopped worker "@${targetName}" in place (runtime lacks cold selectModel). Use \`swarm({ ${replaceArgs} })\` to switch while preserving its workspace (0 net slots).`
        );
      }
      this.updateState(root, (current) => ({
        ...current,
        members: patchMember(current.members, targetName, (member) => ({ ...member, model: nextModel }))
      }));
      nextModelLabel = formatModelRouteLabel(nextModel);
    }
    const staleActivation = this.activations.get(target.sessionId);
    if (staleActivation && liveState === "stopped") {
      this.activations.delete(target.sessionId);
    }
    this.reportedFailureForTurn.delete(target.sessionId);
    this.postedInCurrentTurn.delete(target.sessionId);
    this.actionablePostInTurn.delete(target.sessionId);
    this.workerPrematureStops.delete(target.sessionId);
    const customMsg = params.message?.trim();
    const errorContext = target.lastError || target.lastStopReason ? `You previously stopped (${target.lastStopReason ?? "stopped"}${target.lastError ? `: ${target.lastError}` : ""}). ` : "";
    const wsHint = target.workspaceMode !== "inherit" ? `Check your workspace at \`${target.workspacePath}\` (\`git status\`) before continuing. ` : "";
    const targetOwner = target.spawnedBy ?? COORDINATOR_NAME;
    const readCustomHint = target.isolated ? "Report" : `Read any missed posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\`, report`;
    const readDefaultHint = target.isolated ? "Continue your assignment. " : `Read any missed board posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\` and continue your assignment. `;
    const resumeText = customMsg ? `[Swarm Resume by @${isUser ? "user" : callerName}${nextModelLabel ? `, model=${nextModelLabel}` : ""}]

${customMsg}

(${readCustomHint} progress or \`@${targetOwner} [done] <summary>\` via \`swarm_post\`, then end your turn.)` : `[Swarm Resume by @${isUser ? "user" : callerName}${nextModelLabel ? `, model=${nextModelLabel}` : ""}] ${errorContext}${wsHint}` + readDefaultHint + `Report progress or \`@${targetOwner} [done] <summary>\` via \`swarm_post\`, then end your turn.`;
    try {
      await this.ctx.subagents.sendMessage(
        isUser ? root : caller,
        target.sessionId,
        [{ type: "text", text: resumeText }],
        { signal }
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.recordMemberFailed(root, targetName, "resume_failed", errMsg);
      throw new Error(
        `Failed to resume @${targetName} in place: ${errMsg}. Use \`swarm({ action: "replace", name: "${targetName}" })\` to hand off its work/workspace to a fresh worker (0 net slots), or \`swarm({ action: "kill", name: "${targetName}" })\` to free the slot.`
      );
    }
    this.recordMemberHealthyRunning(root, targetName);
    this.appendBoardPost(root, {
      author: "system",
      authorRole: "system",
      content: `Resumed @${targetName} in place (by @${isUser ? "user" : callerName}${nextModelLabel ? `, model \`${nextModelLabel}\`` : ""}).`,
      mentions: [],
      kind: "system"
    });
    const view = await this.getView(root);
    const updated = view.members.find((m) => m.name === targetName);
    return { member: updated, view };
  }
  /**
   * Atomically retire a live (typically `failed` or `stopped`) worker and hand off its
   * assignment, board history, and optionally its isolated workspace (`share`/`branch`)
   * to a fresh replacement worker at 0 net worker slots (works even when at capacity).
   */
  async replaceWorker(caller, params, signal, isUser = false) {
    const root = this.rootOf(caller);
    await this.activate(root);
    const state = this.stateOf(root.session);
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    const callerRecord = state.members.find((m) => m.name === callerName);
    if (!isUser && callerRecord?.killed) {
      throw new Error(`Permission denied: @${callerName} was killed and cannot replace workers.`);
    }
    const targetName = params.name.trim();
    const target = state.members.find((m) => m.name === targetName);
    if (!target) {
      throw new Error(`No swarm worker named "${targetName}".`);
    }
    if (target.role === "coordinator") {
      throw new Error("Cannot replace the coordinator.");
    }
    if (target.killed) {
      throw new Error(
        `Worker "@${targetName}" is already killed. Use \`swarm({ action: "add", name: "${suggestReplacementName(targetName, new Set(state.members.map((m) => m.name)))}", brief: "...", fork: "${targetName}" })\` instead.`
      );
    }
    if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} may only replace helpers it added (cannot replace @${targetName}).`);
    }
    const usedNames = new Set(state.members.map((m) => m.name));
    const newName = params.newName?.trim() || suggestReplacementName(targetName, usedNames);
    const nameCheck = validateWorkerName(newName);
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const existingNew = state.members.find((m) => m.name === newName);
    if (existingNew) {
      if (existingNew.killed) {
        throw new Error(`Replacement name "${newName}" was already used and killed; pick an unused name.`);
      }
      throw new Error(`Worker "${newName}" already exists in this swarm. Pick a different replacement name.`);
    }
    const callerIsIsolated = !isUser && callerRecord?.isolated === true;
    const callerIsReadOnly = !isUser && callerRecord?.readOnly === true;
    if (callerIsIsolated && params.isolated === false) {
      throw new Error(`Permission denied: isolated worker @${callerName} cannot downgrade a replacement to non-isolated mode.`);
    }
    if (callerIsReadOnly && params.readOnly === false) {
      throw new Error(`Permission denied: read-only worker @${callerName} cannot downgrade a replacement to writable mode.`);
    }
    const isolated = params.isolated !== void 0 ? params.isolated : target.isolated === true || callerIsIsolated;
    const readOnly = params.readOnly !== void 0 ? params.readOnly : target.readOnly === true || callerIsReadOnly;
    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: target.model ?? this.modelRefOf(caller)
    });
    const resolvedModel = modelSelection.modelRef;
    const resolvedAgentOptions = modelSelection.agentOptions;
    if (readOnly && target.workspaceMode !== "inherit" && params.preserveWorkspace === true) {
      throw new Error(
        `Cannot set \`read_only: true\` while preserving isolated ${target.workspaceMode} workspace from @${targetName}. Pass \`preserve_workspace: false\` or keep the replacement writable.`
      );
    }
    const preserveWorkspace = !readOnly && params.preserveWorkspace !== false;
    const canTransferWorkspace = preserveWorkspace && target.workspaceMode !== "inherit" && !target.workspaceTransferred && existsSync2(target.workspacePath);
    const baseCwd = this.cwdOf(caller);
    const assignmentText = params.brief?.trim() || target.brief || `Take over @${targetName}'s assignment and complete it.`;
    const authority = isUser ? { kind: "user" } : { kind: "ancestor", agent: callerName === COORDINATOR_NAME ? root : caller };
    this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} is being replaced by @${newName}.`);
    this.interrupting.add(target.sessionId);
    try {
      this.ctx.subagents.interrupt(target.sessionId, authority);
    } catch {
    }
    const oldActivation = this.activations.get(target.sessionId);
    if (oldActivation) {
      this.activations.delete(target.sessionId);
      await oldActivation.dispose().catch(() => void 0);
    }
    this.deliveredDirectSeqs.delete(target.sessionId);
    this.postedInCurrentTurn.delete(target.sessionId);
    this.actionablePostInTurn.delete(target.sessionId);
    this.workerPrematureStops.delete(target.sessionId);
    this.reportedFailureForTurn.delete(target.sessionId);
    this.postRateWindows.delete(`${root.id}:${target.name}`);
    let workspaceMode = readOnly ? "inherit" : target.workspaceMode;
    let workspacePath = readOnly ? baseCwd : target.workspacePath;
    let workspaceProvisionedRoot = readOnly ? void 0 : target.workspacePath;
    let workspaceRepoRoot;
    let gitBranch = readOnly ? void 0 : target.gitBranch;
    let provisionedFresh = false;
    if (!canTransferWorkspace) {
      const targetProvisionMode = readOnly || target.workspaceMode === "inherit" || !this.enableWorkspaces ? "inherit" : target.workspaceMode;
      const provisioned = await provisionWorkerWorkspace({
        mode: targetProvisionMode,
        baseCwd,
        sessionId: root.id,
        workerName: newName,
        ...this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}
      });
      workspaceMode = provisioned.mode;
      workspacePath = provisioned.workspacePath;
      workspaceProvisionedRoot = provisioned.provisionedRoot;
      workspaceRepoRoot = provisioned.repoRoot;
      gitBranch = provisioned.gitBranch;
      provisionedFresh = provisioned.mode !== "inherit";
    } else if (workspaceMode !== "inherit") {
      workspaceRepoRoot = await findGitRepoRoot(baseCwd);
    }
    const sourcePosts = isolated ? [] : state.posts.filter((p) => p.author === targetName || p.mentions.includes(targetName)).slice(-15);
    const handoverNote = [
      target.lastError || target.lastStopReason ? `Previous failure/stop reason: ${target.lastStopReason ?? "stopped"}${target.lastError ? ` \u2014 ${target.lastError}` : ""}.` : void 0,
      canTransferWorkspace ? `You inherited @${targetName}'s isolated ${workspaceMode} workspace at \`${workspacePath}\`${gitBranch ? ` (branch \`${gitBranch}\`)` : ""}. Inspect \`git status\` / \`git diff\` first to continue from its in-progress work.` : void 0
    ].filter((line) => Boolean(line)).join(" ");
    const post = await this.appendBoardPostDurable(root, {
      author: isUser ? "user" : callerName,
      authorRole: isUser ? "user" : callerName === COORDINATOR_NAME ? "coordinator" : "worker",
      content: `@${newName} (replacing @${targetName}) ${assignmentText}`,
      mentions: [newName],
      kind: "brief"
    });
    const initialPrompt = this.buildWorkerInitialPrompt({
      workerName: newName,
      spawnedBy: callerName,
      title: this.stateOf(root.session).title,
      workspaceMode,
      workspacePath,
      gitBranch,
      assignment: assignmentText,
      boardSeq: post.seq,
      ...isolated ? { isolated: true } : {},
      ...readOnly ? { readOnly: true } : {},
      ...!isolated ? {
        coldForkContext: {
          sourceName: targetName,
          sourceState: target.phase === "failed" ? "failed" : "stopped",
          ...target.brief ? { sourceBrief: target.brief } : {},
          ...handoverNote ? { handoverNote } : {},
          sourcePosts
        }
      } : {}
    });
    const backend = params.provider?.trim() || this.defaultSpawnProvider;
    let activation;
    try {
      activation = await this.ctx.subagents.startActivation({
        provider: backend,
        label: `swarm:${newName}`,
        name: newName,
        cwd: workspacePath,
        prompt: [{ type: "text", text: initialPrompt }],
        parent: caller,
        signal,
        delivery: "caller",
        ...resolvedAgentOptions ? { agentOptions: resolvedAgentOptions } : {},
        ...this.maxDepth !== void 0 ? { maxDepth: this.maxDepth } : {}
      });
    } catch (error) {
      if (provisionedFresh) {
        await cleanupWorkerWorkspace({
          mode: workspaceMode,
          workspacePath,
          baseCwd
        }).catch(() => void 0);
      }
      this.recordMemberFailed(
        root,
        targetName,
        "replace_failed",
        `Replacement @${newName} failed to start: ${error instanceof Error ? error.message : String(error)}`
      );
      throw error;
    }
    if (workspaceMode !== "inherit") {
      this.registerWorkspaceWritableRoots(root, activation.childId, {
        mode: workspaceMode,
        ...workspaceRepoRoot ? { repoRoot: workspaceRepoRoot } : {},
        workspacePath,
        ...workspaceProvisionedRoot ? { provisionedRoot: workspaceProvisionedRoot } : {}
      });
    }
    if (readOnly) {
      await this.applyReadOnlySandbox(activation.childId);
    }
    this.activations.set(activation.childId, activation);
    this.watchActivation(root, newName, activation);
    if (!canTransferWorkspace && target.workspaceMode !== "inherit" && !target.workspaceTransferred) {
      await cleanupWorkerWorkspace({
        mode: target.workspaceMode,
        workspacePath: target.workspacePath,
        baseCwd: this.cwdOf(root)
      }).catch(() => void 0);
    }
    const replacementRecord = {
      name: newName,
      sessionId: activation.childId,
      role: "worker",
      spawnedBy: callerName,
      backend,
      ...resolvedModel ? { model: resolvedModel } : {},
      workspaceMode,
      workspacePath,
      ...gitBranch ? { gitBranch } : {},
      brief: assignmentText,
      ...!isolated ? { forkedFrom: targetName } : {},
      ...isolated ? { isolated: true } : {},
      ...readOnly ? { readOnly: true } : {},
      spawnSeq: post.seq,
      killed: false,
      createdAt: Date.now(),
      lastReadSeq: post.seq,
      lastNudgedSeq: 0,
      wakeMode: "working",
      phase: "running"
    };
    await this.updateStateDurable(root, (current) => {
      const retiredMembers = patchMember(current.members, targetName, (member) => ({
        ...member,
        killed: true,
        killedAt: Date.now(),
        phase: "killed",
        wakeMode: "working",
        replacedBy: newName,
        ...canTransferWorkspace ? { workspaceTransferred: true } : {}
      }));
      return {
        ...current,
        active: true,
        members: upsertMember(retiredMembers, replacementRecord)
      };
    });
    await this.appendBoardPostDurable(root, {
      author: "system",
      authorRole: "system",
      content: `Worker @${targetName} was retired and replaced by @${newName}` + (canTransferWorkspace ? " (inherited isolated workspace, 0 net slots)." : " (0 net slots)."),
      mentions: [],
      kind: "kill"
    });
    const view = await this.getView(root);
    const replacement = view.members.find((m) => m.name === newName);
    return {
      replaced: targetName,
      replacement,
      transferredWorkspace: canTransferWorkspace,
      view
    };
  }
  /**
   * Permanently kill one or more workers (exact name, shard group prefix `<name>-1..k`,
   * batch `names[]`, or state `filter: "done" | "failed" | "stopped"`) to free worker slots.
   * Protects isolated `share`/`branch` workspaces with unlanded changes unless `force: true`.
   * Killing a worker does NOT kill helpers it added.
   */
  async killWorker(caller, nameOrOptions, isUserArg = false) {
    const options = typeof nameOrOptions === "string" ? { name: nameOrOptions, isUser: isUserArg } : nameOrOptions;
    const isUser = options.isUser === true;
    const force = options.force === true;
    const root = this.rootOf(caller);
    const state = this.stateOf(root.session);
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller);
    const isBatch = Boolean(options.filter) || options.names !== void 0 && options.names.length > 0;
    const requestedNames = [];
    if (options.name?.trim()) requestedNames.push(options.name.trim());
    if (options.names) {
      for (const n of options.names) {
        if (n.trim()) requestedNames.push(n.trim());
      }
    }
    if (requestedNames.length === 0 && !options.filter) {
      throw new Error('Specify `name`, `names`, or `filter` ("done" | "failed" | "stopped") for action="kill".');
    }
    const targets = [];
    const seenTargets = /* @__PURE__ */ new Set();
    const skipped = [];
    const liveWorkerRecords = state.members.filter((m) => !m.killed && m.role === "worker");
    const liveWorkerNames = liveWorkerRecords.map((m) => m.name);
    const addTarget = (member) => {
      if (seenTargets.has(member.name)) return;
      seenTargets.add(member.name);
      targets.push(member);
    };
    for (const rawName of requestedNames) {
      if (rawName === COORDINATOR_NAME) {
        if (!isBatch && requestedNames.length === 1) {
          throw new Error("Cannot kill the coordinator.");
        }
        skipped.push({ name: COORDINATOR_NAME, reason: "Coordinator cannot be killed." });
        continue;
      }
      const exact = state.members.find((m) => m.name === rawName);
      if (exact) {
        if (exact.killed) {
          if (!isBatch && requestedNames.length === 1 && !options.filter) {
            return {
              killed: rawName,
              killedNames: [],
              skipped: [],
              cleanedWorkspace: false,
              view: await this.getView(root)
            };
          }
          skipped.push({ name: rawName, reason: "Already killed." });
          continue;
        }
        addTarget(exact);
      } else {
        const groupNames = resolveGroupTargets(rawName, liveWorkerNames);
        if (groupNames.length === 0) {
          if (!isBatch && requestedNames.length === 1 && !options.filter) {
            throw new Error(`No swarm worker named "${rawName}".`);
          }
          skipped.push({ name: rawName, reason: "No matching live worker." });
          continue;
        }
        for (const groupName of groupNames) {
          const member = state.members.find((m) => m.name === groupName && !m.killed);
          if (member) addTarget(member);
        }
      }
    }
    if (options.filter) {
      for (const worker of liveWorkerRecords) {
        if (!isUser && callerName !== COORDINATOR_NAME && worker.spawnedBy !== callerName) {
          continue;
        }
        const liveState = this.computeMemberState(worker);
        if (options.filter === "done") {
          if (worker.doneSeq !== void 0 && liveState !== "working") addTarget(worker);
        } else if (options.filter === "failed") {
          if (worker.phase === "failed" && liveState !== "working") addTarget(worker);
        } else if (options.filter === "stopped") {
          if (liveState === "stopped") addTarget(worker);
        }
      }
    }
    const permittedTargets = [];
    for (const target of targets) {
      if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
        if (!isBatch && targets.length === 1) {
          throw new Error(`Permission denied: @${callerName} may only kill helpers it added (cannot kill @${target.name}).`);
        }
        skipped.push({ name: target.name, reason: `Permission denied: not added by @${callerName}.` });
        continue;
      }
      permittedTargets.push(target);
    }
    const authority = isUser ? { kind: "user" } : { kind: "ancestor", agent: callerName === COORDINATOR_NAME ? root : caller };
    const killedNames = [];
    let hadIsolatedWorkspace = false;
    let allWorkspacesCleaned = true;
    const singleExplicitTarget = !isBatch && !options.filter && permittedTargets.length === 1;
    for (const target of permittedTargets) {
      if (!force && target.workspaceMode !== "inherit" && !target.workspaceTransferred) {
        const safety = await inspectWorkspaceSafety({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          ...target.gitBranch ? { gitBranch: target.gitBranch } : {},
          baseCwd: this.cwdOf(root)
        });
        if (!safety.safe) {
          const reason = `Isolated workspace "${target.workspacePath}" has unlanded work (${safety.reason}).`;
          const landHint = target.gitBranch ? `commit/merge branch \`${target.gitBranch}\` first` : `commit/land changes in \`${target.workspacePath}\` first`;
          if (singleExplicitTarget) {
            throw new Error(
              `Refusing to kill @${target.name}: ${reason} To keep this work, ${landHint} or use \`swarm({ action: "replace", name: "${target.name}" })\` to hand off the workspace. Only pass \`force: true\` if you intentionally want to permanently discard these changes.`
            );
          }
          skipped.push({
            name: target.name,
            reason: `${reason} To keep work, ${landHint} or use \`replace\`; only pass \`force: true\` to discard.`
          });
          continue;
        }
      }
      this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} was killed while waiting.`);
      this.interrupting.add(target.sessionId);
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
      this.actionablePostInTurn.delete(target.sessionId);
      this.workerPrematureStops.delete(target.sessionId);
      this.reportedFailureForTurn.delete(target.sessionId);
      this.postRateWindows.delete(`${root.id}:${target.name}`);
      let cleanedThis = false;
      if (target.workspaceMode !== "inherit" && !target.workspaceTransferred) {
        hadIsolatedWorkspace = true;
        cleanedThis = await cleanupWorkerWorkspace({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          baseCwd: this.cwdOf(root)
        });
        if (!cleanedThis) allWorkspacesCleaned = false;
      }
      await this.updateStateDurable(root, (current) => ({
        ...current,
        members: patchMember(current.members, target.name, (member) => ({
          ...member,
          killed: true,
          killedAt: Date.now(),
          phase: "killed",
          wakeMode: "working"
        }))
      }));
      await this.appendBoardPostDurable(root, {
        author: "system",
        authorRole: "system",
        content: `Worker @${target.name} was permanently killed by @${isUser ? "user" : callerName}` + (target.workspaceMode !== "inherit" && !target.workspaceTransferred ? cleanedThis ? " (isolated workspace removed)." : " (warning: isolated workspace could not be fully removed)." : "."),
        mentions: [],
        kind: "kill"
      });
      killedNames.push(target.name);
    }
    if (isUser && killedNames.length > 0) {
      const updatedState = this.stateOf(root.session);
      const remainingLiveWorkers = updatedState.members.filter((m) => m.role === "worker" && !m.killed).length;
      const guard = this.coordinatorGuards.get(root.id);
      if (remainingLiveWorkers === 0 && guard && !guard.awaitingInitialSpawn) {
        this.clearCoordinatorGuard(root.id);
      }
    }
    const cleanedWorkspace = hadIsolatedWorkspace && allWorkspacesCleaned;
    return {
      killed: killedNames.join(", "),
      killedNames,
      skipped,
      cleanedWorkspace,
      view: await this.getView(root)
    };
  }
  /** Sweep orphaned worktrees/clones for this session that no longer belong to any live worker. */
  async cleanupOrphanWorkspaces(root, options = {}) {
    const state = this.stateOf(root.session);
    const activePaths = new Set(
      state.members.filter((m) => !m.killed && m.workspaceMode !== "inherit").map((m) => m.workspacePath)
    );
    return cleanupOrphanWorkspaces({
      sessionId: root.id,
      baseCwd: this.cwdOf(root),
      activeWorkspacePaths: activePaths,
      ...options.force ? { force: true } : {},
      ...this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}
    });
  }
  /** Softly interrupt a working member's current turn without killing it. */
  async interruptWorker(root, name2) {
    const state = this.stateOf(root.session);
    const target = state.members.find((m) => m.name === name2 && !m.killed);
    if (!target) throw new Error(`No active member named "${name2}".`);
    if (target.role === "coordinator") {
      this.clearCoordinatorGuard(root.id);
      root.cancel?.("user", { keepInbox: true });
    } else {
      this.interrupting.add(target.sessionId);
      this.ctx.subagents.interrupt(target.sessionId, { kind: "user" });
    }
    return this.getView(root);
  }
  /**
   * Build the static Swarm system-prompt section (identity, playbook, board rules).
   * Kept free of per-post dynamic state so system prompt KV-cache prefixes hit across turns;
   * dynamic board state is served by `buildPromptContext` via `ctx.systemPrompt.context`.
   */
  buildPromptSection(agent, options = {}) {
    if (!agent) return "";
    const root = this.rootOf(agent);
    const state = this.stateOf(root.session);
    if (!state.active) {
      if (agent.id !== root.id) return "";
      return "Swarm mode is available via `swarm`, but ONLY when the user explicitly invokes `/swarm` or asks for a multi-agent swarm (use the regular `subagent` tool for ordinary delegation). Never start or inspect a swarm on your own.";
    }
    const selfName = this.rosterNameOf(agent);
    const selfRecord = state.members.find((m) => m.name === selfName);
    const isCoordinator = selfName === COORDINATOR_NAME;
    const isSelfIsolated = selfRecord?.isolated === true;
    const isSelfReadOnly = selfRecord?.readOnly === true;
    const workerOwner = selfRecord?.spawnedBy ?? COORDINATOR_NAME;
    const rolePlaybook = isCoordinator ? [
      "### Coordinator Playbook",
      "- **Do not do the technical work**: coding, investigations, builds/tests, and review fixes go to workers. Read what comes back, judge it, and decide next steps. Run at most 1\u20132 quick read-only lookups to plan a split, and **never** end a turn mid-plan before dispatching workers. If the user asks for something new mid-swarm, brief a worker for it instead of doing it inline.",
      '- **Size & split cleanly**: keep the swarm lean (usually 2\u20134 workers; split only along truly independent files/targets \u2014 never let two authors edit the same file). Name workers for their job using lowercase letters, digits, and hyphens starting with a letter (`parser`, `auth-fix`, `verifier` \u2014 never `agent-1`). Pair every 2\u20134 authors (`workspace: "share"`) with 1 read-only verifier (`workspace: "inherit"`, `read_only: true`).',
      "- **Write complete, self-contained briefs**: a fresh worker has not seen this conversation unless `fork` is set. Every `brief` is public and must state: (1) owned files/scope, (2) what NOT to touch, (3) key context/constraints it cannot easily infer, and (4) exact done criteria \u2014 require workers to start completion posts with `@coordinator [done] <summary>` (e.g. `@coordinator [done] Updated src/parser.ts (branch ..., commit ...); tests pass.`).",
      '- **Isolation & read-only controls**: pass `read_only: true` (with `workspace: "inherit"`) for verifiers, reviewers, and researchers to enforce host-side read-only tool/sandbox guards. Pass `isolated: true` (cannot combine with `fork`) for blind/zero-context evaluation or independent review \u2014 an isolated worker sees NO peer roster, NO board history, cannot call `swarm_read`, and is skipped by `@all` (wake it only via direct `@<name>`).',
      '- **Model, thinking effort & backend discipline**: leave `model`, `reasoning_effort`, and `provider` unset on `add` unless the user asked or a specific role clearly benefits from tuning `reasoning_effort` (e.g., `high`/`max` for deep architecture/review/debugging, `off`/`low` for quick mechanical lookups; check `swarm({ action: "models" })` for model-supported effort levels, or pass `"default"` to reset). Only call `model` to switch routes or adjust `reasoning_effort` (state `reason`; never `kill` and `add` just to change model/effort).',
      "- **Member states**: `working` = mid-turn (messages queue for when it finishes; do not expect an immediate reply or kill it prematurely); `waiting` = idle at zero cost (hand it follow-up work via `@name`); `stopped` = unloaded (`@name` or `resume` revives it); `killed` = permanent tombstone (name cannot be reused).",
      '- **Land isolated work BEFORE `kill`**: `workspace: "share"` creates a git worktree from `HEAD` (uncommitted edits in the parent repo are NOT copied). Require authors to `git add && git commit` inside their workspace and include their branch + commit hash in `[done]`. Before `kill`, merge each branch into the main workspace (e.g. `git merge <branch>`, or delegate multi-branch integration to an `integrator` worker on `workspace: "inherit"`) and verify tests pass. Push to a remote only if the user asks. NEVER pass `force: true` to `kill` just to bypass an unlanded-work error unless you intentionally want to discard those changes.',
      `- **Recover failures & manage slots (cap ${state.maxLiveWorkers})**:`,
      '  - When a worker is `stopped` or `FAILED` once, try `swarm({ action: "resume", name })` first (0 extra slots). If it fails repeatedly (`x2+`) or `resume` fails, use `swarm({ action: "replace", name, model? })` to hand off its task and isolated workspace at **0 net slots** (works even at full capacity).',
      '  - Keep `waiting` workers if follow-up work is coming; once a `[done]` worker\'s changes are landed (or a failed worker is unneeded), free its slot with `swarm({ action: "kill", name })`, `names: [...]`, or `filter: "done" | "failed"`. Killing a worker does NOT kill helpers it added.',
      "- **Waiting, stalls & wrap-up**:",
      "  - Once workers are `working`, prefer briefly updating the user and ending your turn \u2014 worker `@coordinator` posts will wake you automatically without blocking the UI. Only call `swarm_wait({ since })` when you explicitly need to wait silently inside the same turn (pass the highest `#seq` you have seen; it returns new `messages` directly so do NOT immediately call `swarm_read({ since })` again).",
      "  - If a `Stall Warning` appears or every worker is `waiting` while the goal is unfinished, unblock it immediately: route unaddressed results, re-ping unanswered mentions, `resume`/`replace` failed workers, or assign the next step.",
      "  - Before giving the final answer to the user, post one line `[done] <summary>` (with NO `@`) on the board."
    ] : [
      "### Worker Playbook",
      "- **Stay in your lane**: own only what your brief assigns and never touch files owned by other workers.",
      ...isSelfReadOnly ? ["- **Read-only mode (host-enforced)**: you are strictly read-only. Do NOT attempt to write, edit, patch, or delete files or run mutating shell commands; use read/search tools and read-only verification commands only."] : [],
      ...isSelfIsolated ? ["- **Isolated (blind) mode**: you have zero prior conversation history, no peer roster visibility, and no board history access. Rely strictly on your assignment brief and the files/evidence you inspect directly."] : [],
      '- **Do not chat or stop mid-task**: the board is NOT a chat room. Do NOT call `swarm_post` (or emit a plain reply and end your turn) just to say "understood / starting / reading files now". Call your tools immediately and keep working until your slice is implemented and verified.',
      "- **Verify with evidence**: if you are a verifier, read the actual diffs/files and run tests/commands \u2014 never approve from another worker's summary alone. Report issues directly to the author by `@name` with exact `file:line` and repro steps (do NOT edit their files and do NOT CC `@coordinator` unless blocked); post `@coordinator [done] ...` once verified.",
      `- **Doorbell addressing & \`[done]\` format**: \`@<name>\` is a wakeup doorbell, never a CC (every \`@mention\` wakes that agent and costs a turn). Only call \`swarm_post\` when you have a final deliverable (\`@${workerOwner} [done] <summary>\`), a peer handoff (\`@<peer>\`), or a real blocker (\`@${workerOwner} ...\`). Start completion posts with \`[done]\` immediately after \`@mention\` (exact format: \`@${workerOwner} [done] <summary>\` \u2014 NEVER put \`[done]\` at the end).`,
      "- **Commit & end your turn cleanly**: if you are in a `share`/`branch` workspace, `git add && git commit` your changes and include the branch name + commit hash in your `[done]` post (push to a remote only if asked). ONLY after posting your final `[done]` report, peer handoff, or blocker via `swarm_post`, **stop calling tools and end your turn immediately** \u2014 do NOT call `swarm_wait` (calling `swarm_wait` keeps you marked `working` in DSH; ending your turn puts you in `waiting` cleanly so future `@mentions` wake you).",
      "- **Helpers**: do NOT spawn sub-helpers unless your brief explicitly requests it or your slice genuinely requires parallel sub-tasks. If you do spawn helpers, you may manage (`model`/`resume`/`replace`/`kill`) only helpers you added."
    ];
    const boardRules = isSelfIsolated ? [
      "### Shared Message Board Rules (Isolated Mode)",
      `- Use \`swarm_post\` to send your final \`@${workerOwner} [done] <summary>\` report or blockers.`,
      "- Board history (`swarm_read`) and peer roster inspection are disabled in isolated mode; work strictly from your brief and direct workspace inspection.",
      '- Never poll `swarm({ action: "status" })` in a loop. Post via `swarm_post` and end your turn.'
    ] : [
      "### Shared Message Board Rules",
      "- Use `swarm_post` to post updates, questions, handoffs, or `[done]` reports to the public board.",
      "- `@<name>` is a wakeup doorbell, never a CC (supports exact names, shard prefixes like `@coder` for `coder-1..k`, and `@all` strictly for swarm-wide rules/decisions \u2014 never for routine status).",
      "- Cite earlier board posts by `#seq` (e.g. `#4`) \u2014 never copy-paste or paraphrase another member's full report into a new post.",
      "- Use `swarm_read({ since, limit, seqs })` to read full untruncated board history (`since: 0` from the start, or `seqs: [4]` for a specific post).",
      '- Never poll `swarm({ action: "status" })` in a loop. Coordinator may wait with `swarm_wait({ since })` (returns new posts directly); workers should post via `swarm_post` and end their turn.'
    ];
    const modeBadges = [
      ...isSelfIsolated ? ["isolated"] : [],
      ...isSelfReadOnly ? ["read-only"] : []
    ];
    const lines = [
      "## Active Swarm Mode",
      `Your roster name is \`@${selfName}\` (role: ${isCoordinator ? "coordinator" : "worker"}${modeBadges.length > 0 ? `, mode: ${modeBadges.join(", ")}` : ""}).`,
      ...selfRecord?.spawnedBy ? [`You were spawned by \`@${selfRecord.spawnedBy}\`. Report final deliverables and blockers to \`@${selfRecord.spawnedBy}\` on the board.`] : [],
      ...selfRecord?.workspaceMode && selfRecord.workspaceMode !== "inherit" ? [`Your isolated workspace (${selfRecord.workspaceMode}) is at \`${selfRecord.workspacePath}\` on branch \`${selfRecord.gitBranch ?? "HEAD"}\`.`] : [],
      "",
      ...rolePlaybook,
      "",
      ...boardRules
    ];
    if (options.includeLiveContext) {
      const live = this.buildPromptContext(agent);
      if (live) lines.push("", live);
    }
    return lines.join("\n");
  }
  /**
   * Build the dynamic per-step Swarm context snapshot (title, board head, unread count,
   * capacity, stall warning, live roster, and recent posts) for `ctx.systemPrompt.context`.
   */
  buildPromptContext(agent) {
    if (!agent) return "";
    const root = this.rootOf(agent);
    const state = this.stateOf(root.session);
    if (!state.active) return "";
    const selfName = this.rosterNameOf(agent);
    const selfRecord = state.members.find((m) => m.name === selfName);
    if (selfRecord?.isolated === true) {
      const modeDesc = selfRecord.readOnly ? "isolated (blind \u2014 no peer roster or board history), read-only (host-enforced)" : "isolated (blind \u2014 no peer roster or board history)";
      return [
        `### Live Swarm State ("${state.title}")`,
        `Mode: ${modeDesc}.`,
        `Your assignment post: #${selfRecord.spawnSeq ?? selfRecord.lastReadSeq ?? 0}.`
      ].join("\n");
    }
    const activeMembers = state.members.filter((m) => !m.killed);
    const head = headSeqOf(state);
    const selfReadSeq = selfRecord?.lastReadSeq ?? 0;
    const selfUnread = state.posts.filter((p) => p.seq > selfReadSeq).length;
    const liveWorkers = activeMembers.filter((m) => m.role === "worker");
    const doneWorkers = liveWorkers.filter((m) => m.doneSeq !== void 0 && this.computeMemberState(m) !== "working");
    const failedWorkers = liveWorkers.filter((m) => m.phase === "failed");
    const stoppedWorkers = liveWorkers.filter((m) => this.computeMemberState(m) === "stopped" && m.phase !== "failed");
    const liveMemberSummaries = state.members.map((m) => ({
      name: m.name,
      role: m.role,
      state: this.computeMemberState(m),
      ...m.phase ? { phase: m.phase } : {},
      ...m.lastReadSeq !== void 0 ? { lastReadSeq: m.lastReadSeq } : {},
      ...m.waitSince !== void 0 ? { waitSince: m.waitSince } : {},
      ...m.wakeMode ? { wakeMode: m.wakeMode } : {},
      ...m.isolated ? { isolated: true } : {}
    }));
    const guard = this.coordinatorGuards.get(root.id);
    const awaitingInitialSpawn = guard?.goalActive === true && guard.awaitingInitialSpawn === true;
    const stallWarning = this.computeStallWarning(state, liveMemberSummaries, guard);
    const rosterLines = activeMembers.map((m) => {
      const liveState = this.computeMemberState(m);
      const live = this.ctx.agents.get(m.sessionId);
      const currentModel = sanitizeModelRef(live?.model?.current()) ?? sanitizeModelRef(m.model) ?? this.modelRefOf(live);
      const modelStr = currentModel ? formatModelRouteLabel(currentModel) : "default";
      const wsInfo = m.workspaceMode === "inherit" ? "inherit" : `${m.workspaceMode}:${m.gitBranch ?? m.workspacePath}`;
      const unreadCount = state.posts.filter((p) => p.seq > (m.lastReadSeq ?? 0)).length;
      const flagParts = [];
      if (m.isolated) flagParts.push("isolated");
      if (m.readOnly) flagParts.push("read-only");
      const flagHint = flagParts.length > 0 ? `, ${flagParts.join(", ")}` : "";
      const parkHint = m.waitSince !== void 0 && m.wakeMode && m.wakeMode !== "working" ? `, parked=${m.wakeMode}@#${m.waitSince}` : "";
      const healthParts = [];
      if (m.phase === "failed") {
        const failCountStr = m.failureCount && m.failureCount > 1 ? ` x${m.failureCount}` : "";
        healthParts.push(`FAILED${failCountStr}${m.lastStopReason ? `:${m.lastStopReason}` : ""}${m.lastError ? ` (${m.lastError.slice(0, 80)})` : ""}`);
      }
      if (m.doneSeq !== void 0 && liveState !== "working") {
        healthParts.push(`done@#${m.doneSeq}`);
      }
      const healthHint = healthParts.length > 0 ? `, ${healthParts.join(", ")}` : "";
      return `- @${m.name} (${m.role}, ${liveState}, model=${modelStr}, workspace=${wsInfo}${flagHint}, unread=${unreadCount}${parkHint}${healthHint})`;
    });
    const recentBoard = state.posts.slice(-8).map((p) => {
      const snippet = p.content.length > 280 ? `${p.content.slice(0, 280)}... [truncated; call swarm_read({ seqs: [${p.seq}] })]` : p.content;
      return `[#${p.seq}] @${p.author}: ${snippet}`;
    });
    const capacityParts = [`${liveWorkers.length}/${state.maxLiveWorkers} live workers`];
    if (doneWorkers.length > 0) capacityParts.push(`${doneWorkers.length} done`);
    if (failedWorkers.length > 0) capacityParts.push(`${failedWorkers.length} failed`);
    if (stoppedWorkers.length > 0) capacityParts.push(`${stoppedWorkers.length} stopped`);
    const capacityLine = `Capacity: ${capacityParts.join(", ")}.` + (liveWorkers.length >= Math.ceil(state.maxLiveWorkers * 0.7) && (doneWorkers.length > 0 || failedWorkers.length > 0) ? ' Slots are running high \u2014 reclaim finished/unneeded workers with `swarm({ action: "kill", filter: "done" | "failed" })` or use `replace` (0 net slots).' : "");
    const isCoordinator = selfName === COORDINATOR_NAME;
    const lines = [
      `### Live Swarm State ("${state.title}")`,
      `Board head: #${head} (your last_read_seq: #${selfReadSeq}, unread: ${selfUnread}).`,
      capacityLine,
      ...isCoordinator && liveWorkers.length === 0 && !awaitingInitialSpawn ? ["Swarm status: idle (0 live workers). Answer normal follow-up questions directly; only spawn new workers if a new multi-agent task is needed."] : [],
      ...!this.store.isDurable ? [`**Storage Warning**: durable storage unavailable${this.store.lastError ? ` (${this.store.lastError})` : ""}; board state is in-memory only.`] : [],
      ...isCoordinator && stallWarning ? [`**Stall Warning**: ${stallWarning}`] : [],
      "",
      "### Swarm Roster",
      ...rosterLines
    ];
    if (recentBoard.length > 0) {
      lines.push("", "### Recent Board Activity", ...recentBoard);
    }
    return lines.join("\n");
  }
  // ---- Internal helpers ----
  async buildFullView(root, includeModels) {
    const state = this.stateOf(root.session);
    const head = headSeqOf(state);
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
      const currentModel = sanitizeModelRef(live?.model?.current()) ?? sanitizeModelRef(member.model) ?? this.modelRefOf(live);
      const modelLabel = currentModel ? `${currentModel.provider}/${currentModel.model}` : "default";
      const reasoningEffort = currentModel?.reasoningEffort;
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
        ...member.isolated ? { isolated: true } : {},
        ...member.readOnly ? { readOnly: true } : {},
        ...member.spawnSeq !== void 0 ? { spawnSeq: member.spawnSeq } : {},
        createdAt: member.createdAt,
        ...member.killedAt !== void 0 ? { killedAt: member.killedAt } : {},
        ...member.lastReadSeq !== void 0 ? { lastReadSeq: member.lastReadSeq } : {},
        ...member.lastNudgedSeq !== void 0 ? { lastNudgedSeq: member.lastNudgedSeq } : {},
        ...member.waitSince !== void 0 ? { waitSince: member.waitSince } : {},
        ...member.wakeMode ? { wakeMode: member.wakeMode } : {},
        ...member.phase ? { phase: member.phase } : {},
        ...member.lastStopReason ? { lastStopReason: member.lastStopReason } : {},
        ...member.lastError ? { lastError: member.lastError } : {},
        ...member.failureCount !== void 0 && member.failureCount > 0 ? { failureCount: member.failureCount } : {},
        ...member.doneSeq !== void 0 ? { doneSeq: member.doneSeq } : {},
        ...member.replacedBy ? { replacedBy: member.replacedBy } : {},
        ...member.workspaceTransferred ? { workspaceTransferred: true } : {},
        state: this.computeMemberState(member),
        modelLabel,
        ...reasoningEffort ? { reasoningEffort } : {},
        unread,
        postCount: stats?.count ?? 0,
        ...stats ? { lastPostSeq: stats.lastSeq } : {}
      };
    });
    const liveWorkers = state.members.filter((m) => m.role === "worker" && !m.killed).length;
    const guard = this.coordinatorGuards.get(root.id);
    const stallWarning = this.computeStallWarning(state, members, guard);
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
      ...!this.store.isDurable ? { durable: false, ...this.store.lastError ? { persistenceError: this.store.lastError } : {} } : {},
      members,
      posts: state.posts,
      ...availableModels ? { availableModels } : {}
    };
  }
  computeViewEtag(state, members, head, stallWarning) {
    const memberSig = members.map((m) => `${m.name}:${m.state}:${m.phase ?? ""}:${m.doneSeq ?? ""}:${m.failureCount ?? 0}:${m.lastError ?? ""}:${m.modelLabel}:${m.reasoningEffort ?? ""}:${m.isolated ? "I" : ""}:${m.readOnly ? "R" : ""}:${m.lastReadSeq ?? 0}:${m.waitSince ?? ""}:${m.wakeMode ?? ""}`).join("|");
    const raw = `${state.active ? 1 : 0}|${this.store.isDurable ? 1 : 0}|${state.title}|${state.maxLiveWorkers}|${head}|${state.posts.length}|${stallWarning ?? ""}|${memberSig}`;
    return createHash("sha256").update(raw).digest("hex").slice(0, 32);
  }
  /** Lightweight stall detector (cheap monitor equivalent without an extra LLM worker). */
  computeStallWarning(state, members, guard) {
    if (!state.active) return void 0;
    const liveMembers = members.filter((m) => m.state !== "killed");
    const liveWorkers = liveMembers.filter((m) => m.role === "worker");
    const isActivelyWorking = (m) => m.state === "working" && !(m.waitSince !== void 0 && m.wakeMode && m.wakeMode !== "working");
    if (liveMembers.some(isActivelyWorking)) return void 0;
    const awaitingInitialSpawn = guard?.goalActive === true && guard.awaitingInitialSpawn === true;
    const goalStartSeq = guard?.goalActive === true ? guard.goalStartSeq : 0;
    const lastNonSystem = [...state.posts].reverse().find((p) => p.kind === "message" || p.kind === "brief");
    if (lastNonSystem && lastNonSystem.seq > goalStartSeq && lastNonSystem.author === COORDINATOR_NAME && lastNonSystem.kind === "message" && isCoordinatorDonePost(lastNonSystem.content)) {
      return void 0;
    }
    if (liveWorkers.length === 0) {
      if (awaitingInitialSpawn) {
        return 'Possible stall: @coordinator is idle with 0 live workers and no [done] summary; spawn worker(s) with swarm({ action: "add", ... }) or post [done] to wrap up.';
      }
      return void 0;
    }
    const failedWorkers = liveWorkers.filter((m) => m.phase === "failed");
    if (failedWorkers.length > 0) {
      const names = failedWorkers.map((m) => `@${m.name}`).join(", ");
      return `Action needed: ${names} stopped abnormally; use resume, replace (0 net slots), or kill to recover.`;
    }
    if (!lastNonSystem) return void 0;
    const activeNames = liveMembers.map((m) => m.name);
    const isolatedNames = new Set(liveMembers.filter((m) => m.isolated).map((m) => m.name));
    for (const member of liveMembers) {
      const lastRead = member.lastReadSeq ?? 0;
      const unreadMention = [...state.posts].reverse().find(
        (p) => p.seq > lastRead && p.author !== member.name && (p.kind === "message" || p.kind === "brief") && resolveDispatchTargets(p.mentions, p.author, activeNames, { excludeFromAll: isolatedNames }).includes(member.name)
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
  postMatchesWaiter(post, memberName, mentionsOnly, activeMemberNames, isolatedNames) {
    if (post.author === memberName) return false;
    if (post.kind === "kill" || post.kind === "model-switch") return false;
    const dispatchOptions = isolatedNames && isolatedNames.size > 0 ? { excludeFromAll: isolatedNames } : void 0;
    if (post.kind === "system") {
      return post.mentions.length > 0 && resolveDispatchTargets(post.mentions, post.author, activeMemberNames, dispatchOptions).includes(memberName);
    }
    if (!mentionsOnly) return true;
    return resolveDispatchTargets(post.mentions, post.author, activeMemberNames, dispatchOptions).includes(memberName);
  }
  notifyWaiters(root, post) {
    const bucket = this.waiters.get(root.id);
    const woken = /* @__PURE__ */ new Set();
    if (!bucket || bucket.size === 0) return woken;
    const state = this.stateOf(root.session);
    const activeMembers = state.members.filter((m) => !m.killed);
    const activeNames = activeMembers.map((m) => m.name);
    const isolatedNames = new Set(activeMembers.filter((m) => m.isolated).map((m) => m.name));
    const head = Math.max(headSeqOf(state), post.seq);
    for (const waiter of [...bucket]) {
      const waiterMember = activeMembers.find((m) => m.name === waiter.memberName);
      const waiterIsolated = waiterMember?.isolated === true;
      const effectiveSince = waiterIsolated ? Math.max(waiter.since, waiterMember?.spawnSeq ?? 0) : waiter.since;
      if (post.seq <= effectiveSince) continue;
      const effectiveMentionsOnly = waiterIsolated ? true : waiter.mentionsOnly;
      if (!this.postMatchesWaiter(post, waiter.memberName, effectiveMentionsOnly, activeNames, isolatedNames)) continue;
      waiter.cleanup();
      woken.add(waiter.memberName);
      this.recordMemberRead(root, waiter.memberName, head);
      this.recordMemberWait(root, waiter.memberName, "working");
      const posts = waiterIsolated ? state.posts.filter(
        (p) => p.seq > effectiveSince && this.postMatchesWaiter(p, waiter.memberName, true, activeNames, isolatedNames)
      ) : state.posts.filter((p) => p.seq > waiter.since);
      waiter.resolve({
        woken: true,
        immediate: false,
        head,
        since: effectiveSince,
        posts
      });
    }
    return woken;
  }
  rejectAllWaiters(message) {
    for (const bucket of this.waiters.values()) {
      for (const waiter of [...bucket]) {
        waiter.cleanup();
        waiter.reject(new Error(message));
      }
    }
    this.waiters.clear();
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
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, (member2) => ({
        ...member2,
        lastReadSeq: Math.max(member2.lastReadSeq ?? 0, seq)
      }))
    }));
  }
  recordMemberNudged(root, name2, seq) {
    if (seq <= 0) return;
    const state = this.stateOf(root.session);
    const member = state.members.find((m) => m.name === name2);
    if (!member || (member.lastNudgedSeq ?? 0) >= seq) return;
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, (member2) => ({
        ...member2,
        lastNudgedSeq: Math.max(member2.lastNudgedSeq ?? 0, seq)
      }))
    }));
  }
  recordMemberWait(root, name2, wakeMode, waitSince) {
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, (member) => ({
        ...member,
        wakeMode,
        ...waitSince !== void 0 ? { waitSince } : {}
      }))
    }));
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
      this.postRateWindows.set(key, recent);
      throw new Error(
        `Board rate limit exceeded for @${authorName} (${this.rateLimitPerMinute} posts/min). Wait briefly or batch your updates into a single \`swarm_post\`.`
      );
    }
    recent.push(now);
    this.postRateWindows.set(key, recent);
    if (this.postRateWindows.size > 64) {
      for (const [k, list] of this.postRateWindows) {
        if (list.every((ts) => ts <= cutoff)) this.postRateWindows.delete(k);
      }
    }
  }
  createBoardPost(root, input) {
    const state = this.stateOf(root.session);
    return {
      id: `post-${state.nextPostSeq}-${randomBytes2(3).toString("hex")}`,
      seq: state.nextPostSeq,
      author: input.author,
      authorRole: input.authorRole,
      content: input.content,
      mentions: [...input.mentions],
      kind: input.kind,
      timestamp: Date.now()
    };
  }
  appendBoardPost(root, input) {
    const post = this.createBoardPost(root, input);
    this.updateState(root, (current) => withPost(current, post, this.maxBoardPosts));
    return post;
  }
  async appendBoardPostDurable(root, input) {
    const post = this.createBoardPost(root, input);
    await this.updateStateDurable(root, (current) => withPost(current, post, this.maxBoardPosts));
    return post;
  }
  registerWorkspaceWritableRoots(root, childSessionId, info) {
    const policy = this.ctx.get("sandboxPolicy");
    if (!policy || typeof policy.registerWritableRoot !== "function") return;
    const childAgent = this.ctx.agents.get(childSessionId);
    const workRoot = info.provisionedRoot ?? info.workspacePath;
    const register = (session, dir, label) => {
      try {
        policy.registerWritableRoot(session, dir);
      } catch (err) {
        this.ctx.logger?.warn?.(
          `[dsh-plugin-swarm] Failed to register writable sandbox root "${dir}" for ${label}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    };
    if (childAgent) {
      const childRoots = /* @__PURE__ */ new Set();
      if (info.mode === "share" && info.repoRoot) {
        childRoots.add(info.repoRoot);
      }
      if (workRoot && (!info.repoRoot || !childRoots.has(info.repoRoot) || !isSameOrWithinPath(info.repoRoot, workRoot))) {
        childRoots.add(workRoot);
      }
      for (const dir of childRoots) {
        register(childAgent.session, dir, `worker session ${childSessionId}`);
      }
    }
    if (workRoot && (!info.repoRoot || !isSameOrWithinPath(info.repoRoot, workRoot))) {
      register(root.session, workRoot, `coordinator session ${root.id}`);
    }
  }
  async applyReadOnlySandbox(childSessionId) {
    const policy = this.ctx.get("sandboxPolicy");
    if (!policy || typeof policy.setSandboxMode !== "function") return;
    const childAgent = this.ctx.agents.get(childSessionId);
    if (!childAgent) return;
    try {
      await policy.setSandboxMode(childAgent.session, "read-only");
    } catch {
    }
  }
  cwdOf(agent) {
    const wd = this.ctx.get("workingDirectory");
    return wd?.get(agent.session) ?? agent.session.header.cwd ?? process.cwd();
  }
  modelRefOf(agent) {
    if (!agent) return void 0;
    const cur = sanitizeModelRef(agent.model?.current());
    if (cur) return cur;
    if (agent.options?.provider && agent.options.model) {
      return sanitizeModelRef({
        provider: agent.options.provider,
        model: agent.options.model,
        ...agent.options.reasoningEffort !== void 0 ? { reasoningEffort: agent.options.reasoningEffort } : {}
      });
    }
    return void 0;
  }
  /**
   * Resolve model + reasoning effort selection cleanly:
   *  - Explicit `model` changes provider/model; if `reasoningEffort` is omitted and the model changed,
   *    we do NOT carry over an old effort that might be unsupported by the new model.
   *  - Explicit `reasoningEffort` alone inherits `fallbackModel`'s provider/model and overrides only effort.
   *  - `reasoningEffort: "default"` explicitly clears reasoningEffort to let the provider/model default apply.
   *  - When the matched catalog model advertises `reasoningEfforts`, validate the requested level early
   *    with a clear error listing the model's supported values.
   */
  async resolveModelSelection(caller, options) {
    const rawModel = options.model?.trim();
    const rawEffort = normalizeReasoningEffort(options.reasoningEffort);
    const fallback = sanitizeModelRef(options.fallbackModel);
    if (!rawModel && !rawEffort) {
      return {
        ...fallback ? {
          modelRef: fallback,
          agentOptions: {
            provider: fallback.provider,
            model: fallback.model,
            ...fallback.reasoningEffort ? { reasoningEffort: fallback.reasoningEffort } : {}
          }
        } : {}
      };
    }
    const catalog = await this.listModels(caller, true);
    let resolvedBase;
    let catalogEntry;
    if (rawModel) {
      const lower = rawModel.toLowerCase();
      catalogEntry = catalog.find((m) => m.display.toLowerCase() === lower) ?? catalog.find((m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower);
      if (catalogEntry) {
        resolvedBase = { provider: catalogEntry.provider, model: catalogEntry.id };
      } else {
        const slash = rawModel.indexOf("/");
        if (slash > 0 && slash < rawModel.length - 1) {
          resolvedBase = { provider: rawModel.slice(0, slash), model: rawModel.slice(slash + 1) };
        } else {
          const current = this.modelRefOf(caller) ?? fallback;
          if (current) {
            resolvedBase = { provider: current.provider, model: rawModel };
          } else {
            throw new Error(`Unknown model "${rawModel}". Run \`swarm({ action: "models", all: true })\` to list available models.`);
          }
        }
        const exactKey = `${resolvedBase.provider}/${resolvedBase.model}`.toLowerCase();
        catalogEntry = catalog.find((m) => m.display.toLowerCase() === exactKey);
      }
    } else if (fallback) {
      resolvedBase = { provider: fallback.provider, model: fallback.model };
      const exactKey = `${fallback.provider}/${fallback.model}`.toLowerCase();
      catalogEntry = catalog.find((m) => m.display.toLowerCase() === exactKey);
    }
    let effectiveEffort;
    if (rawEffort) {
      if (isResetReasoningEffort(rawEffort)) {
        effectiveEffort = void 0;
      } else if (catalogEntry?.reasoningEfforts !== void 0) {
        if (catalogEntry.reasoningEfforts.length === 0) {
          throw new Error(
            `Model "${catalogEntry.display}" does not declare selectable reasoning efforts. Omit \`reasoning_effort\` or pass \`"default"\`.`
          );
        }
        const matched = catalogEntry.reasoningEfforts.find((e) => e.toLowerCase() === rawEffort.toLowerCase());
        if (!matched) {
          throw new Error(
            `Unsupported reasoning_effort "${rawEffort}" for model "${catalogEntry.display}". Supported levels: ${catalogEntry.reasoningEfforts.join(", ")} (or "default").`
          );
        }
        effectiveEffort = matched;
      } else {
        effectiveEffort = rawEffort;
      }
    } else if (resolvedBase && fallback && resolvedBase.provider === fallback.provider && resolvedBase.model === fallback.model) {
      effectiveEffort = fallback.reasoningEffort;
    }
    if (resolvedBase) {
      const modelRef = {
        provider: resolvedBase.provider,
        model: resolvedBase.model,
        ...effectiveEffort ? { reasoningEffort: effectiveEffort } : {}
      };
      return {
        modelRef,
        agentOptions: {
          provider: modelRef.provider,
          model: modelRef.model,
          ...modelRef.reasoningEffort ? { reasoningEffort: modelRef.reasoningEffort } : {}
        }
      };
    }
    return effectiveEffort ? { agentOptions: { reasoningEffort: effectiveEffort } } : {};
  }
  buildWorkerInitialPrompt(info) {
    const doneExample = info.workspaceMode !== "inherit" ? `\`swarm_post({ message: "@${info.spawnedBy} [done] <summary of changes, branch ${info.gitBranch ?? "<branch>"}, commit <hash>, and test output>" })\`` : `\`swarm_post({ message: "@${info.spawnedBy} [done] <concise summary of findings/changes and verification output>" })\``;
    const modeFlags = [
      ...info.isolated ? ["isolated (blind / zero-context)"] : [],
      ...info.readOnly ? ["read-only (host-enforced)"] : []
    ];
    const lines = [
      `You are worker \`@${info.workerName}\` in Swarm "${info.title}".`,
      `Spawned by: \`@${info.spawnedBy}\`.`,
      `Workspace (${info.workspaceMode}): \`${info.workspacePath}\`${info.gitBranch ? ` (branch: \`${info.gitBranch}\`)` : ""}.`,
      ...modeFlags.length > 0 ? [`Mode: ${modeFlags.join(", ")}.`] : [],
      "",
      `### Assignment (Board #${info.boardSeq})`,
      info.assignment,
      "",
      "### Execution & Reporting Rules",
      '- **Start executing immediately \u2014 do NOT post "starting / reading files" chatter**: do NOT call `swarm_post` or end your turn just to acknowledge the brief or announce a plan. Use your tools right away and keep working until your assigned task is complete and verified.',
      "- Stay strictly within your assigned scope; do not edit files owned by other workers.",
      ...info.readOnly ? ["- **Read-only constraint (host-enforced)**: you must NOT write, edit, patch, or delete files or execute mutating shell commands. Use read/search tools and read-only verification commands only."] : [],
      ...info.isolated ? ["- **Isolated (blind) mode**: you have no visibility into prior conversation history, peer workers, or board history (`swarm_read` is disabled). Rely strictly on this assignment and the files/evidence you inspect directly."] : [],
      ...info.workspaceMode !== "inherit" ? [`- Before reporting done, \`git add && git commit\` your changes in \`${info.workspacePath}\` (push to a remote only if explicitly asked).`] : [],
      `- Only call \`swarm_post\` when you have a real deliverable, peer handoff (\`@<peer>\`), or blocker (\`@${info.spawnedBy} ...\`). Put \`[done]\` right after the \`@mention\` (never at the end), e.g.: ${doneExample}`,
      "- ONLY after calling `swarm_post` with your final `[done]` report, peer handoff, or blocker, **stop calling tools and end your turn immediately** \u2014 do NOT call `swarm_wait`.",
      ...info.isolated ? ["- Do not spawn sub-helpers unless your assignment explicitly requires it."] : [`- Cite earlier posts by \`#seq\` (e.g. \`#${info.boardSeq}\`) and call \`swarm_read({ seqs: [...] })\` or \`swarm_read({ since: 0 })\` if you need earlier board history. Do not spawn sub-helpers unless your assignment requires it.`]
    ];
    if (info.coldForkContext) {
      const cf = info.coldForkContext;
      lines.push(
        "",
        `### Handover Context (Forked from \`@${cf.sourceName}\`, currently ${cf.sourceState})`,
        `\`@${cf.sourceName}\` is no longer loaded in memory, so its prior work is handed over from the shared board record below (use \`swarm_read({ since: 0 })\` if you need earlier posts).`
      );
      if (cf.handoverNote) {
        lines.push(`Handover note: ${cf.handoverNote}`);
      }
      if (cf.sourceBrief) {
        const clippedBrief = cf.sourceBrief.length > 600 ? `${cf.sourceBrief.slice(0, 600)}...` : cf.sourceBrief;
        lines.push(`Previous brief: ${clippedBrief}`);
      }
      if (cf.sourcePosts.length > 0) {
        lines.push(
          ...cf.sourcePosts.map((p) => {
            const snippet = p.content.length > 320 ? `${p.content.slice(0, 320)}... [truncated; call swarm_read({ seqs: [${p.seq}] })]` : p.content;
            return `[#${p.seq}] @${p.author}: ${snippet}`;
          })
        );
      }
    }
    return lines.join("\n");
  }
  watchActivation(root, workerName, activation) {
    void activation.result.then((res) => {
      if (this.activations.get(activation.childId) === activation) {
        this.activations.delete(activation.childId);
      }
      const kind = classifyStopReason(res?.stopReason);
      if (kind === "normal") return;
      if (kind === "aborted") {
        if (this.interrupting.delete(activation.childId)) return;
        const member = this.stateOf(root.session).members.find((m) => m.sessionId === activation.childId);
        if (!member || member.killed || member.workspaceTransferred) return;
        this.recordMemberIdle(root, workerName, res.stopReason);
        return;
      }
      const diagnostic = res?.diagnostic?.trim();
      const detail = diagnostic || (kind === "refusal" ? "Worker declined the assigned task (refusal)." : kind === "max-tokens" ? "Worker hit its token limit (max-tokens)." : `Worker stopped abnormally (${res.stopReason}).`);
      void this.handleWorkerFailure(
        root,
        workerName,
        res.stopReason,
        detail,
        kind
      ).catch(() => void 0);
    }, (err) => {
      if (this.activations.get(activation.childId) === activation) {
        this.activations.delete(activation.childId);
      }
      if (this.interrupting.delete(activation.childId)) return;
      const message = err instanceof Error ? err.message : String(err);
      void this.handleWorkerFailure(root, workerName, "error", message, "error").catch(() => void 0);
    });
  }
  markMemberRunning(sessionId) {
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session);
      if (!state.active) continue;
      const member = state.members.find((m) => m.sessionId === sessionId && !m.killed);
      if (!member) continue;
      if (member.phase !== "running") {
        this.updateState(agent, (current) => ({
          ...current,
          members: patchMember(current.members, member.name, (m) => ({ ...m, phase: "running" }))
        }));
      }
      return;
    }
  }
  recordMemberDone(root, name2, seq) {
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, (m) => ({ ...m, doneSeq: seq }))
    }));
  }
  clearMemberDone(root, name2) {
    const state = this.stateOf(root.session);
    const target = state.members.find((m) => m.name === name2);
    if (!target || target.doneSeq === void 0) return;
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, ({ doneSeq: _doneSeq, ...rest }) => rest)
    }));
  }
  recordMemberFailed(root, name2, stopReason, errorMessage) {
    const clipped = errorMessage.trim().slice(0, 400) || `Stopped abnormally (${stopReason})`;
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, (m) => ({
        ...m,
        phase: "failed",
        lastStopReason: stopReason,
        lastError: clipped,
        failureCount: (m.failureCount ?? 0) + 1,
        wakeMode: "mentions"
      }))
    }));
  }
  recordMemberHealthyRunning(root, name2) {
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, ({ lastError: _err, waitSince: _ws, doneSeq: _ds, ...rest }) => ({
        ...rest,
        phase: "running",
        wakeMode: "working"
      }))
    }));
  }
  recordMemberIdle(root, name2, stopReason) {
    this.updateState(root, (current) => ({
      ...current,
      members: patchMember(current.members, name2, ({ lastError: _err, ...rest }) => ({
        ...rest,
        phase: "idle",
        lastStopReason: stopReason,
        failureCount: 0
      }))
    }));
  }
  /**
   * Record an abnormal worker exit/crash, post a visible alert onto the board,
   * and wake its owner (`spawnedBy` or `@coordinator`) so the swarm never stalls silently.
   */
  async handleWorkerFailure(root, workerName, stopReason, errorMessage, kind = "error") {
    const state = this.stateOf(root.session);
    if (!state.active) return;
    const member = state.members.find((m) => m.name === workerName && !m.killed);
    if (!member) return;
    if (this.reportedFailureForTurn.has(member.sessionId)) {
      const clipped2 = errorMessage.trim().slice(0, 400);
      const existingGeneric = !member.lastError || member.lastError.startsWith("Worker ended with stopReason=") || member.lastError.startsWith("Worker stopped abnormally") || member.lastError.startsWith("Worker hit its token limit") || member.lastError.startsWith("Worker declined");
      const incomingSpecific = clipped2 !== "" && !clipped2.startsWith("Worker ended with stopReason=") && !clipped2.startsWith("Worker stopped abnormally") && !clipped2.startsWith("Worker hit its token limit") && !clipped2.startsWith("Worker declined");
      if (existingGeneric && incomingSpecific) {
        this.updateState(root, (current) => ({
          ...current,
          members: patchMember(current.members, workerName, (m) => ({ ...m, lastError: clipped2 }))
        }));
      }
      return;
    }
    this.reportedFailureForTurn.add(member.sessionId);
    this.recordMemberFailed(root, workerName, stopReason, errorMessage);
    const updatedFailureCount = this.stateOf(root.session).members.find((m) => m.name === workerName)?.failureCount ?? 1;
    const ownerName = member.spawnedBy ?? COORDINATOR_NAME;
    const owner = state.members.find((m) => m.name === ownerName && !m.killed);
    const mentions = owner ? [owner.name] : [];
    const clipped = errorMessage.trim().slice(0, 300);
    const recoveryHint = kind === "max-tokens" ? `Context/token ceiling reached \u2014 prefer \`swarm({ action: "replace", name: "${workerName}" })\` (0 net slots, preserves workspace, fresh context) with a narrower brief instead of retrying \`resume\`.` : kind === "refusal" ? `Worker declined the request \u2014 adjust the brief or switch models via \`swarm({ action: "replace", name: "${workerName}", model?: "..." })\` or \`swarm({ action: "kill", name: "${workerName}" })\`.` : updatedFailureCount >= 2 ? `Repeated failures (${updatedFailureCount}x) \u2014 prefer \`swarm({ action: "replace", name: "${workerName}" })\` (0 net slots, preserves workspace; optionally switch \`model\`) instead of retrying \`resume\`, or \`swarm({ action: "kill", name: "${workerName}" })\` if unneeded.` : `Try \`swarm({ action: "resume", name: "${workerName}" })\` first (0 extra slots), use \`swarm({ action: "replace", name: "${workerName}" })\` to hand off to a fresh worker (0 net slots, preserves workspace), or \`swarm({ action: "kill", name: "${workerName}" })\` to free the slot.`;
    const headline = kind === "refusal" ? `Worker @${workerName} declined the task (${stopReason}): ${clipped}.` : kind === "max-tokens" ? `Worker @${workerName} hit its token limit (${stopReason}): ${clipped}.` : `Worker @${workerName} stopped abnormally (${stopReason}): ${clipped}.`;
    const alertContent = `@${owner?.name ?? COORDINATOR_NAME} ${headline} ${recoveryHint}`;
    const post = this.appendBoardPost(root, {
      author: "system",
      authorRole: "system",
      content: alertContent,
      mentions,
      kind: "system"
    });
    const wokenByWait = this.notifyWaiters(root, post);
    if (owner && owner.name !== workerName && !wokenByWait.has(owner.name)) {
      const alertText = `[Swarm Alert #${post.seq}] ${alertContent}`;
      const workerAgent = this.ctx.agents.get(member.sessionId);
      try {
        if (workerAgent) {
          await this.ctx.subagents.sendMessage(
            workerAgent,
            owner.sessionId,
            [{ type: "text", text: alertText }],
            { signal: new AbortController().signal }
          );
        } else if (owner.role === "coordinator" && typeof root.steer === "function") {
          root.steer({
            id: `swarm-alert-${post.id}`,
            role: "user",
            content: [{ type: "text", text: alertText }],
            source: { kind: "user" }
          });
        } else {
          await this.ctx.subagents.sendMessage(
            root,
            owner.sessionId,
            [{ type: "text", text: alertText }],
            { signal: new AbortController().signal }
          );
        }
      } catch {
      }
    }
  }
  /**
   * Handle worker turn completion:
   *  - Surface abnormal `stopReason`s as visible failures
   *  - Run Park Guard if unread `@mentions` exist
   *  - Run Worker Continuation Guard if the worker stopped prematurely without `[done]` or `@mention` handoff
   *  - Auto-mirror final assistant output onto the board (or alert owner on silent stall once nudges are exhausted)
   */
  async handleSubagentEnd(info) {
    this.activations.delete(info.id);
    const didPostExplicitly = this.postedInCurrentTurn.has(info.id);
    if (didPostExplicitly) {
      this.postedInCurrentTurn.delete(info.id);
    }
    const didPostActionable = this.actionablePostInTurn.has(info.id);
    if (didPostActionable) {
      this.actionablePostInTurn.delete(info.id);
    }
    const text = (info.lastAssistantMessage ?? []).filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").trim();
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session);
      if (!state.active) continue;
      const member = state.members.find((m) => m.sessionId === info.id && !m.killed);
      if (!member) continue;
      const stopKind = classifyStopReason(info.stopReason);
      if (stopKind === "aborted") {
        if (this.interrupting.delete(info.id) || member.killed || member.workspaceTransferred) {
          return;
        }
        this.recordMemberIdle(agent, member.name, info.stopReason || "aborted");
        return;
      }
      if (stopKind !== "normal") {
        const diagnostic = info.diagnostic?.trim();
        const errDetail = diagnostic || (text ? `${info.stopReason}: ${text.slice(0, 220)}` : `Worker ended with stopReason="${info.stopReason}" without reporting on the board`);
        await this.handleWorkerFailure(agent, member.name, info.stopReason, errDetail, stopKind);
        return;
      }
      this.recordMemberIdle(agent, member.name, info.stopReason || "completed");
      const activeMembers = state.members.filter((m) => !m.killed);
      const activeNameSet = new Set(activeMembers.map((m) => m.name));
      const textMentions = text ? extractMentions(text, activeNameSet) : [];
      const textIsActionable = Boolean(text && (textMentions.length > 0 || isDonePost(text)));
      const ownerName = member.spawnedBy ?? COORDINATOR_NAME;
      const hasUnreadMentions = () => {
        const curState = this.stateOf(agent.session);
        const curMember = curState.members.find((m) => m.name === member.name && !m.killed);
        if (!curMember) return { curMember: void 0, lastRead: 0, unreadMentions: [] };
        const lastRead = curMember.isolated ? Math.max(curMember.lastReadSeq ?? 0, curMember.spawnSeq ?? 0) : curMember.lastReadSeq ?? 0;
        const lastNudged = curMember.lastNudgedSeq ?? 0;
        const curActive = curState.members.filter((m) => !m.killed);
        const activeNames = curActive.map((m) => m.name);
        const isolatedNames = new Set(curActive.filter((m) => m.isolated).map((m) => m.name));
        const unreadMentions = curState.posts.filter(
          (p) => p.seq > lastRead && p.seq > lastNudged && p.author !== member.name && (p.kind === "message" || p.kind === "brief") && resolveDispatchTargets(p.mentions, p.author, activeNames, { excludeFromAll: isolatedNames }).includes(member.name)
        );
        return { curMember, lastRead, unreadMentions };
      };
      const sendParkGuardNudge = async () => {
        const { curMember, lastRead, unreadMentions } = hasUnreadMentions();
        if (!curMember || unreadMentions.length === 0) return false;
        const newestUnread = unreadMentions[unreadMentions.length - 1];
        this.recordMemberNudged(agent, member.name, newestUnread.seq);
        const seqList = unreadMentions.map((p) => `#${p.seq} (@${p.author})`).join(", ");
        const preview = unreadMentions.slice(-3).map((p) => {
          const snippet = p.content.length > 240 ? `${p.content.slice(0, 240)}...` : p.content;
          return `[#${p.seq}] @${p.author}: ${snippet}`;
        }).join("\n");
        const parkGuardAction = curMember.isolated ? "Reply via `swarm_post` if action is needed, then end your turn." : `Read full context with \`swarm_read({ since: ${lastRead} })\`, reply via \`swarm_post\` if action is needed, then end your turn.`;
        try {
          await this.ctx.subagents.sendMessage(
            agent,
            curMember.sessionId,
            [{
              type: "text",
              text: `[Swarm Park Guard] You ended your turn with unread board message(s) mentioning you: ${seqList}.

${preview}

` + parkGuardAction
            }],
            { signal: new AbortController().signal }
          );
        } catch {
        }
        return true;
      };
      const isPrematureStop = member.doneSeq === void 0 && (didPostExplicitly && !didPostActionable || !didPostExplicitly && !textIsActionable);
      if (isPrematureStop) {
        if (await sendParkGuardNudge()) {
          return;
        }
        const prevNudges = this.workerPrematureStops.get(info.id) ?? 0;
        if (prevNudges < this.maxWorkerNudges) {
          this.workerPrematureStops.set(info.id, prevNudges + 1);
          const reasonDetail = didPostExplicitly ? "You posted a status update without `[done]` or any `@mention` handoff and ended your turn." : text ? "You replied in plain text without completing your task or calling `swarm_post` with `[done]` or a `@mention` handoff." : "You ended your turn without calling `swarm_post` or producing any output.";
          try {
            await this.ctx.subagents.sendMessage(
              agent,
              member.sessionId,
              [{
                type: "text",
                text: `[Swarm Worker Guard] ${reasonDetail} Do NOT chat on the board or stop after acknowledging/planning \u2014 execute your tools now to finish your assigned work, verify it, and call \`swarm_post({ message: "@${ownerName} [done] <summary>" })\` (or \`@${ownerName} <blocker>\` if genuinely blocked) before ending your turn.`
              }],
              { signal: new AbortController().signal }
            );
            return;
          } catch {
          }
        }
      }
      let didRespond = didPostExplicitly;
      if (!didPostExplicitly && text) {
        this.workerPrematureStops.delete(info.id);
        const fallbackMention = textMentions.length > 0 ? textMentions : [ownerName];
        const content = textMentions.length > 0 ? text : `@${fallbackMention[0]} ${text}`;
        const post = this.appendBoardPost(agent, {
          author: member.name,
          authorRole: "worker",
          content,
          mentions: fallbackMention,
          kind: "message"
        });
        didRespond = true;
        if (isDonePost(content)) {
          this.recordMemberDone(agent, member.name, post.seq);
        }
        const wokenByWait = this.notifyWaiters(agent, post);
        const isolatedNames = new Set(activeMembers.filter((m) => m.isolated).map((m) => m.name));
        const targets = resolveDispatchTargets(
          fallbackMention,
          member.name,
          activeMembers.map((m) => m.name),
          { excludeFromAll: isolatedNames }
        );
        const workerAgent = this.ctx.agents.get(member.sessionId) ?? agent;
        for (const targetName of targets) {
          if (wokenByWait.has(targetName)) continue;
          const target = activeMembers.find((m) => m.name === targetName);
          if (!target) continue;
          const targetState = this.computeMemberState(target);
          const targetOwner = target.spawnedBy ?? COORDINATOR_NAME;
          const mirrorHint = target.role === "coordinator" ? `(Board head is now #${post.seq}. Judge this update: assign follow-up work via \`swarm_post\`, land/merge and \`kill\` finished workers, or post \`[done] <summary>\` (no \`@\`) and report to the user if all work is complete.)` : `(You were @mentioned as @${targetName} at #${post.seq}. Execute this immediately with your tools \u2014 do NOT just acknowledge and stop. Post your update via \`swarm_post\` \u2014 use \`@${targetOwner} [done] <summary>\` if finished \u2014 then end your turn.)`;
          try {
            await this.ctx.subagents.sendMessage(
              workerAgent,
              target.sessionId,
              [{
                type: "text",
                text: `[Swarm Board #${post.seq}] @${member.name} reported:

${content}

${mirrorHint}`
              }],
              { signal: new AbortController().signal }
            );
            if (targetState !== "working") {
              this.recordDirectDelivery(target.sessionId, post.seq);
            }
          } catch {
          }
        }
      } else if (isPrematureStop) {
        this.workerPrematureStops.delete(info.id);
        const owner = activeMembers.find((m) => m.name === ownerName);
        const alertContent = `@${owner?.name ?? COORDINATOR_NAME} Worker @${member.name} stopped repeatedly without posting \`[done]\` or a \`@mention\` handoff. Check its progress, send a follow-up via \`@${member.name}\`, or use \`resume\` / \`replace\`.`;
        const post = this.appendBoardPost(agent, {
          author: "system",
          authorRole: "system",
          content: alertContent,
          mentions: owner ? [owner.name] : [],
          kind: "system"
        });
        const wokenByWait = this.notifyWaiters(agent, post);
        if (owner && owner.name !== member.name && !wokenByWait.has(owner.name)) {
          const alertText = `[Swarm Alert #${post.seq}] ${alertContent}`;
          const workerAgent = this.ctx.agents.get(member.sessionId);
          try {
            if (workerAgent) {
              await this.ctx.subagents.sendMessage(
                workerAgent,
                owner.sessionId,
                [{ type: "text", text: alertText }],
                { signal: new AbortController().signal }
              );
            } else if (owner.role === "coordinator" && typeof agent.steer === "function") {
              agent.steer({
                id: `swarm-stall-${post.id}`,
                role: "user",
                content: [{ type: "text", text: alertText }],
                source: { kind: "user" }
              });
            } else {
              await this.ctx.subagents.sendMessage(
                agent,
                owner.sessionId,
                [{ type: "text", text: alertText }],
                { signal: new AbortController().signal }
              );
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
        }
      }
      await sendParkGuardNudge();
      return;
    }
  }
  handleAgentStatus(args) {
    const parsed = extractAgentStatusEvent(args);
    if (!parsed) return;
    const agent = this.ctx.agents.get(parsed.id);
    if (!agent) return;
    const root = this.rootOf(agent);
    if (agent.id !== root.id) return;
    const state = this.stateOf(root.session);
    if (!state.active) return;
    if (parsed.status === "running") {
      this.coordinatorRunning.add(root.id);
      const guard2 = this.coordinatorGuards.get(root.id);
      if (guard2?.timer !== void 0) {
        clearTimeout(guard2.timer);
        guard2.timer = void 0;
      }
      return;
    }
    if (this.coordinatorRunning.delete(root.id)) {
      const directDelivered = this.deliveredDirectSeqs.get(root.id);
      if (directDelivered && directDelivered.size > 0) {
        let maxDelivered = 0;
        for (const seq of directDelivered) {
          if (seq > maxDelivered) maxDelivered = seq;
        }
        directDelivered.clear();
        if (maxDelivered > 0) {
          this.recordMemberRead(root, COORDINATOR_NAME, maxDelivered);
        }
      }
    }
    const guard = this.coordinatorGuards.get(root.id);
    if (!guard || !guard.goalActive) return;
    this.scheduleCoordinatorGuard(root, guard);
  }
  scheduleCoordinatorGuard(root, guard) {
    if (guard.timer !== void 0) {
      clearTimeout(guard.timer);
      guard.timer = void 0;
    }
    const delayMs = Math.max(0, this.coordinatorGuardDelayMs);
    guard.timer = setTimeout(() => {
      guard.timer = void 0;
      this.evaluateCoordinatorGuard(root.id);
    }, delayMs);
  }
  evaluateCoordinatorGuard(rootId) {
    const root = this.ctx.agents.get(rootId);
    if (!root || root.status === "running" || typeof root.steer !== "function") return;
    const guard = this.coordinatorGuards.get(rootId);
    if (!guard || !guard.goalActive) return;
    const state = this.stateOf(root.session);
    if (!state.active) {
      this.clearCoordinatorGuard(rootId);
      return;
    }
    const lastNonSystem = [...state.posts].reverse().find((p) => p.kind === "message" || p.kind === "brief");
    if (lastNonSystem && lastNonSystem.seq > guard.goalStartSeq && lastNonSystem.author === COORDINATOR_NAME && lastNonSystem.kind === "message" && isCoordinatorDonePost(lastNonSystem.content)) {
      this.clearCoordinatorGuard(rootId);
      return;
    }
    const rootWaiters = this.waiters.get(rootId);
    if (rootWaiters && [...rootWaiters].some((w) => w.memberName === COORDINATOR_NAME)) {
      return;
    }
    const liveMembers = state.members.filter((m) => !m.killed);
    const liveWorkers = liveMembers.filter((m) => m.role === "worker");
    const workingWorkers = liveWorkers.filter((m) => this.computeMemberState(m) === "working");
    if (workingWorkers.length > 0) return;
    if (liveWorkers.length === 0 && !guard.awaitingInitialSpawn) {
      this.clearCoordinatorGuard(rootId);
      return;
    }
    if (guard.nudgesSent >= this.maxCoordinatorNudges) {
      this.clearCoordinatorGuard(rootId);
      return;
    }
    guard.nudgesSent += 1;
    const failedWorkers = liveWorkers.filter((m) => m.phase === "failed");
    const coordRecord = liveMembers.find((m) => m.name === COORDINATOR_NAME);
    const coordLastRead = coordRecord?.lastReadSeq ?? 0;
    const activeNames = liveMembers.map((m) => m.name);
    const unreadCoordMentions = state.posts.filter(
      (p) => p.seq > coordLastRead && p.author !== COORDINATOR_NAME && (p.kind === "message" || p.kind === "brief") && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(COORDINATOR_NAME)
    );
    let nudgeText;
    if (liveWorkers.length === 0) {
      nudgeText = [
        "[Swarm Continuation Guard] You ended your turn with 0 live workers and no `[done]` post on the board. Because no worker is running, nothing will wake you up and the swarm is stalled.",
        "Do NOT just describe a plan \u2014 take action right now:",
        '- Call `swarm({ action: "add", name, brief, workspace: "share"|"inherit" })` to spawn worker(s) in this turn; OR',
        "- If the user's goal is already complete, post `[done] <summary>` (no `@`) via `swarm_post` and give your final summary.",
        "(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)"
      ].join("\n");
    } else if (failedWorkers.length > 0) {
      const failedNames = failedWorkers.map((m) => `@${m.name}`).join(", ");
      nudgeText = `[Swarm Continuation Guard] You ended your turn with 0 working workers while ${failedNames} failed. Recover via \`swarm({ action: "resume" | "replace" | "kill", name })\` now so the swarm does not stall.`;
    } else if (unreadCoordMentions.length > 0) {
      const seqList = unreadCoordMentions.map((p) => `#${p.seq} (@${p.author})`).join(", ");
      nudgeText = `[Swarm Continuation Guard] You ended your turn with 0 working workers and unread mention(s) for \`@coordinator\` (${seqList}). Call \`swarm_read({ since: ${coordLastRead} })\`, process the updates, and dispatch next steps or post \`[done] <summary>\`.`;
    } else if (liveWorkers.every((m) => m.doneSeq !== void 0)) {
      nudgeText = [
        "[Swarm Continuation Guard] All live workers have reported `[done]` and none are currently running, but no coordinator `[done]` post is on the board.",
        "- If the user's goal is complete: merge/verify any isolated branches, `kill` finished workers if no longer needed, and post `[done] <summary>` (no `@`) via `swarm_post`.",
        '- If follow-up work is still needed: wake a worker via `swarm_post` with `@<name>` or spawn new worker(s) with `swarm({ action: "add", ... })`.',
        "(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)"
      ].join("\n");
    } else {
      nudgeText = [
        "[Swarm Continuation Guard] You ended your turn with 0 working workers and no `[done]` post on the board. Nothing will wake you up automatically.",
        '- If work remains: wake an idle worker via `swarm_post` with `@<name>`, or spawn new worker(s) with `swarm({ action: "add", ... })`.',
        "- If all work is done: merge/verify any isolated branches, `kill` finished workers if appropriate, and post `[done] <summary>` (no `@`) via `swarm_post`.",
        "(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)"
      ].join("\n");
    }
    root.steer({
      id: `swarm-coord-guard-${Date.now()}-${randomBytes2(3).toString("hex")}`,
      role: "user",
      content: [{ type: "text", text: nudgeText }],
      source: { kind: "user" }
    });
  }
  resetCoordinatorNudgeBudget(rootId) {
    const guard = this.coordinatorGuards.get(rootId);
    if (!guard) return;
    guard.nudgesSent = 0;
  }
  clearCoordinatorGuard(rootId) {
    const guard = this.coordinatorGuards.get(rootId);
    if (!guard) return;
    if (guard.timer !== void 0) {
      clearTimeout(guard.timer);
      guard.timer = void 0;
    }
    this.coordinatorGuards.delete(rootId);
  }
  clearAllCoordinatorGuards() {
    for (const guard of this.coordinatorGuards.values()) {
      if (guard.timer !== void 0) {
        clearTimeout(guard.timer);
        guard.timer = void 0;
      }
    }
    this.coordinatorGuards.clear();
  }
};

// src/host/tools.ts
import { z as z2 } from "zod";
var MAX_MESSAGE_CHARS = 16384;
var MAX_TITLE_CHARS = 200;
var MAX_BULK_POST_CHARS = 4e3;
var MAX_WAIT_RETURN_POSTS = 50;
var SwarmToolArgsError = class extends Error {
  code = "INVALID_ARGS";
  violations;
  constructor(violations) {
    super(`invalid arguments: ${violations.join("; ")}`);
    this.name = "ToolArgsError";
    this.violations = violations;
  }
};
function requireAgent(agent, toolName) {
  if (!agent) {
    throw new Error(`${toolName} requires an active calling Agent.`);
  }
  return agent;
}
function parseStrictArgs(schema, rawArgs) {
  if (typeof rawArgs !== "object" || rawArgs === null || Array.isArray(rawArgs)) {
    throw new SwarmToolArgsError(["arguments must be a JSON object"]);
  }
  const parsed = schema.safeParse(rawArgs);
  if (!parsed.success) {
    const violations = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";
      return `${path}: ${issue.message}`;
    });
    throw new SwarmToolArgsError(violations);
  }
  return parsed.data;
}
function formatPostContent(post, truncate) {
  if (!truncate || post.content.length <= MAX_BULK_POST_CHARS) return post.content;
  return `${post.content.slice(0, MAX_BULK_POST_CHARS)}... [truncated; call swarm_read({ seqs: [${post.seq}] }) for full text]`;
}
function registerSwarmTools(ctx, swarm) {
  const workspaceEnum = swarm.enableWorkspaces ? ["inherit", "share", "branch"] : ["inherit"];
  const swarmArgsSchema = z2.object({
    action: z2.enum(["status", "models", "add", "model", "resume", "replace", "kill", "title"]),
    name: z2.string().min(1).max(64).optional(),
    names: z2.array(z2.string().min(1).max(64)).min(1).optional(),
    new_name: z2.string().min(1).max(64).optional(),
    brief: z2.string().min(1).max(MAX_MESSAGE_CHARS).optional(),
    message: z2.string().min(1).max(MAX_MESSAGE_CHARS).optional(),
    model: z2.string().min(1).max(200).optional(),
    reasoning_effort: z2.string().min(1).max(64).optional(),
    workspace: swarm.enableWorkspaces ? z2.enum(["inherit", "share", "branch"]).optional() : z2.enum(["inherit"]).optional(),
    preserve_workspace: z2.boolean().optional(),
    filter: z2.enum(["done", "failed", "stopped"]).optional(),
    force: z2.boolean().optional(),
    fork: z2.string().min(1).max(64).optional(),
    isolated: z2.boolean().optional(),
    read_only: z2.boolean().optional(),
    n: z2.number().int().min(1).optional(),
    tasks: z2.array(z2.string().min(1).max(MAX_MESSAGE_CHARS)).min(1).optional(),
    provider: z2.string().min(1).max(64).optional(),
    all: z2.boolean().optional(),
    title: z2.string().min(1).max(MAX_TITLE_CHARS).optional(),
    reason: z2.string().min(1).max(500).optional(),
    since: z2.number().int().min(0).optional()
  }).strict();
  const swarmPostArgsSchema = z2.object({
    message: z2.string().min(1).max(MAX_MESSAGE_CHARS)
  }).strict();
  const swarmReadArgsSchema = z2.object({
    since: z2.number().int().min(0).optional(),
    limit: z2.number().int().min(1).max(200).optional(),
    seqs: z2.array(z2.number().int().min(1)).min(1).max(50).optional()
  }).strict();
  const swarmWaitArgsSchema = z2.object({
    since: z2.number().int().min(0),
    mentions_only: z2.boolean().optional(),
    timeout_ms: z2.number().int().min(1e3).max(3e5).optional()
  }).strict();
  const swarmTool = {
    name: "swarm",
    description: [
      "Manage a multi-agent Swarm on a shared message board. ONLY call when the user explicitly invoked `/swarm`, asked for a multi-agent swarm, or a swarm is already active. NEVER start or inspect a swarm on your own (use `subagent` for ordinary single-task delegation).",
      "Actions: `title`, `add`, `status`, `resume`, `replace`, `kill`, `model`, `models`. Use `swarm_post`/`swarm_read`/`swarm_wait` for board messaging.",
      swarm.enableWorkspaces ? 'Workspaces: `"share"` (git worktree for parallel authors), `"branch"` (isolated clone), or `"inherit"` (default, readers/verifiers).' : 'Workspaces: isolated modes are disabled by configuration; only `"inherit"` is available.'
    ].join(" "),
    timeoutMs: 12e4,
    isConcurrencySafe(rawArgs) {
      if (typeof rawArgs !== "object" || rawArgs === null) return false;
      const action = rawArgs.action;
      return action === "status" || action === "models";
    },
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: {
          type: "string",
          enum: ["status", "models", "add", "model", "resume", "replace", "kill", "title"],
          description: "Lifecycle action to perform."
        },
        name: {
          type: "string",
          description: 'Worker roster name (lowercase a-z, 0-9, "-", starting with a letter; max 24 chars) for add/model/resume/replace/kill.'
        },
        names: {
          type: "array",
          items: { type: "string" },
          description: "For `kill`: batch list of worker names or shard prefixes."
        },
        new_name: {
          type: "string",
          description: "Optional for `replace`: explicit roster name for the replacement worker."
        },
        brief: {
          type: "string",
          maxLength: MAX_MESSAGE_CHARS,
          description: "For `add` (required) or `replace` (optional): self-contained public assignment posted on the board."
        },
        message: {
          type: "string",
          maxLength: MAX_MESSAGE_CHARS,
          description: "Optional recovery instruction for `resume`."
        },
        model: {
          type: "string",
          description: "Optional model route (`provider/model`, model id, or display name) for add/model/resume/replace. Leave unset unless asked or recovering a model error."
        },
        reasoning_effort: {
          type: "string",
          description: 'Optional thinking/reasoning effort level for add/model/resume/replace (e.g. "off", "minimal", "low", "medium", "high", "xhigh", "max", or "default" to reset to provider default). Check `action: "models"` for model-declared levels.'
        },
        workspace: {
          type: "string",
          enum: [...workspaceEnum],
          description: swarm.enableWorkspaces ? 'For `add`: "inherit" (default), "share" (repo-local git worktree from HEAD under `.agents/swarm-worktrees`), or "branch" (repo-local clone).' : 'For `add`: "inherit" only (isolated workspaces are disabled by plugin configuration).'
        },
        preserve_workspace: {
          type: "boolean",
          description: "For `replace`: inherit the retired worker's isolated workspace (default true)."
        },
        filter: {
          type: "string",
          enum: ["done", "failed", "stopped"],
          description: "For `kill`: batch-retire matching workers (skips dirty/unmerged workspaces unless `force: true`)."
        },
        force: {
          type: "boolean",
          description: "For `kill`: permanently discard uncommitted/unmerged changes in isolated workspaces (default false)."
        },
        fork: {
          type: "string",
          description: 'Optional existing member name (or "coordinator") to fork history from. Cannot be combined with `isolated: true`.'
        },
        isolated: {
          type: "boolean",
          description: "For `add`/`replace`: run the worker in blind / zero-context isolated mode (no conversation history, no peer roster, no board history/`swarm_read`, skipped by `@all`; wake only via direct `@<name>`). Cannot be combined with `fork`."
        },
        read_only: {
          type: "boolean",
          description: 'For `add`/`replace`: enforce host-side read-only mode (tool guard blocks file writes and mutating shell commands + read-only sandbox when supported; requires `workspace: "inherit"`).'
        },
        n: {
          type: "integer",
          minimum: 1,
          description: "Spawn `n` homogeneous workers (`<name>-1`..`<name>-<n>`). Mutually exclusive with `tasks`."
        },
        tasks: {
          type: "array",
          items: { type: "string" },
          description: "Per-worker slice targets for sharded `add` (`<name>-1`..`<name>-<k>`). Mutually exclusive with `n`."
        },
        provider: {
          type: "string",
          description: "Optional DSH subagent backend provider (`spawn`, `fork`, `codex`, `claude-code`, `acp`)."
        },
        all: {
          type: "boolean",
          description: "For `models`: return every model across all registered providers."
        },
        title: {
          type: "string",
          maxLength: MAX_TITLE_CHARS,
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
      const caller = requireAgent(exec.agent, "swarm");
      const args = parseStrictArgs(swarmArgsSchema, rawArgs);
      switch (args.action) {
        case "status": {
          const root = swarm.rootOf(caller);
          const view = await swarm.getView(root);
          if (swarm.isIsolated(caller)) {
            const selfName = swarm.rosterNameOf(caller);
            const self = view.members.find((m) => m.name === selfName);
            return JSON.stringify({
              active: view.active,
              title: view.title,
              isolated: true,
              ...self ? {
                self: {
                  name: self.name,
                  role: self.role,
                  state: self.state,
                  isolated: true,
                  ...self.readOnly ? { readOnly: true } : {},
                  model: self.modelLabel,
                  ...self.reasoningEffort ? { reasoningEffort: self.reasoningEffort } : {},
                  workspace: self.workspaceMode,
                  workspacePath: self.workspacePath,
                  ...self.spawnedBy ? { spawnedBy: self.spawnedBy } : {}
                }
              } : {}
            }, null, 2);
          }
          const selectedPosts = args.since !== void 0 ? view.posts.filter((p) => p.seq > args.since).slice(0, 50) : view.posts.slice(-10);
          const liveWorkers = view.members.filter((m) => m.role === "worker" && m.state !== "killed");
          const doneWorkers = liveWorkers.filter((m) => m.doneSeq !== void 0 && m.state !== "working").map((m) => m.name);
          const failedWorkers = liveWorkers.filter((m) => m.phase === "failed").map((m) => m.name);
          const stoppedWorkers = liveWorkers.filter((m) => m.state === "stopped" && m.phase !== "failed").map((m) => m.name);
          return JSON.stringify({
            active: view.active,
            title: view.title,
            head: view.head,
            totalPosts: view.totalPosts,
            capacity: `${view.liveWorkers}/${view.maxLiveWorkers} live workers`,
            ...view.durable === false ? { durable: false, ...view.persistenceError ? { persistenceError: view.persistenceError } : {} } : {},
            ...doneWorkers.length > 0 || failedWorkers.length > 0 || stoppedWorkers.length > 0 ? {
              reclaimable: {
                ...doneWorkers.length > 0 ? { done: doneWorkers } : {},
                ...failedWorkers.length > 0 ? { failed: failedWorkers } : {},
                ...stoppedWorkers.length > 0 ? { stopped: stoppedWorkers } : {}
              }
            } : {},
            ...view.stallWarning ? { stallWarning: view.stallWarning } : {},
            members: view.members.map((m) => ({
              name: m.name,
              role: m.role,
              state: m.state,
              ...m.isolated ? { isolated: true } : {},
              ...m.readOnly ? { readOnly: true } : {},
              ...m.phase ? { phase: m.phase } : {},
              ...m.doneSeq !== void 0 ? { doneSeq: m.doneSeq } : {},
              ...m.lastStopReason ? { lastStopReason: m.lastStopReason } : {},
              ...m.lastError ? { lastError: m.lastError } : {},
              ...m.failureCount ? { failureCount: m.failureCount } : {},
              ...m.replacedBy ? { replacedBy: m.replacedBy } : {},
              model: m.modelLabel,
              ...m.reasoningEffort ? { reasoningEffort: m.reasoningEffort } : {},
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
              content: formatPostContent(p, true)
            }))
          }, null, 2);
        }
        case "models": {
          const models = await swarm.listModels(caller, args.all === true);
          if (models.length === 0) return "No models advertised by registered LLM providers.";
          return models.map((m) => {
            const effortParts = [];
            if (m.reasoningEfforts && m.reasoningEfforts.length > 0) {
              effortParts.push(`efforts: ${m.reasoningEfforts.join(", ")}`);
            }
            if (m.defaultReasoningEffort) {
              effortParts.push(`default: ${m.defaultReasoningEffort}`);
            }
            const effortSuffix = effortParts.length > 0 ? ` [${effortParts.join("; ")}]` : "";
            return `${m.display} \u2014 ${m.name}${effortSuffix}${m.description ? `: ${m.description}` : ""}`;
          }).join("\n");
        }
        case "title": {
          const title = args.title?.trim();
          if (!title) throw new SwarmToolArgsError(['title: required for action="title"']);
          const view = await swarm.setTitle(caller, title);
          return `Swarm title set to "${view.title}".`;
        }
        case "add": {
          const name2 = args.name?.trim();
          const brief = args.brief?.trim();
          const missing = [];
          if (!name2) missing.push('name: required for action="add"');
          if (!brief) missing.push('brief: required for action="add"');
          if (args.n !== void 0 && args.tasks !== void 0) {
            missing.push("n and tasks are mutually exclusive");
          }
          if (args.isolated && args.fork?.trim()) {
            missing.push("isolated and fork are mutually exclusive");
          }
          if (missing.length > 0) throw new SwarmToolArgsError(missing);
          const { spawned, view } = await swarm.addWorkers(caller, {
            name: name2,
            brief,
            ...args.model?.trim() ? { model: args.model.trim() } : {},
            ...args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {},
            ...args.workspace ? { workspace: args.workspace } : {},
            ...args.fork?.trim() ? { fork: args.fork.trim() } : {},
            ...args.isolated !== void 0 ? { isolated: args.isolated } : {},
            ...args.read_only !== void 0 ? { readOnly: args.read_only } : {},
            ...args.n !== void 0 ? { n: args.n } : {},
            ...args.tasks ? { tasks: args.tasks } : {},
            ...args.provider?.trim() ? { provider: args.provider.trim() } : {}
          }, exec.signal);
          const summary = spawned.map((m) => {
            const modeParts = [
              ...m.isolated ? ["isolated"] : [],
              ...m.readOnly ? ["read-only"] : []
            ];
            const modeSuffix = modeParts.length > 0 ? ` (${modeParts.join(", ")})` : "";
            return `- @${m.name} [${m.state}]${modeSuffix} model=${m.modelLabel}${m.reasoningEffort ? ` effort=${m.reasoningEffort}` : ""} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ""} cwd=${m.workspacePath}`;
          }).join("\n");
          return `Spawned ${spawned.length} worker(s) (${view.liveWorkers}/${view.maxLiveWorkers} live). Board head is now #${view.head} (pass since: ${view.head} to swarm_wait).
${summary}`;
        }
        case "model": {
          const model = args.model?.trim();
          const reasoningEffort = args.reasoning_effort?.trim();
          if (!model && !reasoningEffort) {
            throw new SwarmToolArgsError(['model or reasoning_effort: at least one is required for action="model"']);
          }
          const { member } = await swarm.switchModel(caller, {
            ...args.name?.trim() ? { name: args.name.trim() } : {},
            ...model ? { model } : {},
            ...reasoningEffort ? { reasoningEffort } : {},
            ...args.reason?.trim() ? { reason: args.reason.trim() } : {}
          }, exec.signal);
          const effortSuffix = member.reasoningEffort ? ` (effort=${member.reasoningEffort})` : "";
          return `Switched @${member.name} to model ${member.modelLabel}${effortSuffix} (conversation history preserved).`;
        }
        case "resume": {
          const name2 = args.name?.trim();
          if (!name2) throw new SwarmToolArgsError(['name: required for action="resume"']);
          const { member, view } = await swarm.resumeWorker(caller, {
            name: name2,
            ...args.message?.trim() ? { message: args.message.trim() } : {},
            ...args.model?.trim() ? { model: args.model.trim() } : {},
            ...args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {}
          }, exec.signal);
          const effortSuffix = member.reasoningEffort ? `, effort=${member.reasoningEffort}` : "";
          return `Resumed @${member.name} [${member.state}] in place (model=${member.modelLabel}${effortSuffix}, ${view.liveWorkers}/${view.maxLiveWorkers} live).`;
        }
        case "replace": {
          const name2 = args.name?.trim();
          if (!name2) throw new SwarmToolArgsError(['name: required for action="replace"']);
          const { replaced, replacement, transferredWorkspace, view } = await swarm.replaceWorker(caller, {
            name: name2,
            ...args.new_name?.trim() ? { newName: args.new_name.trim() } : {},
            ...args.brief?.trim() ? { brief: args.brief.trim() } : {},
            ...args.model?.trim() ? { model: args.model.trim() } : {},
            ...args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {},
            ...args.preserve_workspace !== void 0 ? { preserveWorkspace: args.preserve_workspace } : {},
            ...args.isolated !== void 0 ? { isolated: args.isolated } : {},
            ...args.read_only !== void 0 ? { readOnly: args.read_only } : {},
            ...args.provider?.trim() ? { provider: args.provider.trim() } : {}
          }, exec.signal);
          const effortSuffix = replacement.reasoningEffort ? ` effort=${replacement.reasoningEffort}` : "";
          const modeParts = [
            ...replacement.isolated ? ["isolated"] : [],
            ...replacement.readOnly ? ["read-only"] : []
          ];
          const modeSuffix = modeParts.length > 0 ? ` (${modeParts.join(", ")})` : "";
          return `Replaced @${replaced} with @${replacement.name} [${replacement.state}]${modeSuffix} model=${replacement.modelLabel}${effortSuffix} workspace=${replacement.workspaceMode}${transferredWorkspace ? " (inherited isolated workspace)" : ""} (${view.liveWorkers}/${view.maxLiveWorkers} live, 0 net slots).`;
        }
        case "kill": {
          const name2 = args.name?.trim();
          const names = args.names;
          const filter = args.filter;
          if (!name2 && (!names || names.length === 0) && !filter) {
            throw new SwarmToolArgsError(['specify `name`, `names`, or `filter` ("done" | "failed" | "stopped") for action="kill"']);
          }
          const { killed, killedNames, skipped, cleanedWorkspace, view } = await swarm.killWorker(caller, {
            ...name2 ? { name: name2 } : {},
            ...names ? { names } : {},
            ...filter ? { filter } : {},
            ...args.force !== void 0 ? { force: args.force } : {}
          });
          const parts = [];
          if (killedNames.length > 0) {
            const formatted = killedNames.map((n) => `@${n}`).join(", ");
            parts.push(`Permanently killed ${formatted}${cleanedWorkspace ? " and removed isolated workspace(s)" : ""}.`);
          } else if (name2 && !filter && (!names || names.length === 0) && skipped.length === 0) {
            parts.push(`Worker @${killed} was already killed.`);
          } else {
            parts.push("No workers were killed.");
          }
          if (skipped.length > 0) {
            parts.push(`Skipped: ${skipped.map((s) => `@${s.name} (${s.reason})`).join("; ")}.`);
          }
          parts.push(`Live workers: ${view.liveWorkers}/${view.maxLiveWorkers}.`);
          return parts.join(" ");
        }
      }
    }
  };
  const swarmPostTool = {
    name: "swarm_post",
    description: [
      "Post a public message to the Swarm shared message board. ONLY use when a Swarm is already active.",
      "`@<name>` is a wakeup doorbell, never a CC. Tag only who must act next (`@coordinator`, `@worker`, shard prefix, or `@all` strictly for swarm-wide decisions).",
      'Workers: do NOT use `swarm_post` for "starting / reading files" status chatter \u2014 only post when you have a `[done]` deliverable, a peer handoff (`@peer`), or a real blocker (`@coordinator`). Start completion posts with `[done]` immediately after `@mention` (e.g. `@coordinator [done] <summary>`).'
    ].join(" "),
    timeoutMs: 6e4,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["message"],
      properties: {
        message: {
          type: "string",
          maxLength: MAX_MESSAGE_CHARS,
          description: "Message text to post on the shared board. Include @mentions for members who should respond or act."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }]
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, "swarm_post");
      const args = parseStrictArgs(swarmPostArgsSchema, rawArgs);
      const message = args.message.trim();
      if (!message) throw new SwarmToolArgsError(["message: must not be empty"]);
      const { post, dispatched } = await swarm.postToBoard(caller, message, exec.signal);
      const routed = dispatched.length > 0 ? `Woke/notified: ${dispatched.map((n) => `@${n}`).join(", ")}.` : "Posted publicly (no @mentions routed).";
      const workerContinueHint = post.authorRole === "worker" && dispatched.length === 0 && !isDonePost(message) ? " NOTE: This is NOT a `[done]` report or `@mention` handoff \u2014 do NOT end your turn now; keep using your tools to finish your assigned work, then post `@<owner> [done] <summary>`." : "";
      return `Board #${post.seq} posted by @${post.author}. ${routed}${workerContinueHint}`;
    }
  };
  const swarmReadTool = {
    name: "swarm_read",
    description: [
      "Read messages from the Swarm message board, oldest first, and advance your `lastReadSeq` cursor. ONLY use when a Swarm is already active.",
      "Pass `since` to read after a sequence number (`0` from the start), or `seqs` to fetch exact untruncated `#seq` posts."
    ].join(" "),
    timeoutMs: 3e4,
    isConcurrencySafe: () => true,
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
          description: "Return only messages matching these exact sequence numbers (full untruncated text), ignoring `since` and `limit`."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, "swarm_read");
      const args = parseStrictArgs(swarmReadArgsSchema, rawArgs);
      const result = await swarm.readBoard(caller, {
        ...args.since !== void 0 ? { since: args.since } : {},
        ...args.limit !== void 0 ? { limit: args.limit } : {},
        ...args.seqs ? { seqs: args.seqs } : {}
      });
      const exactLookup = Boolean(args.seqs && args.seqs.length > 0);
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
          content: formatPostContent(p, !exactLookup),
          timestamp: p.timestamp
        }))
      }, null, 2);
    }
  };
  const swarmWaitTool = {
    name: "swarm_wait",
    description: [
      "Block the current turn until another swarm member posts a relevant message after `since` (or until `timeout_ms` elapses). ONLY use when a Swarm is already active.",
      "Returns new `messages` directly (no need to call `swarm_read` afterward for the same range) and returns immediately if a matching post already arrived.",
      "IMPORTANT (DSH behavior): this holds your current turn open until woken or timed out. Coordinator: prefer briefly replying to the user and ending your turn after spawning workers (worker `@coordinator` posts will wake you automatically); only call `swarm_wait` when you explicitly need to wait silently inside the same turn. Workers should NOT call `swarm_wait` after finishing \u2014 call `swarm_post` and end your turn instead so you enter `waiting` cleanly."
    ].join(" "),
    timeoutMs: 31e4,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["since"],
      properties: {
        since: {
          type: "integer",
          minimum: 0,
          description: "Wake for messages posted strictly after this sequence number (pass the highest #seq you have seen)."
        },
        mentions_only: {
          type: "boolean",
          description: "If true (default), wake only when called by name, shard prefix, or `@all`. Set false to wake on any non-system board post."
        },
        timeout_ms: {
          type: "integer",
          minimum: 1e3,
          maximum: 3e5,
          description: "Soft wait timeout in milliseconds (default 120000, max 300000). On timeout returns `{ woken: false, timedOut: true }`."
        }
      }
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }]
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, "swarm_wait");
      const args = parseStrictArgs(swarmWaitArgsSchema, rawArgs);
      const mentionsOnly = args.mentions_only !== false;
      const result = await swarm.waitForBoard(caller, {
        since: args.since,
        mentionsOnly,
        ...args.timeout_ms !== void 0 ? { timeoutMs: args.timeout_ms } : {},
        signal: exec.signal
      });
      const cappedPosts = result.posts.slice(-MAX_WAIT_RETURN_POSTS);
      let workingWorkers;
      if (result.timedOut && !swarm.isIsolated(caller)) {
        const view = await swarm.getView(swarm.rootOf(caller));
        workingWorkers = view.members.filter((m) => m.role === "worker" && m.state === "working").map((m) => m.name);
      }
      return JSON.stringify({
        woken: result.woken,
        immediate: result.immediate,
        ...result.timedOut ? { timedOut: true, ...workingWorkers !== void 0 ? { workingWorkers } : {} } : {},
        head: result.head,
        since: result.since,
        ...result.posts.length > cappedPosts.length ? { omittedOlder: result.posts.length - cappedPosts.length } : {},
        messages: cappedPosts.map((p) => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: formatPostContent(p, true),
          timestamp: p.timestamp
        }))
      }, null, 2);
    }
  };
  const whenActive = {
    when: ({ agent }) => Boolean(agent && swarm.isActive(agent))
  };
  const whenActiveNonIsolated = {
    when: ({ agent }) => Boolean(agent && swarm.isActive(agent) && !swarm.isIsolated(agent))
  };
  ctx.effect(() => ctx.tools.register(swarmTool), "dsh-plugin-swarm: tool swarm");
  ctx.effect(() => ctx.tools.register(swarmPostTool, whenActive), "dsh-plugin-swarm: tool swarm_post");
  ctx.effect(() => ctx.tools.register(swarmReadTool, whenActiveNonIsolated), "dsh-plugin-swarm: tool swarm_read");
  ctx.effect(() => ctx.tools.register(swarmWaitTool, whenActive), "dsh-plugin-swarm: tool swarm_wait");
  const sectionOrder = typeof ctx.systemPrompt.getSectionOrder === "function" ? ctx.systemPrompt.getSectionOrder("TEAM_POLICY") + 1 : 650;
  const hasContextApi = typeof ctx.systemPrompt.context === "function";
  ctx.effect(() => ctx.systemPrompt.section({
    name: "swarm:board",
    order: sectionOrder,
    interpolate: false,
    text: ({ agent }) => swarm.buildPromptSection(agent, { includeLiveContext: !hasContextApi })
  }), "dsh-plugin-swarm: prompt section");
  if (hasContextApi) {
    const contextOrder = typeof ctx.systemPrompt.getContextOrder === "function" ? ctx.systemPrompt.getContextOrder("SUBAGENT_DELEGATION") + 1 : 650;
    ctx.effect(() => ctx.systemPrompt.context({
      name: "swarm:live",
      order: contextOrder,
      interpolate: false,
      text: ({ agent }) => swarm.buildPromptContext(agent)
    }), "dsh-plugin-swarm: prompt live context");
  }
}

// src/host/index.ts
var name = "dsh-plugin-swarm";
var inject = [
  "agents",
  "sessions",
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
  REPO_WORKTREE_REL_DIR,
  RESERVED_NAMES,
  SWARM_DOMAIN_SPEC,
  SwarmPersistenceError,
  SwarmService,
  SwarmStore,
  apply,
  cleanupOrphanWorkspaces,
  cleanupWorkerWorkspace,
  defaultWorkspaceBaseDir,
  emptySwarmState,
  ensureGitInfoExclude,
  expandRosterNames,
  extractMentions,
  findGitRepoRoot,
  headSeqOf,
  inject,
  inspectWorkspaceSafety,
  isCoordinatorDonePost,
  isDonePost,
  isSameOrWithinPath,
  legacyWorkspaceBaseDir,
  matchesRosterName,
  name,
  patchMember,
  provisionWorkerWorkspace,
  repoWorkspaceBaseDir,
  resolveDispatchTargets,
  resolveGroupTargets,
  suggestReplacementName,
  swarmStateSchema,
  upsertMember,
  validateWorkerName,
  withPost
};
//# sourceMappingURL=index.js.map
