import React, { useEffect, useState, useRef } from 'react'
import { importProjectJSON, type ProjectJSON } from '../../utils/storage'

interface PhishImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (project: ProjectJSON) => void
}

const PhishImportModal: React.FC<PhishImportModalProps> = ({ isOpen, onClose, onImport }) => {
  const [importError, setImportError] = useState<string | null>(null)
  const [importText, setImportText] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isOpen) {
      setImportError(null)
      setImportText('')
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const handleBackdropClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) onClose()
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setImportError(null)
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string
        onImport(importProjectJSON(content))
        onClose()
      } catch (error) {
        setImportError(error instanceof Error ? error.message : 'Failed to import file')
      }
    }
    reader.onerror = () => setImportError('Failed to read file')
    reader.readAsText(file)
  }

  const handleTextImport = () => {
    if (!importText.trim()) {
      setImportError('Please paste JSON content')
      return
    }
    setImportError(null)
    try {
      onImport(importProjectJSON(importText))
      onClose()
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Failed to import JSON')
    }
  }

  if (!isOpen) return null

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal" role="dialog" aria-label="Import phish">
        <div className="modal-head">
          <h2>Import phish</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-stack">
            <div className="field">
              <label>Import from file</label>
              <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileUpload} style={{ display: 'none' }} />
              <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                Choose JSON file
              </button>
            </div>
            <div className="field">
              <label htmlFor="phish-import-text">Or paste JSON</label>
              {importError && <div className="alert alert-error">{importError}</div>}
              <textarea
                id="phish-import-text"
                className="import-textarea"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste phish JSON here..."
              />
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-dark" onClick={handleTextImport} disabled={!importText.trim()}>
            Import from text
          </button>
        </div>
      </div>
    </div>
  )
}

export default PhishImportModal
