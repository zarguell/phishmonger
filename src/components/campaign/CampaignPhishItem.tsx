import type { CampaignPhish } from '../../types/campaign'

interface CampaignPhishItemProps {
  phish: CampaignPhish
  onDateChange: (phishId: string, date: string | undefined) => void
  onRemove: (phishId: string) => void
  onEdit?: (phish: CampaignPhish) => void
  campaignId?: string
}

export function CampaignPhishItem({ phish, onDateChange, onRemove, onEdit, campaignId }: CampaignPhishItemProps) {
  const getDateInputValue = (isoDate: string | undefined): string => {
    if (!isoDate) return ''
    return isoDate.split('T')[0]
  }

  return (
    <div className="phish-row">
      <div className="phish-row-title">{phish.metadata?.title || 'Untitled Phish'}</div>
      <input
        type="date"
        value={getDateInputValue(phish.scheduledDate)}
        onChange={(e) => onDateChange(phish.id, e.target.value || undefined)}
        aria-label={`Schedule for ${phish.metadata?.title || 'phish'}`}
      />
      {onEdit && (
        <button type="button" className="btn btn-sm" onClick={() => campaignId && onEdit(phish)}>
          Edit
        </button>
      )}
      <button type="button" className="btn btn-sm btn-danger" onClick={() => onRemove(phish.id)}>
        Remove
      </button>
    </div>
  )
}
