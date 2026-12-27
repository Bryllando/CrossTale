import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Download,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  api,
  message,
  uid,
  words,
  type BookCard,
  type Chapter,
  type Novel,
  type RecordData,
} from '../model'
import { canUse } from '../editions/types'
import { arrange } from '../chapters'
import { exportBook } from '../export'
import { Dialog } from '../shared'
import { StudioNavWithProfile, type NavProps } from '../StudioNav'
import FirstWins from '../home/FirstWins'
import { useOpening } from '../opening'
import { usePreferences } from '../preferences'
import { AuthorDetails, usePrintAuthor } from './AuthorDetails'
import './designs.css'
import './designer-layout.css'

const sizes = [
  ['Pocketbook', 4.25, 6.87, 'Mass market'],
  ['US Trade', 5, 8, 'Compact'],
  ['Digest', 5.5, 8.5, 'Novels'],
  ['Trade', 6, 9, 'Most self-published books'],
  ['Royal', 6.14, 9.21, 'Literary'],
  ['A5', 5.83, 8.27, 'International'],
  ['US Letter', 8.5, 11, 'Workbooks'],
  ['Custom size', 0, 0, 'Any width and height'],
] as const
const fonts = [
  ['Crimson Text', 'Classic book serif'],
  ['PT Serif', 'Warm and readable'],
  ['Spectral', 'Modern literary serif'],
  ['EB Garamond', 'Timeless Garamond classic'],
  ['Merriweather', 'Sturdy and clear'],
  ['Source Serif 4', 'Contemporary serif'],
  ['Cormorant Garamond', 'Elegant display'],
  ['Crimson Pro', 'Refined book serif'],
  ['Playfair Display', 'High contrast'],
  ['Georgia', 'Traditional serif'],
  ['Poppins', 'Geometric sans'],
  ['Lato', 'Humanist sans'],
]
type Design = {
  illuminated?: boolean
  id: string
  revision: number
  novel: string
  chapters: string[]
  title: string
  byline: string
  size: string
  width: number
  height: number
  font: string
  dedication: string
}
const defaultDesign = (byline: string): Design => ({
  id: uid(),
  revision: 0,
  novel: '',
  chapters: [],
  title: '',
  byline,
  size: 'Trade',
  width: 6,
  height: 9,
  font: 'Crimson Text',
  dedication: '',
})
const summary = (d: Design) =>
  d.size + ' · ' + d.width + '″ × ' + d.height + '″ · ' + d.font
function selected(doc: Novel, ids: string[]) {
  const map = new Map(doc.chapters.map((c) => [c.id, c]))
  return ids.map((id) => map.get(id)).filter((c): c is Chapter => !!c)
}
function MiniPage({ design, chapter }: { design: Design; chapter?: Chapter }) {
  const aspect =
    design.width > 0 && design.height > 0 ? design.width / design.height : 2 / 3
  return (
    <div
      className="paper-sample"
      style={{
        width: Math.min(175, 152 * aspect),
        aspectRatio: aspect,
        fontFamily: design.font,
      }}
    >
      {chapter && (
        <>
          <small>Chapter one</small>
          <strong>{chapter.title}</strong>
          <p>{chapter.body.slice(0, 560)}</p>
        </>
      )}
    </div>
  )
}

type DesignField = 'title' | 'byline' | 'dedication' | 'font' | 'size'

function Setup({
  premium,
  books,
  initial,
  close,
  save,
  authorSetup,
  defaultName,
  field,
}: {
  books: BookCard[]
  initial: Design
  close: () => void
  save: (d: Design) => Promise<void>
  premium: boolean
  authorSetup: () => void
  defaultName: string
  field?: DesignField
}) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (field)
      form.current
        ?.querySelector<HTMLElement>('[data-edit="' + field + '"]')
        ?.focus()
  }, [field])
  const [draft, set] = useState(initial)
  const [dirty, change] = useState(false)
  const [discard, confirm] = useState(false)
  const [order, sort] = useState(false)
  const [query, search] = useState('')
  const [doc, load] = useState<Novel>()
  const [error, fail] = useState('')
  const [fetchError, setFetchError] = useState('')
  const [busy, wait] = useState(false)
  const [retry, reload] = useState(0)
  const novel = draft.novel || books[0]?.id
  const editing = !!initial.revision
  useEffect(() => {
    let live = true
    load(undefined)
    setFetchError('')
    if (novel)
      api<RecordData>('novels/' + novel)
        .then(({ document }) => {
          if (!live) return
          load(document)
          set((prev) => ({
            ...prev,
            novel,
            chapters:
              novel === initial.novel
                ? initial.chapters
                : arrange(document.chapters).map((c) => c.chapter.id),
          }))
        })
        .catch((e) => {
          if (live) setFetchError(message(e))
        })
    return () => {
      live = false
    }
  }, [novel, retry, initial])
  const chapters = doc ? arrange(doc.chapters).map((c) => c.chapter) : []
  const chosen = doc ? selected(doc, draft.chapters) : []
  const total = chosen.reduce((n, c) => n + words(c.body), 0)
  const pageCount = Math.max(
    chosen.length,
    Math.ceil(
      total / Math.max(25, (draft.width - 1.25) * (draft.height - 1.5) * 6),
    ),
  )
  const heading = doc?.title + ' Book Design'
  function patch(values: Partial<Design>) {
    set((prev) => ({ ...prev, ...values }))
    change(true)
    fail('')
  }
  function move(i: number, delta: number) {
    const ids = chosen.map((c) => c.id)
    ids.splice(i + delta, 0, ...ids.splice(i, 1))
    patch({ chapters: ids })
  }
  const exit = () => {
    if (!busy) dirty ? confirm(true) : close()
  }
  const matches = fonts.filter(([face]) =>
    face.toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <Dialog
        title={editing ? 'Edit design' : 'New design'}
        className="setup-book"
        subtitle="The Book Designer turns a novel into a print-ready book. Everything can be changed later in the editor."
        close={exit}
      >
        <form
          ref={form}
          onSubmit={async (e) => {
            e.preventDefault()
            if (!doc || busy || !chosen.length) return
            if (!draft.byline.trim()) {
              fail('Enter the author name to print.')
              return
            }
            wait(true)
            try {
              await save({
                ...draft,
                chapters: chosen.map((c) => c.id),
                title: draft.title.trim() || heading.slice(0, 240),
                byline: draft.byline.trim(),
                illuminated: premium && !!draft.illuminated,
              })
            } catch (err) {
              fail(message(err))
            } finally {
              wait(false)
            }
          }}
        >
          <fieldset className="setup-columns" disabled={busy}>
            <section>
              <h3>
                <i>1</i>Novel &amp; chapters
              </h3>
              <div className="choose-book">
                {books.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    title={b.title}
                    aria-label={'Use novel ' + b.title}
                    aria-pressed={novel === b.id}
                    onClick={() => {
                      if (b.id !== novel) {
                        load(undefined)
                        patch({ novel: b.id, chapters: [] })
                        sort(false)
                      }
                    }}
                  >
                    {b.cover ? <img src={b.cover} alt="" /> : <i />}
                    <span>
                      <b>{b.title}</b>
                      <small>{b.chapters} chapters</small>
                    </span>
                  </button>
                ))}
              </div>
              {!books.length ? (
                <a href="/novels">Create a novel to start your first design</a>
              ) : fetchError ? (
                <p role="alert">
                  {fetchError}{' '}
                  <button type="button" onClick={() => reload((n) => n + 1)}>
                    Retry
                  </button>
                </p>
              ) : !doc ? (
                <p role="status">Loading chapters…</p>
              ) : (
                <>
                  <div className="chapter-picks">
                    {order ? (
                      <>
                        <button
                          type="button"
                          className="subtle"
                          onClick={() =>
                            patch({
                              chapters: chapters
                                .filter((c) => draft.chapters.includes(c.id))
                                .map((c) => c.id),
                            })
                          }
                        >
                          Reset to manuscript order
                        </button>
                        {chosen.map((c, i) => (
                          <div key={c.id}>
                            <span>
                              {i + 1}. {c.title}
                            </span>
                            <button
                              type="button"
                              aria-label={'Move ' + c.title + ' up'}
                              disabled={i === 0}
                              onClick={() => move(i, -1)}
                            >
                              <ArrowUp size={16} />
                            </button>
                            <button
                              type="button"
                              aria-label={'Move ' + c.title + ' down'}
                              disabled={i === chosen.length - 1}
                              onClick={() => move(i, 1)}
                            >
                              <ArrowDown size={16} />
                            </button>
                          </div>
                        ))}
                      </>
                    ) : (
                      chapters.map((c, i) => (
                        <label key={c.id}>
                          <input
                            type="checkbox"
                            aria-label={c.title}
                            checked={draft.chapters.includes(c.id)}
                            onChange={(e) => {
                              const ids = [...draft.chapters]
                              if (!e.target.checked)
                                ids.splice(ids.indexOf(c.id), 1)
                              else {
                                const at = ids.findIndex((id) =>
                                  chapters
                                    .slice(i + 1)
                                    .some((next) => next.id === id),
                                )
                                ids.splice(at < 0 ? ids.length : at, 0, c.id)
                              }
                              patch({ chapters: ids })
                            }}
                          />
                          <small>{i + 1}</small>
                          <span>{c.title}</span>
                          <small>{words(c.body)} words</small>
                        </label>
                      ))
                    )}
                    {!chapters.length && <p>This novel has no chapters yet.</p>}
                  </div>
                  <div className="pick-summary">
                    <p>
                      {chosen.length} of {chapters.length} chapters ·{' '}
                      {total.toLocaleString()} words · About {pageCount} pages
                    </p>
                    <button
                      type="button"
                      disabled={!order && !chosen.length}
                      onClick={() => sort(!order)}
                    >
                      {order ? 'Back to the chapter list' : 'Change the order'}
                    </button>
                    {!order && (
                      <button
                        type="button"
                        onClick={() =>
                          patch({
                            chapters: chosen.length
                              ? []
                              : chapters.map((c) => c.id),
                          })
                        }
                      >
                        {chosen.length ? 'Clear all' : 'Select all'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
            <section>
              <h3>
                <i>2</i>Size &amp; look
              </h3>
              <span>Page size</span>
              <div className="trim-sizes">
                {sizes.map(([name, w, h, note]) => (
                  <button
                    key={name}
                    type="button"
                    title={note}
                    data-edit={draft.size === name ? 'size' : undefined}
                    aria-pressed={draft.size === name}
                    aria-label={'Page size ' + name}
                    onClick={() =>
                      patch({
                        size: name,
                        width: w || draft.width,
                        height: h || draft.height,
                      })
                    }
                  >
                    <i style={{ aspectRatio: w ? w / h : 0.74 }} />
                    <span>
                      <b>{name}</b>
                      <small>
                        {w ? w + '″ × ' + h + '″' : 'Width & height'}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {draft.size === 'Custom size' && (
                <div className="custom-trim">
                  {(['width', 'height'] as const).map((k) => (
                    <label key={k}>
                      {k} (in)
                      <input
                        type="number"
                        required
                        step=".01"
                        min="2"
                        max="24"
                        value={draft[k] || ''}
                        onChange={(e) => patch({ [k]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                </div>
              )}
              <label>
                Body font
                <input
                  type="search"
                  aria-label="Search fonts"
                  data-edit="font"
                  placeholder="Search fonts…"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <div className="font-picks">
                {matches.map(([face, description]) => (
                  <button
                    type="button"
                    key={face}
                    aria-pressed={draft.font === face}
                    aria-label={'Base font ' + face}
                    onClick={() => patch({ font: face })}
                  >
                    <span style={{ fontFamily: face }}>{face}</span>
                    <small>{description}</small>
                  </button>
                ))}
                {!matches.length && <p>No matching fonts.</p>}
              </div>
            </section>
            <section>
              <h3>
                <i>3</i>Name &amp; create
              </h3>
              <MiniPage design={draft} chapter={chosen[0]} />
              <small className="format-summary" aria-live="polite">
                {summary(draft)}
              </small>
              <label>
                Design name
                <input
                  data-edit="title"
                  maxLength={240}
                  placeholder={doc ? heading : 'Book Design'}
                  value={draft.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </label>
              <label>
                Author on the pages
                <input
                  data-edit="byline"
                  maxLength={240}
                  required
                  value={draft.byline}
                  onChange={(e) => patch({ byline: e.target.value })}
                />
              </label>
              <p>
                Change the byline here for this book, or set a pen name for new
                designs.
              </p>
              {premium ? (
                <label className="ed-print-choice">
                  <input
                    type="checkbox"
                    checked={!!draft.illuminated}
                    onChange={(e) => patch({ illuminated: e.target.checked })}
                  />{' '}
                  Illuminated openings · Print / PDF
                </label>
              ) : (
                <a
                  className="subtle"
                  href="/plans"
                  target="_blank"
                  rel="noopener"
                >
                  Illuminated openings · Storyteller &amp; Legend ↗
                </a>
              )}
              <button type="button" className="subtle" onClick={authorSetup}>
                Set your pen name
              </button>
              {draft.byline !== defaultName && (
                <button
                  type="button"
                  className="subtle"
                  onClick={() => patch({ byline: defaultName })}
                >
                  Use {defaultName}
                </button>
              )}
              {editing && (
                <label>
                  Dedication
                  <textarea
                    data-edit="dedication"
                    maxLength={5000}
                    value={draft.dedication}
                    onChange={(e) => patch({ dedication: e.target.value })}
                  />
                </label>
              )}
              <p>
                Drafts and local exports are free. Your original manuscript
                stays unchanged.
              </p>
            </section>
          </fieldset>
          <footer>
            {error ? (
              <p role="alert" className="error">
                {error}
              </p>
            ) : (
              <span>
                {chosen.length} chapters {doc && 'from ' + doc.title}
              </span>
            )}
            <button type="button" disabled={busy} onClick={exit}>
              Cancel
            </button>
            <button
              className="ink-action"
              disabled={busy || !doc || !chosen.length}
            >
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Create design'}
            </button>
          </footer>
        </form>
      </Dialog>
      {discard && (
        <Dialog
          title={editing ? 'Discard changes?' : 'Discard this new design?'}
          close={() => confirm(false)}
        >
          <p>The choices you made here won’t be kept.</p>
          <div className="actions">
            <button onClick={() => confirm(false)}>Keep editing</button>
            <button className="primary" onClick={close}>
              Discard
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

function DesignMenu({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <details
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }
      }}
    >
      <summary>{label}</summary>
      <div
        onClick={(e) =>
          e.currentTarget.closest('details')?.removeAttribute('open')
        }
      >
        {children}
      </div>
    </details>
  )
}

function Edition({
  design,
  doc,
  edit,
  back,
}: {
  design: Design
  doc: Novel
  edit: (field?: DesignField) => void
  back: () => void
}) {
  const { designer } = usePreferences()
  const chapters = selected(doc, design.chapters)
  const manuscript = {
    ...doc,
    chapters,
    design: {
      ...doc.design,
      author: design.byline,
      dedication: design.dedication,
    },
  }
  const missing = chapters.length !== design.chapters.length
  const outline = ['Title page', ...chapters.map((c) => c.title)].map(
    (title, index) => (
      <button
        key={index}
        onClick={() => {
          const target = document.getElementById('proof-' + index)
          target?.focus({ preventScroll: true })
          target?.scrollIntoView({ block: 'start' })
        }}
      >
        <span aria-hidden="true">{index || 'T'}</span>
        {title}
      </button>
    ),
  )
  const downloads = (
    <>
      <button disabled={missing} onClick={() => window.print()}>
        Print / PDF
      </button>
      {['epub', 'docx', 'txt'].map((k) => (
        <button
          disabled={missing}
          key={k}
          onClick={() => exportBook(manuscript, k)}
        >
          <Download size={15} />
          {k.toUpperCase()}
        </button>
      ))}
    </>
  )
  return (
    <div className="edition-view" data-designer={designer}>
      <div className="edition-tools">
        <button onClick={back}>
          <ArrowLeft size={16} />
          All designs
        </button>
        <h1>{design.title}</h1>
        {designer === 'menu' && (
          <nav aria-label="Book menus" className="proof-menu">
            <DesignMenu label="File">{downloads}</DesignMenu>
            <DesignMenu label="Edit">
              <button onClick={() => edit('title')}>Design name</button>
              <button onClick={() => edit('byline')}>Author name</button>
            </DesignMenu>
            <DesignMenu label="View">{outline}</DesignMenu>
            <DesignMenu label="Insert">
              <button onClick={() => edit('dedication')}>Dedication</button>
            </DesignMenu>
            <DesignMenu label="Format">
              <button onClick={() => edit('size')}>Page size</button>
              <button onClick={() => edit('font')}>Body font</button>
            </DesignMenu>
          </nav>
        )}
        {designer === 'classic' && downloads}
        {designer === 'menu' && <p>{summary(design)}</p>}
        <button className="ink-action" onClick={() => edit()}>
          Edit design
        </button>
        {missing && (
          <p role="alert">
            A selected chapter is no longer available. Review the design before
            exporting.
          </p>
        )}
      </div>
      {designer !== 'menu' && (
        <>
          <nav className="proof-outline" aria-label="Jump to a page">
            <strong>{designer === 'classic' ? 'Pages' : 'Outline'}</strong>
            {outline}
          </nav>
          <aside className="proof-settings" aria-label="Book settings">
            <strong>Book settings</strong>
            <button onClick={() => edit('size')}>
              {design.size} · {design.width}″ × {design.height}″
            </button>
            <button onClick={() => edit('font')}>{design.font}</button>
            <button onClick={() => edit('byline')}>{design.byline}</button>
            <button onClick={() => edit('dedication')}>Dedication</button>
            {designer === 'studio' && downloads}
          </aside>
        </>
      )}
      <style>
        {'@media print { @page {size: ' +
          Number(design.width) +
          'in ' +
          Number(design.height) +
          'in; margin: .6in} }'}
      </style>
      <div
        className={'edition-pages' + (design.illuminated ? ' illuminated' : '')}
        style={
          {
            '--trim': design.width + 'in',
            '--height': design.height + 'in',
            fontFamily: design.font,
          } as CSSProperties
        }
      >
        <header id="proof-0" tabIndex={-1}>
          <h2>{doc.title}</h2>
          <p>{design.byline}</p>
          <em>{design.dedication}</em>
        </header>
        {chapters.map((c, i) => (
          <section key={c.id} id={'proof-' + (i + 1)} tabIndex={-1}>
            <small>Chapter {i + 1}</small>
            <h2>{c.title}</h2>
            <p>{c.body}</p>
          </section>
        ))}
      </div>
      {designer === 'studio' && (
        <footer className="proof-status">
          <span>
            {chapters.length} chapters ·{' '}
            {chapters
              .reduce((sum, c) => sum + words(c.body), 0)
              .toLocaleString()}{' '}
            words
          </span>
          <span>{summary(design)}</span>
        </footer>
      )}
    </div>
  )
}

export default function Designs({
  author,
  logout,
  go,
  designId,
}: NavProps & { designId?: string }) {
  const [state, set] = useState<{
    books: BookCard[]
    designs: Design[]
    doc?: Novel
  }>()
  const [retry, refresh] = useState(0)
  const [error, fail] = useState('')
  const [setup, start] = useState<Design>()
  const [field, focusField] = useState<DesignField>()
  const [identity, show] = useState(false)
  const [remove, ask] = useState<Design>()
  const [removeError, warn] = useState('')
  const printAuthor = usePrintAuthor()
  const { data: profile, error: profileError, reload, loading } = printAuthor
  const byline = profile.penName || author.name
  useOpening(
    (!state || (!designId && loading && !setup)) && !error ? 'studio' : null,
  )
  useEffect(() => {
    let live = true
    async function read() {
      const [books, designs] = await Promise.all([
        api<BookCard[]>('novels'),
        api<Design[]>('studio/designs'),
      ])
      const current = designs.find((d) => d.id === designId)
      const doc =
        current && books.some((b) => b.id === current.novel)
          ? (await api<RecordData>('novels/' + current.novel)).document
          : undefined
      if (live) set({ books, designs, doc })
    }
    read().catch((e) => {
      if (live) fail(message(e))
    })
    return () => {
      live = false
    }
  }, [retry, designId])
  const begin = () => start(defaultDesign(byline))
  const current = state?.designs.find((d) => d.id === designId)
  return (
    <main className="studio-collection">
      <StudioNavWithProfile
        author={author}
        logout={logout}
        go={go}
        identity={printAuthor}
      />
      <div className="collection-body">
        {error && (
          <section className="collection-failure" role="alert">
            <h1>Couldn’t open Book Designer</h1>
            <p>{error}</p>
            <button
              className="ink-action"
              onClick={() => {
                fail('')
                refresh((n) => n + 1)
              }}
            >
              Retry
            </button>
          </section>
        )}
        {state &&
          (!loading || designId || setup || identity) &&
          (designId ? (
            current && state.doc ? (
              <Edition
                design={
                  canUse(author.edition)
                    ? current
                    : { ...current, illuminated: false }
                }
                doc={state.doc}
                edit={(target) => {
                  focusField(target)
                  start(current)
                }}
                back={() => go('/designs')}
              />
            ) : (
              <section>
                <h1>Design or manuscript unavailable</h1>
                <button onClick={() => go('/designs')}>All designs</button>
              </section>
            )
          ) : (
            <>
              <header className="collection-heading">
                <div>
                  <h1>Book Designer</h1>
                  <p>
                    Turn your manuscripts into print-ready books — flow chapters
                    onto real pages, style every detail, and export a polished
                    PDF or e-book.
                  </p>
                </div>
                <div className="design-actions">
                  <button
                    className="author-chip"
                    aria-label="Author details"
                    onClick={() => show(true)}
                  >
                    <i>
                      {profile.photo ? (
                        <img src={profile.photo} alt="" />
                      ) : (
                        byline[0]
                      )}
                    </i>
                    <span>
                      <b>{byline}</b>
                      <small>
                        {profile.penName ? 'Author details' : 'Add a pen name'}
                      </small>
                    </span>
                  </button>
                  <div className="design-count">
                    <BookOpen size={15} />
                    {state.designs.length}
                    <button aria-label="Create new design" onClick={begin}>
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              </header>
              {!state.designs.length ? (
                <section className="first-design">
                  <span>
                    <BookOpen size={32} />
                  </span>
                  <h2>Design your first book</h2>
                  <p>
                    Pull in chapters from a manuscript, flow them onto real
                    pages, <br />
                    and export a print-ready PDF.
                  </p>
                  <button className="ink-action" onClick={begin}>
                    <Plus size={18} />
                    Start your first design
                  </button>
                </section>
              ) : (
                <div className="edition-list">
                  {state.designs.map((d) => {
                    const source = state.books.find((b) => b.id === d.novel)
                    return (
                      <article key={d.id}>
                        <button
                          disabled={!source}
                          onClick={() => go('/designs/' + d.id)}
                        >
                          <span style={{ fontFamily: d.font }}>
                            {source?.title || 'Manuscript unavailable'}
                            <small>{d.byline}</small>
                          </span>
                          <b>{d.title}</b>
                          <small>
                            {d.chapters.length} chapters · {summary(d)}
                          </small>
                        </button>
                        <button
                          aria-label={'Delete design ' + d.title}
                          onClick={() => {
                            warn('')
                            ask(d)
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </article>
                    )
                  })}
                </div>
              )}
              <button
                className="add-chapter new-design"
                aria-label="New design"
                title="Create New"
                onClick={begin}
              >
                <Plus size={36} strokeWidth={2.6} />
              </button>
              <FirstWins expanded={!state.designs.length} />
            </>
          ))}
      </div>
      {state && setup && (
        <Setup
          field={designId ? field : undefined}
          premium={canUse(author.edition)}
          books={state.books}
          initial={setup}
          defaultName={byline}
          authorSetup={() => show(true)}
          close={() => start(undefined)}
          save={async (data) => {
            const saved = await api<Design>('studio/designs', 'PUT', data)
            start(undefined)
            if (designId && current?.novel !== saved.novel) {
              set(undefined)
              refresh((n) => n + 1)
            } else if (designId)
              set({
                ...state,
                designs: state.designs.map((d) =>
                  d.id === saved.id ? saved : d,
                ),
              })
            else go('/designs/' + saved.id)
          }}
        />
      )}
      {identity &&
        (loading ? (
          <Dialog title="Author details" close={() => show(false)}>
            <p role="status">Loading author details…</p>
          </Dialog>
        ) : profileError ? (
          <Dialog title="Author details" close={() => show(false)}>
            <p role="alert">{profileError}</p>
            <button onClick={reload}>Retry</button>
          </Dialog>
        ) : (
          <AuthorDetails
            author={author}
            initial={profile}
            saved={printAuthor.saved}
            close={() => show(false)}
          />
        ))}
      {state && remove && (
        <Dialog title="Delete this design?" close={() => ask(undefined)}>
          <p>
            Remove “{remove.title}” from the gallery? The manuscript and other
            layouts will remain intact.
          </p>
          {removeError && <p role="alert">{removeError}</p>}
          <div className="actions">
            <button onClick={() => ask(undefined)}>Cancel</button>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await api(
                    'studio/designs/' + remove.id + '/' + remove.revision,
                    'DELETE',
                  )
                  set({
                    ...state,
                    designs: state.designs.filter((d) => d.id !== remove.id),
                  })
                  ask(undefined)
                } catch (e) {
                  warn(message(e))
                }
              }}
            >
              <Check size={16} />
              Delete design
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
