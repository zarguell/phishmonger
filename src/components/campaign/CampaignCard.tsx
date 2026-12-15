import type { Campaign } from '../../types/campaign'

interface CampaignCardProps {
  campaign: Campaign
  onEdit: () => void
  onDelete: () => void
  onExport: () => void
  onExportICal: () => void
  onViewCarousel?: () => void
}

export function CampaignCard({ campaign, onEdit, onDelete, onExport, onExportICal, onViewCarousel }: CampaignCardProps) {
  const getDateRange = () => {
    const scheduledDates = campaign.campaignPhishes
      .map(phish => phish.scheduledDate)
      .filter((date): date is string => date !== undefined && date !== '')
      .map(dateStr => new Date(dateStr))
      .filter(date => !isNaN(date.getTime()))
      .sort((a, b) => a.getTime() - b.getTime())

    if (scheduledDates.length === 0) return 'NO DATES SET'
    if (scheduledDates.length === 1) {
      return scheduledDates[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
    }
    const startDate = scheduledDates[0]
    const endDate = scheduledDates[scheduledDates.length - 1]
    const startFormatted = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
    const endFormatted = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
    return `${startFormatted} – ${endFormatted}`
  }

  const hasScheduled = campaign.campaignPhishes.some(phish => phish.scheduledDate)
  const phishCount = campaign.campaignPhishes.length

  return (
    <article className="camp-card">
      <div>
        <div className="camp-name">{campaign.name}</div>
        {campaign.description && <div className="camp-desc">{campaign.description}</div>}
        <div className="camp-meta">
          <span>{phishCount} {phishCount === 1 ? 'PHISH' : 'PHISHES'}</span>
          <span className="sep" />
          <span>{getDateRange()}</span>
        </div>
        {phishCount > 0 && (
          <div className="camp-titles">
            {campaign.campaignPhishes.map(phish => (
              <span className="camp-chip" key={phish.id}>{phish.metadata.title}</span>
            ))}
          </div>
        )}
      </div>
      <div className="camp-actions">
        <button type="button" className="btn btn-sm" onClick={onEdit}>Edit</button>
        {onViewCarousel && phishCount > 0 && (
          <button type="button" className="btn btn-sm" onClick={onViewCarousel}>Carousel</button>
        )}
        <button type="button" className="icon-btn" title="Export campaign JSON" aria-label="Export campaign JSON" onClick={onExport}>
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 2v7M5 6l2.5 3 2.5-3M3 11.5v1a1 1 0 0 1 1 1h7a1 1 0 0 1 1-1v-1" /></svg>
        </button>
        <button
          type="button"
          className="icon-btn"
          title={hasScheduled ? 'Export calendar (.ics)' : 'No scheduled phishes to export'}
          aria-label="Export calendar"
          disabled={!hasScheduled}
          onClick={onExportICal}
        >
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><rect x="2" y="3" width="11" height="10" rx="1.5" /><path d="M2 6.5h11M5 1.8v2.4M10 1.8v2.4" /></svg>
        </button>
        <button type="button" className="icon-btn danger" title="Delete campaign" aria-label="Delete campaign" onClick={onDelete}>
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M3 4h9M5.5 4V2.8h4V4M4.2 4l.5 8.2h5.6l.5-8.2M6.2 6.5v3.5M8.8 6.5v3.5" /></svg>
        </button>
      </div>
    </article>
  )
}
