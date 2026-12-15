import React, { useState, useEffect, useRef } from 'react'
import type { Campaign, CampaignInput } from '../../types/campaign'

interface CampaignImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (campaign: CampaignInput) => Promise<void>
  existingCampaigns: Campaign[]
}

export function CampaignImportModal({ isOpen, onClose, onImport, existingCampaigns }: CampaignImportModalProps) {
  const [importError, setImportError] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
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

  const parseAndImport = async (text: string) => {
    setIsImporting(true)
    setImportError(null)
    setSuccessMessage(null)
    try {
      const imported = JSON.parse(text) as Campaign
      if (!imported.id || !imported.name || typeof imported.description !== 'string' || !Array.isArray(imported.campaignPhishes)) {
        throw new Error('Invalid campaign structure. Required: id, name, description (string), campaignPhishes (array)')
      }
      if (existingCampaigns.some(c => c.id === imported.id)) {
        imported.id = crypto.randomUUID()
        imported.name = imported.name.endsWith(' (copy)') ? imported.name : `${imported.name} (copy)`
      }
      await onImport({
        name: imported.name,
        description: imported.description,
        campaignPhishes: imported.campaignPhishes,
      })
      setSuccessMessage('Campaign imported successfully!')
      setImportText('')
      setTimeout(() => {
        onClose()
        setSuccessMessage(null)
      }, 500)
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Failed to parse campaign JSON')
    } finally {
      setIsImporting(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      await parseAndImport(await file.text())
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const canImport = importText.trim().length > 0 && !isImporting

  if (!isOpen) return null

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal" role="dialog" aria-label="Import campaign">
        <div className="modal-head">
          <h2>Import campaign</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-stack">
            <div className="field">
              <label>Upload JSON file</label>
              <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileChange} style={{ display: 'none' }} />
              <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                Choose JSON file
              </button>
            </div>
            <div className="field">
              <label htmlFor="campaign-import-text">Or paste campaign JSON</label>
              <textarea
                id="campaign-import-text"
                className="import-textarea"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste campaign JSON here..."
              />
            </div>
            {importError && <div className="alert alert-error">{importError}</div>}
            {successMessage && <div className="alert alert-success">{successMessage}</div>}
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => parseAndImport(importText)}
            disabled={!canImport}
          >
            {isImporting ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  )
}
