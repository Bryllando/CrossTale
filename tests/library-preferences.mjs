import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-library-'))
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

  const ready = async (path) => {
    await page.goto(path)
    await page.locator('#studio-cover').waitFor({ state: 'hidden' })
  }
  await ready('/novels')
  await button('Tidal Channels').hover()
  await snap('08-novels')
  await button('Export Novel Tidal Channels').click()
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 4)
  await snap('09-scope')
  await button('Choose Format').click()
  await snap('10-format')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button('Export Now').click(),
  ])
  const content = await readFile(await file.path())
  const bundle = JSON.parse(content.toString())
  assert.equal(bundle.document.chapters[0].title, 'The beacon')
  await button('Done').click()
  await button('Import novel').click()
  await page
    .locator('input[multiple]')
    .setInputFiles({
      name: file.suggestedFilename(),
      mimeType: 'application/json',
      buffer: content,
    })
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Import novel' })
    .click()
  await page.locator('.chapter-card').first().waitFor()
  assert.equal((await get('novels')).length, 2)
  await ready('/globalnotes')
  await button('New note').click()
  await field('Title').fill('Ideas')
  await field('Note').fill('The light blinks twice. Who is on the island?')
  await page
    .getByRole('combobox', { name: 'Link novel' })
    .selectOption({ index: 1 })
  await snap('11-editor')
  await button('Save note').click()
  await button('Change status of Ideas').waitFor()
  await snap('12-notes')
  await button('Change status of Ideas').click()
  await page.getByText('In Progress', { exact: true }).first().waitFor()
  await request(context, 'preferences', 'PUT', { theme: 'dark' })
  for (const url of ['/novels', '/home', '/globalnotes']) {
    await ready(url)
    await snap('13-dark-' + url.slice(1))
  }
  await button('Open profile menu').click()
  await button('Appearance').click()
  await page.locator('.pref-appearance').waitFor()
  assert.match(page.url(), /profile\/me/)
  assert.deepEqual(errors, [])
  console.log(
    'PASS library, scope and format, bundle download/reimport, linked note and status, dark studio, appearance shortcut',
  )
} catch (e) {
  await browser
    ?.contexts()[0]
    ?.pages()[0]
    ?.screenshot({ path: output + '/library-failure.png' })
    .catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
