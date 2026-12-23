import { useState } from 'react'
import { Check, Circle, X } from 'lucide-react'
import { words, type Novel } from './model'

/** Four starting points, ticked off from what the novel already contains. */
export default function FirstSteps({
  novelId,
  doc,
  go,
}: {
  novelId: string
  doc: Novel
  go: (place: 'Writing' | 'Characters' | 'Relationships') => void
}) {
  const key = 'crosstales:first-steps-hidden:' + novelId
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  // Returning writers need the space for scene cards.
  const [open, setOpen] = useState(
    () =>
      matchMedia('(min-width: 701px)').matches &&
      !doc.chapters.some((c) => c.scenes?.length),
  )
  const steps = [
    { label: 'Create your first novel', done: true, place: 'Writing' },
    {
      label: 'Write your first words',
      done: doc.chapters.some((c) => words(c.body) > 0),
      place: 'Writing',
    },
    {
      label: 'Create a character',
      done: doc.characters.length > 0,
      place: 'Characters',
    },
    {
      label: 'Map a relationship',
      done: doc.links.length > 0,
      place: 'Relationships',
    },
  ] as const
  const done = steps.filter((s) => s.done).length
  if (hidden || done === steps.length) return null
  const count = `${done} of ${steps.length} done`
  if (!open)
    return (
      <button
        className="first-steps first-steps-pill"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        <strong>Getting started</strong> {count}
      </button>
    )
  return (
    <aside className="first-steps" aria-label="Getting started">
      <header>
        <button aria-expanded onClick={() => setOpen(false)}>
          <strong>Getting started</strong>
          <span>{count}</span>
        </button>
        <button
          aria-label="Hide getting started"
          title="Hide"
          onClick={() => {
            setHidden(true)
            try {
              localStorage.setItem(key, '1')
            } catch {
              /* It stays hidden for this visit. */
            }
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <progress aria-label="Getting started" max={steps.length} value={done} />
      <ul>
        {steps.map((s) => (
          <li key={s.label}>
            <button disabled={s.done} onClick={() => go(s.place)}>
              {s.done ? (
                <Check size={17} aria-label="Done" />
              ) : (
                <Circle size={17} aria-hidden="true" />
              )}
              <span>{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
