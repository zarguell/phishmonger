import { useState, useEffect } from 'react'
import type { Campaign, CampaignPhish } from '../../types/campaign'
import type { Phish } from '../../types/phish'
import { CampaignPhishItem } from './CampaignPhishItem'
import { copyPhishForCampaign } from '../../utils/campaignCopy'

interface CampaignEditorProps {
  campaign: Campaign
  onClose: () => void
  onSave: (campaignId: string, updates: Partial<Omit<Campaign, 'id' | 'createdAt'>>) => void
  currentProject: Phish
  onEditPhish?: (campaignId: string, phish: CampaignPhish) => void
}

interface FormData {
  name: string
  description: string
}

interface FormErrors {
  name?: string
}

export function CampaignEditor({ campaign, onClose, onSave, currentProject, onEditPhish }: CampaignEditorProps) {
  const [formData, setFormData] = useState<FormData>({
    name: campaign.name,
    description: campaign.description,
  })
  const [errors, setErrors] = useState<FormErrors>({})
  const [campaignPhishes, setCampaignPhishes] = useState<CampaignPhish[]>(campaign.campaignPhishes)

  useEffect(() => {
    setFormData({ name: campaign.name, description: campaign.description })
    setCampaignPhishes(campaign.campaignPhishes)
    setErrors({})
  }, [campaign])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {}
    if (!formData.name.trim()) newErrors.name = 'Campaign name is required'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (validateForm()) {
      onSave(campaign.id, {
        name: formData.name.trim(),
        description: formData.description.trim(),
        campaignPhishes,
      })
      onClose()
    }
  }

  const handleDateChange = (phishId: string, date: string | undefined) => {
    setCampaignPhishes(prev =>
      prev.map(p => (p.id === phishId ? { ...p, scheduledDate: date } : p))
    )
  }

  const handleRemovePhish = (phishId: string) => {
    const phish = campaignPhishes.find(p => p.id === phishId)
    if (!phish) return
    if (window.confirm(`Remove '${phish.metadata.title}' from campaign?`)) {
      setCampaignPhishes(prev => prev.filter(p => p.id !== phishId))
    }
  }

  const handleAddCurrentProject = () => {
    const isDuplicate = campaignPhishes.some(p => p.id === currentProject.id)
    if (isDuplicate) {
      window.alert('This project is already in the campaign')
      return
    }
    const copiedPhish = copyPhishForCampaign(currentProject)
    const updatedPhishes = [...campaignPhishes, copiedPhish]
    setCampaignPhishes(updatedPhishes)
    onSave(campaign.id, {
      name: campaign.name,
      description: campaign.description,
      campaignPhishes: updatedPhishes,
    })
  }

  const handleCreateNewPhish = () => {
    const newPhishNumber = campaignPhishes.length + 1
    const newPhish: CampaignPhish = {
      id: crypto.randomUUID(),
      htmlSource: '',
      annotations: {},
      metadata: {
        title: `New Phish ${newPhishNumber}`,
        author: '',
        createdAt: new Date().toISOString(),
      },
      scoring: {
        visualCues: 0,
        languageCues: 0,
        premiseAlignment: 3,
      },
      inputMode: 'html',
      scheduledDate: undefined,
    }
    const updatedPhishes = [...campaignPhishes, newPhish]
    setCampaignPhishes(updatedPhishes)
    onSave(campaign.id, {
      name: campaign.name,
      description: campaign.description,
      campaignPhishes: updatedPhishes,
    })
  }

  const isCurrentProjectInCampaign = campaignPhishes.some(p => p.id === currentProject.id)

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal modal-lg" role="dialog" aria-label="Edit campaign">
        <div className="modal-head">
          <h2>Edit campaign</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="modal-stack">
              <div className="settings-grid">
                <div className="field">
                  <label htmlFor="campaign-name">Campaign name <span className="required">*</span></label>
                  <input
                    type="text"
                    id="campaign-name"
                    className={`input ${errors.name ? 'input-error' : ''}`}
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g., Q1 Security Awareness Campaign"
                  />
                  {errors.name && <div className="field-error">{errors.name}</div>}
                </div>
                <div className="field">
                  <label htmlFor="campaign-description">Description</label>
                  <input
                    id="campaign-description"
                    className="input"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Describe this campaign..."
                  />
                </div>
              </div>

              <div className="section-panel">
                <div className="section-head">
                  <h3>Phishes in this campaign <span className="label-mono" style={{ marginLeft: 6 }}>{campaignPhishes.length}</span></h3>
                </div>
                <div className="section-sub">
                  Current project: <strong>{currentProject.metadata.title}</strong>. Adding it copies the phish into this campaign.
                </div>
                <div className="section-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-dark"
                    onClick={handleAddCurrentProject}
                    disabled={isCurrentProjectInCampaign}
                  >
                    {isCurrentProjectInCampaign ? 'Project already added' : '+ Add current project'}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={handleCreateNewPhish}>
                    + Create new phish
                  </button>
                </div>

                {campaignPhishes.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-title">No phishes in this campaign</div>
                    <div className="empty-state-sub">Add your current project to get started.</div>
                  </div>
                ) : (
                  <div className="phish-rows">
                    {campaignPhishes.map(phish => (
                      <CampaignPhishItem
                        key={phish.id}
                        phish={phish}
                        onDateChange={handleDateChange}
                        onRemove={handleRemovePhish}
                        onEdit={(phish) => onEditPhish && onEditPhish(campaign.id, phish)}
                        campaignId={campaign.id}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-dark">Save changes</button>
          </div>
        </form>
      </div>
    </div>
  )
}
