import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-scenes-'))
await mkdir('.qa', { recursive: true })
const server = spawn(
  resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  ),
  [],
  {
    env: {
      ...process.env,
      CROSSTALES_DB: join(scratch, 'test.sqlite3'),
      CROSSTALES_ADDR: '127.0.0.1:0',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const stopped = once(server, 'exit')
let browser
try {
  const [first] = await once(server.stdout, 'data')
  const base = String(first).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' }),
    headless: true,
  })
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  })
  const post = async (path, data) => {
    const r = await context.request.post(base + '/api/' + path, {
      headers: { 'X-CrosSTales': '1' },
      data,
    })
    assert.equal(r.ok(), true, await r.text())
    return r.json()
  }
  await post('signup', {
    email: randomUUID() + '@example.test',
    password: randomUUID(),
    name: 'Writer',
  })
  const hero = { id: randomUUID(), name: 'Rowan', role: 'Main', bio: '' }
  const sample = (title, volume, body) => ({
    id: randomUUID(),
    title,
    volume,
    body,
    status: 'Pending',
    history: [],
  })
  const document = {
    title: 'The Tide Almanac',
    genre: 'Fantasy',
    synopsis: '',
    chapters: [
      sample(
        'Harbor lights',
        'Arrival',
        'The beacon woke.\n\n***\n\nRowan raised the sail.',
      ),
      sample('A sea of stars', 'Arrival', 'The compass turned north.'),
      sample('Deep water', 'Crossing', 'Below the waves.'),
    ],
    volumes: [
      { title: 'Arrival', number: 1 },
      { title: 'Crossing', number: 2 },
    ],
    characters: [hero],
    notes: [],
    pins: [],
    links: [],
    design: { author: 'Writer', dedication: '', theme: 'Classic' },
  }
  const { id } = await post('onboarding', {
    name: 'Writer',
    experience: 'Student',
    focus: 'Organization',
    document,
    answers: {
      writer: 'Student',
      method: 'Plotter',
      stages: ['Writing'],
      genres: ['Fantasy'],
      needs: ['Organization'],
      discovery: '',
    },
  })
  const route = base + '/novel/' + id + '/chapters'
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(String(err))
    console.error(err)
  })
  page.setDefaultTimeout(12000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const label = (name) => page.getByLabel(name, { exact: true })
  const saved = () => page.getByText('Saved', { exact: true }).waitFor()
  const data = async () =>
    (await (await context.request.get(base + '/api/novels/' + id)).json())
      .document
  const screenshot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.qa/' + name + '.png' })
  }
  await page.goto(route)
  await click('Search')
  await label('Search by').selectOption('Character')
  await label('Search chapters').fill('Rowan')
  assert.deepEqual(await page.locator('.novel-totals dd').allTextContents(), [
    '1',
    '8',
  ])
  await label('Search by').selectOption('Chapter Name')
  assert.equal(await page.locator('.chapter-card').count(), 0)
  await label('Search chapters').press('Escape')
  await click('Edit Harbor lights')
  await click('Manage volumes')
  await label('Name of Arrival').fill('Landfall')
  await click('Save volumes')
  await click('Save changes')
  await saved()
  assert.equal((await data()).chapters[0].volume, 'Landfall')
  await click('Harbor lights')
  await click('Split at scene breaks')
  await click('Convert chapter')
  await label('Scene title').fill('The beacon')
  await page
    .getByRole('combobox', { name: 'Scene status' })
    .selectOption('Done')
  await label('Summary').fill('A lighthouse comes to life on a moonless night.')
  await page
    .getByRole('combobox', { name: 'Point of view' })
    .selectOption(hero.id)
  await label('Location').fill('West pier')
  await page.getByText('Story detail', { exact: true }).click()
  await label('purpose').fill('Send a warning.')
  await click('Add scene')
  await page.getByRole('dialog').getByLabel('Scene title').fill('The crossing')
  await click('Create scene')
  await label('Manuscript of The crossing').fill('They left at dawn.')
  await click('Move scene up')
  await saved()
  let c = (await data()).chapters[0]
  assert.equal(
    c.body,
    'The beacon woke.\n\nThey left at dawn.\n\nRowan raised the sail.',
  )
  assert.equal(c.scenes[0].pov, hero.id)
  await page.reload()
  await label('Manuscript of The crossing').waitFor()
  await screenshot('scene-editor')
  await click('All chapters')
  await click('Board')
  await page.locator('.scene-card').first().waitFor()
  await screenshot('scene-board')
  await click('Kanban')
  assert.equal(await page.locator('.chapter-strip').count(), 3)
  assert.equal(await page.locator('.scene-card').count(), 3)
  await screenshot('scene-kanban')
  await click('Search')
  await label('Search by').selectOption('Scene')
  await label('Search chapters').fill('beacon')
  assert.equal(await page.locator('.chapter-card').count(), 1)
  assert.equal(
    await page.locator('.chapter-card').first().getAttribute('draggable'),
    'false',
  )
  assert.deepEqual(await page.locator('.novel-totals dd').allTextContents(), [
    '1',
    '11',
  ])
  await label('Search chapters').press('Escape')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    for (const view of ['Cards', 'Board', 'Kanban']) {
      await click(view)
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        view + ' ' + width,
      )
    }
  }
  await page.locator('.scene-card').filter({ hasText: 'The beacon' }).click()
  await label('Scene title').waitFor()
  assert.equal(await label('Scene title').inputValue(), 'The beacon')
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    'scene editor overflow',
  )
  await screenshot('scene-phone')
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('Find / replace')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Find', { exact: true }).fill('dawn')
  await dialog.getByLabel('Replace with').fill('sunrise')
  await click('Replace all')
  await saved()
  assert.match((await data()).chapters[0].scenes[1].body, /sunrise/)
  await click('Merge all scenes into one chapter…')
  await click('Convert chapter')
  assert.match(await label('Chapter manuscript').inputValue(), /sunrise/)
  await click('Versions')
  await button('Restore').first().click()
  await click('Confirm')
  await label('Manuscript of The beacon').waitFor()
  await click('All chapters')
  await click('Cards')
  await click('Delete Harbor lights')
  await click('Delete')
  await saved()
  await page.reload()
  await click('Recycle bin')
  await click('Restore')
  await saved()
  c = (await data()).chapters[0]
  assert.equal(c.scenes.length, 3)
  assert.equal(c.scenes[0].purpose, 'Send a warning.')
  await click('Harbor lights')
  const opening = label('Manuscript of The beacon')
  await opening.click()
  await opening.press('Control+a')
  await click('Make a scene')
  await page.getByRole('dialog').getByLabel('Scene title').fill('Signal')
  await click('Create scene')
  assert.equal(
    await label('Manuscript of Signal').inputValue(),
    'The beacon woke.',
  )
  assert.equal(await opening.inputValue(), '')
  await click('Merge into another scene…')
  await click('Merge scenes')
  await saved()
  assert.match(await opening.inputValue(), /The beacon woke/)
  const endpoint = base + '/api/novels/' + id
  await page.route(endpoint, (r) =>
    r.request().method() === 'PUT' ? r.abort() : r.continue(),
  )
  await opening.fill('An offline line.')
  await button('Retry save').waitFor()
  page.once('dialog', (d) => d.accept())
  await page.reload()
  await page.getByText(/Recovered unsaved changes/).waitFor()
  assert.equal(await opening.inputValue(), 'An offline line.')
  await page.unroute(endpoint)
  await click('Retry save')
  await saved()
  assert.equal((await data()).chapters[0].scenes[0].body, 'An offline line.')
  await page.reload()
  await saved()
  assert.equal(await button('Retry save').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Passed scene editing, volume rename, catalogue, search, word count, reload, restore and mobile layout.',
  )
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
