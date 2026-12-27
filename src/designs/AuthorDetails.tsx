import { useEffect, useState } from 'react'
import { Camera, Check, Sparkles } from 'lucide-react'
import { api, message, type Author } from '../model'
import { readCover } from '../libraryFiles'
import { Dialog } from '../shared'

export type PrintAuthor = {
  username?: string
  genres?: string[]
  pronouns?: string
  visibility?: 'private' | 'friends' | 'authors'
  requests?: boolean
  banner?: string
  cover?: {
    design: 'classic' | 'antique' | 'scrapbook' | 'celestial' | 'botanical'
    color:
      | 'chestnut'
      | 'oxblood'
      | 'forest'
      | 'midnight'
      | 'plum'
      | 'teal'
      | 'charcoal'
      | 'rose'
  }
  id: string
  revision: number
  penName: string
  bio: string
  photo: string
}
const empty: PrintAuthor = {
  id: 'profile',
  revision: 0,
  penName: '',
  bio: '',
  photo: '',
}

export function usePrintAuthor() {
  const [data, set] = useState(empty)
  const [loading, wait] = useState(true)
  const [error, fail] = useState('')
  const [retry, refresh] = useState(0)
  useEffect(() => {
    let active = true
    wait(true)
    fail('')
    api<PrintAuthor[]>('studio/author')
      .then((list) => {
        if (active) set(list[0] || empty)
      })
      .catch((e) => {
        if (active) fail(message(e))
      })
      .finally(() => {
        if (active) wait(false)
      })
    return () => {
      active = false
    }
  }, [retry])
  return {
    data,
    error,
    loading,
    saved: set,
    reload: () => refresh((n) => n + 1),
  }
}
export function AuthorDetails({
  author,
  initial,
  saved,
  close,
}: {
  author: Author
  initial: PrintAuthor
  saved: (profile: PrintAuthor) => void
  close: () => void
}) {
  const [draft, set] = useState(initial)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const name = draft.penName.trim() || author.name
  const ready = [!!draft.penName.trim(), !!draft.photo, !!draft.bio.trim()]
  return (
    <Dialog
      className="author-sheet"
      title="Author details"
      subtitle="How your books introduce you"
      close={() => {
        if (!busy) close()
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          wait(true)
          try {
            const profile = await api<PrintAuthor>('studio/author', 'PUT', {
              ...draft,
              penName: draft.penName.trim(),
            })
            saved(profile)
            close()
          } catch (e) {
            fail(message(e))
          } finally {
            wait(false)
          }
        }}
      >
        <fieldset disabled={busy} className="print-identity">
          <div className="sheet-top">
            <label className="photo-input" title="Add an author photo">
              {draft.photo ? <img src={draft.photo} alt="Author" /> : name[0]}
              <Camera size={24} />
              <input
                aria-label="Add an author photo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  wait(true)
                  fail('')
                  try {
                    set({ ...draft, photo: await readCover(file) })
                  } catch (err) {
                    fail(message(err))
                  } finally {
                    wait(false)
                  }
                }}
              />
            </label>
            <div>
              <h3>{name}</h3>
              <p>
                {draft.penName.trim()
                  ? 'Your pen name will appear on new books.'
                  : 'Your account name is the default byline.'}
              </p>
              {draft.photo && (
                <button
                  type="button"
                  onClick={() => set({ ...draft, photo: '' })}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
          <aside>
            <Sparkles size={16} />
            <div>
              <b>Introduce yourself to your readers</b>
              <p>
                Set a byline for new designs. You can change it for each book.
                Your bio and photo stay in your author profile.
              </p>
            </div>
          </aside>
          <label>
            Pen name <small>{draft.penName.length}/40</small>
            <input
              autoFocus
              placeholder={author.name}
              maxLength={40}
              value={draft.penName}
              onChange={(e) => set({ ...draft, penName: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="use-name"
            onClick={() => set({ ...draft, penName: author.name.slice(0, 40) })}
          >
            Use “{author.name}”
          </button>
          <label>
            Bio <small>{draft.bio.length}/500</small>
            <textarea
              rows={4}
              placeholder="A few lines about you, in the third person…"
              maxLength={500}
              value={draft.bio}
              onChange={(e) => set({ ...draft, bio: e.target.value })}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button className="ink-action">
              <Check size={16} />
              Save
            </button>
          </footer>
        </fieldset>
      </form>
      <h4>How your books print you</h4>
      <div className="print-sample">
        <em>{name}</em>
        <p>{draft.bio || 'Add an optional bio for your author profile.'}</p>
      </div>
      <h4>Author profile · {ready.filter(Boolean).length} of 3</h4>
      <p>
        {['Pen name', 'Author photo', 'Bio'].map((s, i) => (
          <span key={s}>
            {ready[i] ? '✓' : '○'} {s}　
          </span>
        ))}
      </p>
    </Dialog>
  )
}
