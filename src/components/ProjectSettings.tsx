import { useEffect } from 'react'
import type { ProjectMetadata } from '../types/project'
import type { InputMode } from '../types/phish'
import { EMAIL_FONTS, getEmailFontStack } from '../utils/fonts'

interface ProjectSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  metadata: ProjectMetadata
  inputMode: InputMode
  onMetadataUpdate: (updates: Partial<ProjectMetadata>) => void
  onExportJSON: () => void
  onImportClick: () => void
  onOpenTechniqueLibrary: () => void
  onLoadSample: () => void
}

export function ProjectSettingsModal({
  isOpen,
  onClose,
  metadata,
  inputMode,
  onMetadataUpdate,
  onExportJSON,
  onImportClick,
  onOpenTechniqueLibrary,
  onLoadSample,
}: ProjectSettingsModalProps) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const formatDate = (isoString: string) => {
    const date = new Date(isoString)
    if (isNaN(date.getTime())) return isoString
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal modal-lg" role="dialog" aria-label="Phish settings">
        <div className="modal-head">
          <h2>Phish settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="settings-grid">
            <div className="field">
              <label htmlFor="project-title">Phish title</label>
              <input
                id="project-title"
                className="input"
                type="text"
                value={metadata.title || ''}
                onChange={e => onMetadataUpdate({ title: e.target.value })}
                placeholder="Enter phish title"
              />
            </div>
            <div className="field">
              <label htmlFor="project-author">Author</label>
              <input
                id="project-author"
                className="input"
                type="text"
                value={metadata.author || ''}
                onChange={e => onMetadataUpdate({ author: e.target.value })}
                placeholder="Enter author name"
              />
            </div>
            <div className="field">
              <label htmlFor="project-font">Email font</label>
              <select
                id="project-font"
                className="select"
                style={{ fontFamily: getEmailFontStack(metadata.fontFamily) }}
                value={metadata.fontFamily || EMAIL_FONTS[0].id}
                onChange={e => onMetadataUpdate({ fontFamily: e.target.value })}
              >
                {EMAIL_FONTS.map(font => (
                  <option key={font.id} value={font.id} style={{ fontFamily: font.stack }}>{font.label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Created</label>
              <div className="settings-date">{formatDate(metadata.createdAt)}</div>
            </div>
          </div>

          <div className="settings-block">
            <h3>Data</h3>
            <div className="field-hint" style={{ marginBottom: 10 }}>
              Current mode: {inputMode === 'html' ? 'HTML source' : 'Rich text'}. Data stays in this browser.
            </div>
            <div className="settings-actions">
              <button type="button" className="btn" onClick={onExportJSON}>Export phish JSON</button>
              <button type="button" className="btn" onClick={onImportClick}>Import phish</button>
              <button type="button" className="btn" onClick={onOpenTechniqueLibrary}>Manage techniques</button>
              <button type="button" className="btn" onClick={onLoadSample}>Load sample campaign</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
