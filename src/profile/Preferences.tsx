import { useDeferredValue, useEffect, useState } from 'react'
import { Clock, PenLine, RefreshCw, Search } from 'lucide-react'
import type { Edition } from '../editions/types'
import { saveDesk, settings, type Desk, type HomeData } from '../home/desk'
import { Heading, Loading, useResource, useAction } from './shared'
import { useChangePreferences, usePreferences } from '../preferences'
import Appearance from './Appearance'
import WritingSessions from './WritingSessions'
import Guidance, { Notifications } from './Guidance'
import LayoutPreferences from './LayoutPreferences'
import './preferences-panel.css'

const device = Intl.DateTimeFormat().resolvedOptions().timeZone
const zones = [
  ...new Set(['UTC', device, ...Intl.supportedValuesOf('timeZone')]),
]
// Hundreds of options are slow to lay out. Add them after the panel appears.
function Zones({ active }: { active: string }) {
  return useDeferredValue(zones, active ? [active] : []).map((z) => (
    <option key={z} value={z}>
      {z === 'UTC' ? 'UTC (Coordinated Universal Time)' : z}
    </option>
  ))
}
function ClockFace({ zone }: { zone: string }) {
  const [now, set] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => set(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <time>
      {now.toLocaleTimeString('en-US', {
        timeZone: zone || device,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}
    </time>
  )
}
export default function Preferences({
  edition,
  update,
}: {
  edition: Edition
  update: (e: Edition) => void
}) {
  const {
    data,
    error,
    reload,
    set: store,
  } = useResource<HomeData>('home?desk=1')
  const [query, search] = useState('')
  const prefs = usePreferences(),
    change = useChangePreferences()
  const [patch, set] = useState<Partial<Desk>>({})
  const [zone, pick] = useState<string>()
  const goals = useAction(),
    timezone = useAction()
  if (!data) return <Loading error={error} retry={reload} />
  const saved = settings(data)
  const desk = { ...saved, ...patch }
  const activeZone = zone ?? saved.timezone
  const match = (terms: string) =>
    query
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((word) => terms.toLowerCase().includes(word))
  const appearance = match(
    'appearance display list scrollbars collapse sub-chapters with their chapter board studio theme light dark ivory study moonlit ink forest ledger evergreen velvet winter mulled wine halloween ember smoke rosewood lavender reverie rosewater atelier imperial background image position dim blur parchment seasonal effects desk style home dashboard ink spots wax notebook clean cards writer’s desk mode follow my device',
  )
  const sessions = match(
    'writing sessions session tracker pill tracking paste detection continue across chapters removed words lower my goals hide very short sessions idle handlers auto-pause after auto-end pause your streak plan',
  )
  const targets = match('writing goals daily monthly word goal')
  const time = match('timezone time zone active device clock')
  const props = { prefs, change, match }
  return (
    <div className="pref-panel">
      <Heading
        title="Preferences"
        action={
          <span className="pf-field-icon">
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              aria-label="Search settings"
              placeholder="Search settings"
            />
            <Search size={16} />
          </span>
        }
      >
        Make the space yours — tune your look, sessions, timezone, navigation,
        and notifications.
      </Heading>
      <div className="pref-results">
        {appearance && (
          <Appearance
            edition={edition}
            update={update}
            desk={saved}
            reload={reload}
          />
        )}
        <div className="pref-columns">
          <div className="pf-stack">
            {sessions && (
              <WritingSessions
                prefs={prefs}
                change={change}
                data={data}
                reload={reload}
              />
            )}
            {targets && (
              <form
                className="pf-card"
                onSubmit={(e) => {
                  e.preventDefault()
                  goals.run(async () => {
                    store(await saveDesk(patch))
                    set({})
                  }, 'Preferences saved.')
                }}
              >
                <h2>
                  <PenLine /> Writing goals
                </h2>
                <div className="pref-split">
                  <label>
                    Daily word goal
                    <input
                      type="number"
                      required
                      min={1}
                      max={1000000}
                      value={desk.daily || ''}
                      onChange={(e) =>
                        set({ ...patch, daily: +e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Monthly word goal
                    <input
                      type="number"
                      required
                      min={1}
                      max={30000000}
                      value={desk.goal || ''}
                      onChange={(e) => set({ ...patch, goal: +e.target.value })}
                    />
                  </label>
                </div>
                <div className="pref-commands">
                  <button
                    className="pf-cta"
                    disabled={
                      goals.busy ||
                      !desk.daily ||
                      !desk.goal ||
                      !Object.keys(patch).some(
                        (k) => desk[k as keyof Desk] !== saved[k as keyof Desk],
                      )
                    }
                  >
                    Save preferences
                  </button>
                  {goals.notice}
                </div>
              </form>
            )}
          </div>
          <div className="pf-stack">
            {time && (
              <section className="pf-card">
                <h2>
                  <Clock />
                  Timezone
                </h2>
                <p>
                  Your local midnight starts each new day for writing totals and
                  goals.
                </p>
                <div className="pref-clock">
                  <label>
                    Active timezone
                    <select
                      value={activeZone}
                      onChange={(e) => pick(e.target.value)}
                    >
                      <option value="">Use browser time zone</option>
                      <Zones active={activeZone} />
                    </select>
                  </label>
                  <ClockFace zone={activeZone} />
                </div>
                <button className="pf-btn" onClick={() => pick(device)}>
                  <RefreshCw />
                  Match device: {device}
                </button>
                <div className="pref-commands">
                  <button
                    className="pf-cta"
                    disabled={timezone.busy || activeZone === saved.timezone}
                    onClick={() =>
                      timezone.run(async () => {
                        store(await saveDesk({ timezone: activeZone }))
                        pick(undefined)
                      }, 'Timezone saved.')
                    }
                  >
                    Save timezone
                  </button>
                  {timezone.notice}
                </div>
              </section>
            )}
            <LayoutPreferences {...props} />
            <Notifications {...props} />
          </div>
        </div>
        <Guidance {...props} />
        <div className="pf-card pref-none">
          No settings match your search.{' '}
          <button className="pf-link" onClick={() => search('')}>
            Show all settings
          </button>
        </div>
      </div>
    </div>
  )
}
