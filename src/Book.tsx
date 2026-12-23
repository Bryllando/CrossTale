import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { api, message, type Author } from './model'
import { Brand, Dialog, Policy, Rule } from './shared'
import { frameJournal } from './journal'
import {
  animatePaper,
  fanPages,
  OpeningPages,
  TurningPage,
} from './TurningPage'

import { Eye, EyeOff, LoaderCircle } from 'lucide-react'
import '@fontsource/playfair-display/latin-500-italic.css'
import './book.css'

const features = [
  'Novel Management',
  'Chapter Management',
  'Character Management',
  'Relationship Visualizer',
  'Novel Analyzer',
  'Multi Device Platform',
]
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI']
function Stamp() {
  const ring = useId()
  return (
    <svg className="stamp" viewBox="0 0 144 144" aria-hidden="true">
      <defs>
        <path
          id={ring}
          d="M 72,72 m -53,0 a 53,53 0 1,1 106,0 a 53,53 0 1,1 -106,0"
        />
      </defs>
      <g stroke="currentColor" fill="none">
        <circle cx="72" cy="72" r="68" strokeWidth="2.3" />
        <circle cx="72" cy="72" r="64" />
        <circle cx="72" cy="72" r="40" strokeWidth="1.5" />
      </g>
      <g
        textAnchor="middle"
        fill="currentColor"
        fontFamily="Cinzel, Georgia, serif"
      >
        <text fontSize="11.5" letterSpacing="1.5">
          <textPath href={'#' + ring} startOffset="50%" textLength="325">
            FREE TO USE FOREVER · NO CREDIT CARD ·{' '}
          </textPath>
        </text>
        <text x="72" y="72" fontSize="21" fontWeight="bold" letterSpacing="2">
          FREE
        </text>
        <text x="72" y="88" fontSize="9.5" letterSpacing="3">
          FOREVER
        </text>
      </g>
    </svg>
  )
}

// The left-hand folio determines the direction, including Back and Forward.
const folios: Record<string, number> = {
  '/studio': 0,
  '/signin': 2,
  '/signup': 4,
  '/forgot-password': 10,
  '/reset-password': 16,
}
const motionQuery =
  '(min-width: 1024px) and (prefers-reduced-motion: no-preference)'

// During a turn the earlier left page and the later right page sit beneath
// the same opaque sheet. Reversing it keeps both pages in place.
function usePageTurn(path: string) {
  const leaf = useRef<SVGSVGElement>(null)
  const [spread, setSpread] = useState({ path, outgoing: '' })
  if (spread.path !== path) {
    setSpread({
      path,
      outgoing: matchMedia(motionQuery).matches ? spread.path : '',
    })
  }
  const { outgoing } = spread
  const forward = !!outgoing && folios[path] > folios[outgoing]
  useLayoutEffect(() => {
    const sheet = leaf.current
    if (!sheet || !outgoing) return
    const media = matchMedia(motionQuery)
    let active = true
    const finish = () => {
      if (active) setSpread({ path, outgoing: '' })
    }
    const { flip, stop } = animatePaper(sheet, forward)
    void flip.finished.then(finish, finish)
    media.addEventListener('change', finish)
    return () => {
      active = false
      stop()
      media.removeEventListener('change', finish)
    }
  }, [path, outgoing, forward])
  return {
    leaf,
    turn: !outgoing ? undefined : forward ? 'forward' : 'back',
    leftPage: forward ? outgoing : path,
    rightPage: outgoing && !forward ? outgoing : path,
    pair: [path, outgoing].sort().join(':'),
  }
}

type Phase = 'closing' | 'closed' | 'opening'

function Cover({
  phase,
  closed,
  finish,
}: {
  phase: Phase
  closed: () => void
  finish: () => void
}) {
  const [ready, setReady] = useState(phase === 'closing')
  const stack = useRef<HTMLDivElement>(null)
  const jacket = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ready || phase === 'closed') return
    const lid = jacket.current
    const cover = lid?.getAnimations()[0]
    if (!lid || !cover || !stack.current) {
      finish()
      return
    }
    const resetFrame =
      phase === 'closing' ? frameJournal(lid.parentElement!) : undefined
    const stop = fanPages(stack.current, cover)
    return () => {
      stop()
      resetFrame?.()
    }
  }, [ready, phase, finish])
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const desktop = matchMedia('(min-width: 1024px)')
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish()
    }
    const skip = () => {
      if (motion.matches) finish()
    }
    // A failed image request must never leave the account form blocked.
    const deadline = ready ? undefined : window.setTimeout(finish, 1500)
    window.addEventListener('keydown', escape)
    motion.addEventListener('change', skip)
    desktop.addEventListener('change', finish)
    return () => {
      clearTimeout(deadline)
      window.removeEventListener('keydown', escape)
      motion.removeEventListener('change', skip)
      desktop.removeEventListener('change', finish)
    }
  }, [finish, ready])
  return (
    <>
      <OpeningPages ref={stack} />
      <div
        className="book-jacket"
        ref={jacket}
        data-ready={(ready && phase !== 'closed') || undefined}
        aria-hidden="true"
        onAnimationEnd={(e) => {
          if (e.target !== e.currentTarget) return
          if (phase === 'closing') closed()
          else if (phase === 'opening') finish()
        }}
      >
        <div className="jacket-front">
          <picture>
            <source
              media="(max-width: 1023px)"
              srcSet="/art/traveller-journal.svg"
            />
            <img
              src="/art/traveller-journal.png"
              width="1122"
              height="1402"
              fetchPriority="high"
              alt=""
              onLoad={() => setReady(true)}
              onError={finish}
            />
          </picture>
        </div>
        <div className="jacket-inside" />
      </div>
    </>
  )
}

function GoogleButton({
  signup,
  enabled,
  busy,
}: {
  signup: boolean
  enabled: boolean
  busy: boolean
}) {
  const [explain, setExplain] = useState(false)
  const label = (
    <>
      <img src="/brand/google.svg" width="20" height="20" alt="" />
      {signup ? 'Sign Up' : 'Sign In'} with Google
    </>
  )
  return (
    <>
      {enabled && !busy ? (
        <a className="provider" href="/api/auth/google">
          {label}
        </a>
      ) : (
        <button
          className="provider"
          type="button"
          aria-haspopup="dialog"
          disabled={busy}
          onClick={() => setExplain(true)}
        >
          {label}
        </button>
      )}
      <div className="or-line">or</div>
      {explain && (
        <Dialog
          title="Google sign-in is unavailable"
          close={() => setExplain(false)}
        >
          <p>
            This studio hasn’t connected to Google yet. You can still{' '}
            {signup ? 'create an account' : 'sign in'} with your email address
            and password.
          </p>
          <button
            type="button"
            className="primary mt-5"
            onClick={() => {
              setExplain(false)
              requestAnimationFrame(() =>
                document.getElementById('email')?.focus(),
              )
            }}
          >
            Continue with email
          </button>
        </Dialog>
      )}
    </>
  )
}

function IllustratedPage({ path }: { path: string }) {
  const welcome = path === '/studio'
  const signup = path === '/signup'
  const recovery = path === '/forgot-password' || path === '/reset-password'
  return (
    <div className="book-sheet">
      <section className="book-left">
        <header className="running-head">
          <span>CrosSTales Studio</span>
          <span>
            {welcome
              ? 'Title page'
              : signup
                ? 'Prologue'
                : recovery
                  ? 'A lost key'
                  : 'Your bookmark'}
          </span>
        </header>
        <h1>
          {welcome ? (
            <>
              <i>Free</i> To Use Forever
            </>
          ) : signup ? (
            <>
              Join <i>CrosSTales</i>
            </>
          ) : recovery ? (
            <>
              {path === '/reset-password' ? 'New' : 'Forgot'} <i>Password?</i>
            </>
          ) : (
            <>
              Welcome <i>Back</i>
            </>
          )}
        </h1>
        <div className="plate">
          <div className="plate-image">
            <img
              src="/art/manuscript.png"
              width="574"
              height="567"
              alt="A manuscript, an inkwell, stacked books and a quill"
            />
            {(welcome || signup) && <Stamp />}
          </div>
        </div>
        <div className="contents">
          <Rule />
          {welcome ? (
            <ol>
              {features.map((f, i) => (
                <li key={f}>
                  <span>{f}</span>
                  <b />
                  <small>{roman[i]}</small>
                </li>
              ))}
            </ol>
          ) : (
            <div className="left-caption">
              <strong>
                {signup
                  ? 'Start Your Writing Journey Today'
                  : recovery
                    ? 'Find Your Way Back'
                    : 'Continue Your Writing Journey'}
              </strong>
              <p>
                {signup
                  ? 'Free forever — no credit card required'
                  : recovery
                    ? 'Recover access to your studio'
                    : 'Organize novels, chapters & characters in one place'}
              </p>
            </div>
          )}
        </div>
        <span className="folio" aria-hidden="true">
          {welcome ? 'ii' : folios[path]}
        </span>
      </section>
    </div>
  )
}

function PasswordField({
  confirm = false,
  create,
}: {
  confirm?: boolean
  create: boolean
}) {
  const [visible, setVisible] = useState(false)
  const name = confirm ? 'confirm' : 'password'
  const label = confirm ? 'Confirm Password' : 'Password'
  const action = visible ? 'Hide' : 'Show'
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="book-field">
      <label htmlFor={name}>{label}</label>
      <div className="password-wrap">
        <input
          id={name}
          type={visible ? 'text' : 'password'}
          name={name}
          placeholder={
            confirm
              ? 'Confirm your password'
              : create
                ? 'Create a password'
                : 'Enter your password'
          }
          autoComplete={create ? 'new-password' : 'current-password'}
          minLength={create ? 8 : 1}
          maxLength={256}
          required
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={
            action + (confirm ? ' password confirmation' : ' password')
          }
          aria-controls={name}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export default function Book({
  path: target,
  fromLogout,
  navigate,
  signedIn,
}: {
  path: string
  fromLogout: boolean
  navigate: (p: string) => void
  signedIn: (u: Author) => void
}) {
  const { leaf, turn, leftPage, rightPage: path, pair } = usePageTurn(target)
  const welcome = path === '/studio',
    signup = path === '/signup',
    forgot = path === '/forgot-password',
    reset = path === '/reset-password'
  const [options, setOptions] = useState({ google: false, emailReset: false })
  // Switching tabs turns a leaf within this same book. Only entry opens it.
  const [phase, setPhase] = useState<Phase | undefined>(() => {
    if (forgot || reset || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return
    return fromLogout ? 'closing' : 'opening'
  })
  const opening = !!phase
  const finishCover = useCallback(() => setPhase(undefined), [])
  useEffect(() => {
    if (phase !== 'closed') return
    // The opening animation holds the cover still for another 450 ms.
    const timer = window.setTimeout(() => setPhase('opening'), 550)
    return () => window.clearTimeout(timer)
  }, [phase])
  const [notice, setNotice] = useState(''),
    [policy, setPolicy] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  useEffect(() => {
    void api<typeof options>('auth/options')
      .then(setOptions)
      .catch(() => {})
  }, [])
  useEffect(() => {
    const back = () => {
      setPhase(undefined)
      setError('')
      setNotice('')
      setPolicy('')
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  const go = (next: string) => {
    if (next === target) return
    setNotice('')
    setError('')
    navigate(next)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || turn) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError('')
    try {
      if ((signup || reset) && data.password !== data.confirm)
        throw new Error('The two passwords must match.')
      if (forgot) {
        await api('auth/forgot', 'POST', { email: data.email })
        setNotice('If this email is registered, a reset link is on its way.')
        return
      }
      if (reset) {
        await api('auth/reset', 'POST', {
          password: data.password,
          token: location.hash.slice(1),
        })
        go('/signin')
        setNotice('Password updated. Sign in with your new password.')
        return
      }
      signedIn(
        await api<Author>(signup ? 'signup' : 'signin', 'POST', {
          ...data,
          name: String(data.email).split('@')[0].slice(0, 80),
        }),
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main
      className={'book-stage ' + (welcome ? 'title-spread' : 'form-spread')}
    >
      <div className="mobile-imprint">
        <Brand />
      </div>
      <div
        className="book-cover"
        data-turn={turn}
        data-opening={opening || undefined}
        data-closing={phase === 'closing' || undefined}
        data-closed={phase === 'closed' || undefined}
      >
        <div className="book-pages" inert={opening || !!turn}>
          <IllustratedPage key={leftPage} path={leftPage} />
          {turn && (
            <TurningPage key={pair} ref={leaf} forward={turn === 'forward'} />
          )}
          <section className="book-right">
            <Brand />
            <div
              key={path}
              className={'book-invite ' + (welcome ? '' : 'with-form')}
            >
              <h2>
                {welcome
                  ? 'Welcome to CrosSTales!'
                  : signup
                    ? 'Create Account'
                    : forgot || reset
                      ? 'Reset Your Password'
                      : 'Sign In'}
              </h2>
              <p className={welcome ? 'book-motto' : 'auth-intro'}>
                {welcome
                  ? 'Draft, design, publish.'
                  : signup
                    ? 'Start your writing journey today'
                    : forgot
                      ? 'Enter the email you use for CrosSTales'
                      : reset
                        ? 'Choose a new password'
                        : 'Welcome back to CrosSTales'}
              </p>
              {welcome ? (
                <>
                  <Rule />
                  <button className="book-action" onClick={() => go('/signin')}>
                    <span className="desktop-wording">
                      Sign In to CrosSTales
                    </span>
                    <span className="phone-wording">Sign In</span>
                  </button>
                  <button
                    className="phone-create outline"
                    onClick={() => go('/signup')}
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <form
                  className="auth-fields"
                  onSubmit={submit}
                  aria-busy={busy}
                >
                  {!forgot && !reset && (
                    <GoogleButton
                      signup={signup}
                      enabled={options.google}
                      busy={busy}
                    />
                  )}
                  {!reset && (
                    <div className="book-field">
                      <label htmlFor="email">Email Address</label>
                      <input
                        id="email"
                        type="email"
                        name="email"
                        placeholder="Enter your email"
                        autoComplete="email"
                        maxLength={254}
                        required
                      />
                    </div>
                  )}
                  {!forgot && <PasswordField create={signup || reset} />}
                  {(signup || reset) && <PasswordField confirm create />}
                  {error && (
                    <p className="error" role="alert">
                      {error}
                    </p>
                  )}
                  {notice && <p role="status">{notice}</p>}
                  {forgot && !options.emailReset ? (
                    <p className="error">
                      Email recovery is unavailable on this installation.
                      Contact the person who runs this studio.
                    </p>
                  ) : (
                    <button className="book-action" disabled={busy}>
                      {busy && (
                        <LoaderCircle
                          className="book-spinner"
                          size={16}
                          aria-hidden="true"
                        />
                      )}
                      {busy
                        ? 'Please wait…'
                        : signup
                          ? 'Sign Up'
                          : forgot
                            ? 'Send Reset Link'
                            : reset
                              ? 'Set Password'
                              : 'Sign In'}
                    </button>
                  )}
                </form>
              )}
              {!welcome && !signup && !forgot && !reset && (
                <button
                  className="text-link forgot"
                  disabled={busy}
                  onClick={() => go('/forgot-password')}
                >
                  Forgot Password? Tap Here
                </button>
              )}
              <p className="switch-copy" inert={busy}>
                {forgot || reset
                  ? ''
                  : signup
                    ? 'Already have an account?'
                    : "Don't have an account?"}{' '}
                <button
                  onClick={() =>
                    go(signup || forgot || reset ? '/signin' : '/signup')
                  }
                >
                  {forgot || reset
                    ? 'Back to Sign In'
                    : signup
                      ? 'Sign In'
                      : 'Sign Up'}
                </button>
              </p>
            </div>
            <div className="book-footer">
              ©{new Date().getFullYear()} CrosSTales |{' '}
              <button onClick={() => setPolicy('Terms of Service')}>
                Terms of Service
              </button>{' '}
              |{' '}
              <button onClick={() => setPolicy('Privacy Policy')}>
                Privacy Policy
              </button>
            </div>
            <span className="folio" aria-hidden="true">
              {welcome ? 'iii' : folios[path] + 1}
            </span>
          </section>
          <button
            type="button"
            className="ribbon"
            aria-label="Replay book opening"
            title="Replay book opening"
            disabled={busy || !!turn}
            onClick={() => setPhase('opening')}
          />
          {phase && (
            <Cover
              phase={phase}
              closed={() => setPhase('closed')}
              finish={finishCover}
            />
          )}
        </div>
        {!forgot && !reset && (
          <nav
            className="book-tabs"
            aria-label="Account pages"
            inert={busy || opening}
          >
            <button
              aria-current={target === '/signin' ? 'page' : undefined}
              onClick={() => go('/signin')}
            >
              Sign In
            </button>
            <button
              aria-current={target === '/signup' ? 'page' : undefined}
              onClick={() => go('/signup')}
            >
              Sign Up
            </button>
          </nav>
        )}
        {opening && (
          <button
            className="jacket-skip"
            type="button"
            aria-label="Open the journal now"
            onClick={finishCover}
          />
        )}
      </div>
      {policy && <Policy kind={policy} close={() => setPolicy('')} />}
    </main>
  )
}
