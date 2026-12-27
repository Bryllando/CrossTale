import { BookOpen, Feather, Pencil } from 'lucide-react'
import './mode-switch.css'

export const modes = [
  ['writing', 'Writing', '/home', 'Your own books', Feather],
  ['editing', 'Editing', '/editing', 'Books you edit for friends', Pencil],
  ['reading', 'Reading', '/reading', 'Books you read early', BookOpen],
] as const
const key = 'crosstales:mode'

/** Account pages belong to no mode, so they keep showing the last one used. */
export function rememberMode(path: string) {
  try {
    localStorage.setItem(key, /^\/(editing|reading)/.exec(path)?.[1] || 'writing')
  } catch {
    /* Optional device preference */
  }
}
export function currentMode() {
  let mode = /^\/(editing|reading)/.exec(location.pathname)?.[1]
  try {
    mode ??= localStorage.getItem(key) ?? ''
  } catch {
    /* Optional device preference */
  }
  return modes.find(([id]) => id === mode) ?? modes[0]
}
export default function ModeSwitch({ go }: { go: (url: string) => void }) {
  const at = modes.indexOf(currentMode())
  return (
    <div
      className="mode-switch"
      role="group"
      aria-label="Mode"
      style={{ '--at': at } as React.CSSProperties}
    >
      {modes.map(([id, label, url, hint, Icon], i) => (
        <button
          type="button"
          key={id}
          aria-label={label}
          aria-description={hint}
          aria-pressed={i === at}
          onClick={() => go(url)}
        >
          <Icon />
          <span>
            {label}
            <small>{hint}</small>
          </span>
        </button>
      ))}
    </div>
  )
}
