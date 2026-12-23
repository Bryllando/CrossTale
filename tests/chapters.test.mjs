import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error',
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
after(() => vite.close())
const chapters = await vite.ssrLoadModule('/src/chapters.ts')
const scenes = await vite.ssrLoadModule('/src/scenes.ts')

const chapter = (id, extra = {}) => ({
  id,
  title: id,
  volume: '',
  status: 'Pending',
  body: '',
  history: [],
  ...extra,
})
const novel = (list, volumes) => ({ chapters: list, volumes })
/** Reads as "1 a, 1.1 b": each number and id in reading order. */
const read = (doc) =>
  chapters
    .arrange(doc.chapters)
    .map((p) => (p.number || '-') + ' ' + p.chapter.id)
    .join(', ')

const tree = novel(
  [
    chapter('a', { volume: 'One' }),
    chapter('b', { volume: 'One', parent: 'a' }),
    chapter('c', { volume: 'One', parent: 'b' }),
    chapter('d', { volume: 'Two' }),
  ],
  [
    { title: 'One', number: 1 },
    { title: 'Two', number: 2 },
  ],
)

test('numbers nested chapters and leaves interludes unnumbered', () => {
  let doc = chapters.putChapter(
    tree,
    chapter('x', { parent: 'a', interlude: 'before' }),
  )
  doc = chapters.putChapter(
    doc,
    chapter('y', { parent: 'a', interlude: 'after' }),
  )
  doc = chapters.putChapter(doc, chapter('e', { parent: 'a' }))
  assert.equal(read(doc), '- x, 1 a, 1.1 b, 1.1.1 c, 1.2 e, - y, 2 d')
  // Exports use the stored order, so it has to match the reading order.
  assert.equal(doc.chapters.map((c) => c.id).join(''), 'xabceyd')
  assert.equal(doc.chapters[0].volume, 'One')
})

test('a new or moved chapter goes to the end of its volume', () => {
  const added = chapters.putChapter(tree, chapter('e', { volume: 'One' }))
  assert.equal(read(added), '1 a, 1.1 b, 1.1.1 c, 2 e, 3 d')
  const between = chapters.putChapter(tree, chapter('e', { volume: 'Mid' }), [
    { title: 'One', number: 1 },
    { title: 'Mid', number: 2 },
    { title: 'Two', number: 3 },
  ])
  assert.equal(read(between), '1 a, 1.1 b, 1.1.1 c, 2 e, 3 d')
  const moved = chapters.putChapter(tree, {
    ...tree.chapters[0],
    volume: 'Two',
  })
  assert.equal(read(moved), '1 d, 2 a, 2.1 b, 2.1.1 c')
  assert.ok(moved.chapters.every((c) => c.volume === 'Two'))
})

test('a first volume does not push earlier unassigned chapters down', () => {
  const doc = chapters.putChapter(
    novel([chapter('a'), chapter('b')]),
    chapter('c', { volume: 'One' }),
    [{ title: 'One', number: 1 }],
  )
  assert.equal(read(doc), '1 a, 2 b, 3 c')
})

test('parents respect three levels and never include the chapter itself', () => {
  const ids = (moving) =>
    chapters
      .parentsFor(tree.chapters, moving)
      .map((p) => p.chapter.id)
      .join('')
  assert.equal(ids(), 'abd')
  assert.equal(ids('a'), '')
  assert.equal(ids('b'), 'ad')
  assert.equal(ids('d'), 'ab')
})

test('reordering stays among siblings and carries sub-chapters along', () => {
  assert.equal(
    read(chapters.moveChapter(tree, 'a', 'd', true)),
    '1 d, 2 a, 2.1 b, 2.1.1 c',
  )
  assert.equal(chapters.moveChapter(tree, 'b', 'd', true), tree)
  assert.equal(
    read(chapters.stepChapter(tree, 'd', -1)),
    '1 d, 2 a, 2.1 b, 2.1.1 c',
  )
  assert.equal(chapters.stepChapter(tree, 'a', -1), tree)
})

test('deleting keeps or removes nested chapters', () => {
  assert.equal(read(chapters.removeChapters(tree, ['a'], false)), '1 d')
  const kept = chapters.removeChapters(
    chapters.putChapter(
      tree,
      chapter('x', { parent: 'a', interlude: 'before' }),
    ),
    ['a'],
    true,
  )
  assert.equal(read(kept), '1 x, 2 b, 2.1 c, 3 d')
  assert.ok(kept.chapters.every((c) => !c.interlude))
  assert.equal(
    read(chapters.removeChapters(tree, ['b', 'a'], true)),
    '1 c, 2 d',
  )
})

test('volumes rename, reorder and come off without losing chapters', () => {
  const swapped = chapters.saveVolumes(
    novel([chapter('loose'), ...tree.chapters], tree.volumes),
    [
      { was: 'One', title: 'First', number: 2 },
      { was: 'Two', title: 'Two', number: 1 },
    ],
  )
  assert.equal(read(swapped), '1 loose, 2 d, 3 a, 3.1 b, 3.1.1 c')
  assert.equal(swapped.chapters.at(-1).volume, 'First')
  const removed = chapters.saveVolumes(tree, [
    { was: 'One', title: 'One', number: 1 },
  ])
  assert.equal(removed.chapters.at(-1).volume, '')
  assert.equal(removed.chapters.length, 4)
})

test('earlier manuscripts keep their volumes and get a matching status', () => {
  const old = novel([
    chapter('a', { volume: 'Volume II', status: 'Draft' }),
    chapter('b', { volume: 'Volume I', status: 'Revising' }),
    chapter('c', { volume: 'Volume I', status: 'Complete' }),
  ])
  assert.deepEqual(chapters.volumesOf(old), [
    { title: 'Volume II', number: 1 },
    { title: 'Volume I', number: 2 },
  ])
  assert.equal(read(old), '1 a, 2 b, 3 c')
  assert.deepEqual(old.chapters.map(chapters.statusOf), [
    'Pending',
    'Under Review',
    'Final',
  ])
})

test('recycle bin restores a family in place with its scenes, versions and volume', () => {
  const doc = structuredClone(tree)
  doc.chapters[1].scenes = [scenes.newScene('Sky')]
  doc.chapters[1].history = ['First draft']
  const deleted = chapters.removeChapters(doc, ['a', 'b'], false)
  assert.equal(deleted.trash[0].items.length, 3)
  const restored = chapters.restoreChapters(deleted, 0)
  assert.deepEqual(restored.chapters, doc.chapters)
  assert.equal(restored.trash.length, 0)
  const lostParent = chapters.removeChapters(
    chapters.removeChapters(doc, ['b'], false),
    ['a'],
    false,
  )
  const back = chapters.restoreChapters(lostParent, 1)
  assert.equal(read(back), '1 b, 1.1 c, 2 d')
  assert.equal(back.chapters[0].parent, undefined)
})

test('scene conversion preserves structured history and compiled reading order', () => {
  const body = 'First line.\n\n***\n\nSecond line.\n---\nLast line.'
  const list = scenes.splitAtBreaks(body)
  assert.equal(list.length, 3)
  assert.equal(scenes.splitAtBreaks('an *** inline mark').length, 1)
  const saved = scenes.snapshot(
    chapter('a', { ...scenes.contents(list), history: [body] }),
  )
  const moved = scenes.reorderScenes(list, 2, 0)
  assert.equal(
    scenes.textOf(moved),
    'Last line.\n\nFirst line.\n\nSecond line.',
  )
  const combined = scenes.mergeScenes(moved, 0, 1)
  assert.equal(combined[0].id, list[0].id)
  assert.equal(scenes.textOf(combined), scenes.textOf(moved))
  assert.deepEqual(scenes.contents(saved[0]).scenes, list)
  assert.equal(scenes.contents(saved[1]).body, body)
})
