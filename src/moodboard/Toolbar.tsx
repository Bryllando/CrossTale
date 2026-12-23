import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  GripVertical,
  Hand,
  Image,
  Info,
  Layers,
  LayoutGrid,
  ListTodo,
  MousePointer2,
  Palette,
  PanelsTopLeft,
  Pencil,
  Plus,
  Quote,
  SlidersHorizontal,
  Square,
  StickyNote,
  Type,
  UserRound,
  X,
} from 'lucide-react'
import type { Novel } from '../model'
import type { CardData, Content, StoryKind } from './board'
import { preference, rememberPreference } from './storage'

export type Mode = 'select' | 'pan' | 'draw' | 'erase'
type Insert = (data: CardData) => void
type Popup = 'Colors' | 'Elements' | 'Keys' | 'Settings'
const stories = [
  ['character', 'Characters', UserRound],
  ['note', 'Notes', FileText],
  ['chapter', 'Chapters', BookOpen],
] as const
export const shortcuts = [
  ['V', 'Select'],
  ['H', 'Pan'],
  ['P', 'Draw'],
  ['E', 'Erase'],
  ['R', 'Rectangle'],
  ['C', 'Circle'],
  ['S', 'Sticky'],
  ['T', 'Text'],
  ['Q', 'Quote'],
  ['Space', 'Hold to pan'],
  ['Delete', 'Delete selected'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Y', 'Redo'],
  ['Ctrl+C', 'Copy'],
  ['Ctrl+V', 'Paste'],
  ['Ctrl+D', 'Duplicate'],
  ['Ctrl+0', 'Fit view'],
]
export const dragFormat = 'application/x-crosstales-card'
const roleColors: Record<string, string> = {
  protagonist: '#43a047',
  antagonist: '#e53935',
  main: '#8b5a2b',
  supporting: '#1e88e5',
  side: '#8e5bb5',
  neutral: '#6f5647',
}
const roleColor = (role = '') =>
  roleColors[role.trim().toLowerCase()] ?? '#8b5a2b'
function drag(e: DragEvent, data: CardData) {
  e.dataTransfer.setData(dragFormat, JSON.stringify(data))
  e.dataTransfer.effectAllowed = 'copy'
}

export function Sidebar({
  doc,
  tab,
  setTab,
  insert,
}: {
  doc: Novel
  tab: StoryKind | null
  setTab: (tab: StoryKind | null) => void
  insert: Insert
}) {
  const last = useRef<StoryKind>('character')
  if (!tab)
    return (
      <button
        className="mb-story-tab"
        title="Open Story Elements"
        onClick={() => setTab(last.current)}
      >
        <ChevronRight size={15} />
        <span>Story</span>
      </button>
    )
  const entries =
    tab === 'character'
      ? doc.characters
      : tab === 'chapter'
        ? doc.chapters
        : doc.notes
  return (
    <aside className="mb-side">
      <header>
        <PanelsTopLeft size={15} />
        Story Elements
        <button
          title="Collapse"
          aria-label="Collapse story elements"
          onClick={() => {
            last.current = tab
            setTab(null)
          }}
        >
          <ChevronLeft size={15} />
        </button>
      </header>
      <div className="mb-tabs">
        {stories.map(([id, name, Icon]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <Icon size={13} />
            {name}
          </button>
        ))}
      </div>
      <small>Drag items onto the canvas</small>
      <div className="mb-entries">
        {entries.map((item) => {
          const data = { kind: tab, storyId: item.id }
          const title = 'name' in item ? item.name : item.title
          const detail =
            'role' in item
              ? item.role
              : 'status' in item
                ? item.status
                : item.category
          return (
            <button
              key={item.id}
              title={'Add ' + title}
              className={'role' in item ? 'mb-cast' : undefined}
              style={
                'role' in item
                  ? ({ '--role': roleColor(item.role) } as CSSProperties)
                  : undefined
              }
              draggable
              onDragStart={(e) => drag(e, data)}
              onClick={() => insert(data)}
            >
              {'name' in item ? (
                <b>{title.charAt(0)}</b>
              ) : 'status' in item ? (
                <BookOpen />
              ) : (
                <FileText />
              )}
              <span>
                {title}
                <small>{detail}</small>
              </span>
            </button>
          )
        })}
        {!entries.length && <p>No {tab}s yet</p>}
      </div>
      <footer>
        {entries.length} {tab}
        {entries.length !== 1 && 's'}
      </footer>
    </aside>
  )
}

const presets = [
  ['Dark Fantasy', '190d30 48205f 792c86 c084fc eed7fa'],
  ['Ancient Magic', '1a2e1b 315820 d5b439 906c15 392903'],
  ['Blood & Roses', '1c0000 820000 be123c f4a3a7 fff1f2'],
  ['Midnight Ink', '08091d 191b3e 303c84 6e7fd2 eff4ff'],
  ['Haunted Manor', '1a1919 432e49 695278 ac9eb4 e9dfee'],
  ['Dragon Fire', '1d0400 761501 cc380c f58f15 fff0dd'],
  ['Elven Forest', '091c0c 1b4b29 4c8d5b a5dca7 edffed'],
  ['Forbidden Tome', '2c1810 5c3317 8b5a2b daa537 f5e6c8'],
  ['Storm & Sea', '09111e 173554 336e9b 7bb6d2 d3eef8'],
  ['Cursed Gold', '191301 453603 896b10 ceb333 fff8d6'],
].map(([title, colors]) => ({
  title,
  colors: colors.split(' ').map((c) => '#' + c),
}))

function Colors({ insert }: { insert: Insert }) {
  const [single, setSingle] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [colors, setColors] = useState([
    '#e63946',
    '#f4a261',
    '#2a9d8f',
    '#264653',
    '#e9c46a',
  ])
  const [saved] = useState<typeof presets>(() => {
    try {
      return JSON.parse(preference('palettes', '[]'))
    } catch {
      return []
    }
  })
  function row({ title, colors }: (typeof presets)[number]) {
    const data: CardData = { kind: 'palette', title, colors }
    return (
      <button
        key={title}
        className="mb-swatches"
        draggable
        onDragStart={(e) => drag(e, data)}
        onClick={() => insert(data)}
      >
        <span>
          {colors.map((color, i) => (
            <i key={i} style={{ background: color }} />
          ))}
        </span>
        {title}
        <Plus size={16} />
      </button>
    )
  }
  return (
    <>
      <div className="mb-tabs">
        {['Palette', 'Color Card'].map((label, i) => (
          <button
            key={label}
            aria-pressed={single === !!i}
            onClick={() => setSingle(!!i)}
          >
            {label}
          </button>
        ))}
      </div>
      {!single && (
        <>
          <h4>My palettes</h4>
          {!saved.length && <p>No saved palettes yet.</p>}
          {saved.map(row)}
        </>
      )}
      {editing || single ? (
        <form
          className="mb-color-form"
          onSubmit={(e) => {
            e.preventDefault()
            const item = {
              title: name || (single ? colors[0] : 'Custom palette'),
              colors: single ? [colors[0]] : colors,
            }
            if (!single)
              rememberPreference(
                'palettes',
                JSON.stringify([
                  item,
                  ...saved.filter((p) => p.title !== item.title),
                ]),
              )
            insert({ kind: 'palette', ...item })
          }}
        >
          <div>
            {colors.slice(0, single ? 1 : colors.length).map((c, i) => (
              <input
                key={i}
                aria-label={'Color ' + (i + 1)}
                type="color"
                value={c}
                onChange={(e) =>
                  setColors(
                    colors.map((v, j) => (i === j ? e.target.value : v)),
                  )
                }
              />
            ))}
          </div>
          <input
            aria-label="Color name"
            value={name}
            placeholder={single ? 'Color name' : 'Palette name'}
            onChange={(e) => setName(e.target.value)}
          />
          <button>{single ? 'Add to canvas' : 'Save and add'}</button>
        </form>
      ) : (
        <button className="mb-new-palette" onClick={() => setEditing(true)}>
          <Plus size={12} />
          Create Custom Palette
        </button>
      )}
      {!single && (
        <>
          <h4>Presets</h4>
          {presets.map(row)}
        </>
      )}
    </>
  )
}

export function usePreference(key: string, fallback: boolean) {
  const [value, set] = useState(
    () => preference(key, String(fallback)) === 'true',
  )
  return [
    value,
    (next: boolean) => {
      set(next)
      rememberPreference(key, String(next))
    },
  ] as const
}

const backgrounds = [
  '',
  '#ffffff',
  '#fffeed',
  '#f0f2f2',
  '#e6f0e7',
  '#e1f2fa',
  '#1a2433',
  '#12100c',
  '#fcecf0',
  '#f2edfc',
]
const controls = [
  ['Select', MousePointer2],
  ['Pan', Hand],
  ['Draw', Pencil],
  ['Erase', Eraser],
  ['Shape', Square],
  ['Sticky', StickyNote],
  ['Text', Type],
  ['Quote', Quote],
  ['Todo', ListTodo],
  ['Colors', Palette],
  ['Elements', Layers],
  ['Image', Image],
  ['Keys', Info],
  ['Settings', SlidersHorizontal],
] as const
const cardTools = ['Shape', 'Sticky', 'Text', 'Quote', 'Todo']
export function Toolbar({
  mode,
  setMode,
  insert,
  story,
  content,
  commit,
  upload,
  locked,
}: {
  mode: Mode
  setMode: (m: Mode) => void
  insert: Insert
  story: (t: StoryKind) => void
  content: Content
  commit: (patch: Partial<Content>) => void
  upload: (background: boolean) => void
  locked: boolean
}) {
  const [popup, setPopup] = useState<Popup>()
  const [vertical, orient] = usePreference('vertical', false)
  const [minimal, style] = usePreference('minimal', false)
  const [position, setPosition] = useState<{ left: number; top: number }>()
  const [anchor, setAnchor] = useState({ x: 0, y: 0 })
  const bar = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest('.mb-bar,.mb-popup'))
        setPopup(undefined)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setPopup(undefined)
    }
    function resize() {
      setPosition(undefined)
      setPopup(undefined)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('resize', resize)
    }
  }, [])
  function options(
    label: string,
    list: string[],
    flag: boolean,
    update: (v: boolean) => void,
  ) {
    return (
      <>
        <h4>{label}</h4>
        <div className="mb-options">
          {list.map((text, i) => (
            <button
              key={text}
              aria-pressed={flag === !!i}
              onClick={() => {
                update(!!i)
                setPosition(undefined)
                setPopup(undefined)
              }}
            >
              {text}
            </button>
          ))}
        </div>
      </>
    )
  }
  const background = content.background
  let panel: ReactNode
  if (popup === 'Settings')
    panel = (
      <>
        {options('Toolbar layout', ['Vertical', 'Horizontal'], !vertical, (v) =>
          orient(!v),
        )}
        {options('Toolbar style', ['Minimal', 'Detailed'], !minimal, (v) =>
          style(!v),
        )}
        <h4>Grid</h4>
        <div className="mb-options">
          <button
            aria-pressed={content.grid !== false}
            disabled={locked}
            onClick={() => commit({ grid: content.grid === false })}
          >
            <LayoutGrid size={13} />
            Grid {content.grid === false ? 'Off' : 'On'}
          </button>
        </div>
        <h4>Background color</h4>
        <div className="mb-backgrounds">
          {backgrounds.map((bg) => (
            <button
              key={bg}
              title={bg || 'Parchment'}
              disabled={locked}
              aria-pressed={(background || '') === bg}
              style={{
                background: bg || 'linear-gradient(135deg,#feedd1,#bc9666)',
              }}
              onClick={() => commit({ background: bg })}
            />
          ))}
        </div>
        <label className="mb-custom">
          Custom color…
          <input
            type="color"
            value={background?.startsWith('#') ? background : '#dfac6d'}
            disabled={locked}
            onChange={(e) => commit({ background: e.target.value })}
          />
        </label>
        <h4>Background image</h4>
        <div className="mb-options">
          <button disabled={locked} onClick={() => upload(true)}>
            Choose Image
          </button>
          <button disabled={locked} onClick={() => commit({ background: '' })}>
            Reset
          </button>
        </div>
      </>
    )
  if (popup === 'Elements')
    panel = stories.map(([id, name, Icon]) => (
      <button
        className="mb-list-btn"
        key={id}
        onClick={() => {
          story(id)
          setPopup(undefined)
        }}
      >
        <Icon size={14} />
        {name.slice(0, -1)}
      </button>
    ))
  if (popup === 'Keys')
    panel = shortcuts.map(([key, label]) => (
      <div className="mb-key" key={key}>
        <kbd>{key}</kbd>
        {label}
      </div>
    ))
  if (popup === 'Colors')
    panel = (
      <Colors
        insert={(data) => {
          insert(data)
          setPopup(undefined)
        }}
      />
    )
  const low = anchor.y > window.innerHeight / 2
  const popWidth = popup === 'Colors' ? 296 : popup === 'Settings' ? 245 : 192
  const left = Math.max(
    8,
    Math.min(
      window.innerWidth - popWidth - 8,
      vertical ? anchor.x - popWidth - 36 : anchor.x - popWidth / 2,
    ),
  )
  return (
    <>
      <div
        role="toolbar"
        aria-label="Canvas tools"
        className={
          'mb-bar' + (vertical ? ' vertical' : '') + (minimal ? ' minimal' : '')
        }
        ref={bar}
        style={
          position && {
            ...position,
            transform: 'none',
            bottom: 'auto',
            right: 'auto',
          }
        }
      >
        <div
          title="Drag toolbar"
          className="mb-grip"
          onPointerDown={(e) => {
            const box = bar.current!.getBoundingClientRect()
            start.current = { x: e.clientX - box.left, y: e.clientY - box.top }
            e.currentTarget.setPointerCapture(e.pointerId)
            setPopup(undefined)
          }}
          onLostPointerCapture={() => {
            start.current = null
          }}
          onPointerMove={(e) => {
            if (!start.current) return
            const box = bar.current!.getBoundingClientRect()
            const limit = (value: number, max: number) =>
              Math.max(8, Math.min(value, max - 8))
            setPosition({
              left: limit(e.clientX - start.current.x, innerWidth - box.width),
              top: limit(e.clientY - start.current.y, innerHeight - box.height),
            })
          }}
        >
          <GripVertical size={14} />
        </div>
        {controls.map(([label, Icon], index) => {
          const add = cardTools.includes(label)
          const data = { kind: label.toLowerCase() } as CardData
          return (
            <button
              key={label}
              title={label}
              aria-label={label}
              data-tip={minimal ? label : ''}
              aria-pressed={mode === label.toLowerCase() || popup === label}
              disabled={locked && index > 1 && index < 12}
              className={[2, 4, 10, 11, 12].includes(index) ? 'mb-divide' : ''}
              draggable={add}
              onDragStart={(e) => drag(e, data)}
              onClick={(e) => {
                setPopup(undefined)
                if (index < 4) setMode(label.toLowerCase() as Mode)
                else if (add) insert(data)
                else if (label === 'Image') upload(false)
                else if (label !== popup) {
                  const r = e.currentTarget.getBoundingClientRect()
                  setAnchor({
                    x: r.left + r.width / 2,
                    y: r.top + r.height / 2,
                  })
                  setPopup(label as Popup)
                }
              }}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
      {popup && (
        <section
          className="mb-popup"
          style={{
            left,
            width: popWidth,
            ...(vertical
              ? { bottom: 12 }
              : low
                ? {
                    bottom: innerHeight - anchor.y + 30,
                    maxHeight: anchor.y - 38,
                  }
                : {
                    top: anchor.y + 30,
                    maxHeight: innerHeight - anchor.y - 38,
                  }),
          }}
        >
          <header>
            {popup === 'Settings'
              ? 'Canvas Settings'
              : popup === 'Keys'
                ? 'Keyboard Shortcuts'
                : popup === 'Elements'
                  ? 'Add to canvas'
                  : popup}
            <button
              aria-label="Close panel"
              onClick={() => setPopup(undefined)}
            >
              <X size={14} />
            </button>
          </header>
          {panel}
        </section>
      )}
    </>
  )
}
