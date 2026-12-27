import {
  BookOpenText,
  CalendarCheck,
  CalendarDays,
  CircleCheck,
  Hash,
  Library,
  Timer,
} from 'lucide-react'
import { monthStats, type HomeData } from '../home/desk'

type Spec = {
  tab: 'daily' | 'weekly' | 'project'
  label: string
  hint: string
  unit: 'word' | 'minute' | 'session' | 'chapter'
  icon: typeof Timer
  first: number
  range: [min: number, max: number, step: number]
  presets: [label: string, value: number][]
}
const k = (n: number): [string, number] => [n / 1000 + 'K', n]
export const kinds = {
  daily_words: {
    tab: 'daily',
    label: 'Daily Words',
    hint: 'Write a set number of words each day',
    unit: 'word',
    icon: CircleCheck,
    first: 500,
    range: [100, 5000, 50],
    presets: [
      ['Casual', 250],
      ['Standard', 500],
      ['Serious', 1000],
      ['Pro', 2000],
    ],
  },
  daily_time: {
    tab: 'daily',
    label: 'Daily Time',
    hint: 'Spend a set amount of time writing each day',
    unit: 'minute',
    icon: Timer,
    first: 30,
    range: [10, 180, 5],
    presets: [
      ['15m', 15],
      ['30m', 30],
      ['1hr', 60],
      ['2hr', 120],
    ],
  },
  weekly_words: {
    tab: 'weekly',
    label: 'Weekly Words',
    hint: 'Reach a word count from Monday to Sunday',
    unit: 'word',
    icon: CalendarDays,
    first: 3500,
    range: [500, 25000, 500],
    presets: [2500, 5000, 10000, 15000].map(k),
  },
  weekly_sessions: {
    tab: 'weekly',
    label: 'Weekly Sessions',
    hint: 'Sit down to write several times a week',
    unit: 'session',
    icon: Hash,
    first: 5,
    range: [1, 14, 1],
    presets: [3, 5, 7, 10].map((n) => [n + '×', n]),
  },
  novel_words: {
    tab: 'project',
    label: 'Manuscript Words',
    hint: 'Reach a total word count for one novel',
    unit: 'word',
    icon: BookOpenText,
    first: 50000,
    range: [10000, 500000, 1000],
    presets: [30000, 50000, 80000, 100000].map(k),
  },
  monthly_words: {
    tab: 'project',
    label: 'Monthly Words',
    hint: 'Write a set number of words this month',
    unit: 'word',
    icon: CalendarCheck,
    first: 15000,
    range: [5000, 100000, 1000],
    presets: [10000, 25000, 50000, 75000].map(k),
  },
  chapter_count: {
    tab: 'project',
    label: 'Chapter Count',
    hint: 'Write a set number of chapters in one novel',
    unit: 'chapter',
    icon: Library,
    first: 10,
    range: [1, 100, 1],
    presets: [5, 10, 20, 30].map((n) => [String(n), n]),
  },
} satisfies Record<string, Spec>
export type Kind = keyof typeof kinds
export const spec = (type: Kind): Spec => kinds[type]
export const forNovel = (type: Kind) =>
  type === 'novel_words' || type === 'chapter_count'

export type Goal = {
  id: string
  revision: number
  type: Kind
  target: number
  novel: string
  deadline: string
  notes: string
  /** The day it was set, and what the novel already had then. */
  created: string
  start: number
}
export type Session = {
  novel: string
  started: number
  words: number
  ms: number
}

// Home and Preferences edit the same two targets, so they stay with the desk.
export const deskGoals = { daily_words: 'daily', monthly_words: 'goal' } as const
export const onDesk = (type: Kind): type is keyof typeof deskGoals =>
  type in deskGoals
export const deskGoal = (type: keyof typeof deskGoals, target: number): Goal => ({
  id: type,
  revision: 0,
  type,
  target,
  novel: '',
  deadline: '',
  notes: '',
  created: '',
  start: 0,
})

const day = 86_400_000
/** Whole days between two calendar dates. */
export const between = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / day)
export const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * day).toISOString().slice(0, 10)
/** Weeks run from Monday to Sunday. */
export const monday = (date: string) =>
  shift(date, -((new Date(date).getUTCDay() + 6) % 7))
/** The writer's calendar date for a moment. Swedish dates are YYYY-MM-DD. */
export const dateOf = (ms: number, timeZone?: string) =>
  new Date(ms).toLocaleDateString('sv', { timeZone })

export function measure(
  goal: Pick<Goal, 'type' | 'novel'>,
  data: HomeData,
  sessions: Session[],
  timeZone?: string,
) {
  const week = monday(data.todayKey)
  const book = data.shelf.find((n) => n.id === goal.novel)
  switch (goal.type) {
    case 'daily_words':
      return data.today
    case 'daily_time':
      return data.todayMinutes
    case 'weekly_words':
      return data.activity.reduce((n, a) => n + (a.day >= week ? a.words : 0), 0)
    case 'weekly_sessions':
      return sessions.filter((s) => dateOf(s.started, timeZone) >= week).length
    case 'monthly_words':
      return monthStats(data).count
    case 'novel_words':
      return book?.words ?? 0
    case 'chapter_count':
      return book?.written ?? 0
  }
}

/** Compare a dated goal with an even pace from the day it was set to its last day. */
export function pace(goal: Goal, current: number, today: string) {
  const monthly = goal.type === 'monthly_words'
  const first = monthly ? today.slice(0, 8) + '01' : goal.created
  const [year, month] = today.split('-').map(Number)
  const last = monthly
    ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    : goal.deadline
  if (!last || current >= goal.target) return
  const daysLeft = between(today, last) + 1
  if (daysLeft < 1)
    return { state: 'overdue' as const, daysLeft: 0, perDay: 0, behind: 0 }
  const total = between(first, last) + 1
  const passed = between(first, today)
  // Goals set after the novel began only plan the part that was left to write.
  const planned = (days: number) =>
    goal.start + ((goal.target - goal.start) * days) / total
  const behind = Math.max(0, Math.ceil(planned(passed) - current))
  return {
    state: behind
      ? ('behind' as const)
      : current >= planned(passed + 1)
        ? ('ahead' as const)
        : ('on track' as const),
    daysLeft,
    perDay: Math.ceil((goal.target - current) / daysLeft),
    behind,
  }
}

/** Novels without their own target aim for the next 20,000 words. */
export const autoTarget = (words: number) =>
  20000 * (Math.floor(words / 20000) + 1)
export const wpm = (words: number, ms: number) =>
  ms >= 60_000 ? Math.round((words * 60_000) / ms) : 0
export function duration(ms: number) {
  if (ms < 60_000) return ms < 1000 ? '0m' : Math.floor(ms / 1000) + 's'
  const minutes = Math.floor(ms / 60_000)
  return minutes < 60
    ? minutes + 'm'
    : Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm'
}
