import { useMemo, useState } from 'react'
import type { Annotation, PersuasionPrinciple, Technique } from '../types/annotations'
import type { CustomTechnique } from '../types/library'
import techniques from '../data/techniques.json'
import persuasionPrinciples from '../data/persuasion.json'
import { useCustomTechniques } from '../hooks/useCustomTechniques'
import { CustomTechniqueEditor } from './library/CustomTechniqueEditor'
import { getInspectorLures } from '../utils/lures'
import type { LureEntry } from '../utils/lures'

interface LureInspectorProps {
  htmlSource: string
  annotations: Record<string, Annotation>
  selectedLureId: string | null
  onSelectLure: (lureId: string | null) => void
  onUpdateAnnotation: (lureId: string, updates: Partial<Annotation>) => void
  onRemoveLure: (lureId: string) => void
}

export function LureInspector({
  htmlSource,
  annotations,
  selectedLureId,
  onSelectLure,
  onUpdateAnnotation,
  onRemoveLure,
}: LureInspectorProps) {
  const { addCustomTechnique, getAllTechniques } = useCustomTechniques()
  const [creatingForLure, setCreatingForLure] = useState<string | null>(null)

  const allTechniques = useMemo(() => getAllTechniques(techniques as Technique[]), [getAllTechniques])
  const lures = useMemo(() => getInspectorLures(htmlSource, annotations), [htmlSource, annotations])

  const handleCreateTechnique = (
    techniqueData: Omit<CustomTechnique, 'id' | 'isCustom' | 'createdAt'>
  ) => {
    const newId = addCustomTechnique(techniqueData)
    if (creatingForLure) {
      onUpdateAnnotation(creatingForLure, { techniqueId: newId })
    }
  }

  const renderCard = (lure: LureEntry) => {
    const annotation = annotations[lure.id]
    const isActive = selectedLureId === lure.id
    const techniqueExists = !annotation?.techniqueId ||
      allTechniques.some(t => t.id === annotation.techniqueId)
    const principle = persuasionPrinciples.find(
      (p: PersuasionPrinciple) => p.id === annotation?.persuasionPrincipleId
    )

    const summaryTitle = annotation?.title || lure.text || 'Untitled lure'
    const summarySub = annotation
      ? [annotation.techniqueId, principle?.name].filter(Boolean).join(' · ') || 'No tags yet'
      : 'Not annotated yet'

    return (
      <li className={`ann-card ${isActive ? 'active' : ''}`} data-lure={lure.id}>
        <div
          className="ann-summary"
          role="button"
          tabIndex={0}
          onClick={() => onSelectLure(isActive ? null : lure.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectLure(isActive ? null : lure.id)
            }
          }}
        >
          <span className={`num-badge ${annotation ? '' : 'muted'}`}>{lure.number ?? '*'}</span>
          <div className="ann-summary-text">
            <div className="ann-summary-title">{summaryTitle}</div>
            <div className="ann-summary-sub">{summarySub}</div>
          </div>
          <svg className="chev" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2.5l4 3.5-4 3.5" /></svg>
        </div>
        <div className="ann-body">
          <div className="field">
            <label htmlFor={`title-${lure.id}`}>Title</label>
            <input
              id={`title-${lure.id}`}
              className="input"
              value={annotation?.title || ''}
              onChange={(e) => onUpdateAnnotation(lure.id, { title: e.target.value })}
              placeholder="Optional title..."
            />
          </div>

          <div className="field">
            <label htmlFor={`technique-${lure.id}`}>Technique — what the attacker does</label>
            {annotation?.techniqueId && !techniqueExists && (
              <div className="ann-inline-error">
                Technique not found: {annotation.techniqueId}. Select a different technique.
              </div>
            )}
            <div className="tech-picker-row">
              <select
                id={`technique-${lure.id}`}
                className="select"
                value={annotation?.techniqueId || ''}
                onChange={(e) => onUpdateAnnotation(lure.id, { techniqueId: e.target.value || undefined })}
              >
                <option value="">Select technique...</option>
                {allTechniques.map(technique => (
                  <option key={technique.id} value={technique.id}>
                    {'isCustom' in technique && technique.isCustom ? '[Custom] ' : ''}{technique.id} · {technique.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCreatingForLure(lure.id)}
                title="Create custom technique"
                aria-label="Create custom technique"
              >
                +
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor={`persuasion-${lure.id}`}>Persuasion principle — why it works</label>
            <select
              id={`persuasion-${lure.id}`}
              className="select"
              value={annotation?.persuasionPrincipleId || ''}
              onChange={(e) => onUpdateAnnotation(lure.id, { persuasionPrincipleId: e.target.value || undefined })}
            >
              <option value="">Select principle...</option>
              {persuasionPrinciples.map((p: PersuasionPrinciple) => (
                <option key={p.id} value={p.id}>{p.id} · {p.name}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={`explanation-${lure.id}`}>Analyst notes</label>
            <textarea
              id={`explanation-${lure.id}`}
              className="textarea"
              rows={4}
              value={annotation?.explanation || ''}
              onChange={(e) => onUpdateAnnotation(lure.id, { explanation: e.target.value })}
              placeholder="Enter your analysis..."
            />
          </div>

          <button
            type="button"
            className="remove-link"
            onClick={() => onRemoveLure(lure.id)}
          >
            Remove annotation
          </button>
        </div>
      </li>
    )
  }

  return (
    <>
      <section className="insp-section">
        <div className="insp-head">
          <span className="label-mono">Annotations</span>
          <span className="count">{lures.length} {lures.length === 1 ? 'lure' : 'lures'}</span>
        </div>
        {lures.length === 0 ? (
          <p className="lure-empty">No lures yet. Select text in the email preview and click “Mark lure”.</p>
        ) : (
          <ol className="ann-list">{lures.map(renderCard)}</ol>
        )}
      </section>
      <CustomTechniqueEditor
        isOpen={creatingForLure !== null}
        onClose={() => setCreatingForLure(null)}
        onSave={handleCreateTechnique}
        existingIds={allTechniques.map(t => t.id)}
      />
    </>
  )
}
