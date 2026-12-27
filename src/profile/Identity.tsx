import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Camera,
  PenLine,
  UsersRound,
  Eye,
} from 'lucide-react'
import { api } from '../model'
import { readCover } from '../libraryFiles'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { Avatar, Heading, Toggle, useAction } from './shared'
import AuthorBook, { type Cover } from './AuthorBook'

export function Portrait({
  photo,
  name,
  label,
  change,
}: {
  photo: string
  name: string
  label: string
  change: (s: string) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const { busy, run, notice } = useAction()
  return (
    <div className="pf-portrait">
      <div>
        <Avatar photo={photo} name={name} />
        <input
          ref={file}
          type="file"
          hidden
          accept="image/jpeg,image/webp,image/png"
          aria-label={label}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) run(async () => change(await readCover(f)))
          }}
        />
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          <Camera size={16} />
        </button>
      </div>
      {photo && (
        <button type="button" className="pf-link" onClick={() => change('')}>
          Remove
        </button>
      )}
      {notice}
    </div>
  )
}

export const visibility = {
  private: 'Only me',
  friends: 'Friends only',
  authors: 'All CrosSTales authors',
}
export const genres = [
  'Fantasy',
  'Science fiction',
  'Romance',
  'Mystery',
  'Thriller',
  'Horror',
  'Adventure',
  'Historical',
  'Literary',
  'Young adult',
  'Poetry',
  'Nonfiction',
  'Other',
]
const covers: Record<keyof typeof visibility, Cover> = {
  private: 'closed',
  friends: 'ajar',
  authors: 'open',
}
const readers = {
  private: 'Only you can open this card',
  friends: 'Friends can open this card',
  authors: 'Every CrosSTales author can open this card',
}
/** Checks a username while it is typed. Saving checks it again. */
export function useHandle(handle: string, mine?: string) {
  const [checked, check] = useState<{ name: string; free: boolean }>()
  const valid = /^[a-zA-Z0-9_]{3,30}$/.test(handle)
  useEffect(() => {
    if (!valid || handle === mine) return
    const timer = window.setTimeout(() => {
      api<{ free: boolean }>('account/username?name=' + handle)
        .then(({ free }) => check({ name: handle, free }))
        .catch(() => {})
    }, 350)
    return () => clearTimeout(timer)
  }, [handle, valid, mine])
  return { valid, free: checked?.name === handle ? checked.free : undefined }
}
export function AuthorProfile({
  initial,
  save,
  preview,
  friends,
  design,
}: {
  initial: PrintAuthor
  save: (p: PrintAuthor) => void
  preview: (p: PrintAuthor) => ReactNode
  friends: () => void
  design: () => void
}) {
  const [draft, set] = useState(initial)
  // The form answers each key first, and the book follows.
  const shown = useDeferredValue(draft)
  const penName = shown.penName.trim() || 'Your pen name'
  const { photo } = shown
  const plate = useMemo(
    () => preview({ ...initial, penName, photo }),
    [preview, initial, penName, photo],
  )
  const [cover, turn] = useState<Cover>('closed')
  const [placed, place] = useState(false)
  const [stamped, stamp] = useState(false)
  const { run, busy, notice } = useAction()
  const audience = draft.visibility || 'private'
  const chosen = draft.genres || []
  const changed = JSON.stringify(draft) !== JSON.stringify(initial)
  const handle = draft.username || ''
  const { valid, free } = useHandle(handle, initial.username)
  const ready = valid && free !== false && !!draft.penName.trim()
  function change(patch: Partial<PrintAuthor>) {
    stamp(false)
    set((prev) => ({ ...prev, ...patch }))
  }
  function pose(next: Cover) {
    stamp(false)
    turn(next)
  }
  // Paint the form before building the book, then open the cover.
  useEffect(() => {
    const arrive = window.setTimeout(() => place(true), 60)
    const open = window.setTimeout(() => turn('open'), 420)
    return () => {
      clearTimeout(arrive)
      clearTimeout(open)
    }
  }, [])
  return (
    <>
      <Heading
        title="Author profile"
        action={
          initial.username && (
            <button className="pf-btn" onClick={friends}>
              <UsersRound />
              Friends
            </button>
          )
        }
      >
        Write the flap of your own book. Your pen name and portrait also appear
        in Book Designer.
      </Heading>
      <form
        className="author-desk"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready || !changed) return
          run(async () => {
            const next = await api<PrintAuthor>('studio/author', 'PUT', {
              ...draft,
              penName: draft.penName.trim(),
              username: handle,
              visibility: audience,
            })
            save(next)
            set(next)
            stamp(true)
            turn(covers[audience])
          }, 'Author profile saved.')
        }}
      >
        <div className="author-spread">
          <div className="author-stage">
            <p>
              <Eye size={17} /> {readers[audience]}
            </p>
            {placed ? (
              <AuthorBook
                card={shown}
                cover={cover}
                sealed={!changed && !!initial.username}
                fresh={stamped}
              >
                {plate}
              </AuthorBook>
            ) : (
              <div className="author-book" />
            )}
            <button
              type="button"
              className="pf-link"
              onClick={() => pose(cover === 'open' ? 'closed' : 'open')}
            >
              {cover === 'open' ? 'See the cover' : 'Open the book'}
            </button>
            <button type="button" className="pf-link" onClick={design}>
              Change the cover design
            </button>
          </div>
          <div className="pf-stack">
            <div className="pf-card" onFocus={() => cover !== 'open' && pose('open')}>
              <div className="pf-person">
                <Portrait
                  photo={draft.photo}
                  name={draft.penName}
                  label="Change author portrait"
                  change={(photo) => change({ photo })}
                />
                <div>
                  <h2>Your byline</h2>
                  <p>
                    Use a pen name if you want to keep your real name private.
                    It also draws the crest on your cover.
                  </p>
                </div>
              </div>
              <div className="pf-fields">
                <label>
                  Pen name
                  <input
                    required
                    maxLength={40}
                    value={draft.penName}
                    placeholder="Your name on the cover"
                    onChange={(e) => change({ penName: e.target.value })}
                  />
                </label>
                <label>
                  Username
                  <input
                    required
                    pattern="[A-Za-z0-9_]{3,30}"
                    maxLength={30}
                    placeholder="e.g. wandering_quill"
                    value={handle}
                    onChange={(e) => change({ username: e.target.value })}
                  />
                  <small className="author-handle" role="status" data-free={free}>
                    {free === undefined
                      ? '3–30 letters, numbers or underscores'
                      : free
                        ? '✓ @' + handle + ' is free'
                        : '@' + handle + ' is taken. Try another.'}
                  </small>
                </label>
                <label>
                  Pronouns <em>Optional</em>
                  <input
                    maxLength={40}
                    placeholder="e.g. she/her"
                    value={draft.pronouns || ''}
                    onChange={(e) => change({ pronouns: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Bio <em>{draft.bio.length}/500</em>
                <textarea
                  rows={3}
                  value={draft.bio}
                  maxLength={500}
                  placeholder="What do you love to write?"
                  onChange={(e) => change({ bio: e.target.value })}
                />
              </label>
              <fieldset>
                <legend>
                  Genres <em>Choose up to two ribbons</em>
                </legend>
                <div className="pf-pills">
                  {genres.map((g) => (
                    <button
                      type="button"
                      key={g}
                      disabled={chosen.length >= 2 && !chosen.includes(g)}
                      aria-pressed={chosen.includes(g)}
                      onClick={() =>
                        change({
                          genres: chosen.includes(g)
                            ? chosen.filter((v) => v !== g)
                            : [...chosen, g],
                        })
                      }
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
            <div className="pf-card">
              <h2>Who can open your card?</h2>
              <p>
                Sharing your card never shares manuscripts, email or private
                account details.
              </p>
              <div className="pf-pills">
                {(Object.keys(visibility) as (keyof typeof visibility)[]).map(
                  (v) => (
                    <button
                      type="button"
                      key={v}
                      aria-pressed={audience === v}
                      onClick={() => {
                        change({ visibility: v })
                        turn(covers[v])
                      }}
                    >
                      {visibility[v]}
                    </button>
                  ),
                )}
              </div>
              {audience === 'authors' ? (
                <Toggle
                  label="Allow friend requests"
                  description="Authors can find you by exact username."
                  checked={draft.requests !== false}
                  change={(requests) => change({ requests })}
                />
              ) : (
                <p>
                  Your username stays visible to existing connections. New
                  authors can’t find you in search.
                </p>
              )}
            </div>
            <div className="pf-actions">
              <button className="pf-cta" disabled={!ready || busy || !changed}>
                <PenLine /> {busy ? 'Saving…' : 'Save author profile'}
              </button>
              {notice ||
                (!ready && free !== false && (
                  <small>
                    Add a pen name and a username to seal your card.
                  </small>
                ))}
            </div>
          </div>
        </div>
      </form>
    </>
  )
}
