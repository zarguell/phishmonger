import { EMAIL_FONTS, getEmailFontStack } from '../utils/fonts'

interface EmailFontPickerProps {
  value?: string
  onChange: (fontId: string) => void
}

export function EmailFontPicker({ value, onChange }: EmailFontPickerProps) {
  return (
    <label className="font-picker" title="Font used in the email preview, slides, and exports">
      <span>Font</span>
      <select
        value={value ?? EMAIL_FONTS[0].id}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Email font"
        style={{ fontFamily: getEmailFontStack(value) }}
      >
        {EMAIL_FONTS.map(font => (
          <option key={font.id} value={font.id} style={{ fontFamily: font.stack }}>
            {font.label}
          </option>
        ))}
      </select>
    </label>
  )
}
