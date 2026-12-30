import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = await mkdtemp(join(tmpdir(), 'crosstales-dictionary-'))
const server = spawn(
  resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  ),
  [],
  {
    env: { ...process.env, CROSSTALES_ADDR: '127.0.0.1:0', CROSSTALES_DB: join(dir, 'test.sqlite3') },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  },
)
const stopped = once(server, 'exit')
after(async () => {
  server.kill()
  await stopped
  await rm(dir, { recursive: true, force: true })
})
const [first] = await once(server.stdout, 'data')
const base = String(first).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
const call = (path, method = 'GET', body, cookie = '') =>
  fetch(base + '/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CrosSTales': '1', Cookie: cookie },
    body: body && JSON.stringify(body),
  })
const enroll = async (name) => {
  const r = await call('signup', 'POST', { email: name + '@example.test', password: randomUUID(), name })
  assert.equal(r.status, 200)
  return r.headers.get('set-cookie').split(';')[0]
}
const cookie = await enroll('mara')
const look = async (word) => (await call('words/' + encodeURIComponent(word), 'GET', undefined, cookie)).json()

test('explains a word, its forms and its relatives', async () => {
  const [ingenue] = await look('ingenue')
  assert.equal(ingenue.level, 'Rare')
  assert.match(ingenue.senses[0].meaning, /actress/)
  assert.ok(ingenue.senses[0].wider.includes('actor'))
  const [gravelly] = await look('gravelly')
  assert.ok(gravelly.senses.some((s) => s.same.includes('raspy') && s.example === 'a gravelly voice'))
  const [walk] = await look('walked')
  assert.equal(walk.word, 'walk')
  assert.equal(walk.level, 'Common')
  assert.ok(walk.senses.every((s) => s.kind === 'verb'))
  assert.ok(walk.senses[0].exact.includes('stroll'))
  assert.ok((await look('happy'))[0].senses[0].opposite.includes('unhappy'))
  for (const [form, word] of [['woven', 'weave'], ['mercenaries', 'mercenary'], ['pouches', 'pouch'], ['shrugged', 'shrug'], ['dreariest', 'dreary']])
    assert.ok((await look(form)).some((f) => f.word === word), form)
  assert.deepEqual(await look('eldertreeish'), [])
  assert.deepEqual(await look("x' OR 1=1 --"), [])
})
test('never suggests a slur', async () => {
  for (const word of ['person', 'foreigner', 'black', 'woman'])
    for (const found of await look(word))
      for (const sense of found.senses)
        for (const other of [...sense.same, ...sense.near, ...sense.exact].slice(0, 6))
          for (const back of (await look(other.toLowerCase())).filter((b) => b.word === other))
            assert.ok(back.senses.every((s) => s.label !== 'Offensive'), word + ' suggests ' + other)
})
test('picks out only the harder words of a text, in order', async () => {
  const r = await call('words', 'POST', { words: ['the', 'rapiers', 'chair', 'dreary', 'zzzz'] }, cookie)
  assert.deepEqual((await r.json()).map((w) => [w.text, w.word, w.level]), [
    ['rapiers', 'rapier', 'Rare'],
    ['dreary', 'dreary', 'Uncommon'],
  ])
  assert.equal((await call('words', 'POST', { words: Array(5001).fill('a') }, cookie)).status, 400)
})
test('keeps saved words private to their author', async () => {
  assert.equal((await call('words/ale')).status, 401)
  assert.equal((await call('words', 'POST', { words: ['ale'] })).status, 401)
  const item = { id: randomUUID(), revision: 0, word: 'misty', meaning: 'gabon' }
  assert.equal((await call('studio/words', 'PUT', item, cookie)).status, 200)
  assert.equal((await call('studio/words', 'PUT', { ...item, id: randomUUID(), word: ' ' }, cookie)).status, 400)
  assert.equal((await call('studio/words', 'PUT', { ...item, id: randomUUID(), meaning: 'x'.repeat(501) }, cookie)).status, 400)
  const [saved] = await (await call('studio/words', 'GET', undefined, cookie)).json()
  assert.equal(saved.meaning, 'gabon')
  assert.deepEqual(await (await call('studio/words', 'GET', undefined, await enroll('other'))).json(), [])
  assert.equal((await call('studio/words/' + item.id + '/1', 'DELETE', undefined, cookie)).status, 200)
})
