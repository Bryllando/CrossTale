import { useState } from 'react'
import { api } from '../model'
import { count, type HomeData } from '../home/desk'
import { useAction } from './shared'
import './writing-sessions.css'

const plus = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
const show = (day: string) =>
  new Date(day).toLocaleDateString('en-PH', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })

export default function StreakPause({
  data,
  reload,
}: {
  data: HomeData
  reload: () => void
}) {
  const { pause, nextPause, todayKey } = data
  const [first, setFirst] = useState(nextPause)
  const [last, setLast] = useState(nextPause)
  const { busy, run, notice } = useAction()
  const days = (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1
  const latest = plus(todayKey, 90)
  const send = (plan: { first: string; last: string } | null, done: string) =>
    run(async () => {
      await api('home/pause', 'PUT', plan)
      reload()
    }, done)
  return (
    <div className="streak-pause">
      <p>
        For time away or when you’re unwell. Paused days neither break nor add
        to your streak. Pause for up to 7 days, once every 3 months, and plan it
        up to 90 days ahead.
      </p>
      {pause ? (
        <>
          <p>
            <strong>
              {pause.first > todayKey ? 'Planned' : 'Paused'}: {show(pause.first)}{' '}
              to {show(pause.last)}
            </strong>
          </p>
          <button
            type="button"
            className="pf-btn desk-link"
            disabled={busy}
            onClick={() => send(null, 'Pause removed.')}
          >
            {pause.first > todayKey ? 'Cancel this pause' : 'End pause now'}
          </button>
        </>
      ) : nextPause > latest ? (
        <p>You can start your next pause on {show(nextPause)}.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send({ first, last }, 'Pause planned.')
          }}
        >
          <label>
            First day
            <input
              type="date"
              required
              min={nextPause}
              max={latest}
              value={first}
              onChange={(e) => {
                const day = e.target.value
                setFirst(day)
                if (day && (last < day || last > plus(day, 6))) setLast(day)
              }}
            />
          </label>
          <label>
            Last day
            <input
              type="date"
              required
              min={first}
              max={first && plus(first, 6)}
              value={last}
              onChange={(e) => setLast(e.target.value)}
            />
          </label>
          <button className="pf-cta desk-link" disabled={busy}>
            {days > 0 && days <= 7 ? 'Plan ' + count(days, 'day') : 'Plan pause'}
          </button>
        </form>
      )}
      {notice}
    </div>
  )
}
