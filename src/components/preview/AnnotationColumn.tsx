import type { Annotation } from '../../types/annotations'
import { AnnotationCard } from '../annotation/AnnotationCard'
import { getOrderedAnnotationIds } from '../../utils/lures'

interface AnnotationColumnProps {
  annotations: Record<string, Annotation>
  arrowStyle?: string
  showTags?: boolean
}

export function AnnotationColumn({ annotations, arrowStyle = 'classic', showTags = true }: AnnotationColumnProps) {
  const ids = getOrderedAnnotationIds(annotations)

  if (ids.length === 0) {
    return (
      <div className="annotation-column">
        <div className="ghost-card">No annotations yet. Highlight lures in Edit Mode to add them.</div>
      </div>
    )
  }

  return (
    <div className="annotation-column">
      {ids.map((id, index) => (
        <AnnotationCard
          key={id}
          annotation={annotations[id]}
          annotationNumber={index + 1}
          arrowStyle={arrowStyle}
          showTags={showTags}
        />
      ))}
    </div>
  )
}
