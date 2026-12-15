import { useState, useRef, useEffect } from 'react'
import type { Annotation } from '../../types/annotations'
import type { ScoringData } from '../../types/scoring'
import type { AspectRatio, LayoutTemplate } from '../../types/visualizer'
import { SlideWrapper } from './SlideWrapper'
import { EmailColumn } from './EmailColumn'
import { AnnotationColumn } from './AnnotationColumn'
import { ArrowStyleSelector } from '../visualizer/ArrowStyleSelector'
import { AspectRatioSelector } from '../visualizer/AspectRatioSelector'
import { LayoutTemplateSelector } from '../visualizer/LayoutTemplateSelector'
import { VisibilityToggles } from '../visualizer/VisibilityToggles'
import { ExportButton } from '../export/ExportButton'

const BASE_WIDTH = 1600

const ASPECT_RATIOS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: BASE_WIDTH, height: Math.round(BASE_WIDTH * 9 / 16) },
  '2:1': { width: BASE_WIDTH, height: Math.round(BASE_WIDTH / 2) },
  '4:3': { width: BASE_WIDTH, height: Math.round(BASE_WIDTH * 3 / 4) },
  '21:9': { width: BASE_WIDTH, height: Math.round(BASE_WIDTH * 9 / 21) },
}

interface SlidePreviewViewProps {
  htmlSource: string
  annotations: Record<string, Annotation>
  scoring: ScoringData
  fontFamily?: string
  projectTitle: string
  aspectRatio: AspectRatio
  onAspectRatioChange: (ratio: AspectRatio) => void
  layoutTemplate: LayoutTemplate
  onLayoutTemplateChange: (template: LayoutTemplate) => void
  arrowStyle: string
  onArrowStyleChange: (style: string) => void
  showTags: boolean
  onShowTagsChange: (show: boolean) => void
  showBadge: boolean
  onShowBadgeChange: (show: boolean) => void
}

export function SlidePreviewView({
  htmlSource,
  annotations,
  scoring,
  fontFamily,
  projectTitle,
  aspectRatio,
  onAspectRatioChange,
  layoutTemplate,
  onLayoutTemplateChange,
  arrowStyle,
  onArrowStyleChange,
  showTags,
  onShowTagsChange,
  showBadge,
  onShowBadgeChange,
}: SlidePreviewViewProps) {
  const [scaleMode, setScaleMode] = useState<'fit' | 'scroll'>('fit')
  const [scale, setScale] = useState(1)
  const slideWrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)

  const dimensions = ASPECT_RATIOS[aspectRatio]
  const aspectScaleFactor = dimensions.height / 900

  useEffect(() => {
    if (scaleMode !== 'fit') {
      setScale(1)
      return
    }
    const updateScale = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const style = getComputedStyle(canvas)
      const paddingX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      const paddingY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      const availableWidth = canvas.clientWidth - paddingX
      const availableHeight = canvas.clientHeight - paddingY
      const next = Math.min(availableWidth / dimensions.width, availableHeight / dimensions.height, 1)
      setScale(Math.max(next, 0.05))
    }
    updateScale()
    window.addEventListener('resize', updateScale)
    return () => window.removeEventListener('resize', updateScale)
  }, [scaleMode, dimensions])

  return (
    <>
      <div className="slide-toolbar">
        <div className="tool-group">
          <span>Aspect</span>
          <AspectRatioSelector currentRatio={aspectRatio} onRatioChange={onAspectRatioChange} compact />
        </div>
        <div className="tool-group">
          <span>Layout</span>
          <LayoutTemplateSelector currentTemplate={layoutTemplate} onTemplateChange={onLayoutTemplateChange} compact />
        </div>
        <div className="tool-group">
          <span>Badges</span>
          <ArrowStyleSelector currentStyle={arrowStyle} onStyleChange={onArrowStyleChange} compact />
        </div>
        <div className="tool-group">
          <span>Slide shows</span>
          <VisibilityToggles
            showTags={showTags}
            onTagsToggle={onShowTagsChange}
            showNistBadge={showBadge}
            onNistBadgeToggle={onShowBadgeChange}
            compact
          />
        </div>
        <div className="tool-group">
          <span>Zoom</span>
          <div className="tool-options" role="group" aria-label="Zoom mode">
            <button
              type="button"
              className={scaleMode === 'fit' ? 'active' : ''}
              aria-pressed={scaleMode === 'fit'}
              onClick={() => setScaleMode('fit')}
            >Fit</button>
            <button
              type="button"
              className={scaleMode === 'scroll' ? 'active' : ''}
              aria-pressed={scaleMode === 'scroll'}
              onClick={() => setScaleMode('scroll')}
            >Full size</button>
          </div>
        </div>
        <div className="toolbar-right">
          <ExportButton slideWrapperRef={slideWrapperRef} projectTitle={projectTitle} />
        </div>
      </div>
      <div className={`canvas ${scaleMode === 'scroll' ? 'canvas-full' : ''}`} ref={canvasRef}>
        <div className="slide-stage" style={{ '--slide-scale': scale } as React.CSSProperties}>
          <SlideWrapper
            ref={slideWrapperRef}
            scoring={scoring}
            showBadge={showBadge}
            layoutTemplate={layoutTemplate}
            dimensions={dimensions}
            aspectScaleFactor={aspectScaleFactor}
          >
            <EmailColumn
              htmlSource={htmlSource}
              annotations={annotations}
              arrowStyle={arrowStyle}
              fontFamily={fontFamily}
            />
            <AnnotationColumn
              annotations={annotations}
              arrowStyle={arrowStyle}
              showTags={showTags}
            />
          </SlideWrapper>
        </div>
      </div>
    </>
  )
}
