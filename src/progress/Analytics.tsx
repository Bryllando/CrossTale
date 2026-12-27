import { useState } from 'react'
import { CalendarClock, Lightbulb, Lock, TrendingUp } from 'lucide-react'
import { count } from '../home/desk'
import { canUse } from '../editions/types'
import { Chart, Doughnut, type Point } from './Chart'
import {
  autoTarget,
  between,
  dateOf,
  duration,
  monday,
  shift,
  wpm,
  type Session,
} from './targets'
import { Card, Count, Ribbon, type ProgressData } from './parts'

const ranges = [
  ['7D', 7],
  ['1M', 30],
  ['3M', 91],
  ['1Y', 365],
  ['All', 0],
] as const
const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const hours = [
  ['Morning', 5],
  ['Afternoon', 12],
  ['Evening', 17],
  ['Night', 21],
] as const
const lengths = [
  ['Under 15m', 0],
  ['15m to 30m', 15],
  ['30m to 1h', 30],
  ['Over 1h', 60],
] as const
const label = (date: string) =>
  new Date(date).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
const best = (points: Point[]) =>
  points.reduce((a, b) => (b.value > a.value ? b : a))

export default function Analytics(props: ProgressData) {
  const { data, edition, go } = props
  const [days, within] = useState<number>(365)
  const first = days ? shift(data.todayKey, 1 - days) : (data.activity[0]?.day ?? data.todayKey)
  const activity = data.activity.filter((a) => a.day >= first)
  const words = (from: string, to = '9') =>
    data.activity.reduce((n, a) => n + (a.day >= from && a.day < to ? a.words : 0), 0)
  const minutes = activity.reduce((n, a) => n + a.minutes, 0)
  return (
    <>
      <div className="pf-pills pg-ranges" role="group" aria-label="Date range">
        {ranges.map(([name, value]) => (
          <button
            key={name}
            aria-pressed={days === value}
            onClick={() => within(value)}
          >
            {name}
          </button>
        ))}
      </div>
      <Ribbon
        items={[
          ['Avg WPM', wpm(words(first), minutes * 60_000) || '—'],
          [
            'Daily avg (7d)',
            <Count value={Math.round(words(shift(data.todayKey, -6)) / 7)} />,
          ],
          ['Today', <Count value={data.today} />],
          ['Best streak', count(data.bestStreak, 'day')],
        ]}
      />
      {canUse(edition) ? (
        <Insights {...props} first={first} activity={activity} words={words} />
      ) : (
        <section className="pg-locked" aria-label="Deeper analytics">
          {/* Shapes only. Nothing private sits behind the frosted panel. */}
          <div className="pg-grid" aria-hidden="true">
            {[4, 4, 4, 8, 4, 12].map((span, i) => (
              <div
                key={i}
                className="pf-card"
                style={{ '--span': span } as React.CSSProperties}
              />
            ))}
          </div>
          <div>
            <i>
              <Lock />
            </i>
            <h2>Unlock deeper analytics</h2>
            <p>
              Storyteller and Legend show when you write best, how your speed
              changes and where your words go.
            </p>
            <ul>
              {['Hourly focus', 'WPM trends', 'Project stats', 'Session lengths', 'Smart insights'].map(
                (name) => (
                  <li key={name}>{name}</li>
                ),
              )}
            </ul>
            <button className="pf-cta" onClick={() => go('/plans')}>
              Compare editions
            </button>
            <small>Daily totals and streaks above are always free</small>
          </div>
        </section>
      )}
    </>
  )
}

function Insights({
  data,
  sessions: all,
  timeZone,
  first,
  activity,
  words,
}: ProgressData & {
  first: string
  activity: ProgressData['data']['activity']
  words: (from: string, to?: string) => number
}) {
  const sessions = all.filter((s) => dateOf(s.started, timeZone) >= first)
  const add = (list: Session[]) => list.reduce((n, s) => n + s.words, 0)
  const byDay = new Map(activity.map((a) => [a.day, a.words]))
  const span = between(first, data.todayKey) + 1
  // Long ranges are added up by week or month, so each point stays readable.
  const step = span <= 93 ? 1 : span <= 731 ? 7 : 30
  const daily: Point[] = []
  for (let i = 0; i < span; i += step) {
    let value = 0
    for (let d = i; d < Math.min(span, i + step); d++)
      value += byDay.get(shift(first, d)) ?? 0
    daily.push({ name: label(shift(first, i)), value })
  }
  const weekdays = week.map((name, i) => ({
    name,
    value: activity
      .filter((a) => (new Date(a.day).getUTCDay() + 6) % 7 === i)
      .reduce((n, a) => n + a.words, 0),
  }))
  const hour = (s: Session) =>
    +new Date(s.started).toLocaleTimeString('en', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone,
    })
  const focus = hours.map(([name, from], i) => ({
    name,
    value: add(
      sessions.filter((s) => {
        const h = hour(s)
        return i === 3 ? h >= from || h < 5 : h >= from && h < hours[i + 1][1]
      }),
    ),
  }))
  // Each novel keeps its color when the range changes, so rank them once.
  const totals = new Map<string, number>()
  for (const s of all) totals.set(s.novel, (totals.get(s.novel) ?? 0) + s.words)
  const ranked = [...totals.keys()].sort((a, b) => totals.get(b)! - totals.get(a)!)
  const projects = ranked.slice(0, 5).map((id, slot) => ({
    name: data.shelf.find((n) => n.id === id)?.title ?? 'Deleted novel',
    value: add(sessions.filter((s) => s.novel === id)),
    slot,
  }))
  if (ranked.length > 5)
    projects.push({
      name: 'Other novels',
      value: add(sessions.filter((s) => ranked.indexOf(s.novel) > 4)),
      slot: 5,
    })
  const sizes = lengths.map(([name, from], slot) => ({
    name,
    slot: 3 - slot,
    value: sessions.filter(
      (s) =>
        s.ms >= from * 60_000 &&
        s.ms < (lengths[slot + 1]?.[1] ?? Infinity) * 60_000,
    ).length,
  }))
  const speeds = new Map<string, Session>()
  for (const s of [...sessions].reverse()) {
    const day = dateOf(s.started, timeZone)
    const sum = speeds.get(day)
    speeds.set(
      day,
      sum ? { ...sum, words: sum.words + s.words, ms: sum.ms + s.ms } : s,
    )
  }
  const trend = [...speeds]
    .filter(([, s]) => s.ms >= 60_000)
    .map(([day, s]) => ({ name: label(day), value: wpm(s.words, s.ms) }))

  const { todayKey } = data
  const start = monday(todayKey)
  const now = words(start)
  // Compare the same number of days, so a Tuesday is not set against a full week.
  const before = words(shift(start, -7), shift(todayKey, -6))
  const change = before ? Math.round(((now - before) / before) * 100) : 0
  const rate = Math.round(words(shift(todayKey, -13)) / 14)
  const book = data.shelf[0]
  const left = book && autoTarget(book.words) - book.words
  const none = <p className="pg-empty">Nothing to chart in this range yet</p>
  return (
    <div className="pg-grid">
      <Card title="When you write best" icon={Lightbulb} span={4}>
        {sessions.length && best(weekdays).value ? (
          <p>
            Most of your words arrive on{' '}
            <strong>{best(weekdays).name}s</strong>, and the{' '}
            <strong>{best(focus).name.toLowerCase()}</strong> is your strongest
            time of day.
          </p>
        ) : (
          <p>Write a few sessions to see your best day and time.</p>
        )}
      </Card>
      <Card title="Projected finish" icon={CalendarClock} span={4}>
        {book && rate ? (
          <p>
            At {count(rate, 'word')} a day over the last 14 days,{' '}
            <strong>{book.title}</strong> reaches{' '}
            {autoTarget(book.words).toLocaleString()} words around{' '}
            <strong>
              {new Date(shift(todayKey, Math.ceil(left / rate))).toLocaleDateString(
                'en',
                { dateStyle: 'medium', timeZone: 'UTC' },
              )}
            </strong>
            .
          </p>
        ) : (
          <p>Write on a few days in the next two weeks to see a date.</p>
        )}
      </Card>
      <Card title="Vs last week" icon={TrendingUp} span={4}>
        <div className="pg-figure">
          <strong className="pg-number">
            {before ? (change > 0 ? '+' : '') + change + '%' : '—'}
          </strong>
        </div>
        <small>
          {now.toLocaleString()} words so far, {before.toLocaleString()} by the
          same day last week
        </small>
      </Card>
      <Card title="Weekly breakdown" span={8}>
        {best(weekdays).value ? (
          <Chart
            label="Words by day of the week"
            unit="word"
            points={weekdays.map((d) => ({ ...d, name: d.name.slice(0, 3) }))}
          />
        ) : (
          none
        )}
      </Card>
      <Card title="Hourly focus" span={4}>
        {best(focus).value ? (
          <Chart
            label="Words by the time of day a session began"
            unit="word"
            points={focus}
          />
        ) : (
          none
        )}
      </Card>
      <Card
        title={{ 1: 'Daily activity', 7: 'Weekly activity', 30: 'Monthly activity' }[step]!}
        span={12}
      >
        {best(daily).value ? (
          <Chart
            line
            label={`Words written, one point for every ${count(step, 'day')}`}
            unit="word"
            points={daily}
          />
        ) : (
          none
        )}
      </Card>
      <Card title="Project breakdown" span={4}>
        {projects.some((p) => p.value) ? (
          <Doughnut unit="word" points={projects} />
        ) : (
          none
        )}
      </Card>
      <Card title="Session lengths" span={4}>
        {sessions.length ? (
          <>
            <Doughnut shades unit="session" points={sizes} />
            <small>
              {duration(sessions.reduce((n, s) => n + s.ms, 0) / sessions.length)}{' '}
              on average
            </small>
          </>
        ) : (
          none
        )}
      </Card>
      <Card title="WPM trend" span={4}>
        {trend.length ? (
          <Chart
            line
            label="Average words per minute on each writing day"
            unit="WPM"
            points={trend}
          />
        ) : (
          none
        )}
      </Card>
    </div>
  )
}
