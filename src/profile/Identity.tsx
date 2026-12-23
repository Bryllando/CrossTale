import { useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Camera,
  Check,
  Contact,
  LockKeyhole,
  PenLine,
  UsersRound,
  Eye,
} from 'lucide-react'
import { api, type Author } from '../model'
import { readCover } from '../libraryFiles'
import type { PrintAuthor } from '../designs/AuthorDetails'
import { Avatar, Heading, Toggle, useAction, type Account } from './shared'

function Portrait({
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
export function PrivateDetails({
  author,
  account,
  save,
  card,
  edit,
}: {
  author: Author
  account: Account
  save: (a: Account) => void
  card: PrintAuthor
  edit: () => void
}) {
  const [name, rename] = useState(account.name),
    [gender, choose] = useState(account.gender),
    [photo, upload] = useState(account.photo)
  const { run, busy, notice } = useAction()
  const dirty =
    name.trim() !== account.name ||
    gender !== account.gender ||
    photo !== account.photo
  return (
    <>
      <Heading title="Profile">
        Manage your private details and how other writers see you.
      </Heading>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (dirty)
            run(async () => {
              const data = await api<Account>('account', 'PUT', {
                name,
                gender,
                photo,
                revision: account.revision,
              })
              rename(data.name)
              save(data)
            }, 'Private details saved.')
        }}
      >
        <div className="pf-card pf-person">
          <Portrait
            photo={photo}
            name={name}
            label="Change account photo"
            change={upload}
          />
          <div>
            <h2>{name || 'Your account'}</h2>
            <p>
              This photo appears in your studio. Your author portrait is
              separate.
            </p>
          </div>
        </div>
        <div className="pf-group-title">
          <LockKeyhole />
          <div>
            <h2>
              Private <span>Only you</span>
            </h2>
            <p>These details stay off your author profile.</p>
          </div>
        </div>
        <div className="pf-card">
          <div className="pf-fields">
            <label>
              Full name
              <input
                required
                maxLength={80}
                autoComplete="name"
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              Email address
              <span className="pf-field-icon">
                <input readOnly type="email" value={author.email} />
                <LockKeyhole size={16} />
              </span>
            </label>
            <label>
              Gender <em>Optional</em>
              <select value={gender} onChange={(e) => choose(e.target.value)}>
                <option value="">Prefer not to say</option>
                {['Female', 'Male', 'Non-binary', 'Other'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="pf-actions">
            <button
              className="pf-cta"
              disabled={busy || !dirty || !name.trim()}
            >
              {busy ? 'Saving…' : 'Save private details'}
            </button>
            {notice}
          </div>
        </div>
      </form>
      <div className="pf-group-title">
        <Contact />
        <div>
          <h2>Your author profile</h2>
          <p>Choose your byline, portrait and who can see your author card.</p>
        </div>
      </div>
      <div className="pf-card pf-person pf-summary">
        <Avatar photo={card.photo} name={card.penName || '✧'} />
        <div>
          <h3>{card.penName || 'Choose a pen name'}</h3>
          <p>
            {card.username
              ? '@' +
                card.username +
                ' · ' +
                visibility[card.visibility || 'private']
              : 'Add a username to connect with other authors.'}
          </p>
        </div>
        <button className="pf-btn" onClick={edit}>
          {card.username ? 'Edit author profile' : 'Set up author profile'}
          <ArrowRight />
        </button>
      </div>
    </>
  )
}

const visibility = {
  private: 'Only me',
  friends: 'Friends only',
  authors: 'All CrosSTales authors',
}
const genres = [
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
export function AuthorProfile({
  initial,
  save,
  preview,
  friends,
}: {
  initial: PrintAuthor
  save: (p: PrintAuthor) => void
  preview: (p: PrintAuthor) => ReactNode
  friends: () => void
}) {
  const [draft, set] = useState(initial)
  const [step, advance] = useState(initial.username ? 0 : 1)
  const change = (patch: Partial<PrintAuthor>) =>
    set((prev) => ({ ...prev, ...patch }))
  const { run, busy, notice } = useAction()
  const audience = draft.visibility || 'private'
  const chosen = draft.genres || []
  const changed = JSON.stringify(draft) !== JSON.stringify(initial)
  const ready =
    draft.username?.match(/^[a-zA-Z0-9_]{3,30}$/) && draft.penName.trim()
  const steps = ['Your byline', 'Visibility', 'Preview']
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
        Your pen name and portrait also appear in Book Designer.
      </Heading>
      {step > 0 && (
        <ol className="pf-steps">
          {steps.map((label, i) => (
            <li key={label} aria-current={step === i + 1 ? 'step' : undefined}>
              <b>{step > i + 1 ? <Check size={15} /> : i + 1}</b>
              {label}
            </li>
          ))}
        </ol>
      )}
      <form
        className="pf-stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (step === 1 || step === 2) {
            advance(step + 1)
            return
          }
          run(async () => {
            const next = await api<PrintAuthor>('studio/author', 'PUT', {
              ...draft,
              penName: draft.penName.trim(),
              username: draft.username?.trim(),
              visibility: audience,
            })
            save(next)
            set(next)
            advance(0)
          }, 'Author profile saved.')
        }}
      >
        {(step === 0 || step === 3) && (
          <div className="pf-card pf-preview">
            <div className="pf-inline">
              <Eye size={17} /> Author card <span>{visibility[audience]}</span>
            </div>
            {preview({
              ...draft,
              penName: draft.penName.trim() || 'Your pen name',
            })}
            <strong>@{draft.username || 'username'}</strong>{' '}
            {draft.pronouns && ' · ' + draft.pronouns}
            <p>{draft.bio}</p>
            {chosen.length > 0 && <small>{chosen.join(' · ')}</small>}
          </div>
        )}
        {(step === 0 || step === 1) && (
          <div className="pf-card">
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
                  value={draft.username || ''}
                  onChange={(e) => change({ username: e.target.value })}
                />
                <small>3–30 letters, numbers or underscores</small>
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
                Genres <em>Choose up to two</em>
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
        )}
        {(step === 0 || step === 2) && (
          <div className="pf-card">
            <h2>Who can see your author card?</h2>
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
                    onClick={() => change({ visibility: v })}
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
                Your username stays visible to existing connections. New authors
                can’t find you in search.
              </p>
            )}
          </div>
        )}
        <div className="pf-actions">
          {step > 1 && (
            <button
              type="button"
              className="pf-btn"
              onClick={() => advance(step - 1)}
            >
              Back
            </button>
          )}
          <button
            className="pf-cta"
            disabled={!ready || busy || (!changed && !step)}
          >
            {step === 1 || step === 2 ? (
              <>
                Continue <ArrowRight />
              </>
            ) : (
              <>
                <PenLine /> {busy ? 'Saving…' : 'Save author profile'}
              </>
            )}
          </button>
          {notice}
        </div>
      </form>
    </>
  )
}
