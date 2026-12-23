import { words, type Novel } from './model'

export type Activity = { typed: number; pasted: number; activeMs: number }

const empty = (): Activity => ({ typed: 0, pasted: 0, activeMs: 0 })

// Only real manuscript input events earn typing credit. Programmatic changes
// such as importing chapters, restoring versions and splitting scenes do not.
export class WritingActivity {
  pending = empty()
  private input = ''
  private previousTime?: number

  listen() {
    const capture = (event: Event) => {
      this.input =
        event instanceof InputEvent && event.target instanceof HTMLTextAreaElement &&
        event.target.matches('.manuscript') ? event.inputType : ''
    }
    const clear = () => { this.input = '' }
    const pause = () => { this.previousTime = undefined }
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
    const index = next.chapters.findIndex((chapter, i) => chapter.body !== before.chapters[i]?.body)
    const prior = before.chapters[index]
    if (!prior || prior.id !== next.chapters[index]?.id) return
    const added = Math.max(0, words(next.chapters[index].body) - words(prior.body))
    if (/^insertFrom(Paste|Drop|Yank)/.test(kind)) {
      this.pending.pasted += added
      return
    }
    if (!/^(insert(Text|CompositionText|LineBreak|Paragraph)|delete)/.test(kind)) return
    const now = performance.now()
    if (this.previousTime !== undefined) {
      const gap = now - this.previousTime
      if (gap < 60_000) this.pending.activeMs += Math.round(gap)
    }
    this.previousTime = now
    if (kind.startsWith('insert')) this.pending.typed += added
  }

  restore(draft?: Activity) {
    this.pending = draft || empty()
    this.previousTime = undefined
  }

  saved(batch: Activity) {
    // Input may have continued while the request was in flight.
    this.pending.typed -= batch.typed
    this.pending.pasted -= batch.pasted
    this.pending.activeMs -= batch.activeMs
  }
}
