import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { SwarmModelOption, SwarmWorkspaceMode } from '../shared/types.ts'
import { fallbackTranslate, formatEffortLabel, type SwarmLocaleKey, type SwarmTranslate } from './locales.ts'
import { Icon, resolveEffortOptions, workerNameError } from './ui.tsx'

export interface AddWorkerRequest {
  readonly name: string
  readonly brief: string
  readonly workspace: SwarmWorkspaceMode
  readonly model?: string
  readonly reasoningEffort?: string
  readonly fork?: string
  readonly isolated?: boolean
  readonly readOnly?: boolean
  readonly n?: number
}

export interface AddWorkerSheetProps {
  readonly models: readonly SwarmModelOption[]
  readonly defaultModelDisplay?: string
  readonly forkable: readonly string[]
  readonly remainingSlots: number
  readonly busy: boolean
  readonly onSubmit: (req: AddWorkerRequest) => Promise<boolean>
  readonly onClose: () => void
  readonly t?: SwarmTranslate
}

const ISOLATED_CONTEXT_VALUE = '__isolated__'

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
  const { models, defaultModelDisplay, forkable, remainingSlots, busy, onSubmit, onClose, t = fallbackTranslate } = props
  const [name, setName] = useState('')
  const [brief, setBrief] = useState('')
  const [workspace, setWorkspace] = useState<SwarmWorkspaceMode>('inherit')
  const [model, setModel] = useState('')
  const [reasoningEffort, setReasoningEffort] = useState('')
  const [contextMode, setContextMode] = useState('')
  const [readOnly, setReadOnly] = useState(false)
  const [copies, setCopies] = useState(1)
  const nameRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => { nameRef.current?.focus() }, [])

  const effectiveModelDisplay = model || defaultModelDisplay
  const effortOptions = useMemo(
    () => resolveEffortOptions(effectiveModelDisplay, models),
    [effectiveModelDisplay, models],
  )

  useEffect(() => {
    if (reasoningEffort && !effortOptions.includes(reasoningEffort)) {
      setReasoningEffort('')
    }
  }, [effortOptions, reasoningEffort])

  const nameErr = workerNameError(copies > 1 ? `${name}-${copies}` : name)
  const tooMany = copies > remainingSlots
  const valid = name.length > 0 && !nameErr && brief.trim().length > 0 && !tooMany && remainingSlots > 0

  const submit = async (): Promise<void> => {
    if (!valid || busy) return
    const isolated = contextMode === ISOLATED_CONTEXT_VALUE
    const forkTarget = !isolated && contextMode ? contextMode : undefined
    const ok = await onSubmit({
      name,
      brief: brief.trim(),
      workspace: readOnly ? 'inherit' : workspace,
      ...(model ? { model } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
      ...(forkTarget ? { fork: forkTarget } : {}),
      ...(isolated ? { isolated: true } : {}),
      ...(readOnly ? { readOnly: true } : {}),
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
              disabled={readOnly && w.value !== 'inherit'}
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
        {effortOptions.length > 0 && (
          <label className="sw-field" style={{ width: 108, flexShrink: 0 }}>
            <span className="sw-label">{t('add.effort')}</span>
            <select className="sw-input" value={reasoningEffort} onChange={e => { setReasoningEffort(e.target.value) }}>
              <option value="">{t('add.effortDefault')}</option>
              {effortOptions.map(level => (
                <option key={level} value={level}>{formatEffortLabel(level, t)}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <label className="sw-field">
        <span className="sw-label">{t('add.context')}</span>
        <select className="sw-input" value={contextMode} onChange={e => { setContextMode(e.target.value) }}>
          <option value="">{t('add.contextFresh')}</option>
          <option value={ISOLATED_CONTEXT_VALUE}>{t('add.contextIsolated')}</option>
          {forkable.map(n => <option key={n} value={n}>{t('add.contextFork', { name: n })}</option>)}
        </select>
      </label>

      <div className="sw-field">
        <label className="sw-check">
          <input
            type="checkbox"
            checked={readOnly}
            onChange={e => {
              const checked = e.target.checked
              setReadOnly(checked)
              if (checked) setWorkspace('inherit')
            }}
          />
          <span>{t('add.readOnly')}</span>
        </label>
        <span className="sw-field-help">{t('add.readOnlyHint')}</span>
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
