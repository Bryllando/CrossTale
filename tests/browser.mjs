import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { checkBook } from './book.mjs'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-ui-'))
await mkdir('.qa', { recursive: true })
// Set CARGO_TARGET_DIR and CROSSTALES_DIST to test beside a running server.
const binary = resolve(
  process.env.CARGO_TARGET_DIR || 'server/target',
  'debug/crosstales' + (process.platform === 'win32' ? '.exe' : ''),
)
const server = spawn(binary, [], {
  env: {
    ...process.env,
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
    viewport: { width: 1670, height: 890 },
    reducedMotion: 'no-preference',
  })
  const entry = await context.newPage()
  await checkBook(entry, base)
  await entry.close()
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(base)
  await page
    .getByRole('heading', { name: 'Free Novel Writing Software' })
    .waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: '.qa/home-desktop.png' })
  await page.getByRole('button', { name: 'Browse resources' }).click()
  await page.getByRole('link', { name: 'FAQ', exact: true }).click()
  await page.getByText('How do I export my writing?').click()
  await page.goto(base + '/studio')
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.book-jacket').waitFor({ state: 'detached' })
  await page.screenshot({ path: '.qa/studio-desktop.png' })
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 700 ? 720 : 800 })
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      'Book overflows at ' + width,
    )
  }
  assert.equal(await page.locator('.book-left .contents').isVisible(), false)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.qa/studio-mobile.png' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(base + '/onboarding')
  await page.waitForURL('**/signin')
  // A future author's old deep link must not override the starter destination.
  await page.goto(base + '/home')
  await page.waitForURL('**/signin')
  await page
    .getByRole('navigation', { name: 'Account pages' })
    .getByRole('button', { name: 'Sign Up' })
    .click()
  await page.locator('.book-pages:not([inert])').waitFor()
  const email = randomUUID() + '@example.test',
    pw = 'Local-only example passphrase'
  await page.getByLabel('Email Address').fill(email)
  await page.locator('input[name=password]').fill(pw)
  await page.getByLabel('Confirm Password').fill(pw)
  await page
    .locator('form')
    .getByRole('button', { name: 'Sign Up', exact: true })
    .click()
  await page.setViewportSize({ width: 1421, height: 843 })
  await page.getByRole('button', { name: 'Let’s go' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal((await page.locator('.atlas-panel').boundingBox()).width, 440)
  // Listen for actual browser animations so a declared but inert transition fails.
  await page.evaluate(() => {
    window.mapMotion = {}
    const transitions = {
      '.atlas-progress > span': 'progress',
      '.atlas-marker': 'pin',
      '.atlas-map': 'camera',
      '.atlas-ink-line': 'path',
    }
    document.addEventListener('transitionend', (e) => {
      for (const [selector, key] of Object.entries(transitions)) {
        if (e.target.matches(selector)) window.mapMotion[key] = e.elapsedTime
      }
    })
    document.addEventListener('animationend', (e) => {
      window.mapMotion[e.animationName] = e.elapsedTime
    })
  })
  const pulse = await page.locator('.atlas-pulse').evaluate((el) => {
    const style = getComputedStyle(el)
    return [style.animationDuration, style.animationIterationCount]
  })
  assert.deepEqual(pulse, ['1.9s', 'infinite'])
  await page.waitForTimeout(350)
  await page.screenshot({ path: '.qa/welcome-map.png' })
  await page.getByRole('button', { name: 'Let’s go' }).click()
  assert.equal(
    await page.getByRole('button', { name: 'Next', exact: true }).isDisabled(),
    true,
  )
  await page.waitForFunction(
    () => window.mapMotion.pin && window.mapMotion.path,
  )
  const timing = await page.evaluate(() => window.mapMotion)
  assert.equal(timing.pin, 0.68)
  assert.equal(timing.path, 0.68)
  assert.equal(timing.progress, 0.42)
  assert.equal(timing['atlas-fade'], 0.2)
  await page.screenshot({ path: '.qa/onboarding-desktop.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  // Measure a step change independently of switching into compact layout.
  await page.locator('.atlas-map').evaluate(async (map) => {
    await Promise.all(
      map.getAnimations().map((animation) => animation.finished),
    )
    delete window.mapMotion.camera
  })
  await page.getByRole('button', { name: 'Go back', exact: true }).click()
  await page.waitForFunction(() => window.mapMotion.camera)
  assert.equal(await page.evaluate(() => window.mapMotion.camera), 0.68)
  await page.evaluate(() => {
    delete window.mapMotion.camera
  })
  await page.getByRole('button', { name: 'Let’s go' }).click()
  await page.waitForFunction(() => window.mapMotion.camera)
  assert.equal(
    await page
      .locator('.atlas-drawing')
      .evaluate((el) =>
        Number(
          (
            el.querySelector('svg').getBoundingClientRect().width /
            el.clientWidth
          ).toFixed(1),
        ),
      ),
    3.6,
  )
  await page.screenshot({ path: '.qa/onboarding-mobile.png' })
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByLabel('Pen name').fill('Lantern Keeper')
  await page.waitForFunction(() => window.mapMotion['atlas-ink'])
  assert.equal(await page.evaluate(() => window.mapMotion['atlas-ink']), 0.56)
  const next = () =>
    page.getByRole('button', { name: 'Next', exact: true }).click()
  await next()
  await page.getByRole('radio', { name: 'Beginner' }).check()
  await next()
  await page.getByRole('radio', { name: 'Plotter' }).check()
  await next()
  await page.getByRole('checkbox', { name: 'Writing', exact: true }).waitFor()
  const secondDevice = await browser.newContext()
  try {
    const signedIn = await secondDevice.request.post(base + '/api/signin', {
      headers: { 'X-CrosSTales': '1' },
      data: { email, password: pw },
    })
    assert.ok(signedIn.ok())
    const resumed = await secondDevice.newPage()
    await resumed.goto(base + '/onboarding')
    await resumed.getByRole('checkbox', { name: 'New Idea' }).waitFor()
    await resumed.getByRole('button', { name: 'Back', exact: true }).click()
    assert.equal(
      await resumed.getByRole('radio', { name: 'Plotter' }).isChecked(),
      true,
    )
  } finally {
    await secondDevice.close()
  }
  await page.getByRole('checkbox', { name: 'Writing', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Editing' }).check()
  assert.equal(
    await page.getByRole('checkbox', { name: 'New Idea' }).isDisabled(),
    true,
  )
  await next()
  await page.getByRole('checkbox', { name: 'Fantasy' }).check()
  await page.getByRole('button', { name: 'Other', exact: true }).click()
  const genre = page.getByLabel('Other genre', { exact: true })
  await genre.fill('An extra long genre')
  assert.equal((await genre.inputValue()).length, 15)
  assert.equal(await page.locator('.atlas-remaining').textContent(), '0')
  await genre.fill('Cozy mystery')
  await genre.press('Enter')
  const custom = page.getByRole('checkbox', { name: 'Cozy mystery' })
  assert.ok(await custom.evaluate((el) => el === document.activeElement))
  assert.ok(await page.getByRole('checkbox', { name: 'Romance' }).isDisabled())
  await custom.press('Space')
  assert.equal(await custom.count(), 0)
  assert.ok(
    await page
      .getByRole('checkbox', { name: 'Fantasy' })
      .evaluate((el) => el === document.activeElement),
  )
  await page.getByRole('button', { name: 'Other', exact: true }).click()
  await genre.fill('Cozy mystery')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.reload()
  assert.equal(
    await page.getByRole('checkbox', { name: 'Cozy mystery' }).isChecked(),
    true,
  )
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  assert.equal(
    await page.getByRole('checkbox', { name: 'Editing' }).isChecked(),
    true,
  )
  await next()
  await next()
  await page
    .getByRole('checkbox', { name: 'Organization', exact: true })
    .check()
  await next()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  assert.equal(
    await page.getByLabel('Novel title').getAttribute('placeholder'),
    'The Untitled Epic',
  )
  await page.getByLabel('Novel title').fill('Lantern Archive')
  await page
    .getByRole('complementary', { name: 'Map inscription' })
    .getByText('Lantern Archive')
    .waitFor()
  await page.waitForTimeout(750)
  await page.screenshot({ path: '.qa/onboarding-title.png' })
  await page.route(
    '**/api/onboarding',
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: 'Temporary save failure' },
      }),
    { times: 1 },
  )
  await page.getByRole('button', { name: 'Start writing', exact: true }).click()
  await page
    .getByRole('alert')
    .filter({ hasText: 'Temporary save failure' })
    .waitFor()
  assert.equal(
    await page.getByLabel('Novel title').inputValue(),
    'Lantern Archive',
  )
  assert.ok(
    await page
      .getByLabel('Novel title')
      .evaluate((el) => document.activeElement === el),
  )
  await page.getByRole('button', { name: 'Start writing', exact: true }).click()
  await page.waitForURL('**/chapters')
  const confetti = page.locator('body > canvas')
  await confetti.waitFor({ state: 'visible' })
  assert.equal(
    await confetti.evaluate((el) => getComputedStyle(el).pointerEvents),
    'none',
  )
  assert.equal(
    await page
      .getByRole('button', { name: 'Cards', exact: true })
      .getAttribute('aria-pressed'),
    'true',
  )
  await page.getByText(/Open Notes and sketch/).waitFor()
  await page.waitForTimeout(900)
  await page.screenshot({ path: '.qa/onboarding-celebration.png' })
  await confetti.waitFor({ state: 'detached', timeout: 15000 })
  await page.screenshot({ path: '.qa/starter-chapters.png' })
  await page.getByRole('button', { name: 'Edit Welcome to your novel' }).click()
  await page.getByLabel('Chapter title').fill('A Hidden Door')
  await page
    .getByLabel('Chapter description')
    .fill('The archive opens after sunset.')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByText('Saved', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Kanban', exact: true }).click()
  await page
    .getByLabel('Status of What to do next')
    .selectOption('Under Review')
  await page.getByText('Saved', { exact: true }).waitFor()
  await page.reload()
  assert.equal(
    await page.getByLabel('Status of What to do next').inputValue(),
    'Under Review',
  )
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByLabel('Search chapters').fill('after sunset')
  assert.equal(await page.locator('.chapter-card').count(), 1)
  const firstEditor = page.waitForRequest(
    (r) =>
      r.isNavigationRequest() &&
      r.url().endsWith('/editor?firstRun=1&onRamp=plan'),
  )
  const preview = await page
    .getByText('The archive opens after sunset.')
    .boundingBox()
  await page.mouse.click(
    preview.x + preview.width / 2,
    preview.y + preview.height / 2,
  )
  await firstEditor
  await page
    .getByRole('button', { name: 'Open planning notes', exact: true })
    .waitFor()
  await page
    .getByLabel('Chapter manuscript')
    .fill('The lantern flickered above the archive.')
  await page.getByText('Saved', { exact: true }).waitFor()
  await page.reload()
  await page.getByLabel('Chapter manuscript').waitFor()
  assert.equal(
    await page.getByRole('button', { name: 'Open planning notes' }).count(),
    0,
  )
  assert.equal(
    await page.getByLabel('Chapter manuscript').inputValue(),
    'The lantern flickered above the archive.',
  )
  const nav = page.getByRole('navigation', { name: 'Novel tools' })
  await nav.getByRole('button', { name: 'Characters', exact: true }).click()
  for (const name of ['Mara', 'Orin']) {
    await page.getByRole('button', { name: 'New character' }).click()
    await page.getByLabel('Character name').fill(name)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
  }
  await nav.getByRole('button', { name: 'Relationships' }).click()
  await page.getByRole('button', { name: 'Add connection' }).click()
  await page.getByLabel('Relationship', { exact: true }).fill('Allies')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Add connection' })
    .click()
  await page.getByText('1 connection in your cast').waitFor()
  await nav.getByRole('button', { name: 'Notes', exact: true }).click()
  await page.getByRole('button', { name: 'New note' }).click()
  await page.getByLabel('Title', { exact: true }).fill('An old map')
  await page.getByLabel('Description').fill('A clue for chapter two.')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await nav.getByRole('button', { name: 'Moodboard' }).click()
  await page.getByRole('button', { name: 'Create your first board' }).click()
  await page.getByLabel('Board name').fill('Library clues')
  await page.getByRole('button', { name: 'Create Board', exact: true }).click()
  await page.getByRole('button', { name: 'Sticky', exact: true }).click()
  await page.getByRole('textbox', { name: 'Sticky note' }).fill('At the library')
  await page.getByTitle('Back to moodboards').click()
  await page.getByRole('link', { name: 'Library clues' }).waitFor()
  await nav.getByRole('button', { name: 'Novel analyzer' }).click()
  await page
    .getByRole('progressbar', { name: 'A Hidden Door word count' })
    .waitFor()
  await nav.getByRole('button', { name: 'Book design' }).click()
  for (const k of ['TXT', 'DOCX', 'EPUB']) {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: k, exact: true }).click()
    const d = await pending
    const bytes = await readFile(await d.path())
    let contents = bytes.toString()
    if (k !== 'TXT') {
      const files = unzipSync(bytes)
      contents = strFromU8(
        files[k === 'DOCX' ? 'word/document.xml' : 'p1.xhtml'],
      )
    }
    assert.ok(
      contents.includes('The lantern flickered'),
      k + ' must contain the actual chapter',
    )
    assert.ok(!contents.includes('The archive opens after sunset.'))
    assert.ok(!contents.includes('Open Notes and sketch'))
  }
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByText('4 of 4', { exact: true }).waitFor()
  assert.equal(
    (await (await context.request.get(base + '/api/home')).json()).words,
    6,
  )
  await page.getByRole('button', { name: 'Customize', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Words inked' }).uncheck()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  // Reload only once the desk has acknowledged the asynchronous save.
  await page.getByRole('button', { name: 'Customize', exact: true }).waitFor()
  await page.reload()
  await page.getByRole('link', { name: 'Continue writing' }).waitFor()
  assert.equal(
    await page.getByRole('heading', { name: 'Words inked' }).count(),
    0,
  )
  await page.getByRole('button', { name: 'Open profile menu' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('dialog').getByText('Fantasy, Cozy mystery').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Continue writing' }).click()
  assert.equal(
    await page.getByLabel('Chapter manuscript').inputValue(),
    'The lantern flickered above the archive.',
  )
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  // The account menu closes with the page it was opened on.
  await page.locator('.novel-library').waitFor()
  await page.locator('#studio-cover').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Open profile menu' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL('**/signin')
  await page.locator('.book-pages:not([inert])').waitFor()
  await page.getByLabel('Email Address').fill(email)
  await page.locator('input[name=password]').fill(pw)
  await page
    .locator('form')
    .getByRole('button', { name: 'Sign In', exact: true })
    .click()
  await page.getByRole('heading', { name: 'Your library' }).waitFor()
  await page
    .getByRole('button', { name: 'Lantern Archive', exact: true })
    .waitFor()
  assert.deepEqual(errors, [])
  await page
    .getByRole('button', { name: 'Lantern Archive', exact: true })
    .click()
  await page.getByRole('button', { name: 'A Hidden Door', exact: true }).click()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByLabel('Chapter manuscript').waitFor()
  await page
    .getByLabel('Chapter manuscript')
    .fill('First device saves this revision.')
  await page.getByText('Saved', { exact: true }).waitFor()
  await other
    .getByLabel('Chapter manuscript')
    .fill('Second device keeps this draft.')
  await other.getByRole('button', { name: 'Download draft' }).waitFor()
  assert.equal(
    await other.getByLabel('Chapter manuscript').inputValue(),
    'Second device keeps this draft.',
  )
  // The Chapters page: volumes, nesting, order, filters and deletion.
  const shelf = await context.newPage()
  shelf.setDefaultTimeout(10000)
  shelf.on('pageerror', (e) => errors.push(String(e)))
  const manuscript = page.url().replace(/\/chapter\/.*/, '/chapters')
  const cards = shelf.locator('.chapter-card')
  const listed = () =>
    cards.evaluateAll((all) =>
      all.map((el) =>
        [
          el.querySelector('.chapter-number')?.textContent ?? '-',
          el.querySelector('h3').textContent,
        ].join(' '),
      ),
    )
  const settled = () => shelf.getByText('Saved', { exact: true }).waitFor()
  const form = shelf.getByRole('dialog')
  const addChapter = async (fill) => {
    await shelf.goto(manuscript)
    await shelf.getByRole('button', { name: 'New chapter' }).click()
    await fill()
    await form.getByRole('button', { name: /^Create/ }).click()
    await shelf.waitForURL('**/editor')
    await shelf.getByLabel('Chapter manuscript').waitFor()
  }
  await shelf.goto(manuscript)
  await shelf.getByText('Total chapters').waitFor()
  assert.equal(
    await shelf.getByRole('complementary', { name: 'Getting started' }).count(),
    0,
  )
  await shelf.getByRole('button', { name: 'New chapter' }).click()
  const heading = form.getByLabel('Chapter title')
  await heading.fill('one two three four five six seven eight nine ten eleven')
  await form.getByText('11/10 words').waitFor()
  assert.ok(
    await form.getByRole('button', { name: 'Create Chapter' }).isDisabled(),
  )
  await heading.fill('The Long Way Down')
  await form.getByLabel('Chapter description').fill('x'.repeat(151))
  await form.getByText('151/150').waitFor()
  assert.ok(
    await form.getByRole('button', { name: 'Create Chapter' }).isDisabled(),
  )
  await form.getByRole('button', { name: 'Cancel' }).click()
  await addChapter(async () => {
    await heading.fill('The Long Way Down')
    assert.equal(
      await form.getByLabel('Volume number', { exact: true }).inputValue(),
      '1',
    )
  })
  await addChapter(async () => {
    await form.getByRole('button', { name: 'Sub-chapter' }).click()
    await heading.fill('Below the Stairs')
    await form.getByRole('button', { name: 'Create Sub-chapter' }).click()
    await form.getByText('Select a parent chapter.').waitFor()
    await form
      .getByLabel('Parent chapter')
      .selectOption({ label: '3 The Long Way Down' })
  })
  await addChapter(async () => {
    await form.getByRole('button', { name: 'Interlude' }).click()
    await heading.fill('A Letter Home')
    await form
      .getByLabel('Parent chapter')
      .selectOption({ label: '3 The Long Way Down' })
  })
  await shelf.goto(manuscript)
  await cards.first().waitFor()
  assert.deepEqual(await listed(), [
    '1 A Hidden Door',
    '2 What to do next',
    '- A Letter Home',
    '3 The Long Way Down',
    '3.1 Below the Stairs',
  ])
  await shelf.screenshot({ path: '.qa/chapters-cards.png' })
  await shelf.getByLabel('Filter by volume').selectOption('Volume 1')
  assert.equal(await cards.count(), 3)
  await shelf.getByLabel('Filter by volume').selectOption('')
  await shelf.getByLabel('Filter by status').selectOption('Under Review')
  assert.deepEqual(await listed(), ['2 What to do next'])
  await shelf.getByLabel('Filter by status').selectOption('')
  // Dragging and the keyboard both reorder, and nested chapters follow.
  await cards.nth(3).dragTo(cards.nth(0), { targetPosition: { x: 12, y: 150 } })
  await settled()
  assert.deepEqual(await listed(), [
    '- A Letter Home',
    '1 The Long Way Down',
    '1.1 Below the Stairs',
    '2 A Hidden Door',
    '3 What to do next',
  ])
  await shelf
    .getByRole('button', { name: 'The Long Way Down', exact: true })
    .press('Alt+ArrowRight')
  await settled()
  await shelf.reload()
  await cards.first().waitFor()
  assert.deepEqual(await listed(), [
    '1 A Hidden Door',
    '- A Letter Home',
    '2 The Long Way Down',
    '2.1 Below the Stairs',
    '3 What to do next',
  ])
  await shelf.getByRole('button', { name: 'Edit The Long Way Down' }).click()
  assert.ok(await form.getByRole('button', { name: 'Interlude' }).isDisabled())
  await form.getByRole('button', { name: 'Cancel' }).click()
  await shelf.getByRole('button', { name: 'Delete The Long Way Down' }).click()
  await form.getByRole('button', { name: 'Keep nested chapters' }).click()
  await settled()
  assert.deepEqual(await listed(), [
    '1 A Hidden Door',
    '2 A Letter Home',
    '3 Below the Stairs',
    '4 What to do next',
  ])
  await shelf.getByRole('button', { name: 'Select chapters' }).click()
  for (const name of ['A Letter Home', 'Below the Stairs'])
    await shelf.getByRole('button', { name, exact: true }).click()
  await shelf.getByRole('button', { name: 'Delete selected' }).click()
  await form.getByRole('button', { name: 'Delete', exact: true }).click()
  await settled()
  assert.deepEqual(await listed(), ['1 A Hidden Door', '2 What to do next'])
  for (const width of [1280, 768, 390, 320]) {
    await shelf.setViewportSize({ width, height: 800 })
    for (const view of ['Board', 'Kanban', 'Cards']) {
      await shelf.getByRole('button', { name: view, exact: true }).click()
      assert.ok(
        await shelf.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        view + ' overflows at ' + width,
      )
    }
  }
  await shelf.close()
  const existingBook = await context.request.get(base + '/api/novels')
  const [sample] = await existingBook.json()
  const saved = await (
    await context.request.get(base + '/api/novels/' + sample.id)
  ).json()
  for (const existing of [false, true]) {
    const fresh = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    try {
      const post = async (path, data) => {
        const r = await fresh.request.post(base + '/api/' + path, {
          headers: { 'X-CrosSTales': '1' },
          data,
        })
        assert.equal(r.ok(), true)
        return r.json()
      }
      await post('signup', {
        email: randomUUID() + '@example.test',
        password: pw,
        name: 'New Writer',
      })
      if (existing) await post('novels', saved.document)
      const mobile = await fresh.newPage()
      if (existing) await mobile.setViewportSize({ width: 320, height: 740 })
      mobile.on('pageerror', (e) => errors.push(String(e)))
      await mobile.goto(base + '/onboarding')
      await mobile.getByRole('button', { name: 'Let’s go' }).click()
      await mobile.getByLabel('Pen name').fill('Robin')
      assert.equal(
        await mobile
          .locator('.atlas-stage')
          .evaluate((el) => el.getAnimations({ subtree: true }).length),
        0,
      )
      await mobile.getByRole('button', { name: 'Go back', exact: true }).click()
      await mobile.getByRole('button', { name: 'Let’s go' }).click()
      assert.equal(await mobile.getByLabel('Pen name').inputValue(), 'Robin')
      await mobile.locator('.atlas-here').getByText('Robin').waitFor()
      await mobile.getByRole('button', { name: 'Next', exact: true }).click()
      for (let step = 3; step <= 8; step++) {
        await mobile
          .getByText('Step ' + step + ' of 9', { exact: false })
          .waitFor()
        const camera = await mobile.locator('.atlas-drawing').boundingBox()
        const marker = await mobile
          .locator('.atlas-marker circle')
          .first()
          .boundingBox()
        assert.ok(
          Math.abs(marker.x + marker.width / 2 - camera.x - camera.width / 2) <
            2,
          'Map centers on stop ' + step,
        )
        assert.ok(
          marker.y > camera.y &&
            marker.y + marker.height < camera.y + camera.height,
        )
        assert.equal(
          await mobile.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
          'Map overflows on step ' + step,
        )
        if ((step === 3 || step === 8) && !existing) {
          await mobile
            .getByRole('radio', {
              name: step === 3 ? 'Professional' : 'Google Search',
            })
            .check()
          await mobile
            .getByRole('button', { name: 'Next', exact: true })
            .click()
        } else if (step === 6 && !existing) {
          await mobile
            .getByRole('checkbox', { name: 'Fantasy', exact: true })
            .check()
          await mobile
            .getByRole('button', { name: 'Next', exact: true })
            .click()
        } else
          await mobile
            .getByRole('button', { name: 'Skip', exact: true })
            .click()
      }
      if (existing) {
        await mobile.getByRole('button', { name: 'Go to Dashboard' }).click()
        await mobile.waitForURL('**/novels')
        await mobile
          .getByRole('button', { name: saved.document.title, exact: true })
          .waitFor()
        assert.equal(await mobile.locator('body > canvas').count(), 0)
      } else {
        await mobile.getByLabel('Novel title').fill('The Glass Orchard')
        await mobile.screenshot({
          path: '.qa/onboarding-title-mobile.png',
          fullPage: true,
        })
        await mobile.getByRole('button', { name: 'I’ll name it later' }).click()
        await mobile.waitForURL('**/chapters')
        await mobile
          .getByRole('button', { name: 'Untitled Fantasy', exact: true })
          .waitFor()
        assert.equal(await mobile.locator('body > canvas').count(), 0)
        await mobile.getByRole('button', { name: 'Board', exact: true }).click()
        await mobile
          .getByRole('button', { name: 'What to do next', exact: true })
          .click()
        await mobile
          .getByRole('button', { name: 'Write my first line' })
          .click()
        assert.ok(
          await mobile
            .getByLabel('Chapter manuscript')
            .evaluate((el) => document.activeElement === el),
        )
        await mobile.getByRole('button', { name: 'All chapters' }).click()
        await mobile
          .getByRole('button', { name: 'Welcome to your novel', exact: true })
          .click()
        await mobile.getByLabel('Chapter manuscript').waitFor()
        assert.equal(await mobile.locator('.first-editor').count(), 0)
        assert.equal(
          await mobile.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        )
      }
      assert.equal(
        (await (await fresh.request.get(base + '/api/novels')).json()).length,
        1,
      )
    } finally {
      await fresh.close()
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed desktop and mobile entry, nine-step onboarding, default title and existing-library branches, chapter views, volumes, nesting and reordering, autosave, desk customization, story tools, exports, returning sign-in and concurrent editing.',
  )
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
