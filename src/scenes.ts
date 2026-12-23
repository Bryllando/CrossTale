import { uid, type Chapter, type ChapterVersion, type Scene } from './model'

export const sceneColors = {
  Draft: '#77685a',
  'In Progress': '#ae6406',
  Done: '#277448',
  'Needs Revision': '#b33745',
}
export const beats = ['purpose', 'conflict', 'outcome'] as const
export function newScene(title: string, body = ''): Scene {
  return { id: uid(), title, body, status: 'Draft' }
}

// All readers (including exports, statistics and legacy documents) use body.
export function textOf(version: ChapterVersion): string {
  return typeof version === 'string'
    ? version
    : version.map((s) => s.body).join('\n\n')
}
export function contents(version: ChapterVersion) {
  return {
    scenes: typeof version === 'string' ? undefined : version,
    body: textOf(version),
  }
}
export function snapshot(c: Chapter) {
  return [c.scenes ?? c.body, ...c.history].slice(0, 10)
}
export const sceneBreak = /^[\t ]*(?:\*[\t ]*\*[\t ]*\*|---|⁂)[\t ]*\r?$/m
export function splitAtBreaks(body: string): Scene[] {
  const pieces = body.split(sceneBreak)
  return pieces.map((part, i) =>
    newScene(
      'Scene ' + (i + 1),
      pieces.length === 1 ? part : part.replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, ''),
    ),
  )
}
export function reorderScenes(scenes: Scene[], from: number, to: number) {
  if (!scenes[from] || !scenes[to] || from === to) return scenes
  const moved = [...scenes]
  moved.splice(to, 0, ...moved.splice(from, 1))
  return moved
}
export function mergeScenes(scenes: Scene[], from: number, into: number) {
  if (!scenes[from] || !scenes[into] || from === into) return scenes
  const joined = [scenes[Math.min(from, into)], scenes[Math.max(from, into)]]
  return scenes
    .map((s, i) => (i === into ? { ...s, body: textOf(joined) } : s))
    .filter((_, i) => i !== from)
}
