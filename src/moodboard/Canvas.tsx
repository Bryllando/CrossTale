import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  Background,
  BaseEdge,
  ConnectionMode,
  EdgeLabelRenderer,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  getStraightPath,
  useReactFlow,
  type EdgeProps,
  type XYPosition,
} from '@xyflow/react'
import {
  BookOpen,
  Lock,
  LockOpen,
  Map,
  Maximize,
  Minus,
  Pencil,
  Plus,
  Square,
  StickyNote,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import '@xyflow/react/dist/style.css'
import './canvas.css'
import { type Novel, uid } from '../model'
import {
  CardContext,
  type Board,
  type Card,
  type CardData,
  type Link,
  type StoryKind,
} from './board'
import { makeCard, selected, useBoard } from './useBoard'
import { preference, rememberPreference } from './storage'
import {
  Sidebar,
  Toolbar,
  dragFormat,
  usePreference,
  type Mode,
} from './Toolbar'
import BoardHeader, { backgroundStyle, imageData } from './BoardHeader'
import CardNode from './CardNode'
import StoryPicker from './StoryPicker'

type Props = {
  board: Board
  doc: Novel
  change: (next: Board, novel?: Novel) => boolean
  back: () => void
  status: string
  flush: () => Promise<boolean>
  openStory: (data: CardData) => void
}
const initialLine = {
  color: '#432410',
  thickness: 2,
  pattern: 'flowing' as const,
}
// First-visit card on an empty board: each row names a shortcut that works.
const quickActions = [
  [Square, 'Add a shape', 'R / C', 'R for a rectangle, C for a circle'],
  [StickyNote, 'Drop a sticky note', 'S', 'S places a sticky note'],
  [Type, 'Free text', 'T', 'T places text anywhere'],
  [
    BookOpen,
    'Bring in a character',
    'Sidebar',
    'Drag one from Story Elements onto the board',
  ],
  [Pencil, 'Freehand draw', 'P', 'P switches to the pen'],
] as const
const welcomeKeys = ['r', 'c', 's', 't', 'p']
function Thread(props: EdgeProps<Link>) {
  const { id, data = initialLine, label, selected } = props
  const [path, x, y] = getStraightPath(props)
  return (
    <>
      <defs>
        <marker
          id={'tip-' + id}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto"
        >
          <path d="M0 1L10 5L0 9Z" fill={data.color} />
        </marker>
      </defs>
      <BaseEdge
        path={path}
        markerEnd={'url(#tip-' + id + ')'}
        className={'mb-thread ' + data.pattern}
        style={{
          stroke: data.color,
          strokeWidth: data.thickness + (selected ? 1.5 : 0),
        }}
      />
      {label && (
        <EdgeLabelRenderer>
          <span
            className="mb-thread-label"
            style={{
              transform:
                'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)',
            }}
          >
            {label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
const nodeTypes = { card: CardNode }
const edgeTypes = { thread: Thread }
const editing = (target: EventTarget | null) =>
  target instanceof Element &&
  (!!target.closest('input, textarea, select, [contenteditable=true]') ||
    !!document.querySelector('dialog[open]'))
const duration = () =>
  matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 280
const mobile = () => innerWidth < 760

export default function Canvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Workspace {...props} />
    </ReactFlowProvider>
  )
}
function Workspace({
  board,
  doc,
  change,
  openStory,
  back,
  status,
  flush,
}: Props) {
  const flow = useReactFlow<Card, Link>()
  const model = useBoard(board, change)
  const { view, commit, current } = model
  const [mode, setMode] = useState<Mode>('select')
  const [locked, lock] = useState(false)
  const [mini, setMini] = usePreference('map', !mobile())
  const [tab, setTab] = useState<StoryKind | null>(() =>
    preference('sidebar-' + board.id, mobile() ? 'closed' : 'open') === 'closed'
      ? null
      : 'character',
  )
  const [notice, notify] = useState('')
  const [welcome, setWelcome] = useState(
    () => !board.nodes.length && preference('welcomed', '') !== 'yes',
  )
  function getStarted() {
    setWelcome(false)
    rememberPreference('welcomed', 'yes')
  }
  const [picker, setPicker] = useState<StoryKind>()
  const [context, setContext] = useState<XYPosition & { id: string }>()
  const [viewport] = useState(() => {
    try {
      return JSON.parse(preference('view-' + board.id, 'null'))
    } catch {
      return null
    }
  })
  const [pen, setPen] = useState({ color: '#2c1810', stroke: 3 })
  const clipboard = useRef<ReturnType<typeof selected> | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const background = useRef(false)
  const active = useRef(true)
  const isSelect = mode === 'select' && !locked
  const line = view.edges.find((e) => e.selected)
  const options = line?.data ?? initialLine
  function sidebar(next: StoryKind | null) {
    setTab(next)
    rememberPreference('sidebar-' + board.id, next ? 'open' : 'closed')
  }
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3000)
    return () => clearTimeout(timer)
  }, [notice])
  // Adding the first card counts as getting started.
  const hasCards = view.nodes.length > 0
  useEffect(() => {
    if (hasCards && welcome) getStarted()
  }, [hasCards, welcome])
  function tool(next: Mode) {
    if (next !== 'select') model.selectAll(false)
    setContext(undefined)
    setMode(next)
  }
  function position(point?: XYPosition) {
    return flow.screenToFlowPosition(
      point || { x: innerWidth / 2, y: innerHeight / 2 },
    )
  }
  function insert(data: CardData, point?: XYPosition) {
    if (locked) return
    if (mobile()) sidebar(null)
    const center = position(point)
    if (data.kind === 'text') data = { stroke: 3, bold: true, ...data }
    if (data.kind === 'sticky') data = { color: '#fde68a', ...data }
    const node = makeCard(data, center)
    if (!point) {
      const busy = (n: Card) =>
        Math.abs(n.position.x - node.position.x) < 14 &&
        Math.abs(n.position.y - node.position.y) < 14
      while (current.current.nodes.some(busy)) {
        node.position.x += 24
        node.position.y += 24
      }
    }
    model.add([node])
    tool('select')
  }
  async function images(files: File[], bg = false, point?: XYPosition) {
    if (locked || !files.length) return
    try {
      const cards: Card[] = []
      const center = position(point)
      for (const file of files) {
        const { src, ratio } = await imageData(file, bg ? 1920 : 1280)
        if (!active.current) return
        if (bg) {
          commit({ background: src })
          return
        }
        const w = Math.min(360, Math.max(100, Math.round(280 * ratio)))
        cards.push(
          makeCard({ kind: 'image', src }, center, [
            w,
            Math.min(460, Math.round(w / ratio)),
          ]),
        )
        center.x += 32
        center.y += 32
      }
      model.add(cards)
      tool('select')
    } catch {
      notify('Choose a readable PNG, JPEG, GIF, AVIF, BMP or WebP image.')
    }
  }
  function fit() {
    if (view.nodes.length)
      void flow.fitView({ padding: 0.2, duration: duration() })
    else
      void flow.setViewport({ x: 0, y: 0, zoom: 1 }, { duration: duration() })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.getElementById('root')?.inert) return
      if (editing(e.target) || e.altKey || e.isComposing) return
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (k !== 'control' && k !== 'meta' && k !== 'shift') setContext(undefined)
      if (welcome) {
        if (k === 'escape' || k === 'enter') {
          e.preventDefault()
          getStarted()
          return
        }
        if (ctrl || !welcomeKeys.includes(k)) return
        getStarted()
      }
      if (k === 'escape') {
        tool('select')
        model.selectAll(false)
        return
      }
      if (ctrl && k === '0') {
        e.preventDefault()
        fit()
        return
      }
      if (ctrl && k === 's') {
        e.preventDefault()
        void flush()
        return
      }
      if (locked) return
      if (ctrl) {
        if (k === 'c' && current.current.nodes.some((n) => n.selected))
          clipboard.current = selected(current.current)
        else if (k === 'd') model.duplicate()
        else if (k === 'a') model.selectAll(true)
        else if (k === 'z' || k === 'y') model.undo(k === 'y' || e.shiftKey)
        else return
      } else {
        const modes: Record<string, Mode> = {
          v: 'select',
          h: 'pan',
          p: 'draw',
          e: 'erase',
        }
        const cards: Record<string, CardData> = {
          s: { kind: 'sticky' },
          q: { kind: 'quote' },
          t: { kind: 'text' },
          r: { kind: 'shape' },
          c: { kind: 'shape', shape: 'circle' },
        }
        if (modes[k]) tool(modes[k])
        else if (cards[k]) insert(cards[k])
        else if (k === 'delete' || k === 'backspace') model.remove()
        else return
      }
      e.preventDefault()
    }
    function paste(e: ClipboardEvent) {
      if (locked || editing(e.target)) return
      const files = Array.from(e.clipboardData?.files || [])
      if (files.length) void images(files)
      else if (clipboard.current) model.duplicate(undefined, clipboard.current)
      else if (e.clipboardData?.getData('text/plain'))
        insert({ kind: 'text', text: e.clipboardData.getData('text/plain') })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('paste', paste)
    }
  })
  function editLink(patch: Partial<Link>) {
    commit(
      { edges: view.edges.map((e) => (e === line ? { ...e, ...patch } : e)) },
      'edge-' + line?.id,
    )
  }
  return (
    <CardContext.Provider
      value={{
        doc,
        locked: !isSelect,
        update: model.update,
        remove: model.remove,
        duplicate: model.duplicate,
        layer: model.layer,
        openStory,
      }}
    >
      <div
        className={'mb-canvas ' + mode}
        aria-label="Moodboard canvas"
        style={backgroundStyle(view.background)}
        onPointerDown={(e) => {
          if (!(e.target as Element).closest('.mb-context'))
            setContext(undefined)
        }}
      >
        <ReactFlow<Card, Link>
          nodes={view.nodes}
          edges={view.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          minZoom={0.1}
          maxZoom={3}
          defaultViewport={viewport || undefined}
          fitView={!viewport && !!board.nodes.length}
          fitViewOptions={{ padding: 0.24, maxZoom: 1 }}
          connectionMode={ConnectionMode.Loose}
          selectionMode={SelectionMode.Partial}
          deleteKeyCode={null}
          nodesDraggable={isSelect}
          nodesConnectable={isSelect}
          elementsSelectable={isSelect}
          panOnDrag={locked || mode === 'pan' || [1, 2]}
          selectionOnDrag={isSelect}
          elevateNodesOnSelect
          onNodesChange={model.onNodesChange}
          onEdgesChange={model.onEdgesChange}
          onConnect={(connection) => {
            if (!isSelect || connection.source === connection.target) return
            commit({
              edges: [
                ...current.current.edges,
                { ...connection, type: 'thread', id: uid(), data: initialLine },
              ],
            })
          }}
          onReconnect={(edge, next) => {
            if (isSelect && next.source !== next.target)
              commit({
                edges: view.edges.map((e) =>
                  e.id === edge.id ? { ...e, ...next } : e,
                ),
              })
          }}
          onMoveEnd={(_, next) =>
            rememberPreference('view-' + board.id, JSON.stringify(next))
          }
          onNodeContextMenu={(e, n) => {
            e.preventDefault()
            if (!isSelect) return
            model.onNodesChange(
              view.nodes.map((node) => ({
                type: 'select',
                id: node.id,
                selected: node.id === n.id,
              })),
            )
            setContext({
              id: n.id,
              x: Math.min(innerWidth - 170, e.clientX),
              y: Math.min(innerHeight - 170, e.clientY),
            })
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }}
          onDrop={(e) => {
            e.preventDefault()
            const point = { x: e.clientX, y: e.clientY }
            if (e.dataTransfer.files.length)
              void images(Array.from(e.dataTransfer.files), false, point)
            else {
              const raw = e.dataTransfer.getData(dragFormat)
              if (!raw) return
              try {
                const data = JSON.parse(raw)
                if (
                  [
                    'shape',
                    'sticky',
                    'text',
                    'quote',
                    'todo',
                    'note',
                    'chapter',
                    'character',
                    'palette',
                  ].includes(data.kind)
                )
                  insert(data, point)
              } catch {
                notify('This item cannot be added.')
              }
            }
          }}
        >
          {view.grid !== false && (
            <Background gap={24} size={2} color="#5d403738" />
          )}
          {mini && (
            <MiniMap
              pannable
              zoomable
              nodeColor="#b4763299"
              maskColor="#2c181014"
            />
          )}
        </ReactFlow>
        {(mode === 'draw' || mode === 'erase') && !locked && (
          <Sketch
            erase={mode === 'erase'}
            pen={pen}
            setPen={setPen}
            add={model.add}
            remove={model.remove}
          />
        )}
        {line && isSelect && (
          <div
            className="mb-strip"
            role="toolbar"
            aria-label="Connection settings"
          >
            <input
              aria-label="Connection label"
              placeholder="Label"
              value={String(line.label ?? '')}
              onChange={(e) => editLink({ label: e.target.value })}
            />
            <input
              type="color"
              aria-label="Line color"
              value={options.color}
              onChange={(e) =>
                editLink({ data: { ...options, color: e.target.value } })
              }
            />
            {(['solid', 'dashed', 'flowing'] as const).map((pattern) => (
              <button
                key={pattern}
                aria-pressed={pattern === options.pattern}
                onClick={() => editLink({ data: { ...options, pattern } })}
              >
                {pattern}
              </button>
            ))}
            <input
              type="range"
              min="1"
              max="8"
              aria-label="Line thickness"
              value={options.thickness}
              onChange={(e) =>
                editLink({ data: { ...options, thickness: +e.target.value } })
              }
            />
            <button
              title="Delete connection"
              onClick={() => model.remove(line.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
        <div className="mb-zoom">
          <button
            title="Zoom in"
            onClick={() => void flow.zoomIn({ duration: duration() })}
          >
            <Plus />
          </button>
          <button
            title="Zoom out"
            onClick={() => void flow.zoomOut({ duration: duration() })}
          >
            <Minus />
          </button>
          <button title="Fit view" onClick={fit}>
            <Maximize />
          </button>
          <button
            title={locked ? 'Unlock' : 'Lock'}
            onClick={() => {
              lock(!locked)
              tool(locked ? 'select' : 'pan')
            }}
          >
            {locked ? <Lock /> : <LockOpen />}
          </button>
          <button
            title="Toggle minimap"
            aria-pressed={mini}
            onClick={() => setMini(!mini)}
          >
            <Map />
          </button>
        </div>
        <BoardHeader
          novel={doc.title}
          model={model}
          locked={locked}
          back={back}
          flush={flush}
          notify={notify}
          status={status}
        />
        <Toolbar
          mode={mode}
          setMode={tool}
          insert={insert}
          content={view}
          commit={commit}
          story={setPicker}
          locked={locked}
          upload={(bg) => {
            background.current = bg
            input.current?.click()
          }}
        />
        <Sidebar doc={doc} tab={tab} setTab={sidebar} insert={insert} />
        {welcome && !view.nodes.length && (
          <div className="mb-welcome">
            <section role="dialog" aria-labelledby="mb-welcome-title">
              <h2 id="mb-welcome-title">Welcome to your Board</h2>
              <p>Start building your visual plan with a quick action:</p>
              <ul>
                {quickActions.map(([Icon, title, key, hint]) => (
                  <li key={title}>
                    <span aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <div>
                      <strong>{title}</strong>
                      <small>
                        <kbd>{key}</kbd> {hint}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
              <button onClick={getStarted}>
                Get Started
              </button>
            </section>
          </div>
        )}
        {picker && (
          <StoryPicker
            doc={doc}
            kind={picker}
            close={() => setPicker(undefined)}
            add={(ids, next) => {
              const center = position()
              const columns = Math.ceil(Math.sqrt(ids.length))
              const cards = ids.map((storyId, i) =>
                makeCard(
                  { kind: picker, storyId },
                  {
                    x: center.x + ((i % columns) - (columns - 1) / 2) * 285,
                    y:
                      center.y +
                      (Math.floor(i / columns) -
                        (Math.ceil(ids.length / columns) - 1) / 2) *
                        320,
                  },
                ),
              )
              if (model.add(cards, [], next)) {
                tool('select')
                setPicker(undefined)
                if (cards.length > 1) requestAnimationFrame(fit)
              }
            }}
          />
        )}
        <input
          type="file"
          aria-label="Upload image"
          hidden
          multiple
          ref={input}
          accept="image/*"
          onChange={(e) => {
            void images(Array.from(e.target.files || []), background.current)
            e.target.value = ''
          }}
        />
        {context && view.nodes.some((n) => n.id === context.id && n.selected) && (
          <div
            className="mb-context"
            style={{ left: context.x, top: context.y }}
            onClick={() => setContext(undefined)}
          >
            <button
              onClick={() => {
                clipboard.current = selected(view)
              }}
            >
              Copy
            </button>
            <button onClick={() => model.duplicate(context.id)}>Duplicate</button>
            <button onClick={() => model.layer(context.id, true)}>
              Bring to front
            </button>
            <button onClick={() => model.layer(context.id, false)}>
              Send to back
            </button>
            <button onClick={() => model.remove(context.id)}>Delete</button>
          </div>
        )}
        {notice && (
          <div className="mb-notice" role="status">
            {notice}
            <button title="Dismiss" onClick={() => notify('')}>
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </CardContext.Provider>
  )
}

type Pen = { color: string; stroke: number }
function Sketch({
  erase,
  pen,
  setPen,
  add,
  remove,
}: {
  erase: boolean
  pen: Pen
  setPen: (pen: Pen) => void
  add: (nodes: Card[]) => void
  remove: (id: string) => void
}) {
  const flow = useReactFlow<Card, Link>()
  const points = useRef<number[][]>([])
  const stroke = useRef<SVGPolylineElement>(null)
  function mark(e: PointerEvent<SVGSVGElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    if (erase) {
      // React Flow disables node hit testing outside selection mode. Map
      // the eraser into each stroke's own (rotated, zoomed) SVG coordinates.
      const strokes = document.querySelectorAll<SVGPolylineElement>(
        '.mc-drawing polyline',
      )
      const hit = Array.from(strokes)
        .reverse()
        .find((stroke) => {
          const transform = stroke.getScreenCTM()?.inverse()
          if (!transform) return false
          for (const offset of [0, -2, 2, -4, 4]) {
            if (
              stroke.isPointInStroke(
                new DOMPoint(e.clientX + offset, e.clientY).matrixTransform(
                  transform,
                ),
              ) ||
              stroke.isPointInStroke(
                new DOMPoint(e.clientX, e.clientY + offset).matrixTransform(
                  transform,
                ),
              )
            )
              return true
          }
          return false
        })
      const id = hit?.closest<HTMLElement>('.react-flow__node')?.dataset.id
      if (id) remove(id)
      return
    }
    points.current.push([e.clientX, e.clientY])
    stroke.current?.setAttribute('points', points.current.join(' '))
  }
  function finish() {
    const coords = points.current
    if (!coords.length) return
    stroke.current?.removeAttribute('points')
    points.current = []
    const pos = coords.map(([x, y]) => flow.screenToFlowPosition({ x, y }))
    const xs = pos.map((p) => p.x),
      ys = pos.map((p) => p.y)
    const x = Math.min(...xs) - pen.stroke,
      y = Math.min(...ys) - pen.stroke
    const w = Math.max(...xs) - x + pen.stroke,
      h = Math.max(...ys) - y + pen.stroke
    const path = pos.map((p) => [Math.round(p.x - x), Math.round(p.y - y)])
    if (path.length === 1) path.push(path[0])
    const node = makeCard(
      { kind: 'drawing', ...pen, baseW: w, baseH: h, points: path },
      { x: x + w / 2, y: y + h / 2 },
      [w, h],
    )
    add([{ ...node, selected: false }])
  }
  return (
    <>
      <svg
        className="mb-sketch"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          mark(e)
        }}
        onPointerMove={mark}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <polyline
          ref={stroke}
          fill="none"
          stroke={pen.color}
          strokeWidth={pen.stroke * flow.getZoom()}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!erase && (
        <div className="mb-strip" role="toolbar" aria-label="Pen settings">
          Stroke
          <input
            aria-label="Pen color"
            type="color"
            value={pen.color}
            onChange={(e) => setPen({ ...pen, color: e.target.value })}
          />
          {[1, 2, 3, 5, 8, 12].map((stroke) => (
            <button
              key={stroke}
              aria-pressed={stroke === pen.stroke}
              onClick={() => setPen({ ...pen, stroke })}
            >
              {stroke}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
