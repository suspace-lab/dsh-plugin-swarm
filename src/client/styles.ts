/**
 * Scoped stylesheet injected into document.head when the client plugin mounts.
 * Uses semantic DSH CSS custom properties with light/dark-friendly fallbacks so
 * the Swarm Board works cleanly across DSH 0.2.2-rc.x and 0.2.3-alpha.x.
 */

const STYLE_ID = 'dsh-plugin-swarm-styles'

const CSS_TEXT = `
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
`

export function installSwarmStyles(): () => void {
  if (typeof document === 'undefined') return () => undefined
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ID
    el.textContent = CSS_TEXT
    document.head.appendChild(el)
  }
  return () => {
    const existing = document.getElementById(STYLE_ID)
    if (existing) existing.remove()
  }
}
