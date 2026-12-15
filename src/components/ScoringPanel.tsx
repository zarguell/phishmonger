import type { ScoringData } from '../types/scoring'
import { calculateDifficulty, getDifficultyBadge } from '../utils/scoring'

interface NistScorePanelProps {
  scoring: ScoringData
  onUpdate: (updates: Partial<ScoringData>) => void
  showBadge: boolean
  onBadgeToggle: (show: boolean) => void
}

export function NistScorePanel({ scoring, onUpdate, showBadge, onBadgeToggle }: NistScorePanelProps) {
  const difficulty = calculateDifficulty(scoring)
  const badge = getDifficultyBadge(difficulty)
  const totalCues = scoring.visualCues + scoring.languageCues

  const zoneClass = difficulty === 'hard' ? 'hard' : difficulty === 'easy' ? 'easy' : ''

  return (
    <section className="insp-section">
      <div className="insp-head">
        <span className="label-mono">NIST Phish Scale</span>
        <span className="count">Cues + premise</span>
      </div>
      <div className="score-card">
        <div className="score-top">
          <div className={`score-letter ${zoneClass}`}>{badge.letter}</div>
          <div>
            <div className="score-zone">{badge.label}</div>
            <div className="score-sub">
              {totalCues} {totalCues === 1 ? 'cue' : 'cues'} · premise alignment {scoring.premiseAlignment} / 5
            </div>
          </div>
        </div>
        <div className="score-rows">
          <div className="score-row">
            <span className="score-row-label">Visual cues</span>
            <div className="stepper">
              <button
                type="button"
                onClick={() => onUpdate({ visualCues: Math.max(0, scoring.visualCues - 1) })}
                aria-label="Decrement Visual Cues"
              >−</button>
              <b>{scoring.visualCues}</b>
              <button
                type="button"
                onClick={() => onUpdate({ visualCues: scoring.visualCues + 1 })}
                aria-label="Increment Visual Cues"
              >+</button>
            </div>
          </div>
          <div className="score-row">
            <span className="score-row-label">Language cues</span>
            <div className="stepper">
              <button
                type="button"
                onClick={() => onUpdate({ languageCues: Math.max(0, scoring.languageCues - 1) })}
                aria-label="Decrement Language Cues"
              >−</button>
              <b>{scoring.languageCues}</b>
              <button
                type="button"
                onClick={() => onUpdate({ languageCues: scoring.languageCues + 1 })}
                aria-label="Increment Language Cues"
              >+</button>
            </div>
          </div>
          <div>
            <div className="score-row">
              <span className="score-row-label">Premise alignment</span>
              <span className="slider-value">{scoring.premiseAlignment}</span>
            </div>
            <div className="slider-line">
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={scoring.premiseAlignment}
                onChange={(e) => onUpdate({ premiseAlignment: Number(e.target.value) })}
                aria-label="Premise alignment"
              />
            </div>
            <div className="slider-scale"><span>1 · weak premise</span><span>5 · strong premise</span></div>
          </div>
        </div>
      </div>
      <label className="check-row">
        <input
          type="checkbox"
          checked={showBadge}
          onChange={(e) => onBadgeToggle(e.target.checked)}
        />
        Show difficulty badge on exported slide
      </label>
    </section>
  )
}
