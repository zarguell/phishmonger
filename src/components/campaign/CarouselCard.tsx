import { useState } from 'react';
import type { CampaignPhish } from '../../types/campaign';

interface CarouselCardProps {
  phish: CampaignPhish;
  onClick: () => void;
  isSelected?: boolean;
}

export function CarouselCard({ phish, onClick, isSelected = false }: CarouselCardProps) {
  const [imageError, setImageError] = useState(false);
  const annotationCount = Object.keys(phish.annotations).length;

  const formattedDate = phish.scheduledDate
    ? new Date(phish.scheduledDate).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'No date set';

  return (
    <div
      className={`carousel-card ${isSelected ? 'selected' : ''}`}
      onClick={onClick}
    >
      <div className="carousel-thumb">
        {phish.metadata.thumbnailUrl && !imageError ? (
          <img
            src={phish.metadata.thumbnailUrl}
            alt={phish.metadata.title}
            loading="lazy"
            onError={() => setImageError(true)}
          />
        ) : (
          <span>“</span>
        )}
      </div>
      <div className="carousel-body">
        <div className="carousel-title">{phish.metadata.title}</div>
        <div className="carousel-meta">
          <span>{formattedDate}</span>
          <span>{annotationCount} {annotationCount === 1 ? 'note' : 'notes'}</span>
        </div>
      </div>
    </div>
  );
}
