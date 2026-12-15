interface VisibilityTogglesProps {
  showTags: boolean
  onTagsToggle: (show: boolean) => void
  showNistBadge: boolean
  onNistBadgeToggle: (show: boolean) => void
  compact?: boolean
}

export function VisibilityToggles({
  showTags,
  onTagsToggle,
  showNistBadge,
  onNistBadgeToggle,
}: VisibilityTogglesProps) {
  return (
    <div className="tool-options" role="group" aria-label="Slide content visibility">
      <button
        type="button"
        className={showTags ? 'active' : ''}
        aria-pressed={showTags}
        onClick={() => onTagsToggle(!showTags)}
      >
        Tags
      </button>
      <button
        type="button"
        className={showNistBadge ? 'active' : ''}
        aria-pressed={showNistBadge}
        onClick={() => onNistBadgeToggle(!showNistBadge)}
      >
        Score badge
      </button>
    </div>
  )
}
