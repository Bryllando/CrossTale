import { useState, useEffect, useMemo, type ReactNode } from 'react'
import {
  ArrowUp,
  ArrowDown,
  MapPin,
  Plus,
  LockKeyhole,
  Download,
} from 'lucide-react'
import { diffWordsWithSpace } from 'diff'
import { api, download, uid, message, type Novel, type Chapter } from '../model'
import { Dialog } from '../shared'
import { textOf } from '../scenes'
import { tools, type Plan } from './types'
import catalog from './plans.json'
import './workshop.css'

type WorkshopName = 'timeline' | 'atlas' | 'insights' | 'revisions'
type Props = {
  doc: Novel
  id: string
  plan: Plan
  tool: WorkshopName
  go: (url: string) => void
}
type Entry = {
  id: string
  kind: 'event' | 'place'
  title: string
  date: string
  description: string
  chapter: string
  x: number
  y: number
}
type StoryMap = { revision: number; items: Entry[] }

function Resource<T>({
  path,
  children,
}: {
  path: string
  children: (v: T) => ReactNode
}) {
  const [data, set] = useState<T>(),
    [error, fail] = useState(''),
    [retry, reload] = useState(0)
  useEffect(() => {
    let active = true
    api<T>(path)
      .then((v) => {
        if (active) set(v)
      })
      .catch((e) => {
        if (active) fail(message(e))
      })
    return () => {
      active = false
    }
  }, [path, retry])
  if (error)
    return (
      <p role="alert">
        {error}{' '}
        <button
          className="ed-secondary"
          onClick={() => {
            fail('')
            reload(retry + 1)
          }}
        >
          Try again
        </button>
      </p>
    )
  return data === undefined ? (
    <p role="status">Loading…</p>
  ) : (
    <>{children(data)}</>
  )
}

function Geography() {
  return (
    <svg
      className="ws-chart"
      viewBox="0 0 760 480"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="sea" width="48" height="32" patternUnits="userSpaceOnUse">
          <path
            d="M0 16q6-4 12 0t12 0 12 0 12 0"
            fill="none"
            stroke="#658579"
            opacity=".5"
          />
        </pattern>
        <pattern
          id="hills"
          width="33"
          height="29"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M1 26 16 3l14 21M4 21l9-7 4 2 3-6M16 3l6 17m-5-11-4 5"
            fill="none"
            stroke="#90622c"
            strokeWidth="1.2"
          />
        </pattern>
        <path
          id="coast"
          d="M-15 43 Q68 6 84 50T160 62L182 92 234 72 214 39 286 8 309 33 357 4 376 30 464 48 492 87 454 91 398 82 429 114 417 143 463 164 465 215 511 237 526 275 503 277 461 250 428 291 379 288Q358 343 317 309T248 343L215 323 235 280 163 250 148 325 116 358 68 343 78 380 136 400 91 434 -15 449Z M774 102L709 95 688 151 618 166 636 202 567 247 613 290 584 309 516 334 489 367 405 363 352 425 273 413 228 498H775Z M100 117m395 0 64-31 51 13-34 51-39 8z M207 379l22-7 29 20-41 7z"
        />
      </defs>
      <rect width="760" height="480" fill="#9db6aa" />
      <rect width="760" height="480" fill="url(#sea)" />
      <use
        href="#coast"
        fill="#ead29e"
        stroke="#639181"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <use href="#coast" fill="#ecd6a8" stroke="#855e37" strokeWidth="1.6" />
      <path
        d="M-20 154 76 62 150 112 115 186 82 157 60 206-30 222z M214 130 289 49 332 74 406 194 328 157 282 124 213 164z M433 476 556 380 607 397 720 230 806 250 690 387 584 461z"
        fill="url(#hills)"
      />
      <path
        d="M294 116Q255 158 314 186T306 244 307 311M313 225Q258 216 253 172M600 431Q600 369 682 381T773 357"
        fill="none"
        stroke="#73978d"
        strokeWidth="3"
      />
      <path
        d="M18 310 Q174 170 335 215T670 300"
        fill="none"
        stroke="#ad733b"
        strokeDasharray="6 8"
        strokeWidth="2"
      />
      <g transform="translate(675 74)" fill="none" stroke="#633717">
        <circle r="36" />
        <circle r="29" />
        {[0, 90, 180, 270].map((a) => (
          <path
            key={a}
            transform={'rotate(' + a + ')'}
            fill="#f2deaa"
            d="M-8 0 0-44 8 0 0-8Z"
          />
        ))}
        <text y="-49" textAnchor="middle" fontFamily="serif" fontSize="16">
          N
        </text>
      </g>
    </svg>
  )
}

function Planner({
  initial,
  doc,
  path,
  atlas,
  visit,
}: {
  initial: StoryMap
  doc: Novel
  path: string
  atlas: boolean
  visit: (id: string) => void
}) {
  const [map, set] = useState(initial),
    [edit, select] = useState<Entry>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [deleting, ask] = useState(false)
  const kind = atlas ? 'place' : 'event'
  const entries = map.items.filter((e) => e.kind === kind)
  const existing = entries.some((e) => e.id === edit?.id)
  function change(item?: Entry) {
    select(item)
    ask(false)
    fail('')
  }
  function add(x = 50, y = 50) {
    change({
      id: uid(),
      kind,
      title: '',
      date: '',
      description: '',
      chapter: '',
      x,
      y,
    })
  }
  async function save(items: Entry[]) {
    if (busy) return
    wait(true)
    fail('')
    try {
      const { revision } = await api<{ revision: number }>(path, 'PUT', {
        revision: map.revision,
        items,
      })
      set({ items, revision })
      change()
    } catch (e) {
      fail(message(e))
    } finally {
      wait(false)
    }
  }
  function move(index: number, by: number) {
    const a = map.items.indexOf(entries[index]),
      b = map.items.indexOf(entries[index + by])
    const items = map.items.slice()
    items[a] = map.items[b]
    items[b] = map.items[a]
    void save(items)
  }
  return (
    <>
      <div className="ws-line">
        <p>
          {atlas
            ? 'Tap the map to place a pin, or choose a place to edit its coordinates.'
            : 'Arrange events in story order. Dates can use your world’s own calendar.'}
        </p>
        <button className="ed-primary" disabled={busy} onClick={() => add()}>
          <Plus size={17} />
          Add {kind}
        </button>
      </div>
      <div className={atlas ? 'ws-atlas' : ''}>
        {atlas && (
          <div className="ws-map">
            <button
              aria-label="Place a pin"
              disabled={busy}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                if (e.detail === 0) return add()
                add(
                  Math.round((100 * (e.clientX - box.left)) / box.width),
                  Math.round((100 * (e.clientY - box.top)) / box.height),
                )
              }}
            >
              <Geography />
            </button>
            {entries.map((e) => (
              <button
                className="ws-pin"
                key={e.id}
                disabled={busy}
                style={{ left: e.x + '%', top: e.y + '%' }}
                onClick={() => change(e)}
                aria-label={'Edit ' + e.title}
                title={e.title}
              >
                <MapPin size={28} fill="#8f3423" />
                <span>{e.title}</span>
              </button>
            ))}
          </div>
        )}
        <ol className="ws-events">
          {entries.map((e, i) => {
            const chapter = doc.chapters.find((c) => c.id === e.chapter)
            return (
              <li key={e.id}>
                <div>
                  <button
                    disabled={busy}
                    className="ws-name"
                    onClick={() => change(e)}
                  >
                    {e.title}
                  </button>
                  {e.date && <small>{e.date}</small>}
                  <p>{e.description}</p>
                  {chapter && (
                    <button
                      className="ws-link"
                      onClick={() => visit(chapter.id)}
                    >
                      {chapter.title} ↗
                    </button>
                  )}
                </div>
                {!atlas && (
                  <div>
                    <button
                      title="Move earlier"
                      aria-label={'Move ' + e.title + ' earlier'}
                      disabled={busy || i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={17} />
                    </button>
                    <button
                      title="Move later"
                      aria-label={'Move ' + e.title + ' later'}
                      disabled={busy || i === entries.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={17} />
                    </button>
                  </div>
                )}
              </li>
            )
          })}
          {!entries.length && (
            <li>
              {atlas
                ? 'No places pinned yet.'
                : 'Add your opening event to begin the timeline.'}
            </li>
          )}
        </ol>
      </div>
      {error && !edit && <p role="alert">{error}</p>}
      {edit && (
        <Dialog
          className="ed-dialog ws-dialog"
          title={(existing ? 'Edit ' : 'Add ') + kind}
          close={() => {
            if (!busy) change()
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (edit.title.trim())
                void save(
                  existing
                    ? map.items.map((v) => (v.id === edit.id ? edit : v))
                    : [...map.items, edit],
                )
            }}
          >
            <label>
              {atlas ? 'Place name' : 'Event name'}
              <input
                required
                value={edit.title}
                maxLength={120}
                onChange={(e) => select({ ...edit, title: e.target.value })}
              />
            </label>
            {atlas ? (
              <div className="ws-line">
                {(['x', 'y'] as const).map((k) => (
                  <label key={k}>
                    {k === 'x' ? 'Horizontal' : 'Vertical'} · {edit[k]}%
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={edit[k]}
                      onChange={(e) =>
                        select({ ...edit, [k]: +e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
            ) : (
              <label>
                Story date
                <input
                  placeholder="Year 12, first frost"
                  value={edit.date}
                  maxLength={60}
                  onChange={(e) => select({ ...edit, date: e.target.value })}
                />
              </label>
            )}
            <label>
              Chapter
              <select
                value={edit.chapter}
                onChange={(e) => select({ ...edit, chapter: e.target.value })}
              >
                <option value="">Unlinked</option>
                {doc.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Description
              <textarea
                rows={4}
                value={edit.description}
                maxLength={4000}
                onChange={(e) =>
                  select({ ...edit, description: e.target.value })
                }
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="ws-line">
              <button
                className="ed-primary"
                disabled={busy || !edit.title.trim()}
              >
                Save {kind}
              </button>
              {existing && (
                <button
                  type="button"
                  className="ws-link"
                  disabled={busy}
                  onClick={() =>
                    deleting
                      ? void save(map.items.filter((v) => v.id !== edit.id))
                      : ask(true)
                  }
                >
                  {deleting ? 'Confirm removal' : 'Remove ' + kind}
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}

type Metrics = {
  chapters: { title: string; words: number }[]
  pov: Record<string, number>
}
function Insights({ metrics, doc }: { metrics: Metrics; doc: Novel }) {
  const total = metrics.chapters.reduce((n, c) => n + c.words, 0)
  const rows = Object.entries(metrics.pov)
    .map(([name, words]) => ({
      title: doc.characters.find((c) => c.id === name)?.name ?? name,
      words,
    }))
    .sort((a, b) => b.words - a.words)
  return (
    <>
      <p>
        {total.toLocaleString()} words across {metrics.chapters.length} chapters
        ·{' '}
        {Math.round(
          total / Math.max(1, metrics.chapters.length),
        ).toLocaleString()}{' '}
        words per chapter
      </p>
      <div className="ws-columns">
        {[metrics.chapters, rows].map((list, i) => {
          const max = list.reduce((n, c) => Math.max(n, c.words), 1)
          return (
            <section key={i}>
              <h3>{i ? 'Point of view' : 'Chapter length'}</h3>
              {!list.length && (
                <p>
                  {i
                    ? 'Set a point of view on a scene to see the breakdown.'
                    : 'Add a chapter to begin.'}
                </p>
              )}
              {list.map(({ title, words }, j) => (
                <div key={j} className="ws-bar">
                  <div>
                    {title}
                    <strong>{words.toLocaleString()}</strong>
                  </div>
                  <span style={{ width: (100 * words) / max + '%' }} />
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </>
  )
}

type Draft = { date: string; body: string }
function Comparison({
  chapter,
  drafts,
  plan,
}: {
  chapter: Chapter
  drafts: Draft[]
  plan: Plan
}) {
  const [index, choose] = useState(0)
  const versions = [
    ...drafts,
    ...chapter.history.map((v, i) => ({
      date: 'Manual snapshot ' + (i + 1),
      body: textOf(v),
    })),
  ]
  const prev = versions[index]?.body
  const diff = useMemo(
    () =>
      plan === 'wanderer' ||
      prev === undefined ||
      prev.length + chapter.body.length > 300000
        ? undefined
        : diffWordsWithSpace(prev, chapter.body, {
            timeout: 150,
            maxEditLength: 4000,
          }),
    [prev, chapter.body, plan],
  )
  if (prev === undefined)
    return (
      <p>
        After you edit a chapter, the first saved change each day keeps a copy
        of the previous text. Manual snapshots appear here too.
      </p>
    )
  return (
    <>
      <div className="ws-line">
        <select
          aria-label="Earlier draft"
          value={index}
          onChange={(e) => choose(+e.target.value)}
        >
          {versions.map((v, i) => (
            <option key={i} value={i}>
              {v.date}
            </option>
          ))}
        </select>
        <button
          className="ed-secondary"
          onClick={() =>
            download(
              chapter.title + ' - ' + versions[index].date + '.txt',
              prev,
            )
          }
        >
          <Download size={16} />
          Download draft
        </button>
      </div>
      {plan === 'wanderer' ? (
        <>
          <a className="ws-link" href="/plans">
            Unlock side-by-side comparison
          </a>
          <div className="ws-body">{prev}</div>
        </>
      ) : (
        <>
          <p>
            {!diff
              ? 'Large revision · both drafts shown in full.'
              : prev === chapter.body
                ? 'No changes in the text.'
                : 'Removed text is struck through. Additions are underlined.'}
          </p>
          <div className="ws-columns">
            {[prev, chapter.body].map((v, i) => (
              <section key={i}>
                <h3>{i ? 'Current chapter' : 'Earlier draft'}</h3>
                <div className="ws-body">
                  {diff
                    ? diff.map((d, j) =>
                        d.removed
                          ? !i && <del key={j}>{d.value}</del>
                          : d.added
                            ? !!i && <ins key={j}>{d.value}</ins>
                            : d.value,
                      )
                    : v}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export default function Workshop({ id, doc, plan, tool, go }: Props) {
  const [chapterId, select] = useState(() =>
    new URLSearchParams(location.search).get('chapter'),
  )
  const chapter =
    doc.chapters.find((c) => c.id === chapterId) ?? doc.chapters[0]
  const path = 'novels/' + id + '/'
  const links: WorkshopName[] = ['timeline', 'atlas', 'insights', 'revisions']
  return (
    <div className="ws-page">
      <div className="ws-tabs">
        {links.map((k) => (
          <button
            key={k}
            aria-current={k === tool ? 'page' : undefined}
            onClick={() => go('/novel/' + id + '/' + k)}
          >
            {tools[k].title}
            {plan === 'wanderer' && k !== 'revisions' && (
              <LockKeyhole size={14} />
            )}
          </button>
        ))}
      </div>
      <h2>{tool === 'revisions' ? 'Chapter history' : tools[tool].title}</h2>
      {tool === 'revisions' ? (
        <>
          <div className="ws-line">
            <select
              aria-label="Choose chapter"
              value={chapter?.id ?? ''}
              onChange={(e) => select(e.target.value)}
            >
              {doc.chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <p>{catalog[plan].history} of daily drafts · UTC</p>
          </div>
          {chapter ? (
            <Resource<Draft[]>
              key={chapter.id}
              path={path + 'drafts/' + chapter.id}
            >
              {(drafts) => (
                <Comparison drafts={drafts} chapter={chapter} plan={plan} />
              )}
            </Resource>
          ) : (
            <p>Create a chapter to start saving drafts.</p>
          )}
        </>
      ) : plan === 'wanderer' ? (
        <div className="ws-line">
          <p>{tools[tool].detail} Included with Storyteller and Legend.</p>
          <button className="ed-primary" onClick={() => go('/plans')}>
            Compare editions
          </button>
        </div>
      ) : tool === 'insights' ? (
        <Resource<Metrics> path={path + 'insights'}>
          {(metrics) => <Insights metrics={metrics} doc={doc} />}
        </Resource>
      ) : (
        <Resource<StoryMap> path={path + 'maps'}>
          {(map) => (
            <Planner
              initial={map}
              path={path + 'maps'}
              doc={doc}
              atlas={tool === 'atlas'}
              visit={(chapter) =>
                go('/novel/' + id + '/chapter/' + chapter + '/editor')
              }
            />
          )}
        </Resource>
      )}
    </div>
  )
}
