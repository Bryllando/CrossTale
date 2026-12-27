import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/poppins/latin-400.css'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/lato/latin-400.css'
import '@fontsource/lato/latin-700.css'
import '@fontsource/poppins/latin-600.css'
import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-700.css'
import '@fontsource/playfair-display/latin-400.css'
import '@fontsource/playfair-display/latin-600.css'
import '@fontsource/playfair-display/latin-700.css'
import '@fontsource/playfair-display/latin-600-italic.css'
import './styles.css'
import './landing.css'
import './studio.css'
import './chapters.css'
import { afterSignIn, api, ApiError, message, type Author } from './model'
import Landing from './Landing'
import Book from './Book'
import { enterJournal, leaveJournal } from './journal'
import Library from './Library'
import { PreferenceProvider } from './preferences'
import { StudioTips } from './profile/Guidance'

import Onboarding from './Onboarding'
import Home from './Home'
import Designs from './designs/Designs'
import GlobalNotes from './GlobalNotes'
import SharedBooks from './SharedBooks'
import { rememberMode } from './ModeSwitch'
import './editions/editions.css'
import { Brand } from './shared'
import { Opening, releaseBootCover, RouteBoundary } from './opening'

const Studio = lazy(() => import('./Studio'))
const Editions = lazy(() => import('./editions/Editions'))
const Progress = lazy(() => import('./progress/Progress'))
const Pricing = lazy(() =>
  import('./editions/Editions').then(({ Pricing }) => ({ default: Pricing })),
)

const pathname = () => location.pathname.replace(/\/+$/, '') || '/'
function App() {
  // Undefined means the session has not been checked. Only null confirms a guest.
  const [path, setPath] = useState(pathname),
    [author, setAuthor] = useState<Author | null>(),
    [signedOut, setSignedOut] = useState(false),
    [error, setError] = useState('')
  function navigate(next: string, replace = false) {
    if (replace) history.replaceState(null, '', next)
    else history.pushState(null, '', next)
    setSignedOut(false)
    setPath(pathname())
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const back = () => {
      setSignedOut(false)
      setPath(pathname())
    }
    const restore = (event: PageTransitionEvent) => {
      if (
        event.persisted &&
        document.querySelector(
          '.workspace, .desk, .library-page, .studio-collection, .ed-page',
        )
      )
        location.reload()
    }
    window.addEventListener('pageshow', restore)
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  const originalNovel = /^\/novels\/([a-f\d-]+)$/i.exec(path)
  const novel =
    /^\/novel\/([a-f\d-]+)\/(chapters|characters|relationships|notes|planner|moodboard|analyzer|timeline|atlas|insights|revisions|book-design|chapter\/([a-f\d-]+)\/editor)$/i.exec(
      path,
    )
  const novelId = novel?.[1] || originalNovel?.[1]
  const library = ['/library', '/novels'].includes(path)
  const home = ['/home', '/dashboard'].includes(path)
  const design = /^\/designs(?:\/([a-f\d-]+))?$/i.exec(path)
  const collection = path === '/globalnotes' || path === '/community/connect'
  const membership =
    path === '/profile' || path === '/profile/me' || path === '/plans'
  const shared = /^\/(editing|reading)(?:\/([a-f\d-]+))?$/i.exec(path)
  const accountPage = ['/studio', '/signin', '/signup'].includes(path)
  const progress = path === '/progress'
  const protectedPage =
    membership ||
    progress ||
    library ||
    home ||
    !!design ||
    collection ||
    !!shared ||
    path === '/onboarding' ||
    !!novelId
  useLayoutEffect(() => {
    if (!protectedPage && !accountPage) releaseBootCover()
  }, [protectedPage, accountPage])
  useEffect(() => {
    let active = true
    if (!protectedPage && (!accountPage || author === null)) return
    setError('')
    api<Author>('session')
      .then((u) => {
        if (!active) return
        setAuthor(u)
        if (!u.onboarded && path !== '/onboarding')
          navigate('/onboarding', true)
        else if (u.onboarded && (!protectedPage || path === '/onboarding')) {
          navigate(afterSignIn('/novels'), true)
        }
      })
      .catch((e) => {
        if (!active) return
        if (e instanceof ApiError && e.status === 401) {
          setAuthor(null)
          if (protectedPage) {
            if (path !== '/onboarding') {
              try {
                const board = new URLSearchParams(location.search).get('board')
                const suffix =
                  path.endsWith('/moodboard') &&
                  board &&
                  /^[a-f\d-]+$/i.test(board)
                    ? '?board=' + board
                    : path === '/profile' &&
                        location.search === '?tab=preferences'
                      ? location.search
                      : ''
                sessionStorage.setItem('crosstales:after-signin', path + suffix)
              } catch {}
            }
            navigate('/signin', true)
          }
        } else setError(message(e))
      })
    return () => {
      active = false
    }
  }, [novelId || path])
  useEffect(() => {
    if (progress) return // It names the tab after its own section.
    if (protectedPage && !membership) rememberMode(path)
    document.title =
      (path === '/'
        ? 'Writing software for novelists'
        : path === '/studio'
          ? 'Welcome'
          : path === '/pricing' || path === '/plans'
            ? 'Editions'
            : membership
              ? 'Profile'
              : design
                ? 'Book Designer'
                : path === '/globalnotes'
                  ? 'Global Notes'
                  : shared
                    ? shared[1][0].toUpperCase() + shared[1].slice(1)
                    : library
                    ? 'Your library'
                    : novelId
                      ? 'Writing studio'
                      : path.slice(1).replaceAll('-', ' ')) + ' | CrosSTales'
  }, [path])
  if (path === '/') return <Landing />
  if (path === '/pricing') return <Pricing />
  if ((protectedPage && !author) || (accountPage && author !== null))
    return !error ? (
      <Opening phase="profile" />
    ) : (
      <main className="load-page">
        <Brand />
        <p role="alert">{error}</p>
        {error && (
          <button className="outline" onClick={() => location.reload()}>
            Try again
          </button>
        )}
      </main>
    )
  if (accountPage || path === '/forgot-password' || path === '/reset-password')
    return (
      <Book
        fromLogout={signedOut}
        path={path}
        navigate={navigate}
        signedIn={() => {
          if (path === '/signin') enterJournal()
          setAuthor(undefined)
          navigate('/onboarding', true)
        }}
      />
    )
  const logout = async () => {
    try {
      await api('signout', 'POST')
      leaveJournal(() => {
        setAuthor(null)
        navigate('/signin', true)
        setSignedOut(true)
      })
    } catch (e) {
      window.alert(message(e))
    }
  }
  function go(url: string) {
    if (
      ![
        '/profile',
        '/profile/me',
        '/profile?tab=usage',
        '/profile?tab=friends',
        '/plans',
        '/home',
        '/progress',
        '/novels',
        '/novels?new=1',
        '/globalnotes',
        '/community/connect',
        '/designs',
      ].includes(url) &&
      !/^\/(designs\/[a-f\d-]+|(editing|reading)(\/[a-f\d-]+)?)$/i.test(url)
    )
      return location.assign(url)
    if (path !== url) navigate(url)
    else window.scrollTo(0, 0)
  }
  if (!author) return studioPage()
  const identity = author.email
  return (
    <PreferenceProvider
      path={path}
      key={identity}
      edition={author.edition}
      update={(edition) =>
        setAuthor((current) =>
          current?.email === identity ? { ...current, edition } : current,
        )
      }
    >
      {studioPage()}
      {protectedPage && author.onboarded && <StudioTips path={path} />}
    </PreferenceProvider>
  )
  function studioPage() {
    if (membership && author)
      return (
        <Editions
          key={path}
          author={author}
          logout={logout}
          go={go}
          plansPage={path === '/plans'}
          updateIdentity={(name, accountPhoto) =>
            setAuthor(
              (current) => current && { ...current, name, accountPhoto },
            )
          }
          updateAuthor={(edition) =>
            setAuthor((current) => current && { ...current, edition })
          }
        />
      )
    if (home && author) return <Home author={author} logout={logout} go={go} />
    if (progress && author) return <Progress author={author} go={go} />
    if (author && design)
      return (
        <Designs
          key={path}
          author={author}
          logout={logout}
          go={go}
          designId={design[1]}
        />
      )
    if (author && collection)
      return (
        <GlobalNotes
          key={path}
          author={author}
          logout={logout}
          go={go}
          community={path === '/community/connect'}
        />
      )
    if (author && shared)
      return (
        <SharedBooks
          author={author}
          logout={logout}
          go={go}
          mode={shared[1].toLowerCase() as 'editing' | 'reading'}
          book={shared[2]}
        />
      )
    if (library && author)
      return (
        <Library
          go={go}
          author={author}
          open={(id) => location.assign('/novel/' + id + '/chapters')}
          logout={logout}
        />
      )
    if (novelId && author)
      return (
        <Studio
          key={novelId}
          navigate={navigate}
          author={author}
          logout={logout}
          id={novelId}
          route={novel?.[2] || 'legacy'}
          activeChapter={novel?.[3]}
        />
      )
    if (path === '/onboarding' && author)
      return (
        <Onboarding
          author={author}
          onComplete={(destination) => {
            // Keep the celebration alive while the studio loads the saved profile.
            setAuthor(undefined)
            navigate(destination, true)
          }}
        />
      )
    return (
      <main className="load-page">
        <Brand />
        <h1>Page not found</h1>
        <a className="outline" href="/studio">
          Open the studio
        </a>
      </main>
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <RouteBoundary>
    <Suspense fallback={<Opening phase="profile" />}>
      <App />
    </Suspense>
  </RouteBoundary>,
)
