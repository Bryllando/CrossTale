import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  BookOpen,
  Feather,
  PenLine,
  Plus,
  ArrowUp,
} from 'lucide-react'
import { api, type RecordData } from '../model'
import { chapterLink, count, type HomeData, type Recent } from './desk'
import './reading-desk.css'

const prompts = [
  ['the one you keep meaning to write…', 150],
  ['a story only you can tell…', 173],
  ['begins with a single line…', 158],
  ['untitled, unafraid…', 181],
  ['just one more chapter…', 166],
] as const
const cloth = ['#923934', '#284971', '#376055', '#6d425b', '#90521f', '#40526a']
const inks = ['#991b1b', '#1e40af', '#14604d', '#75466d', '#874619', '#235d72']

// Older running servers omit blank chapters. Read only enough recent novels
// to fill a pair of cards, and never delay the desk or modify a manuscript.
export function useDeskChapters(data?: HomeData) {
  const recent = data?.recent
  const shelf = data?.shelf
  const [extra, setExtra] = useState<Recent[]>([])
  useEffect(() => {
    if (!recent || !shelf) return
    let active = true
    const missing = shelf.filter(
      (b) => b.chapters > recent.filter((r) => r.novel === b.id).length,
    )
    async function fill(recent: Recent[]) {
      const found: Recent[] = []
      for (const b of missing.slice(0, 2)) {
        if (!active || recent.length + found.length >= 2) break
        try {
          const { document } = await api<RecordData>('novels/' + b.id)
          for (const c of document.chapters) {
            if (
              recent.some((r) => r.novel === b.id && r.chapter === c.id) ||
              c.body.trim()
            )
              continue
            found.push({
              novel: b.id,
              title: b.title,
              chapter: c.id,
              chapterTitle: c.title,
              edited: 0,
              words: 0,
              excerpt: c.description?.trim().slice(0, 360) || '',
            })
            if (recent.length + found.length >= 2) break
          }
        } catch {
          /* A removed or temporarily unavailable novel can be skipped. */
        }
      }
      if (active) setExtra(found)
    }
    if (recent.length < 2 && missing.length) void fill(recent)
    else setExtra([])
    return () => {
      active = false
    }
  }, [recent, shelf])
  return data && extra.length && data.recent.length < 2
    ? {...data, recent: [...data.recent, ...extra]}
    : data
}

function Reveal({
  children,
  className,
  title,
}: {
  children: ReactNode
  className: string
  title: string
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (
      !el ||
      !('IntersectionObserver' in window) ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.classList.add('in-view')
          observer.disconnect()
        }
      },
      { rootMargin: '0px 0px -4% 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <section ref={ref} className={className} aria-label={title}>
      {children}
    </section>
  )
}

function Spine({
  book,
  index,
  active,
}: {
  book: HomeData['shelf'][number]
  index: number
  active: boolean
}) {
  const { title, words, chapters, id } = book
  const width = Math.min(76, 40 + Math.round(Math.sqrt(words / 270)))
  const height = Math.min(182, 158 + 2 * chapters)
  const label =
    title +
    ' · ' +
    count(chapters, 'chapter') +
    (active ? ' · currently writing' : '')
  return (
    <a
      href={'/novel/' + id + '/chapters'}
      aria-label={label}
      title={label}
      className={'story-spine bound-book' + (active ? ' current-book' : '')}
      style={
        {
          '--cloth': cloth[index % cloth.length],
          width,
          height,
        } as CSSProperties
      }
    >
      {active && <i className="silk-ribbon" />}
      <span>{title}</span>
      <b>{chapters}</b>
      <i className="page-block" />
    </a>
  )
}

function ChapterPaper({
  chapter: r,
  index,
}: {
  chapter: Recent
  index: number
}) {
  return (
    <a
      className="chapter-paper"
      href={chapterLink(r)}
      aria-label={'Resume ' + r.chapterTitle + ' in ' + r.title}
      style={{ '--paper-ink': inks[index % inks.length] } as CSSProperties}
    >
      <span className="paper-punches" aria-hidden="true" />
      <span className="paper-novel">{r.title}</span>
      <h3 title={r.chapterTitle}>{r.chapterTitle}</h3>
      <p>{r.excerpt || 'A blank page, ready for your first line.'}</p>
      <span className="paper-resume">
        Resume <ArrowRight size={12} />
      </span>
    </a>
  )
}

export default function ReadingDesk({
  data,
  go,
}: {
  data: HomeData
  go: (url: string) => void
}) {
  const { shelf, last } = data
  const recent = data.recent.slice(0,6)
  const current = last?.novel || recent[0]?.novel || shelf[0]?.id
  const create = () => go('/novels?new=1')
  return (
    <div className="reading-desk">
      <div className="flourish" aria-hidden="true">
        <svg viewBox="0 0 300 44" fill="none">
          <path
            pathLength="1"
            d="M8 23 C44 10 78 36 118 22 Q141 13 150 23 Q159 13 182 22 C222 36 256 10 292 23"
          />
          <circle cx="150" cy="23" r="3" />
        </svg>
      </div>
      <Reveal title="The Living Shelf" className="shelf-scene">
        <header className="reading-title">
          <span>
            <BookOpen size={12} />
            Your library
          </span>
          <h2>The Living Shelf</h2>
          <p>
            Every spine is a world you built — they thicken as your stories
            grow.
          </p>
        </header>
        <div className="shelf-nook">
          <div className="gold-dust" aria-hidden="true">
            {Array.from({ length: 13 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: 7 + ((i * 37) % 88) + '%',
                  top: 12 + ((i * 23) % 76) + '%',
                  animationDelay: -(i * 3.7) + 's',
                }}
              />
            ))}
          </div>
          <div className="shelf-track">
            {shelf.map((book, index) => (
              <Spine
                book={book}
                key={book.id}
                index={index}
                active={book.id === current}
              />
            ))}
            <button
              className="story-spine add-novel"
              onClick={create}
              title="New novel"
            >
              <span>
                <Plus size={12} />
                New Novel
              </span>
            </button>
            {prompts
              .slice(0, Math.max(0, 5 - shelf.length))
              .map(([line, height]) => (
                <button
                  className="story-spine book-prompt"
                  key={line}
                  style={{ height }}
                  title={line + ' — start this novel'}
                  onClick={create}
                >
                  <span>{line}</span>
                </button>
              ))}
            <div className="shelf-candle" aria-hidden="true">
              <i />
              {data.today > 0 && <b />}
            </div>
          </div>
          <div className="wooden-board" />
        </div>
        <p className="shelf-hint">
          {shelf.length
            ? 'Click a spine to open the novel — the ribboned one is where you’re writing.'
            : 'Click a spine to start your first novel.'}
        </p>
      </Reveal>
      <Reveal title="Pick Up Where You Left Off" className="paper-scene">
        <header className="reading-title">
          <span>
            <PenLine size={12} />
            Back to your desk
          </span>
          <h2>Pick Up Where You Left Off</h2>
          <p>Your most recent chapters, one click from the editor.</p>
        </header>
        {recent.length ? (
          <div className="paper-grid">
            {recent.map((r, i) => (
              <ChapterPaper
                chapter={r}
                index={i}
                key={r.novel + ':' + r.chapter}
              />
            ))}
          </div>
        ) : (
          <div className="empty-papers">
            <p>
              {shelf.length
                ? 'Your chapters will appear here when you add them.'
                : 'Start a novel to give your first chapter a home.'}
            </p>
            <button
              className="desk-link"
              onClick={shelf.length ? () => go('/novels') : create}
            >
              {shelf.length ? 'Open your library' : 'Create your first novel'}
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </Reveal>
      <footer className="press-mark">
        <div>
          <Feather size={14} />
        </div>
        <strong>Set by hand at the CrosSTales Press</strong>
        <p>Edition v0.1.0 · for the writers who stayed up too late</p>
        <nav aria-label="Footer">
          <button onClick={() => go('/novels')}>All novels</button>
          <button onClick={() => go('/globalnotes')}>Notes</button>
          <button onClick={() => go('/designs')}>Book Designer</button>
          <button
            onClick={() => {
              document
                .querySelector<HTMLElement>('.desk .paper-home')
                ?.focus({ preventScroll: true })
              window.scrollTo({
                top: 0,
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'instant'
                  : 'smooth',
              })
            }}
          >
            Back to the top <ArrowUp size={14} />
          </button>
        </nav>
      </footer>
    </div>
  )
}
