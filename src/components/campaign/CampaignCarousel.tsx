import { useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import type { Campaign, CampaignPhish } from '../../types/campaign';
import { CarouselCard } from './CarouselCard';

interface CampaignCarouselProps {
  campaign: Campaign;
  onCardClick: (phish: CampaignPhish) => void;
}

export function CampaignCarousel({ campaign, onCardClick }: CampaignCarouselProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [selectedPhishId, setSelectedPhishId] = useState<string | null>(null);

  const scrollByPage = (direction: number) => {
    if (!scrollContainerRef.current) return;
    scrollContainerRef.current.scrollBy({
      left: direction * scrollContainerRef.current.clientWidth * 0.8,
      behavior: 'smooth',
    });
  };

  useHotkeys('arrowleft', (e) => {
    e.preventDefault();
    scrollByPage(-1);
  }, { enableOnFormTags: true }, [scrollContainerRef]);

  useHotkeys('arrowright', (e) => {
    e.preventDefault();
    scrollByPage(1);
  }, { enableOnFormTags: true }, [scrollContainerRef]);

  const handleCardClick = (phish: CampaignPhish) => {
    setSelectedPhishId(phish.id);
    onCardClick(phish);
    const cardElement = document.getElementById(`carousel-card-${phish.id}`);
    if (cardElement) {
      cardElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  };

  if (campaign.campaignPhishes.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-title">No phishes in this campaign</div>
        <div className="empty-state-sub">Add phishes to this campaign to see them in the carousel.</div>
      </div>
    );
  }

  return (
    <div className="carousel-wrap">
      <button type="button" className="carousel-arrow prev" onClick={() => scrollByPage(-1)} aria-label="Scroll left">‹</button>
      <button type="button" className="carousel-arrow next" onClick={() => scrollByPage(1)} aria-label="Scroll right">›</button>
      <div ref={scrollContainerRef} className="carousel-track" tabIndex={0}>
        {campaign.campaignPhishes.map((phish) => (
          <div key={phish.id} id={`carousel-card-${phish.id}`} className="carousel-item">
            <CarouselCard
              phish={phish}
              onClick={() => handleCardClick(phish)}
              isSelected={phish.id === selectedPhishId}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
