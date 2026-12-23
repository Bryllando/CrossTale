import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Copy,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { uid, type Novel } from '../model'
import type { Board, CardData } from './board'
import './gallery.css'

type GalleryProps = {
  boards: Board[]
  doc: Novel
  navigation: ReactNode
  create: (name: string) => void
  open: (id: string) => void
  change: (boards: Board[]) => void
}

function caption(data: CardData, doc: Novel) {
  const { kind, storyId } = data
  if (kind === 'character')
    return doc.characters.find((c) => c.id === storyId)?.name
  if (kind === 'note') return doc.notes.find((n) => n.id === storyId)?.title
  if (kind === 'chapter')
    return doc.chapters.find((c) => c.id === storyId)?.title
  if (kind === 'todo')
    return data.tasks
      ?.map((task) => (task.done ? '✓ ' : '○ ') + task.text)
      .join('\n')
  return [data.title, data.text].filter(Boolean).join('\n')
}

// Fit the current board into its thumbnail without storing a second copy of the images.
const Thumbnail = memo(function Thumbnail({
  board,
  doc,
}: {
  board: Board
  doc: Novel
}) {
  if (!board.nodes.length)
    return (
      <span className="gallery-placeholder">
        <LayoutGrid size={36} strokeWidth={1.5} />
        Empty Board
      </span>
    )
  const boxes = board.nodes.map(
    ({ id, data, position, width = 220, height = 180 }) => ({
      id,
      data,
      ...position,
      width,
      height,
      cx: position.x + width / 2,
      cy: position.y + height / 2,
    }),
  )
  const byId = new Map(boxes.map((box) => [box.id, box]))
  const x0 = Math.min(...boxes.map((b) => b.x)) - 32
  const y0 = Math.min(...boxes.map((b) => b.y)) - 32
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x0 + 32
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - y0 + 32
  const bg = board.background
  return (
    <svg
      aria-hidden="true"
      viewBox={[x0, y0, width, height].join(' ')}
      style={{
        background: bg?.startsWith('data:image/')
          ? 'center / cover url("' + bg + '")'
          : bg,
      }}
    >
      {board.edges.map((edge) => {
        const a = byId.get(edge.source),
          b = byId.get(edge.target)
        return (
          a &&
          b && (
            <line
              key={edge.id}
              x1={a.cx}
              y1={a.cy}
              x2={b.cx}
              y2={b.cy}
              stroke={edge.data?.color || '#4e372c'}
              strokeWidth={edge.data?.thickness || 2}
            />
          )
        )
      })}
      {boxes.map(({ id, data, x, y, width, height, cx, cy }) => (
        <g key={id} transform={`rotate(${data.rotation || 0} ${cx} ${cy})`}>
          {data.points ? (
            <svg
              x={x}
              y={y}
              width={width}
              height={height}
              viewBox={`0 0 ${data.baseW || width} ${data.baseH || height}`}
              preserveAspectRatio="none"
            >
              <polyline
                fill="none"
                stroke={data.color || '#4e372c'}
                strokeWidth={data.stroke || 3}
                points={data.points.join(' ')}
              />
            </svg>
          ) : data.src ? (
            <image
              x={x}
              y={y}
              width={width}
              height={height}
              href={data.src}
              preserveAspectRatio={
                data.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice'
              }
            />
          ) : data.colors?.length ? (
            data.colors.map((color, i, colors) => (
              <rect
                key={i}
                x={x + (i * width) / colors.length}
                y={y}
                width={width / colors.length}
                height={height}
                fill={color}
              />
            ))
          ) : (
            <foreignObject x={x} y={y} width={width} height={height}>
              <div
                className="gallery-fragment"
                style={{
                  backgroundColor:
                    data.color ||
                    (data.kind === 'text' ? 'transparent' : '#fff1be'),
                  color: data.ink,
                  fontSize: data.fontSize,
                  borderRadius: data.shape === 'circle' ? '50%' : 6,
                }}
              >
                {caption(data, doc)}
              </div>
            </foreignObject>
          )}
        </g>
      ))}
    </svg>
  )
})

function BoardCount({ count }: { count: number }) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (!count || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(count)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(tick)
    function tick(time: number) {
      const t = Math.max(0, 1 - Math.max(0, time - start) / 800)
      setValue(Math.round(count * (1 - t ** 3)))
      if (t > 0) frame = requestAnimationFrame(tick)
    }
    return () => cancelAnimationFrame(frame)
  }, [count])
  return (
    <dl className="novel-totals">
      <div>
        <dt>Total Boards</dt>
        <dd>{value}</dd>
      </div>
    </dl>
  )
}

function BoardDialog({
  close,
  submit,
  removing,
}: {
  close: () => void
  submit: (name: string) => void
  removing?: Board
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [name, setName] = useState('New Story Board')
  const [creating, setCreating] = useState(false)
  const valid = !!name.trim() && name.length <= 50
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    modal.querySelector('input')?.select()
    return () => {
      clearTimeout(pending.current)
      modal.close()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className={'dialog gallery-dialog' + (removing ? ' removing' : '')}
      aria-labelledby="gallery-title"
      onCancel={close}
      onClick={(e) => {
        if (removing && e.target === dialog.current) close()
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (removing) submit(name.trim())
          else if (valid && !creating) {
            // Show "Creating…" for a moment before the board opens.
            setCreating(true)
            pending.current = setTimeout(() => submit(name.trim()), 160)
          }
        }}
      >
        {removing ? (
          <>
            <Trash2 size={52} />
            <h2 id="gallery-title">
              {removing.deleted
                ? 'Delete this board forever?'
                : 'Delete this board?'}
            </h2>
            <p>
              <strong>“{removing.title}”</strong>
              {removing.deleted
                ? ' and all its snapshots will be permanently deleted. This cannot be undone.'
                : ' will be moved to the trash. You can restore it from the Moodboard tab.'}
            </p>
          </>
        ) : (
          <>
            <header>
              <div>
                <h2 id="gallery-title">Create Board</h2>
                <p>Plan your novel visually</p>
              </div>
              <button type="button" aria-label="Close dialog" onClick={close}>
                <X size={21} />
              </button>
            </header>
            <label>
              <span>Board Name</span>
              <small className={name.length > 50 ? 'over' : ''}>
                {name.length}/50 chars
              </small>
              <input
                autoFocus
                aria-label="Board name"
                aria-invalid={!valid}
                value={name}
                onFocus={(e) => e.target.select()}
                placeholder="e.g. Magic System Rules"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </>
        )}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={!removing && !valid}
            aria-disabled={creating || undefined}
          >
            {removing?.deleted
              ? 'Delete forever'
              : removing
                ? 'Delete Board'
                : creating
                  ? 'Creating…'
                  : 'Create Board'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

const normalize = (title: string) =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')

export default function BoardGallery({
  navigation,
  boards,
  doc,
  open,
  change,
  create,
}: GalleryProps) {
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const [trash, setTrash] = useState(false)
  const [dialog, setDialog] = useState<'new' | Board>()
  const deleted = boards.filter((board) => board.deleted).length
  const count = boards.length - deleted
  const showingTrash = trash && deleted > 0
  const term = normalize(query)
  const visible = boards
    .filter(
      (b) => !!b.deleted === showingTrash && normalize(b.title).includes(term),
    )
    .sort((a, b) => a.title.localeCompare(b.title))
  const empty = !showingTrash && !count

  function move(board: Board) {
    const removing = !board.deleted
    change(
      boards.map((b) =>
        b.id === board.id
          ? { ...b, deleted: removing ? Date.now() : undefined }
          : b,
      ),
    )
    if (!removing && deleted === 1) setTrash(false)
    setQuery('')
  }
  function copy(board: Board) {
    const names = new Set(boards.map((b) => b.title))
    let title = board.title,
      n = 1
    while (names.has(title)) {
      const suffix = n === 1 ? ' (copy)' : ' (copy ' + n + ')'
      title = board.title.slice(0, 50 - suffix.length).trimEnd() + suffix
      n++
    }
    change([
      ...boards,
      { ...structuredClone(board), id: uid(), title, updated: Date.now() },
    ])
    setQuery('')
  }

  return (
    <section className="board-gallery" aria-label="Moodboards">
      <header className="studio-nav">
        {navigation}
        <BoardCount count={count} />
      </header>
      <div className="gallery-tools">
        {deleted > 0 && (
          <button
            className="tool"
            aria-pressed={showingTrash}
            onClick={() => {
              setTrash(!showingTrash)
              setQuery('')
            }}
          >
            {showingTrash ? (
              <>
                <ArrowLeft size={16} /> All boards
              </>
            ) : (
              <>
                <Trash2 size={16} />
                Trash ({deleted})
              </>
            )}
          </button>
        )}
        <div className="gallery-search">
          <span aria-hidden="true">Moodboard</span>
          <input
            ref={search}
            value={query}
            type="search"
            placeholder="Search Moodboard..."
            aria-label="Search Moodboard"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                e.currentTarget.blur()
              }
            }}
          />
          <button
            aria-label="Search moodboards"
            onClick={() => search.current?.focus()}
          >
            <Search size={18} />
          </button>
        </div>
      </div>
      {!visible.length ? (
        <div className="gallery-empty">
          <LayoutGrid size={48} />
          <h3>{empty ? 'No story boards yet' : 'No matching moodboards'}</h3>
          <p>
            {empty
              ? 'Create your first board to start visually planning your novel.'
              : 'Try a different title.'}
          </p>
          {empty && (
            <button className="tool" onClick={() => setDialog('new')}>
              <Plus size={16} /> Create your first board
            </button>
          )}
        </div>
      ) : (
        <div className="gallery-grid">
          {visible.map((board) => (
            <article className="gallery-board" key={board.id}>
              <div className="gallery-thumb">
                <Thumbnail board={board} doc={doc} />
                {!showingTrash && (
                  <div className="gallery-overlay" aria-hidden="true">
                    <span>
                      Open Board <ArrowRight size={12} />
                    </span>
                  </div>
                )}
              </div>
              <h3 title={board.title}>
                {showingTrash ? (
                  board.title
                ) : (
                  <a
                    href={location.pathname + '?board=' + board.id}
                    onClick={(e) => {
                      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
                        return
                      e.preventDefault()
                      open(board.id)
                    }}
                  >
                    {board.title}
                  </a>
                )}
              </h3>
              <p>
                {board.deleted || board.updated ? (
                  <>
                    <Clock size={11} />
                    {board.deleted ? 'Deleted ' : 'Updated '}
                    {new Date(
                      board.deleted || board.updated,
                    ).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </>
                ) : (
                  'Imported from your original moodboard'
                )}
              </p>
              {showingTrash ? (
                <>
                  <button
                    className="gallery-purge"
                    aria-label={'Delete forever ' + board.title}
                    title="Delete forever"
                    onClick={() => setDialog(board)}
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    className="gallery-restore"
                    aria-label={'Restore ' + board.title}
                    onClick={() => move(board)}
                  >
                    <RotateCcw size={14} />
                    Restore
                  </button>
                </>
              ) : (
                <div className="gallery-options">
                  <button
                    title="Copy board"
                    aria-label={'Copy ' + board.title}
                    onClick={() => copy(board)}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    title="Delete board"
                    aria-label={'Delete ' + board.title}
                    onClick={() => setDialog(board)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {!dialog && !showingTrash && (
        <button
          className="gallery-add"
          title="Create New"
          aria-label="Create New"
          onClick={() => setDialog('new')}
        >
          <Plus size={32} strokeWidth={3} />
        </button>
      )}
      {dialog && (
        <BoardDialog
          removing={dialog === 'new' ? undefined : dialog}
          close={() => setDialog(undefined)}
          submit={(name) => {
            setDialog(undefined)
            if (dialog === 'new') create(name)
            else if (dialog.deleted) {
              change(boards.filter((b) => b.id !== dialog.id))
              if (deleted === 1) setTrash(false)
            } else move(dialog)
          }}
        />
      )}
    </section>
  )
}
