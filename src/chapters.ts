import type { Chapter, Novel, Volume } from './model'

export const statuses = [
  { name: 'Pending', color: '#5f564d' },
  { name: 'In Progress', color: '#8a4b00' },
  { name: 'Draft Complete', color: '#0a5580' },
  { name: 'Under Review', color: '#5b39a3' },
  { name: 'Final', color: '#1a6430' },
]
// Manuscripts saved before the five stages keep their meaning.
const earlier: Record<string, string> = {
  Draft: 'Pending',
  Revising: 'Under Review',
  Complete: 'Final',
}
export const statusOf = (c: Chapter) =>
  earlier[c.status] ?? (c.status || 'Pending')
export const statusColor = (name: string) =>
  statuses.find((s) => s.name === name)?.color ?? statuses[0].color

/** Chapter, sub-chapter and sub-sub-chapter. */
const LEVELS = 3
export type Placed = { chapter: Chapter; depth: number; number: string }

/** Lists chapters in reading order. Interludes have no number. */
export function arrange(chapters: Chapter[]): Placed[] {
  const ids = new Set(chapters.map((c) => c.id))
  const below = new Map<string, Chapter[]>()
  for (const c of chapters) {
    const key = c.parent && ids.has(c.parent) ? c.parent : ''
    below.set(key, [...(below.get(key) ?? []), c])
  }
  const placed: Placed[] = []
  function walk(list: Chapter[], depth: number, prefix: string) {
    let count = 0
    for (const chapter of list) {
      const number = chapter.interlude ? '' : prefix + ++count
      const children = below.get(chapter.id) ?? []
      const part = (side?: Chapter['interlude']) =>
        walk(
          children.filter((c) => c.interlude === side),
          depth + 1,
          number + '.',
        )
      part('before')
      placed.push({ chapter, depth, number })
      part(undefined)
      part('after')
    }
  }
  walk(below.get('') ?? [], 0, '')
  return placed
}
const inOrder = (chapters: Chapter[]) => arrange(chapters).map((p) => p.chapter)

export function descendants(chapters: Chapter[], id: string): Chapter[] {
  return chapters
    .filter((c) => c.parent === id)
    .flatMap((c) => [c, ...descendants(chapters, c.id)])
}
function height(chapters: Chapter[], id: string): number {
  return Math.max(
    0,
    ...chapters
      .filter((c) => c.parent === id)
      .map((c) => 1 + height(chapters, c.id)),
  )
}
/** Chapters that can hold a new chapter, or `moving` and everything under it. */
export function parentsFor(chapters: Chapter[], moving?: string): Placed[] {
  const blocked = new Set(
    moving ? [moving, ...descendants(chapters, moving).map((c) => c.id)] : [],
  )
  const levels = 1 + (moving ? height(chapters, moving) : 0)
  return arrange(chapters).filter(
    ({ chapter, depth }) =>
      !chapter.interlude && !blocked.has(chapter.id) && depth + levels < LEVELS,
  )
}

/** Saved volumes, plus any that only exist as a name on a chapter. */
export function volumesOf(doc: Novel): Volume[] {
  const volumes = [...(doc.volumes ?? [])]
  for (const { volume } of doc.chapters)
    if (volume && !volumes.some((v) => v.title === volume))
      volumes.push({ title: volume, number: nextVolume(volumes) })
  return volumes.sort((a, b) => a.number - b.number)
}
export const nextVolume = (volumes: Volume[]) =>
  Math.max(0, ...volumes.map((v) => v.number)) + 1

/** Adds or updates a chapter. One that changes place goes to the end of it. */
export function putChapter(
  doc: Novel,
  chapter: Chapter,
  volumes = volumesOf(doc),
): Novel {
  const parent = doc.chapters.find((c) => c.id === chapter.parent)
  const next = { ...chapter, volume: parent?.volume ?? chapter.volume }
  const old = doc.chapters.find((c) => c.id === next.id)
  if (
    old &&
    old.volume === next.volume &&
    old.parent === next.parent &&
    old.interlude === next.interlude
  )
    return {
      ...doc,
      chapters: doc.chapters.map((c) => (c.id === next.id ? next : c)),
    }
  const family = [
    next,
    ...descendants(doc.chapters, next.id).map((c) => ({
      ...c,
      volume: next.volume,
    })),
  ]
  const rest = doc.chapters.filter((c) => !family.some((f) => f.id === c.id))
  let at = rest.length
  if (!next.parent && next.volume) {
    const number = (c: Chapter) =>
      volumes.find((v) => v.title === c.volume)?.number ?? 0
    const last = rest.map((c) => c.volume).lastIndexOf(next.volume)
    const later = rest.findIndex((c) => number(c) > number(next))
    if (last >= 0) at = last + 1
    else if (later >= 0) at = later
  }
  return {
    ...doc,
    volumes,
    chapters: inOrder([...rest.slice(0, at), ...family, ...rest.slice(at)]),
  }
}

/** Chapters reorder among siblings: same parent, same side of it. */
export const siblings = (a: Chapter, b: Chapter) =>
  a.id !== b.id && a.parent === b.parent && a.interlude === b.interlude

export function moveChapter(
  doc: Novel,
  id: string,
  target: string,
  after: boolean,
): Novel {
  const moving = doc.chapters.find((c) => c.id === id)
  const beside = doc.chapters.find((c) => c.id === target)
  if (!moving || !beside || !siblings(moving, beside)) return doc
  const family = new Set([
    id,
    ...descendants(doc.chapters, id).map((c) => c.id),
  ])
  const chapters = doc.chapters.map((c) =>
    family.has(c.id) ? { ...c, volume: beside.volume } : c,
  )
  const moved = chapters.find((c) => c.id === id)!
  const rest = chapters.filter((c) => c.id !== id)
  const at = rest.findIndex((c) => c.id === target) + Number(after)
  return {
    ...doc,
    chapters: inOrder([...rest.slice(0, at), moved, ...rest.slice(at)]),
  }
}
export function stepChapter(doc: Novel, id: string, step: 1 | -1): Novel {
  const self = doc.chapters.find((c) => c.id === id)
  if (!self) return doc
  const row = doc.chapters.filter((c) => c.id === id || siblings(self, c))
  const beside = row[row.indexOf(self) + step]
  return beside ? moveChapter(doc, id, beside.id, step === 1) : doc
}

/** Removes chapters. Kept sub-chapters move up into the removed one's place. */
export function removeChapters(
  doc: Novel,
  ids: string[],
  keepChildren: boolean,
): Novel {
  let chapters = doc.chapters
  for (const id of ids) {
    const gone = chapters.find((c) => c.id === id)
    if (!gone) continue
    const family = new Set(descendants(chapters, id).map((c) => c.id))
    chapters = chapters
      .filter((c) => c.id !== id && (keepChildren || !family.has(c.id)))
      .map((c) =>
        c.parent === id
          ? {
              ...c,
              parent: gone.parent,
              interlude: gone.parent ? c.interlude : undefined,
            }
          : c,
      )
  }
  const kept = new Set(chapters.map((c) => c.id))
  const items = doc.chapters
    .map((chapter, index) => ({ chapter, index }))
    .filter(({ chapter }) => !kept.has(chapter.id))
  if (!items.length) return doc
  return {
    ...doc,
    volumes: volumesOf(doc),
    chapters: inOrder(chapters),
    trash: [{ deleted: Date.now(), items }, ...(doc.trash ?? [])],
  }
}

/** Restore one operation together, keeping any later edits to live chapters. */
export function restoreChapters(doc: Novel, index: number): Novel {
  const batch = doc.trash?.[index]
  if (!batch) return doc
  const chapters = [...doc.chapters]
  const restored = new Map(
    batch.items.map(({ chapter }) => [chapter.id, { ...chapter }]),
  )
  const volumes = volumesOf(doc)
  for (const item of batch.items) {
    const c = restored.get(item.chapter.id)!
    // Undo the index shifts from newer deletions (oldest change first).
    let at = item.index
    for (const newer of doc.trash!.slice(0, index).reverse())
      at -= newer.items.filter((entry) => entry.index < at).length
    chapters.splice(Math.max(0, at), 0, c)
    if (!volumes.some((v) => v.title === c.volume)) c.volume = ''
    if (c.parent && !restored.has(c.parent)) {
      // The former parent may have moved deeper, become an interlude or gone.
      const holder = arrange(doc.chapters).find(
        (p) => p.chapter.id === c.parent,
      )
      if (
        !holder ||
        holder.chapter.interlude ||
        holder.depth + 1 + height([...restored.values()], c.id) >= LEVELS
      ) {
        delete c.parent
        delete c.interlude
      }
    }
  }
  const byId = new Map(chapters.map((c) => [c.id, c]))
  for (const c of restored.values()) {
    let root = c
    while (root.parent) root = byId.get(root.parent)!
    c.volume = root.volume
  }
  return {
    ...doc,
    chapters: inOrder(chapters),
    trash: doc.trash?.filter((_, i) => i !== index),
  }
}

export type VolumeEdit = Volume & { was?: string }
/** Renames, renumbers and removes volumes. Their chapters move with them. */
export function saveVolumes(doc: Novel, edits: VolumeEdit[]): Novel {
  const before = volumesOf(doc).map((v) => v.title)
  const volumes = edits
    .map(({ title, number }) => ({ title, number }))
    .sort((a, b) => a.number - b.number)
  const renamed = (title: string) =>
    edits.find((e) => e.was === title)?.title ?? ''
  const chapters = doc.chapters.map((c) => ({
    ...c,
    volume: c.volume && renamed(c.volume),
  }))
  const kept = before.map(renamed).filter(Boolean)
  const order = volumes.map((v) => v.title)
  const next = { ...doc, volumes, chapters }
  if (kept.join('\n') === order.filter((t) => kept.includes(t)).join('\n'))
    return next
  // Only chapters in a volume trade places. Unassigned ones stay put.
  const moving = (c: Chapter) => !c.parent && !!c.volume
  const sorted = chapters
    .filter(moving)
    .sort((a, b) => order.indexOf(a.volume) - order.indexOf(b.volume))
  return {
    ...next,
    chapters: inOrder(chapters.map((c) => (moving(c) ? sorted.shift()! : c))),
  }
}
