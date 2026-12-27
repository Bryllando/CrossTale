import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Contact,
  CreditCard,
  LogOut,
  ReceiptText,
  Settings2,
  Trophy,
  UserRound,
} from 'lucide-react'
import type { NavProps } from '../StudioNav'
import { usePreferences } from '../preferences'
import { useOpening } from '../opening'
import { usePrintAuthor, type PrintAuthor } from '../designs/AuthorDetails'
import { Seal } from '../editions/Engraving'
import type { Usage, Edition } from '../editions/types'
import catalog from '../editions/plans.json'
import { useResource, type Account, Loading, Avatar, Sections } from './shared'
import { AuthorProfile, visibility } from './Identity'
import ProfileInfo from './ProfileInfo'
import type { Part } from './ProfileBook'
import ModeSwitch from '../ModeSwitch'
import Security from './Security'
import Friends, { type Friend } from './Friends'
import { Ledger, Billing, Achievements } from './Ledger'
import Preferences from './Preferences'
import LostLibrary from './LostLibrary'
import './profile.css'
import './profile-navigation.css'

const navigation = [
  ['profile', 'Profile Info', UserRound],
  ['author', 'Author profile', Contact],
  ['preferences', 'Preferences', Settings2],
  ['usage', 'Usage & Plan', CreditCard],
  ['achievements', 'Achievements', Trophy],
  ['billing', 'Billing', ReceiptText],
  ['lost-library', 'Lost Library', BookOpen],
] as const
const subpages = [
  ['profile', 'Profile'],
  ['security', 'Security'],
  ['friends', 'Friends'],
] as const
type Tab = (typeof navigation)[number][0] | (typeof subpages)[number][0]
function current(): Tab {
  const param = new URLSearchParams(location.search).get('tab')
  return (
    [...navigation, ...subpages].find(([id]) => id === param)?.[0] ??
    (/^\/profile\/me\/?$/.test(location.pathname) ? 'preferences' : 'profile')
  )
}

export default function Profile({
  author,
  go,
  logout,
  usage,
  refresh,
  update,
  updateIdentity,
  preview,
  children,
}: NavProps & {
  usage: Usage
  refresh: () => Promise<void>
  update: (e: Edition) => void
  updateIdentity: (name: string, photo: string) => void
  preview: (card: PrintAuthor) => ReactNode
}) {
  const account = useResource<Account>('account')
  const friends = useResource<Friend[]>('account/friends')
  const { navigation: layout } = usePreferences()
  const card = usePrintAuthor()
  // Keep the opening cover until there is a page to reveal under it.
  useOpening(
    card.loading || (!account.data && !account.error) ? 'profile' : null,
  )
  const [tab, select] = useState(current)
  const [part, start] = useState<Part>('pen')
  const [menu, open] = useState(false)
  const { edition } = usage
  const { plan } = edition
  const info = subpages.some(([id]) => id === tab)
  const active = info ? 'profile' : tab
  const name = account.data?.name || author.name
  const waiting = friends.data?.filter((f) => f.state === 'incoming').length
  const states = {
    profile: !card.data.username
      ? 'No username yet'
      : 'Shown to: ' + visibility[card.data.visibility || 'private'],
    security: account.data && (account.data.google ? 'Google sign-in' : 'Password sign-in'),
    friends: waiting
      ? waiting + ' waiting for you'
      : friends.data && 'No requests waiting',
  }
  function visit(id: Tab, part: Part = 'pen') {
    start(part)
    open(false)
    if (tab !== id)
      history.pushState(
        null,
        '',
        id === 'profile' ? '/profile' : '/profile?tab=' + id,
      )
    select(id)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function back() {
      select(current())
      open(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') open(false)
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    const name = [...subpages, ...navigation].find(([id]) => id === tab)?.[1]
    document.title = name + ' · CrosSTales'
  }, [tab])

  const loading = <Loading error={account.error} retry={account.reload} />
  const cardLoading = <Loading error={card.error} retry={card.reload} />
  return (
    <div className="pf-layout" data-navigation={layout}>
      <aside className="pf-sidebar">
        <button
          className="pf-back"
          aria-label="Back to Dashboard"
          onClick={() => go('/home')}
        >
          <ArrowLeft /> <span>Back to Dashboard</span>
        </button>
        <ModeSwitch go={go} />
        <div
          className="pf-user"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) open(false)
          }}
        >
          <button
            className="pf-identity"
            aria-label="Open profile menu"
            aria-expanded={menu}
            onClick={() => open(!menu)}
          >
            <span className="pf-edition">
              {plan === 'wanderer' ? 'FREE' : catalog[plan].name}
            </span>
            <Avatar
              photo={account.data?.photo ?? author.accountPhoto}
              name={name}
            />
            <strong>
              {name}
              {plan !== 'wanderer' && <Seal plan={plan} />}
              <ChevronDown size={14} />
            </strong>
          </button>
          {menu && (
            <div className="pf-popup">
              <button className="account-name" onClick={() => visit('profile')}>
                {name} {plan !== 'wanderer' && <Seal plan={plan} />}
              </button>
              <button onClick={() => visit('author')}>
                Edit author profile
              </button>
              <button onClick={() => go('/novels')}>My novels</button>
              <button onClick={logout}>Sign out</button>
            </div>
          )}
        </div>
        <Sections
          label="Profile sections"
          choose="Choose profile section"
          items={navigation}
          active={active}
          pick={visit}
        />
        <button className="pf-signout" aria-label="Sign out" onClick={logout}>
          <LogOut />
          <span>Sign out</span>
        </button>
      </aside>
      <div className="pf-main">
        {info && (
          <nav className="pf-subnav" aria-label="Account sections">
            {subpages.map(([id, label]) => (
              <button
                key={id}
                aria-label={label}
                aria-describedby={'pf-state-' + id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => visit(id)}
              >
                {label}
                <small id={'pf-state-' + id}>{states[id]}</small>
              </button>
            ))}
          </nav>
        )}
        <section className="pf-panel" data-info={info} key={tab}>
          {tab === 'profile' &&
            (account.data && !card.loading && !card.error ? (
              <ProfileInfo
                author={author}
                account={account.data}
                saveAccount={(data) => {
                  account.set(data)
                  updateIdentity(data.name, data.photo)
                }}
                card={card.data}
                saveCard={card.saved}
                edit={() => visit('author')}
                first={part}
              />
            ) : card.error ? (
              cardLoading
            ) : (
              loading
            ))}
          {tab === 'author' &&
            (card.loading || card.error ? (
              cardLoading
            ) : (
              <AuthorProfile
                initial={card.data}
                save={card.saved}
                preview={preview}
                friends={() => visit('friends')}
                design={() => visit('profile', 'look')}
              />
            ))}
          {tab === 'security' &&
            (account.data ? (
              <Security account={account.data} reload={account.reload} />
            ) : (
              loading
            ))}
          {tab === 'friends' &&
            (card.loading || card.error ? (
              cardLoading
            ) : (
              <Friends
                card={card.data}
                contacts={friends}
                edit={() => visit('author')}
              />
            ))}
          {tab === 'preferences' && (
            <Preferences edition={edition} update={update} />
          )}
          {tab === 'usage' && (
            <Ledger usage={usage} refresh={refresh}>
              {children}
            </Ledger>
          )}
          {tab === 'achievements' && <Achievements />}
          {tab === 'billing' &&
            (account.data ? (
              <Billing
                edition={edition}
                refresh={async () => {
                  await refresh()
                  account.reload()
                }}
                events={account.data.events}
              />
            ) : (
              loading
            ))}
          {tab === 'lost-library' && <LostLibrary refresh={refresh} />}
        </section>
      </div>
    </div>
  )
}
