import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChartNoAxesCombined,
  CheckSquare,
  Cookie,
  Feather,
  Flame,
  Gauge,
  Lightbulb,
  NotebookPen,
  PenTool,
  Quote,
  Sparkles,
  Timer,
  UserRound,
  Zap,
} from 'lucide-react'
import { api, type BookCard, type Character, type MapAnswers } from '../model'

export const catalog = {
  'Last written': [BookOpen, 'Continue writing', 'Return to your latest chapter.'],
  'Writing streak': [
    Flame,
    'Progress',
    'See how many days in a row you’ve written.',
  ],
  'Words inked': [
    Feather,
    'Progress',
    'Count the words you’ve typed across your novels.',
  ],
  'Level progress': [
    ChartNoAxesCombined,
    'Progress',
    'Track your experience and achievements.',
  ],
  Calendar: [CalendarDays, 'Planning', 'Check your writing history by day.'],
  'Daily progress': [Gauge, 'Progress', 'Follow your daily word target.'],
  Notifications: [
    Bell,
    'Utilities',
    'Review writing milestones and to-do reminders.',
  ],
  'To-do list': [CheckSquare, 'Planning', 'Plan your next small steps.'],
  'Daily quote': [Quote, 'Inspiration', 'A line of encouragement each day.'],
  'Fortune cookie': [Cookie, 'Inspiration', 'Break open a little story idea.'],
  'Focus timer': [Timer, 'Utilities', 'Set a timer for uninterrupted writing.'],
  Tips: [Lightbulb, 'Inspiration', 'Try a writing exercise.'],
  'Daily prompt': [
    Sparkles,
    'Inspiration',
    'Try a fresh story prompt each morning.',
  ],
  'Today’s writing': [
    PenTool,
    'Progress',
    'See today’s words and active minutes.',
  ],
  'Goal pace': [
    ChartColumn,
    'Progress',
    'Find your pace for the monthly challenge.',
  ],
  'Project snapshot': [
    NotebookPen,
    'Projects',
    'Review the figures for a novel.',
  ],
  'Character spotlight': [UserRound, 'Projects', 'Revisit your cast.'],
  'Quick actions': [Zap, 'Utilities', 'Jump to tools for your latest project.'],
} as const
export type Widget = keyof typeof catalog
export const names = Object.keys(catalog) as Widget[]
export const styles = [
  'Clean cards',
  'Ink & wax',
  'Writer’s notebook',
  'Writer’s desk',
] as const
export const accents = {
  'Follow theme': 'var(--base)',
  Copper: '#95481e',
  Forest: '#30614b',
  Ocean: '#2d547c',
  Plum: '#743f63',
  Ruby: '#95352d',
}
export type Slot = {
  name: Widget
  size: 1 | 2 | 4
  accent: keyof typeof accents
}
export type Desk = {
  widgets: Slot[]
  style: (typeof styles)[number]
  ink: boolean
  daily: number
  goal: number
  timezone: string
  paused: boolean
  todos: { text: string; done: boolean }[]
  timer?: { end: number; remaining: number }
}
export const slot = (name: Widget): Slot => ({
  name,
  size: [
    'Last written',
    'Level progress',
    'Calendar',
    'To-do list',
    'Project snapshot',
    'Character spotlight',
  ].includes(name)
    ? 2
    : 1,
  accent: 'Follow theme',
})
export const defaults: Desk = {
  widgets: names.slice(0, 4).map(slot),
  style: styles[0],
  ink: false,
  daily: 500,
  goal: 50000,
  timezone: '',
  paused: false,
  todos: [],
}
export type Recent = {
  novel: string
  title: string
  chapter: string
  chapterTitle: string
  edited: number
  excerpt: string
  words: number
}
export type HomeData = {
  desk: Partial<Desk>
  widgets: string[]
  preferences: Partial<MapAnswers> | null
  last: Recent | null
  recent: Recent[]
  shelf: (Omit<BookCard, 'revision'> & {
    words: number
    /** Chapters that already have text. */
    written: number
    characters: number
    cover?: string
    spotlight?: Character
  })[]
  milestones: { novel: boolean; cast: boolean; manuscript: boolean }
  relationship: boolean
  activity: { day: string; words: number; minutes: number }[]
  todayKey: string
  pause: { first: string; last: string } | null
  nextPause: string
  today: number
  words: number
  streak: number
  bestStreak: number
  pasted: number
  xp: number
  minutes: number
  todayMinutes: number
  legacyWords: number
  achievements: { title: string; xp: number }[]
}
export function settings({ desk, widgets }: HomeData): Desk {
  const saved = Array.isArray(desk.widgets)
    ? desk.widgets
    : widgets.map((n) => slot(n as Widget))
  const layout = saved.filter(
    (item, index) =>
      item &&
      names.includes(item.name) &&
      saved.findIndex((other) => other?.name === item.name) === index,
  ).map((item) => {
    const original = slot(item.name)
    return {
      name: item.name,
      size: [1,2,4].includes(item.size) ? item.size : original.size,
      accent: Object.hasOwn(accents, item.accent) ? item.accent : original.accent,
    }
  })
  const bounded = (value: number | undefined, max: number, fallback: number) =>
    value && Number.isSafeInteger(value) && value > 0 && value <= max ? value : fallback
  const timer = desk.timer && Number.isSafeInteger(desk.timer.end) &&
    Number.isSafeInteger(desk.timer.remaining) ? desk.timer : undefined
  let timezone = desk.timezone || ''
  if (timezone) {
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }) }
    catch { timezone = '' }
  }
  return {
    style: desk.style && styles.includes(desk.style) ? desk.style : defaults.style,
    daily: bounded(desk.daily, 1000000, defaults.daily),
    goal: bounded(desk.goal, 30000000, defaults.goal),
    ink: desk.ink === true,
    paused: desk.paused === true,
    timezone,
    timer,
    widgets: layout,
    todos: Array.isArray(desk.todos)
      ? desk.todos.filter((t) => typeof t?.text === 'string' && typeof t.done === 'boolean')
      : [],
  }
}
/** Change some desk settings on top of the latest saved ones. */
export async function saveDesk(values: Partial<Desk>): Promise<HomeData> {
  const latest = await api<HomeData>('home?desk=1')
  const desk = { ...settings(latest), ...values }
  await api('home', 'PUT', { desk })
  return { ...latest, desk }
}
export function monthStats(d: HomeData) {
  const [year, month, day] = d.todayKey.split('-').map(Number)
  return {
    days: new Date(year, month, 0).getDate() - day + 1,
    month: new Date(year, month - 1, 1).toLocaleDateString('en', {
      month: 'long',
    }),
    count: d.activity.reduce(
      (n, a) => n + (a.day.startsWith(d.todayKey.slice(0, 7)) ? a.words : 0),
      0,
    ),
  }
}
export const chapterLink = (r: Recent) =>
  '/novel/' + r.novel + '/chapter/' + r.chapter + '/editor'
export const count = (n: number, unit: string) =>
  n.toLocaleString() + ' ' + unit + (n === 1 ? '' : 's')
export function ago(edited: number) {
  if (!edited) return 'No edits yet'
  const minutes = Math.floor((Date.now() - edited) / 60000)
  if (minutes < 1) return 'Edited just now'
  return (
    'Edited ' +
    (minutes < 60
      ? minutes + 'm'
      : minutes < 1440
        ? Math.floor(minutes / 60) + 'h'
        : count(Math.floor(minutes / 1440), 'day')) +
    ' ago'
  )
}
