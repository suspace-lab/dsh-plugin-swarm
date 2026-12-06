import React, { useEffect, useRef, useState } from 'react'
import type { SwarmModelOption, SwarmWorkspaceMode } from '../shared/types.ts'
import { Icon, workerNameError } from './ui.tsx'

export interface AddWorkerRequest {
  readonly name: string
  readonly brief: string
  readonly workspace: SwarmWorkspaceMode
  readonly model?: string
  readonly fork?: string
  readonly n?: number
}

export interface AddWorkerSheetProps {
  readonly models: readonly SwarmModelOption[]
  readonly forkable: readonly string[]
  readonly remainingSlots: number
  readonly busy: boolean
  readonly onSubmit: (req: AddWorkerRequest) => Promise<boolean>
  readonly onClose: () => void
}

const WORKSPACES: ReadonlyArray<{ readonly value: SwarmWorkspaceMode; readonly label: string; readonly hint: string }> = [
  { value: 'inherit', label: 'Inherit', hint: 'Shares the current directory — best for research & review' },
  { value: 'share', label: 'Worktree', hint: 'Own git worktree + branch — parallel edits without conflicts' },
  { value: 'branch', label: 'Clone', hint: 'Fully isolated local git clone' },
]

export function AddWorkerSheet(props: AddWorkerSheetProps): React.ReactElement {
  const { models, forkable, remainingSlots, busy, onSubmit, onClose } = props
  const [name, setName] = useState('')
  const [brief, setBrief] = useState('')
  const [workspace, setWorkspace] = useState<SwarmWorkspaceMode>('inherit')
  const [model, setModel] = useState('')
  const [fork, setFork] = useState('')
  const [copies, setCopies] = useState(1)
  const nameRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => { nameRef.current?.focus() }, [])

  const nameErr = workerNameError(copies > 1 ? `${name}-${copies}` : name)
  const tooMany = copies > remainingSlots
  const valid = name.length > 0 && !nameErr && brief.trim().length > 0 && !tooMany && remainingSlots > 0

  const submit = async (): Promise<void> => {
    if (!valid || busy) return
    const ok = await onSubmit({
      name,
      brief: brief.trim(),
      workspace,
      ...(model ? { model } : {}),
      ...(fork ? { fork } : {}),
      ...(copies > 1 ? { n: copies } : {}),
    })
    if (ok) onClose()
  }

  const wsHint = WORKSPACES.find(w => w.value === workspace)?.hint

  return (
    <form
      className="sw-sheet"
      onSubmit={e => { e.preventDefault(); void submit() }}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); onClose() }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit() }
      }}
    >
      <div className="sw-sheet-head">
        <span className="sw-sheet-title">New worker</span>
        <span className="sw-muted">{remainingSlots} slot{remainingSlots === 1 ? '' : 's'} left</span>
        <button type="button" className="sw-icon-btn" onClick={onClose} aria-label="Close">
          <Icon.X />
        </button>
      </div>

      <div className="sw-field-row">
        <label className="sw-field" style={{ flex: 1 }}>
          <span className="sw-label">Name</span>
          <input
            ref={nameRef}
            className="sw-input"
            data-invalid={nameErr ? 'true' : undefined}
            placeholder="api-dev"
            value={name}
            spellCheck={false}
            autoComplete="off"
            onChange={e => { setName(e.target.value.toLowerCase().replace(/\s+/g, '-')) }}
          />
        </label>
        <label className="sw-field" style={{ width: 64 }}>
          <span className="sw-label">Copies</span>
          <input
            className="sw-input"
            type="number"
            min={1}
            max={Math.max(1, remainingSlots)}
            value={copies}
            data-invalid={tooMany ? 'true' : undefined}
            onChange={e => { setCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1))) }}
          />
        </label>
      </div>
      {(nameErr || tooMany || copies > 1) && (
        <div className={nameErr || tooMany ? 'sw-field-error' : 'sw-field-help'}>
          {nameErr ?? (tooMany ? `Only ${remainingSlots} slot(s) available` : `Creates ${name || 'name'}-1 … ${name || 'name'}-${copies}`)}
        </div>
      )}

      <div className="sw-field">
        <span className="sw-label">Workspace</span>
        <div className="sw-segmented" role="radiogroup">
          {WORKSPACES.map(w => (
            <button
              key={w.value}
              type="button"
              role="radio"
              aria-checked={workspace === w.value}
              className="sw-segment"
              data-active={workspace === w.value ? 'true' : undefined}
              onClick={() => { setWorkspace(w.value) }}
            >
              {w.label}
            </button>
          ))}
        </div>
        {wsHint && <span className="sw-field-help">{wsHint}</span>}
      </div>

      <div className="sw-field-row">
        <label className="sw-field" style={{ flex: 1, minWidth: 0 }}>
          <span className="sw-label">Model</span>
          <select className="sw-input" value={model} onChange={e => { setModel(e.target.value) }}>
            <option value="">Same as coordinator</option>
            {models.map(m => <option key={m.display} value={m.display}>{m.display}</option>)}
          </select>
        </label>
        <label className="sw-field" style={{ flex: 1, minWidth: 0 }}>
          <span className="sw-label">Context</span>
          <select className="sw-input" value={fork} onChange={e => { setFork(e.target.value) }}>
            <option value="">Fresh</option>
            {forkable.map(n => <option key={n} value={n}>Fork @{n}</option>)}
          </select>
        </label>
      </div>

      <label className="sw-field">
        <span className="sw-label">Brief <span className="sw-muted">(public)</span></span>
        <textarea
          className="sw-input sw-textarea"
          placeholder="What this worker owns and what “done” looks like…"
          value={brief}
          onChange={e => { setBrief(e.target.value) }}
        />
      </label>

      <div className="sw-sheet-foot">
        <span className="sw-muted sw-small"><kbd>⌘ Enter</kbd> to spawn</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="sw-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="sw-btn sw-btn-primary" disabled={!valid || busy}>
            {busy ? 'Spawning…' : copies > 1 ? `Spawn ${copies}` : 'Spawn'}
          </button>
        </div>
      </div>
    </form>
  )
}
