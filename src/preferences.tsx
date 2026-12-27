import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api, message } from './model'
import type { Edition } from './editions/types'
import './preferences.css'

export type StudioPrefs = {
  scrollbars: boolean
  collapse: boolean
  tracking: boolean
  pill: boolean
  detectPaste: boolean
  acrossChapters: boolean
  subtractRemoved: boolean
  hideShort: boolean
  autoPause: boolean
  autoEnd: boolean
  pauseAfter: number
  endAfter: number
  navigation: 'sidebar' | 'top' | 'tabs'
  designer: 'classic' | 'menu' | 'studio'
  tips: boolean
  chime: boolean
  promotions: boolean
  reminders: boolean
  reminderDay: string
  tourQueue: string[]
  tourDone: string[]
  follow: boolean
  dayTheme: string
  nightTheme: string
  effects: 'full' | 'subtle' | 'off'
  ink: boolean
  background: string
  position: string
  dim: number
  blur: number
}
export const defaults: StudioPrefs = {
  scrollbars: true,
  collapse: true,
  tracking: true,
  pill: true,
  detectPaste: true,
  acrossChapters: false,
  subtractRemoved: false,
  hideShort: true,
  autoPause: true,
  autoEnd: true,
  pauseAfter: 60,
  endAfter: 360,
  navigation: 'sidebar',
  designer: 'classic',
  tips: true,
  chime: false,
  promotions: true,
  reminders: true,
  reminderDay: '',
  tourQueue: [],
  tourDone: [],
  follow: false,
  dayTheme: 'parchment',
  nightTheme: 'dark',
  effects: 'full',
  ink: false,
  background: '',
  position: 'center',
  dim: 28,
  blur: 0,
}
type Patch = Partial<StudioPrefs> & { theme?: string; style?: string }
type Save = (patch: Patch) => Promise<Edition>
const Prefs = createContext(defaults)
const Change = createContext<(patch: Partial<StudioPrefs>) => void>(() => {})
const Persist = createContext<Save>(async () => {
  throw new Error('Open your studio to save preferences.')
})
const Preview = createContext<(patch?: Patch) => void>(() => {})
export const usePreferences = () => useContext(Prefs)
export function playUrgentChime() {
  // Browsers can block alerts before the first user gesture.
  void new Audio('/urgent.wav').play().catch(() => {})
}
export const useChangePreferences = () => useContext(Change)
export const useSavePreferences = () => useContext(Persist)
export const usePreview = () => useContext(Preview)

export const darkThemes = [
  'dark',
  'midnight',
  'mulled',
  'evergreen',
  'rosewood',
  'ember',
]
export function PreferenceProvider({
  edition,
  children,
  update,
  path,
}: {
  edition?: Edition
  children: ReactNode
  update: (edition: Edition) => void
  path: string
}) {
  const [draft, preview] = useState<Patch>()
  const [pending, setPending] = useState<Patch[]>([])
  const [error, report] = useState('')
  const queue = useRef(Promise.resolve())
  const latest = useRef(update)
  latest.current = update
  const save = useCallback<Save>((patch) => {
    report('')
    const request = queue.current.then(() =>
      api<Edition>('preferences', 'PUT', patch),
    )
    queue.current = request.then(
      (current) => latest.current(current),
      () => {},
    )
    return request
  }, [])
  const change = useCallback(
    (patch: Partial<StudioPrefs>) => {
      setPending((list) => [...list, patch])
      save(patch)
        .catch((e) => report(message(e)))
        .finally(() => setPending((list) => list.filter((p) => p !== patch)))
    },
    [save],
  )
  const prefs: StudioPrefs = Object.assign(
    {},
    defaults,
    edition?.preferences,
    ...pending,
  )
  const look = { ...prefs, ...draft }
  const [night, setNight] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    const mode = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setNight(mode.matches)
    mode.addEventListener('change', sync)
    return () => mode.removeEventListener('change', sync)
  }, [])
  const theme = look.follow
    ? night
      ? look.nightTheme
      : look.dayTheme
    : (draft?.theme ?? edition?.style.theme ?? 'parchment')
  const seasonal =
    ['evergreen', 'mulled', 'ember'].includes(theme) &&
    !/editor|moodboard|relationships|atlas|^\/designs\//.test(path)
  useLayoutEffect(() => {
    const el = document.documentElement
    el.dataset.editionTheme = theme
    el.dataset.darkLook = String(darkThemes.includes(theme))
    el.dataset.scrollbars = String(prefs.scrollbars)
    el.dataset.inkSpots = String(look.ink)
    if (look.background) {
      el.dataset.customPaper = 'true'
      el.style.setProperty('--custom-photo', 'url("' + look.background + '")')
      el.style.setProperty('--photo-position', look.position)
      el.style.setProperty('--photo-blur', look.blur + 'px')
      el.style.setProperty('--photo-dim', String(look.dim / 100))
    }
    return () => {
      for (const key of [
        'editionTheme',
        'darkLook',
        'scrollbars',
        'customPaper',
        'inkSpots',
      ])
        delete el.dataset[key]
      for (const key of [
        '--custom-photo',
        '--photo-position',
        '--photo-blur',
        '--photo-dim',
      ])
        el.style.removeProperty(key)
    }
  }, [
    theme,
    prefs.scrollbars,
    look.ink,
    look.background,
    look.position,
    look.dim,
    look.blur,
  ])
  return (
    <Prefs.Provider value={prefs}>
      <Change.Provider value={change}>
        <Persist.Provider value={save}>
          <Preview.Provider value={preview}>
            {children}
            {seasonal && look.effects !== 'off' && (
              <div className="season-dust" data-mode={look.effects} aria-hidden>
                {Array.from({ length: 16 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      left: ((i * 43) % 100) + '%',
                      animationDelay: -((i * 13) % 19) + 's',
                      animationDuration: 14 + (i % 8) + 's',
                    }}
                  >
                    {theme === 'ember' ? '✦' : '❄'}
                  </i>
                ))}
              </div>
            )}
            {error && (
              <button
                className="settings-failure"
                role="alert"
                onClick={() => report('')}
              >
                {error} ×
              </button>
            )}
          </Preview.Provider>
        </Persist.Provider>
      </Change.Provider>
    </Prefs.Provider>
  )
}
