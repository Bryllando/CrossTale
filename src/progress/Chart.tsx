import type { CSSProperties } from 'react'
import { count } from '../home/desk'

export type Point = { name: string; value: number }
const compact = new Intl.NumberFormat('en', { notation: 'compact' })
const style = (vars: Record<string, string | number>) => vars as CSSProperties

/** The next round number, so the scale reads 0, 500, 1K. */
function ceiling(max: number) {
  const size = 10 ** Math.floor(Math.log10(Math.max(1, max)))
  return [1, 2, 5, 10].map((n) => n * size).find((n) => n >= max)!
}

/** Bars, or a line for a trend. Hovering any column names its exact value. */
export function Chart({
  label,
  points,
  unit,
  line,
  tabled,
}: {
  label: string
  points: Point[]
  unit: string
  line?: boolean
  /** The page already lists these numbers. */
  tabled?: boolean
}) {
  const top = ceiling(Math.max(...points.map((p) => p.value)))
  const every = Math.ceil(points.length / 8)
  const at = (i: number) => ((i + 0.5) / points.length) * 100
  const path = points
    .map((p, i) => `${i ? 'L' : 'M'}${at(i)} ${100 - (p.value / top) * 100}`)
    .join('')
  return (
    <figure className="pg-chart" data-kind={line ? 'line' : 'bars'}>
      <div className="pg-plot" role="img" aria-label={label}>
        <div className="pg-scale">
          <span>{compact.format(top)}</span>
          <span>{top > 1 && compact.format(top / 2)}</span>
          <span>0</span>
        </div>
        {line && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path className="pg-area" d={`${path}V100H${at(0)}Z`} />
            <path d={path} />
          </svg>
        )}
        <ol data-dots={points.length < 13}>
          {points.map((p, i) => (
            <li
              key={i}
              style={style({ '--v': p.value / top, '--i': i / points.length })}
              data-tip={p.name + ' · ' + count(p.value, unit)}
              data-edge={at(i) < 20 ? 'start' : at(i) > 80 ? 'end' : undefined}
            >
              <i />
              {i % every === 0 && (
                <small data-spare={every > 1 && i % (every * 2) > 0}>
                  {p.name}
                </small>
              )}
            </li>
          ))}
        </ol>
      </div>
      {!tabled && (
        <details>
          <summary>Show numbers</summary>
          <table>
            <tbody>
              {points.map((p, i) => (
                <tr key={i}>
                  <th scope="row">{p.name}</th>
                  <td>{count(p.value, unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  )
}

/** Parts of a whole. The legend carries every figure, so color is never alone. */
export function Doughnut({
  points,
  unit,
  shades,
}: {
  points: (Point & { slot: number })[]
  unit: string
  /** Ordered parts take one color from dark to light. */
  shades?: boolean
}) {
  const total = points.reduce((n, p) => n + p.value, 0)
  let from = 0
  const parts = points
    .filter((p) => p.value > 0)
    .map((p) => {
      const share = (p.value / total) * 100
      const part = { ...p, share, from }
      from += share
      return part
    })
  const gap = parts.length > 1 ? 1.2 : 0
  const color = (slot: number) =>
    style({
      '--c': shades
        ? `color-mix(in srgb, var(--pf-edge) ${100 - slot * 24}%, var(--pf-paper))`
        : `var(--pg-${slot + 1}, var(--pg-other))`,
    })
  return (
    <figure className="pg-doughnut">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        {parts.map((p) => (
          <circle
            key={p.name}
            cx="20"
            cy="20"
            r="16"
            pathLength="100"
            style={color(p.slot)}
            strokeDasharray={`${Math.max(0.6, p.share - gap)} 100`}
            strokeDashoffset={-p.from}
          >
            <title>{p.name + ' · ' + count(p.value, unit)}</title>
          </circle>
        ))}
      </svg>
      <ul>
        {parts.map((p) => (
          <li key={p.name}>
            <i style={color(p.slot)} />
            <span>
              {p.name}
              <small>{count(p.value, unit)}</small>
            </span>
            <strong>{Math.round(p.share)}%</strong>
          </li>
        ))}
      </ul>
    </figure>
  )
}
