import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, PenLine } from 'lucide-react'
import { api } from './model'
import StudioNav, { type NavProps } from './StudioNav'
import { useOpening } from './opening'
import { Loading, useAction, useResource } from './profile/shared'
import './shared-books.css'

type Mode = 'editing' | 'reading'
type SharedCard = {
  id: string
  title: string
  genre: string
  chapters: number
  cover?: string
  role: Mode
  from: string
}
type SharedBook = {
  title: string
  role: Mode
  from: string
  chapters: { id: string; title: string; volume: string; body: string }[]
  notes: { chapter: string; body: string }[]
}

const words = {
  editing: {
    heading: 'Editing',
    line: 'Your friends’ pages, with your pencil on top.',
    title: 'No pages on your desk yet',
    steps: [
      ['A friend shares a novel', 'Its chapters arrive here, ready to read.'],
      ['You leave notes', 'Say what works and what needs another look. Nothing in their novel changes.'],
      ['They read your notes', 'The author sees which chapter each note is about.'],
    ],
  },
  reading: {
    heading: 'Reading',
    line: 'Books you read before anyone else.',
    title: 'No early reads yet',
    steps: [
      ['A friend shares a novel', 'It arrives here, ready to open.'],
      ['You keep it private', 'It is not published yet, so it stays between you and the author.'],
      ['You read at your own pace', 'Every chapter is there. You cannot change a word.'],
    ],
  },
}
/** A cloth book to read, or a clipped manuscript to edit. */
function Volume({ mode, title, by }: { mode: Mode; title: string; by: string }) {
  return (
    <span className="sb-volume" data-mode={mode} aria-hidden="true">
      <span>
        <b>{title}</b>
        <small>{by}</small>
        {mode === 'reading' ? (
          <i />
        ) : (
          <>
            <svg className="sb-clip" viewBox="0 0 60 60" fill="none">
              <path d="M17 18 27 53q3 6 6 0L43 18" stroke="#8b8580" strokeWidth="2.4" />
              <path d="M0 0h60v25H0z" fill="#55565a" />
              <circle cx="16" cy="18" r="2" fill="#d9d4c9" />
              <circle cx="44" cy="18" r="2" fill="#d9d4c9" />
            </svg>
            <svg className="sb-pencil" viewBox="0 0 240 16">
              <path d="M0 2h206v12H0z" fill="#b5463c" />
              <path d="M0 2h206v4H0z" fill="#d1685c" />
              <path d="M0 11h206v3H0z" fill="#8c2f29" />
              <path d="M206 2l30 5v2l-30 5z" fill="#e3bd8c" />
              <path d="M228 5.7l12 2.3-12 2.3z" fill="#8c2f29" />
            </svg>
          </>
        )}
      </span>
    </span>
  )
}
function Shelf({ mode, go }: { mode: Mode; go: NavProps['go'] }) {
  const { data, error, reload } = useResource<SharedCard[]>('shared')
  useOpening(!data && !error ? 'studio' : null)
  const books = data?.filter((b) => b.role === mode)
  const { heading, line, title, steps } = words[mode]
  return (
    <>
      <h1>{heading}</h1>
      <p>{line}</p>
      {!books ? (
        <Loading error={error} retry={reload} />
      ) : books.length ? (
        <>
          <div className="sb-shelf">
            {books.map((b) => (
              <button key={b.id} onClick={() => go('/' + mode + '/' + b.id)}>
                {mode === 'reading' && b.cover?.startsWith('data:image/webp;base64,') ? (
                  <img alt="" src={b.cover} />
                ) : (
                  <Volume mode={mode} title={b.title} by={'@' + b.from} />
                )}
                <strong>{b.title}</strong>
                <span>
                  @{b.from} · {b.chapters} {b.chapters === 1 ? 'chapter' : 'chapters'}
                </span>
              </button>
            ))}
          </div>
          <button className="sb-back" onClick={() => go('/home')}>
            <ArrowLeft size={16} /> Back to my writing
          </button>
        </>
      ) : (
        <section className="sb-stage">
          {mode === 'reading' ? (
            <Volume mode={mode} title="Your first early read" by="not published yet" />
          ) : (
            <Volume mode={mode} title="Their unpublished book" by="and your pencil" />
          )}
          <div>
            <h2>{title}</h2>
            <ol>
              {steps.map(([step, text]) => (
                <li key={step}>
                  <strong>{step}</strong>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
            <p>
              Your own novels are in Writing. To share one, open its options in
              Novels and choose Share.
            </p>
            <div className="sb-actions">
              <button className="primary" onClick={() => go('/home')}>
                Back to my writing
              </button>
              <button className="outline" onClick={() => go('/profile?tab=friends')}>
                Choose who can share with me
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  )
}
function Reader({ id, mode, go }: { id: string; mode: Mode; go: NavProps['go'] }) {
  const { data: book, set, error, reload } = useResource<SharedBook>('shared/' + id)
  const [at, turn] = useState(0)
  const [text, write] = useState('')
  const { busy, run, notice } = useAction()
  useOpening(!book && !error ? 'studio' : null)
  useEffect(() => window.scrollTo(0, 0), [at])
  const back = (
    <button className="sb-back" onClick={() => go('/' + mode)}>
      <ArrowLeft size={16} /> All books
    </button>
  )
  if (!book)
    return (
      <>
        {back}
        <Loading error={error} retry={reload} />
      </>
    )
  const chapter = book.chapters[at]
  return (
    <>
      {back}
      <header className="sb-head">
        <h1>{book.title}</h1>
        <p>Shared by @{book.from}</p>
        {book.chapters.length > 1 && (
          <select
            aria-label="Chapter"
            value={at}
            onChange={(e) => turn(Number(e.target.value))}
          >
            {book.chapters.map((c, i) => (
              <option key={c.id} value={i}>
                {i + 1}. {c.title}
              </option>
            ))}
          </select>
        )}
      </header>
      {chapter ? (
        <div className="sb-desk" data-role={book.role}>
          <article key={chapter.id}>
            {chapter.volume && <small>{chapter.volume}</small>}
            <h2>{chapter.title}</h2>
            <div className="sb-text">{chapter.body || 'This chapter is still empty.'}</div>
            <footer>
              <button disabled={!at} onClick={() => turn(at - 1)}>
                <ArrowLeft size={16} /> Previous
              </button>
              <button
                disabled={at === book.chapters.length - 1}
                onClick={() => turn(at + 1)}
              >
                Next <ArrowRight size={16} />
              </button>
            </footer>
          </article>
          {book.role === 'editing' && (
            <aside>
              <h2>
                <PenLine size={18} /> Notes for @{book.from}
              </h2>
              <ul>
                {book.notes
                  .filter((n) => n.chapter === chapter.id)
                  .map((n, i) => (
                    <li key={i}>{n.body}</li>
                  ))}
              </ul>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const body = text.trim()
                  if (!body) return
                  run(async () => {
                    await api('shared/' + id, 'POST', { chapter: chapter.id, body })
                    set({ ...book, notes: [...book.notes, { chapter: chapter.id, body }] })
                    write('')
                  }, 'Note sent.')
                }}
              >
                <textarea
                  rows={4}
                  maxLength={2000}
                  aria-label="Note on this chapter"
                  placeholder="What works? What needs another look?"
                  value={text}
                  onChange={(e) => write(e.target.value)}
                />
                <button className="ink-action" disabled={busy || !text.trim()}>
                  {busy ? 'Sending…' : 'Send note'}
                </button>
                {notice}
              </form>
            </aside>
          )}
        </div>
      ) : (
        <section className="sb-empty">
          <h2>No chapters yet</h2>
        </section>
      )}
    </>
  )
}
export default function SharedBooks({ mode, book, ...nav }: NavProps & { mode: Mode; book?: string }) {
  return (
    <main className="studio-collection sb-page">
      <StudioNav {...nav} />
      <div className="sb-body">
        {book ? (
          <Reader key={book} id={book} mode={mode} go={nav.go} />
        ) : (
          <Shelf key={mode} mode={mode} go={nav.go} />
        )}
      </div>
    </main>
  )
}
