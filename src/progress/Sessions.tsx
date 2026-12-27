import { useState } from 'react'
import { ChevronLeft, ChevronRight, Clock3, RefreshCw } from 'lucide-react'
import { count } from '../home/desk'
import { Heading } from '../profile/shared'
import { Chart } from './Chart'
import { duration, wpm } from './targets'
import { Card, Ribbon, type ProgressData } from './parts'

export default function Sessions({
  data,
  sessions,
  hidden,
  timeZone,
  go,
  reload,
}: ProgressData) {
  const [project, pick] = useState('')
  const [days, within] = useState(30)
  const [size, resize] = useState(10)
  const [page, turn] = useState(0)
  const names = new Map(data.shelf.map((n) => [n.id, n.title]))
  const name = (id: string) => names.get(id) ?? 'Deleted novel'
  const found = sessions.filter(
    (s) =>
      (!project || s.novel === project) &&
      (!days || s.started > Date.now() - days * 86_400_000),
  )
  const pages = Math.max(1, Math.ceil(found.length / size))
  const at = Math.min(page, pages - 1)
  const shown = found.slice(at * size, (at + 1) * size)
  const total = (key: 'words' | 'ms') => shown.reduce((n, s) => n + s[key], 0)
  const average = wpm(total('words'), total('ms'))
  const when = (ms: number, options: Intl.DateTimeFormatOptions) =>
    new Date(ms).toLocaleString('en', { ...options, timeZone })
  const points = [...shown].reverse().map((s) => ({
    name: when(s.started, { month: 'short', day: 'numeric' }),
    value: s.words,
    speed: wpm(s.words, s.ms),
  }))
  // Under a minute is too short to say how fast it was.
  const speeds = points
    .filter((p) => p.speed)
    .map((p) => ({ ...p, value: p.speed }))
  return (
    <>
      <Heading
        title="Sessions History"
        action={
          <div className="pg-filters">
            <select
              aria-label="Filter by project"
              value={project}
              onChange={(e) => {
                pick(e.target.value)
                turn(0)
              }}
            >
              <option value="">All Projects</option>
              {[...new Set(sessions.map((s) => s.novel))].map((id) => (
                <option key={id} value={id}>
                  {name(id)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by date"
              value={days}
              onChange={(e) => {
                within(+e.target.value)
                turn(0)
              }}
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={90}>Last 90 Days</option>
              <option value={0}>All Time</option>
            </select>
            <button
              className="pg-round"
              aria-label="Refresh sessions"
              title="Refresh"
              onClick={reload}
            >
              <RefreshCw size={17} />
            </button>
          </div>
        }
      >
        Review and analyze your recent writing sessions.
      </Heading>
      <Ribbon
        items={[
          ['Total sessions', found.length.toLocaleString()],
          ['Showing', shown.length],
          ['Words (this page)', total('words').toLocaleString()],
          ['Avg WPM (this page)', average || '—'],
        ]}
      />
      <div className="pg-grid">
        <Card
          title="Page performance"
          span={5}
          action={
            <select
              aria-label="Sessions per page"
              value={size}
              onChange={(e) => {
                resize(+e.target.value)
                turn(0)
              }}
            >
              {[5, 10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  Show {n} items
                </option>
              ))}
            </select>
          }
        >
          {shown.length ? (
            <>
              <h3>Words</h3>
              <Chart
                tabled
                label="Words in each session on this page"
                unit="word"
                points={points}
              />
              {speeds.length > 0 && (
                <>
                  <h3>Words per minute</h3>
                  <Chart
                    tabled
                    line
                    label="Words per minute in each session on this page"
                    unit="WPM"
                    points={speeds}
                  />
                </>
              )}
            </>
          ) : (
            <p className="pg-empty">No recent sessions to analyze</p>
          )}
        </Card>
        <section className="pf-card pg-card pg-sessions" aria-label="Sessions">
          {shown.length ? (
            <table>
              <thead>
                <tr>
                  <th scope="col">Date &amp; Time</th>
                  <th scope="col">Project</th>
                  <th scope="col">Words</th>
                  <th scope="col">Duration</th>
                  <th scope="col">WPM</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.novel + s.started}>
                    <td>
                      {when(s.started, { dateStyle: 'medium' })}
                      <small>{when(s.started, { timeStyle: 'short' })}</small>
                    </td>
                    <td>{name(s.novel)}</td>
                    <td>{s.words.toLocaleString()}</td>
                    <td>{duration(s.ms)}</td>
                    <td>{wpm(s.words, s.ms) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="pf-empty">
              <Clock3 aria-hidden="true" />
              <h2>No sessions found</h2>
              <p>No writing sessions match your current filters.</p>
            </div>
          )}
          {pages > 1 && (
            <nav className="pg-pages" aria-label="Session pages">
              <button
                className="pg-round"
                aria-label="Previous page"
                disabled={!at}
                onClick={() => turn(at - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <span aria-live="polite">
                Page {at + 1} of {pages}
              </span>
              <button
                className="pg-round"
                aria-label="Next page"
                disabled={at === pages - 1}
                onClick={() => turn(at + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </nav>
          )}
          {hidden > 0 && (
            <footer className="pg-older">
              <h3>Your full writing history awaits</h3>
              <p>
                Wanderer opens the last 7 days. {count(hidden, 'older session')}{' '}
                {hidden === 1 ? 'is' : 'are'} saved and will open with
                Storyteller or Legend.
              </p>
              <button className="pf-cta" onClick={() => go('/plans')}>
                Compare editions
              </button>
            </footer>
          )}
        </section>
      </div>
    </>
  )
}
