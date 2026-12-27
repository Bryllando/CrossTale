import { words, type Novel } from './model'
import type { StudioPrefs } from './preferences'

export type Activity = {
  typed: number
  pasted: number
  activeMs: number
  removed: number
  /** When the session these edits belong to began. */
  session?: number
}

const empty = (): Activity => ({ typed: 0, pasted: 0, activeMs: 0, removed: 0 })

type Session = {
  start: number
  last: number
  elapsed: number
  counted: number
  removed: number
  paused: boolean
}

// A short, tab-local list for this novel. It never includes manuscript text.
export class SessionClock {
  current?: Session
  recent: Session[] = []
  private nextChapter?: string
  private key: string

  constructor(
    id: string,
    chapter: string,
    public prefs: StudioPrefs,
  ) {
    this.key = 'crosstales:sessions:' + id
    try {
      const stored = JSON.parse(sessionStorage.getItem(this.key) || '{}')
      if (Array.isArray(stored.recent)) this.recent = stored.recent
      if (stored.next === chapter && prefs.acrossChapters && prefs.tracking) {
        this.current = stored.session
        this.expire()
      }
      this.store()
    } catch {
      /* Tab storage is optional. */
    }
  }

  private store() {
    try {
      sessionStorage.setItem(
        this.key,
        JSON.stringify({
          recent: this.recent,
          next: this.nextChapter,
          session: this.nextChapter ? this.current : undefined,
        }),
      )
    } catch {
      /* The current session still works in memory. */
    }
  }

  switchTo(chapter: string) {
    if (this.prefs.acrossChapters) this.nextChapter = chapter
  }

  leave = () => {
    if (this.nextChapter) this.store()
    else this.finish()
  }

  get pauseMs() {
    return this.prefs.autoPause ? this.prefs.pauseAfter * 1000 : Infinity
  }

  get idle() {
    const s = this.current
    return !!s && (s.paused || Date.now() - s.last >= this.pauseMs)
  }

  duration(now = Date.now()) {
    const s = this.current
    if (!s) return 0
    return (
      s.elapsed +
      (s.paused ? 0 : Math.min(this.pauseMs, Math.max(0, now - s.last)))
    )
  }

  expire(now = Date.now()) {
    const s = this.current
    if (!s || !this.prefs.autoEnd) return
    const limit = s.last + this.prefs.endAfter * 1000
    if (now >= limit) this.finish(limit)
  }

  finish(now = Date.now()) {
    if (!this.current) return
    this.recent = [
      { ...this.current, elapsed: this.duration(now) },
      ...this.recent,
    ].slice(0, 20)
    this.current = undefined
    this.store()
  }

  resume(now = Date.now()) {
    this.expire(now)
    if (!this.current) {
      this.current = {
        start: now,
        last: now,
        elapsed: 0,
        counted: 0,
        removed: 0,
        paused: false,
      }
    } else {
      this.current.elapsed = this.duration(now)
      this.current.paused = false
      this.current.last = now
    }
  }

  pause() {
    if (!this.current) return
    this.current.elapsed = this.duration()
    this.current.paused = true
    this.current.last = Date.now()
  }

  edit(typed: number, pasted: number, removed: number) {
    this.expire()
    if (!this.prefs.tracking || this.current?.paused) return false
    this.resume()
    const s = this.current!
    s.counted += typed + (this.prefs.detectPaste ? 0 : pasted)
    s.removed += removed
    return true
  }
}

// Only real manuscript input events earn typing credit. Programmatic changes
// such as importing chapters, restoring versions and splitting scenes do not.
export class WritingActivity {
  pending = empty()
  session?: SessionClock
  private input = ''
  private previousTime?: number

  listen() {
    const capture = (event: Event) => {
      this.input =
        event instanceof InputEvent &&
        event.target instanceof HTMLTextAreaElement &&
        event.target.matches('.manuscript')
          ? event.inputType
          : ''
    }
    const clear = () => {
      this.input = ''
    }
    const pause = () => {
      this.previousTime = undefined
    }
    document.addEventListener('input', capture, true)
    document.addEventListener('input', clear)
    document.addEventListener('visibilitychange', pause)
    window.addEventListener('blur', pause)
    return () => {
      document.removeEventListener('input', capture, true)
      document.removeEventListener('input', clear)
      document.removeEventListener('visibilitychange', pause)
      window.removeEventListener('blur', pause)
    }
  }

  edit(before: Novel | undefined, next: Novel) {
    const kind = this.input
    this.input = ''
    if (!before || !kind) return
    const index = next.chapters.findIndex(
      (chapter, i) => chapter.body !== before.chapters[i]?.body,
    )
    const prior = before.chapters[index]
    if (!prior || prior.id !== next.chapters[index]?.id) return
    const paste = /^insertFrom(Paste|Drop|Yank)/.test(kind)
    if (
      !paste &&
      !/^(insert(Text|CompositionText|LineBreak|Paragraph)|delete)/.test(kind)
    )
      return
    const delta = words(next.chapters[index].body) - words(prior.body)
    const added = Math.max(0, delta)
    const removed = Math.max(0, -delta)
    const typed = !paste && kind.startsWith('insert') ? added : 0
    const pasted = paste ? added : 0
    if (this.session && !this.session.edit(typed, pasted, removed)) {
      this.previousTime = undefined
      return
    }
    this.pending.session = this.session?.current?.start
    this.pending.pasted += pasted
    this.pending.typed += typed
    this.pending.removed += removed
    const now = performance.now()
    if (this.previousTime !== undefined) {
      const gap = now - this.previousTime
      const prefs = this.session?.prefs
      const limit = Math.min(
        this.session?.pauseMs ?? 60_000,
        prefs?.autoEnd ? prefs.endAfter * 1000 : Infinity,
      )
      if (gap < limit) this.pending.activeMs += Math.round(gap)
    }
    this.previousTime = now
  }

  breakInterval() {
    this.previousTime = undefined
  }

  restore(draft?: Activity) {
    this.pending = { ...empty(), ...draft }
    this.previousTime = undefined
  }

  saved(batch: Activity) {
    // Input may have continued while the request was in flight.
    this.pending.typed -= batch.typed
    this.pending.pasted -= batch.pasted
    this.pending.removed -= batch.removed
    this.pending.activeMs -= batch.activeMs
  }
}
