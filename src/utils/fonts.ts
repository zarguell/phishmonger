export interface EmailFont {
  id: string
  label: string
  stack: string
}

export const EMAIL_FONTS: EmailFont[] = [
  {
    id: 'serif',
    label: 'Serif',
    stack: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  },
  {
    id: 'sans',
    label: 'Sans',
    stack: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  },
  {
    id: 'georgia',
    label: 'Georgia',
    stack: 'Georgia, "Times New Roman", serif',
  },
  {
    id: 'times',
    label: 'Times',
    stack: '"Times New Roman", Times, serif',
  },
  {
    id: 'verdana',
    label: 'Verdana',
    stack: 'Verdana, Geneva, sans-serif',
  },
  {
    id: 'mono',
    label: 'Mono',
    stack: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace',
  },
]

export const DEFAULT_EMAIL_FONT = 'serif'

export function getEmailFontStack(fontId?: string): string {
  const font = EMAIL_FONTS.find(f => f.id === fontId) || EMAIL_FONTS[0]
  return font.stack
}
