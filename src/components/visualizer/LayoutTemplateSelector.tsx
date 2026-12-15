import type { LayoutTemplate } from '../../types/visualizer'

interface LayoutTemplateSelectorProps {
  currentTemplate: LayoutTemplate
  onTemplateChange: (template: LayoutTemplate) => void
  compact?: boolean
}

const TEMPLATES: Array<{ id: LayoutTemplate; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'wideEmail', label: 'Wide email' },
  { id: 'wideAnnotations', label: 'Wide notes' },
  { id: 'compact', label: 'Compact' },
]

export function LayoutTemplateSelector({ currentTemplate, onTemplateChange }: LayoutTemplateSelectorProps) {
  return (
    <div className="tool-options" role="group" aria-label="Layout templates">
      {TEMPLATES.map(template => (
        <button
          key={template.id}
          type="button"
          className={currentTemplate === template.id ? 'active' : ''}
          aria-pressed={currentTemplate === template.id}
          onClick={() => onTemplateChange(template.id)}
        >
          {template.label}
        </button>
      ))}
    </div>
  )
}
