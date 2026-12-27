import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import {
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  ExternalLink,
  File,
  Gauge,
  GraduationCap,
  Image,
  Lightbulb,
  LogOut,
  Moon,
  Palette,
  PenTool,
  Pencil,
  ScrollText,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
  LibraryBig,
  BookOpenText,
} from 'lucide-react'
import { api, message, type Author } from './model'
import { Dialog } from './shared'
import { darkThemes, usePreferences, useSavePreferences } from './preferences'
import { AuthorDetails, usePrintAuthor } from './designs/AuthorDetails'
import type { HomeData } from './home/desk'
import './studio-nav.css'
import {Seal} from './editions/Engraving'
import {usagePath} from './editions/types'
import plans from './editions/plans.json'
import ModeSwitch, { currentMode, modes } from './ModeSwitch'

const Guides = lazy(() => import('./guides/Guides'))

export type NavProps = {
  author: Author
  logout: () => void
  onProfile?: () => void
  novel?: string
  go: (url: string) => void
  children?: ReactNode
}

const links = [
  ['/novels', 'Novels', BookOpen],
  ['/designs', 'Designer', PenTool],
  ['/globalnotes', 'Notes', File],
  ['/community/connect', 'Community', Users],
] as const

function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem('crosstales:' + key) ?? fallback
  } catch {
    return fallback
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem('crosstales:' + key, value)
  } catch {
    /* Optional device preference */
  }
}

export default function StudioNav(props: NavProps) {
  const identity = usePrintAuthor()
  return <StudioNavWithProfile {...props} identity={identity} />
}

export function StudioNavWithProfile({
  author,
  logout,
  onProfile,
  novel,
  go,
  children,
  identity,
}: NavProps & { identity: ReturnType<typeof usePrintAuthor> }) {
  const { data: profile, error, reload, loading } = identity
  const popover = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<'mode' | 'profile' | 'bell'>()
  // The last menu stays on the page while it fades out.
  const [shown, keep] = useState(menu)
  if (menu && menu !== shown) keep(menu)
  const mode = currentMode()
  const [, modeName, , , ModeIcon] = mode
  const [panel, show] = useState('')
  // Stays undefined until the first opening, so the text only loads on request.
  const [guides, openGuides] = useState<boolean>()
  const unreadKey = 'read:designer-1:' + author.email
  const [unread, mark] = useState(() => preference(unreadKey, '') !== 'yes')
  const prefs=usePreferences()
  const saveAppearance=useSavePreferences()
  const night=prefs.follow ? matchMedia('(prefers-color-scheme: dark)').matches : darkThemes.includes(author.edition?.style.theme || '')
  const [modeError,reportMode]=useState('')
  const path = location.pathname
  const initial = (profile.penName || author.name).trim()[0]?.toUpperCase()
  const picture = author.accountPhoto || profile.photo
  const avatar = picture ? <img alt="" src={picture} /> : initial
  const edition = author.edition
  const plan = edition?.plan ?? 'wanderer'

  function dismiss() {
    if (menu) trigger.current?.focus()
    setMenu(undefined)
  }
  function toggle(name: typeof menu) {
    return (e: MouseEvent<HTMLButtonElement>) => {
      trigger.current = e.currentTarget
      setMenu(menu === name ? undefined : name)
    }
  }
  function open(label: string) {
    dismiss()
    if (label === 'Changelog') {
      mark(false)
      remember(unreadKey, 'yes')
    }
    if (label === 'Settings' && onProfile) onProfile()
    else show(label)
  }
  function visit(url: string) {
    setMenu(undefined)
    go(url)
  }
  useEffect(() => {
    if (!menu) return
    function outside(e: Event) {
      if (!popover.current?.contains(e.target as Node)) setMenu(undefined)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        dismiss()
      }
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [menu])
  return (
    <>
      <header className="paper-nav">
        <nav aria-label="Studio">
          <button
            className="paper-home"
            aria-label="Home"
            title="Home"
            onClick={() => visit('/home')}
          >
            <img alt="" src="/brand/swords.svg" width="32" height="32" />
            <span>CrosSTales</span>
          </button>
          {mode === modes[0] && links.map(([url, label, Icon]) => {
            const selected =
              path === url ||
              path.startsWith(url + '/') ||
              (url === '/novels' && (novel || path === '/library'))
            return (
              <button
                key={url}
                aria-label={
                  label === 'Novels'
                    ? 'Library'
                    : label === 'Notes'
                      ? 'Global Notes'
                      : label
                }
                aria-current={selected ? 'page' : undefined}
                title={label}
                onClick={() => visit(url)}
              >
                <Icon />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
        <div className="paper-account">
          {children}
          <div className="account-triggers" ref={popover}>
            <div className="mode-menu">
              <button
                aria-label={'Mode: ' + modeName}
                aria-expanded={menu === 'mode'}
                onClick={toggle('mode')}
              >
                <ModeIcon size={16} />
                <span>{modeName}</span>
                <ChevronDown size={15} />
              </button>
              {shown === 'mode' && (
                <section
                  className="account-popup"
                  data-open={menu === 'mode'}
                  aria-label="Switch mode"
                >
                  {modes.map((m) => {
                    const [id, label, url, hint, Icon] = m
                    return (
                      <button
                        key={id}
                        aria-current={m === mode}
                        onClick={() => (path === url ? dismiss() : visit(url))}
                      >
                        <i>
                          <Icon />
                        </i>
                        <span>
                          {label}
                          <small>{hint}</small>
                        </span>
                        {m === mode && <Check />}
                      </button>
                    )
                  })}
                </section>
              )}
            </div>
            <button
              className="paper-round"
              aria-label="Progress"
              data-tip="Progress"
              onClick={() => visit('/progress')}
            >
              <TrendingUp size={20} />
            </button>
            <button
              className="paper-round"
              aria-label="Guides and blog"
              data-tip="Guides and blog"
              aria-haspopup="dialog"
              aria-expanded={!!guides}
              onClick={() => openGuides(true)}
            >
              <GraduationCap size={20} />
            </button>
            <button
              className="paper-bell"
              aria-label={unread ? 'Notifications (1 unread)' : 'Notifications'}
              data-tip="Notifications"
              aria-expanded={menu === 'bell'}
              onClick={toggle('bell')}
            >
              <Bell size={20} />
              {unread && <b>1</b>}
            </button>
            <button
              className="paper-profile"
              aria-label="Open profile menu"
              data-tip="Your account"
              aria-expanded={menu === 'profile'}
              onClick={toggle('profile')}
            >
              <span>{avatar}</span>
              {unread && <i />}
            </button>
            {shown === 'bell' && (
              <section
                className="account-popup alert-box"
                data-open={menu === 'bell'}
                aria-label="Notifications"
              >
                <strong>Notifications</strong>
                <button onClick={() => open('Changelog')}>
                  <ScrollText />
                  <span>
                    Book Designer is now available.
                    <br />
                    <small>See what’s new in CrosSTales</small>
                  </span>
                  {unread && <b>New</b>}
                </button>
                {unread ? (
                  <button
                    onClick={() => {
                      mark(false)
                      remember(unreadKey, 'yes')
                    }}
                  >
                    <Check />
                    Mark as read
                  </button>
                ) : (
                  <small>You’re all caught up.</small>
                )}
              </section>
            )}
            {shown === 'profile' && (
              <section
                className="account-popup"
                data-open={menu === 'profile'}
                aria-label="Profile menu"
              >
                <div className={'ex-libris ed-profile-'+(edition?.style.banner || 'valley')}>
                  <small>EX LIBRIS</small>
                  <button
                    className="account-settings"
                    aria-label="Settings"
                    data-tip="Settings"
                    onClick={() => open('Settings')}
                  >
                    <Settings />
                  </button>
                  <div className="bookplate">
                    <span className={'seal '+(edition?.style.frame || 'plain')}>{avatar}</span>
                    <div>
                      <button
                        className="account-name"
                        title="View profile"
                        onClick={() => visit('/profile')}
                      >
                        {author.name} {plan!=='wanderer'&&<Seal plan={plan}/>}
                      </button>
                      <button
                        className="pen-choice"
                        onClick={() => open('Author details')}
                      >
                        {profile.penName || 'Anonymous author'}
                        <Pencil />
                      </button>
                      <button
                        className="edition"
                        onClick={() => open('Changelog')}
                      >
                        {edition?.style.title || 'Author'} · CrosSTales
                      </button>
                    </div>
                  </div>
                </div>
                {modeError&&<p role="alert">{modeError}</p>}
                <ModeSwitch go={visit}/>
                <div className="account-icons">
                  <button
                    aria-label="Community"
                    data-tip="Community"
                    onClick={() => visit('/community/connect')}
                  >
                    <UserPlus />
                  </button>
                  <button
                    role="switch"
                    aria-label="Dark mode"
                    aria-checked={night}
                    data-tip="Dark mode"
                    onClick={() =>
                      saveAppearance({theme:night?'parchment':'dark',follow:false}).then(()=>reportMode('')).catch(e=>reportMode(message(e)))
                    }
                  >
                    <Moon />
                  </button>
                  <button
                    aria-label="Appearance"
                    data-tip="Appearance"
                    onClick={() => visit('/profile/me')}
                  >
                    <Palette />
                  </button>
                  <button
                    aria-label="Book designs"
                    data-tip="Book designs"
                    onClick={() => visit('/designs')}
                  >
                    <BookOpenText />
                  </button>
                  <button
                    aria-label="My novels"
                    data-tip="My novels"
                    onClick={() => visit('/novels')}
                  >
                    <LibraryBig />
                  </button>
                  <button
                    aria-label="Cover gallery"
                    data-tip="Cover gallery"
                    onClick={() => open('Cover gallery')}
                  >
                    <Image />
                  </button>
                </div>
                <div className="account-grid">
                  <button onClick={() => visit('/progress')}>
                    <TrendingUp />
                    Progress
                  </button>
                  <button
                    className="account-guides"
                    onClick={() => {
                      dismiss()
                      openGuides(true)
                    }}
                  >
                    <GraduationCap />
                    Guides and blog
                  </button>
                  <button onClick={() => open('Feature requests')}>
                    <Lightbulb />
                    Feature requests
                  </button>
                  <button
                    className={unread ? 'fresh' : ''}
                    onClick={() => open('Changelog')}
                  >
                    <ScrollText />
                    Changelog{unread && <b>NEW</b>}
                  </button>
                  <button onClick={() => open('Help & support')}>
                    <CircleHelp />
                    Help &amp; support
                    <ExternalLink size={12} />
                  </button>
                </div>
                <button className="account-profile-link" onClick={() => visit('/profile')}>View profile</button>
                <button
                  className="account-plan"
                  onClick={() => visit(usagePath)}
                >
                  <Gauge />
                  Usage &amp; plan <strong>{plans[plan].name}</strong>
                </button>
                <button
                  className="account-exit"
                  onClick={() => {
                    dismiss()
                    logout()
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </section>
            )}
          </div>
        </div>
      </header>
      {guides !== undefined && (
        <Suspense>
          <Guides open={guides} close={() => openGuides(false)} />
        </Suspense>
      )}
      {panel &&
      (panel === 'Author details' || panel === 'Settings') &&
      !error ? (
        loading ? (
          <Dialog title={panel} close={() => show('')}>
            <p role="status">Loading author details…</p>
          </Dialog>
        ) : (
          <AuthorDetails
            author={author}
            initial={profile}
            saved={identity.saved}
            close={() => show('')}
          />
        )
      ) : (
        panel && (
          <NavPanel
            panel={panel}
            close={() => show('')}
            go={visit}
            error={error}
            reload={reload}
          />
        )
      )}
    </>
  )
}

function NavPanel({
  panel,
  close,
  go,
  error,
  reload,
}: {
  panel: string
  close: () => void
  go: (url: string) => void
  error: string
  reload: () => void
}) {
  const [desk, set] = useState<HomeData>()
  const [failure, fail] = useState('')
  const [busy, wait] = useState(false)
  const [sent, done] = useState(false)
  const covers = panel === 'Cover gallery'
  useEffect(() => {
    if (covers)
      api<HomeData>('home?desk=1')
        .then(set)
        .catch((e) => fail(message(e)))
  }, [covers])
  return (
    <Dialog className="nav-info" title={panel} close={close}>
      {failure && <p role="alert">{failure}</p>}
      {error && ['Author details', 'Settings'].includes(panel) && (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      )}
      {covers && !desk && !failure && <p role="status">Loading…</p>}
      {covers && desk && (
        <div className="cover-list">
          {!desk.shelf.length && <p>Add your first novel in Novels.</p>}
          {desk.shelf.map((n) => (
            <button
              key={n.id}
              onClick={() => go('/novel/' + n.id + '/chapters')}
            >
              <img src={n.cover || '/art/novel-cover.webp'} alt="" />
              {n.title}
            </button>
          ))}
        </div>
      )}
      {panel === 'Feature requests' &&
        (sent ? (
          <p role="status">Idea saved on this installation.</p>
        ) : (
          <form
            className="fields"
            onSubmit={async (e) => {
              e.preventDefault()
              const idea = new FormData(e.currentTarget).get('idea')
              wait(true)
              fail('')
              try {
                await api('feedback', 'POST', { idea })
                done(true)
              } catch (err) {
                fail(message(err))
              } finally {
                wait(false)
              }
            }}
          >
            <label>
              Suggest a change for this local installation
              <textarea name="idea" required minLength={5} maxLength={2000} />
            </label>
            <button disabled={busy} className="primary">
              Save locally
            </button>
          </form>
        ))}
      {panel === 'Changelog' && (
        <>
          <p>Returning writers go straight to their workspace. When you sign out, the journal closes and reopens to Sign In.</p>
          <p>
            Book Designer now has its own gallery. Create several designs from
            one novel, choose a trim size and typeface, then arrange chapters
            for each edition.
          </p>
          <button
            className="primary"
            onClick={() => {
              close()
              go('/designs')
            }}
          >
            Open Designer
          </button>
        </>
      )}
      {panel === 'Help & support' && (
        <>
          <p>
            Choose Novels to write. Designer makes separate print layouts.
            Global Notes keeps ideas outside a manuscript.
          </p>
          <p>
            For a save conflict, download the draft before reloading. Use
            Feature requests to leave feedback on this installation.
          </p>
        </>
      )}
    </Dialog>
  )
}
