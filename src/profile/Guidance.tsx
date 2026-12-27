import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BellRing, Check, Flame, Lightbulb, X } from 'lucide-react'
import type { HomeData } from '../home/desk'
import {
  useChangePreferences,
  playUrgentChime,
  usePreferences,
  type StudioPrefs,
} from '../preferences'
import { Toggle } from './shared'
import './guidance.css'

type Props = {
  prefs: StudioPrefs
  change: (patch: Partial<StudioPrefs>) => void
  match: (text: string) => boolean
}

export function Notifications({ prefs, change, match }: Props) {
  if (
    !match(
      'Notifications urgent alert chime sound promotional popups offers streak reminders',
    )
  )
    return null
  return (
    <section className="pf-card pf-guidance">
      <h2>
        <BellRing /> Notifications
      </h2>
      <p>
        Choose which updates can interrupt you. You can still catch up from the
        bell.
      </p>
      <Toggle
        label="Urgent alert chime"
        description="Play a soft sound if two copies of a manuscript conflict."
        checked={prefs.chime}
        change={(chime) => {
          if (chime) playUrgentChime()
          change({ chime })
        }}
      />
      <Toggle
        label="Promotional popups"
        description="Allow offer popups when available. The local studio receives no promotions."
        checked={prefs.promotions}
        change={(promotions) => change({ promotions })}
      />
      <Toggle
        label="Streak reminders"
        description="Show a note on Home once a day when writing 50 words would keep your streak going."
        checked={prefs.reminders}
        change={(reminders) => change({ reminders })}
      />
    </section>
  )
}

export function StreakReminder({ data }: { data: HomeData }) {
  const prefs = usePreferences()
  const change = useChangePreferences()
  const [show, setShow] = useState(false)
  const shownDay = useRef('')
  const remaining = 50 - data.today
  const eligible =
    prefs.reminders &&
    prefs.tracking &&
    !data.desk.paused &&
    data.streak > 0 &&
    remaining > 0
  useEffect(() => {
    if (
      eligible &&
      data.todayKey !== prefs.reminderDay &&
      data.todayKey !== shownDay.current
    ) {
      shownDay.current = data.todayKey
      setShow(true)
      change({ reminderDay: data.todayKey })
    }
  }, [eligible, data.todayKey, prefs.reminderDay, change])
  if (!show || !eligible || data.todayKey !== shownDay.current) return null
  return (
    <aside className="desk-reminder" aria-label="Streak reminder">
      <Flame size={18} />
      <span>
        Write {remaining} more {remaining === 1 ? 'word' : 'words'} today to
        keep your {data.streak}-day streak.
      </span>
      <button
        aria-label="Dismiss streak reminder"
        onClick={() => setShow(false)}
      >
        <X size={16} />
      </button>
    </aside>
  )
}

// Stable keys are saved per account. Dialog tours wait for the matching editor,
// even when it opens without a route change.
const tours = {
  novels: [
    'Novels library',
    'Use the genre list or search to find a novel. Select its cover to open Chapters.',
    'Choose Import to bring in a manuscript, or use the plus button to start a new novel.',
  ],
  chapters: [
    'Chapters',
    'Switch the chapter view to see your draft as cards or a board. The volume filter narrows the list.',
    'Open a chapter to write. Use its edit control to change the title, status or volume.',
  ],
  characters: [
    'Characters',
    'Choose New character to add a member of your cast. Give them a role so you can spot them later.',
    'Search the cast by name, role or profile. Choose Edit on a card to revise it.',
  ],
  character: [
    'Character profile',
    'Give the character a name and a short role, such as “The rival”.',
    'Use Profile to record their motivation or a detail you want to remember. Save to update the cast.',
  ],
  notes: [
    'Notes',
    'On Global Notes, filter by novel or choose Unlinked to see ideas you haven’t assigned yet.',
    'Click a status tag to move a note forward. Open its card to edit the text and details.',
  ],
  note: [
    'Note editor',
    'Choose a title and add tags so you can find the note again. Link a novel if the idea belongs to one manuscript.',
    'Use the toolbar to format your draft. Pin important notes before saving to keep them close.',
  ],
  map: [
    'Relationship map',
    'Add two characters first, then choose Add connection and describe their relationship.',
    'Choose a character to highlight the connections that matter to them.',
  ],
  progress: [
    'Progress',
    'Overview shows today’s words, your streak and how far each manuscript has come.',
    'Open Goals to change your daily target or add one for a week or a novel. Sessions lists each time you sat down to write.',
  ],
  editor: [
    'Chapter editor',
    'Your chapter saves as you write. Check the save indicator before leaving the editor.',
    'Use All chapters to get back to the chapter list or switch chapters from the side panel.',
  ],
  moodboard: [
    'Moodboard',
    'Choose a board or create one to collect references for your story.',
    'Use the board tools to add cards, then draw connections between related ideas.',
  ],
  designer: [
    'Book Designer',
    'Start a design from one of your novels. Choose the chapters to include and put them in reading order.',
    'Select a page size and font, then save the design. Your original manuscript stays separate.',
  ],
  'designer-studio': [
    'Book Designer: what moved in Studio',
    'Use the outline on the left to find a chapter while keeping the page in view.',
    'Look to the settings panel for book details and below the page for reading progress.',
  ],
  'designer-menu': [
    'Book Designer: what moved in the menu bar view',
    'Use the menus at the top to find commands for the open book.',
    'The toolbar keeps common commands close to the pages. Open the design settings when you need to change the book.',
  ],
}
type Tour = keyof typeof tours
const keys = Object.keys(tours) as Tour[]

export default function Guidance({ prefs, change, match }: Props) {
  const all = match(
    'Guidance & tips feature tips walkthroughs replay a specific walkthrough',
  )
  const visible = keys.filter((key) => all || match(tours[key][0]))
  if (!visible.length) return null
  return (
    <section className="pf-card pf-guidance">
      <h2>
        <Lightbulb /> Guidance &amp; tips
      </h2>
      <p>
        Short guides introduce features as you visit each page. Turn tips back
        on to start the guides over.
      </p>
      <Toggle
        label="Feature tips & walkthroughs"
        description="Show tips as you explore the studio."
        checked={prefs.tips}
        change={(tips) =>
          change(
            tips
              ? { tips, tourQueue: keys, tourDone: [] }
              : { tips, tourQueue: [] },
          )
        }
      />
      <h3>Replay a specific walkthrough</h3>
      <ul>
        {visible.map((key) => {
          const label = tours[key][0]
          const queued = prefs.tourQueue.includes(key)
          const done = prefs.tourDone.includes(key)
          const help = queued
            ? 'Cancel replay of ' + label
            : 'Replay the ' + label + ' walkthrough on your next visit'
          return (
            <li key={key}>
              {done && <Check size={14} aria-label="Completed" />}
              <span>{label}</span>
              <button
                type="button"
                aria-pressed={queued}
                title={help}
                aria-label={help}
                onClick={() =>
                  change({
                    tips: true,
                    tourQueue: queued
                      ? prefs.tourQueue.filter((v) => v !== key)
                      : [...prefs.tourQueue, key],
                  })
                }
              >
                {queued ? 'Queued' : 'Replay'}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function pageTour(
  path: string,
  layout: StudioPrefs['designer'],
): Tour | undefined {
  if (path === '/novels' || path === '/library') return 'novels'
  if (path === '/globalnotes') return 'notes'
  if (path === '/progress') return 'progress'
  if (path === '/designs') return 'designer'
  if (path.startsWith('/designs/')) {
    if (layout === 'studio') return 'designer-studio'
    if (layout === 'menu') return 'designer-menu'
    return 'designer'
  }
  if (path.endsWith('/chapters')) return 'chapters'
  if (path.endsWith('/editor')) return 'editor'
  if (path.endsWith('/characters')) return 'characters'
  if (path.endsWith('/relationships')) return 'map'
  if (path.endsWith('/moodboard')) return 'moodboard'
}

function dialogTour(dialog: Element): Tour | undefined {
  if (dialog.classList.contains('gn-editor')) return 'note'
  const label = dialog.getAttribute('aria-label')
  if (label === 'Edit character' || label === 'New character')
    return 'character'
  if (label === 'Words inked' || label === 'Level progress') return 'progress'
}

export function StudioTips({ path }: { path: string }) {
  const prefs = usePreferences()
  const change = useChangePreferences()
  const [dialog, select] = useState<Element | null>(null)
  const needsModal =
    prefs.tips &&
    prefs.tourQueue.some((k) => ['progress', 'character', 'note'].includes(k))
  useEffect(() => {
    if (!needsModal) return
    const root = document.getElementById('root')!
    const read = () =>
      select(Array.from(root.querySelectorAll('dialog[open]')).at(-1) ?? null)
    const observer = new MutationObserver(read)
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributeFilter: ['open'],
    })
    read()
    return () => observer.disconnect()
  }, [needsModal, path])
  if (!prefs.tips || !prefs.tourQueue.length) return null
  const target = needsModal && dialog?.isConnected ? dialog : null
  const key = target ? dialogTour(target) : pageTour(path, prefs.designer)
  if (!key || !prefs.tourQueue.includes(key)) return null
  const card = (
    <Guide
      key={key}
      tour={key}
      close={() =>
        change({
          tourQueue: prefs.tourQueue.filter((v) => v !== key),
          tourDone: [...new Set([...prefs.tourDone, key])],
        })
      }
    />
  )
  return target ? createPortal(card, target) : card
}

function Guide({ tour, close }: { tour: Tour; close: () => void }) {
  const [step, set] = useState(1)
  const guide = tours[tour]
  return (
    <aside className="studio-guide" aria-label={guide[0] + ' walkthrough'}>
      <header>
        <Lightbulb size={16} />
        <strong>{guide[0]}</strong>
        <button type="button" aria-label="Dismiss walkthrough" onClick={close}>
          <X size={15} />
        </button>
      </header>
      <p aria-live="polite">{guide[step]}</p>
      <footer>
        <small>
          {step} of {guide.length - 1}
        </small>
        {step > 1 && (
          <button type="button" onClick={() => set(step - 1)}>
            Back
          </button>
        )}
        {step === guide.length - 1 ? (
          <button type="button" onClick={close}>
            Done
          </button>
        ) : (
          <button type="button" onClick={() => set(step + 1)}>
            Next
          </button>
        )}
      </footer>
    </aside>
  )
}
