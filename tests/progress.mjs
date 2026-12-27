import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-progress-'))
const output = '.qa/progress'
await mkdir(output, { recursive: true })
const file = join(scratch, 'progress.sqlite3')
const server = spawn(
  resolve(
    process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
  ),
  [],
  {
    env: { ...process.env, CROSSTALES_ADDR: '127.0.0.1:0', CROSSTALES_DB: file },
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
    viewport: { width: 1536, height: 800 },
  })
  context.setDefaultTimeout(15000)
  const errors = []
  context.on('weberror', (error) => errors.push(error.error().message))
  const api = async (path, method = 'GET', data) => {
    const response = await context.request.fetch('/api/' + path, {
      method,
      data,
      headers: { 'X-CrosSTales': '1' },
    })
    assert.ok(response.ok(), path + ' ' + (await response.text()))
    return response.json()
  }
  await api('signup', 'POST', {
    name: 'Iris',
    email: randomUUID() + '@example.test',
    password: randomUUID(),
  })
  const chapter = (title, body) => ({
    id: randomUUID(), title, volume: '', status: 'Pending', history: [], body,
  })
  const novel = (title, chapters) => ({
    title, genre: 'Mystery', synopsis: '', chapters, characters: [], links: [],
    notes: [], pins: [], design: { author: 'Iris', dedication: '', theme: 'Classic' },
  })
  await api('onboarding', 'POST', {
    name: 'Iris', experience: 'Student', focus: 'Organization',
    answers: {
      writer: 'Student', method: 'Plotter', stages: ['Writing'],
      genres: ['Mystery'], needs: ['Organization'], discovery: '',
    },
    document: novel('Tidal Channels', [
      chapter('The beacon', 'salt '.repeat(4200)),
      chapter('Low water', ''),
    ]),
  })
  const second = (await api('novels', 'POST', novel('The Quiet Orchard', [chapter('Frost', 'pear '.repeat(900))]))).id
  await api('preferences', 'PUT', { tips: false })
  const { shelf, todayKey } = await api('home?desk=1')
  const first = shelf.find((n) => n.title === 'Tidal Channels').id

  // Six weeks of history that cannot be typed during a test.
  const db = new DatabaseSync(file)
  const day = 86_400_000
  const seed = db.prepare('INSERT INTO writing_activity VALUES(1,?,?,0,?,?)')
  const sit = db.prepare('INSERT INTO writing_sessions VALUES(1,?,?,?,?)')
  for (let i = 1; i < 45; i++) {
    if (i % 9 === 4) continue
    const words = 180 + ((i * 137) % 620)
    const ms = (12 + ((i * 11) % 60)) * 60_000
    seed.run(new Date(Date.parse(todayKey) - i * day).toISOString().slice(0, 10), words, ms, words)
    sit.run(i % 3 ? first : second, Date.now() - i * day - ((i * 5) % 11) * 3_600_000, words, ms)
  }
  db.close()

  const page = await context.newPage()
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const card = (name) => page.getByRole('region', { name, exact: true })
  let still = false
  const motion = async (reducedMotion) => {
    still = reducedMotion === 'reduce'
    await page.emulateMedia({ reducedMotion })
  }
  const settled = (dialog) =>
    dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    // Numbers count up for 1.2 seconds unless motion is reduced.
    await page.waitForTimeout(still ? 120 : 1350)
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' scrolls sideways',
    )
  }
  const section = async (name) => {
    await button(name, page.getByRole('navigation', { name: 'Progress sections' })).click()
    await page.getByRole('heading', { level: 1 }).waitFor()
  }

  // Header: both controls, their names, and room for them beside the rest.
  await page.goto('/novels')
  const guides = button('Guides and blog')
  await guides.waitFor()
  const widths = [1536, 1201, 1051, 1024, 836, 700]
  for (const [url, width] of ['/novels', `/novel/${first}/chapters`].flatMap((u) => widths.map((w) => [u, w]))) {
    if (width === widths[0]) await page.goto(url)
    await guides.waitFor()
    await page.setViewportSize({ width, height: 800 })
    const boxes = await page.locator('.paper-nav button:visible').evaluateAll((all) =>
      all.map((b) => b.getBoundingClientRect()).map(({ left, right }) => [left, right]),
    )
    boxes.reduce((a, b) => {
      assert.ok(b[0] >= a[1] - 1, `Header controls overlap at ${width}px on ${url}`)
      return b
    })
    assert.ok(boxes.at(-1)[1] <= width, `The header is too wide at ${width}px on ${url}`)
    if (width === 1024 && url === '/novels') await page.screenshot({ path: output + '/header-1024.png', clip: { x: 0, y: 0, width, height: 110 } })
  }
  await page.goto('/novels')
  await page.setViewportSize({ width: 1536, height: 800 })
  await button('Progress').hover()
  await page.waitForTimeout(250)
  await page.screenshot({ path: output + '/header.png', clip: { x: 768, y: 0, width: 768, height: 130 } })

  // Guides drawer: slide, tabs, search, reading order and focus.
  await guides.click()
  const drawer = page.getByRole('dialog', { name: 'Guides and blog' })
  await drawer.waitFor()
  const seen = await drawer.evaluate((el) =>
    el.getAnimations().map((a) => [a.transitionProperty, a.effect.getTiming().duration]),
  )
  assert.ok(seen.some(([p, ms]) => p === 'transform' && ms === 225), JSON.stringify(seen))
  await settled(drawer)
  await page.screenshot({ path: output + '/guides.png' })
  await drawer.getByRole('tab', { name: 'Guides' }).focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await drawer.getByRole('tab', { name: 'Blog' }).getAttribute('aria-selected'), 'true')
  await drawer.getByText('Progress Has Its Own Page').waitFor()
  await page.waitForTimeout(250)
  await page.screenshot({ path: output + '/blog.png' })
  await page.keyboard.press('ArrowLeft')
  const query = drawer.getByRole('searchbox')
  await query.fill('zzz')
  await drawer.getByText('No guides match your search.').waitFor()
  await query.fill('volumes')
  const row = drawer.getByRole('button', { name: /Organize Chapters/ })
  await row.click()
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Organize Chapters and Volumes')
  await page.screenshot({ path: output + '/guide.png' })
  await button('Next part Write in the Editor', drawer).click()
  await drawer.getByText('Start Here · Part 3 of 3').waitFor()
  await button('All guides', drawer).click()
  await query.fill('')
  await drawer.getByRole('button', { name: /Write in the Editor/ }).click()
  await button('All guides', drawer).click()
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Write in the Editor/)
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Guides and blog')
  assert.equal(await guides.getAttribute('aria-expanded'), 'false')

  // Typing in the editor leaves one session row that Progress can show.
  await page.goto('/novels')
  await button('Tidal Channels').first().click()
  await page.getByText('Low water').first().click()
  const canvas = page.getByRole('textbox', { name: 'Chapter manuscript' })
  await canvas.fill('')
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/novels/')),
    canvas.pressSequentially('The tide came in twice that night and nobody noticed it at all. '),
  ])
  assert.ok(saved.request().postDataJSON().activity.session > Date.now() - 60_000)
  await page.waitForTimeout(1500)

  await page.goto('/home')
  await button('View progress').click()
  await page.waitForURL('**/progress')

  // Overview reads the same figures as Home.
  await page.goto('/novels')
  await button('Progress').click()
  await page.waitForURL('**/progress')
  await card('Today').getByText('Daily goal', { exact: true }).waitFor()
  await snap('overview')
  assert.equal(await page.title(), 'Overview · CrosSTales')
  const { today } = await api('home?desk=1')
  assert.equal(today, 13)
  assert.equal(await card('Today').locator('.pg-number .sr-only').textContent(), '13')
  await card('Manuscript').getByRole('combobox').selectOption({ label: 'The Quiet Orchard' })
  await card('Manuscript').getByText('Target: 20,000 words · 1 chapter').waitFor()

  // Goals: the daily target is Home's own, the rest are stored, replaced and deleted.
  await section('Goals')
  assert.ok(page.url().endsWith('/progress?tab=goals'))
  const dialog = page.getByRole('dialog')
  await button('New Goal').click()
  await dialog.getByRole('button', { name: /^Serious/ }).click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: output + '/goal-dialog.png' })
  await button('Confirm Goal').click()
  await dialog.getByText('Goal conflict detected').waitFor()
  await button('Replace Goal').click()
  await card('daily goals').getByText('1,000 words').waitFor()
  assert.equal((await api('home?desk=1')).desk.daily, 1000)
  const target = async (tab, type, amount, fill) => {
    await button('New Goal').click()
    await dialog.getByRole('tab', { name: tab }).click()
    await dialog.getByRole('button', { name: new RegExp('^' + type) }).click()
    await dialog.getByRole('spinbutton').fill(amount)
    await fill?.()
    await button('Confirm Goal').click()
  }
  await target('weekly goals', 'Weekly Sessions', '4')
  await card('weekly goals').getByText('4 sessions').waitFor()
  await target('weekly goals', 'Weekly Sessions', '6')
  await button('Replace Goal').click()
  await card('weekly goals').getByText('6 sessions').waitFor()
  assert.equal((await api('studio/goals')).length, 1)
  await target('project goals', 'Manuscript Words', '30000')
  assert.ok(await dialog.isVisible(), 'A manuscript goal needs a novel')
  await dialog.getByLabel('Novel').selectOption({ label: 'Tidal Channels' })
  const due = new Date(Date.parse(todayKey) + 20 * day).toISOString().slice(0, 10)
  await dialog.getByLabel(/Deadline/).fill(due)
  await dialog.getByLabel(/Notes/).fill('First full draft.')
  await button('Confirm Goal').click()
  await card('project goals').getByText(/a day to finish on time/).waitFor()
  await target('daily goals', 'Daily Time', '30')
  await card('daily goals').getByText('30 minutes').waitFor()
  await snap('goals')
  await button('Options for Weekly Sessions').click()
  await button('Delete').click()
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Keep')
  await button('Delete').click()
  await card('weekly goals').getByText('No weekly goals set yet').waitFor()
  await button('Options for Daily Words').click()
  assert.equal(await button('Delete').count(), 0)
  await button('Edit').click()
  await dialog.getByRole('spinbutton').fill('750')
  await button('Save Changes').click()
  await card('daily goals').getByText('750 words').waitFor()

  // The free edition sees totals, a week of sessions and what a paid one adds.
  await section('Analytics')
  await page.getByRole('heading', { name: 'Unlock deeper analytics' }).waitFor()
  await snap('analytics-free')
  await section('Sessions')
  await page.getByText('Wanderer opens the last 7 days.').waitFor()
  await snap('sessions-free')
  const free = await page.locator('.pg-sessions tbody tr').count()
  assert.ok(free > 3 && free < 9, 'Expected a week of sessions, saw ' + free)

  await api('membership/checkout', 'POST', { plan: 'storyteller' })
  await page.reload()
  await page.getByText('Page 1 of', { exact: false }).waitFor()
  await button('Next page').click()
  await page.getByText('Page 2 of', { exact: false }).waitFor()
  await page.getByLabel('Filter by project').selectOption({ label: 'The Quiet Orchard' })
  assert.ok(!(await page.locator('.pg-sessions tbody').textContent()).includes('Tidal'))
  await page.locator('.pg-plot li').first().hover()
  await snap('sessions')
  await section('Analytics')
  await card('Project breakdown').waitFor()
  await button('3M').click()
  await card('Daily activity').locator('.pg-plot li').nth(60).hover()
  await snap('analytics')

  // Dark paper, then a phone, where the profile menu carries both links.
  await motion('reduce')
  await api('preferences', 'PUT', { theme: 'dark' })
  for (const [tab, name] of [['', 'overview'], ['?tab=goals', 'goals'], ['?tab=analytics', 'analytics']]) {
    await page.goto('/progress' + tab)
    await page.locator('.pg-number').first().waitFor()
    await snap('dark-' + name)
  }
  await page.goto('/progress?tab=goals')
  await button('New Goal').click()
  await page.screenshot({ path: output + '/dark-goal-dialog.png' })
  await page.goto('/novels')
  await guides.click()
  await drawer.waitFor()
  await settled(drawer)
  await page.screenshot({ path: output + '/dark-guides.png' })
  await page.keyboard.press('Escape')
  await api('preferences', 'PUT', { theme: 'parchment' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/novels')
  await button('Open profile menu').click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: output + '/phone-menu.png' })
  await button('Guides and blog').click()
  await drawer.waitFor()
  await settled(drawer)
  await page.screenshot({ path: output + '/phone-guides.png' })
  await button('Close guides').click()
  await drawer.waitFor({ state: 'hidden' })
  for (const [tab, name] of [['', 'overview'], ['?tab=goals', 'goals'], ['?tab=analytics', 'analytics'], ['?tab=sessions', 'sessions']]) {
    await page.goto('/progress' + tab)
    await page.locator('.pg-page .pf-card').first().waitFor()
    await snap('phone-' + name)
  }
  await button('Choose progress section').click()
  await button('Goals', page.getByRole('navigation', { name: 'Progress sections' })).click()
  assert.equal(await button('Choose progress section').getAttribute('aria-expanded'), 'false')

  // Reduced motion shows the final numbers at once.
  await page.goto('/progress')
  await page.locator('.pg-number').first().waitFor()
  assert.equal(await card('Today').locator('.pg-number [aria-hidden]').textContent(), '13')
  assert.deepEqual(errors, [])
  console.log('PASS Header, guides, progress, goals, sessions, editions, dark, phone and reduced motion')
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
