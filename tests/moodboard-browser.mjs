import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-boards-'))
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
let browser, page
try {
  const [first] = await once(server.stdout, 'data')
  const base = String(first).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: 'chrome' },
  )
  const context = await browser.newContext({
    viewport: { width: 1440, height: 860 },
  })
  async function post(path, data) {
    const response = await context.request.post(base + '/api/' + path, {
      headers: { 'X-CrosSTales': '1' },
      data,
    })
    assert.ok(response.ok(), await response.text())
    return response.json()
  }
  await post('signup', {
    email: randomUUID() + '@example.test',
    password: randomUUID(),
    name: 'Writer',
  })
  const document = {
    title: 'The Tide Almanac',
    genre: 'Fantasy',
    synopsis: '',
    chapters: [
      {
        id: randomUUID(),
        title: 'The beacon',
        body: 'It was a cold morning.',
        status: 'Pending',
        volume: '',
        history: [],
      },
    ],
    characters: [
      {
        id: randomUUID(),
        name: 'Rowan Vale',
        role: 'Main',
        bio: 'Keeper of the western light.',
      },
    ],
    notes: [
      {
        id: randomUUID(),
        title: 'The harbor',
        category: 'Location',
        body: 'A sea of stars.',
        pinned: true,
      },
    ],
    links: [],
    design: { author: 'Writer', dedication: '', theme: 'Classic' },
    pins: [
      { id: randomUUID(), text: 'An old idea', color: 'Sage', x: 21, y: 35 },
    ],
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
  page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(String(err))
    console.error(err)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 250))
  })
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  const title = (name) => page.getByTitle(name, { exact: true }).click()
  const field = (name) => page.getByRole('textbox', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true })
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: '.qa/moodboard-' + name + '.png',
      animations: 'disabled',
    })
  }
  const saved = async () => {
    await page.locator('.mb-crumb button[title=Saved]').waitFor()
    return (
      await (await context.request.get(base + '/api/novels/' + id)).json()
    ).document.pins.map((p) => JSON.parse(p.text))
  }
  async function drag(x, y, a, b) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(a, b, { steps: 15 })
    await page.mouse.up()
  }
  await page.goto(base + '/novel/' + id + '/moodboard')
  await link('Moodboard').waitFor()
  await page.getByRole('region', { name: 'Moodboards' }).getByText('1', { exact: true }).waitFor()
  await shot('gallery')
  await link('Moodboard').click()
  await page.getByText('An old idea', { exact: true }).waitFor()
  await title('Back to moodboards')
  await click('Create New')
  await field('Board name').fill('Harbor')
  await shot('create')
  await field('Board name').press('Enter')
  await page.locator('.board-loader').waitFor()
  await page.locator('.mb-canvas').waitFor()
  await page.locator('.board-loader').waitFor({ state: 'detached' })
  await page.getByRole('dialog', { name: 'Welcome to your Board' }).waitFor()
  await shot('empty')
  await click('Sticky')
  assert.equal(await page.locator('.mb-welcome').count(), 0)
  await field('Sticky note').fill('Find the key')
  await field('Sticky note').press('Escape')
  await drag(720, 430, 369, 228)
  const sticky = page.locator('.mc-sticky')
  const rect = await sticky.boundingBox()
  assert.ok(rect.x < 430, JSON.stringify(rect))
  const menu = page.locator('.mb-context')
  await sticky.click({ button: 'right' })
  await menu.getByText('Duplicate', { exact: true }).click()
  await sticky.nth(1).waitFor()
  await sticky.nth(1).click({ button: 'right' })
  await menu.waitFor()
  await page.keyboard.press('Delete')
  await menu.waitFor({ state: 'detached' })
  assert.equal(await sticky.count(), 1)
  await page.keyboard.press('Control+z')
  await sticky.nth(1).waitFor()
  await page.keyboard.press('Control+z')
  await sticky.nth(1).waitFor({ state: 'detached' })
  await click('Todo')
  await field('Add a task').fill('Visit the port')
  await field('Add a task').press('Enter')
  await page.getByRole('checkbox', { name: 'Visit the port' }).click()
  await drag(785, 455, 878, 270)
  const a = page.locator(
    '.react-flow__node:has(.mc-sticky) .react-flow__handle-right',
  )
  const b = page.locator(
    '.react-flow__node:has(.mc-todo) .react-flow__handle-left',
  )
  await sticky.hover()
  const start = await a.boundingBox(),
    end = await b.boundingBox()
  await drag(
    start.x + start.width / 2,
    start.y + start.height / 2,
    end.x + end.width / 2,
    end.y + end.height / 2,
  )
  await page.locator('.mb-thread').waitFor()
  await page.locator('.react-flow__edge-interaction').click()
  await field('Connection label').fill('First clue')
  await page.mouse.click(1200, 300)
  await title('Add Rowan Vale')
  await page.locator('.mc-character').waitFor()
  await drag(744, 460, 1210, 295)
  await click('Draw')
  await drag(370, 590, 510, 650)
  await page.locator('.mc-drawing').waitFor()
  await click('Erase')
  await page.mouse.click(440, 620)
  assert.equal(await page.locator('.mc-drawing').count(), 0)
  await click('Select')
  await page.keyboard.press('Control+z')
  await page.locator('.mc-drawing').waitFor()
  await click('Settings')
  await title('#e6f0e7')
  await shot('settings')
  await click('Settings')
  await page
    .locator('input[type=file]')
    .setInputFiles('public/art/novel-cover.webp')
  await click('Polaroid')
  await field('Image caption title').fill('Coast')
  await drag(720, 360, 748, 530)
  await page.mouse.click(1200, 500)
  const boards = await saved()
  const entry = boards.find((b) => b.title === 'Harbor')
  assert.equal(entry.nodes.length, 5)
  assert.equal(entry.edges.length, 1)
  assert.equal(entry.background, '#e6f0e7')
  assert.equal(
    entry.nodes.find((n) => n.data.kind === 'sticky').data.text,
    'Find the key',
  )
  assert.equal(
    boards.find((b) => b.title === 'Moodboard').nodes[0].data.text,
    'An old idea',
  )
  await page.reload()
  await page.locator('.mc-image').waitFor()
  await page.locator('.board-loader').waitFor({ state: 'detached' })
  assert.equal(await field('Image caption title').inputValue(), 'Coast')
  await page.getByText('First clue', { exact: true }).waitFor()
  await click('Collapse story elements')
  await shot('canvas')
  for (const format of ['JSON', 'PNG']) {
    await title('Board menu')
    const downloading = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: 'Export ' + format }).click()
    const data = await readFile(await (await downloading).path())
    if (format === 'JSON') assert.equal(JSON.parse(data).nodes.length, 5)
    else {
      assert.ok(data.length > 10000)
      await (await downloading).saveAs('.qa/moodboard-export.png')
    }
  }
  const beforePan = await sticky.boundingBox()
  await click('Pan')
  await drag(1050, 600, 1120, 555)
  const afterPan = await sticky.boundingBox()
  assert.ok(Math.abs(afterPan.x - beforePan.x - 70) < 2)
  assert.ok(Math.abs(afterPan.y - beforePan.y + 45) < 2)
  await click('Select')
  await title('Lock')
  await page.keyboard.press('s')
  assert.equal(await sticky.count(), 1)
  await title('Unlock')
  await page.mouse.move(700, 400)
  await page.mouse.wheel(0, -100)
  await page.waitForFunction(
    (width) => document.querySelector('.mc-sticky')?.getBoundingClientRect().width > width,
    afterPan.width,
  )
  await title('Board menu')
  await page.getByRole('menuitem', { name: 'Version history' }).click()
  await click('Save snapshot')
  await click('Close dialog')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  assert.equal(await page.locator('.mc-body').count(), 0)
  await title('Board menu')
  await page.getByRole('menuitem', { name: 'Version history' }).click()
  await click('Restore')
  await page.locator('.mc-sticky').waitFor()
  await click('Elements')
  await click('Note')
  await click('Select all')
  await click('Add to Board')
  await page.locator('.mc-note').waitFor()
  await click('Elements')
  await click('Character')
  await click('Create New')
  await field('Character name').fill('Mira')
  await click('Create and Add')
  await page
    .locator('.mc-character')
    .getByText('Mira', { exact: true })
    .waitFor()
  await click('Colors')
  await click('Dark Fantasy')
  await page.locator('.mc-palette').waitFor()
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+d')
  assert.equal(await page.locator('.mc-palette').count(), 2)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+v')
  await page.locator('.mc-palette').nth(1).waitFor()
  await saved()
  await title('Back to moodboards')
  await click('Search moodboards')
  await page.getByRole('searchbox').fill('harb')
  assert.equal(await link('Moodboard').count(), 0)
  await link('Harbor').hover()
  await click('Copy Harbor')
  await link('Harbor (copy)').hover()
  await click('Delete Harbor (copy)')
  await click('Delete Board')
  await click('Trash (1)')
  await click('Restore Harbor (copy)')
  await link('Harbor (copy)').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone-list')
  await link('Harbor').click()
  await page.locator('.board-loader').waitFor({ state: 'detached' })
  await title('Fit view')
  await click('Sticky')
  await field('Sticky note').fill('Phone')
  await saved()
  await shot('phone')
  assert.deepEqual(errors, [])
  console.log(
    'Moodboard gallery, migration, interactions, save/reload, export, snapshots, trash and mobile passed.',
  )
} catch (error) {
  await page?.screenshot({ path: '.qa/moodboard-failure.png' }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
