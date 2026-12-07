import React, { useEffect, useRef, useState } from 'react'
import type { SwarmModelOption, SwarmWorkspaceMode } from '../shared/types.ts'
import { fallbackTranslate, type SwarmLocaleKey, type SwarmTranslate } from './locales.ts'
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
  readonly t?: SwarmTranslate
}

const WORKSPACES: ReadonlyArray<{
  readonly value: SwarmWorkspaceMode
  readonly labelKey: SwarmLocaleKey
  readonly hintKey: SwarmLocaleKey
}> = [
  { value: 'inherit', labelKey: 'add.wsInherit', hintKey: 'add.wsInheritHint' },
  { value: 'share', labelKey: 'add.wsShare', hintKey: 'add.wsShareHint' },
  { value: 'branch', labelKey: 'add.wsBranch', hintKey: 'add.wsBranchHint' },
]

export function AddWorkerSheet(props: AddWorkerSheetProps): React.ReactElement {
  const { models, forkable, remainingSlots, busy, onSubmit, onClose, t = fallbackTranslate } = props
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

  const wsEntry = WORKSPACES.find(w => w.value === workspace)
  const wsHint = wsEntry ? t(wsEntry.hintKey) : undefined

  return (
    <form
      className="sw-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sw-add-worker-title"
      onSubmit={e => { e.preventDefault(); void submit() }}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); onClose() }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit() }
      }}
    >
      <div className="sw-sheet-head">
        <span id="sw-add-worker-title" className="sw-sheet-title">{t('add.title')}</span>
        <span className="sw-muted">{t('add.slotsLeft', { count: remainingSlots })}</span>
        <button type="button" className="sw-icon-btn" onClick={onClose} aria-label={t('board.close')}>
          <Icon.X />
        </button>
      </div>

      <div className="sw-field-row">
        <label className="sw-field" style={{ flex: 1 }}>
          <span className="sw-label">{t('add.name')}</span>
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
          <span className="sw-label">{t('add.copies')}</span>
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
          {nameErr ?? (tooMany ? t('add.tooMany', { count: remainingSlots }) : t('add.copiesHint', { name: name || 'name', count: copies }))}
        </div>
      )}

      <div className="sw-field">
        <span className="sw-label">{t('add.workspace')}</span>
        <div className="sw-segmented" role="radiogroup" aria-label={t('add.workspace')}>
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
              {t(w.labelKey)}
            </button>
          ))}
        </div>
        {wsHint && <span className="sw-field-help">{wsHint}</span>}
      </div>

      <div className="sw-field-row">
        <label className="sw-field" style={{ flex: 1, minWidth: 0 }}>
          <span className="sw-label">{t('add.model')}</span>
          <select className="sw-input" value={model} onChange={e => { setModel(e.target.value) }}>
            <option value="">{t('add.modelDefault')}</option>
            {models.map(m => <option key={m.display} value={m.display}>{m.display}</option>)}
          </select>
        </label>
        <label className="sw-field" style={{ flex: 1, minWidth: 0 }}>
          <span className="sw-label">{t('add.context')}</span>
          <select className="sw-input" value={fork} onChange={e => { setFork(e.target.value) }}>
            <option value="">{t('add.contextFresh')}</option>
            {forkable.map(n => <option key={n} value={n}>{t('add.contextFork', { name: n })}</option>)}
          </select>
        </label>
      </div>

      <label className="sw-field">
        <span className="sw-label">{t('add.brief')} <span className="sw-muted">{t('add.briefPublic')}</span></span>
        <textarea
          className="sw-input sw-textarea"
          placeholder={t('add.briefPlaceholder')}
          value={brief}
          onChange={e => { setBrief(e.target.value) }}
        />
      </label>

      <div className="sw-sheet-foot">
        <span className="sw-muted sw-small"><kbd>⌘ Enter</kbd> {t('add.spawnHint')}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="sw-btn" onClick={onClose}>{t('add.cancel')}</button>
          <button type="submit" className="sw-btn sw-btn-primary" disabled={!valid || busy}>
            {busy ? t('add.spawning') : copies > 1 ? t('add.spawnMany', { count: copies }) : t('add.spawn')}
          </button>
        </div>
      </div>
    </form>
  )
}
