import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'

test('authors can save, reopen, and delete novels with session isolation and revision checks', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'crosstales-test-'))
  const file = resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  )
  const child = spawn(file, [], {
    env: {
      ...process.env,
      CROSSTALES_ADDR: '127.0.0.1:0',
      CROSSTALES_DB: join(dir, 'test.sqlite3'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  })
  const exited = once(child, 'exit')
  t.after(async () => {
    child.kill()
    await exited
    await rm(dir, { recursive: true, force: true })
  })
  const first = await Promise.race([
    once(child.stdout, 'data'),
    exited.then((v) => {
      throw Error('Server exited ' + v)
    }),
    delay(10000, null, { ref: false }).then(() => {
      throw Error('Startup timed out')
    }),
  ])
  const base = String(first[0]).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  const call = async (path, method = 'GET', body, cookie = '') =>
    fetch(base + '/api/' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CrosSTales': '1',
        Cookie: cookie,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const credentials = {
    email: 'writer@example.test',
    password: 'demo-only-phrase',
    name: 'Mara',
  }
  assert.equal((await call('novels')).status, 401)
  const r = await call('signup', 'POST', credentials)
  assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie').split(';')[0]
  assert.match(r.headers.get('set-cookie'), /HttpOnly/)
  assert.equal((await call('signup', 'POST', credentials)).status, 409)
  assert.equal(
    (await (await call('session', 'GET', undefined, cookie)).json()).name,
    'Mara',
  )
  const chapter = {
    id: randomUUID(),
    title: 'First light',
    volume: 'I',
    status: 'Draft',
    body: 'The opening line.',
    history: [],
  }
  const doc = {
    title: 'The Archive',
    synopsis: 'A lost book.',
    genre: 'Fantasy',
    chapters: [chapter],
    characters: [],
    links: [],
    notes: [],
    pins: [],
    design: { theme: 'Classic', author: 'Mara', dedication: '' },
  }
  const created = await call('novels', 'POST', doc, cookie)
  assert.equal(created.status, 200)
  const { id, revision } = await created.json(),
    route = 'novels/' + id
  assert.equal(
    (await (await call('novels', 'GET', undefined, cookie)).json())[0].chapters,
    1,
  )
  // Documents saved before chapter descriptions still open.
  const legacy = await (await call(route, 'GET', undefined, cookie)).json()
  assert.deepEqual(legacy.document.chapters, [chapter])
  doc.chapters[0].description = 'x'.repeat(151)
  assert.equal(
    (await call(route, 'PUT', { document: doc, revision }, cookie)).status,
    400,
  )
  doc.chapters[0].description = 'x'.repeat(150)
  doc.chapters[0].body = 'A revised opening.'
  assert.equal(
    (await call(route, 'PUT', { document: doc, revision }, cookie)).status,
    200,
  )
  assert.equal(
    (await call(route, 'PUT', { document: doc, revision }, cookie)).status,
    409,
  )
  const second = await call('signup', 'POST', {
    ...credentials,
    email: 'another@example.test',
  })
  const other = second.headers.get('set-cookie').split(';')[0]
  assert.equal((await call(route, 'GET', undefined, other)).status, 404)
  assert.equal(
    (await call(route, 'PUT', { document: doc, revision: 2 }, other)).status,
    404,
  )
  assert.equal(
    (await call(route + '?revision=2', 'DELETE', undefined, other)).status,
    404,
  )
  assert.equal((await call('signout', 'POST', undefined, cookie)).status, 200)
  assert.equal((await call(route, 'GET', undefined, cookie)).status, 401)
  const login = await call('signin', 'POST', credentials)
  const next = login.headers.get('set-cookie').split(';')[0]
  assert.equal(
    (await (await call(route, 'GET', undefined, next)).json()).document
      .chapters[0].description,
    doc.chapters[0].description,
  )
  assert.equal(
    (await (await call(route, 'GET', undefined, next)).json()).document
      .chapters[0].body,
    'A revised opening.',
  )
  assert.equal(
    (await call(route + '?revision=1', 'DELETE', undefined, next)).status,
    409,
  )
  assert.equal(
    (await call(route + '?revision=2', 'DELETE', undefined, next)).status,
    200,
  )
  assert.equal((await call(route, 'GET', undefined, next)).status, 404)

  await t.test(
    'chapters nest three levels and volumes are named once',
    async () => {
      const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((title) => ({
        ...chapter,
        id: randomUUID(),
        title,
      }))
      const nest = (chapters, volumes = []) =>
        call('novels', 'POST', { ...doc, chapters, volumes }, next)
      const under = (child, parent, extra) => ({
        ...child,
        parent: parent.id,
        ...extra,
      })
      const good = [
        a,
        under(b, a),
        under(c, b),
        under(d, a, { interlude: 'after' }),
      ]
      const volumes = [{ title: 'I', number: 1 }]
      const saved = await nest(good, volumes)
      assert.equal(saved.status, 200)
      const { id, document } = await saved.json()
      assert.deepEqual(document.chapters, good)
      assert.deepEqual(document.volumes, volumes)
      for (const bad of [
        [a, under(b, a), under(c, b), under(d, c)],
        [under(a, b), under(b, a)],
        [under(a, a)],
        [under(a, b)],
        [{ ...a, interlude: 'before' }],
        [a, under(b, a, { interlude: 'before' }), under(c, b)],
      ])
        assert.equal((await nest(bad)).status, 400)
      assert.equal((await nest([a], [...volumes, ...volumes])).status, 400)
      assert.equal((await nest([a], [{ title: ' ', number: 1 }])).status, 400)
      assert.equal(
        (await call('novels/' + id + '?revision=1', 'DELETE', undefined, next))
          .status,
        200,
      )
    },
  )

  const answers = {
    writer: 'Student',
    method: 'Plotter',
    stages: ['Writing', 'Editing'],
    genres: ['Fantasy', 'Cozy mystery'],
    needs: ['Organization'],
    discovery: '',
  }
  const payload = {
    name: 'Quill',
    experience: answers.writer,
    focus: 'Organization',
    document: doc,
    answers,
  }
  const read = async (path, who) =>
    (await call(path, 'GET', undefined, who)).json()
  await t.test(
    'scene chapters, versions and deleted batches round-trip without counting restores as writing',
    async () => {
      const hero = { id: randomUUID(), name: 'Mara', role: 'Lead', bio: '' }
      const first = {
        id: randomUUID(),
        title: 'The crossing',
        body: 'Mara crossed the bridge.',
        status: 'In Progress',
        summary: 'Mara returns.',
        location: 'The river',
        pov: hero.id,
        purpose: 'Get home',
        conflict: 'The bridge is broken.',
        outcome: 'She reaches the other side.',
        notes: 'x'.repeat(500),
      }
      const second = {
        id: randomUUID(),
        title: 'Arrival',
        body: 'Nobody was waiting.',
        status: 'Needs Revision',
        pov: '',
      }
      const child = {
        ...chapter,
        id: randomUUID(),
        parent: chapter.id,
        title: 'The journey',
        body: first.body + '\n\n' + second.body,
        scenes: [first, second],
        history: ['An old text draft.', [{ ...first, status: 'Draft' }]],
      }
      const book = { ...doc, characters: [hero], chapters: [chapter, child] }
      const created = await call('novels', 'POST', book, next)
      assert.equal(created.status, 200)
      const resource = 'novels/' + (await created.json()).id
      const save = (revision, document) =>
        call(resource, 'PUT', { revision, document }, next)
      assert.deepEqual((await read(resource, next)).document, book)
      const baseline = await read('home', next)
      const batch = {
        deleted: Date.now(),
        items: [{ index: 1, chapter: child }],
      }
      const removed = { ...book, chapters: [chapter], trash: [batch] }
      assert.equal((await save(1, removed)).status, 200)
      assert.deepEqual((await read(resource, next)).document, removed)
      assert.equal((await read('novels', next))[0].chapters, 1)
      assert.equal((await save(1, book)).status, 409)
      // The source parent can be permanently removed while its child is in the bin.
      assert.equal((await save(2, { ...removed, chapters: [] })).status, 200)
      const restored = { ...book, chapters: [{ ...child, parent: undefined }] }
      assert.equal((await save(3, restored)).status, 200)
      assert.deepEqual(await read('home', next), baseline)
      const stored = await read(resource, next)
      assert.equal(stored.document.trash, undefined)
      assert.deepEqual(stored.document.chapters[0].history, child.history)
      assert.deepEqual(stored.document.chapters[0].scenes, child.scenes)
      const edited = stored.document.chapters[0]
      edited.scenes[1].body += ' Yet.'
      edited.scenes[1].status = 'Done'
      edited.body += ' Yet.'
      assert.equal((await save(4, stored.document)).status, 200)
      assert.equal((await read('home', next)).words, baseline.words + 1)
      assert.equal((await read('home', next)).last.chapter, child.id)
      assert.equal(
        (await call(resource + '?revision=5', 'DELETE', undefined, next))
          .status,
        200,
      )
    },
  )
  await t.test(
    'invalid scenes, versions and recycle bin entries cannot replace a manuscript',
    async () => {
      const scene = {
        id: randomUUID(),
        title: 'Dawn',
        status: 'Draft',
        body: chapter.body,
      }
      const stored = await (await call('novels', 'POST', doc, next)).json()
      const resource = 'novels/' + stored.id
      const reject = async (changes) => {
        const input = { document: { ...doc, ...changes }, revision: 1 }
        assert.equal((await call(resource, 'PUT', input, next)).status, 400)
      }
      for (const invalid of [
        { body: 'Different text' },
        { title: ' ' },
        { title: 'x'.repeat(241) },
        { status: 'Pending' },
        { pov: 'not a character ID' },
        { id: chapter.id },
        ...[
          'summary',
          'location',
          'purpose',
          'conflict',
          'outcome',
          'notes',
        ].map((field) => ({ [field]: 'x'.repeat(501) })),
      ]) {
        await reject({
          chapters: [{ ...chapter, scenes: [{ ...scene, ...invalid }] }],
        })
      }
      await reject({
        chapters: [
          {
            ...chapter,
            scenes: [scene, scene],
            body: scene.body + '\n\n' + scene.body,
          },
        ],
      })
      await reject({ chapters: [{ ...chapter, history: [[scene, scene]] }] })
      await reject({
        chapters: [{ ...chapter, history: Array(11).fill([scene]) }],
      })
      await reject({
        chapters: [{ ...chapter, history: [[{ ...scene, title: '' }]] }],
      })
      const batch = (c) => ({
        deleted: Date.now(),
        items: [{ index: 0, chapter: c }],
      })
      const gone = { ...chapter, id: randomUUID(), scenes: [scene] }
      await reject({ trash: [batch(chapter)] })
      await reject({ trash: [batch(gone), batch(gone)] })
      await reject({ trash: [batch({ ...gone, body: '' })] })
      await reject({ trash: [batch({ ...gone, parent: gone.id })] })
      await reject({ trash: [{ deleted: Date.now(), items: [] }] })
      await reject({
        chapters: [{ ...chapter, scenes: [scene] }],
        trash: [batch(gone)],
      })
      assert.deepEqual(await read(resource, next), stored)
      assert.equal(
        (await call(resource + '?revision=1', 'DELETE', undefined, next))
          .status,
        200,
      )
    },
  )
  await t.test('the map preserves an existing author’s novel', async () => {
    const existing = await (await call('novels', 'POST', doc, other)).json()
    const session = await read('session', other)
    assert.equal(session.hasNovels, true)
    assert.equal(session.onboarded, false)
    const result = await call('onboarding', 'POST', payload, other)
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), {
      id: existing.id,
      destination: '/novels',
    })
    assert.equal((await read('novels', other)).length, 1)
    assert.deepEqual((await read('home', other)).preferences, answers)
  })
  await t.test(
    'the map enforces choice limits and concurrent submissions create one starter novel',
    async () => {
      const signup = await call('signup', 'POST', {
        ...credentials,
        email: 'first-map@example.test',
      })
      const fresh = signup.headers.get('set-cookie').split(';')[0]
      const starter = structuredClone(doc)
      starter.chapters = ['Welcome to your novel', 'What to do next'].map(
        (title) => ({ ...chapter, id: randomUUID(), title, body: '' }),
      )
      const welcome = { ...payload, document: starter }
      const draft = {
        revision: 0,
        step: 2,
        answers: { ...answers, name: 'Quill', title: '', other: '' },
      }
      assert.equal((await call('onboarding', 'PUT', draft)).status, 401)
      assert.equal(
        (await call('onboarding', 'PUT', { ...draft, step: 9 }, fresh)).status,
        400,
      )
      assert.equal((await call('onboarding', 'PUT', draft, fresh)).status, 200)
      assert.deepEqual((await read('session', fresh)).onboardingDraft, {
        ...draft,
        revision: 1,
      })
      assert.equal((await read('session', other)).onboardingDraft, undefined)
      assert.equal((await call('onboarding', 'PUT', draft, fresh)).status, 409)
      assert.equal(
        (await call('onboarding', 'POST', { ...welcome, revision: 0 }, fresh))
          .status,
        409,
      )
      for (const invalid of [
        { genres: ['Fantasy', 'Horror', 'Romance'] },
        { genres: ['Fantasy', 'Fantasy'] },
        { stages: ['unknown'] },
        { method: 'unknown' },
        { genres: ['a custom genre that is too long'] },
      ]) {
        assert.equal(
          (
            await call(
              'onboarding',
              'POST',
              { ...welcome, answers: { ...answers, ...invalid } },
              fresh,
            )
          ).status,
          400,
        )
      }
      assert.equal((await read('session', fresh)).onboarded, false)
      assert.deepEqual(await read('novels', fresh), [])
      const results = await Promise.all(
        [1, 2].map(() => call('onboarding', 'POST', welcome, fresh)),
      )
      assert.ok(results.every((r) => r.status === 200))
      const [first, again] = await Promise.all(results.map((r) => r.json()))
      assert.deepEqual(first, again)
      assert.equal(first.destination, '/novel/' + first.id + '/chapters')
      assert.equal((await read('session', fresh)).name, 'Quill')
      assert.equal((await read('session', fresh)).onboarded, true)
      assert.equal((await read('session', fresh)).onboardingDraft, undefined)
      assert.equal(
        (await call('onboarding', 'PUT', { ...draft, revision: 1 }, fresh))
          .status,
        409,
      )
      assert.equal((await read('novels', fresh)).length, 1)
      const resource = 'novels/' + first.id
      const stored = await read(resource, fresh)
      assert.equal(stored.document.chapters.length, 2)
      assert.deepEqual((await read('home', fresh)).milestones, {
        profile: true,
        novel: true,
        manuscript: false,
        cast: false,
      })
      stored.document.chapters[1].body = 'One lantern still glowed.'
      assert.equal((await call(resource, 'PUT', stored, fresh)).status, 200)
      const home = await read('home', fresh)
      assert.deepEqual([home.words, home.today, home.streak], [4, 4, 1])
      assert.equal(home.milestones.manuscript, true)
      assert.equal(home.last.chapter, stored.document.chapters[1].id)
      assert.equal((await read('home', other)).last, null)
      assert.equal(
        (await call('home', 'PUT', ['Last written', 'Last written'], fresh))
          .status,
        400,
      )
      const widgets = ['Words inked', 'Last written']
      assert.equal((await call('home', 'PUT', widgets, fresh)).status, 200)
      assert.deepEqual((await read('home', fresh)).widgets, widgets)
      assert.equal((await read('home', other)).widgets.length, 4)
      assert.equal(
        (await call(resource + '?revision=2', 'DELETE', undefined, fresh))
          .status,
        200,
      )
      const retry = await call('onboarding', 'POST', welcome, fresh)
      assert.equal((await retry.json()).destination, '/novels')
      assert.deepEqual(await read('novels', fresh), [])
    },
  )
})
