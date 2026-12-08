/**
 * Scoped stylesheet injected into document.head when the client plugin mounts.
 * Builds a small design-token layer on top of DSH semantic CSS custom properties,
 * with `color-mix(currentColor …)` fallbacks so it adapts to light & dark themes
 * on DSH 0.2.2-rc.x and 0.2.3-alpha.x alike.
 */

const STYLE_ID = 'dsh-plugin-swarm-styles'

const CSS_TEXT = `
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
  /* No overscroll-behavior: contain — when the board is laid out by an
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
`

export function installSwarmStyles(): () => void {
  if (typeof document === 'undefined') return () => undefined
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ID
    document.head.appendChild(el)
  }
  // Always refresh content so hot-reloaded plugin versions pick up new styles.
  el.textContent = CSS_TEXT
  return () => {
    const existing = document.getElementById(STYLE_ID)
    if (existing) existing.remove()
  }
}
