import type { Annotation } from '../../types/annotations'
import { renderNumberedEmailHtml } from '../../utils/lures'
import { sanitizeHtml } from '../../utils/sanitizeHtml'
import { getEmailFontStack } from '../../utils/fonts'

interface EmailColumnProps {
  htmlSource: string
  annotations: Record<string, Annotation>
  arrowStyle?: string
  fontFamily?: string
}

export function EmailColumn({ htmlSource, annotations, arrowStyle = 'classic', fontFamily }: EmailColumnProps) {
  const numbered = sanitizeHtml(renderNumberedEmailHtml(htmlSource, annotations))

  return (
    <div className="email-column">
      <div
        className="email-content"
        style={{ fontFamily: getEmailFontStack(fontFamily) }}
        dangerouslySetInnerHTML={{ __html: numbered }}
        data-arrow-style={arrowStyle}
      />
    </div>
  )
}
