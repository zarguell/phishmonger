import type { RefObject } from 'react'
import { useState } from 'react'
import { exportSlideAsPNG, generateExportFilename } from '../../utils/export'

interface ExportButtonProps {
  slideWrapperRef: RefObject<HTMLDivElement | null>
  projectTitle?: string
  disabled?: boolean
}

export function ExportButton({
  slideWrapperRef,
  projectTitle,
  disabled = false,
}: ExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleExport = async () => {
    if (!slideWrapperRef.current) {
      setError('Slide not ready')
      return
    }

    setIsExporting(true)
    setError(null)

    try {
      const filename = generateExportFilename(projectTitle)
      await exportSlideAsPNG(slideWrapperRef.current, filename)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
      console.error('Export error:', err)
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <>
      <button
        onClick={handleExport}
        disabled={disabled || isExporting}
        className="btn btn-dark"
        type="button"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 1.5v7M4 5.5 7 8.5 10 5.5M2 10.5v1a1 1 0 0 1 1 1h8a1 1 0 0 1 1-1v-1" /></svg>
        {isExporting ? 'Exporting…' : 'Export PNG'}
      </button>
      {error && <div className="export-error">{error}</div>}
    </>
  )
}
