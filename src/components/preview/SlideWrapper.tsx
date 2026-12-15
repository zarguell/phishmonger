import React, { useRef, forwardRef } from 'react'
import type { ScoringData } from '../../types/scoring'
import { calculateDifficulty, getDifficultyBadge } from '../../utils/scoring'
import type { LayoutTemplate } from '../../types/visualizer'

interface SlideWrapperProps {
  children: React.ReactNode
  scoring?: ScoringData
  showBadge?: boolean
  layoutTemplate?: LayoutTemplate
  compactAnnotations?: boolean
  dimensions?: { width: number; height: number }
  aspectScaleFactor?: number
}

export const SlideWrapper = forwardRef<HTMLDivElement, SlideWrapperProps>(
  ({ children, scoring, showBadge = true, layoutTemplate = 'balanced', compactAnnotations = false, dimensions, aspectScaleFactor = 1 }, ref) => {
    const internalRef = useRef<HTMLDivElement>(null)
    const containerRef = (ref as React.RefObject<HTMLDivElement>) || internalRef

    const classNames = ['slide-wrapper', layoutTemplate]
    if (compactAnnotations) classNames.push('compact-annotations')

    let badge: { letter: string; color: string; title: string; sub: string } | null = null
    if (scoring && showBadge) {
      const difficulty = calculateDifficulty(scoring)
      const badgeData = getDifficultyBadge(difficulty)
      const totalCues = scoring.visualCues + scoring.languageCues
      const cueZone = totalCues <= 8 ? 'Low (1-8)' : totalCues <= 14 ? 'Medium (9-14)' : 'High (15+)'
      const alignmentZone = scoring.premiseAlignment <= 2 ? 'Low' : scoring.premiseAlignment === 3 ? 'Medium' : 'High'

      badge = {
        letter: badgeData.letter,
        color: badgeData.color,
        title: `NIST Phish Scale · ${badgeData.label}`,
        sub: `Cues (${totalCues}): ${cueZone} • Alignment: ${alignmentZone}`,
      }
    }

    return (
      <div
        ref={containerRef}
        className={classNames.join(' ')}
        style={dimensions ? {
          '--slide-width': `${dimensions.width}px`,
          '--slide-height': `${dimensions.height}px`,
          '--aspect-ratio-scale': aspectScaleFactor.toString(),
        } as React.CSSProperties : undefined}
      >
        {children}
        {badge && (
          <div className="difficulty-badge-overlay">
            <div className="difficulty-badge-letter" style={{ background: badge.color }}>{badge.letter}</div>
            <div>
              <div className="difficulty-badge-title">{badge.title}</div>
              <div className="difficulty-badge-sub">{badge.sub}</div>
            </div>
          </div>
        )}
      </div>
    )
  }
)

SlideWrapper.displayName = 'SlideWrapper'
