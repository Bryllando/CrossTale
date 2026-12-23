import { useState } from 'react'
import { Check, LockKeyhole, Palette, PenLine, Search } from 'lucide-react'
import type { Edition } from '../editions/types'
import { api } from '../model'
import { settings, styles, type Desk, type HomeData } from '../home/desk'
import { Heading, Loading, Toggle, useResource, useAction } from './shared'

export default function Preferences({
  edition,
  update,
}: {
  edition: Edition
  update: (e: Edition) => void
}) {
  const { data, error, reload } = useResource<HomeData>('home?desk=1')
  const [query, search] = useState('')
  const [theme, preview] = useState(edition.style.theme)
  const [patch, set] = useState<Partial<Desk>>({})
  const styleAction = useAction(),
    deskAction = useAction()
  if (!data) return <Loading error={error} retry={reload} />
  const desk = { ...settings(data), ...patch }
  const match = (terms: string) =>
    terms.toLowerCase().includes(query.trim().toLowerCase())
  const look = match(
    'Appearance theme display choose your look forest imperial parchment midnight colors',
  )
  const layout = match(
    'Dashboard layout desk style ink spots notebook clean cards wax',
  )
  const writing = match(
    'writing daily monthly word goals time zone timezone streak pause',
  )
  const locked = (name: string) =>
    name === 'imperial'
      ? edition.plan !== 'legend'
      : name !== 'parchment' && edition.plan === 'wanderer'
  return (
    <>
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
        Make the studio fit your writing routine.
      </Heading>
      <div className="pf-stack">
        {look && (
          <div className="pf-card">
            <h2>
              <Palette />
              Theme &amp; display
            </h2>
            <p>Choose your look. Preview any theme before applying it.</p>
            <div className="pf-themes">
              {['parchment', 'forest', 'midnight', 'imperial'].map((v) => (
                <button
                  key={v}
                  data-theme={v}
                  aria-pressed={theme === v}
                  onClick={() => preview(v)}
                >
                  <span aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {v}
                  {locked(v) ? (
                    <LockKeyhole size={15} />
                  ) : edition.style.theme === v ? (
                    <Check size={16} />
                  ) : null}
                </button>
              ))}
            </div>
            <div className="pf-actions">
              {locked(theme) ? (
                <a className="pf-btn" href="/plans">
                  <LockKeyhole />
                  {theme === 'imperial'
                    ? 'Unlock with Legend'
                    : 'Unlock with Storyteller or Legend'}
                </a>
              ) : (
                <button
                  className="pf-cta"
                  disabled={theme === edition.style.theme || styleAction.busy}
                  onClick={() =>
                    styleAction.run(
                      async () =>
                        update(
                          await api<Edition>('membership/style', 'PUT', {
                            ...edition.style,
                            theme,
                          }),
                        ),
                      'Theme applied.',
                    )
                  }
                >
                  Apply theme
                </button>
              )}
              {styleAction.notice}
            </div>
          </div>
        )}
        {(layout || writing) && (
          <form
            className="pf-stack"
            onSubmit={(e) => {
              e.preventDefault()
              deskAction.run(async () => {
                // Preserve widget order, notes and the timer even if another tab updated them.
                const latest = await api<HomeData>('home?desk=1')
                await api('home', 'PUT', {
                  desk: { ...settings(latest), ...patch },
                })
                reload()
              }, 'Preferences saved.')
            }}
          >
            {layout && (
              <div className="pf-card">
                <h2>Dashboard style</h2>
                <div className="pf-pills">
                  {styles.map((style) => (
                    <button
                      type="button"
                      key={style}
                      aria-pressed={desk.style === style}
                      onClick={() => set({ ...patch, style })}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <Toggle
                  label="Ink spots"
                  description="Add decorative ink marks to your dashboard."
                  checked={desk.ink}
                  change={(ink) => set({ ...patch, ink })}
                />
              </div>
            )}
            {writing && (
              <div className="pf-card">
                <h2>
                  <PenLine />
                  Writing goals
                </h2>
                <div className="pf-fields">
                  <label>
                    Daily word goal
                    <input
                      type="number"
                      required
                      min={1}
                      max={1000000}
                      value={desk.daily || ''}
                      onChange={(e) =>
                        set({ ...patch, daily: Number(e.target.value) })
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
                      onChange={(e) =>
                        set({ ...patch, goal: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Time zone
                    <select
                      value={desk.timezone}
                      onChange={(e) =>
                        set({ ...patch, timezone: e.target.value })
                      }
                    >
                      <option value="">Use browser time zone</option>
                      {['UTC', ...Intl.supportedValuesOf('timeZone')].map(
                        (z) => (
                          <option key={z}>{z}</option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <Toggle
                  label="Pause writing streak"
                  description="Keep your streak while you take a break. Paused days don’t add to the count."
                  checked={desk.paused}
                  change={(paused) => set({ ...patch, paused })}
                />
              </div>
            )}
            <div className="pf-actions">
              <button
                className="pf-cta"
                disabled={
                  deskAction.busy ||
                  !desk.daily ||
                  !desk.goal ||
                  !Object.keys(patch).some(
                    (k) =>
                      desk[k as keyof Desk] !== settings(data)[k as keyof Desk],
                  )
                }
              >
                Save preferences
              </button>
              {deskAction.notice}
            </div>
          </form>
        )}
        {!look && !layout && !writing && (
          <div className="pf-card">
            No settings match your search.{' '}
            <button className="pf-link" onClick={() => search('')}>
              Show all settings
            </button>
          </div>
        )}
      </div>
    </>
  )
}
