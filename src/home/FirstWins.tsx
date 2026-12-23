import { useEffect, useState } from 'react'
import { Check, Circle, X } from 'lucide-react'
import { api } from '../model'
import type { HomeData } from './desk'

export default function FirstWins({ data, expanded = false }: { data?: HomeData; expanded?: boolean }) {
  const [extra, setExtra] = useState<HomeData>()
  // Leave the excerpt readable unless the side margin fits the whole panel.
  const [open, setOpen] = useState(() => expanded ? matchMedia('(min-width: 1110px)').matches : !!data && matchMedia('(min-width: 1760px)').matches)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const wide = matchMedia(expanded ? '(min-width: 1110px)' : '(min-width: 1760px)')
    const collapse = () => { if (!wide.matches) setOpen(false) }
    wide.addEventListener('change', collapse)
    return () => wide.removeEventListener('change', collapse)
  }, [expanded])
  useEffect(() => {
    if (data) return
    let active = true
    api<HomeData>('home?desk=1')
      .then((d) => {
        if (active) setExtra(d)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [data])
  const d = data || extra
  if (!d || hidden) return null
  const current = d.shelf[0]
  const route = (tab: string) =>
    current ? '/novel/' + current.id + '/' + tab : '/novels'
  const steps = [
    ['Create your first novel', d.milestones.novel, '/novels'],
    [
      'Write your first words',
      d.shelf.some((b) => b.words > 0),
      route('chapters'),
    ],
    ['Create a character', d.milestones.cast, route('characters')],
    ['Map a relationship', d.relationship, route('relationships')],
  ] as const
  const done = steps.filter(([, v]) => v).length
  if (done === 4)
    return data ? (
      <p className="wins-complete">
        <Check size={16} /> First wins · <span>4 of 4</span>
      </p>
    ) : null
  if (!open)
    return (
      <button
        className="first-steps first-steps-pill"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        <strong>Getting started</strong> {done} of 4
      </button>
    )
  return (
    <aside className="first-steps" aria-label="Getting started">
      <header>
        <button aria-expanded onClick={() => setOpen(false)}>
          <strong>Your first wins</strong>
          <span>{done} of 4 done</span>
        </button>
        <button
          aria-label="Hide getting started"
          onClick={() => setHidden(true)}
        >
          <X size={16} />
        </button>
      </header>
      <progress max={4} value={done} aria-label="Getting started" />
      <ul>
        {steps.map(([label, complete, href]) => (
          <li key={label}>
            <button disabled={complete} onClick={() => location.assign(href)}>
              {complete ? (
                <Check size={17} aria-label="Done" />
              ) : (
                <Circle size={17} />
              )}
              <span>{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
