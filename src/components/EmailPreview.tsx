import { useRef, useMemo, useEffect } from 'react'
import { sanitizeHtml } from '../utils/sanitizeHtml'
import { stripAnnotationBadges } from '../utils/cleanHtmlExport'
import { renderNumberedEmailHtml } from '../utils/lures'
import { getEmailFontStack } from '../utils/fonts'
import type { Annotation } from '../types/annotations'

interface EmailPreviewProps {
  htmlSource: string
  annotations: Record<string, Annotation>
  selectedLureId: string | null
  onSelectLure: (lureId: string) => void
  onUpdate: (newHtml: string, newLureId?: string) => void
  fontFamily?: string
}

export function EmailPreview({
  htmlSource,
  annotations,
  selectedLureId,
  onSelectLure,
  onUpdate,
  fontFamily,
}: EmailPreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null)

  const numberedHtml = useMemo(
    () => sanitizeHtml(renderNumberedEmailHtml(htmlSource, annotations)),
    [htmlSource, annotations]
  )

  useEffect(() => {
    const root = previewRef.current
    if (!root) return
    root.querySelectorAll('.lure-selected').forEach(el => el.classList.remove('lure-selected'))
    if (!selectedLureId) return
    root.querySelectorAll('[data-lure-id]').forEach(el => {
      if (el.getAttribute('data-lure-id') === selectedLureId) el.classList.add('lure-selected')
    })
    root.querySelectorAll('[data-annotation-number]').forEach(el => {
      if (el.getAttribute('data-badge-for') === selectedLureId) el.classList.add('lure-selected')
    })
  }, [selectedLureId, numberedHtml])

  const handleMarkLure = () => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return

    const range = selection.getRangeAt(0)
    if (!previewRef.current?.contains(range.commonAncestorContainer)) {
      return
    }

    const lureId = crypto.randomUUID()
    const span = document.createElement('span')
    span.setAttribute('data-lure-id', lureId)
    span.className = 'lure-mark'

    try {
      range.surroundContents(span)
    } catch {
      wrapRangeWithLure(range, lureId)
    }

    const updatedHtml = previewRef.current?.innerHTML
    if (updatedHtml) {
      onUpdate(stripAnnotationBadges(updatedHtml), lureId)
    }
    selection.removeAllRanges()
    onSelectLure(lureId)
  }

  /** Wraps cross-element selections by splitting text nodes at range boundaries. */
  const wrapRangeWithLure = (range: Range, lureId: string) => {
    if (!previewRef.current) return

    const wrapper = document.createElement('span')
    wrapper.setAttribute('data-lure-id', lureId)
    wrapper.className = 'lure-mark'

    const nodes: { node: Text; start?: number; end?: number }[] = []
    const walker = document.createTreeWalker(previewRef.current, NodeFilter.SHOW_TEXT)

    let node = walker.nextNode() as Text | null
    while (node) {
      if (range.intersectsNode(node)) {
        const isStart = range.startContainer === node
        const isEnd = range.endContainer === node
        const fullySelected =
          isStart && isEnd && range.startOffset === 0 && range.endOffset === node.length

        if (fullySelected) {
          nodes.push({ node })
        } else if (isStart && isEnd) {
          nodes.push({ node, start: range.startOffset, end: range.endOffset })
        } else if (isStart) {
          nodes.push({ node, start: range.startOffset })
        } else if (isEnd) {
          nodes.push({ node, end: range.endOffset })
        } else {
          nodes.push({ node })
        }
      }
      node = walker.nextNode() as Text | null
    }

    nodes.forEach(({ node: textNode, start, end }) => {
      if (start === undefined && end === undefined) {
        const clone = wrapper.cloneNode() as HTMLSpanElement
        textNode.parentNode?.insertBefore(clone, textNode)
        clone.appendChild(textNode)
        return
      }

      const splitBefore = start ?? 0
      const splitAfter = end ?? textNode.length
      if (splitBefore > 0) {
        textNode.splitText(splitBefore)
      }
      const target = splitBefore > 0 ? textNode.nextSibling : textNode
      if (!target) return

      const targetText = target as Text
      if (splitAfter - splitBefore < targetText.length) {
        targetText.splitText(splitAfter - splitBefore)
      }
      const clone = wrapper.cloneNode() as HTMLSpanElement
      target.parentNode?.insertBefore(clone, target)
      clone.appendChild(target)
    })
  }

  const handleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement
    const lureEl = target.closest('[data-lure-id]') as HTMLElement | null
    const badgeEl = target.closest('[data-annotation-number]') as HTMLElement | null
    const lureId = lureEl?.getAttribute('data-lure-id') || badgeEl?.getAttribute('data-badge-for')
    if (lureId) {
      onSelectLure(lureId)
    }
  }

  const hasContent = htmlSource.replace(/<[^>]*>/g, '').trim().length > 0

  return (
    <>
      <div className="pane-head">
        <div>
          <h2>Email preview</h2>
          <p className="hint">Select text, then mark it as a lure.</p>
        </div>
        <div className="pane-actions">
          <button className="btn btn-dark" id="markLure" type="button" onClick={handleMarkLure}>
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6.5 1.5v10M1.5 6.5h10" /></svg>
            Mark lure
          </button>
        </div>
      </div>
      {hasContent ? (
        <article
          ref={previewRef}
          className="email-doc"
          style={{ fontFamily: getEmailFontStack(fontFamily) }}
          onClick={handleClick}
          dangerouslySetInnerHTML={{ __html: numberedHtml }}
        />
      ) : (
        <div className="preview-empty">Paste or write a phishing email on the left to preview it here.</div>
      )}
    </>
  )
}
