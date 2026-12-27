import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Check, Eye, LockKeyhole, UsersRound } from 'lucide-react'
import { api, type Author } from '../model'
import { readCover } from '../libraryFiles'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { arrows, Heading, Toggle, useAction, type Account } from './shared'
import { genres, Portrait, useHandle, visibility } from './Identity'
import ProfileBook, {
  colors,
  Front,
  looks,
  seenBy,
  type Look,
  type Part,
} from './ProfileBook'

const parts: [Part, string, string, string, string][] = [
  ['pen', 'Pen name', 'Front cover', 'Pen name and genres', 'What readers and authors know you by.'],
  ['handle', 'Username', 'Spine', 'Your username', 'Your address on CrosSTales. Other authors find you by it.'],
  ['about', 'About you', 'Back cover', 'About you', 'The words on the back cover.'],
  ['private', 'Private details', 'Inside the cover', 'Private: only you', 'CrosSTales never shows these to other authors.'],
  ['who', 'Who sees it', 'Paper band', 'Who sees your profile', 'Nothing shows until you choose to show it.'],
  ['look', 'Cover design', 'The whole book', 'Design your book', 'Pick a style and a cloth colour. Drag the book to see every side.'],
]
const fill = (card: PrintAuthor) => ({
  ...card,
  username: card.username || '',
  pronouns: card.pronouns || '',
  banner: card.banner || '',
  genres: card.genres || [],
  visibility: card.visibility || ('private' as const),
  requests: card.requests !== false,
  cover: card.cover || { design: 'classic', color: 'chestnut' } satisfies Look,
})
const labels = {
  penName: 'pen name',
  genres: 'genres',
  banner: 'banner',
  username: 'username',
  bio: 'bio',
  pronouns: 'pronouns',
  photo: 'author portrait',
  visibility: 'who sees it',
  requests: 'friend requests',
  cover: 'cover design',
}
const privateLabels = {
  name: 'full name',
  gender: 'gender',
  photo: 'account picture',
}
function changes<T extends object>(names: Record<string, string>, a: T, b: T) {
  return Object.keys(names)
    .filter((k) => JSON.stringify(a[k as keyof T]) !== JSON.stringify(b[k as keyof T]))
    .map((k) => names[k])
}
export default function ProfileInfo({
  author,
  account,
  saveAccount,
  card,
  saveCard,
  edit,
  first,
}: {
  author: Author
  account: Account
  saveAccount: (a: Account) => void
  card: PrintAuthor
  saveCard: (p: PrintAuthor) => void
  edit: () => void
  first: Part
}) {
  const saved = useMemo(() => fill(card), [card])
  const [draft, set] = useState(saved)
  const [person, setPerson] = useState(account)
  const [part, turn] = useState(first)
  const { run, busy, notice, failed } = useAction()
  const banner = useRef<HTMLInputElement>(null)
  const reading = useAction()
  // Typing answers first, and the book follows.
  const shown = useDeferredValue(draft)
  const owner = useDeferredValue(person)
  const sheet = useMemo(
    () => ({
      name: owner.name,
      gender: owner.gender,
      photo: owner.photo,
      email: author.email,
    }),
    [owner.name, owner.gender, owner.photo, author.email],
  )
  const { valid, free } = useHandle(draft.username, card.username)
  const cardChanges = changes(labels, draft, saved)
  const ownChanges = changes(privateLabels, person, account)
  const unsaved = [...cardChanges, ...ownChanges]
  const change = (patch: Partial<typeof draft>) =>
    set((prev) => ({ ...prev, ...patch }))
  useEffect(() => {
    if (!unsaved.length) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved.length])

  function save() {
    // Turn to the side that needs attention instead of failing silently.
    const problem: [Part, string] | false =
      draft.username && (!valid || free === false)
        ? ['handle', free === false ? 'That username is taken. Choose another.' : 'Usernames need 3–30 letters, numbers or underscores.']
        : draft.username && !draft.penName.trim()
          ? ['pen', 'Add a pen name to go with your username.']
          : !person.name.trim() && ['private', 'Add your full name.']
    if (problem) turn(problem[0])
    run(async () => {
      if (problem) throw new Error(problem[1])
      if (cardChanges.length) {
        const next = await api<PrintAuthor>('studio/author', 'PUT', {
          ...draft,
          penName: draft.penName.trim(),
        })
        saveCard(next)
        set(fill(next))
      }
      if (ownChanges.length) {
        const { name, gender, photo, revision } = person
        const next = await api<Account>('account', 'PUT', { name, gender, photo, revision })
        saveAccount(next)
        setPerson(next)
      }
    }, 'Profile saved.')
  }

  const audience = draft.visibility
  const Seen = { private: LockKeyhole, friends: UsersRound, authors: Eye }[audience]
  const panels: Record<Part, () => ReactNode> = {
    pen: () => (
      <>
        <div>
          <label>
            Pen name
            <input
              maxLength={40}
              aria-describedby="pen-help"
              value={draft.penName}
              onChange={(e) => change({ penName: e.target.value })}
            />
          </label>
          <p id="pen-help">
            Shown on your author card and used as the byline on new books. It
            also draws the crest on your cover.
          </p>
        </div>
        <fieldset>
          <legend>
            Genres <em>Pick up to 2</em>
          </legend>
          <div className="pf-pills">
            {[...new Set([...genres, ...saved.genres])].map((g) => {
              const on = draft.genres.includes(g)
              return (
                <button
                  type="button"
                  key={g}
                  disabled={draft.genres.length >= 2 && !on}
                  aria-pressed={on}
                  onClick={() =>
                    change({
                      genres: on
                        ? draft.genres.filter((v) => v !== g)
                        : [...draft.genres, g],
                    })
                  }
                >
                  <Check size={14} />
                  {g}
                </button>
              )
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend>Banner</legend>
          <div className="bk-banner">
            <span>
              {draft.banner ? <img src={draft.banner} alt="Your banner" /> : 'No banner'}
            </span>
            <input
              ref={banner}
              type="file"
              hidden
              accept="image/jpeg,image/webp,image/png"
              aria-label="Banner image"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file)
                  reading.run(async () => change({ banner: await readCover(file) }))
              }}
            />
            <button
              type="button"
              className="pf-btn"
              disabled={reading.busy}
              onClick={() => banner.current?.click()}
            >
              {draft.banner ? 'Change banner' : 'Add a banner'}
            </button>
            {draft.banner && (
              <button
                type="button"
                className="pf-link"
                onClick={() => change({ banner: '' })}
              >
                Remove banner
              </button>
            )}
            {reading.notice}
          </div>
        </fieldset>
      </>
    ),
    handle: () => (
      <div>
        <label>
          Username
          <input
            maxLength={30}
            placeholder="e.g. wandering_quill"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="handle-help"
            value={draft.username}
            onChange={(e) => change({ username: e.target.value })}
          />
        </label>
        <p
          id="handle-help"
          className="author-handle"
          role="status"
          data-free={free}
        >
          {free === undefined
            ? '3–30 letters, numbers or underscores. You need one to add friends.'
            : free
              ? '✓ @' + draft.username + ' is free'
              : '@' + draft.username + ' is taken. Try another.'}
        </p>
      </div>
    ),
    about: () => (
      <>
        <label>
          Short bio <em>{draft.bio.length}/500</em>
          <textarea
            rows={5}
            maxLength={500}
            placeholder="A few lines about you and what you love to write."
            value={draft.bio}
            onChange={(e) => change({ bio: e.target.value })}
          />
        </label>
        <label>
          Pronouns <em>Optional</em>
          <input
            maxLength={40}
            placeholder="e.g. she/her"
            value={draft.pronouns}
            onChange={(e) => change({ pronouns: e.target.value })}
          />
        </label>
        <div className="pf-person">
          <Portrait
            photo={draft.photo}
            name={draft.penName}
            label="Change author portrait"
            change={(photo) => change({ photo })}
          />
          <p>Your author portrait. Your account picture is separate.</p>
        </div>
      </>
    ),
    private: () => (
      <>
        <div className="pf-person">
          <Portrait
            photo={person.photo}
            name={person.name}
            label="Change account photo"
            change={(photo) => setPerson({ ...person, photo })}
          />
          <p>Your account picture shows in your own menus.</p>
        </div>
        <div className="pf-fields">
          <label>
            Full name
            <input
              maxLength={80}
              autoComplete="name"
              value={person.name}
              onChange={(e) => setPerson({ ...person, name: e.target.value })}
            />
          </label>
          <label>
            Gender <em>Optional</em>
            <select
              value={person.gender}
              onChange={(e) => setPerson({ ...person, gender: e.target.value })}
            >
              <option value="">Prefer not to say</option>
              {['Female', 'Male', 'Non-binary', 'Other'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Email address
          <span className="pf-field-icon">
            <input readOnly type="email" value={author.email} />
            <LockKeyhole size={16} />
          </span>
        </label>
      </>
    ),
    who: () => (
      <>
        <div className="pf-pills" role="group" aria-label="Who sees your author card">
          {(Object.keys(visibility) as (typeof audience)[]).map((v) => (
            <button
              type="button"
              key={v}
              aria-pressed={audience === v}
              disabled={v !== 'private' && !draft.username}
              onClick={() => change({ visibility: v })}
            >
              {visibility[v]}
            </button>
          ))}
        </div>
        {!draft.username && (
          <p>
            Other authors can only see you once you have a username.{' '}
            <button type="button" className="pf-link" onClick={() => turn('handle')}>
              Choose a username
            </button>
          </p>
        )}
        {audience === 'authors' && (
          <Toggle
            label="Allow friend requests"
            description="Authors can find you by exact username."
            checked={draft.requests}
            change={(requests) => change({ requests })}
          />
        )}
        <ul className="bk-levels" aria-label="Who sees each part">
          {['Pen name and portrait', 'Genres and pronouns', 'Short bio'].map((text) => (
            <li key={text}>
              {text}
              <span>
                <Seen size={14} />
                {visibility[audience]}
              </span>
            </li>
          ))}
          {['Banner and cover design', 'Full name, email and gender'].map((text) => (
            <li key={text}>
              {text}
              <span>
                <LockKeyhole size={14} />
                Only me
              </span>
            </li>
          ))}
        </ul>
        <p>
          Sharing your card never shares a manuscript. Preview your card in{' '}
          <button type="button" className="pf-link" onClick={edit}>
            Edit author profile
          </button>
        </p>
      </>
    ),
    look: () => (
      <>
        <div className="bk-looks" role="radiogroup" aria-label="Book style" onKeyDown={arrows}>
          {looks.map(([design, name, note]) => (
            <button
              type="button"
              role="radio"
              key={design}
              aria-checked={draft.cover.design === design}
              aria-label={name}
              title={note}
              tabIndex={draft.cover.design === design ? 0 : -1}
              onClick={() => change({ cover: { ...draft.cover, design } })}
            >
              <span
                className="bk-thumb"
                aria-hidden="true"
                data-design={design}
                style={{ '--cloth': colors[draft.cover.color] } as React.CSSProperties}
              >
                <span className="bk-cloth">
                  <span className="bk-print">
                    <Front card={shown} design={design} />
                  </span>
                </span>
              </span>
              {name}
              <small>{note}</small>
            </button>
          ))}
        </div>
        <fieldset>
          <legend>
            Cloth colour <em>{draft.cover.color}</em>
          </legend>
          <div className="bk-colors" role="radiogroup" aria-label="Cloth colour" onKeyDown={arrows}>
            {(Object.keys(colors) as Look['color'][]).map((color) => (
              <button
                type="button"
                role="radio"
                key={color}
                aria-checked={draft.cover.color === color}
                aria-label={color}
                title={color}
                tabIndex={draft.cover.color === color ? 0 : -1}
                style={{ background: colors[color] }}
                onClick={() => change({ cover: { ...draft.cover, color } })}
              >
                {draft.cover.color === color && <Check size={18} />}
              </button>
            ))}
          </div>
        </fieldset>
        <p>A banner from “Pen name” becomes the picture on any style.</p>
      </>
    ),
  }
  const [, , , title, text] = parts.find(([id]) => id === part)!
  return (
    <>
      <Heading title="Profile">
        Private details only you see, and the author profile you choose to show.
      </Heading>
      <form
        className="bk-desk"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (unsaved.length) save()
        }}
      >
        <div className="bk-spread">
          <ProfileBook card={shown} person={sheet} part={part} turn={turn} />
          <div className="bk-side">
            <div className="bk-parts" role="tablist" aria-label="Parts of your profile" onKeyDown={arrows}>
              {parts.map(([id, label, where]) => (
                <button
                  type="button"
                  role="tab"
                  key={id}
                  id={'part-' + id}
                  aria-label={label}
                  aria-controls="part-panel"
                  aria-selected={part === id}
                  tabIndex={part === id ? 0 : -1}
                  onClick={() => turn(id)}
                >
                  {label}
                  <small>{where}</small>
                </button>
              ))}
            </div>
            <section
              className="pf-card"
              id="part-panel"
              role="tabpanel"
              aria-labelledby={'part-' + part}
            >
              <h2>{title}</h2>
              <p>{text}</p>
              <div className="bk-panel" key={part}>
                {panels[part]()}
              </div>
            </section>
          </div>
        </div>
        {unsaved.length ? (
          <div className="bk-save">
            {failed ? (
              notice
            ) : (
              <span role="status">Not saved yet: {unsaved.join(', ')}</span>
            )}
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  set(saved)
                  setPerson(account)
                }}
              >
                Discard
              </button>
              <button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        ) : (
          notice
        )}
      </form>
    </>
  )
}
