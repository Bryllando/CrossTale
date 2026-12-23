import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  ChevronsUpDown,
  Clock3,
  HardDrive,
  Images,
  LockKeyhole,
  Minus,
  UsersRound,
} from 'lucide-react'
import { api, message, type Author } from '../model'
import { Dialog, Brand } from '../shared'
import StudioNav, { type NavProps } from '../StudioNav'
import { usePrintAuthor } from '../designs/AuthorDetails'
import BookplateView from './BookplateView'
import Profile from '../profile/Profile'
import { useOpening } from '../opening'
import { Binding, Landscape, Seal } from './Engraving'
import {
  plans,
  price,
  term,
  tools,
  usagePath,
  type Bookplate,
  type Edition,
  type Plan,
  type Tool,
  type Usage,
} from './types'
import catalog from './plans.json'
import { FeatureLink } from './FeatureLink'

const features: [string, (p: Plan) => number | string | boolean | null][] = [
  ['Novels', (p) => catalog[p].novels],
  ['Characters per novel', (p) => catalog[p].characters],
  ['Moodboards', (p) => catalog[p].boards],
  ['Version history', (p) => catalog[p].history],
  ...(['insights', 'timeline', 'atlas', 'theme'] as const).map(
    (k) =>
      [tools[k].title, (p: Plan) => p !== 'wanderer'] as [
        string,
        (p: Plan) => boolean,
      ],
  ),
  ['Version comparison', (p) => p !== 'wanderer'],
  ['Illuminated print layouts', (p) => p !== 'wanderer'],
  ['Exclusive lifetime cosmetics', (p) => p === 'legend'],
]

function Comparison({
  edition,
  pick,
}: {
  edition?: Edition
  pick: (p: Plan) => void
}) {
  return (
    <div className="ed-compare">
      <header className="ed-intro">
        {edition && (
          <a className="ed-return" href={usagePath}>
            <ArrowLeft size={16} /> Usage & plan
          </a>
        )}
        <p className="ed-kicker">CrosSTales editions</p>
        <h1>Choose your edition</h1>
        <p>
          Every edition includes the writing studio, autosave and manuscript
          exports.
        </p>
      </header>
      <div className="ed-volumes">
        {plans.map((plan) => {
          const current = edition?.plan === plan
          return (
            <article
              key={plan}
              className={plan}
              data-current={current || undefined}
            >
              <button
                className="ed-art"
                aria-label={'View ' + catalog[plan].name + ' details'}
                onClick={() => pick(plan)}
              >
                <Binding plan={plan} />
              </button>
              <h2>{catalog[plan].name}</h2>
              <p className="ed-price">
                {price(plan)} <span>{term(plan)}</span>
              </p>
              <p className="ed-summary">
                {
                  {
                    wanderer:
                      'Three novels and all the essentials for your first draft.',
                    storyteller:
                      'Room for 30 novels, with timelines, maps and analytics.',
                    legend:
                      'Unlimited novels, lifetime access and exclusive author styles.',
                  }[plan]
                }
              </p>
              <button
                className={current ? 'ed-secondary' : 'ed-primary'}
                onClick={() => pick(plan)}
              >
                {current ? (
                  <>
                    <Check size={16} />
                    Current edition
                  </>
                ) : !edition && plan === 'wanderer' ? (
                  'Start for free'
                ) : (
                  'View ' + catalog[plan].name
                )}
                {!current && <ArrowRight size={16} />}
              </button>
            </article>
          )
        })}
      </div>
      <div className="ed-table">
        <h2>Compare editions</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Included</th>
              {plans.map((p) => (
                <th key={p} scope="col">
                  {catalog[p].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {features.map(([name, value]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {plans.map((p) => (
                  <td key={p}>
                    {value(p) === true ? (
                      <Check aria-label="Included" size={19} />
                    ) : value(p) === false ? (
                      <Minus size={16} aria-label="Not included" />
                    ) : (
                      (value(p) ?? 'Unlimited*')
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          *No plan cap on novels, characters or moodboards. Each manuscript
          still has a 12 MB save limit. The history window applies to daily
          drafts. Your manual snapshots stay separate.
        </small>
      </div>
    </div>
  )
}

function Celebration({ plan, preview }: { plan: Plan; preview: boolean }) {
  return (
    <div className="ed-celebrate" role="status">
      <div className="ed-wax">
        <Seal plan={plan} />
        {Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            style={
              {
                '--ray': i * 15 + 'deg',
                '--travel': 65 + (i % 5) * 14 + 'px',
              } as CSSProperties
            }
          />
        ))}
      </div>
      <h2>{catalog[plan].name} edition</h2>
      <p>
        {preview
          ? 'Your local preview is ready. No payment was taken.'
          : 'Your test payment was verified.'}
      </p>
    </div>
  )
}

function Checkout({
  plan,
  edition,
  close,
  updated,
}: {
  plan: Plan
  edition?: Edition
  close: () => void
  updated: (e: Edition) => void
}) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const current = edition?.plan === plan,
    preview = edition?.mode === 'preview'
  const manage =
    edition?.mode === 'stripe-test' && edition.plan === 'storyteller'
  const free = plan === 'wanderer'
  async function confirm() {
    if (!edition) {
      sessionStorage.setItem('crosstales:after-signin', '/plans')
      location.assign(free ? '/signup' : '/signin')
      return
    }
    setBusy(true)
    fail('')
    try {
      const result = await api<{ url?: string; edition?: Edition }>(
        'membership/' + (manage ? 'portal' : 'checkout'),
        'POST',
        { plan },
      )
      if (result.url) location.assign(result.url)
      else if (result.edition) updated(result.edition)
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={catalog[plan].name + ' edition'}
      close={() => !busy && close()}
      className="ed-dialog"
    >
      <div className="ed-receipt">
        <Binding plan={plan} />
        <div>
          <p className="ed-price">
            {price(plan)} <span>{term(plan)}</span>
          </p>
          {features.slice(0, 4).map(([label, val]) => (
            <p key={label}>
              <strong>{val(plan) ?? 'Unlimited'}</strong> {label.toLowerCase()}
            </p>
          ))}
          {!free && <p>Timeline, Atlas, analytics and premium themes</p>}
          {plan === 'legend' && <p>Exclusive lifetime cosmetics</p>}
        </div>
      </div>
      {current ? (
        <p>This is your current edition.</p>
      ) : !edition ? (
        <p>Use your CrosSTales account to choose an edition.</p>
      ) : preview ? (
        <p className="ed-hint">
          Local preview only.{' '}
          {free
            ? 'Paid tools will lock again. Your saved writing stays available.'
            : 'No charge or automatic renewal. Switch back to Wanderer whenever you like.'}
        </p>
      ) : manage ? (
        <p>Manage your existing subscription before switching editions.</p>
      ) : edition.mode === 'disabled' ? (
        <p>Checkout is not configured on this installation.</p>
      ) : (
        <p>
          Stripe test mode.{' '}
          {plan === 'storyteller'
            ? 'Monthly subscription, cancel in the billing portal.'
            : 'One-time payment.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!current &&
        edition?.mode !== 'disabled' &&
        edition?.plan !== 'legend' &&
        !manage && (
          <button className="ed-primary" disabled={busy} onClick={confirm}>
            {busy
              ? 'Opening…'
              : !edition
                ? free
                  ? 'Create account'
                  : 'Sign in to continue'
                : preview
                  ? free
                    ? 'End preview'
                    : 'Preview ' + catalog[plan].name
                  : 'Continue to Stripe test checkout'}
          </button>
        )}
      {!current && edition?.plan === 'legend' && preview && (
        <button className="ed-primary" disabled={busy} onClick={confirm}>
          {free ? 'End preview' : 'Preview Storyteller'}
        </button>
      )}
      {manage && (
        <button className="ed-primary" disabled={busy} onClick={confirm}>
          Manage subscription
        </button>
      )}
      {current && (
        <a href={usagePath} className="ed-secondary">
          View usage
        </a>
      )}
    </Dialog>
  )
}

export function Pricing() {
  const [pick, select] = useState<Plan>()
  return (
    <main className="ed-page">
      <header className="ed-public">
        <Brand />
        <a href="/signin">
          Sign in <ArrowRight size={16} />
        </a>
      </header>
      <Comparison pick={select} />
      {pick && (
        <Checkout
          plan={pick}
          close={() => select(undefined)}
          updated={() => {}}
        />
      )}
    </main>
  )
}

function BookplateHeader(props: {
  author: Author
  edition: Edition
  edit?: () => void
}) {
  const { data } = usePrintAuthor()
  return <BookplateView {...props} data={data} />
}

function Customize({
  author,
  edition,
  close,
  save,
}: {
  author: Author
  edition: Edition
  close: () => void
  save: (e: Edition) => void
}) {
  const [style, set] = useState(edition.style),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const rows: [keyof Bookplate, string, string[]][] = [
    ['frame', 'Avatar frame', ['plain', 'laurel', 'braid', 'royal']],
    ['banner', 'Profile banner', ['valley', 'night', 'towers', 'dragon']],
    [
      'title',
      'Author title',
      ['Author', 'Storykeeper', 'Cartographer', 'Keeper of Legends'],
    ],
    ['theme', 'Studio theme', ['parchment', 'forest', 'midnight', 'imperial']],
  ]
  return (
    <Dialog
      title="Your bookplate"
      close={close}
      className="ed-dialog ed-custom"
    >
      <BookplateHeader author={author} edition={{ ...edition, style }} />
      {rows.map(([id, name, opts]) => (
        <fieldset key={id}>
          <legend>{name}</legend>
          {opts.map((v, i) => {
            const locked =
              (i > 0 && edition.plan === 'wanderer') ||
              (i === 3 && edition.plan !== 'legend')
            return (
              <button
                key={v}
                aria-pressed={style[id] === v}
                title={
                  locked
                    ? i === 3
                      ? 'Legend only'
                      : 'Storyteller or Legend'
                    : v
                }
                onClick={() =>
                  locked
                    ? location.assign('/plans')
                    : set({ ...style, [id]: v })
                }
              >
                {locked && <LockKeyhole size={13} />}
                {v}
              </button>
            )
          })}
        </fieldset>
      ))}
      {error && <p role="alert">{error}</p>}
      <button
        className="ed-primary"
        disabled={busy}
        onClick={async () => {
          wait(true)
          try {
            save(await api<Edition>('membership/style', 'PUT', style))
          } catch (e) {
            fail(message(e))
          } finally {
            wait(false)
          }
        }}
      >
        Save bookplate
      </button>
    </Dialog>
  )
}

function Meter({
  name,
  value,
  max,
  caption,
  Icon,
}: {
  name: string
  value: number
  max: number | null
  caption?: string
  Icon: typeof BookOpen
}) {
  const fraction = max ? Math.min(1, value / max) : 0
  return (
    <div
      className="ed-meter"
      data-completion={name === 'Chapters' || undefined}
      data-full={fraction >= 1 || undefined}
    >
      <Icon size={19} />
      <div>
        <div className="ed-amount">
          <span>{name}</span>
          <b>
            {caption ?? value.toLocaleString() + ' / ' + (max ?? 'Unlimited')}
          </b>
        </div>
        {max ? (
          <progress aria-label={name} value={Math.min(value, max)} max={max} />
        ) : (
          <div className="ed-unbounded" />
        )}
      </div>
    </div>
  )
}

function Dashboard({
  usage,
  author,
  update,
  pick,
}: {
  usage: Usage
  author: Author
  update: (e: Edition) => void
  pick: (p: Plan) => void
}) {
  const { edition, books, maxBytes } = usage,
    { plan } = edition
  const [id, select] = useState(books[0]?.id ?? ''),
    [style, customize] = useState(false),
    [locked, lock] = useState<Tool>()
  const selected = books.find((b) => b.id === id)
  const boardCount = books.reduce((n, b) => n + b.boards, 0)
  const limits = catalog[plan]
  function open(k: Tool) {
    if (plan === 'wanderer' || (k === 'cosmetics' && plan !== 'legend')) {
      lock(k)
      return
    }
    if (k === 'theme' || k === 'cosmetics') {
      customize(true)
      return
    }
    if (k === 'design') {
      location.assign('/designs')
      return
    }
    if (!selected) {
      location.assign('/novels?new=1')
      return
    }
    location.assign('/novel/' + id + '/' + k)
  }
  return (
    <div className="ed-desk">
      <h2 className="pf-rule">Manuscripts &amp; tools</h2>
      <div className="ed-spread">
        <div className="ed-leaf">
          <BookplateHeader
            author={author}
            edition={edition}
            edit={() => customize(true)}
          />
          <div className="ed-planline">
            <span>
              <Clock3 size={16} /> {limits.history} of daily history
            </span>
            {edition.mode === 'preview' && plan !== 'wanderer' ? (
              <button onClick={() => pick('wanderer')}>End preview</button>
            ) : (
              <button onClick={() => pick(plan)}>Plan details</button>
            )}
          </div>
          {edition.mode === 'stripe-test' && (
            <button
              className="ed-sync"
              onClick={() => location.assign(usagePath + '&checkout=return')}
            >
              Verify test payment or renewal
            </button>
          )}
          {edition.until && (
            <p className="ed-hint">
              Access through{' '}
              {new Date(edition.until * 1000).toLocaleDateString('en-PH', {
                dateStyle: 'long',
              })}
            </p>
          )}
          <h2 className="ed-rule">Library usage</h2>
          <Meter
            name="Novels"
            Icon={BookMarked}
            value={books.length}
            max={limits.novels}
          />
          <Meter
            name="Moodboards"
            Icon={Images}
            value={boardCount}
            max={limits.boards}
          />
          <h2 className="ed-rule">Manuscript usage</h2>
          {selected ? (
            <>
              <label className="ed-select">
                <select
                  aria-label="Select manuscript"
                  value={id}
                  onChange={(e) => select(e.target.value)}
                >
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
                <ChevronsUpDown size={17} />
              </label>
              <Meter
                name="Storage"
                Icon={HardDrive}
                value={selected.bytes}
                max={maxBytes}
                caption={
                  (selected.bytes < 1048576
                    ? Math.max(1, Math.ceil(selected.bytes / 1024)) + ' KB'
                    : (selected.bytes / 1048576).toFixed(2) + ' MB') +
                  ' / 12 MB'
                }
              />
              <Meter
                name="Characters"
                Icon={UsersRound}
                value={selected.characters}
                max={limits.characters}
              />
              <Meter
                name="Chapters"
                Icon={BookOpen}
                value={selected.final}
                max={selected.chapters}
                caption={
                  selected.final +
                  ' of ' +
                  selected.chapters +
                  ' final · Unlimited'
                }
              />
              <p className="ed-footnote">
                Storage includes images, moodboards and manual snapshots in this
                manuscript.
              </p>
            </>
          ) : (
            <a className="ed-secondary" href="/novels?new=1">
              Create your first novel
            </a>
          )}
        </div>
        <div className="ed-leaf">
          <div className="ed-current">
            <button
              onClick={() => pick(plan)}
              aria-label="View current edition"
            >
              <Binding plan={plan} />
            </button>
            <div>
              <p className="ed-kicker">Your edition</p>
              <h2>{limits.name}</h2>
              <p className="ed-price">
                {price(plan)} <span>{term(plan)}</span>
              </p>
              <p>
                {plan === 'wanderer'
                  ? 'The complete writing editor, chapter planner, moodboards and manuscript exports.'
                  : plan === 'legend'
                    ? 'All writing tools and exclusive profile styles.'
                    : 'Full planning tools and extended history.'}
              </p>
            </div>
          </div>
          <h2 className="ed-rule">Writing tools</h2>
          <p className="ed-footnote">
            {selected
              ? 'For ' + selected.title
              : 'Choose a novel to use these tools.'}
          </p>
          <div className="ed-tools">
            {(Object.keys(tools) as Tool[]).map((k) => (
              <FeatureLink key={k} tool={k} plan={plan} open={() => open(k)} />
            ))}
          </div>
        </div>
      </div>
      {style && (
        <Customize
          author={author}
          edition={edition}
          close={() => customize(false)}
          save={(value) => {
            update(value)
            customize(false)
          }}
        />
      )}
      {locked && (
        <Dialog
          title={tools[locked].title}
          className="ed-dialog"
          close={() => lock(undefined)}
        >
          <div className="ed-lock-art">
            <Landscape scene={locked === 'cosmetics' ? 'dragon' : 'towers'} />
            <LockKeyhole size={34} />
          </div>
          <p>{tools[locked].detail}</p>
          <p className="ed-hint">
            {locked === 'cosmetics'
              ? 'Included with Legend for ₱2,500 lifetime.'
              : 'Included with Storyteller for ₱149 a month and Legend for ₱2,500 lifetime.'}
          </p>
          <a className="ed-primary" href="/plans">
            Compare editions <ArrowRight size={16} />
          </a>
        </Dialog>
      )}
    </div>
  )
}

export default function Editions({
  author,
  logout,
  go,
  plansPage,
  updateAuthor,
  updateIdentity,
}: NavProps & {
  plansPage: boolean
  updateAuthor: (e: Edition) => void
  updateIdentity: (name: string, photo: string) => void
}) {
  const [editing, customize] = useState(false)
  const [usage, set] = useState<Usage>(),
    [error, fail] = useState(''),
    [pick, select] = useState<Plan>(),
    [success, stamp] = useState<Plan>(),
    [retry, reload] = useState(0)
  useOpening(!usage && !error ? 'profile' : null)
  function apply(edition: Edition) {
    set((prev) => prev && { ...prev, edition })
    updateAuthor(edition)
  }
  useEffect(() => {
    let active = true
    const verify =
      new URLSearchParams(location.search).get('checkout') === 'return'
    async function load() {
      if (verify) await api('membership/verify', 'POST')
      const data = await api<Usage>('membership')
      if (!active) return
      set(data)
      updateAuthor(data.edition)
      if (verify) {
        history.replaceState(null, '', usagePath)
        stamp(data.edition.plan)
      }
    }
    load().catch((e) => {
      if (active) fail(message(e))
    })
    return () => {
      active = false
    }
  }, [retry])
  const closeSuccess = () => {
    stamp(undefined)
    if (plansPage) go(usagePath)
  }
  return (
    <main className={plansPage ? 'ed-page' : 'ed-page pf-page'}>
      {(plansPage || error) && (
        <StudioNav author={author} logout={logout} go={go} />
      )}
      {error ? (
        <div className="ed-desk" role="alert">
          {error}{' '}
          <button
            className="ed-secondary"
            onClick={() => {
              fail('')
              reload(retry + 1)
            }}
          >
            Try again
          </button>{' '}
          <a href={usagePath}>Return to usage</a>
        </div>
      ) : (
        usage &&
        (plansPage ? (
          <Comparison edition={usage.edition} pick={select} />
        ) : (
          <Profile
            author={author}
            go={go}
            logout={logout}
            usage={usage}
            update={apply}
            refresh={async () => {
              const data = await api<Usage>('membership')
              set(data)
              updateAuthor(data.edition)
            }}
            updateIdentity={updateIdentity}
            preview={(data) => (
              <BookplateView
                data={data}
                author={author}
                edition={usage.edition}
                edit={() => customize(true)}
              />
            )}
          >
            <Dashboard
              usage={usage}
              author={author}
              update={apply}
              pick={select}
            />
          </Profile>
        ))
      )}
      {pick && (
        <Checkout
          plan={pick}
          edition={usage?.edition}
          close={() => select(undefined)}
          updated={(e) => {
            select(undefined)
            apply(e)
            if (e.plan !== 'wanderer') stamp(e.plan)
            else if (plansPage) go(usagePath)
          }}
        />
      )}
      {editing && usage && (
        <Customize
          author={author}
          edition={usage.edition}
          close={() => customize(false)}
          save={(e) => {
            apply(e)
            customize(false)
          }}
        />
      )}
      {success && (
        <Dialog
          title={
            usage?.edition.mode === 'preview'
              ? 'Edition preview'
              : 'Payment verified'
          }
          className="ed-dialog"
          close={closeSuccess}
        >
          <Celebration
            plan={success}
            preview={usage?.edition.mode === 'preview'}
          />
          <button className="ed-primary" onClick={closeSuccess}>
            View usage &amp; plan
          </button>
        </Dialog>
      )}
    </main>
  )
}
