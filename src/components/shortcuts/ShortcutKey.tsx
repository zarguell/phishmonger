import React from 'react'

interface ShortcutKeyProps {
  keys: string | string[]
}

const ShortcutKey = ({ keys }: ShortcutKeyProps) => {
  const keyArray = Array.isArray(keys) ? keys : [keys]
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0

  return (
    <span className="shortcut-keys">
      {keyArray.map((key, index) => {
        const displayKey = key.toLowerCase() === 'ctrl' && isMac ? 'Cmd' : key
        return (
          <React.Fragment key={key}>
            <span className="shortcut-key">{displayKey}</span>
            {index < keyArray.length - 1 && <span className="shortcut-plus">+</span>}
          </React.Fragment>
        )
      })}
    </span>
  )
}

export default ShortcutKey
