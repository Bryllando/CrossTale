import type { ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  BookMarked,
  CalendarDays,
  Check,
  Clock3,
  Feather,
  FileText,
  Flame,
  Images,
  Network,
  NotebookPen,
  ReceiptText,
  RefreshCw,
  UsersRound,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import type { Edition, Usage } from '../editions/types'
import { price, term } from '../editions/types'
import catalog from '../editions/plans.json'
import type { HomeData } from '../home/desk'
import {
  Heading,
  Loading,
  useAction,
  useResource,
  date,
  type Account,
} from './shared'

type PlanProps = { edition: Edition; refresh: () => Promise<void> }
function CurrentPlan({ edition, refresh }: PlanProps) {
  const { plan, mode } = edition
  const { busy, run, notice } = useAction()
  return (
    <>
      <div className="pf-hero">
        <div>
          <span>Current plan</span>
          <h2>{catalog[plan].name}</h2>
          <p>
            {price(plan)} {term(plan)}{' '}
            {mode === 'preview' && plan !== 'wanderer'
              ? ' · Preview only'
              : mode === 'stripe-test'
                ? ' · Test mode'
                : ''}
          </p>
        </div>
        <div className="pf-buttons">
          <button
            className="pf-refresh"
            aria-label="Refresh plan"
            disabled={busy}
            onClick={() => run(refresh, 'Plan refreshed.')}
          >
            <RefreshCw />
          </button>
          <a className="pf-btn" href="/plans">
            Compare editions <ArrowRight />
          </a>
        </div>
      </div>
      {notice}
    </>
  )
}
export function Ledger({
  usage,
  refresh,
  children,
}: {
  usage: Usage
  refresh: () => Promise<void>
  children: ReactNode
}) {
  const { books, edition } = usage
  const limits = catalog[edition.plan]
  const sum = (
    k: 'chapters' | 'characters' | 'boards' | 'notes' | 'links' | 'final',
  ) => books.reduce((s, b) => s + b[k], 0)
  const rows: [LucideIcon, string, number, number | null, string][] = [
    [
      BookMarked,
      'Novels',
      books.length,
      limits.novels,
      'Stories on your shelf',
    ],
    [
      BookOpen,
      'Chapters',
      sum('chapters'),
      null,
      sum('final') + ' marked final',
    ],
    [
      UsersRound,
      'Characters',
      sum('characters'),
      null,
      limits.characters
        ? limits.characters + ' allowed per novel'
        : 'Unlimited per novel',
    ],
    [Images, 'Moodboards', sum('boards'), limits.boards, 'Across all novels'],
  ]
  return (
    <>
      <Heading title="Usage & Plan">
        See how much of your edition you’re using across the studio.
      </Heading>
      <CurrentPlan edition={edition} refresh={refresh} />
      <h2 className="pf-rule">Your Writer’s Ledger</h2>
      <div className="pf-grid">
        {rows.map(([Icon, title, n, limit, caption]) => (
          <article key={title} className="pf-card pf-count">
            <h3>
              <Icon />
              {title}
            </h3>
            <div
              className={'pf-ring' + (limit === null ? ' pf-unlimited' : '')}
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="44" />
                {limit !== null && n > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    pathLength="100"
                    strokeDasharray="100"
                    strokeDashoffset={100 - Math.min(100, (n / limit) * 100)}
                  />
                )}
              </svg>
              <strong>{n.toLocaleString()}</strong>
              <small>
                {title === 'Characters'
                  ? 'Across novels'
                  : limit === null
                    ? 'Unlimited'
                    : 'of ' + limit}
              </small>
            </div>
            <p>{caption}</p>
          </article>
        ))}
      </div>
      <div className="pf-foot">
        <span>
          <FileText />
          {sum('notes')} novel notes
        </span>
        <span>
          <Network />
          {sum('links')} relationships
        </span>
        <span>
          <CalendarDays />
          {limits.history} of history
        </span>
      </div>
      {children}
    </>
  )
}
export function Billing({
  edition,
  refresh,
  events,
}: PlanProps & { events: Account['events'] }) {
  const { plan, mode, until } = edition
  const started = events.find((e) => e.plan === plan)
  return (
    <>
      <Heading title="Billing">Review your edition and its history.</Heading>
      <CurrentPlan edition={edition} refresh={refresh} />
      <h2 className="pf-rule">Subscription details</h2>
      <div className="pf-grid">
        {[
          ['Plan', catalog[plan].name],
          [
            'Billing cycle',
            plan === 'storyteller'
              ? 'Monthly'
              : plan === 'legend'
                ? 'One time'
                : 'Free',
          ],
          ['Started', started ? date(started.date) : '—'],
          [
            'Access through',
            until ? date(until) : plan === 'legend' ? 'Lifetime' : 'No expiry',
          ],
        ].map(([title, value]) => (
          <div className="pf-card pf-stat" key={title}>
            <small>{title}</small>
            <h3>{value}</h3>
          </div>
        ))}
      </div>
      <h2 className="pf-rule">Billing history</h2>
      <div className="pf-card">
        {events.length ? (
          events.map((event, i) => (
            <div className="pf-row" key={i}>
              <ReceiptText />
              <div>
                <strong>{catalog[event.plan].name}</strong>
                <p>{date(event.date)}</p>
              </div>
              <span>
                {mode === 'preview' ? 'Preview change' : 'Test edition change'}
              </span>
            </div>
          ))
        ) : (
          <div className="pf-empty">
            <ReceiptText />
            <h3>No billing history yet</h3>
            <p>Your edition changes will appear here.</p>
          </div>
        )}
        <p>
          {mode === 'preview'
            ? 'Preview changes carry no charge.'
            : mode === 'stripe-test'
              ? 'These are test changes. No real charges were made.'
              : 'Payments are disabled in this studio.'}
        </p>
      </div>
    </>
  )
}

export function Achievements() {
  const { data: d, error, reload } = useResource<HomeData>('home?desk=1')
  if (!d) return <Loading error={error} retry={reload} />
  const level = 1 + Math.floor(d.xp / 80)
  const targets: [string, LucideIcon, number, number, string][] = [
    ['First words', Feather, d.words, 1, 'word typed'],
    [
      'Daily writer',
      NotebookPen,
      Math.max(0, ...d.activity.map((a) => a.words)),
      50,
      'words in a day',
    ],
    ['Three days running', Flame, d.bestStreak, 3, 'consecutive writing days'],
    ['A thousand words', BookOpen, d.words, 1000, 'words typed'],
    ['An hour writing', Clock3, d.minutes, 60, 'active minutes'],
  ]
  return (
    <>
      <Heading title="Achievements">
        Track your writing milestones and the experience you’ve earned.
      </Heading>
      <div className="pf-hero pf-level">
        <Trophy size={54} />
        <div>
          <span>Your level</span>
          <h2>Level {level}</h2>
          <p>
            {d.xp.toLocaleString()} lifetime XP · {d.achievements.length} of{' '}
            {targets.length} badges
          </p>
        </div>
        <div>
          <span>Next level</span>
          <div className="pf-bar">
            <i style={{ width: ((d.xp % 80) / 80) * 100 + '%' }} />
          </div>
          <p>
            {80 - (d.xp % 80)} XP to level {level + 1}
          </p>
        </div>
      </div>
      {[false, true].map((earned) => {
        const group = targets.filter(
          ([title]) => d.achievements.some((a) => a.title === title) === earned,
        )
        return (
          <div key={String(earned)}>
            <h2 className="pf-rule">{earned ? 'Earned badges' : 'Next up'}</h2>
            {!group.length ? (
              <p>
                {earned
                  ? 'Start writing a chapter to earn your first badge.'
                  : 'You’ve earned every writing badge.'}
              </p>
            ) : (
              <div className="pf-grid pf-badges">
                {group.map(([title, Icon, n, max, unit]) => {
                  const badge = d.achievements.find((a) => a.title === title)
                  return (
                    <div className="pf-card" key={title}>
                      <div className={'pf-medal' + (earned ? ' earned' : '')}>
                        <Icon />
                      </div>
                      <h3>{title}</h3>
                      <p>
                        {max.toLocaleString()} {unit}
                      </p>
                      {badge ? (
                        <strong>
                          <Check size={16} /> +{badge.xp} XP
                        </strong>
                      ) : (
                        <>
                          <div className="pf-bar">
                            <i
                              style={{
                                width: Math.min(1, n / max) * 100 + '%',
                              }}
                            />
                          </div>
                          <small>
                            {n.toLocaleString()} / {max.toLocaleString()}
                          </small>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}
