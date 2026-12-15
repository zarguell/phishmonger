interface ArrowStyleSelectorProps {
  currentStyle: string
  onStyleChange: (style: string) => void
  compact?: boolean
}

const STYLES = [
  { id: 'classic', label: 'Circle' },
  { id: 'red', label: 'Deep red' },
  { id: 'square', label: 'Square' },
  { id: 'diamond', label: 'Diamond' },
]

export function ArrowStyleSelector({ currentStyle, onStyleChange }: ArrowStyleSelectorProps) {
  return (
    <div className="tool-options" role="group" aria-label="Badge style">
      {STYLES.map(style => (
        <button
          key={style.id}
          type="button"
          className={currentStyle === style.id ? 'active' : ''}
          aria-pressed={currentStyle === style.id}
          onClick={() => onStyleChange(style.id)}
        >
          {style.label}
        </button>
      ))}
    </div>
  )
}
