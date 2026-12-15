import type { Annotation } from '../types/annotations'

export interface LureEntry {
  id: string
  text: string
  annotation?: Annotation
  number?: number
}

/**
 * Extract lures from HTML in document order, grouping spans by lure id.
 */
export function extractLures(htmlSource: string): { id: string; text: string }[] {
  const parser = new DOMParser()
  const doc = parser.parseFromString(htmlSource, 'text/html')
  const lureMap = new Map<string, string>()

  doc.querySelectorAll('[data-lure-id]').forEach(el => {
    const id = el.getAttribute('data-lure-id')
    if (!id) return
    lureMap.set(id, (lureMap.get(id) || '') + (el.textContent || ''))
  })

  return Array.from(lureMap.entries()).map(([id, text]) => ({ id, text }))
}

/**
 * Annotated lure ids in display order (manualY then creation time).
 */
export function getOrderedAnnotationIds(annotations: Record<string, Annotation>): string[] {
  return Object.values(annotations)
    .sort((a, b) => {
      const aY = a.manualY ?? Infinity
      const bY = b.manualY ?? Infinity
      if (aY !== Infinity && bY !== Infinity) return aY - bY
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    })
    .map(a => a.lureId)
}

/**
 * Lures for the inspector: annotated lures in display order, then unannotated
 * lures in document order. Annotated lures carry their 1-based number.
 */
export function getInspectorLures(
  htmlSource: string,
  annotations: Record<string, Annotation>
): LureEntry[] {
  const lures = extractLures(htmlSource)
  const byId = new Map(lures.map(l => [l.id, l]))
  const entries: LureEntry[] = []
  const seen = new Set<string>()

  getOrderedAnnotationIds(annotations).forEach((id, index) => {
    const annotation = annotations[id]
    if (!annotation) return
    seen.add(id)
    entries.push({
      id,
      text: byId.get(id)?.text || '',
      annotation,
      number: index + 1,
    })
  })

  lures.forEach(lure => {
    if (seen.has(lure.id)) return
    entries.push({ id: lure.id, text: lure.text, annotation: annotations[lure.id] })
  })

  return entries
}

/**
 * Render sanitized email HTML with numbered annotation badges inserted after
 * annotated lure marks. Badges are display-only; stripAnnotationBadges()
 * removes them before touching source HTML.
 */
export function renderNumberedEmailHtml(
  htmlSource: string,
  annotations: Record<string, Annotation>
): string {
  const parser = new DOMParser()
  const doc = parser.parseFromString(htmlSource, 'text/html')
  const order = getOrderedAnnotationIds(annotations)

  order.forEach((lureId, index) => {
    if (!annotations[lureId]) return
    const lure = doc.querySelector(`[data-lure-id="${CSS.escape(lureId)}"]`)
    if (!lure) return

    const badge = doc.createElement('span')
    badge.className = 'lure-badge'
    badge.setAttribute('data-annotation-number', String(index + 1))
    badge.setAttribute('data-badge-for', lureId)
    badge.textContent = String(index + 1)
    badge.setAttribute('aria-hidden', 'true')
    lure.parentNode?.insertBefore(badge, lure.nextSibling)
  })

  return doc.body.innerHTML
}
