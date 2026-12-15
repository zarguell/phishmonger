import type { Annotation } from '../../types/annotations'
import techniques from '../../data/techniques.json' with { type: 'json' }
import persuasionPrinciples from '../../data/persuasion.json' with { type: 'json' }
import { useCustomTechniques } from '../../hooks/useCustomTechniques'
import { useMemo } from 'react'
import type { Technique } from '../../types/annotations'

interface AnnotationCardProps {
  annotation: Annotation
  annotationNumber?: number
  arrowStyle?: string
  showTags?: boolean
}

export function AnnotationCard({
  annotation,
  annotationNumber,
  arrowStyle = 'classic',
  showTags = true,
}: AnnotationCardProps) {
  const { getAllTechniques } = useCustomTechniques()
  const allTechniques = useMemo(() => getAllTechniques(techniques as Technique[]), [getAllTechniques])

  const technique = annotation.techniqueId
    ? allTechniques.find(t => t.id === annotation.techniqueId)
    : undefined
  const principle = annotation.persuasionPrincipleId
    ? persuasionPrinciples.find((p: { id: string; name: string }) => p.id === annotation.persuasionPrincipleId)
    : undefined

  const techniqueLabel = annotation.techniqueId
    ? technique
      ? `${annotation.techniqueId} · ${technique.name}`
      : annotation.techniqueId
    : ''
  const principleLabel = principle
    ? `${annotation.persuasionPrincipleId} · ${principle.name}`
    : annotation.persuasionPrincipleId || ''

  return (
    <div className="annotation-card" data-card-id={annotation.lureId}>
      {annotationNumber && (
        <div className={`arrow-badge arrow-${arrowStyle}`}>
          <span>{annotationNumber}</span>
        </div>
      )}
      <div>
        {annotation.title && <div className="annotation-title">{annotation.title}</div>}
        {showTags && (techniqueLabel || principleLabel) && (
          <div className="annotation-tags">
            {techniqueLabel && <span className="mitre-tag">{techniqueLabel}</span>}
            {principleLabel && <span className="persuasion-tag">{principleLabel}</span>}
          </div>
        )}
        <div className="annotation-description">{annotation.explanation}</div>
      </div>
    </div>
  )
}
