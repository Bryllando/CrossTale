import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('desk settings, local days, typed words, paste and activity persist per writer', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'crosstales-desk-'))
  const exe = resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  )
  const child = spawn(exe, [], {
    env: { ...process.env, CROSSTALES_DB: join(dir, 'test.sqlite3'), CROSSTALES_ADDR: '127.0.0.1:0' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exited = once(child, 'exit')
  t.after(async () => {
    child.kill()
    await exited
    await rm(dir, { recursive: true, force: true })
  })
  const [line] = await Promise.race([
    once(child.stdout, 'data'),
    exited.then(() => { throw Error('Test server exited early') }),
  ])
  const base = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  let cookie = ''
  const request = async (path, method = 'GET', value, expected = 200) => {
    const response = await fetch(base + '/api/' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CrosSTales': '1',
        'X-CrosSTales-Time-Zone': 'Pacific/Honolulu',
        Cookie: cookie,
      },
      body: JSON.stringify(value),
    })
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    if (path === 'signup') cookie = response.headers.get('set-cookie').split(';')[0]
    return result
  }
  const signup = (name) =>
    request('signup', 'POST', { name, email: name + '@example.test', password: 'testing-123' })
  const home = () => request('home?desk=1')
  await signup('Robin')
  const desk = {
    widgets: [{ name: 'Calendar', size: 2, accent: 'Forest' }],
    timezone: 'Pacific/Kiritimati',
    paused: false,
    todos: [{text: 'Revise chapter 1', done: false}],
  }
  const hawaii = (await home()).todayKey
  await request('home', 'PUT', { desk })
  await request('home', 'PUT', { desk: { timezone: 'Invalid/Zone' } }, 400)
  assert.deepEqual((await home()).desk, desk)
  assert.notEqual((await home()).todayKey, hawaii)
  const chapter = { id: randomUUID(), title: 'Rain', volume: '', status: 'Pending', body: '' }
  const document = {
    title: 'Seasons', genre: 'Fantasy', synopsis: '', chapters: [chapter],
    characters: [{ id: randomUUID(), name: 'Fern', role: 'Supporting', bio: 'Botanist' }],
    links: [], notes: [], pins: [], design: { author: 'Robin', dedication: '', theme: 'Classic' },
  }
  const outline = { ...chapter, id: randomUUID(), title: 'Autumn', description: 'Plan the setting.', edited:Date.now()+5000 }
  document.chapters.push(outline)
  const { id } = await request('novels', 'POST', document)
  const initial = await home()
  assert.deepEqual(initial.recent.map(c=>c.chapter), [chapter.id, outline.id])
  assert.equal(initial.recent[1].excerpt, 'Plan the setting.')
  assert.equal(initial.last, null)
  assert.equal(initial.shelf[0].words, 0)
  assert.equal(initial.milestones.manuscript, false)
  let revision = 1
  const save = async (added, activity) => {
    chapter.body += 'rain '.repeat(added)
    chapter.edited = Date.now()
    const data = await request('novels/' + id, 'PUT', { revision, document, activity })
    revision = data.revision
  }
  await save(10) // legacy, unknown input method
  await save(50, { typed: 0, pasted: 50, activeMs: 0 })
  await save(49, { typed: 49, pasted: 0, activeMs: 59_999 })
  const before = await home()
  assert.deepEqual([before.words, before.today, before.streak, before.minutes], [49, 49, 0, 0])
  assert.deepEqual([before.pasted, before.legacyWords, before.xp], [50, 10, 9])
  await save(1, { typed: 1, pasted: 0, activeMs: 1 })
  const after = await home()
  assert.deepEqual([after.words, after.today, after.streak, after.bestStreak], [50, 50, 1, 1])
  assert.deepEqual([after.minutes, after.todayMinutes, after.xp], [1, 1, 22])
  assert.equal(after.achievements.length, 2)
  assert.deepEqual(after.activity, [{day: after.todayKey, words: 50, minutes: 1}])
  assert.equal(after.last.excerpt, chapter.body.trim().slice(0, 360))
  assert.equal(after.last.edited, chapter.edited)
  assert.deepEqual(after.recent[0], after.last)
  assert.equal(after.recent[1].chapter, outline.id)
  assert.equal(after.recent[1].words, 0)
  assert.equal(after.shelf[0].words, 110)
  assert.equal(after.shelf[0].spotlight.name, 'Fern')
  assert.equal((await request('home')).words, 110)
  await request('novels/' + id, 'PUT', {
    revision: revision - 1, document, activity: { typed: 20, pasted: 0, activeMs: 60_000 },
  }, 409)
  assert.equal((await home()).xp, after.xp)
  await request('home', 'PUT', {desk: {...desk, paused: true}})
  assert.equal((await home()).desk.paused, true)
  await request('home', 'PUT', {desk})
  assert.equal((await home()).desk.paused, false)
  await signup('Rowan')
  const other = await home()
  assert.deepEqual(other.desk, {})
  assert.deepEqual(other.shelf, [])
  assert.equal(other.last, null)
  assert.equal(other.xp, 0)
})
