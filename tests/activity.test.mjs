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
  // Honolulu is always a calendar day behind Kiritimati, so changing zones
  // moves a planned pause from tomorrow to today.
  await request('home', 'PUT', {desk: {...desk, timezone: ''}})
  const early = await home()
  const day = (n) => new Date(Date.parse(early.todayKey) + n * 86_400_000).toISOString().slice(0, 10)
  assert.equal(early.nextPause, day(1))
  for (const [first, last] of [[day(0), day(1)], [day(1), day(8)], [day(91), day(91)], [day(3), day(2)], ['soon', day(2)]])
    await request('home/pause', 'PUT', {first, last}, 400)
  await request('home/pause', 'PUT', {first: day(1), last: day(7)})
  const planned = await home()
  assert.deepEqual(planned.pause, {first: day(1), last: day(7)})
  assert.equal(planned.desk.paused, false)
  await request('home/pause', 'PUT', {first: day(30), last: day(31)}, 400)
  await request('home', 'PUT', {desk})
  assert.equal((await home()).desk.paused, true)
  await request('home/pause', 'PUT', null)
  const resumed = await home()
  assert.equal(resumed.pause, null)
  assert.equal(resumed.desk.paused, false)
  assert.equal(resumed.nextPause, day(2))

  // Session rules are prospective, and the stored paste count retains provenance.
  await request('preferences', 'PUT', { detectPaste: false, subtractRemoved: true })
  await save(5, { typed: 0, pasted: 5, activeMs: 0 })
  const includingPaste = await home()
  assert.equal(includingPaste.today, 55)
  assert.equal(includingPaste.pasted, 55)
  chapter.body = chapter.body.slice(0, -15)
  await save(0, { typed: 0, pasted: 0, removed: 100, activeMs: 0 })
  assert.equal((await home()).today, 52) // only three words actually removed
  await request('preferences', 'PUT', { subtractRemoved: false })
  chapter.body = chapter.body.slice(0, -10)
  await save(0, { typed: 0, pasted: 0, removed: 2, activeMs: 0 })
  assert.equal((await home()).today, 52)
  await request('preferences', 'PUT', { tracking: false })
  await save(12, { typed: 12, pasted: 0, activeMs: 60_000 })
  const stopped = await home()
  assert.equal(stopped.today, 52)
  assert.equal(stopped.todayMinutes, 1)
  assert.equal(stopped.shelf[0].words, 122)
  await request('preferences', 'PUT', { pauseAfter: 0 }, 400)
  await signup('Rowan')
  const other = await home()
  assert.deepEqual(other.desk, {})
  assert.deepEqual(other.shelf, [])
  assert.equal(other.last, null)
  assert.equal(other.xp, 0)

  // Each session is one row. The free week and short-session filter are the server's.
  const draft = { ...document, chapters: [{ ...chapter, id: randomUUID(), body: '' }] }
  const book = (await request('novels', 'POST', draft)).id
  let draftRevision = 1
  const write = async (added, activity) => {
    draft.chapters[0].body += 'snow '.repeat(added)
    const saved = await request('novels/' + book, 'PUT', { revision: draftRevision, document: draft, activity })
    draftRevision = saved.revision
  }
  const now = Date.now()
  const ago = now - 8 * 86_400_000
  await write(20, { typed: 20, pasted: 0, activeMs: 60_000, session: now })
  await write(15, { typed: 10, pasted: 5, activeMs: 30_000, session: now })
  await write(4, { typed: 4, pasted: 0, activeMs: 5000, session: now - 5000 })
  await write(30, { typed: 30, pasted: 0, activeMs: 90_000, session: ago })
  await write(10, { typed: 10, pasted: 0, activeMs: 0, session: now + 2 * 86_400_000 })
  const long = { novel: book, started: now, words: 30, ms: 90_000 }
  const short = { novel: book, started: now - 5000, words: 4, ms: 5000 }
  assert.deepEqual(await request('home/sessions'), { sessions: [long], hidden: 1 })
  await request('preferences', 'PUT', { hideShort: false })
  assert.deepEqual((await request('home/sessions')).sessions, [long, short])
  await request('membership/checkout', 'POST', { plan: 'storyteller' })
  assert.deepEqual(await request('home/sessions'), {
    sessions: [long, short, { novel: book, started: ago, words: 30, ms: 90_000 }], hidden: 0,
  })
  await request('preferences', 'PUT', { tracking: false })
  await write(10, { typed: 10, pasted: 0, activeMs: 60_000, session: now })
  assert.deepEqual((await request('home/sessions')).sessions[0], long)
  assert.equal((await home()).shelf[0].written, 1)

  const goal = {
    id: randomUUID(), revision: 0, type: 'novel_words', target: 50_000, novel: book,
    deadline: '2027-03-01', notes: '', created: '2026-12-27', start: 89,
  }
  for (const [change, status] of [
    [{ target: 0 }, 400], [{ target: 10_000_001 }, 400], [{ target: 1.5 }, 400],
    [{ type: 'daily_words' }, 400], [{ type: 'weekly_words' }, 400], [{ deadline: 'soon' }, 400],
    [{ novel: '' }, 400], [{ novel: id }, 404],
  ])
    await request('studio/goals', 'PUT', { ...goal, ...change }, status)
  await request('studio/goals', 'PUT', goal)
  await request('studio/goals', 'PUT', { ...goal, revision: 1, target: 60_000 })
  assert.deepEqual(await request('studio/goals'), [{ ...goal, revision: 2, target: 60_000 }])
  await request('studio/goals/' + goal.id + '/2', 'DELETE')
  assert.deepEqual(await request('studio/goals'), [])
})
