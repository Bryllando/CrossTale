import {
  memo,
  useContext,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  Handle,
  NodeResizer,
  NodeToolbar,
  Position,
  useReactFlow,
  useStore,
  type NodeProps,
} from '@xyflow/react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  GripVertical,
  Italic,
  ListTodo,
  Minus,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import { words } from '../model'
import { type Card, type CardData, CardContext, type Shape } from './board'
import './cards.css'

type Patch = (changes: Partial<CardData>) => void
type EditorProps = { data: CardData; change: Patch; locked: boolean }
const field = 'nodrag nopan nowheel'

const shapes: Record<Shape, string> = {
  rectangle: 'M0 0H100V100H0Z',
  circle: 'M0 50a50 50 0 1 1 100 0a50 50 0 1 1 -100 0',
  diamond: 'M50 0L100 50 50 100 0 50Z',
  triangle: 'M50 0L100 100H0Z',
  hexagon: 'M25 0H75L100 50 75 100H25L0 50Z',
  star: 'M50 0L62 36 100 36 70 59 81 97 50 74 19 97 30 59 0 36 38 36Z',
  'arrow-right': 'M0 28H58V0L100 50 58 100V72H0Z',
  'arrow-left': 'M100 28H42V0L0 50 42 100V72H100Z',
  'arrow-down': 'M28 0H72V58H100L50 100 0 58H28Z',
  'arrow-up': 'M28 100H72V42H100L50 0 0 42H28Z',
}
const paper = [
  '#fde68a',
  '#fff8bb',
  '#ffcbc7',
  '#ffdfc4',
  '#c4f2cf',
  '#cbeaff',
  '#e6d4fb',
  '#ffffff',
]
const noteColors = ['#fffdf1', '#eff7ff', '#f8f0ff', '#fff1f6', '#edfff3']
const labels = {
  sticky: ['Sticky note', 'Write a note...'],
  text: ['Text', 'Type here...'],
  quote: ['Quote', 'Write a quote...'],
  shape: ['Shape label', ''],
} as const

function textStyle(d: CardData): CSSProperties {
  return {
    fontSize:
      d.fontSize ?? (d.kind === 'text' ? 22 : d.kind === 'quote' ? 16 : 14),
    fontWeight: (d.bold ?? d.kind === 'text') ? 700 : 400,
    fontStyle: (d.italic ?? d.kind === 'quote') ? 'italic' : 'normal',
    textAlign: d.align ?? (d.kind === 'shape' ? 'center' : 'left'),
    color: d.ink ?? '#25150e',
  }
}

function Writing({
  data,
  change,
  locked,
  selected,
}: EditorProps & { selected: boolean }) {
  const kind = data.kind as keyof typeof labels
  const [label, placeholder] = labels[kind]
  const [typing, setTyping] = useState(
    selected && !data.text && kind !== 'shape',
  )
  const editing = !locked && typing && selected
  const style = textStyle(data)
  if (kind === 'shape') style.color = '#281910'
  return (
    <>
      {kind === 'quote' && (
        <div className="mc-quote-heading">
          Quote <span>“</span>
        </div>
      )}
      {kind === 'shape' && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={shapes[data.shape ?? 'rectangle']}
            fill={data.color ?? '#f7f3e8'}
            stroke={data.ink ?? '#1a1a1a'}
            strokeWidth={data.stroke ?? 2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {editing ? (
        <textarea
          className={'mc-writing ' + field}
          style={style}
          autoFocus
          value={data.text ?? ''}
          aria-label={label}
          placeholder={placeholder}
          onChange={(e) => change({ text: e.target.value })}
          onBlur={() => setTyping(false)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') e.currentTarget.blur()
          }}
        />
      ) : (
        <div
          className="mc-writing nowheel"
          style={style}
          role="button"
          aria-label={'Edit ' + label}
          tabIndex={locked ? -1 : 0}
          onClick={() => setTyping(true)}
          onDoubleClick={() => setTyping(true)}
          onKeyDown={(e) => {
            if (!locked && e.key === 'Enter') setTyping(true)
          }}
        >
          {data.text || <i>{placeholder}</i>}
        </div>
      )}
    </>
  )
}

function Photo({ data, change, locked }: EditorProps) {
  const framed = data.frame === 'polaroid'
  return (
    <>
      <img
        src={data.src}
        draggable={false}
        alt={data.title || 'Board image'}
        style={{ objectFit: data.fit ?? (framed ? 'contain' : 'cover') }}
      />
      {framed && (
        <div className="mc-caption">
          <input
            className={field}
            aria-label="Image caption title"
            placeholder="Add a title"
            value={data.title ?? ''}
            maxLength={80}
            readOnly={locked}
            onChange={(e) => change({ title: e.target.value })}
          />
          <textarea
            className={field}
            aria-label="Image caption description"
            placeholder="Add a description"
            value={data.text ?? ''}
            maxLength={360}
            readOnly={locked}
            onChange={(e) => change({ text: e.target.value })}
          />
        </div>
      )}
    </>
  )
}

function TaskList({ data, change, locked }: EditorProps) {
  const [task, setTask] = useState('')
  const tasks = data.tasks ?? []
  const done = tasks.filter((t) => t.done).length
  const list = useRef<HTMLDivElement>(null)
  const patch = (i: number, values: Partial<(typeof tasks)[number]>) =>
    change({ tasks: tasks.map((t, j) => (i === j ? { ...t, ...values } : t)) })
  return (
    <>
      <div className="mc-todo-top">
        <ListTodo size={16} />
        <input
          className={field}
          aria-label="List name"
          value={data.title ?? 'To Do'}
          maxLength={90}
          readOnly={locked}
          onChange={(e) => change({ title: e.target.value })}
        />
        <small>
          {done}/{tasks.length}
        </small>
      </div>
      <div className="mc-progress">
        <span
          style={{
            width: (tasks.length ? (done / tasks.length) * 100 : 0) + '%',
          }}
        />
      </div>
      <div className="mc-tasks nowheel" ref={list}>
        {tasks.map((t, i) => (
          <div key={i} className={'mc-task ' + field} data-done={t.done}>
            <button
              role="checkbox"
              aria-label={t.text || 'Task ' + (i + 1)}
              aria-checked={t.done}
              disabled={locked}
              onClick={() => patch(i, { done: !t.done })}
            >
              {t.done && <Check size={12} />}
            </button>
            <input
              aria-label={'Task ' + (i + 1)}
              readOnly={locked}
              value={t.text}
              maxLength={500}
              onChange={(e) => patch(i, { text: e.target.value })}
            />
            {!locked && (
              <button
                title="Remove task"
                aria-label={'Remove task ' + (i + 1)}
                onClick={() =>
                  change({ tasks: tasks.filter((_, j) => j !== i) })
                }
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!locked && (
        <form
          className={'mc-new-task ' + field}
          onSubmit={(e) => {
            e.preventDefault()
            if (!task.trim()) return
            change({ tasks: [...tasks, { text: task.trim(), done: false }] })
            setTask('')
            requestAnimationFrame(() => {
              if (list.current)
                list.current.scrollTop = list.current.scrollHeight
            })
          }}
        >
          <button aria-label="Add task" disabled={!task.trim()}>
            <Plus size={12} />
          </button>
          <input
            aria-label="Add a task"
            placeholder="Add a task…"
            value={task}
            maxLength={500}
            onChange={(e) => setTask(e.target.value)}
          />
        </form>
      )}
    </>
  )
}

function PaletteCard({ data, change, locked }: EditorProps) {
  const colors = data.colors?.length ? data.colors : [data.color ?? '#5d4037']
  return (
    <>
      <div className="mc-swatches">
        {colors.map((color, i) => (
          <div key={i} style={{ backgroundColor: color }}>
            <label className={field} title={'Change ' + color}>
              {color}
              <input
                aria-label={'Swatch ' + (i + 1)}
                disabled={locked}
                type="color"
                value={color}
                onChange={(e) =>
                  change({
                    colors: colors.map((c, j) =>
                      i === j ? e.target.value : c,
                    ),
                  })
                }
              />
            </label>
          </div>
        ))}
      </div>
      <div className="mc-colors-title">
        <input
          className={field}
          aria-label="Palette name"
          placeholder="Palette"
          readOnly={locked}
          value={data.title ?? ''}
          maxLength={80}
          onChange={(e) => change({ title: e.target.value })}
        />
        {colors.map((c, i) => (
          <span key={i} style={{ backgroundColor: c }} />
        ))}
      </div>
    </>
  )
}

function Story({ data }: { data: CardData }) {
  const { doc, openStory } = useContext(CardContext)
  const { kind, storyId } = data
  const open = () => openStory(data)
  const missing = (
    <span className="mc-missing">This {kind} is no longer in your novel.</span>
  )
  if (kind === 'character') {
    const person = doc.characters.find((c) => c.id === storyId)
    if (!person) return missing
    return (
      <>
        <div className="mc-portrait">
          {person.name
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s[0])
            .join('')
            .toUpperCase()}
        </div>
        <div className="mc-bio nowheel">
          <button
            title="Open character"
            aria-label="Open character"
            className={field}
            onClick={open}
          >
            <ExternalLink size={12} />
          </button>
          <strong>{person.name}</strong>
          <small>{person.role}</small>
          <p>{person.bio || <i>No description yet.</i>}</p>
        </div>
      </>
    )
  }
  const chapter =
    kind === 'chapter' && doc.chapters.find((c) => c.id === storyId)
  const note = kind === 'note' && doc.notes.find((n) => n.id === storyId)
  if (!chapter && !note) return missing
  return (
    <>
      <div className="mc-ref-heading">
        {chapter ? (
          <>
            <BookOpen size={13} />
            Chapter <span>{chapter.status}</span>
          </>
        ) : (
          note && (
            <>
              <StickyNote size={15} />
              <div>
                Field note<small>{note.category}</small>
              </div>
              {note.pinned && <span>Pinned</span>}
            </>
          )
        )}
      </div>
      <div className="mc-ref-body nowheel">
        {chapter && (
          <>
            <strong>{chapter.title}</strong>
            <p>{words(chapter.body)} words</p>
          </>
        )}
        {note && (
          <>
            <strong>{note.title}</strong>
            <p>{note.body || <i>No note content yet.</i>}</p>
          </>
        )}
      </div>
      <div className="mc-ref-footer">
        <button className={field} onClick={open}>
          <Pencil size={11} />
          {chapter ? 'Open Editor' : 'Edit note'}
        </button>
      </div>
    </>
  )
}

function Drawing({ data }: { data: CardData }) {
  const { points = [], baseW = 1, baseH = 1 } = data
  return (
    <svg viewBox={`0 0 ${baseW} ${baseH}`} preserveAspectRatio="none">
      <polyline
        points={points.map(([x, y]) => x + ',' + y).join(' ')}
        stroke={data.color ?? '#271710'}
        strokeWidth={data.stroke ?? 3}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function tool(
  label: string,
  icon: ReactNode,
  click: () => void,
  active?: boolean,
) {
  return (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={click}
    >
      {icon}
    </button>
  )
}

function Colors({
  label,
  value,
  swatches,
  set,
}: {
  label: string
  value: string
  swatches: string[]
  set: (value: string) => void
}) {
  return (
    <>
      <span>{label}</span>
      {swatches.map((c) => (
        <button
          key={c}
          title={c}
          aria-label={label + ' ' + c}
          aria-pressed={value === c}
          className="mc-dot"
          style={{ backgroundColor: c }}
          onClick={() => set(c)}
        />
      ))}
      <label title={'Custom ' + label.toLowerCase()} className="mc-custom">
        <input
          type="color"
          aria-label={label + ' color'}
          value={value === 'transparent' ? '#ffffff' : value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    </>
  )
}

function FormatBar({ data: d, change }: { data: CardData; change: Patch }) {
  const { kind } = d
  const style = textStyle(d)
  const size = Number(style.fontSize)
  const drawing = kind === 'drawing',
    image = kind === 'image',
    shape = kind === 'shape'
  const fill = kind === 'quote' ? noteColors : paper
  const weight = d.stroke ?? (image ? 0 : drawing ? 3 : 2)
  const ink = ['#211913', '#be241c', '#ffffff']
  if (!(kind in labels) && !image && !drawing) return null
  return (
    <NodeToolbar
      className={'mc-bar mc-format mb-no-export ' + field}
      style={{
        top: 'auto',
        left: '50%',
        bottom: 'var(--mb-format-bottom, 80px)',
        transform: 'translateX(-50%)',
        zIndex: 8,
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onWheel={(e) => {
        if (!e.deltaX && !e.shiftKey) e.currentTarget.scrollLeft += e.deltaY
      }}
    >
      {shape && (
        <>
          <span>Shape</span>
          {(Object.keys(shapes) as Shape[]).map((key) => {
            const [first, direction] = key.split('-')
            const title = direction ? direction + ' arrow' : first
            return tool(
              title.charAt(0).toUpperCase() + title.slice(1),
              <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
                <path d={shapes[key]} />
              </svg>,
              () => change({ shape: key }),
              key === (d.shape ?? 'rectangle'),
            )
          })}
          <b />
        </>
      )}
      {image && (
        <>
          <span>Frame</span>
          {tool(
            'Plain',
            'Plain',
            () => change({ frame: 'plain' }),
            d.frame !== 'polaroid',
          )}
          {tool(
            'Polaroid',
            'Polaroid',
            () => change({ frame: 'polaroid' }),
            d.frame === 'polaroid',
          )}
          <b />
        </>
      )}
      {(kind === 'sticky' || kind === 'quote' || shape) && (
        <>
          <Colors
            label={shape ? 'Fill' : 'Paper'}
            swatches={fill}
            value={d.color ?? (shape ? '#f7f3e8' : fill[0])}
            set={(color) => change({ color })}
          />
          {shape &&
            tool(
              'No fill',
              'None',
              () => change({ color: 'transparent' }),
              d.color === 'transparent',
            )}
          <b />
        </>
      )}
      <Colors
        label={image ? 'Border' : shape || drawing ? 'Stroke' : 'Ink'}
        swatches={ink}
        value={(drawing ? d.color : d.ink) || (shape ? '#1a1a1a' : ink[0])}
        set={(value) => change(drawing ? { color: value } : { ink: value })}
      />
      {(shape || drawing || image) && (
        <>
          <b />
          <span>Width</span>
          {(drawing ? [1, 2, 3, 5, 8, 12] : [0, 1, 2, 3, 4]).map((n) =>
            tool('Width ' + n, n, () => change({ stroke: n }), weight === n),
          )}
        </>
      )}
      {image && (
        <>
          <b />
          <span>Radius</span>
          <input
            aria-label="Corner radius"
            type="range"
            min="0"
            max="60"
            value={d.radius ?? 7}
            onChange={(e) => change({ radius: e.target.valueAsNumber })}
          />
          <b />
          <span>Fit</span>
          {(['contain', 'cover', 'fill'] as const).map((f) =>
            tool(
              f,
              f,
              () => change({ fit: f }),
              f === (d.fit ?? (d.frame === 'polaroid' ? 'contain' : 'cover')),
            ),
          )}
        </>
      )}
      {kind in labels && (
        <>
          <b />
          {tool('Decrease font size', <Minus />, () =>
            change({ fontSize: Math.max(8, size - 2) }),
          )}
          <strong>{size}</strong>
          {tool('Increase font size', <Plus />, () =>
            change({ fontSize: Math.min(96, size + 2) }),
          )}
          {tool(
            'Bold',
            <Bold />,
            () => change({ bold: style.fontWeight !== 700 }),
            style.fontWeight === 700,
          )}
          {tool(
            'Italic',
            <Italic />,
            () => change({ italic: style.fontStyle !== 'italic' }),
            style.fontStyle === 'italic',
          )}
          <b />
          {(['left', 'center', 'right'] as const).map((a, i) =>
            tool(
              'Align ' + a,
              [<AlignLeft />, <AlignCenter />, <AlignRight />][i],
              () => change({ align: a }),
              style.textAlign === a,
            ),
          )}
          {kind === 'text' &&
            tool(
              'Text border',
              'Border',
              () => change({ stroke: d.stroke ? 0 : 2 }),
              !!d.stroke,
            )}
        </>
      )}
    </NodeToolbar>
  )
}

function Rotation({
  id,
  degrees,
  preview,
  change,
}: {
  id: string
  degrees: number
  preview: (angle?: number) => void
  change: Patch
}) {
  const { getNode, flowToScreenPosition } = useReactFlow<Card>()
  const turn = useRef<((e: PointerEvent) => number) | null>(null)
  return (
    <NodeToolbar
      position={Position.Bottom}
      offset={20}
      className={'mc-bar mc-rotate mb-no-export ' + field}
    >
      <button
        title="Drag to rotate, double-click to reset"
        aria-label="Reset rotation"
        onPointerDown={(e) => {
          const node = getNode(id)
          if (!node) return
          const center = flowToScreenPosition({
            x: node.position.x + (node.width ?? 0) / 2,
            y: node.position.y + (node.height ?? 0) / 2,
          })
          const angle = (p: PointerEvent) =>
            (Math.atan2(p.clientY - center.y, p.clientX - center.x) * 180) /
            Math.PI
          const initial = angle(e)
          e.currentTarget.setPointerCapture(e.pointerId)
          turn.current = (p) =>
            ((Math.round(degrees + angle(p) - initial) % 360) + 360) % 360
        }}
        onPointerMove={(e) => {
          if (turn.current) preview(turn.current(e))
        }}
        onPointerUp={(e) => {
          if (!turn.current) return
          const next = turn.current(e)
          if (next !== (getNode(id)?.data.rotation ?? 0))
            change({ rotation: next })
          turn.current = null
          preview()
        }}
        onLostPointerCapture={() => {
          turn.current = null
          preview()
        }}
        onClick={(e) => {
          if (!e.detail) change({ rotation: 0 })
        }}
        onDoubleClick={() => change({ rotation: 0 })}
      >
        <RotateCcw />
      </button>
      <input
        aria-label="Rotation"
        type="number"
        min="-360"
        max="360"
        value={degrees}
        onChange={(e) =>
          change({
            rotation: Math.min(
              360,
              Math.max(-360, e.target.valueAsNumber || 0),
            ),
          })
        }
      />
      °
    </NodeToolbar>
  )
}

function ActionBar({
  id,
  data,
  change,
  preview,
}: {
  id: string
  data: CardData
  change: Patch
  preview: (angle?: number) => void
}) {
  const { duplicate, remove, layer } = useContext(CardContext)
  const { getNode, getZoom } = useReactFlow<Card>()
  const move = useStore((s) => s.triggerNodeChanges)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const pending = useRef<{ x: number; y: number } | null>(null)
  const [swatches, setSwatches] = useState(false)
  const flip = useStore(
    (s) =>
      s.transform[1] +
        (s.nodeLookup.get(id)?.position.y ?? 0) * s.transform[2] <
      125,
  )
  const rotatable = ['image', 'shape', 'text', 'drawing', 'sticky'].includes(
    data.kind,
  )
  const degrees = data.rotation ?? 0
  return (
    <>
      <NodeToolbar
        className={'mc-bar mc-actions mb-no-export ' + field}
        offset={22}
        position={flip ? Position.Bottom : Position.Top}
      >
        <button
          className="mc-move"
          title="Drag to move"
          aria-label="Drag to move"
          onPointerDown={(e) => {
            const pos = getNode(id)?.position
            if (!pos) return
            e.currentTarget.setPointerCapture(e.pointerId)
            origin.current = {
              x: pos.x - e.clientX / getZoom(),
              y: pos.y - e.clientY / getZoom(),
            }
          }}
          onPointerMove={(e) => {
            if (
              !origin.current ||
              !e.currentTarget.hasPointerCapture(e.pointerId)
            )
              return
            pending.current = {
              x: origin.current.x + e.clientX / getZoom(),
              y: origin.current.y + e.clientY / getZoom(),
            }
            move([
              {
                id,
                type: 'position',
                position: pending.current,
                dragging: true,
              },
            ])
          }}
          onLostPointerCapture={() => {
            if (pending.current)
              move([
                {
                  id,
                  type: 'position',
                  position: pending.current,
                  dragging: false,
                },
              ])
            origin.current = pending.current = null
          }}
        >
          <GripVertical />
        </button>
        <b />
        {tool('Duplicate', <Copy />, () => duplicate(id))}
        {tool('Bring to front', <ArrowUpToLine />, () => layer(id, true))}
        {tool('Send to back', <ArrowDownToLine />, () => layer(id, false))}
        {(data.kind === 'sticky' || data.kind === 'shape') &&
          tool('Color', <Palette />, () => setSwatches(!swatches), swatches)}
        <b />
        {tool('Delete', <Trash2 />, () => remove(id))}
        {swatches && (
          <div
            className="mc-bar mc-popover"
            style={flip ? { top: '110%' } : { bottom: '110%' }}
          >
            <Colors
              label="Color"
              value={data.color ?? paper[0]}
              swatches={paper}
              set={(color) => {
                change({ color })
                setSwatches(false)
              }}
            />
          </div>
        )}
      </NodeToolbar>
      {rotatable && !flip && (
        <Rotation id={id} degrees={degrees} preview={preview} change={change} />
      )}
      <FormatBar data={data} change={change} />
    </>
  )
}

function CardNode({ data, id, selected, isConnectable }: NodeProps<Card>) {
  const { locked, update } = useContext(CardContext)
  const [angle, preview] = useState<number>()
  const change: Patch = (patch) => {
    if (!locked) update(id, patch)
  }
  const props = { data, change, locked }
  const { kind } = data
  const rotation = angle ?? data.rotation
  const style: CSSProperties = {
    transform: rotation ? `rotate(${rotation}deg)` : undefined,
  }
  if (kind === 'sticky' || kind === 'quote' || kind === 'text')
    style.backgroundColor = data.color
  if (kind === 'image' || kind === 'text') {
    style.borderColor = kind === 'text' ? '#59483399' : (data.ink ?? '#211913')
    style.borderWidth = data.stroke ?? 0
    style.borderRadius = data.radius
  }
  const small = kind === 'drawing' || kind === 'shape'
  return (
    <>
      <div
        className={'mc-body mc-' + kind}
        data-frame={data.frame}
        style={style}
      >
        {kind in labels ? (
          <Writing {...props} selected={selected} />
        ) : kind === 'image' ? (
          <Photo {...props} />
        ) : kind === 'drawing' ? (
          <Drawing data={data} />
        ) : kind === 'todo' ? (
          <TaskList {...props} />
        ) : kind === 'palette' ? (
          <PaletteCard {...props} />
        ) : (
          <Story data={data} />
        )}
      </div>
      {selected && !locked && (
        <ActionBar
          id={id}
          data={angle === undefined ? data : { ...data, rotation: angle }}
          change={change}
          preview={preview}
        />
      )}
      <NodeResizer
        isVisible={selected && !locked}
        color="#89603b"
        keepAspectRatio={kind === 'sticky'}
        minWidth={small ? 10 : kind === 'todo' ? 165 : 80}
        minHeight={
          small ? 10 : kind === 'todo' ? 135 : kind === 'text' ? 30 : 70
        }
        handleClassName="mc-resize"
        lineClassName="mc-resize"
      />
      {Object.values(Position).map((position) => (
        <Handle
          className="mc-handle"
          key={position}
          id={position}
          type="source"
          position={position}
          isConnectable={isConnectable && !locked}
        />
      ))}
    </>
  )
}

export default memo(CardNode)
