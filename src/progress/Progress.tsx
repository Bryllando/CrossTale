import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChartColumn,
  Flag,
  History,
  LayoutDashboard,
} from 'lucide-react'
import { settings, type HomeData } from '../home/desk'
import ModeSwitch from '../ModeSwitch'
import { usePreferences } from '../preferences'
import { Heading, Loading, Sections, useResource } from '../profile/shared'
import type { NavProps } from '../StudioNav'
import Analytics from './Analytics'
import Goals from './Goals'
import { deskGoal, type Goal, type Session } from './targets'
import Overview from './Overview'
import Sessions from './Sessions'
import '../profile/profile.css'
import '../profile/profile-navigation.css'
import './progress.css'

const navigation = [
  ['overview', 'Overview', LayoutDashboard],
  ['goals', 'Goals', Flag],
  ['analytics', 'Analytics', ChartColumn],
  ['sessions', 'Sessions', History],
] as const
type Tab = (typeof navigation)[number][0]
const hints = {
  overview: 'Your writing progress at a glance',
  goals: 'Track your targets and build consistency',
  analytics: 'Deep dive into your writing patterns',
}

function Clock({ timeZone }: { timeZone?: string }) {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => set(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return (
    <time className="pg-clock" dateTime={now.toISOString()}>
      {now.toLocaleTimeString('en', { timeStyle: 'short', timeZone })}
      <small>
        {now.toLocaleDateString('en', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          timeZone,
        })}
      </small>
    </time>
  )
}

export default function Progress({ author, go }: Pick<NavProps, 'author' | 'go'>) {
  const [tab, select] = useState<Tab>(() => {
    const param = new URLSearchParams(location.search).get('tab')
    return navigation.find(([id]) => id === param)?.[0] ?? 'overview'
  })
  const { navigation: layout } = usePreferences()
  const home = useResource<HomeData>('home?desk=1')
  const saved = useResource<Goal[]>('studio/goals')
  const log = useResource<{ sessions: Session[]; hidden: number }>('home/sessions')
  const parts = [home, saved, log]
  const failed = parts.some((p) => p.error)
  const reload = () => parts.forEach((p) => p.reload())
  const desk = home.data && settings(home.data)
  const timeZone = desk?.timezone || undefined
  useEffect(() => {
    document.title =
      navigation.find(([id]) => id === tab)![1] + ' · CrosSTales'
  }, [tab])
  const props = home.data &&
    saved.data &&
    log.data && {
      ...log.data,
      data: home.data,
      goals: [
        deskGoal('daily_words', desk!.daily),
        deskGoal('monthly_words', desk!.goal),
        ...saved.data,
      ],
      timeZone,
      edition: author.edition,
      go,
      reload,
    }
  return (
    <main className="ed-page pf-page pg-page">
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
          <Clock timeZone={timeZone} />
          <Sections
            label="Progress sections"
            choose="Choose progress section"
            items={navigation}
            active={tab}
            pick={(id) => {
              history.replaceState(
                null,
                '',
                id === 'overview' ? '/progress' : '/progress?tab=' + id,
              )
              select(id)
              window.scrollTo(0, 0)
            }}
          />
        </aside>
        <div className="pf-main">
          <section className="pf-panel" key={tab}>
            {(tab !== 'sessions' || !props) && (
              <Heading title={navigation.find(([id]) => id === tab)![1]}>
                {tab === 'sessions'
                  ? 'Review and analyze your recent writing sessions.'
                  : hints[tab]}
              </Heading>
            )}
            {failed ? (
              <Loading error="Your progress could not be loaded." retry={reload} />
            ) : !props ? (
              <div className="pf-stack">
                <div
                  className="pf-skeleton"
                  role="status"
                  aria-label="Loading progress"
                />
                <div className="pf-skeleton" />
                <div className="pf-skeleton" />
              </div>
            ) : tab === 'overview' ? (
              <Overview {...props} />
            ) : tab === 'goals' ? (
              <Goals {...props} />
            ) : tab === 'analytics' ? (
              <Analytics {...props} />
            ) : (
              <Sessions {...props} />
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
