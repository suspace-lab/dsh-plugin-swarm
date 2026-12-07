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
.sw-root, .sw-compact {
  --sw-accent: var(--color-accent, var(--color-brand, #4d6bfe));
  --sw-accent-fg: #fff;
  --sw-accent-soft: color-mix(in srgb, var(--sw-accent) 13%, transparent);
  --sw-accent-line: color-mix(in srgb, var(--sw-accent) 38%, transparent);
  --sw-fg: var(--color-text-primary, var(--dsw-alias-label-primary, currentColor));
  --sw-muted: var(--color-text-secondary, color-mix(in srgb, currentColor 58%, transparent));
  --sw-faint: var(--color-text-tertiary, color-mix(in srgb, currentColor 50%, transparent));
  --sw-bg: var(--color-bg-primary, var(--dsw-alias-bg-layer-1, transparent));
  /* DSH theme tokens first; never fall back to the UA Canvas colour, which is white in a
     dark host that does not declare color-scheme. */
  --sw-elev: var(--color-bg-elevated, var(--color-bg-secondary, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1, color-mix(in srgb, currentColor 6%, transparent)))));
  /* Floating surfaces (menus, sheets) must be opaque: layer the elevated tint over a solid base. */
  --sw-base: var(--dsw-alias-bg-layer-1, var(--color-bg-primary, Canvas));
  --sw-popover: var(--color-bg-elevated, var(--dsw-alias-bg-layer-2, color-mix(in srgb, currentColor 7%, var(--sw-base))));
  --sw-surface: color-mix(in srgb, currentColor 4%, transparent);
  --sw-hover: color-mix(in srgb, currentColor 7%, transparent);
  --sw-active: color-mix(in srgb, currentColor 11%, transparent);
  --sw-border: var(--color-border-subtle, color-mix(in srgb, currentColor 12%, transparent));
  --sw-border-strong: color-mix(in srgb, currentColor 20%, transparent);
  --sw-working: #3b82f6;
  --sw-waiting: #10b981;
  --sw-stopped: #f59e0b;
  --sw-killed: #9ca3af;
  --sw-danger: #ef4444;
  --sw-radius: 8px;
  --sw-radius-sm: 6px;
  --sw-ease: cubic-bezier(.2, .8, .2, 1);
  --sw-mono: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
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
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 12.5px;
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
.sw-root kbd, .sw-compact kbd {
  font-family: var(--sw-mono);
  font-size: 10px;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid var(--sw-border);
  background: var(--sw-surface);
  color: var(--sw-muted);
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
.sw-btn-sm { height: 24px; padding: 0 8px; font-size: 11.5px; }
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

.sw-root :focus-visible {
  outline: 2px solid var(--sw-accent-line);
  outline-offset: 1px;
}
/* Inputs inside a styled container show the container's focus ring instead. */
.sw-root .sw-composer-input:focus-visible,
.sw-root .sw-search input:focus-visible,
.sw-root .sw-input:focus-visible,
.sw-root .sw-title-input:focus-visible,
.sw-root .sw-select-btn select:focus-visible { outline: none; }
.sw-root .sw-select-btn:focus-within { box-shadow: 0 0 0 2px var(--sw-accent-line); }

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
  inset: 52px 0 0 0;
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
.sw-segment:hover { color: var(--sw-fg) !important; }
.sw-segment[data-active="true"] {
  background: var(--sw-elev);
  color: var(--sw-fg) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, .12), 0 0 0 1px var(--sw-border);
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
  gap: 9px;
  padding: 5px 6px;
  border-radius: var(--sw-radius);
  cursor: pointer;
  outline: none;
  transition: background 120ms ease, opacity 120ms ease;
}
.sw-member:hover, .sw-member:focus-visible { background: var(--sw-hover); }
.sw-member.is-selected { background: var(--sw-accent-soft); box-shadow: inset 2px 0 0 var(--sw-accent); }
.sw-member.is-pending { opacity: .6; }
.sw-member[data-state="killed"] { opacity: .5; cursor: default; }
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
  background: color-mix(in srgb, #facc15 45%, transparent);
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

/* ---------------- Compact session panel ---------------- */
.sw-compact {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 0;
  font-size: 12px;
}
.sw-compact-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sw-compact-title { flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sw-compact-count { font-size: 11px; color: var(--sw-muted); font-variant-numeric: tabular-nums; }
.sw-compact-members { display: flex; flex-wrap: wrap; gap: 4px; }
.sw-compact-member {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 7px 0 3px;
  border-radius: 11px;
  background: var(--sw-surface);
  font-size: 11px;
}
.sw-compact-latest {
  display: flex;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--sw-radius-sm);
  background: var(--sw-surface);
  font-size: 11.5px;
  color: var(--sw-muted);
  min-width: 0;
}
.sw-compact-latest b { color: var(--sw-fg); font-weight: 600; flex-shrink: 0; }
.sw-compact-latest span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sw-compact .sw-btn { align-self: flex-start; }
.sw-compact .sw-status { border-color: var(--sw-bg); }

/* ---------------- Motion ---------------- */
@keyframes sw-spin { to { transform: rotate(360deg); } }
@keyframes sw-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes sw-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@keyframes sw-ring { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }
@keyframes sw-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@keyframes sw-pop { from { opacity: 0; transform: translate(-50%, 6px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes sw-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) {
  .sw-root *, .sw-compact * { animation: none !important; transition: none !important; }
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
  Swarm: (p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Svg, { ...p, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "8", cy: "4", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "3.8", cy: "11.2", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", { cx: "12.2", cy: "11.2", r: "1.8" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M7 5.6 4.8 9.6M9 5.6l2.2 4M5.6 11.2h4.8" })
  ] })
};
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
function formatRelative(ts, now) {
  const diff = Math.max(0, now - ts);
  if (diff < 45e3) return "now";
  const min = Math.round(diff / 6e4);
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h`;
  return formatClock(ts);
}
var STATE_LABEL = {
  working: "Working",
  waiting: "Idle",
  stopped: "Stopped",
  killed: "Killed"
};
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
var WORKSPACES = [
  { value: "inherit", label: "Inherit", hint: "Shares the current directory \u2014 best for research & review" },
  { value: "share", label: "Worktree", hint: "Own git worktree + branch \u2014 parallel edits without conflicts" },
  { value: "branch", label: "Clone", hint: "Fully isolated local git clone" }
];
function AddWorkerSheet(props) {
  const { models, forkable, remainingSlots, busy, onSubmit, onClose } = props;
  const [name, setName] = (0, import_react.useState)("");
  const [brief, setBrief] = (0, import_react.useState)("");
  const [workspace, setWorkspace] = (0, import_react.useState)("inherit");
  const [model, setModel] = (0, import_react.useState)("");
  const [fork, setFork] = (0, import_react.useState)("");
  const [copies, setCopies] = (0, import_react.useState)(1);
  const nameRef = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    nameRef.current?.focus();
  }, []);
  const nameErr = workerNameError(copies > 1 ? `${name}-${copies}` : name);
  const tooMany = copies > remainingSlots;
  const valid = name.length > 0 && !nameErr && brief.trim().length > 0 && !tooMany && remainingSlots > 0;
  const submit = async () => {
    if (!valid || busy) return;
    const ok = await onSubmit({
      name,
      brief: brief.trim(),
      workspace,
      ...model ? { model } : {},
      ...fork ? { fork } : {},
      ...copies > 1 ? { n: copies } : {}
    });
    if (ok) onClose();
  };
  const wsHint = WORKSPACES.find((w) => w.value === workspace)?.hint;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "form",
    {
      className: "sw-sheet",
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
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-sheet-title", children: "New worker" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sw-muted", children: [
            remainingSlots,
            " slot",
            remainingSlots === 1 ? "" : "s",
            " left"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sw-icon-btn", onClick: onClose, "aria-label": "Close", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Icon.X, {}) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { flex: 1 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: "Name" }),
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
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: "Copies" }),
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
        (nameErr || tooMany || copies > 1) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: nameErr || tooMany ? "sw-field-error" : "sw-field-help", children: nameErr ?? (tooMany ? `Only ${remainingSlots} slot(s) available` : `Creates ${name || "name"}-1 \u2026 ${name || "name"}-${copies}`) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: "Workspace" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "sw-segmented", role: "radiogroup", children: WORKSPACES.map((w) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "button",
            {
              type: "button",
              role: "radio",
              "aria-checked": workspace === w.value,
              className: "sw-segment",
              "data-active": workspace === w.value ? "true" : void 0,
              onClick: () => {
                setWorkspace(w.value);
              },
              children: w.label
            },
            w.value
          )) }),
          wsHint && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-field-help", children: wsHint })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "sw-field-row", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { flex: 1, minWidth: 0 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: "Model" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sw-input", value: model, onChange: (e) => {
              setModel(e.target.value);
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: "Same as coordinator" }),
              models.map((m) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: m.display, children: m.display }, m.display))
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", style: { flex: 1, minWidth: 0 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-label", children: "Context" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: "sw-input", value: fork, onChange: (e) => {
              setFork(e.target.value);
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: "Fresh" }),
              forkable.map((n) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("option", { value: n, children: [
                "Fork @",
                n
              ] }, n))
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "sw-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "sw-label", children: [
            "Brief ",
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "sw-muted", children: "(public)" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "textarea",
            {
              className: "sw-input sw-textarea",
              placeholder: "What this worker owns and what \u201Cdone\u201D looks like\u2026",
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
            " to spawn"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "sw-btn", onClick: onClose, children: "Cancel" }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", className: "sw-btn sw-btn-primary", disabled: !valid || busy, children: busy ? "Spawning\u2026" : copies > 1 ? `Spawn ${copies}` : "Spawn" })
          ] })
        ] })
      ]
    }
  );
}

// src/client/BoardFeed.tsx
var import_react2 = __toESM(require("react"), 1);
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
function renderContent(content, query, onMention, onSeq) {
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
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_react2.default.Fragment, { children: highlight(content.slice(lastIndex, tokenStart), query, `t-${tokenIdx}`) }, `t-${tokenIdx}`)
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
            title: name === "all" ? "Everyone" : `Filter by @${name}`,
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
            title: `Jump to #${seq}`,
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
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_react2.default.Fragment, { children: highlight(content.slice(lastIndex), query, `tail-${tokenIdx}`) }, `tail-${tokenIdx}`)
    );
  }
  return nodes.length > 0 ? nodes : highlight(content, query, "0");
}
var EVENT_LABEL = {
  system: "System",
  "model-switch": "Model",
  kill: "Killed"
};
var PostItem = (0, import_react2.memo)(function PostItem2({ post, continued, flashed, query, now, onMention, onSeq }) {
  if (EVENT_KINDS.has(post.kind)) {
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
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-tag", children: EVENT_LABEL[post.kind] ?? post.kind }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-text", children: renderContent(post.content, query, onMention, onSeq) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-event-time", children: formatRelative(post.timestamp, now) })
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
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-post-gutter", children: continued ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-post-hover-time", children: formatRelative(post.timestamp, now) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Avatar, { name: post.author, role: post.authorRole, size: 26 }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-post-main", children: [
          !continued && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "sw-post-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-post-author", "data-role": post.authorRole, children: post.authorRole === "user" ? "You" : post.author }),
            post.kind === "brief" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-tag sw-tag-accent", children: "brief" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("time", { className: "sw-post-time", dateTime: new Date(post.timestamp).toISOString(), title: formatFull(post.timestamp), children: formatRelative(post.timestamp, now) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "sw-post-seq", children: [
              "#",
              post.seq
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: cx("sw-post-body", post.kind === "brief" && "sw-post-brief"), children: renderContent(post.content, query, onMention, onSeq) })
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
    now,
    onMentionClick,
    onSeqClick,
    highlightSeq,
    unreadAfterSeq,
    emptyHint
  } = props;
  const scrollRef = (0, import_react2.useRef)(null);
  const atBottomRef = (0, import_react2.useRef)(true);
  const prevRef = (0, import_react2.useRef)({ len: 0, height: 0, key: "" });
  const [unseen, setUnseen] = (0, import_react2.useState)(0);
  const scrollToBottom = (0, import_react2.useCallback)((smooth) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    atBottomRef.current = true;
    setUnseen(0);
  }, []);
  const onScroll = (0, import_react2.useCallback)(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD;
    atBottomRef.current = atBottom;
    if (atBottom) setUnseen(0);
    if (el.scrollTop < 40 && hasEarlier && !loadingEarlier) onLoadEarlier();
  }, [hasEarlier, loadingEarlier, onLoadEarlier]);
  (0, import_react2.useLayoutEffect)(() => {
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
  (0, import_react2.useLayoutEffect)(() => {
    if (!highlightSeq || !scrollRef.current) return;
    const target = scrollRef.current.querySelector(`[data-seq="${highlightSeq}"]`);
    if (!target) return;
    atBottomRef.current = false;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightSeq, posts]);
  (0, import_react2.useLayoutEffect)(() => {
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
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-feed", ref: scrollRef, onScroll, children: [
      hasEarlier && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-feed-earlier", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "sw-link-btn", disabled: loadingEarlier, onClick: onLoadEarlier, children: loadingEarlier ? "Loading\u2026" : "Load earlier messages" }) }),
      posts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "sw-feed-empty", children: emptyHint }) : posts.map((post, i) => {
        const prev = posts[i - 1];
        const showDivider = post.seq === showUnreadDividerSeq;
        const continued = !showDivider && !!prev && prev.author === post.author && prev.kind === "message" && post.kind === "message" && post.timestamp - prev.timestamp < GROUP_WINDOW_MS;
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_react2.default.Fragment, { children: [
          showDivider && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "sw-unread-divider", role: "separator", "aria-label": "Unread messages", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-line" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-label", children: "New" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "sw-unread-divider-line" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            PostItem,
            {
              post,
              continued,
              flashed: highlightSeq === post.seq,
              query,
              now,
              onMention: onMentionClick,
              onSeq: onSeqClick
            }
          )
        ] }, post.id);
      })
    ] }),
    unseen > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "sw-jump", onClick: () => {
      scrollToBottom(true);
    }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon.ArrowDown, { size: 12 }),
      unseen,
      " new"
    ] })
  ] });
}

// src/client/Composer.tsx
var import_react3 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
var MAX_HEIGHT = 168;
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
var Composer = (0, import_react3.forwardRef)(function Composer2({ sessionId, members, onSend }, ref) {
  const [draft, setDraft] = (0, import_react3.useState)(() => readDraft(sessionId));
  const [sending, setSending] = (0, import_react3.useState)(false);
  const [mentionQuery, setMentionQuery] = (0, import_react3.useState)(null);
  const [activeIdx, setActiveIdx] = (0, import_react3.useState)(0);
  const taRef = (0, import_react3.useRef)(null);
  const enterConsumedRef = (0, import_react3.useRef)(false);
  (0, import_react3.useEffect)(() => {
    setDraft(readDraft(sessionId));
  }, [sessionId]);
  (0, import_react3.useEffect)(() => {
    writeDraft(sessionId, draft);
  }, [sessionId, draft]);
  (0, import_react3.useLayoutEffect)(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(MAX_HEIGHT, ta.scrollHeight)}px`;
  }, [draft]);
  const candidates = (0, import_react3.useMemo)(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const all = [{ name: "all", role: "all" }, ...members];
    return all.filter((m) => m.name.startsWith(q)).slice(0, 8);
  }, [mentionQuery, members]);
  const syncMention = (0, import_react3.useCallback)((value, caret) => {
    const m = MENTION_RE.exec(value.slice(0, caret));
    setMentionQuery(m ? m[2] ?? "" : null);
    setActiveIdx(0);
  }, []);
  const applyMention = (0, import_react3.useCallback)((name) => {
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
  (0, import_react3.useImperativeHandle)(ref, () => ({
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
  const send = (0, import_react3.useCallback)(async () => {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    setDraft("");
    setMentionQuery(null);
    const ok = await onSend(content);
    setDraft((prev) => ok ? prev.trim() ? prev : "" : prev.trim() ? prev : content);
    setSending(false);
    taRef.current?.focus();
  }, [draft, sending, onSend]);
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
    candidates.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "sw-mention-menu", role: "listbox", children: candidates.map((c, i) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "button",
      {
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
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-mention-role", children: c.name === "all" ? "everyone" : c.role })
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
              placeholder: "Message the board\u2026",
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
              onBlur: () => {
                setTimeout(() => {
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
                title: "Mention a member",
                "aria-label": "Mention a member",
                onMouseDown: (e) => {
                  e.preventDefault();
                },
                onClick: startMention,
                children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon.At, { size: 14 })
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "sw-composer-hint", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("kbd", { children: "\u21B5" }),
              " send ",
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "sw-dot", children: "\xB7" }),
              " ",
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("kbd", { children: "\u21E7\u21B5" }),
              " newline"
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
                title: "Send (Enter)",
                "aria-label": "Send",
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
var import_react4 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
var STATE_ORDER = { working: 0, waiting: 1, stopped: 2, killed: 3 };
function shortModel(label) {
  const tail = label.split("/").pop() ?? label;
  return tail.length > 22 ? `${tail.slice(0, 21)}\u2026` : tail;
}
function workspaceLabel(m) {
  if (m.workspaceMode === "share") return m.gitBranch ? m.gitBranch.split("/").pop() ?? "worktree" : "worktree";
  if (m.workspaceMode === "branch") return "clone";
  return "shared";
}
var MemberRow = (0, import_react4.memo)(function MemberRow2(props) {
  const { member: m, models, selected, pending, onFilter, onMention, onModel, onResume, onKill, onInterrupt } = props;
  const [confirmKill, setConfirmKill] = (0, import_react4.useState)(false);
  const killed = m.state === "killed";
  const failed = !killed && m.phase === "failed";
  const done = !killed && !failed && m.doneSeq !== void 0 && m.state !== "working";
  const canResume = !killed && m.role === "worker" && (m.state === "stopped" || failed);
  const unread = typeof m.unread === "number" ? m.unread : 0;
  (0, import_react4.useEffect)(() => {
    if (!confirmKill) return;
    const t = setTimeout(() => {
      setConfirmKill(false);
    }, 3e3);
    return () => {
      clearTimeout(t);
    };
  }, [confirmKill]);
  const stop = (e) => {
    e.stopPropagation();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
    "div",
    {
      className: cx("sw-member", selected && "is-selected", pending && "is-pending"),
      "data-state": m.state,
      role: "button",
      tabIndex: 0,
      "aria-pressed": selected,
      title: selected ? "Show all messages" : `Show messages from/to @${m.name}`,
      onClick: () => {
        onFilter(selected ? null : m.name);
      },
      onKeyDown: (e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onFilter(selected ? null : m.name);
        }
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Avatar, { name: m.name, role: m.role, state: m.state, size: 28 }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-line", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-member-name", children: m.name }),
            m.role === "coordinator" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-accent", children: "lead" }),
            failed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-danger", title: m.lastError ?? m.lastStopReason ?? "Stopped abnormally", children: "failed" }),
            done && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-tag sw-tag-ok", title: `Reported [done] at #${m.doneSeq}`, children: "done" }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-state-text", "data-state": m.state, children: STATE_LABEL[m.state] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-sub", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "sw-meta-item", title: m.modelLabel, children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Cpu, { size: 11 }),
              shortModel(m.modelLabel)
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "sw-meta-item", title: m.workspacePath ?? m.workspaceMode, children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Branch, { size: 11 }),
              workspaceLabel(m)
            ] })
          ] })
        ] }),
        unread > 0 && !killed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-unread", title: `${unread} unread on the board`, children: unread > 99 ? "99+" : unread }),
        !killed && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-member-actions", onClick: stop, onKeyDown: stop, children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("button", { type: "button", className: "sw-icon-btn", title: `Mention @${m.name}`, onClick: () => {
            onMention(m.name);
          }, children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.At, {}) }),
          models.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
            "label",
            {
              className: cx("sw-icon-btn sw-select-btn", m.state === "working" && "is-disabled"),
              title: m.state === "working" ? "Model can be switched once this member is idle" : "Hot-switch model (keeps history)",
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
                    "aria-label": `Model for @${m.name}`,
                    children: [
                      !models.some((o) => o.display === m.modelLabel) && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: m.modelLabel, children: m.modelLabel }),
                      models.map((o) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("option", { value: o.display, children: o.display }, o.display))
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
              title: failed ? `Resume @${m.name} in place (${m.lastError ?? m.lastStopReason ?? "failed"})` : `Resume stopped @${m.name} in place`,
              disabled: pending,
              onClick: () => {
                onResume(m.name);
              },
              children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Play, {})
            }
          ),
          m.state === "working" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("button", { type: "button", className: "sw-icon-btn", title: "Stop current turn", disabled: pending, onClick: () => {
            onInterrupt(m.name);
          }, children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon.Stop, {}) }),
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
              children: "Kill?"
            }
          ) : /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "sw-icon-btn sw-icon-danger",
              title: "Kill worker permanently (removes its isolated workspace)",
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
  const { members, collapsed, onToggleCollapsed, filter, pending } = props;
  const [showKilled, setShowKilled] = (0, import_react4.useState)(false);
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
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: "Members" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-count", children: live.length }),
      collapsed && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "sw-avatar-stack", children: sorted.slice(0, 6).map((m) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Avatar, { name: m.name, role: m.role, state: m.state, size: 18 }, m.name)) })
    ] }),
    !collapsed && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-roster", children: [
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
          onResume: props.onResume,
          onKill: props.onKill,
          onInterrupt: props.onInterrupt
        },
        m.name
      )),
      (killed.length > 0 || doneCount > 0) && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "sw-roster-foot", children: [
        doneCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
          "button",
          {
            type: "button",
            className: "sw-link-btn",
            disabled: pending.has("prune-done"),
            title: "Retire finished [done] workers with clean workspaces to free slots",
            onClick: props.onPruneDone,
            children: [
              "Prune ",
              doneCount,
              " done"
            ]
          }
        ),
        killed.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("button", { type: "button", className: "sw-link-btn", onClick: () => {
          setShowKilled((v) => !v);
        }, children: [
          showKilled ? "Hide" : "Show",
          " ",
          killed.length,
          " killed"
        ] })
      ] })
    ] })
  ] });
}

// src/client/useSwarmState.ts
var import_react5 = require("react");
var POLL_VISIBLE_MS = 1500;
var POLL_MAX_BACKOFF_MS = 15e3;
var COLD_TAIL = 200;
function signatureOf(view) {
  if (view.etag) return `e:${view.etag}:${view.posts.length}:${view.availableModels?.length ?? -1}`;
  const last = view.posts[view.posts.length - 1];
  const members = view.members.map((m) => `${m.name}|${m.state}|${m.modelLabel}|${m.unread ?? ""}|${m.postCount ?? ""}|${m.gitBranch ?? ""}`).join(",");
  return [
    view.active ? 1 : 0,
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
function useSwarmState(sessionId) {
  const [view, setView] = (0, import_react5.useState)(null);
  const [error, setError] = (0, import_react5.useState)(null);
  const [refreshing, setRefreshing] = (0, import_react5.useState)(false);
  const [loadingEarlier, setLoadingEarlier] = (0, import_react5.useState)(false);
  const viewRef = (0, import_react5.useRef)(null);
  const sigRef = (0, import_react5.useRef)("");
  const inflightRef = (0, import_react5.useRef)(null);
  const failuresRef = (0, import_react5.useRef)(0);
  const commit = (0, import_react5.useCallback)((next) => {
    const merged = mergeView(viewRef.current, next);
    const sig = signatureOf(merged);
    if (sig === sigRef.current && viewRef.current) return;
    sigRef.current = sig;
    viewRef.current = merged;
    setView(merged);
  }, []);
  const fetchOnce = (0, import_react5.useCallback)(async (includeModels) => {
    const cur = viewRef.current?.sessionId === sessionId ? viewRef.current : null;
    const lastSeq = cur?.posts[cur.posts.length - 1]?.seq;
    const known = cur ? (cur.postsOffset ?? 0) + cur.posts.length : void 0;
    const payload = await fetchSwarmStatePayload(sessionId, {
      includeModels,
      ...cur?.etag && !includeModels ? { etag: cur.etag } : {},
      ...cur && cur.active && known !== void 0 ? { since: lastSeq ?? 0, known } : {},
      ...!cur ? { tail: COLD_TAIL } : {}
    });
    if ("unchanged" in payload) return;
    commit(payload);
  }, [sessionId, commit]);
  const refresh = (0, import_react5.useCallback)(async (includeModels = false) => {
    if (inflightRef.current) {
      await inflightRef.current;
      if (!includeModels) return;
    }
    const run = (async () => {
      try {
        await fetchOnce(includeModels);
        failuresRef.current = 0;
        setError(null);
      } catch (err) {
        failuresRef.current += 1;
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
    inflightRef.current = run;
    try {
      await run;
    } finally {
      inflightRef.current = null;
    }
  }, [fetchOnce]);
  (0, import_react5.useEffect)(() => {
    viewRef.current = null;
    sigRef.current = "";
    failuresRef.current = 0;
    setView(null);
    setError(null);
  }, [sessionId]);
  (0, import_react5.useEffect)(() => {
    let disposed = false;
    let timer;
    const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
    const schedule = () => {
      if (disposed) return;
      if (timer) clearTimeout(timer);
      if (hidden()) return;
      const backoff = failuresRef.current === 0 ? POLL_VISIBLE_MS : Math.min(POLL_MAX_BACKOFF_MS, POLL_VISIBLE_MS * 2 ** failuresRef.current);
      timer = setTimeout(() => {
        void tick(false);
      }, backoff);
    };
    const tick = async (includeModels) => {
      await refresh(includeModels);
      schedule();
    };
    const onVisibility = () => {
      if (!hidden()) void tick(false);
    };
    void tick(true);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);
  const loadEarlier = (0, import_react5.useCallback)(async () => {
    const cur = viewRef.current;
    const first = cur?.posts[0];
    if (!cur || !first || (cur.postsOffset ?? 0) <= 0) return;
    setLoadingEarlier(true);
    try {
      const page = await fetchSwarmMessages(sessionId, { beforeSeq: first.seq, limit: 200 });
      const latest = viewRef.current;
      if (!latest || latest.sessionId !== cur.sessionId) return;
      const head = latest.posts[0]?.seq ?? Infinity;
      const older = page.posts.filter((p) => p.seq < head);
      const merged = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset };
      sigRef.current = signatureOf(merged);
      viewRef.current = merged;
      setView(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingEarlier(false);
    }
  }, [sessionId]);
  const loadToSeq = (0, import_react5.useCallback)(async (targetSeq) => {
    const cur = viewRef.current;
    if (!cur) return;
    if (cur.posts.some((p) => p.seq === targetSeq)) return;
    const first = cur.posts[0];
    if (!first || (cur.postsOffset ?? 0) <= 0 || targetSeq >= first.seq) return;
    setLoadingEarlier(true);
    try {
      const page = await fetchSwarmMessages(sessionId, { beforeSeq: first.seq, fromSeq: targetSeq, limit: 200 });
      const latest = viewRef.current;
      if (!latest || latest.sessionId !== cur.sessionId) return;
      const head = latest.posts[0]?.seq ?? Infinity;
      const older = page.posts.filter((p) => p.seq < head);
      const merged = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset };
      sigRef.current = signatureOf(merged);
      viewRef.current = merged;
      setView(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingEarlier(false);
    }
  }, [sessionId]);
  const manualRefresh = (0, import_react5.useCallback)(async (includeModels = false) => {
    setRefreshing(true);
    try {
      await refresh(includeModels);
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);
  return {
    view,
    error,
    refreshing,
    loadingEarlier,
    refresh: manualRefresh,
    applyView: commit,
    loadEarlier,
    loadToSeq,
    setError
  };
}
function useNow(intervalMs = 3e4) {
  const [now, setNow] = (0, import_react5.useState)(() => Date.now());
  (0, import_react5.useEffect)(() => {
    const t = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);
    return () => {
      clearInterval(t);
    };
  }, [intervalMs]);
  return now;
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
function StatusSummary({ members }) {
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
      counts.working,
      " working"
    ] }),
    counts.waiting > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "waiting", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      counts.waiting,
      " idle"
    ] }),
    counts.stopped > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "stopped", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      counts.stopped,
      " stopped"
    ] }),
    counts.failed > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-summary-item", "data-state": "failed", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("i", {}),
      counts.failed,
      " failed"
    ] }),
    counts.working + counts.waiting + counts.stopped + counts.failed === 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-muted", children: "No members yet" })
  ] });
}
function CapacityMeter({ used, max }) {
  const pct = max > 0 ? Math.min(1, used / max) : 0;
  const r = 7;
  const c = 2 * Math.PI * r;
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-capacity", title: `${used} of ${max} worker slots in use`, "data-full": pct >= 1 ? "true" : void 0, children: [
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
function EditableTitle({ title, onRename }) {
  const [editing, setEditing] = (0, import_react6.useState)(false);
  const [value, setValue] = (0, import_react6.useState)(title);
  (0, import_react6.useEffect)(() => {
    if (!editing) setValue(title);
  }, [title, editing]);
  if (!editing) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "sw-title", title: `${title} \u2014 double-click to rename`, onDoubleClick: () => {
      setEditing(true);
    }, children: title });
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
function SwarmBoardTab({ sessionId, variant = "pane" }) {
  const { view, error, refreshing, loadingEarlier, refresh, applyView, loadEarlier, loadToSeq, setError } = useSwarmState(sessionId);
  const now = useNow();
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
      if (e.key === "Escape" && !showAdd) {
        if (target === searchRef.current && search) {
          setSearch("");
          return;
        }
        if (filterMember) setFilterMember(null);
      }
    };
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("keydown", onKey);
    };
  }, [search, filterMember, showAdd]);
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
  if (!view) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { ...rootProps, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-skeleton", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-title" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-row" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-row" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "sw-skel sw-skel-block" }),
      error && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-error", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
        error
      ] })
    ] }) });
  }
  if (!view.active) {
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { ...rootProps, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-hero", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-hero-icon", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Swarm, { size: 26 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "sw-hero-title", children: "Swarm Board" }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("p", { className: "sw-hero-text", children: [
        "Run parallel agents on a shared board \u2014 ",
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "@mention" }),
        " wakeups, git worktree isolation and hot model switching."
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: "sw-btn sw-btn-primary sw-btn-lg",
          disabled: pending.has("enable"),
          onClick: () => {
            void runAction("enable", () => postSwarmAction({ sessionId, action: "enable" }));
          },
          children: pending.has("enable") ? "Starting\u2026" : "Start a swarm"
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-muted sw-small", children: [
        "or type ",
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "/swarm <goal>" }),
        " in chat"
      ] }),
      error && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-error", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
        error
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
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(EditableTitle, { title: view.title, onRename: handleRename }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(StatusSummary, { members: activeMembers })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(CapacityMeter, { used: view.liveWorkers, max: view.maxLiveWorkers }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        "button",
        {
          type: "button",
          className: cx("sw-icon-btn", refreshing && "is-spinning"),
          title: "Refresh (reloads model list)",
          "aria-label": "Refresh",
          onClick: () => {
            void refresh(true);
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
          title: showAdd ? "Close" : remainingSlots === 0 ? "Worker limit reached" : "Add a worker",
          "aria-label": "Add worker",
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
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-icon-btn", "aria-label": "Dismiss", onClick: () => {
        setError(null);
      }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 12 }) })
    ] }),
    view.stallWarning && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-banner sw-banner-warn", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Alert, {}),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "sw-banner-text", children: view.stallWarning }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-btn sw-btn-xs", onClick: () => {
        handleMention("coordinator");
      }, children: "Nudge lead" })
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
            forkable: members.map((m) => m.name),
            remainingSlots,
            busy: pending.has("add"),
            onSubmit: handleAdd,
            onClose: () => {
              setShowAdd(false);
            }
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
        onResume: handleResume,
        onKill: handleKill,
        onPruneDone: handlePruneDone,
        onInterrupt: handleInterrupt
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "sw-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("label", { className: "sw-search", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Search, { size: 13 }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "input",
          {
            ref: searchRef,
            placeholder: "Search board",
            value: search,
            onChange: (e) => {
              setSearch(e.target.value);
            },
            spellCheck: false
          }
        ),
        search ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-search-clear", "aria-label": "Clear search", onClick: () => {
          setSearch("");
        }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 11 }) }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("kbd", { className: "sw-search-kbd", children: "/" })
      ] }),
      filterMember && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("button", { type: "button", className: "sw-filter-chip", onClick: () => {
        setFilterMember(null);
      }, title: "Clear filter (Esc)", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Avatar, { name: filterMember, size: 14 }),
        filterMember,
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.X, { size: 10 })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
        "button",
        {
          type: "button",
          className: "sw-toggle",
          "data-active": prefs.showEvents ? "true" : void 0,
          title: prefs.showEvents ? "Hide system events" : "Show system events",
          onClick: () => {
            updatePrefs({ showEvents: !prefs.showEvents });
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon.Filter, { size: 12 }),
            "Events"
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "sw-feed-count", title: "Visible / loaded messages", children: [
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
        now,
        onMentionClick: handleFilter,
        onSeqClick: handleSeqClick,
        highlightSeq,
        unreadAfterSeq: filterMember ? members.find((m) => m.name === filterMember)?.lastReadSeq : members.find((m) => m.role === "coordinator")?.lastReadSeq,
        emptyHint: filtering ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
          "No messages match. ",
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "sw-link-btn", onClick: () => {
            setFilterMember(null);
            setSearch("");
          }, children: "Clear filters" })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
          "The board is quiet. Post below and ",
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "@mention" }),
          " a member to wake them."
        ] })
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Composer, { ref: composerRef, sessionId, members: composerMembers, onSend: handleSend })
  ] });
}

// src/client/index.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
var SWARM_TAB_ID = "dsh-plugin-swarm";
var SWARM_TAB_KIND = "swarm";
function SwarmTabTitle() {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "Swarm Board" });
}
function SwarmTabBody(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SwarmBoardTab, { sessionId: props.sessionId, variant: "pane" });
}
function SwarmViewBody(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SwarmBoardTab, { sessionId: props.sessionId, variant: "view" });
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
    SwarmViewBody
  ));
  ctx.inject(["sidebarRightTabs", "sidebarRight", "slots"], (scope) => {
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
}

return module.exports;
} });
//# sourceMappingURL=client.js.map
