import { useState } from 'react'
import type { CampaignPhish } from '../../types/campaign'
import { downloadCleanHtml, copyCleanHtmlToClipboard, generateCleanHtmlFilename } from '../../utils/cleanHtmlExport'
import { SlideWrapper } from '../preview/SlideWrapper'
import { EmailColumn } from '../preview/EmailColumn'
import { AnnotationColumn } from '../preview/AnnotationColumn'

interface ReadOnlyEditorProps {
  phish: CampaignPhish
  onBack: () => void
}

export function ReadOnlyEditor({ phish, onBack }: ReadOnlyEditorProps) {
  const [showAnnotations, setShowAnnotations] = useState(true)
  const hasContent = !!phish.htmlSource && phish.htmlSource.trim().length > 0

  const handleCopyHTML = async () => {
    try {
      await navigator.clipboard.writeText(phish.htmlSource)
      window.alert('HTML copied to clipboard!')
    } catch (error) {
      console.error('Failed to copy HTML:', error)
      window.alert('Failed to copy HTML')
    }
  }

  const handleDownloadCleanHTML = () => {
    downloadCleanHtml(phish.htmlSource, generateCleanHtmlFilename(phish.metadata.title))
  }

  const handleCopyCleanHTML = async () => {
    try {
      await copyCleanHtmlToClipboard(phish.htmlSource)
      window.alert('Clean HTML copied to clipboard!')
    } catch (error) {
      console.error('Failed to copy clean HTML:', error)
      window.alert('Failed to copy clean HTML')
    }
  }

  return (
    <div className="readonly">
      <div className="readonly-bar">
        <button type="button" className="btn" onClick={onBack}>← Back to carousel</button>
        <span className="readonly-title">{phish.metadata.title || 'Untitled Phish'}</span>
        <button type="button" className="btn btn-sm" onClick={() => setShowAnnotations(v => !v)}>
          {showAnnotations ? 'Hide annotations' : 'Show annotations'}
        </button>
        <button type="button" className="btn btn-sm" onClick={handleCopyHTML}>Copy HTML</button>
        <button type="button" className="btn btn-sm" onClick={handleDownloadCleanHTML}>Download clean HTML</button>
        <button type="button" className="btn btn-sm" onClick={handleCopyCleanHTML}>Copy clean HTML</button>
      </div>
      {!hasContent ? (
        <div className="readonly-empty">No email content available</div>
      ) : (
        <div className="readonly-canvas">
          <SlideWrapper
            scoring={phish.scoring}
            showBadge={!!phish.scoring && showAnnotations}
          >
            <EmailColumn
              htmlSource={phish.htmlSource}
              annotations={showAnnotations ? phish.annotations : {}}
              arrowStyle="classic"
              fontFamily={phish.metadata.fontFamily}
            />
            {showAnnotations && (
              <AnnotationColumn
                annotations={phish.annotations}
                arrowStyle="classic"
                showTags
              />
            )}
          </SlideWrapper>
        </div>
      )}
    </div>
  )
}
