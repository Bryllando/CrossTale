import { useState } from 'react'
import {
  BookOpenText,
  CalendarDays,
  Check,
  Flame,
  Timer,
  TrendingUp,
  Trophy,
} from 'lucide-react'
import { count, settings } from '../home/desk'
import { autoTarget, duration, measure, shift, wpm } from './targets'
import { Bar, Card, Count, type ProgressData } from './parts'

const levelXp = 80
const monthXp = 5000

export default function Overview({ data, goals, sessions, timeZone }: ProgressData) {
  const [picked, pick] = useState('')
  const { daily } = settings(data)
  const left = daily - data.today
  const reached = Math.min(100, Math.floor((data.today / daily) * 100))
  const month = data.activity.filter((a) =>
    a.day.startsWith(data.todayKey.slice(0, 7)),
  )
  const sum = (list: typeof data.activity, key: 'words' | 'minutes') =>
    list.reduce((n, a) => n + a[key], 0)
  const earned =
    Math.floor(sum(month, 'words') / 10) + 2 * sum(month, 'minutes')
  const since = (days: number) =>
    data.activity.filter((a) => a.day > shift(data.todayKey, -days))
  const pace = wpm(sum(since(30), 'words'), sum(since(30), 'minutes') * 60_000)
  const weekSessions = sessions.filter(
    (s) => s.started > Date.now() - 7 * 86_400_000,
  ).length
  const time = goals.find((g) => g.type === 'daily_time')
  const book = data.shelf.find((n) => n.id === picked) ?? data.shelf[0]
  const plan = goals.find((g) => g.type === 'novel_words' && g.novel === book?.id)
  const target = plan?.target ?? autoTarget(book?.words ?? 0)
  return (
    <div className="pg-grid">
      <Card title="Today" icon={CalendarDays} span={8} className="pg-tall pg-glow">
        <div className="pg-hero">
          <Count value={data.today} />
          <p>
            <b>{data.today === 1 ? 'Word' : 'Words'} written</b>
            <em>
              {data.today
                ? 'Well done — keep the momentum going'
                : 'Your story awaits — start writing'}
            </em>
          </p>
        </div>
        <div className="pg-target">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r="17" />
            <circle
              cx="20"
              cy="20"
              r="17"
              pathLength="100"
              strokeDasharray="100 100"
              style={{ strokeDashoffset: 100 - reached }}
              data-empty={!reached}
            />
            <text x="20" y="20">
              {reached}%
            </text>
          </svg>
          <div>
            <p>
              <b>Daily goal</b>
              {left <= 0 && (
                <span className="pg-done">
                  <Check size={13} /> Done!
                </span>
              )}
              <span>
                {data.today.toLocaleString()} / {count(daily, 'word')}
              </span>
            </p>
            <Bar value={data.today} of={daily} label="Daily goal" />
            <small>
              {left > 0
                ? count(left, 'word') + ' to go'
                : left
                  ? count(-left, 'word') + ' over target'
                  : 'Right on target'}
            </small>
          </div>
        </div>
      </Card>
      <Card title="Rank" icon={Trophy} span={4} className="pg-tall pg-rank">
        <div className="pg-level">
          <span>{1 + Math.floor(data.xp / levelXp)}</span>
          <h3>Author Level</h3>
          <em>Ascend the ranks</em>
        </div>
        <p>
          <b>Lifetime XP</b> <strong>{data.xp.toLocaleString()}</strong>
        </p>
        <Bar
          value={data.xp % levelXp}
          of={levelXp}
          label="Progress to the next level"
        />
        <small>
          {levelXp - (data.xp % levelXp)} XP to level{' '}
          {2 + Math.floor(data.xp / levelXp)}
        </small>
        <p>
          <b>This month</b> <strong>{earned.toLocaleString()}</strong>
        </p>
        <Bar
          value={earned}
          of={monthXp}
          label={`XP this month out of ${monthXp.toLocaleString()}`}
        />
      </Card>
      <Card
        title="Streak"
        icon={Flame}
        span={4}
        className={data.streak ? 'pg-streak' : ''}
      >
        <div className="pg-figure">
          <Count value={data.streak} />
          <Flame className="pg-flame" aria-hidden="true" />
        </div>
        <b>Day streak</b>
        <small>Longest: {count(data.bestStreak, 'day')}</small>
      </Card>
      <Card title="Focus time" icon={Timer} span={4}>
        <div className="pg-figure">
          <strong className="pg-number pg-time">
            {duration(data.todayMinutes * 60_000)}
          </strong>
        </div>
        <b>Written today</b>
        {time ? (
          <>
            <Bar
              value={measure(time, data, sessions, timeZone)}
              of={time.target}
              label="Daily time goal"
            />
            <small>Goal: {duration(time.target * 60_000)} a day</small>
          </>
        ) : (
          <small>
            {pace ? pace + ' avg WPM (30 days)' : 'Time spent writing today'}
          </small>
        )}
      </Card>
      <Card title="Momentum" icon={TrendingUp} span={4}>
        <div className="pg-figure">
          <Count value={sum(since(7), 'words')} />
        </div>
        <b>Words in the last 7 days</b>
        <small>
          {pace ? pace + ' avg WPM' : 'Building your pace'} ·{' '}
          {count(weekSessions, 'recent session')}
        </small>
      </Card>
      <Card
        title="Manuscript"
        icon={BookOpenText}
        span={12}
        className="pg-manuscript"
        action={
          data.shelf.length > 1 && (
            <select
              aria-label="Choose a novel"
              value={book.id}
              onChange={(e) => pick(e.target.value)}
            >
              {data.shelf.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
          )
        }
      >
        {book ? (
          <>
            <h3>{book.title}</h3>
            <dl className="pg-facts">
              <div>
                <dd>
                  <Count value={book.words} />
                </dd>
                <dt>Words written</dt>
              </div>
              <div>
                <dd>
                  <Count
                    value={Math.min(100, Math.floor((book.words / target) * 100))}
                  />
                </dd>
                <dt>% complete</dt>
              </div>
              <div>
                <dd>
                  <Count value={Math.max(0, target - book.words)} />
                </dd>
                <dt>Words to go</dt>
              </div>
            </dl>
            <Bar value={book.words} of={target} label={book.title} />
            <p>
              <small>
                Target: {count(target, 'word')} · {count(book.chapters, 'chapter')}
              </small>
              <em>
                {plan
                  ? 'Target from your project goal'
                  : 'Target auto-scales as you write'}
              </em>
            </p>
          </>
        ) : (
          <p className="pg-empty">Create a novel to follow its word count here.</p>
        )}
      </Card>
    </div>
  )
}
