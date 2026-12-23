import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-shelf-'))
const output = '.qa/shelf/frames'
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
  await page.goto(base + '/home')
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
    description:
      title === 'The beacon'
        ? 'A lighthouse on the western shore blinks twice in the mist. Iris turns the brass key in the old lock. A tiny piece of paper slides out.'
        : 'By noon the harbor was silent. She unfolded the message under the lamp. It was in her handwriting, dated tomorrow.',
  })
  const novel = {
    title: 'Beacon Hill',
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

  const home = async () => {
    await page.goto(base + '/home')
    await ready('.reading-desk')
  }
  const reveal = async (selector) => {
    await page
      .locator(selector)
      .evaluate((el) =>
        el.scrollIntoView({ block: 'center', behavior: 'instant' }),
      )
    await page.mouse.move(120, 180)
    await page.waitForTimeout(1000)
  }
  const papers = page.locator('.chapter-paper')
  const current = page.locator('.current-book')
  // A running backend from the previous release omits untouched chapters.
  const older = await request('home?desk=1')
  await page.route(
    '**/api/home?desk=1',
    (route) => route.fulfill({ json: { ...older, recent: [] } }),
    { times: 1 },
  )
  await home()
  await papers.nth(1).waitFor()
  assert.ok(
    await page.getByRole('link', { name: 'Continue writing' }).isVisible(),
  )
  await home()
  await screen('01-home')
  await reveal('.shelf-scene')
  await screen('02-shelf')
  assert.equal(await current.count(), 1)
  assert.equal(await current.getAttribute('href'), '/novel/' + id + '/chapters')
  assert.equal(await page.locator('.book-prompt').count(), 4)
  assert.equal(await current.locator('b').textContent(), '2')
  assert.equal(await papers.count(), 2)
  assert.deepEqual(await papers.locator('h3').allTextContents(), [
    'The beacon',
    'Fog at noon',
  ])
  assert.ok(
    (await papers.first().locator('p').textContent()).startsWith(
      'A lighthouse',
    ),
  )
  const size = await current.evaluate((el) => el.offsetWidth)
  const area = await current.boundingBox()
  const clip = {
    x: Math.floor(area.x - 38),
    y: Math.floor(area.y - 55),
    width: 116,
    height: 236,
  }
  await page.screenshot({ path: output + '/spine-rest.png', clip })
  await current.hover()
  await page.waitForTimeout(370)
  await screen('03-hover')
  await page.screenshot({ path: output + '/spine-lift.png', clip })
  assert.ok((await page.locator('.page-block').first().boundingBox()).width > 7)
  await reveal('.paper-scene')
  await screen('04-papers')
  const pageArea = await papers.first().boundingBox()
  const fold = {
    x: Math.floor(pageArea.x + pageArea.width - 55),
    y: Math.floor(pageArea.y - 15),
    width: 76,
    height: 74,
  }
  await page.screenshot({ path: output + '/fold-rest.png', clip: fold })
  await papers.first().hover()
  await screen('05-lift')
  await page.screenshot({ path: output + '/fold-lift.png', clip: fold })
  assert.equal(
    await papers
      .first()
      .evaluate((el) => getComputedStyle(el, '::after').width),
    '34px',
  )
  await papers.nth(1).click()
  await ready('.manuscript')
  assert.equal(
    new URL(page.url()).pathname,
    '/novel/' + id + '/chapter/' + novel.chapters[1].id + '/editor',
  )
  const editor = page.getByLabel('Chapter manuscript')
  assert.equal(await editor.inputValue(), '')
  await editor.fill('A signal across the water. '.repeat(110))
  await page.getByText('Saved', { exact: true }).waitFor()
  await home()
  assert.equal(await papers.first().locator('h3').textContent(), 'Fog at noon')
  assert.ok((await current.evaluate((el) => el.offsetWidth)) > size)
  await current.click()
  await ready('.chapter-card')
  assert.equal(new URL(page.url()).pathname, '/novel/' + id + '/chapters')
  console.log(
    'PASS   Starter descriptions, real spine, order, lift, resume, autosave, growth, chapter list',
  )
  await home()
  await page.locator('.book-prompt').first().click()
  await ready('.new-story')
  assert.equal(page.url(), base + '/novels')
  await screen('06-create')
  await click('Cancel')
  await page.reload()
  await ready('.library-page')
  assert.equal(await ui.count(), 0)
  assert.equal((await request('novels')).length, 1)
  await home()
  await click('New Novel')
  await ready('.new-story')
  await click('Import instead')
  await ui.locator('input[multiple]').waitFor()
  await click('Cancel')
  await home()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await reveal('.shelf-scene')
    await mobile('shelf-' + width)
    assert.equal(
      await current.evaluate((el) => getComputedStyle(el).animationName),
      'none',
    )
    await reveal('.paper-scene')
    await mobile('chapters-' + width)
    await click('New Novel')
    await ready('.new-story')
    await mobile('create-' + width)
    if (width === 390) {
      await click('Cancel')
      await home()
    }
  }
  await ui.locator('[name=title]').fill('A Winter Letter')
  await click('Mystery')
  await click('Drama')
  assert.equal(await btn('Action').isDisabled(), true)
  await ui.locator('[name=synopsis]').fill('A letter lost at sea.')
  await ui
    .locator('input[type=file]')
    .setInputFiles('public/art/paper-grain.webp')
  await click('Fit')
  await click('Continue to review')
  await btn('Create novel').waitFor()
  await click('Back')
  assert.equal(await ui.locator('[name=title]').inputValue(), 'A Winter Letter')
  await click('Continue to review')
  await click('Create novel')
  await ready('.chapter-card')
  const books = await request('novels')
  assert.equal(books.length, 2)
  const added = books.find((book) => book.title === 'A Winter Letter')
  assert.equal(added.genre, 'Fantasy, Mystery, Drama')
  assert.ok(added.cover.startsWith('data:image/webp'))
  await home()
  assert.equal(await current.getAttribute('href'), '/novel/' + id + '/chapters')
  await page.locator('.book-prompt').last().focus()
  await page.keyboard.press('Enter')
  await ready('.new-story')
  await page.keyboard.press('Escape')
  await ui.waitFor({ state: 'hidden' })
  await page.route(
    '**/api/home?desk=1',
    (route) =>
      route.fulfill({ json: { ...older, shelf: [], last: null, recent: [] } }),
    { times: 1 },
  )
  await home()
  await page.locator('.empty-papers').waitFor()
  assert.equal(await current.count(), 0)
  await click('Create your first novel')
  await ready('.new-story')
  await click('Cancel')
  const longTitle = 'The City Beyond the Last Lighthouse'
  for (let i = 0; i < 6; i++) {
    await request('novels', {
      ...novel,
      title: longTitle + ' ' + (i + 1),
      chapters: [chapter('The first tide')],
    })
  }
  await home()
  assert.equal(await page.locator('.bound-book').count(), 8)
  assert.equal(await page.locator('.book-prompt').count(), 0)
  assert.equal(await papers.count(), 6)
  await current.focus()
  const position = await current.boundingBox()
  assert.ok(position.x >= 0 && position.x + position.width <= 320)
  await mobile('many-320')
  await page.setViewportSize({ width: 1440, height: 900 })
  await reveal('.shelf-scene')
  await mobile('many-1440')
  console.log(
    'PASS   Empty and eight-book shelves, overflow, long titles and keyboard access',
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS   Create from prompt or New Novel, cancel, import, mobile, keyboard, cover, review and saved project',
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
