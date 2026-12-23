import { useEffect, useState, type CSSProperties } from 'react'
import { ChevronDown, CircleHelp, Feather, Snowflake } from 'lucide-react'
import { api, message, type Author } from './model'
import { Dialog } from './shared'
import StudioNav from './StudioNav'
import { Seal } from './editions/Engraving'
import { usagePath } from './editions/types'
import { useOpening } from './opening'
import FirstWins from './home/FirstWins'
import WidgetContent from './home/WidgetContent'
import { Customize, WidgetTools } from './home/Customize'
import {
  accents,
  catalog,
  count,
  defaults,
  monthStats,
  settings,
  styles,
  type Desk,
  type HomeData,
  type Widget,
} from './home/desk'
import ReadingDesk, { useDeskChapters } from './home/ReadingDesk'
import './home.css'

export default function Home({
  author,
  logout,
  go,
}: {
  author: Author
  logout: () => void
  go: (url: string) => void
}) {
  const [payload, setData] = useState<HomeData>()
  const data = useDeskChapters(payload)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Desk>()
  const [challengeOpen, setChallengeOpen] = useState(
    () => matchMedia('(min-width: 901px)').matches,
  )
  const [help, setHelp] = useState<
    Widget | 'Writing profile' | 'Writing goals'
  >()
  const [retry, setRetry] = useState(0)
  useOpening(!data && !error ? 'desk' : null)
  useEffect(() => {
    let active = true
    api<HomeData>('home?desk=1')
      .then((d) => {
        if (active) setData(d)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [retry])
  const saved = data ? settings(data) : defaults
  const desk = draft || saved
  const removed = draft
    ? saved.widgets.filter(
        (item) => !draft.widgets.some((w) => w.name === item.name),
      )
    : []
  async function save(change: Partial<Desk>) {
    if (busy || !data) return false
    setBusy(true)
    setError('')
    const next = { ...saved, ...change }
    try {
      await api('home', 'PUT', { desk: next })
      setData(current => current && { ...current, desk: next })
      setDraft(undefined)
      setHelp(undefined)
      if (next.timezone !== saved.timezone || next.paused !== saved.paused)
        setRetry((n) => n + 1)
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const update = (change: Partial<Desk>) => setDraft({ ...desk, ...change })
  const zone = desk.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone
  const hour = Number(
    new Date().toLocaleString('en-GB', { hour: '2-digit', timeZone: zone }),
  )
  const period =
    hour < 5 || hour >= 22
      ? 'night'
      : hour < 12
        ? 'morning'
        : hour < 17
          ? 'afternoon'
          : 'evening'
  const month = data && monthStats(data)
  const monthNumber = Number(data?.todayKey.slice(5, 7))
  const season = ['Winter', 'Spring', 'Summer', 'Autumn'][
    Math.floor((monthNumber % 12) / 3)
  ]
  const SeasonIcon = season === 'Winter' ? Snowflake : Feather
  const prefs = data?.preferences
  const profile = () => {
    setError('')
    setHelp('Writing profile')
  }
  return (
    <main
      className="desk"
      data-style={styles.indexOf(desk.style)}
      data-ink={desk.ink}
    >
      <StudioNav author={author} logout={logout} onProfile={profile} go={go} />
      <div className="desk-inner">
        {error && !help && (
          <p className="error" role="alert">
            {error}{' '}
            {!data && (
              <button
                className="desk-link"
                onClick={() => {
                  setError('')
                  setRetry((n) => n + 1)
                }}
              >
                Retry
              </button>
            )}
          </p>
        )}
        {data && month && (
          <>
            <fieldset disabled={busy}>
              <div className="desk-hero">
                <div>
                  <div className="desk-kicker">Your writing desk</div>
                  <h1>Welcome Back, {author.name} {author.edition && author.edition.plan !== 'wanderer' && <a href={usagePath}><Seal plan={author.edition.plan}/></a>}</h1>
                  <em>Your sanctuary awaits you</em>
                  <p>
                    {period === 'morning'
                      ? 'Fresh page, fresh thoughts.'
                      : period === 'afternoon'
                        ? 'A quiet moment for your story.'
                        : 'The lamp is lit.'}{' '}
                    —{' '}
                    {new Date().toLocaleDateString('en', {
                      weekday: 'long',
                      timeZone: zone,
                    })}{' '}
                    {period}
                  </p>
                </div>
                {draft ? (
                  <Customize
                    desk={desk}
                    update={update}
                    cancel={() => {
                      setError('')
                      setDraft(undefined)
                    }}
                    done={() => void save(draft)}
                  />
                ) : (
                  <div className="desk-buttons">
                    <span role="status">
                      {busy ? 'Saving…' : error ? 'Unsaved' : 'Saved'}
                    </span>
                    <button
                      className="desk-link main-action"
                      onClick={() => setDraft(saved)}
                    >
                      Customize
                    </button>
                  </div>
                )}
              </div>
              <details
                className="desk-challenge"
                open={challengeOpen}
                onToggle={(event) => setChallengeOpen(event.currentTarget.open)}
              >
                <summary>
                  <SeasonIcon size={16} />
                  <b>Writing Challenge · Happening now</b>
                  <span>
                    {season} Writing Sprint · {count(month.days, 'day')} left
                  </span>
                  <ChevronDown size={18} />
                </summary>
                <div className="sprint-info">
                  <div>
                    <h2>{season} Writing Sprint</h2>
                    <em>
                      {monthNumber === 12
                        ? 'Finish the year'
                        : 'Finish the month'}{' '}
                      with your story a little further along.
                    </em>
                    <p>
                      {month.month.slice(0, 3)} 1 – {month.month.slice(0, 3)}{' '}
                      {new Date(
                        Number(data.todayKey.slice(0, 4)),
                        monthNumber,
                        0,
                      ).getDate()}
                      , {data.todayKey.slice(0, 4)} · {count(month.days, 'day')}{' '}
                      left
                    </p>
                    <p>
                      {count(data.today, 'word')} typed today across{' '}
                      {count(data.shelf.length, 'novel')}
                    </p>
                  </div>
                  <div>
                    <b>
                      {month.count >= desk.goal
                        ? 'You reached your goal!'
                        : 'Your writing goal'}
                    </b>
                    <em>
                      {month.count >= desk.goal
                        ? 'You finished this month’s sprint. Keep writing at your own pace.'
                        : 'Aim for ' +
                          count(
                            Math.ceil((desk.goal - month.count) / month.days),
                            'word',
                          ) +
                          ' a day to finish this month. Every word you type in your novels counts.'}
                    </em>
                  </div>
                  <div>
                    <b>Your progress</b>
                    <p>
                      <strong>{month.count.toLocaleString()}</strong> /{' '}
                      {count(desk.goal, 'word')}
                    </p>
                    <progress
                      max={desk.goal}
                      value={month.count}
                      aria-label="Challenge progress"
                    />
                    <p>
                      {Math.floor((100 * month.count) / desk.goal)}% of your
                      monthly goal
                    </p>
                  </div>
                </div>
                {!draft && (
                  <div className="sprint-buttons">
                    <button
                      className="desk-link"
                      onClick={() => setHelp('Writing goals')}
                    >
                      Edit goals
                    </button>
                    <button onClick={() => setHelp('Words inked')}>
                      View progress
                    </button>
                  </div>
                )}
              </details>
              <div className="desk-grid">
                {desk.widgets.map((item, i) => {
                  const [Icon] = catalog[item.name]
                  const explain = [
                    'Writing streak',
                    'Words inked',
                    'Level progress',
                  ].includes(item.name)
                  return (
                    <section
                      key={item.name}
                      draggable={!!draft}
                      data-size={item.size}
                      className="home-widget"
                      style={
                        { '--accent': accents[item.accent] } as CSSProperties
                      }
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          'application/x-desk-widget',
                          item.name,
                        )
                      }
                      onDragOver={(e) => {
                        if (draft) e.preventDefault()
                      }}
                      onDrop={(e) => {
                        if (!draft) return
                        e.preventDefault()
                        const next = [...desk.widgets]
                        const from = next.findIndex(
                          (w) =>
                            w.name ===
                            e.dataTransfer.getData('application/x-desk-widget'),
                        )
                        if (from < 0) return
                        next.splice(i, 0, ...next.splice(from, 1))
                        update({ widgets: next })
                      }}
                    >
                      <div className="widget-head">
                        <Icon size={17} />
                        <h2>{item.name}</h2>
                        {explain && !draft && (
                          <button
                            aria-label={'About ' + item.name}
                            onClick={() => setHelp(item.name)}
                          >
                            <CircleHelp size={15} />
                          </button>
                        )}
                      </div>
                      {draft && (
                        <WidgetTools desk={desk} item={item} update={update} />
                      )}
                      <div className="widget-main" inert={!!draft}>
                        <WidgetContent
                          name={item.name}
                          data={data}
                          desk={desk}
                          save={save}
                        />
                      </div>
                    </section>
                  )
                })}
              </div>
              {removed.length > 0 && (
                <div className="desk-buttons desk-options">
                  <b>Hidden from your desk</b>
                  {removed.map((item) => (
                    <label key={item.name}>
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() =>
                          update({ widgets: [...desk.widgets, item] })
                        }
                      />{' '}
                      {item.name}
                    </label>
                  ))}
                </div>
              )}
              {!desk.widgets.length && (
                <p className="desk-section">
                  Choose {draft ? 'Add widgets' : 'Customize'} to put tools on
                  your desk.
                </p>
              )}
            </fieldset>
            {!draft && (
              <>
                <FirstWins data={data} />
              </>
            )}
          </>
        )}
      </div>
      {data && !draft && <ReadingDesk data={data} go={go} />}
      {help && data && (
        <Dialog
          className="desk-dialog"
          title={help}
          close={() => {
            setHelp(undefined)
            setError('')
          }}
        >
          {help === 'Writing profile' && (
            <>
              <p>{author.name}</p>
              {prefs && (
                <dl className="desk-profile">
                  {Object.entries({
                    Writer: prefs.writer,
                    Method: prefs.method,
                    Stage: prefs.stages?.join(', '),
                    Genres: prefs.genres?.join(', '),
                    Needs: prefs.needs?.join(', '),
                    'Found us': prefs.discovery,
                  })
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                </dl>
              )}
            </>
          )}
          {help === 'Words inked' && (
            <>
              <p>
                Your total counts typed words across your novels. Imported text,
                restored versions and pasted words are excluded.
              </p>
              <p>
                {count(data.pasted, 'word')} pasted ·{' '}
                {count(data.legacyWords, 'word')} added before typing was
                tracked.
              </p>
            </>
          )}
          {help === 'Level progress' && (
            <>
              <p>
                Earn 1 XP per 10 words typed and 2 XP per active minute. Each
                level takes 80 XP.
              </p>
              <p>
                {count(data.words, 'word')} · {count(data.minutes, 'minute')} ·{' '}
                {data.xp} XP
              </p>
              <ul>
                {data.achievements.map((a) => (
                  <li key={a.title}>
                    {a.title} · +{a.xp} XP
                  </li>
                ))}
              </ul>
            </>
          )}
          {help === 'Writing streak' && (
            <>
              <p>
                Type 50 words in a day to keep your streak. Pausing protects the
                streak without adding credit for missed days.
              </p>
              <p>Best streak · {count(data.bestStreak, 'day')}</p>
              <button
                className="desk-link"
                disabled={busy}
                onClick={() => save({ paused: !desk.paused })}
              >
                {desk.paused ? 'Resume streak' : 'Pause streak'}
              </button>
            </>
          )}
          {help === 'Writing goals' ? (
            <form
              className="fields"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                void save({
                  daily: Number(f.get('daily')),
                  goal: Number(f.get('goal')),
                  timezone: String(f.get('timezone')),
                })
              }}
            >
              <label>
                Daily word goal
                <input
                  type="number"
                  name="daily"
                  min={1}
                  max={1000000}
                  required
                  defaultValue={desk.daily}
                />
              </label>
              <label>
                Monthly word goal
                <input
                  type="number"
                  name="goal"
                  min={1}
                  max={30000000}
                  required
                  defaultValue={desk.goal}
                />
              </label>
              <label>
                Time zone
                <select name="timezone" defaultValue={desk.timezone}>
                  <option value="">Use browser time zone</option>
                  {['UTC', ...Intl.supportedValuesOf('timeZone')].map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              <button className="primary" disabled={busy}>
                Save goals
              </button>
            </form>
          ) : (
            ['Writing profile', 'Writing streak'].includes(help) && (
              <button
                className="desk-link"
                disabled={busy}
                onClick={() => setHelp('Writing goals')}
              >
                Writing goals · {zone}
              </button>
            )
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </main>
  )
}
