import { useEffect, useMemo, useState } from 'react'
import type { CampaignInput } from '../../types/campaign'
import type { DifficultyLevel } from '../../types/scoring'
import { LIBRARY_PHISHES, getLibraryDifficulty } from '../../utils/library'
import {
  planCampaign,
  getNextMondayIsoDate,
  getTodayIsoDate,
} from '../../utils/campaignPlanner'
import { getDifficultyBadge, calculateDifficulty } from '../../utils/scoring'

interface CampaignPlannerModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (campaign: CampaignInput) => Promise<void>
}

const DIFFICULTY_ORDER: DifficultyLevel[] = ['easy', 'moderate', 'hard']

export function CampaignPlannerModal({ isOpen, onClose, onImport }: CampaignPlannerModalProps) {
  const [name, setName] = useState('')
  const [count, setCount] = useState(Math.min(8, LIBRARY_PHISHES.length))
  const [startDate, setStartDate] = useState(getNextMondayIsoDate())
  const [spacingDays, setSpacingDays] = useState(3)
  const [seed, setSeed] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const monthYear = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    setName(`Security Awareness — ${monthYear}`)
    setCount(Math.min(8, LIBRARY_PHISHES.length))
    setStartDate(getNextMondayIsoDate())
    setSpacingDays(3)
    setSeed(1)
    setError(null)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const maxCount = LIBRARY_PHISHES.length

  const plan = useMemo(() => {
    if (!isOpen) return []
    return planCampaign(
      LIBRARY_PHISHES,
      { count, startDate, spacingDays, seed },
      getLibraryDifficulty
    )
  }, [isOpen, count, startDate, spacingDays, seed])

  const mix = useMemo(() => {
    const counts: Record<DifficultyLevel, number> = { easy: 0, moderate: 0, hard: 0 }
    for (const phish of plan) {
      counts[calculateDifficulty(phish.scoring)] += 1
    }
    return counts
  }, [plan])

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Campaign name is required')
      return
    }
    if (plan.length === 0) {
      setError('Choose at least one phish')
      return
    }
    setIsSaving(true)
    try {
      const dates = plan.map(p => p.scheduledDate).filter((d): d is string => !!d)
      const start = dates[0] ?? startDate
      const end = dates[dates.length - 1] ?? startDate
      await onImport({
        name: name.trim(),
        description: `Generated from the free PhishMonger library: ${plan.length} ${plan.length === 1 ? 'phish' : 'phishes'} scheduled ${start} to ${end}, one every ${spacingDays} ${spacingDays === 1 ? 'day' : 'days'} (weekdays only).`,
        campaignPhishes: plan,
      })
      onClose()
    } catch (err) {
      console.error('Failed to create planned campaign:', err)
      setError('Failed to save campaign')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="modal modal-lg" role="dialog" aria-label="Plan campaign from library">
        <div className="modal-head">
          <h2>Plan campaign from library</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="modal-stack">
              <div className="field">
                <label htmlFor="planned-campaign-name">Campaign name <span className="required">*</span></label>
                <input
                  type="text"
                  id="planned-campaign-name"
                  className={`input ${error ? 'input-error' : ''}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="planner-grid">
                <div className="field">
                  <label htmlFor="planned-count">Phishes</label>
                  <input
                    type="number"
                    id="planned-count"
                    className="input"
                    min={1}
                    max={maxCount}
                    value={count}
                    onChange={(e) => {
                      const next = Number(e.target.value)
                      setCount(Number.isFinite(next) ? Math.min(maxCount, Math.max(1, Math.round(next))) : 1)
                    }}
                  />
                  <div className="field-hint">Library has {maxCount}; pick 1–{maxCount}.</div>
                </div>
                <div className="field">
                  <label htmlFor="planned-start">Start date</label>
                  <input
                    type="date"
                    id="planned-start"
                    className="input"
                    value={startDate}
                    min={getTodayIsoDate()}
                    onChange={(e) => setStartDate(e.target.value || getTodayIsoDate())}
                  />
                  <div className="field-hint">Weekends roll forward to Monday.</div>
                </div>
                <div className="field">
                  <label htmlFor="planned-spacing">Days between sends</label>
                  <input
                    type="number"
                    id="planned-spacing"
                    className="input"
                    min={1}
                    max={31}
                    value={spacingDays}
                    onChange={(e) => {
                      const next = Number(e.target.value)
                      setSpacingDays(Number.isFinite(next) ? Math.min(31, Math.max(1, Math.round(next))) : 1)
                    }}
                  />
                  <div className="field-hint">Calendar days; 1–3 keeps a sprint, 7 is weekly.</div>
                </div>
              </div>

              <div className="section-panel">
                <div className="section-head">
                  <h3>Scheduled plan</h3>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSeed(s => s + 1)}
                    title="Pick a different mix of phishes"
                  >
                    Shuffle
                  </button>
                </div>
                <div className="planner-mix">
                  {DIFFICULTY_ORDER.map(level => {
                    const badge = getDifficultyBadge(level)
                    return (
                      <span key={level} className="planner-mix-item">
                        <span className="lib-diff" style={{ color: badge.color, borderColor: badge.color }}>{badge.letter}</span>
                        {mix[level]} {badge.label.toLowerCase()}
                      </span>
                    )
                  })}
                  <span className="planner-mix-note">Balanced by difficulty, technique, persuasion, and tag overlap.</span>
                </div>
                <div className="phish-rows planner-rows">
                  {plan.map(phish => {
                    const difficulty = calculateDifficulty(phish.scoring)
                    const badge = getDifficultyBadge(difficulty)
                    const dateLabel = phish.scheduledDate
                      ? new Date(`${phish.scheduledDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                      : ''
                    return (
                      <div className="phish-row" key={phish.id}>
                        <span className="lib-diff" style={{ color: badge.color, borderColor: badge.color }}>{badge.letter}</span>
                        <span className="phish-row-title">{phish.metadata.title}</span>
                        <span className="planner-date">{dateLabel}</span>
                      </div>
                    )
                  })}
                </div>
                {plan.length > 0 && (
                  <div className="field-hint planner-range">
                    {plan.filter(p => p.scheduledDate).length} {plan.length === 1 ? 'send' : 'sends'} scheduled · weekdays only
                  </div>
                )}
              </div>

              {error && <div className="alert alert-error">{error}</div>}
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-dark" disabled={isSaving || plan.length === 0}>
              {isSaving ? 'Creating…' : 'Create campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
