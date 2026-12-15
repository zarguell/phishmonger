import { useState, useEffect } from 'react';
import type { Campaign, CampaignPhish } from '../../types/campaign';
import { CampaignCarousel } from './CampaignCarousel';
import { ReadOnlyEditor } from './ReadOnlyEditor';

interface CampaignCarouselModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaign: Campaign;
}

type ViewMode = 'carousel' | 'readonly-editor';

export function CampaignCarouselModal({ isOpen, onClose, campaign }: CampaignCarouselModalProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('carousel');
  const [selectedPhish, setSelectedPhish] = useState<CampaignPhish | null>(null);
  const [carouselScrollPosition, setCarouselScrollPosition] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setViewMode('carousel');
      setSelectedPhish(null);
      setCarouselScrollPosition(0);
    }
  }, [isOpen]);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const handleCardClick = (phish: CampaignPhish) => {
    setSelectedPhish(phish);
    setViewMode('readonly-editor');
  };

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal modal-xl" role="dialog" aria-label="Campaign carousel">
        <div className="modal-head">
          <h2>
            {viewMode === 'carousel'
              ? `${campaign.name} (${campaign.campaignPhishes.length} ${campaign.campaignPhishes.length === 1 ? 'phish' : 'phishes'})`
              : (selectedPhish?.metadata.title || 'Untitled Phish')}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="modal-body">
          {viewMode === 'carousel' && (
            <CampaignCarousel campaign={campaign} onCardClick={handleCardClick} />
          )}
          {viewMode === 'readonly-editor' && selectedPhish && (
            <ReadOnlyEditor
              phish={selectedPhish}
              onBack={() => { setViewMode('carousel'); setCarouselScrollPosition(carouselScrollPosition + 1); }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
