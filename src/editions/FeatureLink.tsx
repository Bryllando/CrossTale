import {
  ArrowRight,
  BookMarked,
  ChartNoAxesColumn,
  Compass,
  GitCompareArrows,
  LockKeyhole,
  MapPinned,
  Palette,
  Sparkles,
} from 'lucide-react'
import { tools, type Plan, type Tool } from './types'

const toolIcons = {
  timeline: Compass,
  atlas: MapPinned,
  insights: ChartNoAxesColumn,
  revisions: GitCompareArrows,
  design: BookMarked,
  theme: Palette,
  cosmetics: Sparkles,
}

export function FeatureLink({
  tool,
  plan,
  open,
}: {
  tool: Tool
  plan: Plan
  open: () => void
}) {
  const Icon = toolIcons[tool],
    item = tools[tool]
  const locked =
    plan === 'wanderer' || (tool === 'cosmetics' && plan !== 'legend')
  return (
    <button
      type="button"
      onClick={open}
      className="ed-tool"
      aria-label={item.title + (locked ? ' (locked)' : '')}
      aria-description={item.detail}
    >
      <Icon size={19} />
      <span>{item.title}</span>
      {locked ? (
        <LockKeyhole className="ed-lock" size={17} />
      ) : (
        <ArrowRight size={16} />
      )}
      <span className="ed-tip" aria-hidden="true">
        {item.detail}
        <small>
          {locked
            ? tool === 'cosmetics'
              ? 'Legend only'
              : 'Storyteller & Legend'
            : 'Open tool'}
        </small>
      </span>
    </button>
  )
}
