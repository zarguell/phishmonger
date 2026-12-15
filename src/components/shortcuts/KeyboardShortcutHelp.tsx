import React, { useEffect } from 'react'
import ShortcutKey from './ShortcutKey'

interface KeyboardShortcutHelpProps {
  isOpen: boolean
  onClose: () => void
}

const GROUPS: { title: string; rows: { keys: string | string[]; desc: string }[] }[] = [
  {
    title: 'General',
    rows: [
      { keys: 'F1', desc: 'Open keyboard shortcuts help' },
      { keys: 'Escape', desc: 'Close modals / cancel actions' },
    ],
  },
  {
    title: 'Editing',
    rows: [
      { keys: ['Ctrl', 'Z'], desc: 'Undo annotation edits' },
      { keys: ['Ctrl', 'Shift', 'Z'], desc: 'Redo annotation edits' },
      { keys: ['Ctrl', 'Y'], desc: 'Redo annotation edits' },
      { keys: ['Ctrl', 'B'], desc: 'Bold text (rich text mode)' },
      { keys: ['Ctrl', 'I'], desc: 'Italic text (rich text mode)' },
    ],
  },
]

const KeyboardShortcutHelp: React.FC<KeyboardShortcutHelpProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal modal-sm" role="dialog" aria-label="Keyboard shortcuts">
        <div className="modal-head">
          <h2>Keyboard shortcuts</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="modal-body" style={{ padding: 0 }}>
          {GROUPS.map(group => (
            <div className="shortcut-section" key={group.title}>
              <h3>{group.title}</h3>
              {group.rows.map(row => (
                <div className="shortcut-row" key={row.desc + String(row.keys)}>
                  <p className="shortcut-desc">{row.desc}</p>
                  <ShortcutKey keys={row.keys} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default KeyboardShortcutHelp
