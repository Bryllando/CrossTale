import { Component, useLayoutEffect, type ReactNode } from 'react'

const messages = {
  profile: 'Loading profile...',
  studio: 'Loading...',
  desk: 'Loading your desk...',
  library: 'Loading novels...',
  canvas: 'Loading canvas...',
}
type Phase = keyof typeof messages

// One cover survives the hand-off from HTML to React, authentication, data,
// a lazy route and its canvas. Only the current owner can dismiss it.
const cover = document.getElementById('studio-cover')!
const root = document.getElementById('root')!
const status = cover.querySelector<HTMLElement>('[role=status]')!
const ink = cover.querySelector<HTMLElement>('.cover-ink')!
const reload = cover.querySelector('a')!
const art = cover.querySelector('img')!
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const still = '/brand/swords.svg'
const loop = '/brand/CrosSTales-Loop.svg'
let owner: symbol | undefined
let exitTimer: number | undefined
let onReady: ((reveal: () => void) => void) | undefined

// "Loading" keeps hopping while only the words after it change.
function say(text: string) {
  status.textContent = text
  ink.dataset.tail = text.slice('Loading'.length)
}

// Keep the book in place through session lookup and any subsequent data or
// code loading. Only the last owner may reveal the finished workspace.
export function revealWhenReady(callback: NonNullable<typeof onReady>) {
  onReady = callback
  if (!reducedMotion.matches) art.src = loop
  root.inert = true
  cover.hidden = false
}

function finish() {
  if (owner) return
  cover.hidden = true
  cover.classList.remove('leaving', 'board-loader')
  document.documentElement.classList.remove('opening-studio')
  delete cover.dataset.phase
  root.inert = false
  if (art.getAttribute('src') !== still) art.src = still
  const current = root.querySelector('main')
  if (current && document.activeElement === document.body) {
    current.tabIndex = -1
    current.focus({ preventScroll: true })
  }
}

function leave() {
  if (onReady) {
    const reveal = onReady
    onReady = undefined
    reveal(finish)
    return
  }
  if (reducedMotion.matches || cover.hidden) return finish()
  cover.classList.add('leaving')
  exitTimer = window.setTimeout(finish, cover.classList.contains('board-loader') ? 300 : 160)
}

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    art.src = still
    if (cover.classList.contains('leaving')) finish()
  }
})
art.onerror = () => {
  if (art.getAttribute('src') !== still) art.src = still
}

// A public page or an unrecognized deep link can release the HTML fallback.
export function releaseBootCover() {
  if (!owner && !cover.hidden) finish()
}

export function useOpening(phase: Phase | null) {
  useLayoutEffect(() => {
    if (!phase) return
    const token = Symbol()
    owner = token
    window.clearTimeout(exitTimer)
    const fromBoot = !cover.hidden && !cover.dataset.phase

    function show() {
      if (cover.hidden && !reducedMotion.matches) art.src = loop
      cover.hidden = false
      cover.classList.remove('leaving')
      cover.classList.toggle('board-loader', phase === 'canvas')
      document.documentElement.classList.add('opening-studio')
      root.inert = true
      reload.hidden = true
    }
    // Avoid briefly showing an interstitial between two fast warm screens.
    const wait = cover.hidden && phase !== 'canvas'
    const reveal = wait ? window.setTimeout(show, 140) : undefined
    if (!wait) show()
    cover.dataset.phase = phase
    const describe = () => {
      say(messages[phase])
      cover.dataset.phase = phase
    }
    let label: number | undefined
    if (fromBoot && phase === 'profile') {
      cover.dataset.phase = 'boot'
      label = window.setTimeout(describe, 420)
    } else if (!wait && (phase === 'desk' || phase === 'library')) {
      // A fast response should not flash a second label during the exit.
      say(messages.studio)
      label = window.setTimeout(describe, 140)
    } else describe()
    const stalled = window.setTimeout(() => { reload.hidden = false }, 15000)
    return () => {
      window.clearTimeout(reveal)
      window.clearTimeout(label)
      window.clearTimeout(stalled)
      queueMicrotask(() => {
        if (owner !== token) return
        owner = undefined
        leave()
      })
    }
  }, [phase])
}

export function Opening({ phase = 'studio' }: { phase?: Phase }) {
  useOpening(phase)
  return null
}

// A rejected code split cannot be retried by remounting the same React.lazy.
export class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { releaseBootCover() }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="load-page" role="alert">
      <h1>Could not open this page</h1>
      <p>Check your connection, then reload to try again.</p>
      <button className="outline" onClick={() => location.reload()}>Try again</button>
      <a href="/novels">Return to library</a>
    </main>
  }
}
