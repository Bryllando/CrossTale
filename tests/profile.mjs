import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-profile-'))
const output = '.qa/profile/frames'
await mkdir(output, { recursive: true })
const server = spawn(
  resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  ),
  [],
  {
    env: {
      ...process.env,
      CROSSTALES_ADDR: '127.0.0.1:0',
      CROSSTALES_DB: join(scratch, 'profile.sqlite3'),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const stopped = once(server, 'exit')
let browser
try {
  const [line] = await Promise.race([
    once(server.stdout, 'data'),
    stopped.then(() => {
      throw new Error('The test server stopped during startup')
    }),
  ])
  const baseURL = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' },
  )
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1536, height: 820 },
  })
  async function post(path, data) {
    const res = await context.request.post('/api/' + path, {
      data,
      headers: { 'X-CrosSTales': '1' },
    })
    assert.ok(res.ok(), await res.text())
  }
  const credentials = {
    name: 'Iris',
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  }
  await post('signup', credentials)
  await post('onboarding', {
    name: 'Iris',
    experience: 'Student',
    focus: 'Organization',
    answers: {
      writer: 'Student',
      method: 'Plotter',
      stages: ['Writing'],
      genres: ['Mystery'],
      needs: ['Organization'],
      discovery: '',
    },
    document: {
      title: 'Tidal Channels',
      genre: 'Mystery',
      synopsis: '',
      chapters: [
        {
          id: randomUUID(),
          title: 'The beacon',
          volume: '',
          status: 'Pending',
          history: [],
          body: '',
        },
      ],
      characters: [],
      links: [],
      notes: [],
      pins: [],
      design: { author: 'Iris', dedication: '', theme: 'Classic' },
    },
  })

  const errors = []
  context.on('weberror', (error) => errors.push(error.error().message))
  context.setDefaultTimeout(15000)
  const page = await context.newPage()

  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(360)
    await page.screenshot({
      path: output + '/' + name + '.png',
      fullPage: true,
    })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      name + ' overflows',
    )
  }
  const request = async (ctx, path, method = 'GET', data, status = 200) => {
    const res = await ctx.request.fetch('/api/' + path, {
      method,
      headers: { 'X-CrosSTales': '1' },
      data,
    })
    assert.equal(
      res.status(),
      status,
      path + ' ' + (res.ok() ? '' : await res.text()),
    )
    return res.json()
  }
  const get = (path) => request(context, path)
  await page.goto('/novels')
  await button('Open profile menu').click()
  await button('View profile').click()
  await field('Full name').waitFor()
  await snap('profile')
  await field('Full name').fill('Iris River')
  await button('Save private details').click()
  await page.getByText('Private details saved.').waitFor()
  assert.equal((await get('session')).name, 'Iris River')
  await request(
    context,
    'account',
    'PUT',
    { name: 'Conflict', gender: '', photo: '', revision: 0 },
    409,
  )
  await button('Set up author profile').click()
  await field('Pen name').fill('Piper')
  await page.getByPlaceholder('e.g. wandering_quill').fill('iris_99')
  await button('Mystery').click()
  await button('Continue').click()
  await button('All CrosSTales authors').click()
  await button('Continue').click()
  await button('Save author profile').click()
  await page.getByText('Author profile saved.').waitFor()
  await snap('author')
  await page.goBack()
  await field('Full name').waitFor()
  await button('Friends').click()
  const peer = await browser.newContext({ baseURL })
  await request(peer, 'signup', 'POST', {
    name: 'Private name',
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  })
  const card = {
    id: 'profile',
    penName: 'Briar',
    bio: 'Once upon a time',
    photo: '',
    username: 'briar',
    visibility: 'private',
    revision: 0,
  }
  await request(
    peer,
    'studio/author',
    'PUT',
    { ...card, username: 'IRIS_99' },
    409,
  )
  await request(peer, 'studio/author', 'PUT', card)
  assert.deepEqual(await get('account/friends?username=briar'), [])
  await request(peer, 'studio/author', 'PUT', {
    ...card,
    revision: 1,
    visibility: 'authors',
  })
  await field('Find an author').fill('@briar')
  await button('Find author').click()
  await button('Send request').click()
  await button('Cancel request').waitFor()
  const [incoming] = await request(peer, 'account/friends')
  assert.equal(incoming.state, 'incoming')
  assert.equal(incoming.penName, 'Piper')
  assert.ok(!JSON.stringify(incoming).includes('Iris River'))
  await request(peer, 'account/friends', 'POST', {
    action: 'accept',
    username: 'iris_99',
  })
  await page.reload()
  await button('Remove friend').waitFor()
  await button('View author').click()
  await page.getByRole('dialog').getByText('Once upon a time').waitFor()
  await page.keyboard.press('Escape')
  await snap('friends')
  await button('Block').click()
  await button('Unblock').waitFor()
  assert.deepEqual(await request(peer, 'account/friends?username=iris_99'), [])
  await button('Unblock').click()
  await button('Security').click()
  await button('Change password').waitFor()
  await snap('security')
  await request(context, 'account/security', 'POST', {
    action: 'request',
    current: credentials.password,
  })
  assert.ok((await get('account')).deleteAfter)
  await request(
    context,
    'account/security',
    'POST',
    { action: 'delete', current: credentials.password, confirm: 'DELETE' },
    400,
  )
  await post('account/security', { action: 'cancel' })
  await button('Preferences').click()
  await field('Daily word goal').fill('625')
  await button('Save preferences').click()
  await page.getByText('Preferences saved.').waitFor()
  assert.equal((await get('home?desk=1')).desk.daily, 625)
  await snap('preferences')
  await button('Usage & Plan').click()
  await page.locator('.pf-ring').first().waitFor()
  await snap('usage')
  await button('Achievements').click()
  await page.locator('.pf-level').waitFor()
  await snap('achievements')
  await button('Billing').click()
  await page.getByText('Billing history', { exact: true }).waitFor()
  await snap('billing')
  const path = 'novels/' + (await get('novels'))[0].id
  const { document: doc, revision } = await get(path)
  const note = {
    id: randomUUID(),
    title: 'Beacon notes',
    body: 'A lamp at dusk.',
    category: 'Idea',
    pinned: false,
  }
  const board = {
    id: randomUUID(),
    title: 'Shore',
    nodes: [],
    edges: [],
    updated: Date.now(),
    deleted: Date.now(),
  }
  const pins = [
    {
      id: board.id,
      color: 'crosstales:board:1',
      text: JSON.stringify(board),
      x: 0,
      y: 0,
    },
  ]
  await request(context, path, 'PUT', {
    revision,
    document: { ...doc, notes: [note] },
  })
  const trash = [
    { deleted: Date.now(), items: [{ index: 0, chapter: doc.chapters[0] }] },
  ]
  await request(context, path, 'PUT', {
    revision: revision + 1,
    document: { ...doc, pins, chapters: [], trash },
  })
  await request(context, path + '?revision=' + (revision + 2), 'DELETE')
  const shelf = await get('account/shelf')
  assert.equal(shelf.items.length, 2)
  assert.equal((await request(peer, 'account/shelf')).items.length, 0)
  await request(peer, 'account/shelf', 'POST', { id: shelf.items[0].id }, 404)
  await button('Lost Library').click()
  await button('Restore').click()
  await page.getByText('Novel restored.').waitFor()
  await page.getByText('Shore', { exact: true }).waitFor()
  await snap('lost')
  for (const [title, kind] of [
    ['The beacon', 'Chapter'],
    ['Shore', 'Moodboard'],
    ['Beacon notes', 'Note'],
  ]) {
    await page
      .locator('.pf-row')
      .filter({ hasText: title })
      .getByRole('button', { name: 'Restore' })
      .click()
    await page.getByText(kind + ' restored.').waitFor()
  }
  const result = (await get(path)).document
  assert.equal(result.notes[0].body, note.body)
  assert.equal(result.chapters[0].id, doc.chapters[0].id)
  assert.ok(!JSON.parse(result.pins[0].text).deleted)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [tab, name] of [
    ['Profile Info', 'profile'],
    ['Author profile', 'author'],
    ['Preferences', 'preferences'],
    ['Usage & Plan', 'usage'],
    ['Achievements', 'achievements'],
    ['Billing', 'billing'],
    ['Lost Library', 'lost'],
  ]) {
    await button('Choose profile section').click()
    await page
      .locator('.pf-nav')
      .getByRole('button', { name: tab, exact: true })
      .click()
    await page.locator('.pf-heading').waitFor()
    await snap(name + '-phone')
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('Choose profile section').click()
  await button('Profile Info').click()
  await field('Full name').waitFor()
  assert.equal(
    await page
      .locator('.pf-panel')
      .evaluate((e) => getComputedStyle(e).animationName),
    'none',
  )
  await request(context, 'account/security', 'POST', {
    action: 'password',
    current: credentials.password,
    password: randomUUID(),
  })
  assert.deepEqual(errors, [])
  console.log(
    'PASS Profile, privacy, friends, security, goals, editions, recovery, navigation, mobile and reduced motion',
  )
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
