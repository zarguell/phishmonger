import type { AspectRatio } from '../../types/visualizer'

interface AspectRatioSelectorProps {
  currentRatio: AspectRatio
  onRatioChange: (ratio: AspectRatio) => void
  compact?: boolean
}

const RATIOS: AspectRatio[] = ['16:9', '4:3', '2:1', '21:9']

export function AspectRatioSelector({ currentRatio, onRatioChange }: AspectRatioSelectorProps) {
  return (
    <div className="tool-options" role="group" aria-label="Aspect ratios">
      {RATIOS.map(ratio => (
        <button
          key={ratio}
          type="button"
          className={currentRatio === ratio ? 'active' : ''}
          aria-pressed={currentRatio === ratio}
          onClick={() => onRatioChange(ratio)}
        >
          {ratio}
        </button>
      ))}
    </div>
  )
}
