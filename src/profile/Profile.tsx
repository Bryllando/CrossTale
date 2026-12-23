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
  UsersRound,
  ShieldCheck,
} from 'lucide-react'
import type { NavProps } from '../StudioNav'
import { usePrintAuthor, type PrintAuthor } from '../designs/AuthorDetails'
import { Seal } from '../editions/Engraving'
import type { Usage, Edition } from '../editions/types'
import catalog from '../editions/plans.json'
import { useResource, type Account, Loading, Avatar } from './shared'
import { PrivateDetails, AuthorProfile } from './Identity'
import { Security, Friends } from './Account'
import { Ledger, Billing, Achievements } from './Ledger'
import Preferences from './Preferences'
import LostLibrary from './LostLibrary'
import './profile.css'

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
  ['profile', 'Profile', UserRound],
  ['security', 'Security', ShieldCheck],
  ['friends', 'Friends', UsersRound],
] as const
type Tab = (typeof navigation)[number][0] | (typeof subpages)[number][0]
function current(): Tab {
  const param = new URLSearchParams(location.search).get('tab')
  return (
    [...navigation, ...subpages].find(([id]) => id === param)?.[0] ?? 'profile'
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
  const card = usePrintAuthor()
  const [tab, select] = useState(current)
  const [menu, open] = useState(false)
  const [expanded, expand] = useState(false)
  const { edition } = usage
  const { plan } = edition
  const info = subpages.some(([id]) => id === tab)
  const active = info ? 'profile' : tab
  const name = account.data?.name || author.name
  const [, section, SectionIcon] = navigation.find(([id]) => id === active)!
  function visit(id: Tab) {
    expand(false)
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
      expand(false)
      open(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        open(false)
        expand(false)
      }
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
    <div className="pf-layout">
      <aside className="pf-sidebar">
        <button
          className="pf-back"
          aria-label="Back to Dashboard"
          onClick={() => go('/home')}
        >
          <ArrowLeft /> <span>Back to Dashboard</span>
        </button>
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
            <span className="pf-edition">{catalog[plan].name}</span>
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
        <nav
          className="pf-nav"
          aria-label="Profile sections"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) expand(false)
          }}
        >
          <button
            className="pf-section-toggle"
            aria-label="Choose profile section"
            aria-expanded={expanded}
            aria-controls="pf-sections"
            onClick={() => expand(!expanded)}
          >
            <SectionIcon />
            {section}
            <ChevronDown />
          </button>
          <div
            className="pf-section-list"
            id="pf-sections"
            data-open={expanded}
          >
            {navigation.map(([id, label, Icon]) => (
              <button
                key={id}
                aria-current={active === id ? 'page' : undefined}
                onClick={() => visit(id)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
        </nav>
        <button className="pf-signout" aria-label="Sign out" onClick={logout}>
          <LogOut />
          <span>Sign out</span>
        </button>
      </aside>
      <div className="pf-main">
        {info && (
          <nav className="pf-subnav" aria-label="Account sections">
            {subpages.map(([id, label, Icon]) => (
              <button
                key={id}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => visit(id)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </nav>
        )}
        <section className="pf-panel" key={tab}>
          {tab === 'profile' &&
            (account.data ? (
              <PrivateDetails
                author={author}
                account={account.data}
                save={(data) => {
                  account.set(data)
                  updateIdentity(data.name, data.photo)
                }}
                card={card.data}
                edit={() => visit('author')}
              />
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
              <Friends card={card.data} edit={() => visit('author')} />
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
