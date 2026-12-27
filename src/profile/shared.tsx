import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { api, message } from '../model'
import type { Plan } from '../editions/types'

export type Account = {
  name: string
  gender: string
  photo: string
  revision: number
  google: boolean
  sessions: number
  deleteAfter: number | null
  events: { plan: Plan; date: number }[]
}
export function useResource<T>(path: string) {
  const [data, set] = useState<T>()
  const [error, fail] = useState('')
  const [version, bump] = useState(0)
  useEffect(() => {
    let live = true
    fail('')
    api<T>(path)
      .then((result) => {
        if (live) set(result)
      })
      .catch((e) => {
        if (live) fail(message(e))
      })
    return () => {
      live = false
    }
  }, [path, version])
  return { data, set, error, reload: () => bump((n) => n + 1) }
}
export type AccountState = ReturnType<typeof useResource<Account>>
export function Loading({
  error,
  retry,
}: {
  error: string
  retry: () => void
}) {
  return error ? (
    <div className="pf-card" role="alert">
      {error}{' '}
      <button className="pf-link" onClick={retry}>
        Try again
      </button>
    </div>
  ) : (
    <div className="pf-skeleton" role="status" aria-label="Loading profile" />
  )
}
export function useAction() {
  const [busy, wait] = useState(false)
  const [status, report] = useState({ error: false, text: '' })
  async function run(action: () => Promise<void>, success = '') {
    if (busy) return
    wait(true)
    report({ error: false, text: '' })
    try {
      await action()
      report({ error: false, text: success })
    } catch (e) {
      report({ error: true, text: message(e) })
    } finally {
      wait(false)
    }
  }
  const notice = status.text && (
    <span className="pf-notice" role={status.error ? 'alert' : 'status'}>
      {status.text}
    </span>
  )
  return { busy, run, notice, failed: status.error }
}
export const date = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString('en-PH', { dateStyle: 'medium' })
export function Heading({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <header className="pf-heading">
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </header>
  )
}
export function Avatar({ photo, name }: { photo?: string; name: string }) {
  return (
    <span className="pf-avatar" aria-hidden="true">
      {photo ? (
        <img alt="" src={photo} />
      ) : (
        name.trim().slice(0, 1).toUpperCase() || '✧'
      )}
    </span>
  )
}
export function Toggle({
  label,
  description,
  checked,
  change,
}: {
  label: string
  description: string
  checked: boolean
  change: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      className="pf-toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => change(!checked)}
    >
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <i />
    </button>
  )
}
/** The sidebar's page list. Small screens fold it into one button. */
export function Sections<T extends string>({
  label,
  choose,
  items,
  active,
  pick,
}: {
  label: string
  choose: string
  items: readonly (readonly [id: T, name: string, icon: LucideIcon])[]
  active: T
  pick: (id: T) => void
}) {
  const [expanded, expand] = useState(false)
  useEffect(() => expand(false), [active])
  const [, name, Icon] = items.find(([id]) => id === active)!
  return (
    <nav
      className="pf-nav"
      aria-label={label}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) expand(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') expand(false)
      }}
    >
      <button
        className="pf-section-toggle"
        aria-label={choose}
        aria-expanded={expanded}
        aria-controls="pf-sections"
        onClick={() => expand(!expanded)}
      >
        <Icon />
        {name}
        <ChevronDown />
      </button>
      <div className="pf-section-list" id="pf-sections" data-open={expanded}>
        {items.map(([id, name, Icon]) => (
          <button
            key={id}
            aria-current={active === id ? 'page' : undefined}
            onClick={() => {
              expand(false)
              pick(id)
            }}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
    </nav>
  )
}
/** Arrow keys move through a set of tabs or choices, and choose as they go. */
export function arrows(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll('button')]
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const next = all[(at + step + all.length) % all.length]
  next.focus()
  next.click()
}
