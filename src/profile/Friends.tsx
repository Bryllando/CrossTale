import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, Search, ShieldCheck, X } from 'lucide-react'
import { api } from '../model'
import { Dialog } from '../shared'
import BookplateView, { type SharedPlate } from '../editions/BookplateView'
import { Avatar, Heading, Loading, useAction, type useResource } from './shared'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { near, seats, waiting } from './seats'
import './friends.css'

export type Friend = Pick<
  PrintAuthor,
  'username' | 'penName' | 'bio' | 'photo' | 'genres' | 'pronouns'
> & {
  bookplate?: SharedPlate
  state: 'friends' | 'incoming' | 'sent' | 'available' | 'closed' | 'blocked'
}
const actions = {
  available: [
    ['request', 'Send request'],
    ['block', 'Block'],
  ],
  incoming: [
    ['accept', 'Accept'],
    ['remove', 'Decline'],
    ['block', 'Block'],
  ],
  sent: [['remove', 'Cancel request']],
  friends: [
    ['remove', 'Remove friend'],
    ['block', 'Block'],
  ],
  closed: [['block', 'Block']],
  blocked: [['unblock', 'Unblock']],
}

/** A slightly unsteady circle, as if drawn by hand. */
const ring = (radius: number, start: number) =>
  'M' +
  Array.from({ length: 72 }, (_, i) => {
    const a = (i / 36) * Math.PI
    const r =
      radius * (1 + 0.008 * Math.sin(3 * a + start) + 0.005 * Math.sin(7 * a + 2 * start))
    return (500 + r * Math.cos(a)).toFixed(1) + ' ' + (500 + r * Math.sin(a)).toFixed(1)
  }).join('L') +
  'Z'
const rings = (
  <svg viewBox="0 0 1000 1000" aria-hidden="true">
    <path className="fr-far" d={ring(478, 1)} />
    <path className="fr-near" d={ring(near, 2)} pathLength="1" />
    <path className="fr-echo" d={ring(near + 4, 2.6)} />
    <path className="fr-middle" d={ring(96, 3)} />
  </svg>
)
const title = (c: Friend) =>
  c.penName || (c.username ? '@' + c.username : 'A hidden author')

function Person({ contact: c }: { contact: Friend }) {
  const more = [c.pronouns, ...(c.genres || [])].filter(Boolean).join(' · ')
  return (
    <div className="fr-person">
      <Avatar photo={c.photo} name={title(c)} />
      <div>
        <strong>{title(c)}</strong>
        <small>@{c.username}</small>
        {more && <small>{more}</small>}
      </div>
    </div>
  )
}

export default function Friends({
  card,
  contacts,
  edit,
}: {
  card: PrintAuthor
  contacts: ReturnType<typeof useResource<Friend[]>>
  edit: () => void
}) {
  const [name, set] = useState('')
  const [results, show] = useState<Friend[]>()
  const [query, look] = useState('')
  const [reading, view] = useState<Friend>()
  const [open, select] = useState<string>()
  const [aimed, aim] = useState(false)
  const { notice, busy, run } = useAction()
  const circle = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; over: boolean }>(
    undefined,
  )
  useEffect(() => {
    if (open) pop.current?.focus()
  }, [open])
  if (!contacts.data)
    return <Loading error={contacts.error} retry={contacts.reload} />

  const data = contacts.data
  const [friends, incoming, sent, blocked] = (
    ['friends', 'incoming', 'sent', 'blocked'] as const
  ).map((state) => data.filter((c) => c.state === state))
  const eligible = card.visibility === 'authors'
  const wanted = query.trim().toLowerCase().replace(/^@/, '')
  const matches = (c: Friend) =>
    [c.penName, c.username].some((v) => v?.toLowerCase().includes(wanted))
  const [places, outside] = [seats(friends.length), waiting(incoming.length)]
  const people = [
    ...incoming.map((c, i) => ({ c, at: outside[i] })),
    ...friends.map((c, i) => ({ c, at: places[i] })),
  ]
  const chosen = people.find(({ c }) => c.username === open)

  const act = (c: Friend, action: string) =>
    run(async () => {
      await api('account/friends', 'POST', { username: c.username, action })
      select(undefined)
      set('')
      show(undefined)
      // Seat a new friend at once, then load the rest of their card.
      if (action === 'accept')
        contacts.set(
          data.map((v) => (v === c ? { ...v, state: 'friends' as const } : v)),
        )
      contacts.reload()
    }, 'Connections updated.')
  function close() {
    select(undefined)
    opener.current?.focus()
  }
  const buttons = (c: Friend) => (
    <div className="pf-buttons">
      {c.bookplate && (
        <button className="pf-btn" onClick={() => view(c)}>
          View author
        </button>
      )}
      {actions[c.state].map(([action, label]) => (
        <button
          key={action}
          className="pf-btn"
          disabled={
            busy ||
            (!eligible && action === 'request') ||
            (!card.username && action === 'block')
          }
          onClick={() => act(c, action)}
        >
          {label}
        </button>
      ))}
      {c.state === 'closed' && <small>Requests closed</small>}
    </div>
  )
  const list = (all: Friend[]) => (
    <ul>
      {all.map((c) => (
        <li key={c.username}>
          <Person contact={c} />
          {buttons(c)}
        </li>
      ))}
    </ul>
  )
  function lift(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button > 0 || busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, moved: false, over: false }
  }
  function carry(e: React.PointerEvent<HTMLButtonElement>) {
    const move = drag.current
    if (!move || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const [dx, dy] = [e.clientX - move.x, e.clientY - move.y]
    if (!move.moved && Math.hypot(dx, dy) <= 6) return
    move.moved = true
    e.currentTarget.dataset.held = 'true'
    e.currentTarget.style.translate = dx + 'px ' + dy + 'px'
    const box = circle.current!.getBoundingClientRect()
    move.over =
      Math.hypot(
        e.clientX - box.left - box.width / 2,
        e.clientY - box.top - box.height / 2,
      ) <
      (box.width * near) / 1000
    aim(move.over)
  }
  async function drop(e: React.PointerEvent<HTMLButtonElement>, c?: Friend) {
    const face = e.currentTarget
    delete face.dataset.held
    aim(false)
    if (c && drag.current?.over) await act(c, 'accept')
    face.style.translate = ''
  }

  return (
    <div className="fr-page">
      <Heading title="Friends">
        Friends see your author card. Being friends never shares a novel: you
        choose each one yourself.
      </Heading>
      {reading?.bookplate && (
        <Dialog
          title={'@' + reading.username}
          close={() => view(undefined)}
          className="pf-reading"
        >
          <BookplateView
            data={reading}
            edition={{ plan: reading.bookplate.plan, style: reading.bookplate }}
          />
          <p>
            {[reading.pronouns, ...(reading.genres || [])]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p>{reading.bio}</p>
        </Dialog>
      )}
      {!eligible && (
        <div className="pf-card pf-person fr-private">
          <ShieldCheck />
          <div>
            <h3>Your author card is private to new writers</h3>
            <p>
              Choose “All CrosSTales authors” to send or receive new requests.
            </p>
          </div>
          <button className="pf-btn" onClick={edit}>
            Author profile
          </button>
        </div>
      )}
      <div className="fr-grid">
        <div className="fr-tools">
          <section className="pf-card">
            <h2>Find an author</h2>
            <p>Type their exact username.</p>
            <form
              className="pf-search"
              onSubmit={(e) => {
                e.preventDefault()
                run(async () =>
                  show(
                    await api<Friend[]>(
                      'account/friends?username=' +
                        encodeURIComponent(name.trim().replace(/^@/, '')),
                    ),
                  ),
                )
              }}
            >
              <input
                aria-label="Find an author"
                placeholder="@username"
                autoCapitalize="none"
                spellCheck={false}
                value={name}
                onChange={(e) => {
                  set(e.target.value)
                  show(undefined)
                }}
              />
              <button
                className="pf-cta"
                aria-label="Find author"
                disabled={!name.trim() || busy}
              >
                <Search />
                Find
              </button>
            </form>
            {results &&
              (results.length ? (
                list(results)
              ) : (
                <p role="status">
                  No matching author. Check their username and visibility.
                </p>
              ))}
            {notice}
          </section>
          <section className="pf-card">
            <h2>Find a friend</h2>
            <p role="status">
              {!friends.length
                ? 'Once you have friends, look for them here.'
                : wanted
                  ? friends.filter(matches).length + ' of ' + friends.length + ' friends match.'
                  : 'By pen name or username.'}
            </p>
            <div className="pf-search">
              <input
                type="search"
                aria-label="Find a friend"
                placeholder="Name"
                disabled={!friends.length}
                value={query}
                onChange={(e) => look(e.target.value)}
              />
            </div>
          </section>
        </div>
        <div
          ref={circle}
          className="fr-circle"
          data-aimed={aimed}
          data-names={places[0]?.size < 0.6 ? 'hover' : friends.length > 6 ? 'wide' : 'all'}
        >
          {rings}
          <p className="fr-label" data-waiting={incoming.length > 0}>
            <strong>Friend requests</strong>
            <span>
              {incoming.length
                ? 'Drag someone in, or press to choose.'
                : 'No requests right now.'}
            </span>
          </p>
          <p className="fr-label">
            <strong>
              Friends{friends.length > 0 && <b>{friends.length}</b>}
            </strong>
          </p>
          <span className="fr-you">
            <Avatar photo={card.photo} name={card.penName || 'You'} />
            You
          </span>
          {!friends.length && (
            <p className="fr-none">
              No friends yet. Find an author by their username above.
            </p>
          )}
          {people.map(({ c, at }) => (
            <button
              type="button"
              key={c.state + c.username}
              className="fr-dot"
              data-state={c.state}
              data-found={!!wanted && c.state === 'friends' ? matches(c) : undefined}
              aria-label={title(c) + (c.state === 'incoming' ? ', wants to be friends' : ', friend')}
              aria-expanded={open === c.username}
              style={{ '--x': at.x, '--y': at.y, '--size': at.size } as CSSProperties}
              onClick={(e) => {
                // The click that ends a drag doesn't open the card. The keyboard always does.
                if (e.detail && drag.current?.moved) return
                opener.current = e.currentTarget
                select(open === c.username ? undefined : c.username)
              }}
              {...(c.state === 'incoming' && {
                onPointerDown: lift,
                onPointerMove: carry,
                onPointerUp: (e) => drop(e, c),
                onPointerCancel: (e) => drop(e),
              })}
            >
              <Avatar photo={c.photo} name={title(c)} />
              <span>{title(c)}</span>
            </button>
          ))}
          {chosen && (
            <div
              ref={pop}
              className="fr-pop"
              role="group"
              aria-label={title(chosen.c)}
              tabIndex={-1}
              style={{
                left: `clamp(4px, ${50 + chosen.at.x}% - 144px, 100% - 292px)`,
                ...(chosen.at.y <= 6
                  ? { top: `calc(${50 + chosen.at.y}% + 58px)` }
                  : { bottom: `calc(${50 - chosen.at.y}% + 42px)` }),
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') close()
              }}
            >
              <button type="button" aria-label="Close" onClick={close}>
                <X size={17} />
              </button>
              <Person contact={chosen.c} />
              {chosen.c.bio && <p>{chosen.c.bio}</p>}
              {buttons(chosen.c)}
            </div>
          )}
        </div>
        <div className="fr-side">
          <section className="pf-card">
            <h2>Requests you sent</h2>
            {sent.length ? list(sent) : <p>You haven’t sent any requests.</p>}
          </section>
          <details className="pf-card" open={blocked.length > 0 || undefined}>
            <summary>
              <h2>
                Requests and blocks <ChevronDown />
              </h2>
              <p>Who can ask you, and who you blocked.</p>
            </summary>
            <p>
              {eligible && card.requests !== false
                ? 'Any author who knows your username can ask you.'
                : 'No one new can ask you right now.'}{' '}
              <button className="pf-link" onClick={edit}>
                Change this
              </button>
            </p>
            {blocked.length ? list(blocked) : <p>You haven’t blocked anyone.</p>}
          </details>
        </div>
      </div>
    </div>
  )
}
