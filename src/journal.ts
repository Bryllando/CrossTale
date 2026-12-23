import { flushSync } from 'react-dom'
import { revealWhenReady } from './opening'

const root = document.documentElement
const motion = matchMedia('(prefers-reduced-motion: reduce)')

// The camera and the paper use the same measured spread. On a phone the
// spine starts at the left edge of a single page and moves to the center.
export function frameJournal(pages: HTMLElement) {
  const compact = matchMedia('(max-width: 1023.98px)').matches
  const box = pages.getBoundingClientRect()
  const jacket = pages.querySelector<HTMLElement>('.book-jacket')
  const pageWidth =
    jacket?.offsetWidth ?? Math.min(pages.clientWidth * 0.9, innerHeight * 0.52)
  const width = compact ? pageWidth * 2 : pages.offsetWidth
  const height = compact
    ? (jacket?.offsetHeight ?? (pageWidth * 1402) / 1122)
    : pages.offsetHeight
  const scale = Math.min(
    compact || jacket ? 0.86 : 1,
    (innerWidth * 0.87) / width,
    (innerHeight * 0.82) / height,
  )
  if (root.dataset.journey) {
    root.style.setProperty('--spread-width', `${width * scale}px`)
    root.style.setProperty('--spread-height', `${height * scale}px`)
  }
  if (!jacket) return
  const x = compact ? width * scale / 4 : 0
  const y = innerHeight / 2 - box.top - box.height / 2
  pages.style.setProperty('--spread', `translate(${x}px, ${y}px) scale(${scale})`)
  return () => pages.style.removeProperty('--spread')
}

function clearFrame() {
  delete root.dataset.journey
  root.style.removeProperty('--spread-width')
  root.style.removeProperty('--spread-height')
}

// The old workspace is a browser snapshot on exit. On entry, use only the
// new workspace, after the real destination has finished loading.
function zoom(direction: 'enter' | 'exit', change: () => void) {
  if (!document.startViewTransition || motion.matches) {
    change()
    clearFrame()
    return
  }
  const transition = document.startViewTransition(() => {
    root.dataset.journey = direction
    flushSync(change)
  })
  const skip = () => transition.skipTransition()
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') skip()
  }
  motion.addEventListener('change', skip)
  window.addEventListener('keydown', escape)
  window.addEventListener('popstate', skip)
  window.addEventListener('click', skip, { once: true })
  void transition.finished.finally(() => {
    motion.removeEventListener('change', skip)
    window.removeEventListener('keydown', escape)
    window.removeEventListener('popstate', skip)
    window.removeEventListener('click', skip)
    if (root.dataset.journey === direction) clearFrame()
  })
}

export function enterJournal() {
  const pages = document.querySelector<HTMLElement>('.book-pages')
  if (!pages || !document.startViewTransition || motion.matches) return
  root.dataset.journey = 'loading'
  frameJournal(pages)
  revealWhenReady((reveal) => {
    if (document.querySelector('.book-stage, .load-page, main[role="alert"]')) {
      clearFrame()
      reveal()
    } else zoom('enter', reveal)
  })
}

export function leaveJournal(change: () => void) {
  zoom('exit', change)
}
