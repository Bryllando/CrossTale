import { useState, type ReactNode } from 'react'
import { KeyRound, LogOut, MonitorSmartphone } from 'lucide-react'
import { api } from '../model'
import { arrows, date, Heading, useAction, type Account } from './shared'
import './security.css'

type Door = 'password' | 'devices' | 'delete'
const bow = (x: number, y: number) =>
  [[0, -40, 40], [0, -26, 9], [-14, 1, 9], [14, 1, 9]]
    .map(([dx, dy, r]) => `M${x + dx} ${y + dy}a${r} ${r} 0 1 0 .01 0Z`)
    .join('')
/** One notch for each character. A twin's teeth fill the notches of its key. */
function Key({ cuts, twin }: { cuts: number[]; twin?: boolean }) {
  const slot = Math.min(24, 276 / cuts.length)
  const teeth = cuts.map((depth, i) => {
    const x = 112 + i * slot
    const [near, tip, far] = [0.18, 0.5, 0.82].map((n) => (x + slot * n).toFixed(1))
    return twin
      ? `H${near}L${tip} ${66 - depth}L${far} 66`
      : `H${far}L${tip} ${66 - depth}L${near} 66`
  })
  return twin ? (
    <>
      <path fillRule="evenodd" d={bow(462, 79)} />
      <rect x="412" y="60" width="9" height="38" rx="3" />
      <path d={`M104 66${teeth.join('')}H418V92H118L104 79Z`} />
    </>
  ) : (
    <>
      <path fillRule="evenodd" d={bow(54, 53)} />
      <rect x="91" y="34" width="9" height="38" rx="3" />
      <path d={`M96 40H388L402 53L388 66${teeth.reverse().join('')}H96Z`} />
    </>
  )
}
const pattern = [14, 8, 17, 10, 19, 9, 15, 12, 18]

/** A key cut by typing. The depths are random, so it never hints at the password. */
function KeyCutter({ first, second }: { first: string; second: string }) {
  const [depths] = useState(() =>
    Array.from({ length: 64 }, () => 7 + Math.random() * 13),
  )
  const depth = (i: number) => depths[i % depths.length]
  const long = first.length >= 8
  const fits = long && first === second
  const count = first.length
  const at = 112 + (count - 0.5) * Math.min(24, 276 / count)
  return (
    <div className="sc-cutter">
      <svg viewBox="0 6 506 152" aria-hidden="true">
        <g className="sc-key" data-cut={long}>
          <Key cuts={[...first].map((_, i) => depth(i))} />
        </g>
        <g className="sc-key sc-twin" data-cut={fits}>
          <Key
            twin
            cuts={[...second].map((c, i) => depth(i) * (first[i] === c ? 1 : 0.3))}
          />
        </g>
        {count > 0 && (
          <g className="sc-shavings" key={count}>
            {[-2, -1, 0, 1, 2].map((n) => (
              <rect
                key={n}
                x={at}
                y="64"
                width="5"
                height="3"
                style={{ '--dx': n * 13 + 'px', '--dy': 30 + (n % 2) * 12 + 'px' } as React.CSSProperties}
              />
            ))}
          </g>
        )}
      </svg>
      <p role="status">
        {!count
          ? 'Type a new password to start cutting your key.'
          : !long
            ? 'Keep cutting. A key needs at least 8 notches, one for each character.'
            : fits
              ? 'The two keys fit.'
              : first.startsWith(second)
                ? 'Long enough. Type it again to cut the twin.'
                : 'The twin doesn’t fit: a character is different.'}
      </p>
    </div>
  )
}

/** Holds its own typing, so only the key is redrawn with each character. */
function PasswordForm({
  action: { run, busy, notice },
  save,
}: {
  action: ReturnType<typeof useAction>
  save: (form: HTMLFormElement) => Promise<void>
}) {
  const [typed, type] = useState(['', ''])
  return (
    <form
      className="sc-bench"
      onInput={(e) => {
        const data = new FormData(e.currentTarget)
        type([String(data.get('password')), String(data.get('confirm'))])
      }}
      onReset={() => type(['', ''])}
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        run(() => save(form), 'Password updated.')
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
      <KeyCutter first={typed[0]} second={typed[1]} />
      <div className="pf-actions">
        <button className="pf-cta" disabled={busy}>
          Change password
        </button>
        {notice}
      </div>
    </form>
  )
}

export default function Security({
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
  const busy = password.busy || devices.busy || removal.busy
  const due = !!deleteAfter && Date.now() >= deleteAfter * 1000
  const [open, set] = useState<Door | null>(deleteAfter ? 'delete' : 'password')
  const [changed, swing] = useState(0)
  async function change(action: string, form?: HTMLFormElement) {
    const data = form ? Object.fromEntries(new FormData(form)) : {}
    if (action === 'password' && data.password !== data.confirm)
      throw Error('The passwords don’t match.')
    await api('account/security', 'POST', { action, ...data })
    form?.reset()
    if (action === 'password') swing((n) => n + 1)
    if (action === 'delete') location.replace('/signin')
    else reload()
  }
  const held = Math.min(sessions, 3)
  const doors: [Door, string, string, typeof KeyRound, ReactNode][] = [
    [
      'password',
      google ? 'Google sign-in' : 'Password',
      google ? 'Google holds this key' : 'Your key to CrosSTales',
      KeyRound,
      <g transform="translate(58 6) rotate(90) scale(.25)">
        <Key cuts={pattern} />
      </g>,
    ],
    [
      'devices',
      'Signed-in devices',
      sessions === 1 ? 'Only this one' : sessions + ' keys in use',
      MonitorSmartphone,
      Array.from({ length: held }, (_, i) => (
        <g
          key={i}
          transform={`rotate(${(i - (held - 1) / 2) * 24} 45 14) translate(56 8) rotate(90) scale(.2)`}
        >
          <Key cuts={pattern.slice(i, i + 6)} />
        </g>
      )),
    ],
  ]
  // Deleting needs the account password, which a Google account doesn't have.
  if (!google)
    doors.push([
      'delete',
      'Delete account',
      due
        ? 'Ready to confirm'
        : deleteAfter
          ? 'Waiting until ' + date(deleteAfter)
          : 'Hand back your keys',
      LogOut,
      <>
        <circle cx="45" cy="26" r="13" fill="none" strokeWidth="4" />
        <path d="M31 53l14-11 14 11v42H31Z" />
        <path className="sc-lines" d="M37 66h16M37 74h16M37 82h10" />
      </>,
    ])
  const panels: Record<Door, () => ReactNode> = {
    password: () =>
      google ? (
        <>
          <h2>Google sign-in</h2>
          <p>
            Your sign-in is managed by Google. Change your password in your
            Google account.
          </p>
        </>
      ) : (
        <>
          <h2>Password</h2>
          <p>Changing your password signs you out on other devices.</p>
          <PasswordForm
            action={password}
            save={(form) => change('password', form)}
          />
        </>
      ),
    devices: () => (
      <>
        <h2>Signed-in devices</h2>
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
      </>
    ),
    delete: () => (
      <>
        <h2>Delete account</h2>
        <p>
          {deleteAfter
            ? 'Final confirmation available from ' + date(deleteAfter) + '.'
            : 'You’ll have a seven-day waiting period before you can confirm deletion.'}{' '}
          Nothing is deleted automatically. Final deletion removes all novels,
          drafts and profile data permanently. Paid editions must be resolved
          first.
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
            <div className="pf-actions">
              <button className="pf-btn" disabled={removal.busy}>
                {due
                  ? 'Permanently delete my account'
                  : 'Request account deletion'}
              </button>
            </div>
          </form>
        )}
        {!!deleteAfter && (
          <div className="pf-actions">
            <button
              className="pf-btn"
              disabled={removal.busy}
              onClick={() => removal.run(() => change('cancel'))}
            >
              Cancel deletion
            </button>
          </div>
        )}
        {removal.notice}
      </>
    ),
  }
  return (
    <div className="sc-hall">
      <Heading title="Security">
        Manage how you sign in and where you stay signed in.
      </Heading>
      <div
        className="sc-doors"
        role="tablist"
        aria-label="Your sign-in and account"
        onKeyDown={arrows}
      >
        {doors.map(([id, label, state, Icon, hung], i) => (
          <button
            type="button"
            role="tab"
            key={id}
            id={'door-' + id}
            aria-label={label}
            aria-describedby={'door-state-' + id}
            aria-controls="door-room"
            aria-selected={open === id}
            tabIndex={open === id || (!open && !i) ? 0 : -1}
            disabled={busy && open !== id}
            onClick={() => set(open === id ? null : id)}
          >
            <span className="sc-frame" aria-hidden="true">
              <span className="sc-room">
                <svg
                  className="sc-key"
                  viewBox="0 0 90 112"
                  data-cut="true"
                  data-swing={id === 'password' && changed > 0}
                  key={changed}
                >
                  {hung}
                </svg>
              </span>
              <span className="sc-leaf">
                <Icon size={18} />
              </span>
            </span>
            <span>
              {label}
              <small id={'door-state-' + id}>{state}</small>
            </span>
          </button>
        ))}
      </div>
      <section
        className="pf-card"
        id="door-room"
        role="tabpanel"
        aria-label={open ? undefined : 'Your sign-in and account'}
        aria-labelledby={open ? 'door-' + open : undefined}
        data-open={open || undefined}
      >
        <div className="sc-in" key={open}>
          {open ? (
            panels[open]()
          ) : (
            <p>Open a door to manage your sign-in or your account.</p>
          )}
        </div>
      </section>
    </div>
  )
}
