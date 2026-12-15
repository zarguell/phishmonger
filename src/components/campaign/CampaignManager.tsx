import { useState, useMemo, useEffect } from 'react'
import type { Campaign, CampaignInput } from '../../types/campaign'
import { CampaignCard } from './CampaignCard'
import { downloadCampaignICal } from '../../utils/icalExport'
import { SAMPLE_CAMPAIGN } from '../../data/sampleCampaign'

interface CampaignManagerProps {
  onEditCampaign: (campaign: Campaign) => void
  onNewPhish: () => void
  onCarousel?: (campaign: Campaign) => void
  onImportClick: () => void
  campaigns: Campaign[]
  addCampaign: (input: CampaignInput) => Promise<Campaign>
  deleteCampaign: (id: string) => Promise<void>
}

export function CampaignManager({
  onEditCampaign,
  onNewPhish,
  onCarousel,
  onImportClick,
  campaigns,
  addCampaign,
  deleteCampaign,
}: CampaignManagerProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [createForm, setCreateForm] = useState({ name: '', description: '' })
  const [createErrors, setCreateErrors] = useState<{ name?: string }>({})

  useEffect(() => {
    if (!showCreateModal) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowCreateModal(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [showCreateModal])

  const filteredCampaigns = useMemo(() => {
    if (!searchQuery.trim()) return campaigns
    const query = searchQuery.toLowerCase().trim()
    return campaigns.filter(campaign =>
      campaign.name.toLowerCase().includes(query) ||
      campaign.description.toLowerCase().includes(query)
    )
  }, [campaigns, searchQuery])

  const handleDelete = (campaign: Campaign): void => {
    if (window.confirm(`Delete "${campaign.name}"? This action cannot be undone.`)) {
      deleteCampaign(campaign.id)
    }
  }

  const handleExport = (campaign: Campaign) => {
    const jsonString = JSON.stringify(campaign, null, 2)
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${campaign.name.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleExportICal = (campaign: Campaign) => {
    const scheduledPhishes = campaign.campaignPhishes.filter(phish => phish.scheduledDate)
    if (scheduledPhishes.length === 0) {
      window.alert('This campaign has no scheduled phishes. Add dates to phishes in the campaign editor first.')
      return
    }
    try {
      downloadCampaignICal(campaign)
    } catch (error) {
      console.error('Failed to export iCal:', error)
    }
  }

  const handleCreateClick = () => {
    setShowCreateModal(true)
    setCreateForm({ name: '', description: '' })
    setCreateErrors({})
  }

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errors: { name?: string } = {}
    if (!createForm.name.trim()) errors.name = 'Campaign name is required'
    setCreateErrors(errors)
    if (Object.keys(errors).length > 0) return

    await addCampaign({
      name: createForm.name.trim(),
      description: createForm.description.trim(),
      campaignPhishes: [],
    })
    setCreateForm({ name: '', description: '' })
    setShowCreateModal(false)
  }

  const handleLoadSample = async () => {
    const existing = campaigns.find((c: Campaign) =>
      c.name === SAMPLE_CAMPAIGN.name ||
      c.name.includes('Sample Campaign') ||
      c.name.includes('Demo')
    )
    if (existing) {
      window.alert('Sample campaign already loaded. Edit the existing one or delete it first.')
      return
    }
    await addCampaign({
      name: SAMPLE_CAMPAIGN.name,
      description: SAMPLE_CAMPAIGN.description,
      campaignPhishes: SAMPLE_CAMPAIGN.campaignPhishes,
    })
  }

  return (
    <>
      <div className="campaigns-wrap">
        <div className="campaigns-head">
          <div>
            <h1>Campaigns</h1>
            <p>Group phishing exercises into scheduled training campaigns.</p>
          </div>
          <div className="campaigns-head-actions">
            <button type="button" className="btn" onClick={onImportClick}>Import</button>
            <button type="button" className="btn" onClick={handleLoadSample}>Load sample</button>
            <button type="button" className="btn" onClick={onNewPhish}>New phish</button>
            <button type="button" className="btn btn-dark" onClick={handleCreateClick}>
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M6.5 1.5v10M1.5 6.5h10" /></svg>
              New campaign
            </button>
          </div>
        </div>

        <div className="campaigns-bar">
          <label className="search">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="6" r="4.2" /><path d="M9.2 9.2 12.5 12.5" strokeLinecap="round" /></svg>
            <input
              type="text"
              placeholder="Search campaigns"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          <span className="campaigns-count">
            {filteredCampaigns.length} {filteredCampaigns.length === 1 ? 'CAMPAIGN' : 'CAMPAIGNS'}
          </span>
        </div>

        {filteredCampaigns.length > 0 ? (
          <div className="camp-list">
            {filteredCampaigns.map(campaign => (
              <CampaignCard
                key={campaign.id}
                campaign={campaign}
                onEdit={() => onEditCampaign(campaign)}
                onDelete={() => handleDelete(campaign)}
                onExport={() => handleExport(campaign)}
                onExportICal={() => handleExportICal(campaign)}
                onViewCarousel={onCarousel ? () => onCarousel(campaign) : undefined}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-title">
              {searchQuery.trim() ? 'No campaigns found' : 'No campaigns yet'}
            </div>
            <div className="empty-state-sub">
              {searchQuery.trim()
                ? 'Try adjusting your search criteria.'
                : 'Create campaigns to organize your phishing exercises.'}
            </div>
            {!searchQuery.trim() && (
              <button type="button" className="btn btn-dark" onClick={handleCreateClick}>
                Create your first campaign
              </button>
            )}
          </div>
        )}
      </div>

      {showCreateModal && (
        <div
          className="modal-backdrop top"
          onClick={(e) => { if (e.target === e.currentTarget) setShowCreateModal(false) }}
        >
          <div className="modal modal-sm" role="dialog" aria-label="Create campaign">
            <div className="modal-head">
              <h2>New campaign</h2>
              <button type="button" className="icon-btn" onClick={() => setShowCreateModal(false)} aria-label="Close">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
              </button>
            </div>
            <form onSubmit={handleCreateSubmit}>
              <div className="modal-body">
                <div className="modal-stack">
                  <div className="field">
                    <label htmlFor="campaign-name">Campaign name <span className="required">*</span></label>
                    <input
                      type="text"
                      id="campaign-name"
                      className={`input ${createErrors.name ? 'input-error' : ''}`}
                      value={createForm.name}
                      onChange={(e) => {
                        setCreateForm({ ...createForm, name: e.target.value })
                        if (createErrors.name) setCreateErrors({})
                      }}
                      placeholder="e.g., Q1 Security Training"
                    />
                    {createErrors.name && <div className="field-error">{createErrors.name}</div>}
                  </div>
                  <div className="field">
                    <label htmlFor="campaign-description">Description</label>
                    <textarea
                      id="campaign-description"
                      className="textarea"
                      value={createForm.description}
                      onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                      placeholder="Optional description of this campaign..."
                      rows={3}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-dark" disabled={!createForm.name.trim()}>Create</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
