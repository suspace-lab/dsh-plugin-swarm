window.__ModuleLoader__.load({ id: "dsh-plugin-swarm", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  SWARM_TAB_ID: () => SWARM_TAB_ID,
  SWARM_TAB_KIND: () => SWARM_TAB_KIND,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/styles.ts
var STYLE_ID = "dsh-plugin-swarm-styles";
var CSS_TEXT = `
.dsh-swarm-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  container-type: inline-size;
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 13px;
  color: var(--color-text-primary, inherit);
  background: var(--color-bg-primary, transparent);
}

.dsh-swarm-layout {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.dsh-swarm-feed-col {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  min-width: 0;
}

@container (min-width: 720px) {
  .dsh-swarm-layout {
    flex-direction: row;
  }
  .dsh-swarm-roster {
    width: 300px;
    max-height: none;
    border-bottom: none;
    border-right: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.2));
  }
}

.dsh-swarm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.2));
  flex-shrink: 0;
}

.dsh-swarm-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.dsh-swarm-title {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0;
}

.dsh-swarm-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(77, 107, 254, 0.14);
  color: #4d6bfe;
  white-space: nowrap;
}

.dsh-swarm-btn {
  appearance: none;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.28));
  background: transparent;
  color: inherit;
  border-radius: 6px;
  padding: 4px 9px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}

.dsh-swarm-btn:hover:not(:disabled) {
  background: rgba(128, 128, 128, 0.12);
}

.dsh-swarm-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dsh-swarm-btn-primary {
  background: #4d6bfe;
  border-color: #4d6bfe;
  color: #ffffff;
}

.dsh-swarm-btn-primary:hover:not(:disabled) {
  background: #3d5af1;
}

.dsh-swarm-btn-danger {
  color: #ef4444;
  border-color: rgba(239, 68, 68, 0.35);
}

.dsh-swarm-btn-danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.12);
}

.dsh-swarm-roster {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.2));
  max-height: 210px;
  overflow-y: auto;
  flex-shrink: 0;
}

.dsh-swarm-member {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.18));
  background: rgba(128, 128, 128, 0.04);
}

.dsh-swarm-member[data-killed="true"] {
  opacity: 0.55;
}

.dsh-swarm-member-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.dsh-swarm-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.dsh-swarm-dot[data-state="working"] {
  background: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.25);
}

.dsh-swarm-dot[data-state="waiting"] {
  background: #10b981;
}

.dsh-swarm-dot[data-state="stopped"] {
  background: #f59e0b;
}

.dsh-swarm-dot[data-state="killed"] {
  background: #9ca3af;
}

.dsh-swarm-member-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dsh-swarm-member-name {
  font-weight: 600;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.dsh-swarm-member-sub {
  font-size: 11px;
  opacity: 0.72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dsh-swarm-member-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.dsh-swarm-select {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.28));
  background: var(--color-bg-secondary, transparent);
  color: inherit;
  max-width: 150px;
}

.dsh-swarm-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.2));
  background: rgba(77, 107, 254, 0.04);
  flex-shrink: 0;
}

.dsh-swarm-form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.dsh-swarm-input,
.dsh-swarm-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.28));
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12.5px;
  font-family: inherit;
  background: var(--color-bg-secondary, transparent);
  color: inherit;
}

.dsh-swarm-textarea {
  resize: vertical;
  min-height: 54px;
}

.dsh-swarm-board {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dsh-swarm-post {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.16));
  background: rgba(128, 128, 128, 0.03);
}

.dsh-swarm-post[data-kind="brief"] {
  border-left: 3px solid #4d6bfe;
}

.dsh-swarm-post[data-kind="model-switch"] {
  border-left: 3px solid #f59e0b;
}

.dsh-swarm-post[data-kind="kill"] {
  border-left: 3px solid #ef4444;
}

.dsh-swarm-post-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 11.5px;
}

.dsh-swarm-author {
  font-weight: 600;
}

.dsh-swarm-author[data-role="coordinator"] { color: #4d6bfe; }
.dsh-swarm-author[data-role="user"] { color: #10b981; }
.dsh-swarm-author[data-role="worker"] { color: #8b5cf6; }
.dsh-swarm-author[data-role="system"] { opacity: 0.7; }

.dsh-swarm-post-body {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.45;
  font-size: 12.5px;
}

.dsh-swarm-mention {
  display: inline-block;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(77, 107, 254, 0.14);
  color: #4d6bfe;
  font-weight: 500;
}

.dsh-swarm-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.2));
  flex-shrink: 0;
}

.dsh-swarm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.dsh-swarm-chip {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.25));
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.dsh-swarm-chip:hover {
  background: rgba(77, 107, 254, 0.12);
  border-color: rgba(77, 107, 254, 0.4);
  color: #4d6bfe;
}

.dsh-swarm-error {
  padding: 6px 10px;
  margin: 6px 12px 0;
  border-radius: 6px;
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  font-size: 12px;
}

.dsh-swarm-empty {
  margin: auto;
  text-align: center;
  max-width: 280px;
  opacity: 0.8;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px 12px;
}

.dsh-swarm-compact {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0;
  font-size: 12px;
}
`;
function installSwarmStyles() {
  if (typeof document === "undefined") return () => void 0;
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = CSS_TEXT;
    document.head.appendChild(el);
  }
  return () => {
    const existing = document.getElementById(STYLE_ID);
    if (existing) existing.remove();
  };
}

// src/client/SwarmBoardTab.tsx
var import_react = __toESM(require("react"), 1);

// src/client/api.ts
async function fetchSwarmState(sessionId, includeModels = false, signal) {
  const params = new URLSearchParams({ sessionId });
  if (includeModels) params.set("includeModels", "1");
  const res = await fetch(`/api/swarm.state?${params.toString()}`, {
    method: "GET",
    credentials: "same-origin",
    ...signal ? { signal } : {}
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  return json.data;
}
async function postSwarmAction(payload, signal) {
  const res = await fetch("/api/swarm.action", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    ...signal ? { signal } : {}
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

// src/client/SwarmBoardTab.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "";
  }
}
function renderWithMentions(content) {
  const parts = content.split(/(@[a-z0-9][a-z0-9_-]{0,23})/g);
  return parts.map((part, idx) => part.startsWith("@") ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dsh-swarm-mention", children: part }, idx) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react.default.Fragment, { children: part }, idx));
}
function SwarmBoardTab({ sessionId }) {
  const [view, setView] = (0, import_react.useState)(null);
  const [error, setError] = (0, import_react.useState)(null);
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [showAddForm, setShowAddForm] = (0, import_react.useState)(false);
  const [filterMember, setFilterMember] = (0, import_react.useState)(null);
  const [workerName, setWorkerName] = (0, import_react.useState)("");
  const [workerBrief, setWorkerBrief] = (0, import_react.useState)("");
  const [workerWorkspace, setWorkerWorkspace] = (0, import_react.useState)("inherit");
  const [workerModel, setWorkerModel] = (0, import_react.useState)("");
  const [workerFork, setWorkerFork] = (0, import_react.useState)("");
  const [draft, setDraft] = (0, import_react.useState)("");
  const boardEndRef = (0, import_react.useRef)(null);
  const lastPostCountRef = (0, import_react.useRef)(0);
  const refresh = (0, import_react.useCallback)(async (includeModels = false) => {
    try {
      const next = await fetchSwarmState(sessionId, includeModels);
      setView((prev) => ({
        ...next,
        availableModels: next.availableModels ?? prev?.availableModels
      }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [sessionId]);
  (0, import_react.useEffect)(() => {
    void refresh(true);
    const timer = setInterval(() => {
      void refresh(false);
    }, 1500);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);
  (0, import_react.useEffect)(() => {
    const count = view?.posts.length ?? 0;
    if (count > lastPostCountRef.current) {
      lastPostCountRef.current = count;
      boardEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [view?.posts.length]);
  const activeMembers = (0, import_react.useMemo)(
    () => (view?.members ?? []).filter((m) => m.state !== "killed"),
    [view?.members]
  );
  const visiblePosts = (0, import_react.useMemo)(() => {
    const posts = view?.posts ?? [];
    if (!filterMember) return posts;
    return posts.filter((p) => p.author === filterMember || p.mentions.includes(filterMember));
  }, [view?.posts, filterMember]);
  const runAction = (0, import_react.useCallback)(async (fn) => {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      setView((prev) => ({
        ...next,
        availableModels: next.availableModels ?? prev?.availableModels
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, []);
  const handleEnable = () => {
    void runAction(() => postSwarmAction({ sessionId, action: "enable" }));
  };
  const handleAddWorker = (e) => {
    e.preventDefault();
    if (!workerName.trim() || !workerBrief.trim()) return;
    void runAction(async () => {
      const next = await postSwarmAction({
        sessionId,
        action: "add",
        name: workerName.trim(),
        brief: workerBrief.trim(),
        workspace: workerWorkspace,
        ...workerModel ? { model: workerModel } : {},
        ...workerFork ? { fork: workerFork } : {}
      });
      setWorkerName("");
      setWorkerBrief("");
      setWorkerFork("");
      setShowAddForm(false);
      return next;
    });
  };
  const handleSendPost = () => {
    const content = draft.trim();
    if (!content) return;
    void runAction(async () => {
      const next = await postSwarmAction({ sessionId, action: "post", content });
      setDraft("");
      return next;
    });
  };
  const handleSwitchModel = (member, nextModel) => {
    if (!nextModel || nextModel === member.modelLabel) return;
    void runAction(() => postSwarmAction({
      sessionId,
      action: "model",
      name: member.name,
      model: nextModel,
      reason: "Switched from Swarm Board UI"
    }));
  };
  const handleKill = (name) => {
    void runAction(() => postSwarmAction({ sessionId, action: "kill", name }));
  };
  const handleInterrupt = (name) => {
    void runAction(() => postSwarmAction({ sessionId, action: "interrupt", name }));
  };
  const insertMention = (name) => {
    setDraft((prev) => {
      const prefix = prev.length === 0 || prev.endsWith(" ") ? prev : `${prev} `;
      return `${prefix}@${name} `;
    });
  };
  if (!view) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-root", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Loading Swarm Board\u2026" }),
      error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-error", children: error })
    ] }) });
  }
  if (!view.active) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-root", children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: { margin: 0, fontSize: 15 }, children: "Swarm Message Board" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: 0, fontSize: 12.5 }, children: [
        "Coordinate multiple parallel agents on a shared board with ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: "@mention" }),
        " wakeups, git worktree isolation, and hot model switching."
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          type: "button",
          className: "dsh-swarm-btn dsh-swarm-btn-primary",
          disabled: busy,
          onClick: handleEnable,
          children: "Start Swarm in This Session"
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { fontSize: 11, opacity: 0.7 }, children: [
        "Or type ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: "/swarm <goal>" }),
        " in chat"
      ] })
    ] }) });
  }
  const models = view.availableModels ?? [];
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-title-group", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: "dsh-swarm-title", title: view.title, children: view.title }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dsh-swarm-badge", children: [
          view.liveWorkers,
          "/",
          view.maxLiveWorkers,
          " workers"
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-swarm-btn dsh-swarm-btn-primary",
            onClick: () => {
              setShowAddForm((v) => !v);
            },
            children: showAddForm ? "Close" : "+ Worker"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "button",
          {
            type: "button",
            className: "dsh-swarm-btn",
            onClick: () => {
              void refresh(true);
            },
            title: "Refresh",
            children: "\u21BB"
          }
        )
      ] })
    ] }),
    error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-error", children: error }),
    showAddForm && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", { className: "dsh-swarm-form", onSubmit: handleAddWorker, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-form-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "input",
          {
            className: "dsh-swarm-input",
            placeholder: "Worker name (e.g. api-dev)",
            value: workerName,
            onChange: (e) => {
              setWorkerName(e.target.value.toLowerCase());
            },
            required: true
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
          "select",
          {
            className: "dsh-swarm-input",
            value: workerWorkspace,
            onChange: (e) => {
              setWorkerWorkspace(e.target.value);
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "inherit", children: "workspace: inherit (shared)" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "share", children: "workspace: share (git worktree)" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "branch", children: "workspace: branch (git clone)" })
            ]
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-form-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
          "select",
          {
            className: "dsh-swarm-input",
            value: workerModel,
            onChange: (e) => {
              setWorkerModel(e.target.value);
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "", children: "model: inherit coordinator" }),
              models.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: m.display, children: m.display }, m.display))
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
          "select",
          {
            className: "dsh-swarm-input",
            value: workerFork,
            onChange: (e) => {
              setWorkerFork(e.target.value);
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "", children: "context: fresh conversation" }),
              activeMembers.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", { value: m.name, children: [
                "fork from @",
                m.name
              ] }, m.name))
            ]
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "textarea",
        {
          className: "dsh-swarm-textarea",
          placeholder: "Public brief: what this worker owns and what done looks like\u2026",
          value: workerBrief,
          onChange: (e) => {
            setWorkerBrief(e.target.value);
          },
          required: true
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", justifyContent: "flex-end", gap: 6 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dsh-swarm-btn", onClick: () => {
          setShowAddForm(false);
        }, children: "Cancel" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "submit", className: "dsh-swarm-btn dsh-swarm-btn-primary", disabled: busy, children: "Spawn Worker" })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-layout", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-roster", children: view.members.map((member) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "div",
        {
          className: "dsh-swarm-member",
          "data-killed": member.state === "killed" ? "true" : "false",
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-member-main", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dsh-swarm-dot", "data-state": member.state, title: member.state }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-member-meta", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-member-name", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
                    "@",
                    member.name
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { fontSize: 10.5, opacity: 0.65, fontWeight: 400 }, children: [
                    member.state,
                    " \xB7 ",
                    member.workspaceMode,
                    member.gitBranch ? ` (${member.gitBranch.split("/").pop()})` : ""
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-member-sub", title: member.workspacePath, children: member.modelLabel })
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-member-actions", children: [
              member.state !== "killed" && models.length > 0 && member.state !== "working" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
                "select",
                {
                  className: "dsh-swarm-select",
                  value: member.modelLabel,
                  disabled: busy,
                  title: "Hot-switch model (keeps conversation history)",
                  onChange: (e) => {
                    handleSwitchModel(member, e.target.value);
                  },
                  children: [
                    !models.some((m) => m.display === member.modelLabel) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: member.modelLabel, children: member.modelLabel }),
                    models.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: m.display, children: m.display }, m.display))
                  ]
                }
              ),
              member.state !== "killed" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dsh-swarm-btn",
                  onClick: () => {
                    insertMention(member.name);
                  },
                  title: `Mention @${member.name}`,
                  children: "@"
                }
              ),
              member.state === "working" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dsh-swarm-btn",
                  disabled: busy,
                  onClick: () => {
                    handleInterrupt(member.name);
                  },
                  title: "Pause current turn",
                  children: "Stop"
                }
              ),
              member.role === "worker" && member.state !== "killed" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "button",
                {
                  type: "button",
                  className: "dsh-swarm-btn dsh-swarm-btn-danger",
                  disabled: busy,
                  onClick: () => {
                    handleKill(member.name);
                  },
                  title: "Permanently kill worker and remove isolated workspace",
                  children: "Kill"
                }
              )
            ] })
          ]
        },
        member.name
      )) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-feed-col", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { padding: "6px 12px 0", display: "flex", gap: 4, flexWrap: "wrap", flexShrink: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
            "button",
            {
              type: "button",
              className: "dsh-swarm-chip",
              style: filterMember === null ? { borderColor: "#4d6bfe", color: "#4d6bfe" } : void 0,
              onClick: () => {
                setFilterMember(null);
              },
              children: [
                "All (",
                view.posts.length,
                ")"
              ]
            }
          ),
          view.members.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
            "button",
            {
              type: "button",
              className: "dsh-swarm-chip",
              style: filterMember === m.name ? { borderColor: "#4d6bfe", color: "#4d6bfe" } : void 0,
              onClick: () => {
                setFilterMember((cur) => cur === m.name ? null : m.name);
              },
              children: [
                "@",
                m.name
              ]
            },
            m.name
          ))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-board", children: [
          visiblePosts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { opacity: 0.6, fontSize: 12, textAlign: "center", padding: 16 }, children: [
            "No messages on the board yet. Post below with ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: "@worker" }),
            " or ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: "@coordinator" }),
            "."
          ] }) : visiblePosts.map((post) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-post", "data-kind": post.kind, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-post-head", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dsh-swarm-author", "data-role": post.authorRole, children: [
                "#",
                post.seq,
                " @",
                post.author,
                post.kind !== "message" ? ` \xB7 ${post.kind}` : ""
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { opacity: 0.55 }, children: formatTime(post.timestamp) })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dsh-swarm-post-body", children: renderWithMentions(post.content) })
          ] }, post.id)),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { ref: boardEndRef })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-composer", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-swarm-chips", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "dsh-swarm-chip", onClick: () => {
              insertMention("all");
            }, children: "@all" }),
            activeMembers.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
              "button",
              {
                type: "button",
                className: "dsh-swarm-chip",
                onClick: () => {
                  insertMention(m.name);
                },
                children: [
                  "@",
                  m.name
                ]
              },
              m.name
            ))
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "textarea",
              {
                className: "dsh-swarm-textarea",
                style: { minHeight: 42, flex: 1 },
                placeholder: "Post to the shared board (e.g. @worker-1 please rebase and re-run tests)\u2026",
                value: draft,
                onChange: (e) => {
                  setDraft(e.target.value);
                },
                onKeyDown: (e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    handleSendPost();
                  }
                }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                type: "button",
                className: "dsh-swarm-btn dsh-swarm-btn-primary",
                disabled: busy || !draft.trim(),
                onClick: handleSendPost,
                children: "Post"
              }
            )
          ] })
        ] })
      ] })
    ] })
  ] });
}

// src/client/SwarmPanel.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function SwarmPanelSection({ sessionId, useProjection, onOpenBoard }) {
  const swarm = useProjection ? useProjection("swarm") : void 0;
  if (!swarm?.active) return null;
  const activeMembers = swarm.members.filter((m) => !m.killed);
  const latest = swarm.posts[swarm.posts.length - 1];
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dsh-swarm-compact", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: swarm.title }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dsh-swarm-badge", children: [
        activeMembers.filter((m) => m.role === "worker").length,
        "/",
        swarm.maxLiveWorkers
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { display: "flex", flexWrap: "wrap", gap: 4 }, children: activeMembers.map((m) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dsh-swarm-chip", style: { cursor: "default" }, children: [
      "@",
      m.name
    ] }, m.name)) }),
    latest && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { fontSize: 11.5, opacity: 0.78, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
      "@",
      latest.author,
      ": ",
      latest.content
    ] }),
    onOpenBoard && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      "button",
      {
        type: "button",
        className: "dsh-swarm-btn",
        style: { alignSelf: "flex-start" },
        onClick: () => {
          onOpenBoard(sessionId);
        },
        children: "Open Swarm Board \u2192"
      }
    )
  ] });
}

// src/client/index.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var SWARM_TAB_ID = "dsh-plugin-swarm";
var SWARM_TAB_KIND = "swarm";
function SwarmTabTitle() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "Swarm Board" });
}
function SwarmTabBody(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SwarmBoardTab, { sessionId: props.sessionId });
}
var inject = ["slots"];
function apply(ctx) {
  ctx.effect(() => installSwarmStyles(), "dsh-plugin-swarm: styles");
  ctx.slots?.inject("conversation.view", () => ctx.slots.register(
    {
      name: "conversation.view",
      id: "swarm",
      order: 20,
      label: () => "Swarm"
    },
    SwarmTabBody
  ));
  let openSwarmBoardForSession;
  ctx.inject(["sidebarRightTabs", "sidebarRight", "slots"], (scope) => {
    openSwarmBoardForSession = (sessionId) => {
      if (scope.sidebarRight?.isExpanded && !scope.sidebarRight.isExpanded()) {
        scope.sidebarRight.toggleExpanded?.();
      }
      scope.sidebarRight?.openTab?.(SWARM_TAB_KIND, sessionId);
    };
    scope.effect(() => scope.sidebarRightTabs.register({
      id: SWARM_TAB_ID,
      kind: SWARM_TAB_KIND,
      priority: "extension",
      keepMounted: false,
      title: () => "Swarm Board",
      guide: [{
        id: "swarm-board",
        order: 35,
        title: () => "Swarm Board",
        description: () => "Shared message board, worker roster & git worktrees"
      }]
    }), "dsh-plugin-swarm: right sidebar tab type");
    scope.effect(() => scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register(
      {
        name: "sidebar.right.pane.tab",
        key: SWARM_TAB_ID
      },
      SwarmTabBody
    )), "dsh-plugin-swarm: right sidebar tab body");
    scope.effect(() => scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register(
      {
        name: "sidebar.right.pane.tab.title",
        key: SWARM_TAB_ID
      },
      SwarmTabTitle
    )), "dsh-plugin-swarm: right sidebar tab title");
    scope.inject(["shortcuts"], (sc) => {
      sc.effect(() => sc.shortcuts.register({
        id: "dsh-plugin-swarm.open-board",
        label: () => "Open Swarm Board",
        aliases: ["swarm", "swarm board"],
        defaults: {
          "desktop:macos": { code: "KeyM", modifiers: ["primary", "shift"] },
          "desktop:windows": { code: "KeyM", modifiers: ["primary", "shift"] },
          "desktop:linux": { code: "KeyM", modifiers: ["primary", "shift"] },
          "web:macos": { code: "KeyM", modifiers: ["primary", "shift"] },
          "web:windows": { code: "KeyM", modifiers: ["primary", "shift"] }
        },
        regions: ["page", "editable"],
        modals: [],
        resolve: ({ target }) => {
          const resolved = scope.sidebarRight?.commandTarget?.(target);
          if (!resolved) return { status: "blocked", reason: "No active session" };
          return {
            status: "handled",
            run: () => {
              scope.sidebarRight?.openTabFromTarget?.(SWARM_TAB_KIND, resolved);
            }
          };
        }
      }), "dsh-plugin-swarm: shortcut");
    });
  });
  ctx.slots?.inject("conversation.session.panel.section", () => ctx.slots.register(
    {
      name: "conversation.session.panel.section",
      id: "dsh-plugin-swarm",
      order: 240,
      label: () => "Swarm"
    },
    (props) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      SwarmPanelSection,
      {
        sessionId: props.sessionId,
        useProjection: props.useProjection,
        onOpenBoard: openSwarmBoardForSession
      }
    )
  ));
}

return module.exports;
} });
//# sourceMappingURL=client.js.map
