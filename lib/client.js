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
  SWARM_OPEN_COMMAND_ID: () => SWARM_OPEN_COMMAND_ID,
  SWARM_TAB_ID: () => SWARM_TAB_ID,
  SWARM_TAB_KIND: () => SWARM_TAB_KIND,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/locales.ts
var SWARM_LOCALE_NS = "swarm";
var en = {
  "view.tab": "Swarm",
  "sidebar.title": "Swarm Board",
  "sidebar.guideDesc": "Shared message board, worker roster & git worktrees",
  "shortcut.openBoard": "Open Swarm Board",
  "shortcut.noSession": "No active session",
  "state.working": "Working",
  "state.waiting": "Idle",
  "state.stopped": "Stopped",
  "state.killed": "Killed",
  "summary.working": "{count} working",
  "summary.idle": "{count} idle",
  "summary.stopped": "{count} stopped",
  "summary.failed": "{count} failed",
  "summary.empty": "No members yet",
  "capacity.title": "{used} of {max} worker slots in use",
  "title.renameHint": "{title} \u2014 double-click or press Enter to rename",
  "title.renameLabel": "Rename swarm",
  "title.inputLabel": "Swarm title",
  "board.loading": "Loading Swarm board\u2026",
  "board.heroTitle": "Swarm Board",
  "board.heroDesc": "Run parallel agents on a shared board \u2014 @mention wakeups, git worktree isolation and hot model switching.",
  "board.start": "Start a swarm",
  "board.starting": "Starting\u2026",
  "board.heroHint": "or type /swarm <goal> in chat",
  "board.refresh": "Refresh",
  "board.refreshWithKey": "Refresh ({keys})",
  "board.addWorker": "Add worker",
  "board.addWorkerFull": "Worker limit reached",
  "board.close": "Close",
  "board.dismiss": "Dismiss",
  "board.retry": "Retry",
  "board.nudgeLead": "Nudge lead",
  "board.storageWarning": "Storage domain unavailable \u2014 swarm state is in-memory only and will not survive a restart.",
  "board.search": "Search board",
  "board.clearSearch": "Clear search",
  "board.clearFilter": "Clear filter (Esc)",
  "board.clearFilters": "Clear filters",
  "board.events": "Events",
  "board.hideEvents": "Hide system events",
  "board.showEvents": "Show system events",
  "board.feedCountTitle": "Visible / total messages",
  "board.feed": "Swarm message board",
  "board.loadEarlier": "Load earlier messages",
  "board.loadingEarlier": "Loading\u2026",
  "board.unreadSeparator": "Unread messages",
  "board.new": "New",
  "board.jumpNew": "{count} new",
  "board.emptyFiltered": "No messages match.",
  "board.emptyQuiet": "The board is quiet. Post below and @mention a member to wake them.",
  "event.system": "System",
  "event.modelSwitch": "Model",
  "event.kill": "Killed",
  "post.you": "You",
  "post.brief": "brief",
  "post.everyone": "Everyone",
  "post.filterBy": "Filter by @{name}",
  "post.jumpToSeq": "Jump to #{seq}",
  "time.now": "now",
  "roster.members": "Members",
  "roster.lead": "lead",
  "roster.isolated": "blind",
  "roster.isolatedTitle": "Isolated (blind) mode \u2014 no peer roster or board history",
  "roster.readOnly": "ro",
  "roster.readOnlyTitle": "Read-only mode (host-enforced)",
  "roster.failed": "failed",
  "roster.done": "done",
  "roster.doneTitle": "Reported [done] at #{seq}",
  "roster.filterAll": "Show all messages",
  "roster.filterMember": "Show messages from/to @{name}",
  "roster.unreadTitle": "{count} unread on the board",
  "roster.mention": "Mention @{name}",
  "roster.modelWorking": "Model can be switched once this member is idle",
  "roster.modelSwitch": "Hot-switch model (keeps history)",
  "roster.modelFor": "Model for @{name}",
  "roster.effortWorking": "Thinking effort can be switched once this member is idle",
  "roster.effortSwitch": "Hot-switch thinking effort",
  "roster.effortFor": "Thinking effort for @{name}",
  "roster.effortTitle": "Thinking effort: {effort}",
  "roster.resumeFailed": "Resume @{name} in place ({detail})",
  "roster.resumeStopped": "Resume stopped @{name} in place",
  "roster.stopTurn": "Stop current turn",
  "roster.killConfirm": "Kill?",
  "roster.killTitle": "Kill worker permanently (removes its isolated workspace)",
  "roster.pruneDone": "Prune {count} done",
  "roster.pruneDoneTitle": "Retire finished [done] workers with clean workspaces to free slots",
  "roster.showKilled": "Show {count} killed",
  "roster.hideKilled": "Hide {count} killed",
  "composer.placeholder": "Message the board\u2026",
  "composer.inputLabel": "Message the Swarm board",
  "composer.mentionBtn": "Mention a member",
  "composer.send": "Send",
  "composer.sendTitle": "Send (Enter)",
  "composer.hintSend": "send",
  "composer.hintNewline": "newline",
  "composer.everyone": "everyone",
  "add.title": "New worker",
  "add.slotsLeft": "{count} slot(s) left",
  "add.name": "Name",
  "add.copies": "Copies",
  "add.copiesHint": "Creates {name}-1 \u2026 {name}-{count}",
  "add.tooMany": "Only {count} slot(s) available",
  "add.workspace": "Workspace",
  "add.wsInherit": "Inherit",
  "add.wsInheritHint": "Shares the current directory \u2014 best for research & review",
  "add.wsShare": "Worktree",
  "add.wsShareHint": "Own git worktree + branch \u2014 parallel edits without conflicts",
  "add.wsBranch": "Clone",
  "add.wsBranchHint": "Fully isolated local git clone",
  "add.model": "Model",
  "add.modelDefault": "Same as coordinator",
  "add.effort": "Thinking",
  "add.effortDefault": "Default",
  "add.context": "Context",
  "add.contextFresh": "Fresh",
  "add.contextIsolated": "Isolated (blind, zero board context)",
  "add.contextFork": "Fork @{name}",
  "add.readOnly": "Read-only (host-enforced)",
  "add.readOnlyHint": "Blocks file writes and mutating shell commands; uses shared directory",
  "add.brief": "Brief",
  "add.briefPublic": "(public)",
  "add.briefPlaceholder": "What this worker owns and what \u201Cdone\u201D looks like\u2026",
  "add.spawnHint": "to spawn",
  "add.cancel": "Cancel",
  "add.spawn": "Spawn",
  "add.spawnMany": "Spawn {count}",
  "add.spawning": "Spawning\u2026",
  "effort.default": "Default",
  "effort.off": "Off",
  "effort.none": "None",
  "effort.minimal": "Minimal",
  "effort.low": "Low",
  "effort.medium": "Medium",
  "effort.high": "High",
  "effort.xhigh": "Extra high",
  "effort.max": "Max"
};
var zh = {
  "view.tab": "Swarm",
  "sidebar.title": "Swarm \u770B\u677F",
  "sidebar.guideDesc": "\u5171\u4EAB\u6D88\u606F\u677F\u3001\u6210\u5458\u540D\u518C\u4E0E Git Worktree \u9694\u79BB",
  "shortcut.openBoard": "\u6253\u5F00 Swarm \u770B\u677F",
  "shortcut.noSession": "\u5F53\u524D\u65E0\u6D3B\u8DC3\u4F1A\u8BDD",
  "state.working": "\u8FD0\u884C\u4E2D",
  "state.waiting": "\u7A7A\u95F2",
  "state.stopped": "\u5DF2\u505C\u6B62",
  "state.killed": "\u5DF2\u9500\u6BC1",
  "summary.working": "{count} \u8FD0\u884C\u4E2D",
  "summary.idle": "{count} \u7A7A\u95F2",
  "summary.stopped": "{count} \u5DF2\u505C\u6B62",
  "summary.failed": "{count} \u5931\u8D25",
  "summary.empty": "\u6682\u65E0\u6210\u5458",
  "capacity.title": "\u5DF2\u5360\u7528 {used}/{max} \u4E2A worker \u69FD\u4F4D",
  "title.renameHint": "{title} \u2014 \u53CC\u51FB\u6216\u6309\u56DE\u8F66\u91CD\u547D\u540D",
  "title.renameLabel": "\u91CD\u547D\u540D Swarm",
  "title.inputLabel": "Swarm \u6807\u9898",
  "board.loading": "\u6B63\u5728\u52A0\u8F7D Swarm \u770B\u677F\u2026",
  "board.heroTitle": "Swarm \u534F\u4F5C\u770B\u677F",
  "board.heroDesc": "\u5728\u5171\u4EAB\u6D88\u606F\u677F\u4E0A\u5E76\u884C\u7F16\u6392\u591A\u4E2A\u667A\u80FD\u4F53\u2014\u2014\u652F\u6301 @mention \u5524\u9192\u3001Git Worktree \u9694\u79BB\u4E0E\u6A21\u578B\u70ED\u5207\u6362\u3002",
  "board.start": "\u542F\u52A8 Swarm",
  "board.starting": "\u6B63\u5728\u542F\u52A8\u2026",
  "board.heroHint": "\u6216\u5728\u5BF9\u8BDD\u4E2D\u8F93\u5165 /swarm <\u76EE\u6807\u4EFB\u52A1>",
  "board.refresh": "\u5237\u65B0",
  "board.refreshWithKey": "\u5237\u65B0\uFF08{keys}\uFF09",
  "board.addWorker": "\u6DFB\u52A0 Worker",
  "board.addWorkerFull": "Worker \u6570\u91CF\u5DF2\u8FBE\u4E0A\u9650",
  "board.close": "\u5173\u95ED",
  "board.dismiss": "\u5173\u95ED\u63D0\u793A",
  "board.retry": "\u91CD\u8BD5",
  "board.nudgeLead": "\u63D0\u9192\u534F\u8C03\u8005",
  "board.storageWarning": "\u6301\u4E45\u5316\u5B58\u50A8\u57DF\u4E0D\u53EF\u7528\u2014\u2014\u5F53\u524D\u770B\u677F\u4EC5\u4FDD\u7559\u5728\u5185\u5B58\u4E2D\uFF0C\u91CD\u542F\u540E\u4E0D\u4F1A\u4FDD\u7559\u3002",
  "board.search": "\u641C\u7D22\u770B\u677F\u6D88\u606F",
  "board.clearSearch": "\u6E05\u7A7A\u641C\u7D22",
  "board.clearFilter": "\u6E05\u9664\u7B5B\u9009\uFF08Esc\uFF09",
  "board.clearFilters": "\u6E05\u9664\u7B5B\u9009",
  "board.events": "\u4E8B\u4EF6",
  "board.hideEvents": "\u9690\u85CF\u7CFB\u7EDF\u4E8B\u4EF6",
  "board.showEvents": "\u663E\u793A\u7CFB\u7EDF\u4E8B\u4EF6",
  "board.feedCountTitle": "\u53EF\u89C1 / \u603B\u6D88\u606F\u6570",
  "board.feed": "Swarm \u5171\u4EAB\u6D88\u606F\u677F",
  "board.loadEarlier": "\u52A0\u8F7D\u66F4\u65E9\u7684\u6D88\u606F",
  "board.loadingEarlier": "\u52A0\u8F7D\u4E2D\u2026",
  "board.unreadSeparator": "\u672A\u8BFB\u6D88\u606F",
  "board.new": "\u65B0\u6D88\u606F",
  "board.jumpNew": "{count} \u6761\u65B0\u6D88\u606F",
  "board.emptyFiltered": "\u6CA1\u6709\u5339\u914D\u7684\u6D88\u606F\u3002",
  "board.emptyQuiet": "\u770B\u677F\u6682\u65E0\u6D88\u606F\u3002\u5728\u4E0B\u65B9\u53D1\u8A00\u5E76 @mention \u6210\u5458\u5373\u53EF\u5524\u9192\u3002",
  "event.system": "\u7CFB\u7EDF",
  "event.modelSwitch": "\u6A21\u578B",
  "event.kill": "\u9500\u6BC1",
  "post.you": "\u4F60",
  "post.brief": "\u4EFB\u52A1\u4E66",
  "post.everyone": "\u6240\u6709\u4EBA",
  "post.filterBy": "\u6309 @{name} \u7B5B\u9009",
  "post.jumpToSeq": "\u8DF3\u8F6C\u5230 #{seq}",
  "time.now": "\u521A\u521A",
  "roster.members": "\u6210\u5458",
  "roster.lead": "\u534F\u8C03\u8005",
  "roster.isolated": "\u76F2\u5BA1",
  "roster.isolatedTitle": "\u96F6\u4E0A\u4E0B\u6587\u76F2\u5BA1\u9694\u79BB\u6A21\u5F0F\u2014\u2014\u4E0D\u53EF\u89C1\u5176\u4ED6\u6210\u5458\u4E0E\u5386\u53F2\u770B\u677F",
  "roster.readOnly": "\u53EA\u8BFB",
  "roster.readOnlyTitle": "\u53EA\u8BFB\u6A21\u5F0F\uFF08\u5BBF\u4E3B\u5F3A\u5236\u7EA6\u675F\uFF09",
  "roster.failed": "\u5931\u8D25",
  "roster.done": "\u5B8C\u6210",
  "roster.doneTitle": "\u5DF2\u5728 #{seq} \u62A5\u544A [done]",
  "roster.filterAll": "\u663E\u793A\u5168\u90E8\u6D88\u606F",
  "roster.filterMember": "\u67E5\u770B\u4E0E @{name} \u76F8\u5173\u7684\u6D88\u606F",
  "roster.unreadTitle": "\u770B\u677F\u4E0A\u6709 {count} \u6761\u672A\u8BFB\u6D88\u606F",
  "roster.mention": "\u63D0\u53CA @{name}",
  "roster.modelWorking": "\u6210\u5458\u7A7A\u95F2\u540E\u53EF\u70ED\u5207\u6362\u6A21\u578B",
  "roster.modelSwitch": "\u70ED\u5207\u6362\u6A21\u578B\uFF08\u4FDD\u7559\u4E0A\u4E0B\u6587\uFF09",
  "roster.modelFor": "@{name} \u7684\u6A21\u578B",
  "roster.effortWorking": "\u6210\u5458\u7A7A\u95F2\u540E\u53EF\u70ED\u5207\u6362\u601D\u8003\u5F3A\u5EA6",
  "roster.effortSwitch": "\u70ED\u5207\u6362\u601D\u8003\u5F3A\u5EA6",
  "roster.effortFor": "@{name} \u7684\u601D\u8003\u5F3A\u5EA6",
  "roster.effortTitle": "\u601D\u8003\u5F3A\u5EA6\uFF1A{effort}",
  "roster.resumeFailed": "\u539F\u5730\u6062\u590D @{name}\uFF08{detail}\uFF09",
  "roster.resumeStopped": "\u539F\u5730\u6062\u590D\u5DF2\u505C\u6B62\u7684 @{name}",
  "roster.stopTurn": "\u4E2D\u65AD\u5F53\u524D\u8F6E\u6B21",
  "roster.killConfirm": "\u786E\u8BA4\u9500\u6BC1\uFF1F",
  "roster.killTitle": "\u6C38\u4E45\u9500\u6BC1 Worker\uFF08\u5E76\u6E05\u7406\u5176\u9694\u79BB\u5DE5\u4F5C\u533A\uFF09",
  "roster.pruneDone": "\u6E05\u7406 {count} \u4E2A\u5DF2\u5B8C\u6210",
  "roster.pruneDoneTitle": "\u9500\u6BC1\u5DE5\u4F5C\u533A\u5E72\u51C0\u7684 [done] Worker \u4EE5\u91CA\u653E\u69FD\u4F4D",
  "roster.showKilled": "\u663E\u793A {count} \u4E2A\u5DF2\u9500\u6BC1",
  "roster.hideKilled": "\u9690\u85CF {count} \u4E2A\u5DF2\u9500\u6BC1",
  "composer.placeholder": "\u5728\u770B\u677F\u4E0A\u53D1\u8A00\u2026",
  "composer.inputLabel": "\u5411 Swarm \u770B\u677F\u53D1\u9001\u6D88\u606F",
  "composer.mentionBtn": "\u63D0\u53CA\u6210\u5458",
  "composer.send": "\u53D1\u9001",
  "composer.sendTitle": "\u53D1\u9001\uFF08Enter\uFF09",
  "composer.hintSend": "\u53D1\u9001",
  "composer.hintNewline": "\u6362\u884C",
  "composer.everyone": "\u6240\u6709\u4EBA",
  "add.title": "\u65B0\u5EFA Worker",
  "add.slotsLeft": "\u5269\u4F59 {count} \u4E2A\u69FD\u4F4D",
  "add.name": "\u540D\u79F0",
  "add.copies": "\u526F\u672C\u6570",
  "add.copiesHint": "\u5C06\u521B\u5EFA {name}-1 \u2026 {name}-{count}",
  "add.tooMany": "\u4EC5\u5269 {count} \u4E2A\u53EF\u7528\u69FD\u4F4D",
  "add.workspace": "\u5DE5\u4F5C\u533A",
  "add.wsInherit": "\u5171\u4EAB\u76EE\u5F55",
  "add.wsInheritHint": "\u590D\u7528\u5F53\u524D\u76EE\u5F55\u2014\u2014\u9002\u5408\u8C03\u7814\u4E0E\u5BA1\u67E5",
  "add.wsShare": "Worktree",
  "add.wsShareHint": "\u72EC\u7ACB Git Worktree \u4E0E\u5206\u652F\u2014\u2014\u5E76\u884C\u4FEE\u6539\u4E0D\u51B2\u7A81",
  "add.wsBranch": "\u72EC\u7ACB\u514B\u9686",
  "add.wsBranchHint": "\u5B8C\u5168\u72EC\u7ACB\u7684\u672C\u5730 Git Clone",
  "add.model": "\u6A21\u578B",
  "add.modelDefault": "\u4E0E\u534F\u8C03\u8005\u4E00\u81F4",
  "add.effort": "\u601D\u8003\u5F3A\u5EA6",
  "add.effortDefault": "\u9ED8\u8BA4",
  "add.context": "\u4E0A\u4E0B\u6587",
  "add.contextFresh": "\u5168\u65B0\u4F1A\u8BDD",
  "add.contextIsolated": "\u96F6\u4E0A\u4E0B\u6587\u9694\u79BB\uFF08\u76F2\u5BA1\uFF0C\u4E0D\u53EF\u89C1\u5386\u53F2\u770B\u677F\uFF09",
  "add.contextFork": "\u5206\u53C9\u81EA @{name}",
  "add.readOnly": "\u53EA\u8BFB\u6A21\u5F0F\uFF08\u5BBF\u4E3B\u5F3A\u5236\u7EA6\u675F\uFF09",
  "add.readOnlyHint": "\u7981\u6B62\u6587\u4EF6\u5199\u5165\u4E0E\u4FEE\u6539\u7C7B\u547D\u4EE4\uFF0C\u4EC5\u5141\u8BB8\u590D\u7528\u5171\u4EAB\u76EE\u5F55",
  "add.brief": "\u4EFB\u52A1\u8BF4\u660E",
  "add.briefPublic": "\uFF08\u516C\u5F00\uFF09",
  "add.briefPlaceholder": "\u5199\u660E\u8D1F\u8D23\u8303\u56F4\u3001\u7981\u6B62\u4FEE\u6539\u9879\u4E0E\u5B8C\u6210\u6807\u51C6\u2026",
  "add.spawnHint": "\u521B\u5EFA",
  "add.cancel": "\u53D6\u6D88",
  "add.spawn": "\u521B\u5EFA",
  "add.spawnMany": "\u521B\u5EFA {count} \u4E2A",
  "add.spawning": "\u521B\u5EFA\u4E2D\u2026",
  "effort.default": "\u9ED8\u8BA4",
  "effort.off": "\u5173\u95ED",
  "effort.none": "\u65E0",
  "effort.minimal": "\u6781\u7B80",
  "effort.low": "\u4F4E",
  "effort.medium": "\u4E2D",
  "effort.high": "\u9AD8",
  "effort.xhigh": "\u8D85\u9AD8",
  "effort.max": "\u6700\u5927"
};
function interpolate(template, params) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_m, k) => Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : `{${k}}`);
}
var fallbackTranslate = (key, params) => interpolate(en[key] ?? key, params);
var EFFORT_KEYS = {
  default: "effort.default",
  off: "effort.off",
  none: "effort.none",
  minimal: "effort.minimal",
  low: "effort.low",
  medium: "effort.medium",
  high: "effort.high",
  xhigh: "effort.xhigh",
  max: "effort.max"
};
function formatEffortLabel(effort, t) {
  const key = EFFORT_KEYS[effort.trim().toLowerCase()];
  return key ? t(key) : effort;
}

// src/client/styles.ts
var STYLE_ID = "dsh-plugin-swarm-styles";
var CSS_TEXT = `
.sw-root {
  --sw-accent: var(--dsw-alias-state-business-primary, var(--dsw-alias-button-info-fill, currentColor));
  --sw-accent-fg: var(--dsw-alias-label-primary-foreground, #fff);
  --sw-accent-soft: color-mix(in srgb, var(--sw-accent) 13%, transparent);
  --sw-accent-line: color-mix(in srgb, var(--sw-accent) 38%, transparent);
  --sw-fg: var(--dsw-alias-label-primary, currentColor);
  --sw-muted: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 58%, transparent));
  --sw-faint: var(--dsw-alias-label-tertiary, color-mix(in srgb, currentColor 50%, transparent));
  --sw-bg: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, transparent));
  --sw-elev: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1, color-mix(in srgb, currentColor 6%, transparent)));
  /* Floating surfaces (menus, sheets) must use DSH's opaque overlay/layer tokens. */
  --sw-base: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, transparent));
  --sw-popover: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-2, color-mix(in srgb, currentColor 7%, var(--sw-base))));
  --sw-surface: color-mix(in srgb, currentColor 4%, transparent);
  --sw-hover: color-mix(in srgb, currentColor 7%, transparent);
  --sw-active: color-mix(in srgb, currentColor 11%, transparent);
  --sw-border: var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 12%, transparent));
  --sw-border-strong: var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 20%, transparent));
  --sw-working: var(--dsw-alias-state-business-primary, currentColor);
  --sw-waiting: var(--dsw-alias-state-success-primary, currentColor);
  --sw-stopped: var(--dsw-alias-state-warn-primary, currentColor);
  --sw-killed: var(--dsw-alias-state-idle-primary, color-mix(in srgb, currentColor 45%, transparent));
  --sw-danger: var(--dsw-alias-state-error-primary, currentColor);
  --sw-radius: var(--dsw-radius-sm, 8px);
  --sw-radius-sm: var(--dsw-radius-xs, 4px);
  --sw-ease: var(--ds-ease-in-out, cubic-bezier(.2, .8, .2, 1));
  --sw-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.sw-root {
  position: relative;
  display: flex;
  flex-direction: column;
  /* Always fill a bounded parent; .sw-feed is the only scroller.
     - Right sidebar pane: the tab body is a definite-height flex column.
     - conversation.view: the root carries data-conversation-composer-overlay,
       so the host turns its view area into a bounded, non-scrolling box
       (same contract as the built-in Trajectory view). */
  box-sizing: border-box;
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.45;
  color: var(--sw-fg);
  background: var(--sw-bg);
  -webkit-font-smoothing: antialiased;
}
/* In conversation.view the host composer floats over the bottom band
   (--dsh-composer-height is published by the shell); keep the board's own
   composer above it. Undefined elsewhere, so the sidebar pane gets 0. */
.sw-root[data-sw-variant="view"] {
  padding-bottom: var(--dsh-composer-height, 0px);
}
.sw-root *, .sw-root *::before, .sw-root *::after { box-sizing: border-box; }
.sw-root button { font: inherit; color: inherit; }
.sw-root code {
  font-family: var(--sw-mono);
  font-size: .92em;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--sw-surface);
}
.sw-root kbd {
  font-family: var(--sw-mono);
  font-size: 10px;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid var(--sw-border);
  background: var(--sw-surface);
  color: var(--sw-muted);
}
.sw-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.sw-muted { color: var(--sw-muted); }
.sw-small { font-size: 11px; }

/* ---------------- Buttons ---------------- */
.sw-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border-radius: var(--sw-radius-sm);
  border: 1px solid var(--sw-border-strong);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease, opacity 120ms ease;
}
.sw-btn:hover:not(:disabled) { background: var(--sw-hover); }
.sw-btn:active:not(:disabled) { transform: scale(.97); }
.sw-btn:disabled { opacity: .45; cursor: not-allowed; }
.sw-btn-primary {
  background: var(--sw-accent);
  border-color: transparent;
  color: var(--sw-accent-fg) !important;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--sw-accent) 35%, transparent);
}
.sw-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--sw-accent) 88%, black); }
.sw-btn-danger { color: var(--sw-danger) !important; border-color: color-mix(in srgb, var(--sw-danger) 45%, transparent); }
.sw-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--sw-danger) 12%, transparent); }
.sw-btn-xs { height: 22px; padding: 0 7px; font-size: 11px; }
.sw-btn-lg { height: 32px; padding: 0 16px; font-size: 13px; }

.sw-icon-btn {
  appearance: none;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border: 0;
  border-radius: var(--sw-radius-sm);
  background: transparent;
  color: var(--sw-muted) !important;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.sw-icon-btn:hover:not(:disabled):not(.is-disabled) { background: var(--sw-hover); color: var(--sw-fg) !important; }
.sw-icon-btn:disabled, .sw-icon-btn.is-disabled { opacity: .4; cursor: not-allowed; }
.sw-icon-danger:hover:not(:disabled) { color: var(--sw-danger) !important; background: color-mix(in srgb, var(--sw-danger) 12%, transparent); }
.sw-icon-btn.is-spinning svg { animation: sw-spin .8s linear infinite; }
.sw-select-btn select {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
}
.sw-select-btn.is-disabled select { cursor: not-allowed; }

.sw-link-btn {
  appearance: none;
  border: 0;
  background: none;
  padding: 2px 4px;
  color: var(--sw-accent) !important;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  border-radius: 4px;
}
.sw-link-btn:hover:not(:disabled) { text-decoration: underline; }
.sw-link-btn:disabled { opacity: .5; }

/* Delegate focus ring to styled containers while preserving DSH's global focus.css
   (which hides pointer-initiated focus outlines via --dsw-focus-ring-color). */
.sw-root .sw-composer-input:focus-visible,
.sw-root .sw-search input:focus-visible,
.sw-root .sw-input:focus-visible,
.sw-root .sw-title-input:focus-visible,
.sw-root .sw-select-btn select:focus-visible { outline: none; }
.sw-root .sw-select-btn:focus-within { box-shadow: 0 0 0 var(--dsw-focus-ring-width, 2px) var(--dsw-focus-ring-color, var(--sw-accent-line)); }

/* ---------------- Header ---------------- */
.sw-header {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 52px;
  padding: 0 10px 0 12px;
  border-bottom: 1px solid var(--sw-border);
  flex-shrink: 0;
}
.sw-header-icon, .sw-hero-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
  color: var(--sw-accent);
  background: var(--sw-accent-soft);
}
.sw-header-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.sw-title-wrap {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.sw-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: text;
}
.sw-title-edit {
  width: 18px;
  height: 18px;
  opacity: 0;
  transition: opacity 120ms ease, background 120ms ease, color 120ms ease;
}
.sw-title-wrap:hover .sw-title-edit,
.sw-title-wrap:focus-within .sw-title-edit { opacity: 1; }
.sw-title-input {
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  padding: 1px 4px;
  margin: -2px -5px;
  border-radius: 4px;
  border: 1px solid var(--sw-accent-line);
  background: var(--sw-elev);
  color: inherit;
  outline: none;
  min-width: 0;
}
.sw-summary { display: flex; gap: 8px; font-size: 11px; color: var(--sw-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sw-add-btn {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: var(--sw-accent);
  color: var(--sw-accent-fg) !important;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--sw-accent) 35%, transparent);
}
.sw-add-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--sw-accent) 88%, black) !important; color: var(--sw-accent-fg) !important; }
.sw-add-btn[aria-expanded="true"] svg { transform: rotate(45deg); }
.sw-add-btn svg { transition: transform 160ms var(--sw-ease); }
.sw-summary-item { display: inline-flex; align-items: center; gap: 4px; }
.sw-summary-item i { width: 6px; height: 6px; border-radius: 50%; background: var(--sw-killed); }
.sw-summary-item[data-state="working"] i { background: var(--sw-working); animation: sw-pulse 1.6s ease-in-out infinite; }
.sw-summary-item[data-state="waiting"] i { background: var(--sw-waiting); }
.sw-summary-item[data-state="stopped"] i { background: var(--sw-stopped); }
.sw-summary-item[data-state="failed"] i { background: var(--sw-danger); }

.sw-capacity {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--sw-muted);
  flex-shrink: 0;
}
.sw-capacity-track { fill: none; stroke: var(--sw-border-strong); stroke-width: 2.4; }
.sw-capacity-fill { fill: none; stroke: var(--sw-accent); stroke-width: 2.4; stroke-linecap: round; transition: stroke-dasharray 300ms var(--sw-ease); }
.sw-capacity[data-full="true"] .sw-capacity-fill { stroke: var(--sw-stopped); }

/* ---------------- Banners ---------------- */
.sw-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 12px 0;
  padding: 6px 6px 6px 10px;
  border-radius: var(--sw-radius-sm);
  font-size: 11.5px;
  flex-shrink: 0;
  animation: sw-in 160ms var(--sw-ease);
}
.sw-banner > svg { flex-shrink: 0; }
.sw-banner-text { flex: 1; min-width: 0; word-break: break-word; }
.sw-banner-error { background: color-mix(in srgb, var(--sw-danger) 11%, transparent); color: var(--sw-danger); }
.sw-banner-warn { background: color-mix(in srgb, var(--sw-stopped) 13%, transparent); color: color-mix(in srgb, var(--sw-stopped) 80%, var(--sw-fg)); }

/* ---------------- Add worker sheet (overlay, keeps feed layout intact) ---------------- */
.sw-overlay {
  position: absolute;
  inset: 52px 0 var(--dsh-composer-height, 0px) 0;
  z-index: 10;
  padding: 8px 10px 12px;
  overflow-y: auto;
  background: color-mix(in srgb, var(--sw-elev) 55%, transparent);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  animation: sw-fade 140ms ease;
}
.sw-sheet {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 10px 12px 12px;
  border-radius: var(--sw-radius);
  border: 1px solid var(--sw-border);
  background: var(--sw-popover);
  box-shadow: 0 12px 32px -12px rgba(0, 0, 0, .4);
  animation: sw-in 180ms var(--sw-ease);
}
.sw-sheet-head { display: flex; align-items: center; gap: 8px; }
.sw-sheet-title { font-weight: 600; font-size: 13px; flex: 1; }
.sw-sheet-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.sw-field { display: flex; flex-direction: column; gap: 4px; }
.sw-field-row { display: flex; gap: 8px; }
.sw-label { font-size: 11px; font-weight: 500; color: var(--sw-muted); }
.sw-field-help { font-size: 10.5px; color: var(--sw-faint); margin-top: -3px; }
.sw-field-error { font-size: 10.5px; color: var(--sw-danger); margin-top: -3px; }
.sw-input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border-radius: var(--sw-radius-sm);
  border: 1px solid var(--sw-border-strong);
  background: var(--sw-bg);
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  outline: none;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.sw-input:focus { border-color: var(--sw-accent); box-shadow: 0 0 0 3px var(--sw-accent-soft); }
.sw-input[data-invalid="true"] { border-color: var(--sw-danger); }
.sw-textarea { height: auto; min-height: 64px; padding: 6px 8px; resize: vertical; line-height: 1.45; }
.sw-segmented {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 2px;
  padding: 2px;
  border-radius: var(--sw-radius-sm);
  background: var(--sw-surface);
  border: 1px solid var(--sw-border);
}
.sw-segment {
  appearance: none;
  border: 0;
  height: 24px;
  border-radius: 4px;
  background: transparent;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--sw-muted) !important;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.sw-segment:hover:not(:disabled) { color: var(--sw-fg) !important; }
.sw-segment:disabled { opacity: .45; cursor: not-allowed; }
.sw-segment[data-active="true"] {
  background: var(--sw-elev);
  color: var(--sw-fg) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, .12), 0 0 0 1px var(--sw-border);
}
.sw-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--sw-fg);
  cursor: pointer;
  user-select: none;
}
.sw-check input {
  margin: 0;
  accent-color: var(--sw-accent);
}

/* ---------------- Avatars & status ---------------- */
.sw-avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 50%;
  font-weight: 600;
  letter-spacing: -.02em;
  color: hsl(var(--sw-hue, 230) 62% 48%);
  background: hsl(var(--sw-hue, 230) 75% 55% / .16);
  user-select: none;
}
.sw-avatar[data-neutral="true"] { color: var(--sw-muted); background: var(--sw-surface); }
.sw-avatar-all { color: var(--sw-accent); background: var(--sw-accent-soft); }
.sw-status {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 2px solid var(--sw-elev);
  background: var(--sw-killed);
}
.sw-status[data-state="working"] { background: var(--sw-working); }
.sw-status[data-state="working"]::after {
  content: "";
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 1.5px solid var(--sw-working);
  animation: sw-ring 1.6s ease-out infinite;
}
.sw-status[data-state="waiting"] { background: var(--sw-waiting); }
.sw-status[data-state="stopped"] { background: var(--sw-stopped); }
.sw-avatar-stack { display: inline-flex; margin-left: auto; }
.sw-avatar-stack .sw-avatar { box-shadow: 0 0 0 2px var(--sw-elev); }
.sw-avatar-stack .sw-avatar + .sw-avatar { margin-left: -5px; }
.sw-avatar-stack .sw-status { width: 7px; height: 7px; border-width: 1.5px; }

.sw-tag {
  display: inline-flex;
  align-items: center;
  height: 15px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: .03em;
  text-transform: uppercase;
  background: var(--sw-surface);
  color: var(--sw-muted);
}
.sw-tag-accent { background: var(--sw-accent-soft); color: var(--sw-accent); }
.sw-tag-danger { background: color-mix(in srgb, var(--sw-danger) 14%, transparent); color: var(--sw-danger); }
.sw-tag-ok { background: color-mix(in srgb, var(--sw-waiting) 14%, transparent); color: var(--sw-waiting); }
.sw-roster-foot { display: flex; align-items: center; gap: 10px; padding: 2px 4px 0; }

/* ---------------- Roster ---------------- */
.sw-section { flex-shrink: 0; border-bottom: 1px solid var(--sw-border); }
.sw-section-head {
  appearance: none;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 30px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  font-size: 11px !important;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
  color: var(--sw-muted) !important;
  cursor: pointer;
}
.sw-section-head:hover { color: var(--sw-fg) !important; }
.sw-chevron { transition: transform 160ms var(--sw-ease); }
.sw-section[data-collapsed="true"] .sw-chevron { transform: rotate(-90deg); }
.sw-count {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--sw-surface);
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  letter-spacing: 0;
}
.sw-roster {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 0 6px 8px;
  max-height: min(38vh, 280px);
  overflow-y: auto;
}
.sw-member {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px 3px 3px;
  border-radius: var(--sw-radius);
  transition: background 120ms ease, opacity 120ms ease;
}
.sw-member:hover { background: var(--sw-hover); }
.sw-member.is-selected { background: var(--sw-accent-soft); box-shadow: inset 2px 0 0 var(--sw-accent); }
.sw-member.is-pending { opacity: .6; }
.sw-member[data-state="killed"] { opacity: .5; }
.sw-member-select {
  appearance: none;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 2px 3px;
  border: 0;
  border-radius: var(--sw-radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.sw-member[data-state="killed"] .sw-member-select { cursor: default; }
.sw-member-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.sw-member-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.sw-member-name { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sw-state-text { font-size: 10.5px; color: var(--sw-faint); white-space: nowrap; }
.sw-state-text[data-state="working"] { color: var(--sw-working); }
.sw-state-text[data-state="stopped"] { color: var(--sw-stopped); }
.sw-member-sub { display: flex; gap: 10px; font-size: 11px; color: var(--sw-muted); min-width: 0; overflow: hidden; }
.sw-meta-item { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sw-meta-item svg { flex-shrink: 0; opacity: .7; }
.sw-unread {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  font-size: 10px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  background: var(--sw-accent);
  color: var(--sw-accent-fg);
  flex-shrink: 0;
}
.sw-member-actions {
  display: flex;
  align-items: center;
  gap: 1px;
  flex-shrink: 0;
  opacity: 0;
  transform: translateX(4px);
  transition: opacity 120ms ease, transform 120ms var(--sw-ease);
}
.sw-member:hover .sw-member-actions,
.sw-member:focus-within .sw-member-actions,
.sw-member.is-selected .sw-member-actions { opacity: 1; transform: none; }
.sw-member:hover .sw-unread, .sw-member:focus-within .sw-unread { display: none; }
@media (hover: none) { .sw-member-actions { opacity: 1; transform: none; } }
.sw-roster > .sw-link-btn { align-self: flex-start; margin: 2px 4px 0; color: var(--sw-muted) !important; }

/* ---------------- Toolbar ---------------- */
.sw-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  flex-shrink: 0;
}
.sw-search {
  flex: 1;
  min-width: 80px;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 6px 0 8px;
  border-radius: var(--sw-radius-sm);
  background: var(--sw-surface);
  border: 1px solid transparent;
  color: var(--sw-muted);
  transition: border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
}
.sw-search:focus-within { border-color: var(--sw-accent); background: var(--sw-bg); box-shadow: 0 0 0 3px var(--sw-accent-soft); }
.sw-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--sw-fg);
  font: inherit;
  font-size: 12px;
}
.sw-search-clear {
  appearance: none;
  display: inline-flex;
  border: 0;
  padding: 2px;
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
  color: var(--sw-muted) !important;
}
.sw-search-clear:hover { background: var(--sw-hover); }
.sw-filter-chip, .sw-toggle {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border-radius: var(--sw-radius-sm);
  border: 1px solid var(--sw-border);
  background: transparent;
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  color: var(--sw-muted) !important;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.sw-filter-chip {
  padding-left: 4px;
  border-color: var(--sw-accent-line);
  background: var(--sw-accent-soft);
  color: var(--sw-accent) !important;
  animation: sw-in 140ms var(--sw-ease);
}
.sw-toggle:hover { background: var(--sw-hover); color: var(--sw-fg) !important; }
.sw-toggle[data-active="true"] { color: var(--sw-fg) !important; border-color: var(--sw-border-strong); }
.sw-feed-count { font-size: 10.5px; color: var(--sw-faint); font-variant-numeric: tabular-nums; white-space: nowrap; }

/* ---------------- Feed ---------------- */
.sw-feed-wrap { position: relative; flex: 1; min-height: 0; display: flex; }
.sw-feed {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* No overscroll-behavior: contain \u2014 when the board is laid out by an
     auto-height ancestor the feed itself has no scroll range, and contain
     on a scroll container with nothing to scroll would swallow the wheel
     gesture before it reaches the ancestor that can scroll (the reported
     "wheel does nothing, drag the right scrollbar works" bug). With the
     bounded height above the feed really scrolls, so chaining is moot. */
  padding: 2px 0 10px;
  scrollbar-width: thin;
}
.sw-feed-earlier { display: flex; justify-content: center; padding: 6px 0 2px; }
.sw-feed-empty {
  margin: 28px auto;
  max-width: 260px;
  text-align: center;
  font-size: 12px;
  color: var(--sw-muted);
}
.sw-post {
  display: flex;
  gap: 9px;
  padding: 6px 12px 2px;
  transition: background 120ms ease;
}
.sw-post.is-continued { padding-top: 1px; }
.sw-post:hover { background: var(--sw-surface); }
.sw-post-gutter { width: 26px; flex-shrink: 0; display: flex; justify-content: center; }
.sw-post-hover-time {
  font-size: 9.5px;
  color: var(--sw-faint);
  line-height: 19px;
  opacity: 0;
  font-variant-numeric: tabular-nums;
}
.sw-post:hover .sw-post-hover-time { opacity: 1; }
.sw-post-main { flex: 1; min-width: 0; }
.sw-post-head { display: flex; align-items: baseline; gap: 6px; min-width: 0; margin-bottom: 1px; }
.sw-post-author { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sw-post-author[data-role="coordinator"] { color: var(--sw-accent); }
.sw-post-author[data-role="user"] { color: var(--sw-waiting); }
.sw-post-time { font-size: 10.5px; color: var(--sw-faint); white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-post-seq {
  margin-left: auto;
  font-size: 10px;
  font-family: var(--sw-mono);
  color: var(--sw-faint);
  opacity: 0;
  transition: opacity 120ms ease;
}
.sw-post:hover .sw-post-seq { opacity: 1; }
.sw-post-body {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  font-size: 12.5px;
  line-height: 1.5;
}
.sw-post-brief {
  margin-top: 2px;
  padding: 7px 10px;
  border-radius: var(--sw-radius-sm);
  background: var(--sw-accent-soft);
  border-left: 2px solid var(--sw-accent);
}
.sw-post[data-role="user"] .sw-post-body:not(.sw-post-brief) {
  /* subtle emphasis for your own messages */
  color: var(--sw-fg);
}
.sw-mention {
  appearance: none;
  display: inline;
  border: 0;
  padding: 0 3px;
  margin: 0;
  border-radius: 4px;
  background: var(--sw-accent-soft);
  color: var(--sw-accent) !important;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.sw-mention:hover { background: color-mix(in srgb, var(--sw-accent) 22%, transparent); }
.sw-seq-ref {
  appearance: none;
  display: inline;
  border: 0;
  padding: 0 4px;
  margin: 0;
  border-radius: 4px;
  background: color-mix(in srgb, var(--sw-fg) 8%, transparent);
  color: var(--sw-muted) !important;
  font-family: var(--sw-mono);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}
.sw-seq-ref:hover {
  background: var(--sw-accent-soft);
  color: var(--sw-accent) !important;
}
.sw-post.is-flash,
.sw-event.is-flash {
  background: color-mix(in srgb, var(--sw-accent) 16%, transparent);
  transition: background 0.35s ease;
}
.sw-unread-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: .06em;
  text-transform: uppercase;
  color: var(--sw-accent);
}
.sw-unread-divider-line {
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--sw-accent) 45%, transparent);
}
.sw-unread-divider-label { flex-shrink: 0; }
.sw-hl {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, var(--sw-stopped)) 45%, transparent);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.sw-event {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  font-size: 11px;
  color: var(--sw-muted);
}
.sw-event-line { flex: 1; min-width: 12px; height: 1px; background: var(--sw-border); }
.sw-event-body {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  max-width: 82%;
  min-width: 0;
}
.sw-event-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sw-event:hover .sw-event-text { white-space: normal; }
.sw-event-tag {
  flex-shrink: 0;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
  color: var(--sw-faint);
}
.sw-event[data-kind="kill"] .sw-event-tag { color: var(--sw-danger); }
.sw-event[data-kind="model-switch"] .sw-event-tag { color: var(--sw-stopped); }
.sw-event-time { flex-shrink: 0; font-size: 10px; color: var(--sw-faint); }

.sw-jump {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px;
  border-radius: 12px;
  border: 0;
  background: var(--sw-accent);
  color: var(--sw-accent-fg) !important;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 14px -4px color-mix(in srgb, var(--sw-accent) 70%, transparent);
  animation: sw-pop 180ms var(--sw-ease);
}

/* ---------------- Composer ---------------- */
.sw-composer {
  position: relative;
  container-type: inline-size;
  padding: 6px 12px 12px;
  flex-shrink: 0;
  /* Soft fade instead of a hard rule: the feed dissolves into the composer. */
  background: linear-gradient(to bottom, transparent, var(--sw-bg) 14px);
  margin-top: -10px;
  padding-top: 16px;
  z-index: 1;
}
.sw-root[data-sw-variant="view"] .sw-composer {
  /* Line up with the host composer card below it. */
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, none);
  align-self: center;
}
.sw-composer-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 8px 6px 12px;
  border-radius: 14px;
  border: 1px solid var(--sw-border);
  background: var(--sw-elev);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, .06),
    0 6px 20px -12px rgba(0, 0, 0, .35);
  cursor: text;
  transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
}
.sw-composer-box:hover { border-color: var(--sw-border-strong); }
.sw-composer-box:focus-within {
  border-color: var(--sw-accent-line);
  box-shadow:
    0 0 0 3px var(--sw-accent-soft),
    0 8px 24px -12px color-mix(in srgb, var(--sw-accent) 45%, transparent);
}
.sw-composer-box.is-sending { opacity: .8; }
.sw-composer-input {
  width: 100%;
  min-height: 22px;
  max-height: 168px;
  padding: 0 4px 0 0;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--sw-fg);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  scrollbar-width: thin;
}
.sw-composer-input::placeholder, .sw-search input::placeholder, .sw-input::placeholder { color: var(--sw-faint); }
.sw-composer-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: -5px;
}
.sw-composer-tool {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sw-muted) !important;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.sw-composer-tool:hover { background: var(--sw-hover); color: var(--sw-accent) !important; }
.sw-composer-hint {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  color: var(--sw-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transition: opacity 140ms ease;
}
.sw-composer-box:focus-within .sw-composer-hint { opacity: 1; }
.sw-composer-hint kbd { padding: 0 3px; font-size: 10px; }
.sw-dot { margin: 0 3px; }
@container (max-width: 260px) { .sw-composer-hint { visibility: hidden; } }
.sw-send {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sw-accent);
  color: var(--sw-accent-fg) !important;
  cursor: pointer;
  box-shadow: 0 2px 8px -2px color-mix(in srgb, var(--sw-accent) 60%, transparent);
  transition: background 140ms ease, transform 80ms ease, box-shadow 140ms ease, color 140ms ease;
}
.sw-send svg { transform: translateX(-.5px); }
.sw-send:hover:not(:disabled) { background: color-mix(in srgb, var(--sw-accent) 88%, black); transform: translateY(-1px); }
.sw-send:active:not(:disabled) { transform: scale(.92); }
.sw-send:disabled { background: var(--sw-active); color: var(--sw-faint) !important; box-shadow: none; cursor: default; }
.sw-send-spinner {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, currentColor 35%, transparent);
  border-top-color: currentColor;
  animation: sw-spin .7s linear infinite;
}
.sw-mention-menu {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: calc(100% - 4px);
  z-index: 5;
  display: flex;
  flex-direction: column;
  padding: 4px;
  max-height: 220px;
  overflow-y: auto;
  border-radius: var(--sw-radius);
  border: 1px solid var(--sw-border);
  background: var(--sw-popover);
  box-shadow: 0 10px 30px -10px rgba(0, 0, 0, .35);
  animation: sw-in 120ms var(--sw-ease);
}
.sw-mention-item {
  appearance: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.sw-mention-item.is-active { background: var(--sw-accent-soft); }
.sw-mention-name { font-weight: 500; font-size: 12px; }
.sw-mention-role { margin-left: auto; font-size: 10.5px; color: var(--sw-faint); }

/* ---------------- Empty / loading ---------------- */
.sw-hero {
  margin: auto;
  max-width: 290px;
  padding: 28px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}
.sw-hero-icon { width: 48px; height: 48px; border-radius: 14px; }
.sw-hero-title { margin: 4px 0 0; font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.sw-hero-text { margin: 0 0 6px; font-size: 12px; color: var(--sw-muted); }
.sw-hero .sw-banner { margin: 6px 0 0; }

.sw-skeleton { display: flex; flex-direction: column; gap: 10px; padding: 14px 12px; }
.sw-skel {
  border-radius: 6px;
  background: linear-gradient(90deg, var(--sw-surface) 25%, var(--sw-hover) 50%, var(--sw-surface) 75%);
  background-size: 200% 100%;
  animation: sw-shimmer 1.2s linear infinite;
}
.sw-skel-title { height: 22px; width: 55%; }
.sw-skel-row { height: 34px; }
.sw-skel-block { height: 120px; }

/* ---------------- Motion ---------------- */
@keyframes sw-spin { to { transform: rotate(360deg); } }
@keyframes sw-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes sw-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@keyframes sw-ring { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }
@keyframes sw-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@keyframes sw-pop { from { opacity: 0; transform: translate(-50%, 6px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes sw-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) {
  .sw-root * { animation: none !important; transition: none !important; }
}
`;
function installSwarmStyles() {
  if (typeof document === "undefined") return () => void 0;
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = CSS_TEXT;
  return () => {
    const existing = document.getElementById(STYLE_ID);
    if (existing) existing.remove();
  };
}

// src/client/SwarmBoardTab.tsx
var import_react6 = require("react");

// src/client/api.ts
async function readJson(res) {
  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error(`Swarm host returned HTTP ${res.status}`);
  }
  if (!json.ok) throw new Error(json.error);
  return json.data;
}
async function fetchSwarmStatePayload(sessionId, options = {}) {
  const params = new URLSearchParams({ sessionId });
  if (options.includeModels) params.set("includeModels", "1");
  if (options.etag) params.set("etag", options.etag);
  if (options.since !== void 0 && options.known !== void 0) {
    params.set("since", String(options.since));
    params.set("known", String(options.known));
  }
  if (options.tail !== void 0) params.set("tail", String(options.tail));
  const res = await fetch(`/api/swarm.state?${params.toString()}`, {
    method: "GET",
    credentials: "same-origin",
    ...options.signal ? { signal: options.signal } : {}
  });
  return readJson(res);
}
async function fetchSwarmMessages(sessionId, options = {}) {
  const params = new URLSearchParams({ sessionId });
  if (options.beforeSeq !== void 0) params.set("beforeSeq", String(options.beforeSeq));
  if (options.fromSeq !== void 0) params.set("fromSeq", String(options.fromSeq));
  if (options.limit !== void 0) params.set("limit", String(options.limit));
  const res = await fetch(`/api/swarm.messages?${params.toString()}`, {
    method: "GET",
    credentials: "same-origin",
    ...options.signal ? { signal: options.signal } : {}
  });
  return readJson(res);
}
async function postSwarmAction(payload, signal) {
  const res = await fetch("/api/swarm.action", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    ...signal ? { signal } : {}
  });
  return readJson(res);
}

// src/client/AddWorkerSheet.tsx
var import_react = require("react");

// src/client/ui.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function Svg({ size = 14, className, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "svg",
    {
      className,
      width: size,
      height: size,
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.6,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
      children
    }
  );
}
var Icon = {
  Plus: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M8 3.5v9M3.5 8h9" }) }),
  Refresh: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M13 8a5 5 0 1 1-1.46-3.54" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M13 3v2.5h-2.5" })
  ] }),
  Send: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M14 2 7.2 8.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M14 2 9.6 14l-2.4-5.2L2 6.4z" })
  ] }),
  Search: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "7", cy: "7", r: "4.25" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "m10.2 10.2 3.3 3.3" })
  ] }),
  X: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "m4 4 8 8M12 4l-8 8" }) }),
  At: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "8", cy: "8", r: "2.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M10.5 8v1a1.75 1.75 0 0 0 3.5 0V8a6 6 0 1 0-2.4 4.8" })
  ] }),
  Play: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M5 3.5 12.5 8 5 12.5z" }) }),
  Stop: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", { x: "4.5", y: "4.5", width: "7", height: "7", rx: "1.2" }) }),
  Trash: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" }) }),
  Chevron: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "m4.5 6 3.5 3.5L11.5 6" }) }),
  ArrowDown: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M8 3v10M4 9l4 4 4-4" }) }),
  Cpu: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", { x: "4", y: "4", width: "8", height: "8", rx: "1.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M6.5 1.8v2.2M9.5 1.8v2.2M6.5 12v2.2M9.5 12v2.2M1.8 6.5H4M1.8 9.5H4M12 6.5h2.2M12 9.5h2.2" })
  ] }),
  Branch: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "4.5", cy: "3.5", r: "1.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "4.5", cy: "12.5", r: "1.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "11.5", cy: "5.5", r: "1.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M4.5 5v6M11.5 7c0 2.5-3 2.5-7 4" })
  ] }),
  Alert: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M8 2 14.5 13.5h-13z" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M8 6.5v3M8 11.6v.1" })
  ] }),
  Filter: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M2.5 3.5h11L9.2 8.6v3.9l-2.4 1V8.6z" }) }),
  Edit: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M11.2 2.8a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 3 13l.6-2.8z" }) }),
  Bolt: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Svg, { ...p, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M9 1.8 3.5 9h4.2L7 14.2 12.5 7H8.3z" }) }),
  Swarm: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "8", cy: "4", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "3.8", cy: "11.2", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "12.2", cy: "11.2", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M7 5.6 4.8 9.6M9 5.6l2.2 4M5.6 11.2h4.8" })
  ] })
};
var DEFAULT_REASONING_EFFORTS = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max"
];
function resolveEffortOptions(modelDisplay, models) {
  if (modelDisplay) {
    const matched = models.find((m) => m.display === modelDisplay);
    if (matched?.reasoningEfforts !== void 0) {
      return matched.reasoningEfforts;
    }
  }
  return DEFAULT_REASONING_EFFORTS;
}
function hashHue(name) {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = h * 31 + name.charCodeAt(i) >>> 0;
  return h % 360;
}
function memberHue(name, role) {
  if (role === "coordinator" || name === "coordinator") return 230;
  if (role === "user" || name === "user") return 152;
  if (role === "system" || name === "system") return -1;
  return hashHue(name);
}
function initials(name) {
  const parts = name.split(/[-_]+/).filter(Boolean);
  if (parts.length >= 2) {
    const a = parts[0][0] ?? "";
    const last = parts[parts.length - 1];
    const b = /^\d+$/.test(last) ? last.slice(0, 2) : last[0] ?? "";
    return (a + b).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
function Avatar(props) {
  const { name, role, state, size = 26 } = props;
  const hue = memberHue(name, role);
  const style = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.38),
    "--sw-hue": hue < 0 ? 0 : hue
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "sw-avatar", "data-neutral": hue < 0 ? "true" : void 0, style, children: [
    role === "user" || name === "user" ? "You" : initials(name),
    state && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "sw-status", "data-state": state })
  ] });
}
function formatClock(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
function formatFull(ts) {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "";
  }
}
function formatRelative(ts, now, nowLabel = "now") {
  const diff = Math.max(0, now - ts);
  if (diff < 45e3) return nowLabel;
  const min = Math.round(diff / 6e4);
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h`;
  return formatClock(ts);
}
var WORKER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
var RESERVED = /* @__PURE__ */ new Set(["all", "user", "system", "lead", "coordinator"]);
function workerNameError(name) {
  if (!name) return null;
  if (!WORKER_NAME_RE.test(name)) return "1\u201324 chars: a-z, 0-9, - or _, starting with a letter/digit";
  if (RESERVED.has(name) || name.startsWith("coordinator-")) return `"${name}" is reserved`;
  return null;
}
function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

// src/client/AddWorkerSheet.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var ISOLATED_CONTEXT_VALUE = "__isolated__";
var WORKSPACES = [
  { value: "inherit", labelKey: "add.wsInherit", hintKey: "add.wsInheritHint" },
  { value: "share", labelKey: "add.wsShare", hintKey: "add.wsShareHint" },
  { value: "branch", labelKey: "add.wsBranch", hintKey: "add.wsBranchHint" }
];
function AddWorkerSheet(props) {
  const { models, defaultModelDisplay, forkable, remainingSlots, busy, onSubmit, onClose, t = fallbackTranslate } = props;
  const [name, setName] = (0, import_react.useState)("");
  const [brief, setBrief] = (0, import_react.useState)("");
  const [workspace, setWorkspace] = (0, import_react.useState)("inherit");
  const [model, setModel] = (0, import_react.useState)("");
  const [reasoningEffort, setReasoningEffort] = (0, import_react.useState)("");
  const [contextMode, setContextMode] = (0, import_react.useState)("");
  const [readOnly, setReadOnly] = (0, import_react.useState)(false);
  const [copies, setCopies] = (0, import_react.useState)(1);
  const nameRef = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    nameRef.current?.focus();
  }, []);
  const effectiveModelDisplay = model || defaultModelDisplay;
  const effortOptions = (0, import_react.useMemo)(
    () => resolveEffortOptions(effectiveModelDisplay, models),
    [effectiveModelDisplay, models]
  );
  (0, import_react.useEffect)(() => {
    if (reasoningEffort && !effortOptions.includes(reasoningEffort)) {
      setReasoningEffort("");
    }
  }, [effortOptions, reasoningEffort]);
  const nameErr = workerNameError(copies > 1 ? `${name}-${copies}` : name);
  const tooMany = copies > remainingSlots;
  const valid = name.length > 0 && !nameErr && brief.trim().length > 0 && !tooMany && remainingSlots > 0;
  const submit = async () => {
    if (!valid || busy) return;
    const isolated = contextMode === ISOLATED_CONTEXT_VALUE;
    const forkTarget = !isolated && contextMode ? contextMode : void 0;
    const ok = await onSubmit({
      name,
      brief: brief.trim(),
      workspace: readOnly ? "inherit" : workspace,
      ...model ? { model } : {},
      ...reasoningEffort ? { reasoningEffort } : {},
      ...forkTarget ? { fork: forkTarget } : {},
      ...isolated ? { isolated: true } : {},
      ...readOnly ? { readOnly: true } : {},
      ...copies > 1 ? { n: copies } : {}
    });
    if (ok) onClose();
  };
  const wsEntry = WORKSPACES.find((w) => w.value === workspace);
  const wsHint = wsEntry ? t(wsEntry.hintKey) : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "form",
    {
      className: "sw-sheet",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "sw-add-worker-title",
      onSubmit: (e) => {
        e.preventDefault();
        void submit();
      },
      onKeyDown: (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void submit();
        }
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-sheet-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { id: "sw-add-worker-title", className: "sw-sheet-title", children: t("add.title") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-muted", children: t("add.slotsLeft", { count: remainingSlots }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sw-icon-btn", onClick: onClose, "aria-label": t("board.close"), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Icon.X, {}) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { flex: 1 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.name") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "input",
              {
                ref: nameRef,
                className: "sw-input",
                "data-invalid": nameErr ? "true" : void 0,
                placeholder: "api-dev",
                value: name,
                spellCheck: false,
                autoComplete: "off",
                onChange: (e) => {
                  setName(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                }
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { width: 64 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.copies") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "input",
              {
                className: "sw-input",
                type: "number",
                min: 1,
                max: Math.max(1, remainingSlots),
                value: copies,
                "data-invalid": tooMany ? "true" : void 0,
                onChange: (e) => {
                  setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)));
                }
              }
            )
          ] })
        ] }),
        (nameErr || tooMany || copies > 1) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: nameErr || tooMany ? "sw-field-error" : "sw-field-help", children: nameErr ?? (tooMany ? t("add.tooMany", { count: remainingSlots }) : t("add.copiesHint", { name: name || "name", count: copies })) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.workspace") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sw-segmented", role: "radiogroup", "aria-label": t("add.workspace"), children: WORKSPACES.map((w) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "button",
            {
              type: "button",
              role: "radio",
              "aria-checked": workspace === w.value,
              disabled: readOnly && w.value !== "inherit",
              className: "sw-segment",
              "data-active": workspace === w.value ? "true" : void 0,
              onClick: () => {
                setWorkspace(w.value);
              },
              children: t(w.labelKey)
            },
            w.value
          )) }),
          wsHint && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-field-help", children: wsHint })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { flex: 1, minWidth: 0 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.model") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sw-input", value: model, onChange: (e) => {
              setModel(e.target.value);
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: t("add.modelDefault") }),
              models.map((m) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: m.display, children: m.display }, m.display))
            ] })
          ] }),
          effortOptions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { width: 108, flexShrink: 0 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.effort") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sw-input", value: reasoningEffort, onChange: (e) => {
              setReasoningEffort(e.target.value);
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: t("add.effortDefault") }),
              effortOptions.map((level) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: level, children: formatEffortLabel(level, t) }, level))
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: t("add.context") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sw-input", value: contextMode, onChange: (e) => {
            setContextMode(e.target.value);
          }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: t("add.contextFresh") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: ISOLATED_CONTEXT_VALUE, children: t("add.contextIsolated") }),
            forkable.map((n) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: n, children: t("add.contextFork", { name: n }) }, n))
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-check", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "input",
              {
                type: "checkbox",
                checked: readOnly,
                onChange: (e) => {
                  const checked = e.target.checked;
                  setReadOnly(checked);
                  if (checked) setWorkspace("inherit");
                }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("add.readOnly") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-field-help", children: t("add.readOnlyHint") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sw-label", children: [
            t("add.brief"),
            " ",
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-muted", children: t("add.briefPublic") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "textarea",
            {
              className: "sw-input sw-textarea",
              placeholder: t("add.briefPlaceholder"),
              value: brief,
              onChange: (e) => {
                setBrief(e.target.value);
              }
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-sheet-foot", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sw-muted sw-small", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("kbd", { children: "\u2318 Enter" }),
            " ",
            t("add.spawnHint")
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sw-btn", onClick: onClose, children: t("add.cancel") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sw-btn sw-btn-primary", disabled: !valid || busy, children: busy ? t("add.spawning") : copies > 1 ? t("add.spawnMany", { count: copies }) : t("add.spawn") })
          ] })
        ] })
      ]
    }
  );
}

// src/client/BoardFeed.tsx
var import_react3 = __toESM(require("react"), 1);

// src/client/useSwarmState.ts
var import_react2 = require("react");
var POLL_ACTIVE_MS = 2500;
var POLL_INACTIVE_MS = 1e4;
var POLL_MAX_BACKOFF_MS = 2e4;
var COLD_TAIL = 200;
function signatureOf(view) {
  if (view.etag) return `e:${view.etag}:${view.posts.length}:${view.availableModels?.length ?? -1}`;
  const last = view.posts[view.posts.length - 1];
  const members = view.members.map((m) => `${m.name}|${m.state}|${m.phase ?? ""}|${m.modelLabel}|${m.reasoningEffort ?? ""}|${m.isolated ? 1 : 0}|${m.readOnly ? 1 : 0}|${m.unread ?? ""}|${m.postCount ?? ""}|${m.gitBranch ?? ""}`).join(",");
  return [
    view.active ? 1 : 0,
    view.durable === false ? 0 : 1,
    view.title,
    view.liveWorkers,
    view.maxLiveWorkers,
    view.stallWarning ?? "",
    view.posts.length,
    last?.seq ?? 0,
    view.postsOffset ?? 0,
    view.availableModels?.length ?? -1,
    members
  ].join("\xA7");
}
function appendUnique(base, extra) {
  if (extra.length === 0) return base;
  const lastSeq = base[base.length - 1]?.seq ?? -Infinity;
  const fresh = extra.filter((p) => p.seq > lastSeq);
  return fresh.length === 0 ? base : [...base, ...fresh];
}
function mergeView(prev, next) {
  const availableModels = next.availableModels ?? prev?.availableModels;
  if (!prev || prev.sessionId !== next.sessionId) {
    return { ...next, ...availableModels ? { availableModels } : {} };
  }
  let posts;
  let postsOffset = next.postsOffset ?? 0;
  if (next.delta) {
    posts = appendUnique(prev.posts, next.posts);
    postsOffset = prev.postsOffset ?? 0;
  } else {
    const first = next.posts[0];
    if (first && postsOffset > 0 && prev.posts.length > 0 && (prev.posts[0]?.seq ?? Infinity) < first.seq) {
      const prefix = prev.posts.filter((p) => p.seq < first.seq);
      posts = [...prefix, ...next.posts];
      postsOffset = Math.max(0, postsOffset - prefix.length);
    } else {
      posts = next.posts;
    }
  }
  return {
    ...next,
    posts,
    postsOffset,
    delta: false,
    ...availableModels ? { availableModels } : {}
  };
}
var EMPTY_SNAPSHOT = {
  view: null,
  error: null,
  loadingEarlier: false
};
var SwarmSessionEntry = class {
  constructor(sessionId) {
    this.sessionId = sessionId;
  }
  snapshot = EMPTY_SNAPSHOT;
  sig = "";
  failures = 0;
  inflight = null;
  abortController = null;
  timer;
  listeners = /* @__PURE__ */ new Set();
  retainers = /* @__PURE__ */ new Set();
  visibilityBound = false;
  modelsLoaded = false;
  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit() {
    for (const listener of this.listeners) listener();
  }
  setSnapshot(patch) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit();
  }
  isDocumentHidden() {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  }
  hasVisibleRetainer() {
    for (const r of this.retainers) {
      if (r.visible) return true;
    }
    return false;
  }
  onVisibilityChange = () => {
    if (!this.isDocumentHidden() && this.hasVisibleRetainer()) {
      void this.tick(false);
    } else {
      this.stopTimer();
    }
  };
  retain(visible) {
    const retainer = { visible };
    const wasActive = this.hasVisibleRetainer();
    this.retainers.add(retainer);
    if (!this.visibilityBound && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibilityChange);
      this.visibilityBound = true;
    }
    if (!wasActive && visible && !this.isDocumentHidden()) {
      void this.tick(!this.modelsLoaded);
    }
    return {
      setVisible: (nextVisible) => {
        if (retainer.visible === nextVisible) return;
        const prevAny = this.hasVisibleRetainer();
        retainer.visible = nextVisible;
        const nowAny = this.hasVisibleRetainer();
        if (!prevAny && nowAny && !this.isDocumentHidden()) {
          void this.tick(!this.modelsLoaded);
        } else if (prevAny && !nowAny) {
          this.stopTimer();
          this.abortInflight();
        }
      },
      release: () => {
        this.retainers.delete(retainer);
        if (!this.hasVisibleRetainer()) {
          this.stopTimer();
          this.abortInflight();
        }
        if (this.retainers.size === 0) {
          if (this.visibilityBound && typeof document !== "undefined") {
            document.removeEventListener("visibilitychange", this.onVisibilityChange);
            this.visibilityBound = false;
          }
          if (this.listeners.size === 0) {
            sessionEntries.delete(this.sessionId);
          }
        }
      }
    };
  }
  stopTimer() {
    if (this.timer !== void 0) {
      clearTimeout(this.timer);
      this.timer = void 0;
    }
  }
  abortInflight() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }
  schedule() {
    this.stopTimer();
    if (!this.hasVisibleRetainer() || this.isDocumentHidden()) return;
    const baseMs = this.snapshot.view?.active === false ? POLL_INACTIVE_MS : POLL_ACTIVE_MS;
    const delay = this.failures === 0 ? baseMs : Math.min(POLL_MAX_BACKOFF_MS, baseMs * 2 ** this.failures);
    this.timer = setTimeout(() => {
      void this.tick(false);
    }, delay);
  }
  async tick(includeModels) {
    this.stopTimer();
    if (!this.hasVisibleRetainer() || this.isDocumentHidden()) return;
    await this.refresh(includeModels);
    this.schedule();
  }
  commit(next) {
    const merged = mergeView(this.snapshot.view, next);
    if (merged.availableModels && merged.availableModels.length > 0) {
      this.modelsLoaded = true;
    }
    const sig = signatureOf(merged);
    if (sig === this.sig && this.snapshot.view) return;
    this.sig = sig;
    this.setSnapshot({ view: merged });
  }
  setError(err) {
    if (this.snapshot.error === err) return;
    this.setSnapshot({ error: err });
  }
  async refresh(includeModels = false) {
    if (this.inflight) {
      await this.inflight;
      if (!includeModels) return;
    }
    const controller = new AbortController();
    this.abortController = controller;
    const run = (async () => {
      try {
        const cur = this.snapshot.view?.sessionId === this.sessionId ? this.snapshot.view : null;
        const lastSeq = cur?.posts[cur.posts.length - 1]?.seq;
        const known = cur ? (cur.postsOffset ?? 0) + cur.posts.length : void 0;
        const payload = await fetchSwarmStatePayload(this.sessionId, {
          includeModels,
          ...cur?.etag && !includeModels ? { etag: cur.etag } : {},
          ...cur && cur.active && known !== void 0 ? { since: lastSeq ?? 0, known } : {},
          ...!cur ? { tail: COLD_TAIL } : {},
          signal: controller.signal
        });
        if (controller.signal.aborted) return;
        this.failures = 0;
        if (this.snapshot.error !== null) this.setSnapshot({ error: null });
        if ("unchanged" in payload) return;
        this.commit(payload);
      } catch (err) {
        if (controller.signal.aborted) return;
        this.failures += 1;
        this.setSnapshot({ error: err instanceof Error ? err.message : String(err) });
      }
    })();
    this.inflight = run;
    try {
      await run;
    } finally {
      if (this.inflight === run) this.inflight = null;
      if (this.abortController === controller) this.abortController = null;
    }
  }
  async ensureModels() {
    if (this.modelsLoaded && (this.snapshot.view?.availableModels?.length ?? 0) > 0) return;
    await this.refresh(true);
  }
  async loadEarlier() {
    const cur = this.snapshot.view;
    const first = cur?.posts[0];
    if (!cur || !first || (cur.postsOffset ?? 0) <= 0 || this.snapshot.loadingEarlier) return;
    this.setSnapshot({ loadingEarlier: true });
    try {
      const page = await fetchSwarmMessages(this.sessionId, { beforeSeq: first.seq, limit: 200 });
      const latest = this.snapshot.view;
      if (!latest || latest.sessionId !== cur.sessionId) return;
      const head = latest.posts[0]?.seq ?? Infinity;
      const older = page.posts.filter((p) => p.seq < head);
      const merged = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset };
      this.sig = signatureOf(merged);
      this.setSnapshot({ view: merged });
    } catch (err) {
      this.setSnapshot({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.setSnapshot({ loadingEarlier: false });
    }
  }
  async loadToSeq(targetSeq) {
    const cur = this.snapshot.view;
    if (!cur) return;
    if (cur.posts.some((p) => p.seq === targetSeq)) return;
    const first = cur.posts[0];
    if (!first || (cur.postsOffset ?? 0) <= 0 || targetSeq >= first.seq) return;
    this.setSnapshot({ loadingEarlier: true });
    try {
      const page = await fetchSwarmMessages(this.sessionId, { beforeSeq: first.seq, fromSeq: targetSeq, limit: 200 });
      const latest = this.snapshot.view;
      if (!latest || latest.sessionId !== cur.sessionId) return;
      const head = latest.posts[0]?.seq ?? Infinity;
      const older = page.posts.filter((p) => p.seq < head);
      const merged = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset };
      this.sig = signatureOf(merged);
      this.setSnapshot({ view: merged });
    } catch (err) {
      this.setSnapshot({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.setSnapshot({ loadingEarlier: false });
    }
  }
};
var sessionEntries = /* @__PURE__ */ new Map();
function getSessionEntry(sessionId) {
  let entry = sessionEntries.get(sessionId);
  if (!entry) {
    entry = new SwarmSessionEntry(sessionId);
    sessionEntries.set(sessionId, entry);
  }
  return entry;
}
function useSwarmState(sessionId, options = {}) {
  const enabled = options.enabled !== false;
  const entry = getSessionEntry(sessionId);
  const [refreshing, setRefreshing] = (0, import_react2.useState)(false);
  const retainerRef = (0, import_react2.useRef)(null);
  const snap = (0, import_react2.useSyncExternalStore)(
    (0, import_react2.useCallback)((cb) => entry.subscribe(cb), [entry]),
    () => entry.snapshot,
    () => EMPTY_SNAPSHOT
  );
  (0, import_react2.useEffect)(() => {
    const handle = entry.retain(enabled);
    retainerRef.current = handle;
    return () => {
      handle.release();
      if (retainerRef.current === handle) retainerRef.current = null;
    };
  }, [entry]);
  (0, import_react2.useEffect)(() => {
    retainerRef.current?.setVisible(enabled);
  }, [enabled]);
  const manualRefresh = (0, import_react2.useCallback)(async (includeModels = false) => {
    setRefreshing(true);
    try {
      await entry.refresh(includeModels);
    } finally {
      setRefreshing(false);
    }
  }, [entry]);
  const ensureModels = (0, import_react2.useCallback)(() => entry.ensureModels(), [entry]);
  const applyView = (0, import_react2.useCallback)((next) => {
    entry.commit(next);
  }, [entry]);
  const loadEarlier = (0, import_react2.useCallback)(() => entry.loadEarlier(), [entry]);
  const loadToSeq = (0, import_react2.useCallback)((seq) => entry.loadToSeq(seq), [entry]);
  const setError = (0, import_react2.useCallback)((err) => {
    entry.setError(err);
  }, [entry]);
  return {
    view: snap.view,
    error: snap.error,
    refreshing,
    loadingEarlier: snap.loadingEarlier,
    refresh: manualRefresh,
    ensureModels,
    applyView,
    loadEarlier,
    loadToSeq,
    setError
  };
}
function useNow(intervalMs = 3e4) {
  const [now, setNow] = (0, import_react2.useState)(() => Date.now());
  (0, import_react2.useEffect)(() => {
    let timer;
    const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
    const start = () => {
      if (timer !== void 0 || isHidden()) return;
      timer = setInterval(() => {
        setNow(Date.now());
      }, intervalMs);
    };
    const stop = () => {
      if (timer !== void 0) {
        clearInterval(timer);
        timer = void 0;
      }
    };
    const onVisibility = () => {
      if (isHidden()) {
        stop();
      } else {
        setNow(Date.now());
        start();
      }
    };
    start();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs]);
  return now;
}

// src/client/BoardFeed.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var GROUP_WINDOW_MS = 5 * 6e4;
var BOTTOM_THRESHOLD = 56;
var INLINE_TOKEN_RE = /(^|[\s(\[{,:;>])(@[a-z0-9][a-z0-9_-]{0,23}|#[1-9]\d{0,6})(?=$|[\s)\]}.,:;!?<])/gi;
var EVENT_KINDS = /* @__PURE__ */ new Set(["system", "model-switch", "kill"]);
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function highlight(text, query, keyBase) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, "gi"));
  return parts.map((p, i) => i % 2 === 1 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("mark", { className: "sw-hl", children: p }, `${keyBase}-${i}`) : p);
}
function renderContent(content, query, onMention, t, onSeq) {
  const nodes = [];
  let lastIndex = 0;
  let tokenIdx = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  let match;
  while ((match = INLINE_TOKEN_RE.exec(content)) !== null) {
    const prefix = match[1] ?? "";
    const token = match[2] ?? "";
    const tokenStart = match.index + prefix.length;
    if (tokenStart > lastIndex) {
      nodes.push(
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_react3.default.Fragment, { children: highlight(content.slice(lastIndex, tokenStart), query, `t-${tokenIdx}`) }, `t-${tokenIdx}`)
      );
    }
    if (token.startsWith("@")) {
      const name = token.slice(1).toLowerCase();
      nodes.push(
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: "sw-mention",
            onClick: () => {
              if (name !== "all") onMention(name);
            },
            title: name === "all" ? t("post.everyone") : t("post.filterBy", { name }),
            children: highlight(token, query, `m-${tokenIdx}`)
          },
          `m-${tokenIdx}`
        )
      );
    } else if (token.startsWith("#")) {
      const seq = Number.parseInt(token.slice(1), 10);
      nodes.push(
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: "sw-seq-ref",
            onClick: () => {
              onSeq?.(seq);
            },
            title: t("post.jumpToSeq", { seq }),
            children: highlight(token, query, `s-${tokenIdx}`)
          },
          `s-${tokenIdx}`
        )
      );
    }
    lastIndex = tokenStart + token.length;
    tokenIdx += 1;
  }
  if (lastIndex < content.length) {
    nodes.push(
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_react3.default.Fragment, { children: highlight(content.slice(lastIndex), query, `tail-${tokenIdx}`) }, `tail-${tokenIdx}`)
    );
  }
  return nodes.length > 0 ? nodes : highlight(content, query, "0");
}
var RelativeTime = (0, import_react3.memo)(function RelativeTime2({
  ts,
  t
}) {
  const now = useNow();
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_jsx_runtime3.Fragment, { children: formatRelative(ts, now, t("time.now")) });
});
var EVENT_LABEL_KEY = {
  system: "event.system",
  "model-switch": "event.modelSwitch",
  kill: "event.kill"
};
var PostItem = (0, import_react3.memo)(function PostItem2({ post, continued, flashed, query, onMention, onSeq, t }) {
  if (EVENT_KINDS.has(post.kind)) {
    const labelKey = EVENT_LABEL_KEY[post.kind];
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "div",
      {
        className: cx("sw-event", flashed && "is-flash"),
        "data-kind": post.kind,
        "data-seq": post.seq,
        title: `#${post.seq} \xB7 ${formatFull(post.timestamp)}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-line" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sw-event-body", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-tag", children: labelKey ? t(labelKey) : post.kind }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-text", children: renderContent(post.content, query, onMention, t, onSeq) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-time", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(RelativeTime, { ts: post.timestamp, t }) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-line" })
        ]
      }
    );
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
    "article",
    {
      className: cx("sw-post", continued && "is-continued", flashed && "is-flash"),
      "data-kind": post.kind,
      "data-role": post.authorRole,
      "data-seq": post.seq,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-post-gutter", children: continued ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-post-hover-time", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(RelativeTime, { ts: post.timestamp, t }) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Avatar, { name: post.author, role: post.authorRole, size: 26 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-post-main", children: [
          !continued && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "sw-post-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-post-author", "data-role": post.authorRole, children: post.authorRole === "user" ? t("post.you") : post.author }),
            post.kind === "brief" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-tag sw-tag-accent", children: t("post.brief") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("time", { className: "sw-post-time", dateTime: new Date(post.timestamp).toISOString(), title: formatFull(post.timestamp), children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(RelativeTime, { ts: post.timestamp, t }) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sw-post-seq", children: [
              "#",
              post.seq
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: cx("sw-post-body", post.kind === "brief" && "sw-post-brief"), children: renderContent(post.content, query, onMention, t, onSeq) })
        ] })
      ]
    }
  );
});
function BoardFeed(props) {
  const {
    posts,
    hasEarlier,
    loadingEarlier,
    onLoadEarlier,
    query,
    filterKey,
    onMentionClick,
    onSeqClick,
    highlightSeq,
    unreadAfterSeq,
    emptyHint,
    t = fallbackTranslate
  } = props;
  const scrollRef = (0, import_react3.useRef)(null);
  const atBottomRef = (0, import_react3.useRef)(true);
  const prevRef = (0, import_react3.useRef)({ len: 0, height: 0, key: "" });
  const [unseen, setUnseen] = (0, import_react3.useState)(0);
  const scrollToBottom = (0, import_react3.useCallback)((smooth) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    atBottomRef.current = true;
    setUnseen(0);
  }, []);
  const onScroll = (0, import_react3.useCallback)(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD;
    atBottomRef.current = atBottom;
    if (atBottom) setUnseen(0);
    if (el.scrollTop < 40 && hasEarlier && !loadingEarlier) onLoadEarlier();
  }, [hasEarlier, loadingEarlier, onLoadEarlier]);
  (0, import_react3.useLayoutEffect)(() => {
    const el = scrollRef.current;
    const prev = prevRef.current;
    const first = posts[0]?.seq;
    const last = posts[posts.length - 1]?.seq;
    if (!el) return;
    if (prev.key !== filterKey || prev.len === 0) {
      el.scrollTop = el.scrollHeight;
      atBottomRef.current = true;
      setUnseen(0);
      requestAnimationFrame(() => {
        if (atBottomRef.current) el.scrollTop = el.scrollHeight;
      });
    } else if (first !== void 0 && prev.first !== void 0 && first < prev.first && last === prev.last) {
      el.scrollTop += el.scrollHeight - prev.height;
    } else if (last !== void 0 && last !== prev.last) {
      const added = posts.filter((p) => p.seq > (prev.last ?? -1)).length;
      if (atBottomRef.current) {
        el.scrollTo({ top: el.scrollHeight, behavior: added > 8 ? "auto" : "smooth" });
      } else {
        setUnseen((n) => n + added);
      }
    }
    prevRef.current = { first, last, len: posts.length, height: el.scrollHeight, key: filterKey };
  }, [posts, filterKey]);
  (0, import_react3.useLayoutEffect)(() => {
    if (!highlightSeq || !scrollRef.current) return;
    const target = scrollRef.current.querySelector(`[data-seq="${highlightSeq}"]`);
    if (!target) return;
    atBottomRef.current = false;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightSeq, posts]);
  (0, import_react3.useLayoutEffect)(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (atBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);
  const showUnreadDividerSeq = unreadAfterSeq && unreadAfterSeq > 0 ? posts.find((p, i) => p.seq > unreadAfterSeq && (i === 0 || posts[i - 1].seq <= unreadAfterSeq))?.seq : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-feed-wrap", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-feed", ref: scrollRef, onScroll, role: "region", "aria-label": t("board.feed"), tabIndex: 0, children: [
      hasEarlier && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-feed-earlier", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sw-link-btn", disabled: loadingEarlier, onClick: onLoadEarlier, children: loadingEarlier ? t("board.loadingEarlier") : t("board.loadEarlier") }) }),
      posts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-feed-empty", children: emptyHint }) : posts.map((post, i) => {
        const prev = posts[i - 1];
        const showDivider = post.seq === showUnreadDividerSeq;
        const continued = !showDivider && !!prev && prev.author === post.author && prev.kind === "message" && post.kind === "message" && post.timestamp - prev.timestamp < GROUP_WINDOW_MS;
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_react3.default.Fragment, { children: [
          showDivider && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-unread-divider", role: "separator", "aria-label": t("board.unreadSeparator"), children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-line" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-label", children: t("board.new") }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-line" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            PostItem,
            {
              post,
              continued,
              flashed: highlightSeq === post.seq,
              query,
              onMention: onMentionClick,
              onSeq: onSeqClick,
              t
            }
          )
        ] }, post.id);
      })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true", children: unseen > 0 ? t("board.jumpNew", { count: unseen }) : "" }),
    unseen > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "sw-jump", onClick: () => {
      scrollToBottom(true);
    }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon.ArrowDown, { size: 12 }),
      t("board.jumpNew", { count: unseen })
    ] })
  ] });
}

// src/client/Composer.tsx
var import_react4 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
var MAX_HEIGHT = 168;
var DRAFT_DEBOUNCE_MS = 300;
var MENTION_LIST_ID = "sw-mention-list";
var MENTION_RE = /(^|\s)@([a-z0-9_-]{0,24})$/i;
function draftKey(sessionId) {
  return `dsh-swarm-draft:${sessionId}`;
}
function readDraft(sessionId) {
  try {
    return globalThis.sessionStorage?.getItem(draftKey(sessionId)) ?? "";
  } catch {
    return "";
  }
}
function writeDraft(sessionId, value) {
  try {
    if (value.trim()) globalThis.sessionStorage?.setItem(draftKey(sessionId), value);
    else globalThis.sessionStorage?.removeItem(draftKey(sessionId));
  } catch {
  }
}
var Composer = (0, import_react4.forwardRef)(function Composer2({ sessionId, members, onSend, t = fallbackTranslate }, ref) {
  const [draft, setDraft] = (0, import_react4.useState)(() => readDraft(sessionId));
  const [sending, setSending] = (0, import_react4.useState)(false);
  const [mentionQuery, setMentionQuery] = (0, import_react4.useState)(null);
  const [activeIdx, setActiveIdx] = (0, import_react4.useState)(0);
  const taRef = (0, import_react4.useRef)(null);
  const enterConsumedRef = (0, import_react4.useRef)(false);
  const blurTimerRef = (0, import_react4.useRef)(null);
  const draftLatestRef = (0, import_react4.useRef)({ sessionId, value: draft });
  draftLatestRef.current = { sessionId, value: draft };
  (0, import_react4.useEffect)(() => {
    setDraft(readDraft(sessionId));
  }, [sessionId]);
  (0, import_react4.useEffect)(() => {
    const timer = setTimeout(() => {
      writeDraft(sessionId, draft);
    }, DRAFT_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [sessionId, draft]);
  (0, import_react4.useEffect)(() => () => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    writeDraft(draftLatestRef.current.sessionId, draftLatestRef.current.value);
  }, []);
  (0, import_react4.useLayoutEffect)(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(MAX_HEIGHT, ta.scrollHeight)}px`;
  }, [draft]);
  const candidates = (0, import_react4.useMemo)(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const all = [{ name: "all", role: "all" }, ...members];
    return all.filter((m) => m.name.startsWith(q)).slice(0, 8);
  }, [mentionQuery, members]);
  const syncMention = (0, import_react4.useCallback)((value, caret) => {
    const m = MENTION_RE.exec(value.slice(0, caret));
    setMentionQuery(m ? m[2] ?? "" : null);
    setActiveIdx(0);
  }, []);
  const applyMention = (0, import_react4.useCallback)((name) => {
    const ta = taRef.current;
    const caret = ta?.selectionStart ?? draft.length;
    const before = draft.slice(0, caret);
    const after = draft.slice(caret);
    const m = MENTION_RE.exec(before);
    const start = m ? before.length - (m[2]?.length ?? 0) - 1 : caret;
    const insert = `@${name} `;
    const next = draft.slice(0, start) + insert + after.replace(/^\s+/, "");
    setDraft(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      const pos = start + insert.length;
      taRef.current?.focus();
      taRef.current?.setSelectionRange(pos, pos);
    });
  }, [draft]);
  (0, import_react4.useImperativeHandle)(ref, () => ({
    insertMention(name) {
      setDraft((prev) => {
        if (prev.includes(`@${name} `) || prev.endsWith(`@${name}`)) return prev;
        const prefix = prev.length === 0 || /\s$/.test(prev) ? prev : `${prev} `;
        return `${prefix}@${name} `;
      });
      requestAnimationFrame(() => {
        const ta = taRef.current;
        if (!ta) return;
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      });
    },
    focus() {
      taRef.current?.focus();
    }
  }), []);
  const send = (0, import_react4.useCallback)(async () => {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    setDraft("");
    writeDraft(sessionId, "");
    setMentionQuery(null);
    const ok = await onSend(content);
    setDraft((prev) => ok ? prev.trim() ? prev : "" : prev.trim() ? prev : content);
    setSending(false);
    taRef.current?.focus();
  }, [draft, sending, onSend, sessionId]);
  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    enterConsumedRef.current = false;
    if (candidates.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % candidates.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + candidates.length) % candidates.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        enterConsumedRef.current = e.key === "Enter";
        const pick = candidates[activeIdx] ?? candidates[0];
        if (pick) applyMention(pick.name);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enterConsumedRef.current = true;
      void send();
    }
  };
  const canSend = draft.trim().length > 0 && !sending;
  const mentionOpen = candidates.length > 0;
  const activeOptionId = mentionOpen && candidates[activeIdx] ? `sw-mention-opt-${candidates[activeIdx].name}` : void 0;
  const startMention = () => {
    const ta = taRef.current;
    const caret = ta?.selectionStart ?? draft.length;
    const before = draft.slice(0, caret);
    const lead = before.length === 0 || /\s$/.test(before) ? "@" : " @";
    const next = before + lead + draft.slice(caret);
    const pos = caret + lead.length;
    setDraft(next);
    setMentionQuery("");
    setActiveIdx(0);
    requestAnimationFrame(() => {
      taRef.current?.focus();
      taRef.current?.setSelectionRange(pos, pos);
    });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sw-composer", children: [
    mentionOpen && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { id: MENTION_LIST_ID, className: "sw-mention-menu", role: "listbox", children: candidates.map((c, i) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "button",
      {
        id: `sw-mention-opt-${c.name}`,
        type: "button",
        role: "option",
        "aria-selected": i === activeIdx,
        className: cx("sw-mention-item", i === activeIdx && "is-active"),
        onMouseDown: (e) => {
          e.preventDefault();
          applyMention(c.name);
        },
        onMouseEnter: () => {
          setActiveIdx(i);
        },
        children: [
          c.name === "all" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-avatar sw-avatar-all", style: { width: 18, height: 18 }, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon.At, { size: 11 }) }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Avatar, { name: c.name, role: c.role, size: 18 }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sw-mention-name", children: [
            "@",
            c.name
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-mention-role", children: c.name === "all" ? t("composer.everyone") : c.role })
        ]
      },
      c.name
    )) }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "div",
      {
        className: cx("sw-composer-box", sending && "is-sending"),
        onMouseDown: (e) => {
          if (e.target === e.currentTarget || e.target.classList.contains("sw-composer-bar")) {
            e.preventDefault();
            taRef.current?.focus();
          }
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "textarea",
            {
              ref: taRef,
              className: "sw-composer-input",
              rows: 1,
              placeholder: t("composer.placeholder"),
              "aria-label": t("composer.inputLabel"),
              role: "combobox",
              "aria-autocomplete": "list",
              "aria-expanded": mentionOpen,
              "aria-controls": mentionOpen ? MENTION_LIST_ID : void 0,
              "aria-activedescendant": activeOptionId,
              value: draft,
              onChange: (e) => {
                const inputType = e.nativeEvent.inputType;
                if (enterConsumedRef.current && (inputType === "insertLineBreak" || inputType === "insertParagraph")) {
                  enterConsumedRef.current = false;
                  return;
                }
                if (sending && !e.target.value.trim()) return;
                setDraft(e.target.value);
                syncMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
              },
              onClick: (e) => {
                syncMention(e.currentTarget.value, e.currentTarget.selectionStart ?? 0);
              },
              onFocus: () => {
                if (blurTimerRef.current) {
                  clearTimeout(blurTimerRef.current);
                  blurTimerRef.current = null;
                }
              },
              onBlur: () => {
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                blurTimerRef.current = setTimeout(() => {
                  blurTimerRef.current = null;
                  setMentionQuery(null);
                }, 120);
              },
              onKeyDown
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "sw-composer-bar", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "button",
              {
                type: "button",
                className: "sw-composer-tool",
                title: t("composer.mentionBtn"),
                "aria-label": t("composer.mentionBtn"),
                onMouseDown: (e) => {
                  e.preventDefault();
                },
                onClick: startMention,
                children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon.At, { size: 14 })
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sw-composer-hint", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("kbd", { children: "\u21B5" }),
              " ",
              t("composer.hintSend"),
              " ",
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-dot", children: "\xB7" }),
              " ",
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("kbd", { children: "\u21E7\u21B5" }),
              " ",
              t("composer.hintNewline")
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "button",
              {
                type: "button",
                className: "sw-send",
                disabled: !canSend,
                onClick: () => {
                  void send();
                },
                title: t("composer.sendTitle"),
                "aria-label": t("composer.send"),
                children: sending ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-send-spinner" }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon.Send, { size: 13 })
              }
            )
          ] })
        ]
      }
    )
  ] });
});

// src/client/MemberRoster.tsx
var import_react5 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
var STATE_ORDER = { working: 0, waiting: 1, stopped: 2, killed: 3 };
var STATE_LOCALE_KEY = {
  working: "state.working",
  waiting: "state.waiting",
  stopped: "state.stopped",
  killed: "state.killed"
};
function shortModel(label) {
  const tail = label.split("/").pop() ?? label;
  return tail.length > 22 ? `${tail.slice(0, 21)}\u2026` : tail;
}
function workspaceLabel(m) {
  if (m.workspaceMode === "share") return m.gitBranch ? m.gitBranch.split("/").pop() ?? "worktree" : "worktree";
  if (m.workspaceMode === "branch") return "clone";
  return "shared";
}
var MemberRow = (0, import_react5.memo)(function MemberRow2(props) {
  const { member: m, models, selected, pending, onFilter, onMention, onModel, onEffort, onResume, onKill, onInterrupt, t } = props;
  const [confirmKill, setConfirmKill] = (0, import_react5.useState)(false);
  const killed = m.state === "killed";
  const failed = !killed && m.phase === "failed";
  const done = !killed && !failed && m.doneSeq !== void 0 && m.state !== "working";
  const canResume = !killed && m.role === "worker" && (m.state === "stopped" || failed);
  const unread = typeof m.unread === "number" ? m.unread : 0;
  const effort = m.reasoningEffort ?? m.model?.reasoningEffort;
  const effortOptions = resolveEffortOptions(m.modelLabel, models);
  (0, import_react5.useEffect)(() => {
    if (!confirmKill) return;
    const tmr = setTimeout(() => {
      setConfirmKill(false);
    }, 3e3);
    return () => {
      clearTimeout(tmr);
    };
  }, [confirmKill]);
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
    "div",
    {
      role: "listitem",
      className: cx("sw-member", selected && "is-selected", pending && "is-pending"),
      "data-state": m.state,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
          "button",
          {
            type: "button",
            className: "sw-member-select",
            "aria-pressed": selected,
            title: selected ? t("roster.filterAll") : t("roster.filterMember", { name: m.name }),
            onClick: () => {
              onFilter(selected ? null : m.name);
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Avatar, { name: m.name, role: m.role, state: m.state, size: 28 }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-meta", children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-line", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-member-name", children: m.name }),
                  m.role === "coordinator" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-accent", children: t("roster.lead") }),
                  m.isolated && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag", title: t("roster.isolatedTitle"), children: t("roster.isolated") }),
                  m.readOnly && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag", title: t("roster.readOnlyTitle"), children: t("roster.readOnly") }),
                  failed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-danger", title: m.lastError ?? m.lastStopReason ?? t("roster.failed"), children: t("roster.failed") }),
                  done && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-ok", title: t("roster.doneTitle", { seq: m.doneSeq }), children: t("roster.done") }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-state-text", "data-state": m.state, children: t(STATE_LOCALE_KEY[m.state]) })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-sub", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "sw-meta-item", title: m.modelLabel, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Cpu, { size: 11 }),
                    shortModel(m.modelLabel)
                  ] }),
                  effort && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "sw-meta-item", title: t("roster.effortTitle", { effort: formatEffortLabel(effort, t) }), children: [
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Bolt, { size: 11 }),
                    formatEffortLabel(effort, t)
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "sw-meta-item", title: m.workspacePath ?? m.workspaceMode, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Branch, { size: 11 }),
                    workspaceLabel(m)
                  ] })
                ] })
              ] })
            ]
          }
        ),
        unread > 0 && !killed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-unread", title: t("roster.unreadTitle", { count: unread }), children: unread > 99 ? "99+" : unread }),
        !killed && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-icon-btn",
              title: t("roster.mention", { name: m.name }),
              "aria-label": t("roster.mention", { name: m.name }),
              onClick: () => {
                onMention(m.name);
              },
              children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.At, {})
            }
          ),
          models.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
            "label",
            {
              className: cx("sw-icon-btn sw-select-btn", m.state === "working" && "is-disabled"),
              title: m.state === "working" ? t("roster.modelWorking") : t("roster.modelSwitch"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Cpu, {}),
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
                  "select",
                  {
                    value: m.modelLabel,
                    disabled: pending || m.state === "working",
                    onChange: (e) => {
                      onModel(m, e.target.value);
                    },
                    "aria-label": t("roster.modelFor", { name: m.name }),
                    children: [
                      !models.some((o) => o.display === m.modelLabel) && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: m.modelLabel, children: m.modelLabel }),
                      models.map((o) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: o.display, children: o.display }, o.display))
                    ]
                  }
                )
              ]
            }
          ),
          effortOptions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
            "label",
            {
              className: cx("sw-icon-btn sw-select-btn", m.state === "working" && "is-disabled"),
              title: m.state === "working" ? t("roster.effortWorking") : t("roster.effortSwitch"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Bolt, {}),
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
                  "select",
                  {
                    value: effort ?? "default",
                    disabled: pending || m.state === "working",
                    onChange: (e) => {
                      onEffort(m, e.target.value);
                    },
                    "aria-label": t("roster.effortFor", { name: m.name }),
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: "default", children: t("effort.default") }),
                      effort && !effortOptions.includes(effort) && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: effort, children: formatEffortLabel(effort, t) }),
                      effortOptions.map((level) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: level, children: formatEffortLabel(level, t) }, level))
                    ]
                  }
                )
              ]
            }
          ),
          canResume && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-icon-btn",
              title: failed ? t("roster.resumeFailed", { name: m.name, detail: m.lastError ?? m.lastStopReason ?? t("roster.failed") }) : t("roster.resumeStopped", { name: m.name }),
              "aria-label": t("roster.resumeStopped", { name: m.name }),
              disabled: pending,
              onClick: () => {
                onResume(m.name);
              },
              children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Play, {})
            }
          ),
          m.state === "working" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-icon-btn",
              title: t("roster.stopTurn"),
              "aria-label": t("roster.stopTurn"),
              disabled: pending,
              onClick: () => {
                onInterrupt(m.name);
              },
              children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Stop, {})
            }
          ),
          m.role === "worker" && (confirmKill ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-btn sw-btn-danger sw-btn-xs",
              disabled: pending,
              onClick: () => {
                setConfirmKill(false);
                onKill(m.name);
              },
              children: t("roster.killConfirm")
            }
          ) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-icon-btn sw-icon-danger",
              title: t("roster.killTitle"),
              "aria-label": t("roster.killTitle"),
              disabled: pending,
              onClick: () => {
                setConfirmKill(true);
              },
              children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Trash, {})
            }
          ))
        ] })
      ]
    }
  );
});
function MemberRoster(props) {
  const { members, collapsed, onToggleCollapsed, filter, pending, t = fallbackTranslate } = props;
  const [showKilled, setShowKilled] = (0, import_react5.useState)(false);
  const live = members.filter((m) => m.state !== "killed");
  const killed = members.filter((m) => m.state === "killed");
  const doneCount = live.filter((m) => m.role === "worker" && m.doneSeq !== void 0 && m.state !== "working").length;
  const sorted = [...live].sort((a, b) => {
    if (a.role !== b.role) return a.role === "coordinator" ? -1 : 1;
    return (STATE_ORDER[a.state] ?? 9) - (STATE_ORDER[b.state] ?? 9) || a.name.localeCompare(b.name);
  });
  const shown = showKilled ? [...sorted, ...killed] : sorted;
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("section", { className: "sw-section", "data-collapsed": collapsed ? "true" : void 0, children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("button", { type: "button", className: "sw-section-head", onClick: onToggleCollapsed, "aria-expanded": !collapsed, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Chevron, { className: "sw-chevron", size: 12 }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: t("roster.members") }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-count", children: live.length }),
      collapsed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-avatar-stack", children: sorted.slice(0, 6).map((m) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Avatar, { name: m.name, role: m.role, state: m.state, size: 18 }, m.name)) })
    ] }),
    !collapsed && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-roster", role: "list", "aria-label": t("roster.members"), children: [
      shown.map((m) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
        MemberRow,
        {
          member: m,
          models: props.models,
          selected: filter === m.name,
          pending: pending.has(m.name),
          onFilter: props.onFilter,
          onMention: props.onMention,
          onModel: props.onModel,
          onEffort: props.onEffort,
          onResume: props.onResume,
          onKill: props.onKill,
          onInterrupt: props.onInterrupt,
          t
        },
        m.name
      )),
      (killed.length > 0 || doneCount > 0) && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-roster-foot", children: [
        doneCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          "button",
          {
            type: "button",
            className: "sw-link-btn",
            disabled: pending.has("prune-done"),
            title: t("roster.pruneDoneTitle"),
            onClick: props.onPruneDone,
            children: t("roster.pruneDone", { count: doneCount })
          }
        ),
        killed.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("button", { type: "button", className: "sw-link-btn", onClick: () => {
          setShowKilled((v) => !v);
        }, children: showKilled ? t("roster.hideKilled", { count: killed.length }) : t("roster.showKilled", { count: killed.length }) })
      ] })
    ] })
  ] });
}

// src/client/SwarmBoardTab.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
var UI_PREFS_KEY = "dsh-swarm-ui-prefs";
function readPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(UI_PREFS_KEY);
    if (raw) return { rosterCollapsed: false, showEvents: true, ...JSON.parse(raw) };
  } catch {
  }
  return { rosterCollapsed: false, showEvents: true };
}
function writePrefs(p) {
  try {
    globalThis.localStorage?.setItem(UI_PREFS_KEY, JSON.stringify(p));
  } catch {
  }
}
function formatShortcutKeys(keys) {
  if (!keys) return void 0;
  if (typeof keys === "string") return keys;
  return keys.length > 0 ? keys.join("") : void 0;
}
function StatusSummary({ members, t }) {
  const counts = { working: 0, waiting: 0, stopped: 0, failed: 0 };
  for (const m of members) {
    if (m.phase === "failed") counts.failed += 1;
    else if (m.state === "working") counts.working += 1;
    else if (m.state === "waiting") counts.waiting += 1;
    else if (m.state === "stopped") counts.stopped += 1;
  }
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary", children: [
    counts.working > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "working", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      t("summary.working", { count: counts.working })
    ] }),
    counts.waiting > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "waiting", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      t("summary.idle", { count: counts.waiting })
    ] }),
    counts.stopped > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "stopped", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      t("summary.stopped", { count: counts.stopped })
    ] }),
    counts.failed > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "failed", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      t("summary.failed", { count: counts.failed })
    ] }),
    counts.working + counts.waiting + counts.stopped + counts.failed === 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-muted", children: t("summary.empty") })
  ] });
}
function CapacityMeter({ used, max, t }) {
  const pct = max > 0 ? Math.min(1, used / max) : 0;
  const r = 7;
  const c = 2 * Math.PI * r;
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-capacity", title: t("capacity.title", { used, max }), "data-full": pct >= 1 ? "true" : void 0, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("svg", { width: "18", height: "18", viewBox: "0 0 18 18", "aria-hidden": "true", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("circle", { cx: "9", cy: "9", r, className: "sw-capacity-track" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "circle",
        {
          cx: "9",
          cy: "9",
          r,
          className: "sw-capacity-fill",
          strokeDasharray: `${c * pct} ${c}`,
          transform: "rotate(-90 9 9)"
        }
      )
    ] }),
    used,
    "/",
    max
  ] });
}
function EditableTitle({
  title,
  onRename,
  t
}) {
  const [editing, setEditing] = (0, import_react6.useState)(false);
  const [value, setValue] = (0, import_react6.useState)(title);
  (0, import_react6.useEffect)(() => {
    if (!editing) setValue(title);
  }, [title, editing]);
  if (!editing) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-title-wrap", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "h3",
        {
          className: "sw-title",
          tabIndex: 0,
          title: t("title.renameHint", { title }),
          onDoubleClick: () => {
            setEditing(true);
          },
          onKeyDown: (e) => {
            if (e.key === "Enter" || e.key === "F2") {
              e.preventDefault();
              setEditing(true);
            }
          },
          children: title
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: "sw-icon-btn sw-title-edit",
          title: t("title.renameLabel"),
          "aria-label": t("title.renameLabel"),
          onClick: () => {
            setEditing(true);
          },
          children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Edit, { size: 11 })
        }
      )
    ] });
  }
  const commit = () => {
    setEditing(false);
    const next = value.trim();
    if (next && next !== title) onRename(next);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
    "input",
    {
      className: "sw-title-input",
      "aria-label": t("title.inputLabel"),
      autoFocus: true,
      value,
      onChange: (e) => {
        setValue(e.target.value);
      },
      onBlur: commit,
      onKeyDown: (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setEditing(false);
        }
      }
    }
  );
}
function SwarmBoardTab({
  sessionId,
  variant = "pane",
  visible = true,
  refreshShortcut,
  bindCommands,
  t = fallbackTranslate
}) {
  const {
    view,
    error,
    refreshing,
    loadingEarlier,
    refresh,
    ensureModels,
    applyView,
    loadEarlier,
    loadToSeq,
    setError
  } = useSwarmState(sessionId, { enabled: visible });
  const [pending, setPending] = (0, import_react6.useState)(() => /* @__PURE__ */ new Set());
  const [showAdd, setShowAdd] = (0, import_react6.useState)(false);
  const [filterMember, setFilterMember] = (0, import_react6.useState)(null);
  const [search, setSearch] = (0, import_react6.useState)("");
  const [highlightSeq, setHighlightSeq] = (0, import_react6.useState)(null);
  const [prefs, setPrefs] = (0, import_react6.useState)(readPrefs);
  const deferredSearch = (0, import_react6.useDeferredValue)(search.trim());
  const composerRef = (0, import_react6.useRef)(null);
  const searchRef = (0, import_react6.useRef)(null);
  const flashTimerRef = (0, import_react6.useRef)(null);
  (0, import_react6.useEffect)(() => () => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
  }, []);
  (0, import_react6.useEffect)(() => {
    if (!bindCommands) return void 0;
    return bindCommands({ refresh: () => {
      void refresh(false);
    } });
  }, [bindCommands, refresh]);
  (0, import_react6.useEffect)(() => {
    if (showAdd) void ensureModels();
  }, [showAdd, ensureModels]);
  const updatePrefs = (0, import_react6.useCallback)((patch) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writePrefs(next);
      return next;
    });
  }, []);
  const runAction = (0, import_react6.useCallback)(async (key, fn) => {
    setPending((prev) => new Set(prev).add(key));
    setError(null);
    try {
      applyView(await fn());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }, [applyView, setError]);
  const members = view?.members ?? [];
  const activeMembers = (0, import_react6.useMemo)(() => members.filter((m) => m.state !== "killed"), [members]);
  const models = view?.availableModels ?? [];
  const visiblePosts = (0, import_react6.useMemo)(() => {
    let posts = view?.posts ?? [];
    if (!prefs.showEvents) posts = posts.filter((p) => p.kind === "message" || p.kind === "brief");
    if (filterMember) posts = posts.filter((p) => p.author === filterMember || p.mentions.includes(filterMember));
    if (deferredSearch) {
      const q = deferredSearch.toLowerCase();
      posts = posts.filter((p) => p.content.toLowerCase().includes(q) || p.author.toLowerCase().includes(q));
    }
    return posts;
  }, [view?.posts, filterMember, deferredSearch, prefs.showEvents]);
  const rootRef = (0, import_react6.useRef)(null);
  const keyStateRef = (0, import_react6.useRef)({ search, filterMember, showAdd });
  keyStateRef.current = { search, filterMember, showAdd };
  const rootProps = {
    className: "sw-root",
    ref: rootRef,
    "data-sw-variant": variant,
    // Host contract (ui-conversation ConversationRoot.module.css): a View carrying this marker owns
    // its scrollers. The shell's scroll body stops scrolling, the view area gets a bounded height,
    // width-resize strips are removed and the host composer floats over the view's bottom band.
    ...variant === "view" ? { "data-conversation-composer-overlay": "" } : {}
  };
  (0, import_react6.useEffect)(() => {
    const el = rootRef.current;
    if (!el) return;
    const onKey = (e) => {
      const target = e.target;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape" && !keyStateRef.current.showAdd) {
        if (target === searchRef.current && keyStateRef.current.search) {
          setSearch("");
          return;
        }
        if (keyStateRef.current.filterMember) setFilterMember(null);
      }
    };
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("keydown", onKey);
    };
  }, []);
  const handleMention = (0, import_react6.useCallback)((name) => {
    composerRef.current?.insertMention(name);
  }, []);
  const handleFilter = (0, import_react6.useCallback)((name) => {
    setFilterMember(name);
  }, []);
  const handleSeqClick = (0, import_react6.useCallback)((seq) => {
    const inVisible = visiblePosts.some((p) => p.seq === seq);
    if (!inVisible) {
      if (filterMember) setFilterMember(null);
      if (search) setSearch("");
      if (!prefs.showEvents) updatePrefs({ showEvents: true });
    }
    void loadToSeq(seq).then(() => {
      setHighlightSeq(seq);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setHighlightSeq(null);
      }, 1800);
    });
  }, [visiblePosts, filterMember, search, prefs.showEvents, updatePrefs, loadToSeq]);
  const handleResume = (0, import_react6.useCallback)((name) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: "resume", name }));
  }, [runAction, sessionId]);
  const handleKill = (0, import_react6.useCallback)((name) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: "kill", name, force: true }));
  }, [runAction, sessionId]);
  const handlePruneDone = (0, import_react6.useCallback)(() => {
    void runAction("prune-done", () => postSwarmAction({ sessionId, action: "kill", filter: "done" }));
  }, [runAction, sessionId]);
  const handleInterrupt = (0, import_react6.useCallback)((name) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: "interrupt", name }));
  }, [runAction, sessionId]);
  const handleModel = (0, import_react6.useCallback)((member, model) => {
    if (!model || model === member.modelLabel) return;
    void runAction(member.name, () => postSwarmAction({
      sessionId,
      action: "model",
      name: member.name,
      model,
      reason: "Switched from Swarm Board UI"
    }));
  }, [runAction, sessionId]);
  const handleEffort = (0, import_react6.useCallback)((member, effort) => {
    const current = member.reasoningEffort ?? member.model?.reasoningEffort ?? "default";
    if (!effort || effort === current) return;
    void runAction(member.name, () => postSwarmAction({
      sessionId,
      action: "model",
      name: member.name,
      reasoningEffort: effort,
      reason: "Switched thinking effort from Swarm Board UI"
    }));
  }, [runAction, sessionId]);
  const handleSend = (0, import_react6.useCallback)(
    (content) => runAction("post", () => postSwarmAction({ sessionId, action: "post", content })),
    [runAction, sessionId]
  );
  const handleAdd = (0, import_react6.useCallback)(
    (req) => runAction("add", () => postSwarmAction({ sessionId, action: "add", ...req })),
    [runAction, sessionId]
  );
  const handleRename = (0, import_react6.useCallback)((title) => {
    void runAction("title", () => postSwarmAction({ sessionId, action: "title", title }));
  }, [runAction, sessionId]);
  const composerMembers = (0, import_react6.useMemo)(
    () => activeMembers.map((m) => ({ name: m.name, role: m.role })),
    [activeMembers]
  );
  const refreshKeysLabel = formatShortcutKeys(refreshShortcut?.keys);
  const refreshTitle = refreshKeysLabel ? t("board.refreshWithKey", { keys: refreshKeysLabel }) : t("board.refresh");
  if (!view) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { ...rootProps, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-skeleton", role: "status", "aria-busy": "true", "aria-label": t("board.loading"), children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-title" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-row" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-row" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-block" }),
      error && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: error }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-btn sw-btn-xs", onClick: () => {
          void refresh(false);
        }, children: t("board.retry") })
      ] })
    ] }) });
  }
  if (!view.active) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { ...rootProps, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-hero", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-hero-icon", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Swarm, { size: 26 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "sw-hero-title", children: t("board.heroTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "sw-hero-text", children: t("board.heroDesc") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: "sw-btn sw-btn-primary sw-btn-lg",
          disabled: pending.has("enable"),
          onClick: () => {
            void runAction("enable", () => postSwarmAction({ sessionId, action: "enable" }));
          },
          children: pending.has("enable") ? t("board.starting") : t("board.start")
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-muted sw-small", children: t("board.heroHint") }),
      error && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-error", role: "alert", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: error }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-btn sw-btn-xs", onClick: () => {
          void refresh(false);
        }, children: t("board.retry") })
      ] })
    ] }) });
  }
  const remainingSlots = Math.max(0, view.maxLiveWorkers - view.liveWorkers);
  const filterKey = `${filterMember ?? ""}|${deferredSearch}|${prefs.showEvents ? 1 : 0}`;
  const filtering = !!filterMember || !!deferredSearch;
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { ...rootProps, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("header", { className: "sw-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-header-icon", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Swarm, { size: 16 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-header-main", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(EditableTitle, { title: view.title, onRename: handleRename, t }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(StatusSummary, { members: activeMembers, t })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(CapacityMeter, { used: view.liveWorkers, max: view.maxLiveWorkers, t }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: cx("sw-icon-btn", refreshing && "is-spinning"),
          title: refreshTitle,
          "aria-label": t("board.refresh"),
          "aria-keyshortcuts": refreshShortcut?.aria,
          onClick: () => {
            void refresh(models.length === 0);
          },
          children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Refresh, {})
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: "sw-icon-btn sw-add-btn",
          disabled: remainingSlots === 0 && !showAdd,
          title: showAdd ? t("board.close") : remainingSlots === 0 ? t("board.addWorkerFull") : t("board.addWorker"),
          "aria-label": t("board.addWorker"),
          onClick: () => {
            setShowAdd((v) => !v);
          },
          "aria-expanded": showAdd,
          children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Plus, { size: 14 })
        }
      )
    ] }),
    error && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: error }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-btn sw-btn-xs", onClick: () => {
        void refresh(false);
      }, children: t("board.retry") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-icon-btn", "aria-label": t("board.dismiss"), onClick: () => {
        setError(null);
      }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 12 }) })
    ] }),
    view.durable === false && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-warn", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: t("board.storageWarning") })
    ] }),
    view.stallWarning && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-warn", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: view.stallWarning }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-btn sw-btn-xs", onClick: () => {
        handleMention("coordinator");
      }, children: t("board.nudgeLead") })
    ] }),
    showAdd && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
      "div",
      {
        className: "sw-overlay",
        onMouseDown: (e) => {
          if (e.target === e.currentTarget) setShowAdd(false);
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          AddWorkerSheet,
          {
            models,
            defaultModelDisplay: members.find((m) => m.role === "coordinator")?.modelLabel,
            forkable: members.map((m) => m.name),
            remainingSlots,
            busy: pending.has("add"),
            onSubmit: handleAdd,
            onClose: () => {
              setShowAdd(false);
            },
            t
          }
        )
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
      MemberRoster,
      {
        members,
        models,
        filter: filterMember,
        pending,
        collapsed: prefs.rosterCollapsed,
        onToggleCollapsed: () => {
          updatePrefs({ rosterCollapsed: !prefs.rosterCollapsed });
        },
        onFilter: handleFilter,
        onMention: handleMention,
        onModel: handleModel,
        onEffort: handleEffort,
        onResume: handleResume,
        onKill: handleKill,
        onPruneDone: handlePruneDone,
        onInterrupt: handleInterrupt,
        t
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("label", { className: "sw-search", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Search, { size: 13 }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "input",
          {
            ref: searchRef,
            placeholder: t("board.search"),
            "aria-label": t("board.search"),
            value: search,
            onChange: (e) => {
              setSearch(e.target.value);
            },
            spellCheck: false
          }
        ),
        search ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-search-clear", "aria-label": t("board.clearSearch"), onClick: () => {
          setSearch("");
        }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 11 }) }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("kbd", { className: "sw-search-kbd", children: "/" })
      ] }),
      filterMember && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("button", { type: "button", className: "sw-filter-chip", onClick: () => {
        setFilterMember(null);
      }, title: t("board.clearFilter"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Avatar, { name: filterMember, size: 14 }),
        filterMember,
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 10 })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
        "button",
        {
          type: "button",
          className: "sw-toggle",
          "aria-pressed": prefs.showEvents,
          "data-active": prefs.showEvents ? "true" : void 0,
          title: prefs.showEvents ? t("board.hideEvents") : t("board.showEvents"),
          onClick: () => {
            updatePrefs({ showEvents: !prefs.showEvents });
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Filter, { size: 12 }),
            t("board.events")
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-feed-count", title: t("board.feedCountTitle"), children: [
        filtering ? `${visiblePosts.length}/` : "",
        view.totalPosts ?? view.posts.length
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
      BoardFeed,
      {
        posts: visiblePosts,
        hasEarlier: (view.postsOffset ?? 0) > 0 && !filtering,
        loadingEarlier,
        onLoadEarlier: () => {
          void loadEarlier();
        },
        query: deferredSearch,
        filterKey,
        onMentionClick: handleFilter,
        onSeqClick: handleSeqClick,
        highlightSeq,
        unreadAfterSeq: filterMember ? members.find((m) => m.name === filterMember)?.lastReadSeq : members.find((m) => m.role === "coordinator")?.lastReadSeq,
        emptyHint: filtering ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
          t("board.emptyFiltered"),
          " ",
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-link-btn", onClick: () => {
            setFilterMember(null);
            setSearch("");
          }, children: t("board.clearFilters") })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(import_jsx_runtime6.Fragment, { children: t("board.emptyQuiet") }),
        t
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Composer, { ref: composerRef, sessionId, members: composerMembers, onSend: handleSend, t })
  ] });
}

// src/client/index.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
var SWARM_TAB_ID = "dsh-plugin-swarm";
var SWARM_TAB_KIND = "swarm";
var SWARM_OPEN_COMMAND_ID = "dsh-plugin-swarm.open-board";
function SwarmTabBody(props) {
  const tabInfo = props.useTabInfo?.();
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    SwarmBoardTab,
    {
      sessionId: props.sessionId,
      variant: "pane",
      visible: tabInfo?.tab?.visible ?? true,
      refreshShortcut: tabInfo?.tab?.refreshShortcut,
      bindCommands: tabInfo?.tab?.actions?.bindCommands,
      t: props.t ?? fallbackTranslate
    }
  );
}
function SwarmViewBody(props) {
  const panelVisible = props.usePanelInfo ? props.usePanelInfo((info) => info.activePanelId === null) : true;
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    SwarmBoardTab,
    {
      sessionId: props.sessionId,
      variant: "view",
      visible: panelVisible,
      t: props.t ?? fallbackTranslate
    }
  );
}
var inject = ["slots"];
function apply(ctx) {
  ctx.effect(() => installSwarmStyles(), "dsh-plugin-swarm: styles");
  let translate = fallbackTranslate;
  const t = (key, params) => translate(key, params);
  ctx.inject(["locale"], (localeScope) => {
    if (!localeScope.locale) return;
    localeScope.effect(
      () => localeScope.locale.register(SWARM_LOCALE_NS, { en, zh }),
      "dsh-plugin-swarm: locale dictionaries"
    );
    const bound = localeScope.locale.bind(SWARM_LOCALE_NS);
    translate = bound;
    localeScope.effect(() => () => {
      translate = fallbackTranslate;
    }, "dsh-plugin-swarm: locale reset");
  });
  ctx.effect(() => ctx.slots?.inject("conversation.view", () => ctx.slots.register(
    {
      name: "conversation.view",
      id: "swarm",
      order: 20,
      locale: SWARM_LOCALE_NS,
      label: () => t("view.tab")
    },
    SwarmViewBody
  )), "dsh-plugin-swarm: conversation view");
  ctx.inject(["sidebarRightTabs", "sidebarRight", "slots"], (scope) => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: SWARM_TAB_ID,
      kind: SWARM_TAB_KIND,
      priority: "extension",
      keepMounted: false,
      title: () => t("sidebar.title"),
      guide: [{
        id: "swarm-board",
        order: 35,
        commandId: SWARM_OPEN_COMMAND_ID,
        title: () => t("sidebar.title"),
        description: () => t("sidebar.guideDesc")
      }]
    }), "dsh-plugin-swarm: right sidebar tab type");
    scope.effect(() => scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register(
      {
        name: "sidebar.right.pane.tab",
        key: SWARM_TAB_ID,
        locale: SWARM_LOCALE_NS
      },
      SwarmTabBody
    )), "dsh-plugin-swarm: right sidebar tab body");
    scope.inject(["shortcuts"], (sc) => {
      sc.effect(() => sc.shortcuts.register({
        id: SWARM_OPEN_COMMAND_ID,
        label: () => t("shortcut.openBoard"),
        aliases: ["swarm", "swarm board"],
        defaults: {
          "desktop:macos": { code: "KeyM", modifiers: ["primary", "shift"] },
          "desktop:windows": { code: "KeyM", modifiers: ["primary", "shift"] },
          "desktop:linux": { code: "KeyM", modifiers: ["primary", "shift"] },
          "web:macos": { code: "KeyM", modifiers: ["primary", "shift"] },
          "web:windows": { code: "KeyM", modifiers: ["primary", "shift"] }
        },
        regions: ["page", "editable", "terminal"],
        modals: [],
        resolve: ({ target }) => {
          const resolved = scope.sidebarRight?.commandTarget?.(target);
          if (!resolved) return { status: "blocked", reason: t("shortcut.noSession") };
          return {
            status: "handled",
            run: () => {
              if (scope.sidebarRight?.isTargetCurrent && !scope.sidebarRight.isTargetCurrent(resolved)) return;
              scope.sidebarRight?.openTabFromTarget?.(SWARM_TAB_KIND, resolved);
            }
          };
        }
      }), "dsh-plugin-swarm: shortcut");
    });
  });
}

return module.exports;
} });
//# sourceMappingURL=client.js.map
