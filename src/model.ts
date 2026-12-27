export type Author = {
  accountPhoto?: string
  edition?: import('./editions/types').Edition
  name: string
  email: string
  onboarded?: boolean
  hasNovels?: boolean
  onboardingDraft?: MapDraft
}
export type MapAnswers = {
  name: string
  writer: string
  method: string
  stages: string[]
  genres: string[]
  other: string
  needs: string[]
  discovery: string
  title: string
}
export type MapDraft = { revision: number; step: number; answers: MapAnswers }
export function afterSignIn(fallback: string) {
  try {
    const path = sessionStorage.getItem('crosstales:after-signin')
    sessionStorage.removeItem('crosstales:after-signin')
    if (
      path === '/profile/me' ||
      path === '/profile?tab=preferences' ||
      (!!path &&
        /^\/(?:profile|plans|progress|home|dashboard|library|globalnotes|community\/connect|(?:editing|reading)(?:\/[a-f\d-]+)?|designs(?:\/[a-f\d-]+)?|novels(?:\/[a-f\d-]+)?|novel\/[a-f\d-]+\/(?:chapters|characters|relationships|notes|planner|moodboard(?:\?board=[a-f\d-]+)?|analyzer|timeline|atlas|insights|revisions|book-design|chapter\/[a-f\d-]+\/editor))$/i.test(
          path,
        ))
    )
      return path
  } catch {
    /* Storage is optional. */
  }
  return fallback
}
export type Scene = {
  id: string
  title: string
  body: string
  status: 'Draft' | 'In Progress' | 'Done' | 'Needs Revision'
  summary?: string
  location?: string
  pov?: string
  purpose?: string
  conflict?: string
  outcome?: string
  notes?: string
}
export type ChapterVersion = string | Scene[]
export type Chapter = {
  id: string
  title: string
  description?: string
  volume: string
  status: string
  body: string
  history: ChapterVersion[]
  scenes?: Scene[]
  /** The chapter this one is nested under. */
  parent?: string
  /** Set on an interlude: which side of its parent it is read on. */
  interlude?: 'before' | 'after'
  /** When its text or details last changed, in milliseconds. */
  edited?: number
}
export type Volume = { title: string; number: number }
export type Character = { id: string; name: string; role: string; bio: string }
export type Relationship = {
  id: string
  from: string
  to: string
  label: string
}
export type Note = {
  id: string
  title: string
  body: string
  category: string
  pinned: boolean
}
export type Pin = {
  id: string
  text: string
  x: number
  y: number
  color: string
}
export type Novel = {
  title: string
  cover?: string
  created?: number
  genre: string
  synopsis: string
  chapters: Chapter[]
  trash?: { deleted: number; items: { index: number; chapter: Chapter }[] }[]
  volumes?: Volume[]
  characters: Character[]
  links: Relationship[]
  notes: Note[]
  pins: Pin[]
  design: { author: string; dedication: string; theme: string }
}
export type RecordData = { id: string; revision: number; document: Novel }
export type BookCard = {
  id: string
  cover?: string
  created?: number
  volumes?: number
  title: string
  genre: string
  synopsis: string
  changed: number
  chapters: number
  revision: number
}
export const uid = () => crypto.randomUUID()
export const newChapter = (title: string): Chapter => ({
  id: uid(),
  title,
  volume: '',
  status: 'Pending',
  body: '',
  history: [],
  edited: Date.now(),
})
export function newNovel(
  title: string,
  genre: string,
  synopsis: string,
  author: string,
): Novel {
  return {
    title,
    created: Math.floor(Date.now() / 1000),
    genre,
    synopsis,
    chapters: [newChapter('Chapter One')],
    characters: [],
    notes: [],
    links: [],
    pins: [],
    design: { author, dedication: '', theme: 'Classic' },
  }
}
export const words = (s: string) =>
  s.trim().split(/\s+/u).filter(Boolean).length
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    signal: method === 'GET' ? AbortSignal.timeout(20_000) : undefined,
    headers: {
      'Content-Type': 'application/json',
      'X-CrosSTales': '1',
      'X-CrosSTales-Time-Zone':
        Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  const json = await response.json().catch(() => {
    if (response.ok)
      throw new Error(
        'The studio returned an incomplete response. Please try again.',
      )
    return {}
  })
  if (!response.ok)
    throw new ApiError(
      response.status,
      json.error ||
        (response.status === 413
          ? 'This manuscript exceeds the 12 MB save limit. Download a copy of your draft.'
          : 'The studio could not finish this request. Please try again.'),
    )
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The studio server is unavailable.')
  return json as T
}
export function download(
  name: string,
  content: BlobPart,
  type = 'text/plain;charset=utf-8',
) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please try again.'
