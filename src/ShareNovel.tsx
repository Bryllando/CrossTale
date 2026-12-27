import { api, type BookCard } from './model'
import { Dialog } from './shared'
import { date, Loading, useAction, useResource } from './profile/shared'
import './shared-books.css'

type Role = 'reading' | 'editing'
type Sharing = {
  guests: { username: string; role: Role }[]
  notes: { id: number; chapter: string; body: string; created: number; username: string }[]
}

export default function ShareNovel({ book, close }: { book: BookCard; close: () => void }) {
  const path = 'novels/' + book.id
  const sharing = useResource<Sharing>(path + '/guests')
  const people = useResource<{ username: string; state: string }[]>('account/friends')
  const novel = useResource<{ document: { chapters: { id: string; title: string }[] } }>(path)
  const { busy, run, notice } = useAction()
  const friends = people.data?.filter((p) => p.state === 'friends')
  const error = sharing.error || people.error || novel.error
  return (
    <Dialog
      title="Share this novel"
      subtitle={book.title}
      className="library-dialog"
      close={close}
    >
      {!sharing.data || !friends || !novel.data ? (
        <Loading
          error={error}
          retry={() => {
            sharing.reload()
            people.reload()
            novel.reload()
          }}
        />
      ) : (
        <>
          <p>
            Friends you choose can read every chapter. Editors can also leave
            you notes. Nobody can change your text or see your characters,
            plans or private notes.
          </p>
          {friends.length ? (
            <ul className="share-list">
              {friends.map(({ username }) => (
                <li key={username}>
                  <strong>@{username}</strong>
                  <select
                    aria-label={'What @' + username + ' can do'}
                    disabled={busy}
                    value={
                      sharing.data!.guests.find((g) => g.username === username)?.role || ''
                    }
                    onChange={(e) => {
                      const role = (e.target.value || null) as Role | null
                      run(async () => {
                        await api(path + '/guests', 'PUT', { username, role })
                        const guests = sharing.data!.guests.filter((g) => g.username !== username)
                        sharing.set({
                          ...sharing.data!,
                          guests: role ? [...guests, { username, role }] : guests,
                        })
                      }, role ? 'Shared with @' + username + '.' : 'Stopped sharing with @' + username + '.')
                    }}
                  >
                    <option value="">Not shared</option>
                    <option value="reading">Can read</option>
                    <option value="editing">Can read and leave notes</option>
                  </select>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              You have no friends on CrosSTales yet.{' '}
              <a href="/profile?tab=friends">Find an author</a>
            </p>
          )}
          {notice}
          {!!sharing.data.notes.length && (
            <>
              <h3>Notes from your editors</h3>
              <ul className="share-list">
                {sharing.data.notes.map((n) => (
                  <li key={n.id}>
                    <strong>
                      {novel.data!.document.chapters.find((c) => c.id === n.chapter)?.title ||
                        'Deleted chapter'}
                    </strong>
                    <small>
                      @{n.username} · {date(n.created)}
                    </small>
                    <p>{n.body}</p>
                    <button
                      type="button"
                      className="outline"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(path + '/guests/' + n.id, 'DELETE')
                          sharing.set({
                            ...sharing.data!,
                            notes: sharing.data!.notes.filter((x) => x.id !== n.id),
                          })
                        }, 'Note removed.')
                      }
                    >
                      Done with this note
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Dialog>
  )
}
