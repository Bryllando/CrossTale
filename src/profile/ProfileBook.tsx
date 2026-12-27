import { memo, useRef, useState, type ComponentProps } from 'react'
import { Eye, Hand, LockKeyhole } from 'lucide-react'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { Avatar } from './shared'
import { Crest, draw } from './AuthorBook'
import './profile-book.css'

export type Part = 'pen' | 'handle' | 'about' | 'private' | 'who' | 'look'
export type Look = NonNullable<PrintAuthor['cover']>
export type Person = {
  name: string
  email: string
  gender: string
  photo: string
}

export const looks: [Look['design'], string, string][] = [
  ['classic', 'Classic', 'Gilt lines and your crest'],
  ['antique', 'Antique', 'Worn leather, gold corners'],
  ['scrapbook', 'Scrapbook', 'Kraft paper, tape and a photo'],
  ['celestial', 'Celestial', 'A sky charted from your name'],
  ['botanical', 'Botanical', 'Linen and pressed leaves'],
]
export const colors: Record<Look['color'], string> = {
  chestnut: '#6a3d25',
  oxblood: '#6b1f2a',
  forest: '#234a33',
  midnight: '#1f3157',
  plum: '#4d2b57',
  teal: '#17505a',
  charcoal: '#33302f',
  rose: '#8c3f52',
}
export const seenBy = {
  private: 'Only you can see this',
  friends: 'Shown to your friends',
  authors: 'Shown to all CrosSTales authors',
}
const angles: Record<Part, number> = {
  pen: 27,
  handle: 74,
  about: 157,
  private: 14,
  who: 38,
  look: 30,
}
const faces: Part[] = ['pen', 'handle', 'about']

// A sky that is always the same for the same name.
function Constellation({ name }: { name: string }) {
  const pick = draw(name)
  const stars = Array.from({ length: 7 }, (_, i) => [
    22 + i * 40 + pick(22),
    24 + pick(88),
  ])
  return (
    <svg viewBox="0 0 300 136" fill="none" stroke="currentColor">
      <circle cx="150" cy="68" r="52" fill="#ffffff12" strokeWidth="1" />
      <path
        d="M150 16a52 52 0 1 0 38 88a44 44 0 1 1-38-88Z"
        fill="currentColor"
        opacity=".88"
        stroke="none"
      />
      <path d={'M' + stars.join('L')} strokeWidth=".9" opacity=".7" />
      {stars.map(([x, y], i) => {
        const r = 4 + pick(5)
        return (
          <path
            key={i}
            className="bk-star"
            fill="currentColor"
            stroke="none"
            d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
          />
        )
      })}
    </svg>
  )
}
function Wreath({ name }: { name: string }) {
  const pick = draw(name)
  // Two laurel sprigs that grow from the foot and meet at the top.
  const leaves = Array.from({ length: 22 }, (_, i) => {
    const angle = ((i + 0.5) / 22) * 2 * Math.PI
    const [x, y] = [Math.sin(angle) * 56, Math.cos(angle) * 56]
    const side = angle < Math.PI ? 1 : -1
    const lean = angle + side * (Math.PI / 2 + (i % 2 ? 0.5 : -0.7))
    const size = 24 + pick(9)
    const [dx, dy] = [Math.sin(lean) * size, Math.cos(lean) * size]
    const at = (along: number, side: number) =>
      (x + dx * along - dy * side).toFixed(1) +
      ' ' +
      (y + dy * along + dx * side).toFixed(1)
    return `M${at(0, 0)}Q${at(0.5, 0.36)} ${at(1, 0)}Q${at(0.5, -0.36)} ${at(0, 0)}Z`
  }).join('')
  return (
    <svg viewBox="-92 -92 184 184" fill="none" stroke="currentColor">
      <circle r="56" strokeWidth="1.4" />
      <path d={leaves} fill="currentColor" stroke="none" opacity=".9" />
    </svg>
  )
}
const Waves = () => (
  <svg viewBox="0 0 300 136" fill="none" stroke="currentColor">
    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
      <path
        key={i}
        opacity=".6"
        d={`M0 ${20 + i * 14}C60 ${64 + i * 8} 90 ${-8 + i * 16} 150 ${26 + i * 13}S250 ${70 + i * 6} 300 ${14 + i * 15}`}
      />
    ))}
  </svg>
)
const Corner = () => (
  <svg viewBox="0 0 60 60" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M3 58V3h55M9 46V9h37M9 9c18 1 25 9 24 24M9 9c1 18 9 25 24 24" />
    <path
      d="M33 33c7-1 11 3 11 9-6 1-11-3-11-9Zm-20 7c5 3 6 8 3 13-5-3-6-8-3-13Zm27-27c3 5 8 6 13 3-3-5-8-6-13-3Z"
      fill="currentColor"
    />
    <circle cx="16" cy="16" r="3" fill="currentColor" />
  </svg>
)

/** The printed front, shared by the book and the small design previews. */
export const Front = memo(function Front({
  card,
  design,
}: {
  card: PrintAuthor
  design: Look['design']
}) {
  const name = card.penName.trim() || 'Your pen name'
  const crest = <Crest name={card.penName.trim()} />
  return (
    <>
      <i className="bk-trim">
        {design === 'antique' &&
          [0, 1, 2, 3].map((n) => <Corner key={n} />)}
      </i>
      <p className="bk-genres">
        {card.genres?.length ? card.genres.join(' and ') : 'Your genres'}
      </p>
      <div className="bk-art">
        {card.banner ? (
          <img src={card.banner} alt="" draggable={false} />
        ) : design === 'celestial' ? (
          <Constellation name={name} />
        ) : design === 'botanical' ? (
          <>
            <Wreath name={name} />
            {crest}
          </>
        ) : (
          <>
            {design === 'classic' && <Waves />}
            {crest}
          </>
        )}
      </div>
      <div className="bk-title">
        <p className="bk-pen" data-long={name.length > 24 ? 2 : name.length > 14 ? 1 : 0}>
          {name}
        </p>
        <p>{card.username ? '@' + card.username : 'No username yet'}</p>
      </div>
    </>
  )
})
const Barcode = memo(function Barcode({ handle }: { handle: string }) {
  const pick = draw(handle)
  let x = 0
  const bars = Array.from({ length: 44 }, () => {
    const width = 1 + pick(3)
    const bar = `M${x} 0h${width}v30h-${width}Z`
    x += width + 1 + pick(3)
    return bar
  }).join('')
  return (
    <svg viewBox={'0 0 ' + x + ' 30'} preserveAspectRatio="none">
      <path d={bars} />
    </svg>
  )
})

/** The one bound book that Profile Info and Author profile both show.
    Its children are the first page, under the cover. */
export function Volume({
  card,
  children,
  style,
  ...rest
}: { card: PrintAuthor } & ComponentProps<'div'>) {
  const design = card.cover?.design || 'classic'
  const visibility = card.visibility || 'private'
  const name = card.penName.trim() || 'Your pen name'
  const Seen = visibility === 'private' ? LockKeyhole : Eye
  const band = (
    <span className="bk-band">
      <Seen size={14} />
      {seenBy[visibility]}
    </span>
  )
  return (
    <div
      {...rest}
      className="bk-book"
      data-design={design}
      style={
        {
          '--cloth': colors[card.cover?.color || 'chestnut'],
          ...style,
        } as React.CSSProperties
      }
    >
      <div className="bk-face bk-back bk-cloth" aria-hidden="true">
        <i className="bk-trim" />
        <div className="bk-about">
          <Avatar photo={card.photo} name={card.penName} />
          <div>
            <strong>{name}</strong>
            {card.pronouns && <small>{card.pronouns}</small>}
          </div>
        </div>
        <p className="bk-bio">
          {card.bio || 'A few lines about you and what you love to write.'}
        </p>
        <div className="bk-code">
          <Barcode handle={card.username || 'crosstales'} />
          <small>{card.username ? '@' + card.username : 'CrosSTales'}</small>
        </div>
        {band}
      </div>
      <div className="bk-face bk-spine bk-cloth" aria-hidden="true">
        <strong>{name}</strong>
        <small>{card.username && '@' + card.username}</small>
        <span className="bk-band" />
      </div>
      <i className="bk-face bk-edge" />
      <i className="bk-face bk-top" />
      <i className="bk-face bk-foot" />
      <div className="bk-ribbons" aria-hidden="true">
        {card.genres?.map((genre) => (
          <span key={genre}>{genre}</span>
        ))}
      </div>
      <div className="bk-face bk-page">{children}</div>
      <div className="bk-face bk-front" aria-hidden="true">
        <div className="bk-cover bk-cloth">
          {/* A new design is pressed onto the cover. */}
          <div className="bk-print" key={design}>
            <Front card={card} design={design} />
          </div>
          {band}
        </div>
        <div className="bk-endpaper" />
      </div>
    </div>
  )
}

export default memo(function ProfileBook({
  card,
  person,
  part,
  turn,
}: {
  card: PrintAuthor
  person: Person
  part: Part
  turn: (part: Part) => void
}) {
  const book = useRef<HTMLDivElement>(null)
  // A quick flick can end before React has drawn the held state, so track it here too.
  const drag = useRef<{ x: number; from: number; angle: number; moved: boolean }>(
    undefined,
  )
  const [held, hold] = useState(false)
  // Keep any half-turned angle while choosing a design, so every side can be checked.
  const resting = useRef(angles[part])
  const last = useRef(part)
  if (last.current !== part) {
    last.current = part
    resting.current = angles[part]
  }
  function pose(angle: number) {
    book.current?.style.setProperty('--turn', angle + 'deg')
  }
  function release(cancelled: boolean) {
    const move = drag.current
    drag.current = undefined
    if (!move?.moved) return
    hold(false)
    if (cancelled) return pose(resting.current)
    if (part === 'look') {
      resting.current = move.angle
      return
    }
    const next = faces.reduce((a, b) =>
      Math.abs(angles[b] - move.angle) < Math.abs(angles[a] - move.angle) ? b : a,
    )
    pose(angles[next])
    resting.current = angles[next]
    turn(next)
  }
  return (
    <div
      className="bk-scene"
      role="group"
      tabIndex={0}
      aria-label="Your profile as a book. Turn it with the left and right arrow keys."
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
        if (!step) return
        e.preventDefault()
        const parts = Object.keys(angles) as Part[]
        turn(parts[(parts.indexOf(part) + step + parts.length) % parts.length])
      }}
      onPointerDown={(e) => {
        if (e.button > 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = {
          x: e.clientX,
          from: resting.current,
          angle: resting.current,
          moved: false,
        }
      }}
      onPointerMove={(e) => {
        const move = drag.current
        if (!move) return
        const distance = e.clientX - move.x
        if (!move.moved && Math.abs(distance) <= 4) return
        move.moved = true
        hold(true)
        move.angle = Math.max(-34, Math.min(196, move.from + distance * 0.55))
        pose(move.angle)
      }}
      onPointerUp={() => release(false)}
      onPointerCancel={() => release(true)}
    >
      <i className="bk-floor" />
      <Volume
        ref={book}
        card={card}
        aria-hidden="true"
        data-held={held}
        data-part={held && part === 'private' ? 'pen' : part}
        style={{ '--turn': resting.current + 'deg' } as React.CSSProperties}
      >
        <div className="bk-plate">
          <em>This book belongs to</em>
          <Avatar photo={person.photo} name={person.name} />
          <strong>{person.name || 'Your full name'}</strong>
          <span>{person.email}</span>
          {person.gender && <span>{person.gender}</span>}
          <b>
            <LockKeyhole size={13} /> Only you see this
          </b>
        </div>
      </Volume>
      <p className="bk-hint" aria-hidden="true">
        <Hand size={15} /> Drag to turn
      </p>
    </div>
  )
})
