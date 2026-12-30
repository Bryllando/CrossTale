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
const { groups, links, patterns } = await vite.ssrLoadModule('/src/words/content.ts')
const { find, novelWord, vocabulary } = await vite.ssrLoadModule('/src/words/find.ts')
const { check } = await vite.ssrLoadModule('/src/words/check.ts')

const sections = [...groups.flatMap((g) => g.sections), ...links, ...patterns]
const entries = sections.flatMap((s) => s.entries)
const words = (query) => find(query).flatMap((s) => s.entries.map((e) => e[0]))
const texts = (text, kind) => check(text).filter((f) => f.kind === kind).map((f) => f.text)

test('every word is listed once, explained and used in its example', () => {
  const seen = new Set()
  for (const [word, meaning, example] of entries) {
    assert.ok(!seen.has(word), word + ' is listed twice')
    seen.add(word)
    assert.ok(meaning, word)
    // A pattern's example fills its blanks and keeps the rest.
    const parts = word.toLowerCase().split('___')
    assert.ok(parts.every((part) => example.toLowerCase().includes(part)), word + ': ' + example)
    assert.ok(!example.includes('___'), word)
  }
})
test('finds a word, its other forms, a feeling and a plain word', () => {
  assert.equal(words('silk')[0], 'silken')
  assert.equal(words('whispering')[0], 'whispered')
  assert.ok(words('Nervous').includes('stammered'))
  assert.ok(words('says').includes('replied'))
  assert.ok(words('in the misty mountain').includes('misty'))
  assert.equal(words('furious')[0], 'furious')
  assert.ok(words('wet').includes('drenched'))
  assert.ok(!words('she').includes('gushed'))
  for (const plain of ['the', 'of', 'zzz']) assert.deepEqual(find(plain), [], plain)
  assert.deepEqual(find(' '), [])
})
test('no two groups open from the same word', () => {
  const names = groups.flatMap((g) => [g.name.toLowerCase(), ...(g.forms ?? [])])
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [])
})
test('explains the words of a classic fantasy opening', () => {
  const opening =
    'chronicler shadowed hollow vengeance fates woven scent woodsmoke stale ale bustling tavern frontier patters shuttered ' +
    'dreary emptiness dim rugged mercenaries merchants gamble haze waterlogged cloak cautious rapier weary gravelly alleys ' +
    'blade caravan ambushed bandits ash pouch rough-hewn clinks'
  for (const word of opening.split(' ')) assert.equal(find(word)[0]?.title, 'Meaning', word)
})
test('picks words out of a pasted text and leaves names alone', () => {
  const text = 'The ferry smelled of tar. “Marsh fever,” Odile said, and Odile’s lantern swung. Lanterns swung on.'
  const seen = vocabulary(text)
  assert.equal(seen.get('tar'), 'The ferry smelled of tar.')
  assert.ok(seen.has('marsh'))
  assert.ok(seen.has('lantern'))
  assert.ok(!seen.has('odile'))
  assert.equal(vocabulary('').size, 0)
  assert.equal(novelWord('alleys')[0], 'alley')
  assert.equal(novelWord('table'), undefined)
})
test('fixes sure mistakes and leaves correct text alone', () => {
  const fixed = (text) => {
    for (let f; (f = check(text).find((x) => x.kind === 'fix')); ) {
      const [start, end] = f.spots[0]
      text = text.slice(0, start) + f.fix + text.slice(end)
    }
    return text
  }
  assert.equal(
    fixed('The the king could of ate a apple , and i was suppose to see alot more then that.'),
    'The king could have ate an apple, and I was supposed to see a lot more than that.',
  )
  const fine =
    'He had had a uniform, a European map and a one-way ticket. He could of course wait... a unicorn is a useful friend. Plan A is best.'
  assert.equal(fixed(fine), fine)
})
test('points at style habits with exact positions', () => {
  const text = 'She saw a very old door. “Go,” he said quietly.'
  assert.deepEqual(texts(text, 'filter'), ['she saw'])
  assert.deepEqual(texts(text, 'adverb'), ['said quietly'])
  const [[start, end]] = check(text).find((f) => f.kind === 'weak').spots
  assert.equal(text.slice(start, end), 'very')
  assert.deepEqual(texts('A lantern. My lantern! Your lantern?', 'repeat'), ['lantern'])
  assert.deepEqual(texts('A lantern.' + ' No.'.repeat(90) + ' A lantern. A lantern.', 'repeat'), [])
  assert.deepEqual(texts('Rowan ran. Then Rowan hid. Poor Rowan!', 'repeat'), [])
  assert.deepEqual(texts('He ran. He hid. He slept.', 'start'), ['He'])
  assert.deepEqual(texts('He ran. He hid. We slept.', 'start'), [])
  assert.equal(texts('word '.repeat(41) + '.', 'long').length, 1)
  assert.equal(texts('word '.repeat(40) + '.', 'long').length, 0)
  assert.deepEqual(texts('The scent of ___ and ___ hung over the inn.', 'blank'), ['___'])
  assert.deepEqual(check(''), [])
})
test('stays quick on a very long chapter', () => {
  const text = 'She saw the lantern near a very old gate, and Rowan said softly that it was late. '.repeat(1500)
  const start = performance.now()
  check(text)
  assert.ok(performance.now() - start < 1000)
})
