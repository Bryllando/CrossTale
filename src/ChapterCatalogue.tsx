import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from 'react'
import {
  Columns3,
  LayoutGrid,
  List,
  ListPlus,
  Pencil,
  Plus,
  Search,
  ArchiveRestore,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import {
  arrange,
  descendants,
  moveChapter,
  restoreChapters,
  parentsFor,
  siblings,
  statusColor,
  statuses,
  statusOf,
  stepChapter,
  volumesOf,
  type Placed,
} from './chapters'
import { words, type Chapter, type Novel } from './model'
import { beats, contents, reorderScenes, sceneColors } from './scenes'
import { Dialog } from './shared'
import { usePreferences } from './preferences'

const views = ['Board', 'Kanban', 'Cards'] as const
type View = (typeof views)[number]
const icons: Record<View, LucideIcon> = {
  Board: List,
  Kanban: Columns3,
  Cards: LayoutGrid,
}
const ribbons = [
  '#2f7fd1',
  '#c8372d',
  '#b7791f',
  '#3c7a57',
  '#74509a',
  '#a34f6b',
  '#27737d',
  '#6b5a3c',
]
const DRAG = 'application/x-crosstales-chapter'
const UNASSIGNED = 'Unassigned'
const edited = (c: Chapter) =>
  c.edited ? new Date(c.edited).toLocaleDateString() : '—'

export default function ChapterCatalogue({
  novelId,
  doc,
  open,
  add,
  edit,
  remove,
  change,
  nav,
  checklist,
}: {
  novelId: string
  doc: Novel
  open: (c: Chapter, scene?: string) => void
  nav: ReactNode
  checklist: ReactNode
  add: (parent?: string) => void
  edit: (c: Chapter) => void
  remove: (ids: string[], done?: () => void) => void
  change: (next: Novel) => void
}) {
  const key = 'crosstales:chapter-view:' + novelId
  const {collapse}=usePreferences()
  const [folded,fold]=useState<string[]>([])
  const [view, setView] = useState<View>(() => {
    try {
      return views.find((v) => v === localStorage.getItem(key)) || 'Cards'
    } catch {
      return 'Cards'
    }
  })
  const hidden = new Set(collapse && view==='Board' ? folded.flatMap(id=>descendants(doc.chapters,id).map(c=>c.id)) : [])
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('Chapter Name')
  const [selectedVolume, setVolume] = useState('')
  const [bin, setBin] = useState(false)
  const [purge, setPurge] = useState<number>()
  const [limit, setLimit] = useState(18)
  const more = useRef<HTMLButtonElement>(null)
  const [status, setStatus] = useState('')
  const [picked, setPicked] = useState<string[]>()
  const [drag, setDrag] = useState<string>()
  const [over, setOver] = useState<{ id: string; after: boolean }>()

  const placed = arrange(doc.chapters)
  const volumes = volumesOf(doc)
  const unassigned = doc.chapters.some((c) => !c.volume)
  const volume =
    volumes.some((v) => v.title === selectedVolume) ||
    (selectedVolume === UNASSIGNED && unassigned && volumes.length)
      ? selectedVolume
      : ''
  const numberOf = new Map(placed.map((p) => [p.chapter.id, p.number]))
  const holders = new Set(parentsFor(doc.chapters).map((p) => p.chapter.id))
  const term = query.trim().toLowerCase()
  const has = (...parts: (string | undefined)[]) =>
    parts.join(' ').toLowerCase().includes(term)
  const cast = doc.characters.filter((c) => has(c.name, c.role, c.bio))
  const pov = (id?: string) => doc.characters.find((c) => c.id === id)?.name
  const visible = placed.filter(({ chapter: c }) => {
    if (volume && (c.volume || UNASSIGNED) !== volume) return false
    if (status && statusOf(c) !== status) return false
    if (!term) return true
    if (scope === 'Chapter Name')
      return has(c.title, c.description, c.volume, statusOf(c))
    if (scope === 'Scene')
      return c.scenes?.some((s) => has(s.title, s.status, pov(s.pov)))
    const body = c.body.toLowerCase()
    return cast.some(
      (x) =>
        body.includes(x.name.toLowerCase()) ||
        c.scenes?.some((s) => s.pov === x.id),
    )
  })
  const filtered = !!(term || volume || status)
  const reorder = !filtered && !picked
  useEffect(() => {
    setLimit(18)
  }, [term, volume, status, scope, view])
  useEffect(() => {
    if (!more.current || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit((n) => n + 6)
    })
    observer.observe(more.current)
    return () => observer.disconnect()
  }, [limit, visible.length, view])

  function switchView(v: View) {
    setView(v)
    try {
      localStorage.setItem(key, v)
    } catch {
      /* The view can still change for this visit. */
    }
  }
  const setChapterStatus = (id: string, next: string) =>
    change({
      ...doc,
      chapters: doc.chapters.map((c) =>
        c.id === id ? { ...c, status: next, edited: Date.now() } : c,
      ),
    })
  function toggle(id: string) {
    setPicked((p = []) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    )
  }
  /** Where a dragged chapter would land beside this card, if it can. */
  function landing(e: DragEvent<HTMLElement>, c: Chapter) {
    const moving = doc.chapters.find((x) => x.id === drag)
    if (!reorder || !moving || !siblings(moving, c)) return
    const box = e.currentTarget.getBoundingClientRect()
    return {
      id: c.id,
      after:
        view !== 'Board'
          ? e.clientX > box.left + box.width / 2
          : e.clientY > box.top + box.height / 2,
    }
  }

  function card({ chapter: c, depth, number }: Placed) {
    const picking = !!picked
    const preview = c.description || c.body.slice(0, 300)
    const state = statusOf(c)
    const root = Number.parseInt(number)
    return (
      <article
        className={
          'chapter-card' +
          (picked?.includes(c.id) ? ' picked' : '') +
          (over?.id === c.id
            ? over.after
              ? ' drop-after'
              : ' drop-before'
            : '')
        }
        style={
          {
            '--depth': depth,
            '--ribbon': root
              ? ribbons[(root - 1) % ribbons.length]
              : 'transparent',
          } as CSSProperties
        }
        key={c.id}
        draggable={reorder}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG, c.id)
          e.dataTransfer.effectAllowed = 'move'
          setDrag(c.id)
        }}
        onDragEnd={() => {
          setDrag(undefined)
          setOver(undefined)
        }}
        onDragOver={(e) => {
          const next = landing(e, c)
          if (!next) return
          e.preventDefault()
          if (next.id !== over?.id || next.after !== over.after) setOver(next)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setOver(undefined)
        }}
        onDrop={(e) => {
          const next = landing(e, c)
          setOver(undefined)
          if (!next || !drag) return
          e.preventDefault()
          change(moveChapter(doc, drag, next.id, next.after))
        }}
      >
        {number && <span className="chapter-number">{number}</span>}
        <h3>
          <button
            aria-pressed={picking ? picked.includes(c.id) : undefined}
            aria-keyshortcuts={
              reorder ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined
            }
            title={
              reorder
                ? 'Drag to reorder, or press Alt + an arrow key'
                : undefined
            }
            onClick={() => (picking ? toggle(c.id) : open(c))}
            onKeyDown={(e) => {
              if (!reorder || !e.altKey) return
              const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp'
              if (!back && e.key !== 'ArrowRight' && e.key !== 'ArrowDown')
                return
              e.preventDefault()
              change(stepChapter(doc, c.id, back ? -1 : 1))
            }}
          >
            {c.title}
          </button>
        </h3>
        <label
          className="status-pill"
          style={{ '--status': statusColor(state) } as CSSProperties}
        >
          <select
            aria-label={'Status of ' + c.title}
            disabled={picking}
            value={state}
            onChange={(e) => setChapterStatus(c.id, e.target.value)}
          >
            {[...new Set([...statuses.map((s) => s.name), state])].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <p className="chapter-place">
          {c.interlude
            ? `Interlude ${c.interlude} ${numberOf.get(c.parent ?? '') || 'a chapter'}`
            : c.volume || UNASSIGNED}
        </p>
        <p className="chapter-preview">
          {preview || <i>No description yet</i>}
        </p>
        <p className="chapter-count">
          {c.scenes?.length
            ? c.scenes.length + (c.scenes.length === 1 ? ' scene' : ' scenes')
            : 'Single document'}
          {' · '}
          {words(c.body).toLocaleString()} words
        </p>
        <p className="chapter-edited">Last edited: {edited(c)}</p>
        {!picking && (
          <div className="chapter-card-actions">
            {holders.has(c.id) && (
              <button
                aria-label={'Add a sub-chapter to ' + c.title}
                title="Add sub-chapter"
                onClick={() => add(c.id)}
              >
                <ListPlus size={16} aria-hidden="true" />
              </button>
            )}
            <button
              aria-label={'Edit ' + c.title}
              title="Edit chapter"
              onClick={() => edit(c)}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              aria-label={'Delete ' + c.title}
              title="Delete chapter"
              onClick={() => remove([c.id])}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </article>
    )
  }

  const groups = [...new Set(visible.map((p) => p.chapter.volume))]
  return (
    <>
      <div className="studio-nav">
        {nav}
        <dl className="novel-totals" aria-live="polite">
          <div>
            <dt>Total chapters</dt>
            <dd>{visible.length.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Total words</dt>
            <dd>
              {visible
                .reduce((n, p) => n + words(p.chapter.body), 0)
                .toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>
      <div className="catalogue-tools">
        <label className="tool volume-filter">
          <span>Volume:</span>
          <select
            aria-label="Filter by volume"
            value={volume}
            onChange={(e) => setVolume(e.target.value)}
          >
            <option value="">All Volumes</option>
            {volumes.map((v) => (
              <option key={v.title}>{v.title}</option>
            ))}
            {unassigned && volumes.length > 0 && <option>{UNASSIGNED}</option>}
          </select>
        </label>
        <label
          className={'tool status-filter' + (status ? ' active' : '')}
          title={status ? 'Status: ' + status : 'Filter by status'}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            {statuses.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </select>
        </label>
        {checklist}
        <div className="chapter-views" role="group" aria-label="Chapter view">
          {views.map((v) => {
            const Icon = icons[v]
            return (
              <button
                key={v}
                aria-label={v}
                title={v + ' view'}
                aria-pressed={view === v}
                onClick={() => switchView(v)}
              >
                <Icon aria-hidden="true" size={18} />
              </button>
            )
          })}
        </div>
        {searching ? (
          <div
            className="tool search-tool"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget) && !query)
                setSearching(false)
            }}
          >
            <select
              aria-label="Search by"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option>Chapter Name</option>
              <option>Character</option>
              <option>Scene</option>
            </select>
            <input
              autoFocus
              type="search"
              aria-label="Search chapters"
              placeholder={
                scope === 'Chapter Name'
                  ? 'Title, description or status'
                  : scope === 'Scene'
                    ? 'Scene, status or POV'
                    : 'Name or role'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                setQuery('')
                setScope('Chapter Name')
                setSearching(false)
              }}
            />
          </div>
        ) : (
          <button
            className="tool"
            aria-label="Search"
            title="Search chapters"
            onClick={() => setSearching(true)}
          >
            <Search size={18} aria-hidden="true" />
          </button>
        )}
        <button
          className="tool"
          aria-label="Select chapters"
          title="Select chapters"
          aria-pressed={!!picked}
          onClick={() => setPicked(picked ? undefined : [])}
        >
          <SquarePen size={18} aria-hidden="true" />
        </button>
        {!!doc.trash?.length && !picked && (
          <button
            className="tool"
            aria-label="Recycle bin"
            title="Recycle bin"
            onClick={() => setBin(true)}
          >
            <ArchiveRestore size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {bin && (
        <Dialog
          title="Recycle bin"
          close={() => {
            setBin(false)
            setPurge(undefined)
          }}
        >
          <p>
            Restore deleted chapters together with their scenes and versions.
          </p>
          {!doc.trash?.length && <p>The recycle bin is empty.</p>}
          {doc.trash?.map((batch, index) => (
            <section key={batch.deleted} className="deleted-batch">
              <strong>
                {batch.items.map((x) => x.chapter.title).join(', ')}
              </strong>
              <small>{new Date(batch.deleted).toLocaleString()}</small>
              {purge === index ? (
                <>
                  <p>Permanently delete this group and all its versions?</p>
                  <button className="ghost" onClick={() => setPurge(undefined)}>
                    Cancel
                  </button>
                  <button
                    className="ink"
                    onClick={() => {
                      change({
                        ...doc,
                        trash: doc.trash?.filter((_, i) => i !== index),
                      })
                      setPurge(undefined)
                    }}
                  >
                    Delete forever
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="ink"
                    onClick={() => {
                      change(restoreChapters(doc, index))
                      setPurge(undefined)
                      setBin(false)
                      setQuery('')
                      setStatus('')
                      setVolume('')
                    }}
                  >
                    Restore
                  </button>
                  <button className="ghost" onClick={() => setPurge(index)}>
                    Remove permanently
                  </button>
                </>
              )}
            </section>
          ))}
        </Dialog>
      )}
      {picked && (
        <div className="selection-bar" role="status">
          <strong>
            {picked.length} {picked.length === 1 ? 'chapter' : 'chapters'}{' '}
            selected
          </strong>
          <button
            className="ink"
            disabled={!picked.length}
            onClick={() => remove(picked, () => setPicked(undefined))}
          >
            Delete selected
          </button>
          <button className="ghost" onClick={() => setPicked(undefined)}>
            Cancel
          </button>
        </div>
      )}
      {!visible.length ? (
        <div className="empty-panel">
          <p>
            {filtered
              ? 'No chapters match your search or filters.'
              : 'Add a chapter to begin writing.'}
          </p>
          {filtered && (
            <button
              className="outline"
              onClick={() => {
                setQuery('')
                setVolume('')
                setStatus('')
              }}
            >
              Show all chapters
            </button>
          )}
        </div>
      ) : view === 'Cards' ? (
        <>
          <div className="view-cards chapter-entries">
            {visible.slice(0, limit).map(card)}
          </div>
          {visible.length > limit && (
            <button
              className="outline"
              ref={more}
              onClick={() => setLimit(limit + 6)}
            >
              Show more chapters
            </button>
          )}
        </>
      ) : (
        <div className={'view-' + view.toLowerCase()}>
          {groups.map((group) => {
            const items = visible.filter((p) => p.chapter.volume === group)
            const count = items.reduce(
              (n, p) => n + (p.chapter.scenes?.length || 0),
              0,
            )
            return (
              <section key={group} className="chapter-volume">
                <header>
                  <h2>{group || UNASSIGNED}</h2>
                  <span>
                    {items.length} {items.length === 1 ? 'chapter' : 'chapters'}{' '}
                    · {count} {count === 1 ? 'scene' : 'scenes'}
                  </span>
                </header>
                <div className="chapter-entries">
                  {items.map((item) => {
                    const c = item.chapter
                    const scenes = c.scenes ?? []
                    const board=view==='Board' && !picked && !query
                    if(board && hidden.has(c.id))return null
                    const shut=board && folded.includes(c.id)
                    return (
                      <div key={c.id} className="chapter-strip">
                        {card(item)}
                        {board && <button className="chapter-fold" aria-label={(shut?'Expand ':'Collapse ')+c.title}
                          aria-expanded={!shut} onClick={()=>fold(old=>shut?old.filter(id=>id!==c.id):[...old,c.id])}>{shut?'›':'⌄'}</button>}
                        {!shut && <div className="scene-cards">
                          {!scenes.length && (
                            <button
                              className="plan-scenes"
                              disabled={!!picked}
                              onClick={() => open(c)}
                            >
                              <Plus size={16} /> Plan scenes
                            </button>
                          )}
                          {scenes.map((scene, index) => (
                            <button
                              className="scene-card"
                              key={scene.id}
                              style={
                                {
                                  '--tone': sceneColors[scene.status],
                                } as CSSProperties
                              }
                              disabled={!!picked}
                              draggable={reorder}
                              onDragStart={(e) =>
                                e.dataTransfer.setData(
                                  'application/x-crosstales-scene',
                                  scene.id,
                                )
                              }
                              onDragOver={(e) => {
                                if (
                                  reorder &&
                                  e.dataTransfer.types.includes(
                                    'application/x-crosstales-scene',
                                  )
                                )
                                  e.preventDefault()
                              }}
                              onDrop={(e) => {
                                e.preventDefault()
                                if (!reorder) return
                                const from = scenes.findIndex(
                                  (x) =>
                                    x.id ===
                                    e.dataTransfer.getData(
                                      'application/x-crosstales-scene',
                                    ),
                                )
                                const next = reorderScenes(scenes, from, index)
                                if (next !== scenes)
                                  change({
                                    ...doc,
                                    chapters: doc.chapters.map((x) =>
                                      x.id === c.id
                                        ? {
                                            ...c,
                                            ...contents(next),
                                            edited: Date.now(),
                                          }
                                        : x,
                                    ),
                                  })
                              }}
                              onClick={() => open(c, scene.id)}
                            >
                              <strong>
                                {index + 1}　{scene.title}
                              </strong>
                              <span className="scene-status">
                                {scene.status}
                              </span>
                              {view === 'Kanban' && (
                                <small>POV · {pov(scene.pov) || 'Unset'}</small>
                              )}
                              <span className="scene-preview">
                                {scene.summary ||
                                  scene.body ||
                                  'No summary yet'}
                              </span>
                              <span className="scene-meta">
                                {view === 'Kanban' && (
                                  <span>
                                    {scene.location || 'Location unset'}
                                  </span>
                                )}
                                <span>
                                  {words(scene.body).toLocaleString()} words
                                </span>
                                {view === 'Kanban' && (
                                  <span aria-label="Story detail">
                                    {beats.map((b) => (
                                      <span
                                        key={b}
                                        title={
                                          b + (scene[b] ? ' added' : ' missing')
                                        }
                                      >
                                        {scene[b]?.trim() ? '◆' : '◇'}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </span>
                            </button>
                          ))}
                        </div>}
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {!picked && (
        <button
          className="add-chapter"
          aria-label="New chapter"
          title="New chapter"
          onClick={() => add()}
        >
          <Plus size={34} aria-hidden="true" />
        </button>
      )}
    </>
  )
}
