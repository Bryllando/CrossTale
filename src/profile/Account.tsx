import { useState } from 'react'
import {
  KeyRound,
  MonitorSmartphone,
  Search,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { api } from '../model'
import { Dialog } from '../shared'
import BookplateView, { type SharedPlate } from '../editions/BookplateView'
import {
  useAction,
  useResource,
  Loading,
  Avatar,
  Heading,
  date,
  type Account,
} from './shared'
import type { PrintAuthor } from '../designs/AuthorDetails'

export function Security({
  account,
  reload,
}: {
  account: Account
  reload: () => void
}) {
  const { sessions, deleteAfter, google } = account
  const password = useAction(),
    devices = useAction(),
    removal = useAction()
  const due = deleteAfter && Date.now() >= deleteAfter * 1000
  async function change(action: string, form?: HTMLFormElement) {
    const data = form ? Object.fromEntries(new FormData(form)) : {}
    if (action === 'password' && data.password !== data.confirm)
      throw Error('The passwords don’t match.')
    await api('account/security', 'POST', { action, ...data })
    form?.reset()
    if (action === 'delete') location.replace('/signin')
    else reload()
  }
  return (
    <>
      <Heading title="Security">
        Manage how you sign in and where you stay signed in.
      </Heading>
      <div className="pf-stack">
        <div className="pf-card">
          <h2>
            <KeyRound />
            Sign-in method
          </h2>
          {google ? (
            <p>
              Connected to Google. Manage your Google password through your
              Google account.
            </p>
          ) : (
            <>
              <p>Changing your password signs you out on other devices.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  password.run(
                    () => change('password', form),
                    'Password updated.',
                  )
                }}
              >
                <div className="pf-fields">
                  <label>
                    Current password
                    <input
                      name="current"
                      required
                      type="password"
                      autoComplete="current-password"
                    />
                  </label>
                  <label>
                    New password
                    <input
                      name="password"
                      minLength={8}
                      required
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      name="confirm"
                      required
                      type="password"
                      autoComplete="new-password"
                    />
                  </label>
                </div>
                <div className="pf-actions">
                  <button className="pf-cta" disabled={password.busy}>
                    Change password
                  </button>
                  {password.notice}
                </div>
              </form>
            </>
          )}
        </div>
        <div className="pf-card">
          <h2>
            <MonitorSmartphone />
            Active sessions
          </h2>
          <p>
            {sessions === 1
              ? 'Only this session is active.'
              : sessions + ' sessions, including this one.'}
          </p>
          <div className="pf-actions">
            <button
              className="pf-btn"
              disabled={devices.busy || sessions < 2}
              onClick={() =>
                devices.run(
                  () => change('sessions'),
                  'Signed out of other sessions.',
                )
              }
            >
              Sign out of other sessions
            </button>
            {devices.notice}
          </div>
        </div>
        {!google && (
          <details className="pf-card pf-danger" open={!!deleteAfter}>
            <summary>Delete account</summary>
            <p>
              {deleteAfter
                ? 'Final confirmation available from ' + date(deleteAfter) + '.'
                : 'You’ll have a seven-day waiting period before you can confirm deletion.'}{' '}
              Nothing is deleted automatically. Final deletion removes all
              novels, drafts and profile data permanently. Paid editions must be
              resolved first.
            </p>
            {(!deleteAfter || due) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  removal.run(() => change(due ? 'delete' : 'request', form))
                }}
              >
                <div className="pf-fields">
                  <label>
                    Confirm current password
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      name="current"
                    />
                  </label>
                  {due && (
                    <label>
                      Type DELETE to confirm
                      <input required pattern="DELETE" name="confirm" />
                    </label>
                  )}
                </div>
                <button className="pf-btn" disabled={removal.busy}>
                  {due
                    ? 'Permanently delete my account'
                    : 'Request account deletion'}
                </button>
              </form>
            )}
            {!!deleteAfter && (
              <button
                className="pf-btn"
                disabled={removal.busy}
                onClick={() => removal.run(() => change('cancel'))}
              >
                Cancel deletion
              </button>
            )}
            {removal.notice}
          </details>
        )}
      </div>
    </>
  )
}

type Contact = Pick<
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
export function Friends({
  card,
  edit,
}: {
  card: PrintAuthor
  edit: () => void
}) {
  const contacts = useResource<Contact[]>('account/friends')
  const [name, set] = useState('')
  const [reading, view] = useState<Contact>()
  const [results, show] = useState<Contact[]>()
  const [filter, choose] = useState<
    'friends' | 'incoming' | 'sent' | 'blocked'
  >('friends')
  const { notice, busy, run } = useAction()
  const data = contacts.data || []
  const visible = results ?? data.filter((c) => c.state === filter)
  const eligible = card.visibility === 'authors'
  return (
    <>
      <Heading title="Friends">
        Look up a writer by their exact username. Your manuscripts stay private.
      </Heading>
      <div className="pf-stack">
        {reading?.bookplate && (
          <Dialog
            title={'@' + reading.username}
            close={() => view(undefined)}
            className="pf-reading"
          >
            <BookplateView
              data={reading}
              edition={{
                plan: reading.bookplate.plan,
                style: reading.bookplate,
              }}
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
          <div className="pf-card pf-person">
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
        <div className="pf-card">
          <form
            className="pf-search"
            onSubmit={(e) => {
              e.preventDefault()
              run(async () =>
                show(
                  await api<Contact[]>(
                    'account/friends?username=' +
                      encodeURIComponent(name.trim().replace(/^@/, '')),
                  ),
                ),
              )
            }}
          >
            <input
              aria-label="Find an author"
              placeholder="Enter @username"
              value={name}
              onChange={(e) => {
                set(e.target.value)
                show(undefined)
              }}
            />
            <button className="pf-cta" disabled={!name.trim() || busy}>
              <Search />
              Find author
            </button>
          </form>
          <div className="pf-pills">
            {(['friends', 'incoming', 'sent', 'blocked'] as const).map((f) => (
              <button
                key={f}
                aria-pressed={!results && filter === f}
                onClick={() => {
                  show(undefined)
                  set('')
                  choose(f)
                }}
              >
                {f === 'incoming'
                  ? 'Requests'
                  : f[0].toUpperCase() + f.slice(1)}{' '}
                ({data.filter((c) => c.state === f).length})
              </button>
            ))}
          </div>
          {notice}
          {contacts.error ? (
            <Loading error={contacts.error} retry={contacts.reload} />
          ) : !visible.length ? (
            <div className="pf-empty">
              <UsersRound />
              <h3>
                {results
                  ? 'No matching author'
                  : filter === 'friends'
                    ? 'No friends yet'
                    : filter === 'incoming'
                      ? 'No pending requests'
                      : filter === 'sent'
                        ? 'No sent requests'
                        : 'No blocked authors'}
              </h3>
              <p>
                {results
                  ? 'Check their username and visibility.'
                  : 'Use the search above to find an author.'}
              </p>
            </div>
          ) : (
            visible.map((c) => (
              <div className="pf-row" key={c.username}>
                <Avatar photo={c.photo} name={c.penName || c.username || ''} />
                <div>
                  <strong>
                    {c.penName} @{c.username}
                  </strong>
                  <p>
                    {[c.pronouns, ...(c.genres || [])]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p>{c.bio}</p>
                  {c.state === 'closed' && <small>Requests closed</small>}
                </div>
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
                      onClick={() =>
                        run(async () => {
                          await api('account/friends', 'POST', {
                            username: c.username,
                            action,
                          })
                          set('')
                          show(undefined)
                          contacts.reload()
                          choose(
                            action === 'request'
                              ? 'sent'
                              : action === 'block'
                                ? 'blocked'
                                : 'friends',
                          )
                        }, 'Connections updated.')
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}
