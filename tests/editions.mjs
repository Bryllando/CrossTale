import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-editions-'))
await mkdir('.qa', { recursive: true })
// Set CARGO_TARGET_DIR and CROSSTALES_DIST to test beside a running server.
const binary = resolve(
  process.env.CARGO_TARGET_DIR || 'server/target',
  'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
)
const env = { ...process.env }
delete env.CROSSTALES_STRIPE_TEST_KEY
const server = spawn(binary, [], {
  env: {
    ...env,
    CROSSTALES_PREVIEW: '1',
    CROSSTALES_HTTPS: '0',
    CROSSTALES_DB: join(scratch, 'qa.sqlite3'),
    CROSSTALES_ADDR: '127.0.0.1:0',
  },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
})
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
    viewport: { width: 1440, height: 975 },
    reducedMotion: 'no-preference',
  })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(8000)
  const api = async (path, method = 'GET', data, status = 200) => {
    const response = await context.request.fetch(base + '/api/' + path, {
      method,
      data,
      headers: { 'X-CrosSTales': '1' },
    })
    assert.equal(
      response.status(),
      status,
      path + ' ' + (await response.text()).slice(0, 200),
    )
    return response.json()
  }
  const button = (name) => p.getByRole('button', { name, exact: true })
  const snap = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(550)
    if (process.env.CROSSTALES_SCREENSHOTS)
      await p.screenshot({
        path: '.qa/edition-' + name + '.png',
        fullPage: !(await p.locator('dialog[open]').count()),
      })
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      name + ' width',
    )
  }
  await api('membership', 'GET', undefined, 401)
  await p.goto(base + '/pricing')
  await button('View Legend').waitFor()
  await snap('pricing')
  await p.setViewportSize({ width: 390, height: 848 })
  await snap('price-phone')
  await p.setViewportSize({ width: 1440, height: 975 })
  const name = 'Amara Vale'
  await api('signup', 'POST', {
    name,
    email: 'author@example.test',
    password: 'demo-only-phrase',
  })
  const chapter = {
    id: randomUUID(),
    title: 'First light',
    volume: 'I',
    status: 'Draft',
    history: [],
    body: 'A bell rang.',
  }
  const doc = {
    title: 'The Glass Harbour',
    genre: 'Fantasy',
    synopsis: '',
    design: { author: name, dedication: '', theme: 'Classic' },
    chapters: [chapter],
    links: [],
    characters: [],
    notes: [],
    pins: [],
  }
  await api('onboarding', 'POST', {
    name,
    experience: 'Beginner',
    focus: 'Writing',
    document: doc,
  })
  const { books, edition } = await api('membership')
  assert.equal(edition.mode, 'preview')
  assert.equal(edition.plan, 'wanderer')
  const id = books[0].id,
    novel = 'novels/' + id,
    route = base + '/novel/' + id + '/'
  const { revision } = await api(novel)
  const save = (document, status) =>
    api(novel, 'PUT', { document, revision }, status)
  await api(novel + '/maps', 'GET', undefined, 403)
  await api(novel + '/insights', 'GET', undefined, 403)
  const characters = Array.from({ length: 51 }, (_, i) => ({
    id: randomUUID(),
    name: 'Actor ' + i,
    role: '',
    bio: '',
  }))
  await save({ ...doc, characters }, 403)
  const pins = Array.from({ length: 6 }, () => ({
    id: randomUUID(),
    x: 5,
    y: 10,
    text: '{}',
    color: 'crosstales:board:v1',
  }))
  await save({ ...doc, pins }, 403)
  chapter.body = 'A distant bell rang twice.'
  await save({ ...doc, characters: characters.slice(0, 12) })
  const drafts = await api(novel + '/drafts/' + chapter.id)
  assert.equal(drafts[0].body, 'A bell rang.')
  await p.goto(base + '/novels')
  await button('Open profile menu').click()
  await p.locator('.account-plan').click()
  await p.waitForURL('**/profile?tab=usage')
  await button('Interactive timeline (locked)').hover()
  await snap('usage')
  await button('Interactive timeline (locked)').click()
  await p.getByRole('dialog').getByText('Compare editions').waitFor()
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 390, height: 848 })
  await snap('usage-phone')
  await p.setViewportSize({ width: 1440, height: 975 })
  await p.getByText('Compare editions', { exact: true }).click()
  await button('View Legend').click()
  await snap('confirm')
  await button('Preview Legend').click()
  await button('View usage & plan').waitFor()
  await snap('celebrate')
  await button('View usage & plan').click()
  await button('Customize profile').click()
  for (const value of ['royal', 'dragon', 'Keeper of Legends', 'imperial'])
    await button(value).click()
  await button('Save bookplate').click()
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.reload()
  await p.getByText('Keeper of Legends', { exact: true }).first().waitFor()
  await snap('legend')
  await button('Open profile menu').click()
  await p.locator('.account-name .ed-seal').waitFor()
  await p.keyboard.press('Escape')
  assert.equal((await api('membership')).books[0].final, 0)
  assert.equal((await api('session')).edition.plan, 'legend')
  assert.equal((await api(novel + '/insights')).chapters[0].words, 5)
  console.log('Edition dashboard and plans passed')
  await button('Interactive timeline').click()
  const entry = async (kind, name) => {
    await button('Add ' + kind).click()
    const modal = p.getByRole('dialog')
    await modal.getByRole('textbox').first().fill(name)
    await modal.getByRole('combobox').selectOption(chapter.id)
    await modal
      .getByRole('textbox')
      .last()
      .fill('A messenger waits under the clock tower.')
    await button('Save ' + kind).click()
    await modal.waitFor({ state: 'hidden' })
  }
  await entry('event', 'Festival of Lanterns')
  await entry('event', 'The return')
  await button('Move The return earlier').click()
  await p
    .locator('.ws-name')
    .first()
    .filter({ hasText: 'The return' })
    .waitFor()
  await p.reload()
  await button('The return').waitFor()
  assert.equal(await p.locator('.ws-name').first().innerText(), 'The return')
  await snap('timeline')
  await button('Worldbuilding Atlas').click()
  await entry('place', 'Beacon Hill')
  await p.locator('.ws-chart').click({ position: { x: 90, y: 135 } })
  await p.getByLabel('Place name').fill('Salt Road')
  await button('Save place').click()
  await button('Edit Salt Road').waitFor()
  await snap('atlas')
  const map = await api(novel + '/maps')
  assert.equal(map.items.length, 4)
  const other = await browser.newContext()
  const headers = { 'X-CrosSTales': '1' }
  const register = await other.request.post(base + '/api/signup', {
    headers,
    data: {
      name: 'Rival',
      email: 'rival@example.test',
      password: 'demo-only-phrase',
    },
  })
  assert.ok(register.ok())
  const preview = await other.request.post(base + '/api/membership/checkout', {
    headers,
    data: { plan: 'legend' },
  })
  assert.ok(preview.ok())
  for (const suffix of ['/maps', '/insights', '/drafts/' + chapter.id]) {
    assert.equal(
      (
        await other.request.get(base + '/api/' + novel + suffix, { headers })
      ).status(),
      404,
    )
  }
  await other.close()
  await api(novel + '/maps', 'PUT', { revision: 0, items: [] }, 409)
  await p.setViewportSize({ width: 390, height: 848 })
  await snap('atlas-phone')
  await button('Advanced analytics').click()
  await p.getByText('Chapter length').waitFor()
  await snap('insights')
  await button('Version comparison').click()
  await p.locator('.ws-body ins').first().waitFor()
  await snap('revisions')
  await p.setViewportSize({ width: 1440, height: 975 })
  const design = {
    id: randomUUID(),
    novel: id,
    revision: 0,
    title: 'The coronation',
    byline: name,
    chapters: [chapter.id],
    font: 'Crimson Text',
    dedication: '',
    size: 'Trade',
    width: 6,
    height: 9,
    illuminated: true,
  }
  await api('studio/designs', 'PUT', design)
  await p.goto(base + '/designs/' + design.id)
  await p.locator('.edition-pages.illuminated').waitFor()
  await snap('designer')
  console.log('Timeline, Atlas, comparison, analytics and print styles passed')
  for (let i = 1; i <= 3; i++)
    await api('novels', 'POST', { ...doc, title: 'Volume ' + i })
  await api('membership/checkout', 'POST', { plan: 'storyteller' })
  assert.ok((await api('membership')).edition.until)
  await api(
    'membership/style',
    'PUT',
    {
      frame: 'royal',
      banner: 'dragon',
      theme: 'imperial',
      title: 'Keeper of Legends',
    },
    403,
  )
  await api('membership/checkout', 'POST', { plan: 'wanderer' })
  await api('membership/checkout', 'POST', { plan: 'fake' }, 400)
  await api('membership/verify', 'POST', undefined, 503)
  await api('novels', 'POST', doc, 403)
  await api('studio/designs', 'PUT', { ...design, id: randomUUID() }, 403)
  await p.goto(base + '/novels?new=1')
  await p.getByText('Your library is full').waitFor()
  await p.goto(route + 'revisions')
  await button('Download draft').waitFor()
  assert.equal(await p.locator('.ws-body ins').count(), 0)
  const current = await api(novel)
  await api(novel, 'PUT', {
    document: current.document,
    revision: current.revision,
  })
  assert.equal((await api(novel + '/drafts/' + chapter.id)).length, 1)
  await api(novel + '/maps', 'GET', undefined, 403)
  assert.deepEqual(errors, [])
  console.log('Limits, history and downgrade passed')
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
