import { useId, useRef, type Ref } from 'react'

// The paper is a strip of constant length bent into a circular arc. A
// slightly tighter radius at the bottom lets that corner lead the turn.
function paperShape(progress: number) {
  const angle = Math.PI * progress
  const lift = Math.sin(angle)
  const root = angle - 0.96 * lift
  const curvature = (v: number) =>
    lift * (1.72 + 0.48 * v + 0.12 * Math.sin(Math.PI * v))

  // u runs from spine to edge, v from top to bottom. Project the arc into
  // the spread with the same fixed spine and eye level as the book cover.
  function project(u: number, v: number) {
    const half = (curvature(v) * u) / 2
    const chord = half ? (u * Math.sin(half)) / half : u
    const x = chord * Math.cos(root + half)
    const z = chord * Math.sin(root + half)
    const scale = 1 / (1 - 0.15 * z)
    return { x: x * scale, y: 0.42 + (v - 0.42) * scale }
  }

  // Split the surface at the silhouette so the curling tip can cross in
  // front of the page without seams between strips or mirrored lettering.
  function silhouette(v: number) {
    return Math.max(
      0,
      Math.min(1, (Math.PI / 2 + 0.08 * lift - root) / (curvature(v) || 1e-6)),
    )
  }
  function face(reverse: boolean) {
    function point(s: number, v: number) {
      const fold = silhouette(v)
      const { x, y } = project(reverse ? fold + s * (1 - fold) : s * fold, v)
      return (500 * x).toFixed(2) + ',' + (630 * y).toFixed(2)
    }
    const outline = []
    for (let i = 0; i < 20; i++) outline.push(point(i / 20, 0))
    for (let i = 0; i < 10; i++) outline.push(point(1, i / 10))
    for (let i = 20; i > 0; i--) outline.push(point(i / 20, 1))
    for (let i = 10; i > 0; i--) outline.push(point(0, i / 10))
    return 'M' + outline.join('L') + 'Z'
  }
  return { front: face(false), reverse: face(true), lift, project, silhouette }
}

function paperRenderer(sheet: SVGSVGElement) {
  const front = sheet.querySelector('.sheet-front')!
  const back = sheet.querySelector('.sheet-reverse')!
  let previous = -1
  return (progress: number) => {
    if (progress === previous) return
    previous = progress
    const shape = paperShape(progress)
    front.setAttribute('d', shape.front)
    back.setAttribute('d', shape.reverse)
    sheet.style.setProperty('--lift', String(shape.lift))
    return shape
  }
}

export function animatePaper(sheet: SVGSVGElement, forward: boolean) {
  const render = paperRenderer(sheet)
  // One reversible clock drives both faces, the light and the cast shadow.
  const flip =
    sheet.getAnimations().find((a) => a.id === 'turn-sheet') ??
    sheet.animate([], {
      id: 'turn-sheet',
      duration: 620,
      easing: 'cubic-bezier(0.33, 0.13, 0.48, 0.92)',
      fill: 'both',
    })
  const returning = forward !== (sheet.dataset.from === 'right')
  const reversing = flip.playbackRate < 0
  if (returning !== reversing) flip.reverse()

  let frame: number
  function draw() {
    render(flip.effect!.getComputedTiming().progress ?? 0)
    frame = requestAnimationFrame(draw)
  }
  draw()
  return { flip, stop: () => cancelAnimationFrame(frame) }
}

const starts = [0.19, 0.28, 0.37, 0.46]

// Carry the live title, plate and captions on the last leaf. Project the
// outer corners to follow its width and lean, then land at identity.
function positionPrint(
  ink: HTMLElement,
  { project, silhouette }: ReturnType<typeof paperShape>,
) {
  const top = project(1, 0)
  const bottom = project(1, 1)
  const fold = project(silhouette(1), 1).x
  const width = Math.max(0, fold - top.x)
  const lean = (bottom.x - top.x) * 0.5 * (500 / 630)
  const height = (1 + bottom.y - top.y) / 2
  ink.style.setProperty('--ink-opacity', String(Math.min(1, width / 0.35)))
  ink.style.setProperty(
    '--ink-transform',
    `translate(${fold * 100}%, ${top.y * 50}%) matrix(${width},0,${lean},${height},0,0)`,
  )
}

export function OpeningPages({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div className="opening-stack" ref={ref} aria-hidden="true">
      {starts.map((start) => (
        <TurningPage key={start} forward className="opening-leaf" />
      ))}
    </div>
  )
}

// Follow the cover's clock, including its initial hold and any playback pause.
// A leaf goes behind the next one on the right and on top of it on the left.
export function fanPages(stack: HTMLDivElement, cover: Animation) {
  const ink = stack.parentElement?.querySelector<HTMLElement>('.book-sheet')
  const leaves = Array.from(stack.querySelectorAll('svg'), (sheet) => ({
    sheet,
    render: paperRenderer(sheet),
  }))
  const duration = 1 - starts[starts.length - 1]
  let frame: number
  let previous = -1
  function draw() {
    const time = cover.effect!.getComputedTiming().progress ?? 0
    if (time !== previous) {
      previous = time
      stack.style.zIndex = time < 0.3 ? '5' : '7'
      stack.style.setProperty('--depth', String(Math.max(0, 1 - time / 0.46)))
      leaves.forEach(({ sheet, render }, i) => {
        const t = Math.min(1, Math.max(0, (time - starts[i]) / duration))
        sheet.style.zIndex = String(leaves.length + (t < 0.5 ? -i : i))
        const shape = render(t * t * (3 - 2 * t))
        if (shape && ink && i === leaves.length - 1) positionPrint(ink, shape)
      })
    }
    frame = requestAnimationFrame(draw)
  }
  draw()
  return () => {
    cancelAnimationFrame(frame)
    ink?.style.removeProperty('--ink-opacity')
    ink?.style.removeProperty('--ink-transform')
  }
}

export function TurningPage({
  ref,
  forward,
  className = 'turning',
}: {
  ref?: Ref<SVGSVGElement>
  forward: boolean
  className?: string
}) {
  const id = useId()
  const from = useRef(forward ? 'right' : 'left')
  return (
    <svg
      ref={ref}
      className={className}
      data-from={from.current}
      viewBox="-500 0 1000 630"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#e5dbce" />
          <stop offset=".18" stopColor="#fbfaf8" />
          <stop offset=".47" stopColor="white" />
          <stop offset=".73" stopColor="#fffefd" />
          <stop className="paper-shade" offset="1" />
        </linearGradient>
        <linearGradient id={id + '-back'} className="paper-back">
          <stop stopColor="#f4efe8" />
          <stop offset=".17" stopColor="white" />
          <stop offset=".57" stopColor="white" />
          <stop offset=".88" stopColor="#f9f6f2" />
          <stop className="paper-shade" offset="1" />
        </linearGradient>
      </defs>
      <g className="paper-surface">
        <path className="sheet-front" fill={`url(#${id})`} />
        <path className="sheet-reverse" fill={`url(#${id}-back)`} />
      </g>
    </svg>
  )
}
