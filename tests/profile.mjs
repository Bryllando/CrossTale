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
  const tab = (name) => page.getByRole('tab', { name, exact: true })
  const input = (name) => page.getByRole('textbox', { name, exact: true })
  const jacket = page.locator('.bk-book')
  await page.goto('/novels')
  await button('Open profile menu').click()
  await button('View profile').click()
  await jacket.waitFor()
  // A see-through 3D element is drawn flat, so nothing may fade the book itself.
  const fades = () =>
    page.evaluate(() => {
      const fading = [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((r) => r instanceof CSSKeyframesRule && r.cssText.includes('opacity'))
        .map((r) => r.name)
      const solid = [...document.querySelectorAll('.pf-panel *')]
        .map((el) => getComputedStyle(el))
        .filter((s) => s.transformStyle === 'preserve-3d')
      return [solid.length > 1, solid.filter((s) => fading.includes(s.animationName)).length]
    })
  assert.deepEqual(await fades(), [true, 0])
  await snap('profile')
  await tab('Private details').click()
  assert.equal(await jacket.getAttribute('data-part'), 'private')
  await field('Full name').fill('Iris River')
  await tab('Cover design').click()
  await page.getByRole('radio', { name: 'Antique', exact: true }).click()
  await page.getByRole('radio', { name: 'plum', exact: true }).click()
  assert.equal(await jacket.getAttribute('data-design'), 'antique')
  // Turning the book while designing keeps its angle and stays on the page.
  const turned = () =>
    jacket.evaluate((e) => parseFloat(e.style.getPropertyValue('--turn')))
  async function drag(distance) {
    const box = await page.locator('.bk-scene').boundingBox()
    const [x, y] = [box.x + box.width / 2, box.y + 200]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + distance, y, { steps: 6 })
    await page.mouse.up()
  }
  await drag(100)
  assert.equal(await turned(), 85)
  assert.equal(await tab('Cover design').getAttribute('aria-selected'), 'true')
  // Anywhere else it settles on the nearest side and opens that page.
  await tab('Pen name').click()
  await drag(230)
  await input('Short bio 0/500').waitFor()
  assert.equal(await turned(), 157)
  // A flick that starts and ends within one frame must not leave the book half turned.
  await page.locator('.bk-scene').evaluate((scene) => {
    scene.setPointerCapture = () => {}
    const { left, top } = scene.getBoundingClientRect()
    for (const [type, x] of [
      ['pointerdown', 200],
      ['pointermove', 60],
      ['pointerup', 60],
    ])
      scene.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          clientX: left + x,
          clientY: top + 200,
        }),
      )
  })
  await tab('Username').and(page.locator('[aria-selected=true]')).waitFor()
  assert.equal(await turned(), 74)
  assert.equal(await jacket.getAttribute('data-held'), 'false')
  await page.getByText('Not saved yet: cover design, full name').waitFor()
  await button('Save').click()
  await page.getByText('Profile saved.').waitFor()
  assert.deepEqual((await get('studio/author'))[0].cover, {
    design: 'antique',
    color: 'plum',
  })
  const [saved] = await get('studio/author')
  for (const patch of [
    { cover: { design: 'gold', color: 'plum' } },
    { cover: { design: 'antique', color: 'url(x)' } },
    { banner: 'https://example.test/pixel.png' },
  ])
    await request(context, 'studio/author', 'PUT', { ...saved, ...patch }, 400)
  assert.equal((await get('session')).name, 'Iris River')
  await request(
    context,
    'account',
    'PUT',
    { name: 'Conflict', gender: '', photo: '', revision: 0 },
    409,
  )
  await tab('Who sees it').click()
  assert.ok(await button('Friends only').isDisabled())
  await button('Edit author profile').click()
  const book = page.locator('.author-book')
  // Both pages show one book: the same design, cloth and binding.
  assert.deepEqual(
    await book
      .locator('.bk-book')
      .evaluate((el) => [el.dataset.design, el.style.getPropertyValue('--cloth')]),
    ['antique', '#4d2b57'],
  )
  assert.deepEqual(await fades(), [true, 0])
  const crest = () => book.locator('.bk-front .crest').innerHTML()
  await page.locator('[data-cover=open]').waitFor()
  // The book follows the typing, so wait for each name to reach the cover.
  const named = async (name) => {
    await field('Pen name').fill(name)
    await book.locator('.bk-front .bk-pen').getByText(name, { exact: true }).waitFor()
    return crest()
  }
  const piper = await named('Piper')
  assert.notEqual(await named('Pipes'), piper)
  assert.equal(await named('Piper'), piper)
  await page.getByPlaceholder('e.g. wandering_quill').fill('iris_99')
  await page.getByText('@iris_99 is free').waitFor()
  await button('Mystery').click()
  await book.locator('.bk-ribbons').getByText('Mystery').waitFor()
  assert.equal(await book.locator('.ed-seal').count(), 0)
  await button('Friends only').click()
  await page.locator('[data-cover=ajar]').waitFor()
  await button('Only me').click()
  await page.locator('[data-cover=closed]').waitFor()
  // A closed book must not leave hidden controls in the tab order.
  assert.ok(await book.locator('.ab-flap').evaluate((el) => el.inert))
  await field('Pen name').focus()
  await page.locator('[data-cover=open]').waitFor()
  await button('All CrosSTales authors').click()
  await button('Save author profile').click()
  await page.getByText('Author profile saved.').waitFor()
  await book.locator('.ed-seal .crest').waitFor()
  await snap('author')
  await page.goBack()
  await jacket.waitFor()
  assert.match(await jacket.textContent(), /Shown to all CrosSTales authors/)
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
  assert.deepEqual(await get('account/username?name=BRIAR'), { free: false })
  assert.deepEqual(await get('account/username?name=iris_99'), { free: true })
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
  await button('Briar, friend').click()
  await button('Remove friend').waitFor()
  await button('View author').click()
  await page.getByRole('dialog').getByText('Once upon a time').waitFor()
  await page.keyboard.press('Escape')
  await snap('friends')
  // A novel stays private until its author shares it with one friend.
  const [novel] = await get('novels')
  const share = 'novels/' + novel.id + '/guests'
  assert.deepEqual(await request(peer, 'shared'), [])
  await request(peer, 'shared/' + novel.id, 'GET', undefined, 404)
  await request(peer, share, 'GET', undefined, 404)
  await request(peer, share, 'PUT', { username: 'briar', role: 'editing' }, 404)
  await request(context, share, 'PUT', { username: 'nobody', role: 'reading' }, 400)
  await page.goto('/novels')
  await page.getByLabel('Options for Tidal Channels').click()
  await button('Share').click()
  await field('What @briar can do').selectOption('reading')
  await page.getByText('Shared with @briar.').waitFor()
  await snap('share')
  const chapter = (await request(peer, 'shared/' + novel.id)).chapters[0]
  assert.deepEqual(Object.keys(chapter).sort(), ['body', 'id', 'title', 'volume'])
  const remark = { chapter: chapter.id, body: 'The lamp needs a name.' }
  await request(peer, 'shared/' + novel.id, 'POST', remark, 403)
  await request(context, share, 'PUT', { username: 'briar', role: 'editing' })
  const desk = await peer.newPage()
  await request(peer, 'onboarding', 'POST', {
    name: 'Private name',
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
      title: 'Briar’s own',
      genre: 'Mystery',
      synopsis: '',
      chapters: [],
      characters: [],
      links: [],
      notes: [],
      pins: [],
      design: { author: 'Briar', dedication: '', theme: 'Classic' },
    },
  })
  await desk.goto('/reading')
  await desk.getByText('No early reads yet').waitFor()
  // The links belong to Writing, so the other two modes hide them.
  assert.equal(await desk.getByRole('button', { name: 'Library' }).count(), 0)
  await desk.getByRole('button', { name: 'Mode: Reading' }).click()
  await desk
    .getByRole('region', { name: 'Switch mode' })
    .getByRole('button', { name: 'Editing' })
    .click()
  await desk.getByRole('button', { name: /Tidal Channels/ }).click()
  await desk.getByLabel('Note on this chapter').fill(remark.body)
  await desk.getByRole('button', { name: 'Send note' }).click()
  await desk.getByText('Note sent.').waitFor()
  // Account pages keep showing the mode the author came from.
  await desk.goto('/profile')
  await desk
    .locator('.mode-switch [aria-pressed=true]')
    .getByText('Editing')
    .waitFor()
  await desk.close()
  assert.equal((await get(share)).notes[0].body, remark.body)
  await page.goto('/profile?tab=friends')
  await button('Briar, friend').click()
  await button('Block').click()
  await button('Unblock').waitFor()
  assert.deepEqual(await request(peer, 'account/friends?username=iris_99'), [])
  // Ending the friendship ends the sharing, and the author keeps the notes.
  await request(peer, 'shared/' + novel.id, 'GET', undefined, 404)
  assert.equal((await get(share)).notes.length, 1)
  assert.deepEqual((await get(share)).guests, [])
  await button('Unblock').click()
  await page.getByText('You haven’t blocked anyone.').waitFor({ state: 'attached' })
  // A request waits outside the circle. Dropping it outside changes nothing, inside accepts it.
  await request(peer, 'account/friends', 'POST', {
    action: 'request',
    username: 'iris_99',
  })
  await page.reload()
  const guest = button('Briar, wants to be friends')
  await guest.waitFor()
  await page.getByText('1 waiting for you').waitFor()
  await guest.scrollIntoViewIfNeeded()
  await page.waitForTimeout(600)
  const ring = await page.locator('.fr-circle').boundingBox()
  const carry = async (x, y) => {
    const from = await guest.locator('.pf-avatar').boundingBox()
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(ring.x + ring.width * x, ring.y + ring.height * y, { steps: 6 })
    await page.mouse.up()
  }
  await carry(0.06, 0.5)
  await page.waitForTimeout(400)
  assert.equal((await get('account/friends'))[0].state, 'incoming')
  assert.equal(await button('Decline').count(), 0)
  await carry(0.5, 0.3)
  await button('Briar, friend').waitFor()
  assert.equal((await get('account/friends'))[0].state, 'friends')
  await page.getByText('No requests waiting').waitFor()
  await field('Find a friend').fill('zed')
  await page.getByText('0 of 1 friends match.').waitFor()
  await snap('circle')

  await button('Security').click()
  await button('Change password').waitFor()
  await snap('security')
  const next = randomUUID()
  await field('Current password').fill(credentials.password)
  await field('New password').fill(next)
  await field('Confirm password').fill('something else')
  await page.getByText('The twin doesn’t fit').waitFor()
  await field('Confirm password').fill(next)
  await page.getByText('The two keys fit.').waitFor()
  await button('Change password').click()
  await page.getByText('Password updated.').waitFor()
  credentials.password = next
  await tab('Delete account').click()
  await button('Request account deletion').waitFor()
  await tab('Delete account').click()
  await page.getByText('Open a door to manage').waitFor()
  await tab('Signed-in devices').click()
  assert.ok(await button('Sign out of other sessions').isDisabled())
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
  await jacket.waitFor()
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
