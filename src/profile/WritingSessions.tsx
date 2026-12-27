import { useState } from 'react'
import { Timer } from 'lucide-react'
import type { HomeData } from '../home/desk'
import { Dialog } from '../shared'
import type { StudioPrefs } from '../preferences'
import { Toggle } from './shared'
import StreakPause from './StreakPause'
import './writing-sessions.css'

export default function WritingSessions({
  prefs,
  change,
  data,
  reload,
}: {
  prefs: StudioPrefs
  change: (patch: Partial<StudioPrefs>) => void
  data: HomeData
  reload: () => void
}) {
  const [planning, plan] = useState(false)
  function option(
    key:
      | 'tracking'
      | 'pill'
      | 'detectPaste'
      | 'acrossChapters'
      | 'subtractRemoved'
      | 'hideShort'
      | 'autoPause'
      | 'autoEnd',
    label: string,
    description: string,
  ) {
    return (
      <Toggle
        label={label}
        description={description}
        checked={prefs[key]}
        change={(enabled) => change({ [key]: enabled })}
      />
    )
  }

  function timeout(
    key: 'pauseAfter' | 'endAfter',
    label: string,
    step: number,
    max: number,
  ) {
    const seconds = prefs[key]
    const duration = [
      seconds >= 60 && Math.floor(seconds / 60) + 'm',
      seconds % 60 && (seconds % 60) + 's',
    ]
      .filter(Boolean)
      .join(' ')
    return (
      <label className="session-delay">
        {label}
        <output>{duration}</output>
        <input
          type="range"
          aria-label={label}
          aria-valuetext={duration}
          min={step}
          max={max}
          step={step}
          value={seconds}
          onChange={(event) => change({ [key]: event.target.valueAsNumber })}
        />
      </label>
    )
  }

  return (
    <section className="pf-card session-options">
      <h2>
        <Timer />
        Writing sessions
      </h2>
      <p>
        Choose how the editor counts your writing time and words across all
        novels.
      </p>
      {option(
        'tracking',
        'Session tracker',
        'Track your writing time and words per session.',
      )}
      <fieldset disabled={!prefs.tracking}>
        {option(
          'pill',
          'Show session pill',
          'Show a floating timer in the editor. Hiding it keeps tracking on.',
        )}
        {option(
          'detectPaste',
          'Paste detection',
          'Leave pasted words out of your session total and writing goals.',
        )}
        {option(
          'acrossChapters',
          'Continue across chapters',
          'Keep the session running when you switch chapters in the editor.',
        )}
        {option(
          'subtractRemoved',
          'Removed words lower my goals',
          'Count words you delete against today’s goals, daily total and XP. Removed words always appear in your session history.',
        )}
        {option(
          'hideShort',
          'Hide very short sessions',
          'Hide sessions under a minute and under 10 words from the recent sessions list.',
        )}
        <h3>Idle handlers</h3>
        {option(
          'autoPause',
          'Auto-pause',
          'Pause automatically when you stop typing.',
        )}
        {prefs.autoPause && timeout('pauseAfter', 'Pause after', 30, 300)}
        {option(
          'autoEnd',
          'Auto-end',
          'End the session automatically after a long pause.',
        )}
        {prefs.autoEnd && timeout('endAfter', 'End after', 60, 900)}
      </fieldset>
      <h3>Streak</h3>
      <div className="session-streak">
        <p>
          <strong>Pause your streak</strong>
          Away or unwell? Pause for up to 7 days, once every 3 months.
        </p>
        <button type="button" className="pf-btn" onClick={() => plan(true)}>
          {data.pause ? 'View your pause' : 'Plan a pause'}
        </button>
      </div>
      {planning && (
        <Dialog title="Pause your streak" close={() => plan(false)}>
          <StreakPause data={data} reload={reload} />
        </Dialog>
      )}
    </section>
  )
}
