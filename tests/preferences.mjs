import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-preferences-'))
const output = '.qa/looks/frames'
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
    viewport: { width: 1536, height: 704 },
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
      fullPage: false,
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

  const open = async () => {
    await page.goto('/profile/me')
    await page.locator('.pref-picker').waitFor()
    await page.locator('#studio-cover').waitFor({ state: 'hidden' })
  }
  const choose = async (name) =>
    page.getByRole('radio', { name, exact: true }).check()
  const pref = (data, status = 200) =>
    request(context, 'preferences', 'PUT', data, status)
  const tier = async (plan) => post('membership/checkout', { plan })
  const look = async (name) =>
    page.waitForFunction(
      (v) => document.documentElement.dataset.editionTheme === v,
      name,
    )
  const persist = async (fn) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/preferences') &&
          r.request().method() === 'PUT',
        { timeout: 24000 },
      ),
      fn(),
    ])
    assert.ok(response.ok())
  }
  const toggle = async (name) => {
    const target = page.getByRole('switch', { name, exact: true })
    await target.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await target.click()
  }
  await open()
  await snap('01-free')
  await choose('Moonlit Ink')
  await look('midnight')
  await page
    .locator('.pref-picker')
    .evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await snap('02-moonlit-preview')
  assert.equal((await get('session')).edition.style.theme, 'parchment')
  await button('Keep it with PRO').click()
  const upgrade = page.getByRole('dialog', { name: 'Make this look yours' })
  assert.equal(
    await upgrade
      .getByRole('link', { name: 'Compare editions' })
      .getAttribute('href'),
    '/plans',
  )
  await snap('02-upgrade')
  await upgrade.getByRole('button', { name: 'Not now' }).click()
  await look('midnight')
  await button('Keep Antique Parchment').click()
  await look('parchment')
  await choose('Ink & wax')
  await snap('03-desk')
  await button('Cancel').click()
  assert.ok(await page.getByRole('radio', { name: 'Clean cards' }).isChecked())
  for (const payload of [
    { theme: 'midnight' },
    { dayTheme: 'ivory' },
    { nightTheme: 'rosewood' },
    { ink: true },
    { style: 'Ink & wax' },
    { theme: 'imperial' },
    { background: 'data:image/webp;base64,UklGR1234567890123456' },
  ])
    await pref(payload, 403)
  await request(context, 'home', 'PUT', { desk: { style: 'Ink & wax' } }, 403)
  await pref({ navigation: 'bad' }, 400)
  await pref({ pill: false, theme: 'midnight' }, 403)
  assert.notEqual((await get('session')).edition.preferences.pill, false)
  await choose('Dark')
  await persist(() => button('Save look').click())
  await open()
  await look('dark')
  await choose('Follow my device')
  await persist(() => button('Save look').click())
  await page.emulateMedia({ colorScheme: 'dark' })
  await look('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await look('parchment')
  // Each device mode keeps its own look, and a locked one blocks saving.
  await choose('When your device is dark')
  await look('dark')
  await choose('Rosewood')
  await look('rosewood')
  await button('Keep it with PRO').waitFor()
  await snap('03-device-looks')
  await choose('Light')
  await choose('When your device is light')
  await choose('Dark')
  await persist(() => button('Save look').click())
  await look('dark')
  await page.emulateMedia({ colorScheme: 'dark' })
  await look('parchment')
  await page.emulateMedia({ colorScheme: 'light' })
  await choose('One look')
  await persist(() => button('Save look').click())
  await look('dark')
  await button('Plan a pause').click()
  await button('Plan 1 day').click()
  await button('Cancel this pause').waitFor()
  await snap('03-pause')
  await button('Close dialog').click()
  await button('View your pause').waitFor()
  await persist(() => choose('Top Bar'))
  await page.locator('.pf-layout[data-navigation=top]').waitFor()
  await persist(() => choose('Studio'))
  await persist(() => toggle('Show list scrollbars'))
  await persist(() => toggle('Show session pill'))
  await snap('04-sessions')
  await open()
  const p = (await get('session')).edition.preferences
  assert.equal(p.navigation, 'top')
  assert.equal(p.designer, 'studio')
  assert.equal(p.pill, false)
  assert.equal(p.scrollbars, false)
  await field('Search settings').fill('foobar')
  await button('Show all settings').click()
  await field('Search settings').fill('paste')
  assert.equal(await page.locator('.pref-appearance').count(), 0)
  await field('Search settings').fill('')
  await persist(() => choose('Sidebar'))
  await persist(() =>
    button('Replay the Novels library walkthrough on your next visit').click(),
  )
  await page.goto('/novels')
  await page.getByLabel('Novels library walkthrough').waitFor()
  await button('Next').click()
  await persist(() => button('Done').click())
  console.log(
    'PASS Free preview, cancel, blocked writes, dark, device mode, navigation, tips and search',
  )
  await tier('storyteller')
  await open()
  await choose('Moonlit Ink')
  await persist(() => button('Save look').click())
  await choose('Ink & wax')
  await page.getByRole('switch', { name: 'Ink spots' }).last().click()
  await persist(() => button('Save desk style').click())
  assert.equal((await get('home?desk=1')).desk.style, 'Ink & wax')
  assert.equal((await get('session')).edition.preferences.ink, true)
  await page.locator('.pref-image summary').click()
  await field('Choose image').setInputFiles('public/art/writing-desk.webp')
  await page.locator('.pref-image img').waitFor()
  await persist(() => button('Save changes').click())
  await open()
  await look('midnight')
  assert.ok(
    (await get('session')).edition.preferences.background.startsWith(
      'data:image/webp;base64,',
    ),
  )
  await snap('05-paid')
  await pref({ theme: 'imperial' }, 403)
  await tier('legend')
  await pref({ theme: 'imperial' })
  await open()
  await look('imperial')
  await pref({ follow: true, dayTheme: 'ivory', nightTheme: 'imperial' })
  await open()
  await look('ivory')
  await tier('wanderer')
  await open()
  await look('parchment')
  await pref({ follow: false })
  await open()
  await look('parchment')
  const down = (await get('session')).edition
  assert.equal(down.preferences.ink, false)
  assert.equal(down.preferences.background, undefined)
  assert.equal((await get('home?desk=1')).desk.style, 'Clean cards')
  for (const width of [1024, 390, 320]) {
    await page.setViewportSize({ width, height: 810 })
    await open()
    await snap('06-free-' + width)
    await choose('Ivory Study')
    await snap('07-preview-' + width)
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS paid theme, ink, background, downgrade, Legend, compact widths',
  )
} catch (e) {
  await browser
    ?.contexts()[0]
    ?.pages()[0]
    ?.screenshot({ path: output + '/failure.png' })
    .catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
