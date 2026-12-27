import { memo, type ReactNode } from 'react'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { Volume } from './ProfileBook'
import './author-book.css'

export type Cover = 'open' | 'ajar' | 'closed'

export function draw(name: string) {
  let seed = 2166136261
  for (const c of name.toLowerCase())
    seed = Math.imul(seed ^ c.codePointAt(0)!, 16777619)
  return (range: number) => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) | 0
    return ((seed ^ (seed >>> 13)) >>> 0) % range
  }
}

// The letters of a pen name choose the petals, so each name has its own crest
// and always draws the same one.
export const Crest = memo(function Crest({ name }: { name: string }) {
  const pick = draw(name)
  const points = 5 + pick(5)
  // Each ring is one path, which keeps typing a name cheap to redraw.
  const rings = [45, 34, 22].map((r) => {
    const w = 4 + pick(8)
    const turn = pick(2) / 2
    const shape = pick(3)
    return Array.from({ length: points }, (_, i) => {
      const angle = ((i + turn) * 2 * Math.PI) / points
      const at = (x: number, y: number) =>
        (x * Math.cos(angle) - y * Math.sin(angle)).toFixed(1) +
        ' ' +
        (x * Math.sin(angle) + y * Math.cos(angle)).toFixed(1)
      const tip = at(0, -r)
      if (shape === 0)
        return `M0 0Q${at(w, -r * 0.55)} ${tip} ${at(-w, -r * 0.55)} 0 0Z`
      if (shape === 1)
        return `M0 0L${at(w * 0.7, -r * 0.68)} ${tip} ${at(-w * 0.7, -r * 0.68)}Z`
      return `M0 0C${at(w * 1.8, -r / 2)} ${at(w, -r)} ${tip} ${at(-w, -r)} ${at(-w * 1.8, -r / 2)} 0 0Z`
    }).join('')
  })
  return (
    <svg
      className="crest"
      viewBox="-60 -60 120 120"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle r="57" />
      <circle r="51.5" strokeDasharray={1 + pick(5) + ' ' + (2 + pick(4))} />
      {rings.map((d, i) => (
        <path key={i} d={d} />
      ))}
      <circle r={3 + pick(4)} fill="currentColor" />
    </svg>
  )
})

export default memo(function AuthorBook({
  card,
  cover,
  sealed,
  fresh,
  children,
}: {
  card: PrintAuthor
  cover: Cover
  sealed: boolean
  fresh: boolean
  children: ReactNode
}) {
  const name = card.penName.trim()
  return (
    <div className="author-book" data-cover={cover} data-fresh={fresh}>
      <i className="bk-floor" />
      <Volume card={card}>
        <section
          className="ab-flap"
          aria-label="Author card preview"
          inert={cover !== 'open'}
        >
          {children}
          <strong>
            @{card.username || 'username'}
            {card.pronouns && ' · ' + card.pronouns}
          </strong>
          {card.bio ? (
            <p tabIndex={0}>{card.bio}</p>
          ) : (
            <p className="ab-pencil">What do you love to write?</p>
          )}
          <footer aria-hidden="true">
            <span className="ab-signature">
              {[...name].map((letter, i) => (
                <span key={i + letter}>{letter}</span>
              ))}
            </span>
            <span className="ed-wax">
              {sealed && (
                <span className="ed-seal">
                  <Crest name={name} />
                </span>
              )}
            </span>
          </footer>
        </section>
      </Volume>
    </div>
  )
})
