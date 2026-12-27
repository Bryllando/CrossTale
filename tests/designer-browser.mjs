import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-design-'))
const output = '.qa/designer/frames'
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
      CROSSTALES_DB: join(scratch, 'test.sqlite3'),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const stopped = once(server, 'exit')
let browser, page
try {
  const [line] = await Promise.race([
    once(server.stdout, 'data'),
    stopped.then(() => {
      throw new Error('The test server stopped during startup')
    }),
  ])
  const base = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' },
  )
  const context = await browser.newContext({
    viewport: { width: 1536, height: 704 },
  })
  const request = async (path, data) => {
    const response = await context.request.fetch(base + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'X-CrosSTales': '1' },
      data,
    })
    assert.ok(response.ok(), await response.text())
    return response.json()
  }
  page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(15000)
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const screen = async (name) => {
    await page.waitForTimeout(320)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: output + '/' + name + '.png' })
  }
  const ready = async (selector) => {
    await page.locator(selector).first().waitFor()
    await page.locator('#studio-cover').waitFor({ state: 'hidden' })
  }
  const ui = page.getByRole('dialog')
  const input = (label) => page.getByLabel(label, { exact: true })
  const mobile = async (name) => {
    await screen(name)
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      name + ' overflow',
    )
    if (await ui.count())
      assert.ok(
        await ui.first().evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
        name + ' dialog overflow',
      )
  }
  await page.goto(base + '/designs')
  await page.waitForURL('**/signin')
  await request('signup', {
    name: 'Iris',
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  })
  const chapter = (title) => ({
    id: randomUUID(),
    title,
    volume: '',
    status: 'Pending',
    history: [],
    body: '',
  })
  const novel = {
    title: 'The Lighthouse Letters',
    genre: 'Mystery',
    synopsis: '',
    chapters: [chapter('The beacon'), chapter('Fog at noon')],
    characters: [],
    links: [],
    notes: [],
    pins: [],
    design: { author: 'Iris', dedication: '', theme: 'Classic' },
  }
  const { id } = await request('onboarding', {
    name: 'Iris',
    experience: 'Student',
    focus: 'Organization',
    document: novel,
    answers: {
      writer: 'Student',
      method: 'Plotter',
      stages: ['Writing'],
      genres: ['Mystery'],
      needs: ['Organization'],
      discovery: '',
    },
  })
  await page.goto(base + '/home')
  await ready('.desk-hero')
  const origin = await page.evaluate(() => performance.timeOrigin)
  let authorRequests = 0
  page.on('request', (request) => {
    if (request.url() === base + '/api/studio/author' && request.method() === 'GET')
      authorRequests++
  })
  await click('Designer')
  await ready('.first-design')
  assert.equal(new URL(page.url()).pathname, '/designs')
  assert.equal(await page.evaluate(() => performance.timeOrigin), origin)
  assert.equal(await btn('Designer').getAttribute('aria-current'), 'page')
  await page.locator('.studio-collection .first-steps').first().waitFor()
  await screen('01-gallery')
  await click('Open profile menu')
  await screen('02-profile')
  await page.keyboard.press('Escape')
  await page.locator('.account-popup').waitFor({ state: 'hidden' })
  assert.equal(
    await btn('Open profile menu').evaluate(
      (el) => el === document.activeElement,
    ),
    true,
  )
  await click('Notifications (1 unread)')
  await screen('03-notices')
  await click('Mark as read')
  await page.locator('.first-design h2').click()
  await click('Author details')
  await screen('04-author')
  await ui.getByLabel(/^Pen name/).fill('Iris Hart')
  await click('Cancel')
  assert.equal((await request('studio/author')).length, 0)
  await click('Author details')
  await ui.getByLabel(/^Pen name/).fill('Iris Hart')
  await click('Save')
  await page.locator('.author-chip').getByText('Iris Hart').waitFor()
  assert.equal(authorRequests, 1, 'Navbar and gallery share an author read')
  await page.reload()
  await ready('.first-design')
  await btn('Notifications').waitFor()
  await page.locator('.author-chip').getByText('Iris Hart').waitFor()
  console.log(
    'PASS   Protected gallery, warm navigation, account menu, notification read state and author settings',
  )
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await mobile('gallery-' + width)
    await click('Open profile menu')
    await mobile('menu-' + width)
    await page.keyboard.press('Escape')
    await click('New design')
    await page.locator('.chapter-picks label').first().waitFor()
    await mobile('dialog-' + width)
    await click('Cancel')
    await ui.waitFor({ state: 'hidden' })
  }
  await page.setViewportSize({ width: 1536, height: 704 })
  await click('Start your first design')
  await page.locator('.chapter-picks label').first().waitFor()
  assert.equal(await input('Author on the pages').inputValue(), 'Iris Hart')
  await screen('05-setup')
  assert.equal(await page.locator('.trim-sizes button').count(), 8)
  await click('Page size Custom size')
  await click('Cancel')
  await screen('06-discard')
  await click('Keep editing')
  await page.keyboard.press('Escape')
  await click('Discard')
  assert.deepEqual(await request('studio/designs'), [])
  const original = await request('novels/' + id)
  await click('New design')
  await page.locator('.chapter-picks label').first().waitFor()
  await click('Clear all')
  assert.ok(await btn('Create design').isDisabled())
  await click('Select all')
  await click('Change the order')
  await click('Move Fog at noon up')
  await click('Page size A5')
  await input('Search fonts').fill('Garamond')
  await click('Base font EB Garamond')
  await input('Design name').fill('Harbour edition')
  await screen('07-order')
  await click('Create design')
  await ready('.edition-pages')
  assert.deepEqual(
    await page.locator('.edition-pages section h2').allTextContents(),
    ['Fog at noon', 'The beacon'],
  )
  await page.reload()
  await ready('.edition-pages')
  assert.deepEqual(await request('novels/' + id), original)
  const [saved] = await request('studio/designs')
  assert.equal(saved.font, 'EB Garamond')
  assert.equal(saved.size, 'A5')
  await screen('08-print')
  const pdf = await page.pdf({
    path: '.qa/designer/print-test.pdf',
    preferCSSPageSize: true,
  })
  const pages = [
    ...pdf
      .toString('latin1')
      .matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g),
  ]
  assert.equal(pages.length, 3, 'Title page plus two chapter starts')
  assert.ok(
    pages.every(([, w, h]) => Math.abs(w - 420) < 1 && Math.abs(h - 595) < 1),
    'A5 page size in points',
  )
  await click('Edit design')
  await input('Design name').fill('Harbour paperback')
  await click('Save changes')
  await page.getByRole('heading', { name: 'Harbour paperback' }).waitFor()
  const stale = await context.request.put(base + '/api/studio/designs', {
    headers: { 'X-CrosSTales': '1' },
    data: saved,
  })
  assert.equal(stale.status(), 409)
  await click('All designs')
  await ready('.edition-list')
  await screen('09-books')
  console.log(
    'PASS   Mobile, both creation paths, Cancel, discard guard, order, font, paper, PDF, reload and stale saves',
  )
  await click('Global Notes')
  await click('New note')
  await ui.getByLabel('Title').fill('Tide chart')
  await ui.locator('textarea').fill('Watch for the low tide.')
  await click('Save note')
  await btn('Copy Tide chart').waitFor()
  await page.reload()
  await click('Copy Tide chart')
  await click('Copy')
  await page.getByText('Copied to The Lighthouse Letters').waitFor()
  assert.equal(
    (await request('novels/' + id)).document.notes[0].body,
    'Watch for the low tide.',
  )
  await click('Community')
  await page
    .getByText('Community is unavailable on this installation')
    .waitFor()
  await screen('10-before')
  const designsURL = '**/api/studio/designs'
  let release
  const hold = new Promise((done) => {
    release = done
  })
  await page.route(
    designsURL,
    async (route) => {
      await hold
      await route.fulfill({
        status: 503,
        json: { error: 'Try again shortly.' },
      })
    },
    { times: 1 },
  )
  await click('Designer')
  const cover = page.locator('#studio-cover')
  await cover.waitFor({ state: 'visible' })
  assert.equal(await page.locator('#root').evaluate((el) => el.inert), true)
  await screen('11-loading')
  release()
  await ready('.collection-body [role=alert]')
  await screen('12-retry')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await click('Retry')
  await ready('.edition-list')
  await screen('13-recovered')
  await click('Open profile menu')
  assert.equal(
    await page
      .locator('.account-popup')
      .evaluate((el) => getComputedStyle(el).transitionProperty),
    'none',
  )
  await page.keyboard.press('Escape')
  await page.goBack()
  await ready('.first-design')
  let resume
  const waitForBack = new Promise((done) => {
    resume = done
  })
  await page.route(
    designsURL,
    async (route) => {
      await waitForBack
      await route.continue()
    },
    { times: 1 },
  )
  await click('Designer')
  await cover.waitFor({ state: 'visible' })
  await page.goBack()
  await ready('.first-design')
  resume()
  assert.equal(await page.locator('#root').evaluate((el) => el.inert), false)
  await click('Designer')
  await ready('.edition-list')
  console.log(
    'PASS   Delayed Designer, failure, retry, reduced motion, interrupted navigation and reentry',
  )
  const other = await browser.newContext()
  await other.request.post(base + '/api/signup', {
    headers: { 'X-CrosSTales': '1' },
    data: {
      name: 'Blake',
      email: randomUUID() + '@example.test',
      password: randomUUID(),
    },
  })
  for (const kind of ['designs', 'notes', 'author']) {
    const response = await other.request.get(base + '/api/studio/' + kind)
    assert.deepEqual(await response.json(), [])
  }
  const foreign = await other.request.put(base + '/api/studio/designs', {
    headers: { 'X-CrosSTales': '1' },
    data: { ...saved, revision: 0 },
  })
  assert.equal(foreign.status(), 404)
  await other.close()
  await click('Delete design Harbour paperback')
  await click('Delete design')
  await ready('.first-design')
  assert.equal((await request('novels/' + id)).document.chapters.length, 2)
  assert.deepEqual(errors, [])
  console.log(
    'PASS   Global notes, copy to novel, local Community notice, owner isolation, design-only removal',
  )
} catch (e) {
  await page?.screenshot({ path: output + '/failure.png' }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
