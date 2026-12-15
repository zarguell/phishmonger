interface HTMLInputProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
}

export function HTMLInput({ value, onChange, placeholder }: HTMLInputProps) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder || 'Paste phishing email HTML here...'}
      className="source-code"
      spellCheck={false}
    />
  )
}
