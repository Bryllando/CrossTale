import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { LucideIcon } from 'lucide-react'
import type { Edition } from '../editions/types'
import type { HomeData } from '../home/desk'
import type { Goal, Session } from './targets'

export type ProgressData = {
  data: HomeData
  goals: Goal[]
  sessions: Session[]
  /** Older sessions that the free edition keeps but does not open. */
  hidden: number
  timeZone?: string
  edition?: Edition
  go: (url: string) => void
  reload: () => void
}

/** Numbers count up from their last value over 1.2 seconds. */
export function Count({ value }: { value: number }) {
  const [shown, show] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(value)
      return
    }
    const began = performance.now()
    const first = from.current
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - began) / 1200))
      from.current = Math.round(first + (value - first) * (1 - (1 - t) ** 3))
      show(from.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return (
    <strong className="pg-number">
      <span aria-hidden="true">{shown.toLocaleString()}</span>
      <span className="sr-only">{value.toLocaleString()}</span>
    </strong>
  )
}

export function Card({
  title,
  icon: Icon,
  span,
  className = '',
  action,
  children,
}: {
  title: string
  icon?: LucideIcon
  span: number
  className?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      className={'pf-card pg-card ' + className}
      aria-label={title}
      style={{ '--span': span } as CSSProperties}
    >
      <header className="pg-eyebrow">
        <h2>
          {Icon && <Icon aria-hidden="true" />}
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  )
}

export function Bar({ value, of, label }: { value: number; of: number; label: string }) {
  const share = of ? Math.min(100, Math.floor((value / of) * 100)) : 0
  return (
    <div
      className="pg-bar"
      role="progressbar"
      aria-label={label}
      aria-valuenow={share}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: share + '%' }} />
    </div>
  )
}

export function Ribbon({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="pf-card pg-ribbon">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
