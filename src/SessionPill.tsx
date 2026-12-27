import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pause, Play, Square, Timer } from 'lucide-react'
import { SessionClock, type WritingActivity } from './activity'
import { usePreferences } from './preferences'
import { Dialog } from './shared'

function timer(ms: number) {
  return (
    Math.floor(ms / 60_000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0')
  )
}

export default function SessionPill({
  id,
  chapter,
  activity,
}: {
  id: string
  chapter: string
  activity: WritingActivity
}) {
  const prefs = usePreferences()
  const [clock] = useState(() => new SessionClock(id, chapter, prefs))
  const [details, show] = useState(false)
  const [, tick] = useState(0)
  const refresh = () => tick((v) => v + 1)
  useEffect(() => {
    clock.prefs = prefs
    if (!prefs.tracking) clock.finish()
  }, [clock, prefs])
  useEffect(() => {
    activity.session = clock
    const timerId = setInterval(() => {
      if (!clock.current) return
      clock.expire()
      if (clock.prefs.pill) refresh()
    }, 1000)
    window.addEventListener('pagehide', clock.leave)
    return () => {
      clearInterval(timerId)
      window.removeEventListener('pagehide', clock.leave)
      activity.session = undefined
    }
  }, [activity, clock])
  if (!prefs.tracking || !prefs.pill) return null
  const current = clock.current
  const recent = clock.recent.filter(
    (session) =>
      !prefs.hideShort || session.elapsed >= 60_000 || session.counted >= 10,
  )
  const caption = !current
    ? 'Start session'
    : clock.idle
      ? 'Resume session'
      : 'Pause session'
  const wordCount = current
    ? Math.max(
        0,
        current.counted - (prefs.subtractRemoved ? current.removed : 0),
      )
    : 0
  const toggle = () => {
    activity.breakInterval()
    if (!current || clock.idle) clock.resume()
    else clock.pause()
    refresh()
  }
  return (
    <>
      <div className="writing-session">
        <button onClick={toggle} title={caption} aria-label={caption}>
          {current && !clock.idle ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <button
          onClick={() => show(true)}
          title="Writing sessions"
          aria-label="Writing sessions"
        >
          <Timer size={14} /> {timer(clock.duration())} · {wordCount}w
        </button>
      </div>
      {details &&
        createPortal(
          <Dialog
            title="Writing sessions"
            subtitle="Recent sessions for this novel in this tab."
            close={() => show(false)}
          >
            <p>
              {current ? (clock.idle ? 'Paused' : 'Writing') : 'Ready to write'}{' '}
              · {timer(clock.duration())}
            </p>
            <p>
              {wordCount} words · {current?.removed ?? 0} removed
            </p>
            <div className="actions my-4">
              <button className="outline" onClick={toggle}>
                {caption}
              </button>
              {current && (
                <button
                  className="primary flex gap-2 items-center"
                  onClick={() => {
                    activity.breakInterval()
                    clock.finish()
                    refresh()
                  }}
                >
                  <Square size={13} />
                  End session
                </button>
              )}
            </div>
            <h3>Recent sessions</h3>
            {recent.length ? (
              <ol>
                {recent.map((s, i) => (
                  <li key={i} className="border-t py-2 text-sm">
                    {new Date(s.start).toLocaleString()} · {timer(s.elapsed)}
                    <br />
                    {s.counted} words added · {s.removed} removed
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm">No sessions to show yet.</p>
            )}
            {prefs.hideShort && (
              <small>
                Sessions under a minute and under 10 words are hidden.
              </small>
            )}
          </Dialog>,
          document.body,
        )}
    </>
  )
}
