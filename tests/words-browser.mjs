import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-words-'))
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const post = async (path, data) => {
    const r = await context.request.post(base + '/api/' + path, {
      headers: { 'X-CrosSTales': '1' },
      data,
    })
    assert.equal(r.ok(), true, await r.text())
    return r.json()
  }
  await post('signup', { email: randomUUID() + '@example.test', password: randomUUID(), name: 'Writer' })
  const chapter = (title, body, extra = {}) => ({
    id: randomUUID(), title, volume: '', body, status: 'Pending', history: [], ...extra,
  })
  const scene = (title, body) => ({ id: randomUUID(), title, body, status: 'Draft' })
  const plain = chapter('Harbor', '“Wait,” she said.\n\n' + 'The tide came in and went out.\n\n'.repeat(60) + 'He could of stayed.')
  const parts = [scene('One', 'The hill was quiet.'), scene('Two', 'The road was very long.')]
  const scenic = chapter('Hill', parts.map((s) => s.body).join('\n\n'), { scenes: parts })
  const { id } = await post('onboarding', {
    name: 'Writer',
    experience: 'Student',
    focus: 'Organization',
    document: {
      title: 'The Tide Almanac', genre: 'Fantasy', synopsis: '', chapters: [plain, scenic], volumes: [],
      characters: [], notes: [], pins: [], links: [],
      design: { author: 'Writer', dedication: '', theme: 'Classic' },
    },
    answers: { writer: 'Student', method: 'Plotter', stages: ['Writing'], genres: ['Fantasy'], needs: ['Organization'], discovery: '' },
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(String(err)))
  page.setDefaultTimeout(12000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const label = (name) => page.getByLabel(name, { exact: true })
  const fits = async (name) =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows')
  const screenshot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.qa/' + name + '.png' })
  }
  const select = async (box, text) => {
    await box.evaluate((el, text) => {
      el.focus()
      const at = el.value.indexOf(text)
      el.setSelectionRange(at, at + text.length)
    }, text)
    // React reports a selection after a real key or mouse event.
    await box.press('Shift')
  }

  await page.goto(base + '/novel/' + id + '/chapter/' + plain.id + '/editor')
  const box = label('Chapter manuscript')
  await box.waitFor()
  await button('Words').click()
  const panel = page.getByRole('complementary', { name: 'Words' })
  await panel.getByText('Novel words', { exact: true }).waitFor()
  await fits('desktop')
  const [paper, side] = await Promise.all([page.locator('.editor-paper').boundingBox(), panel.boundingBox()])
  assert.ok(paper.x + paper.width <= side.x, 'the panel covers the page')
  await screenshot('words-lists')

  // A selected word is looked up, replaced, and can be undone.
  await select(box, 'said')
  await button('Replace said with whispered').click()
  assert.match(await box.inputValue(), /^“Wait,” she whispered\./)
  await button('Replace whispered with replied').waitFor()
  await screenshot('words-said')
  await box.press('Control+z')
  assert.match(await box.inputValue(), /^“Wait,” she said\./)

  // Capitals and the space after a double-clicked word are kept.
  await select(box, 'The ')
  await label('Search words').fill('misty')
  await button('Replace The with misty').click()
  assert.match(await box.inputValue(), /Misty tide came in/)
  await box.press('Control+z')

  // With nothing selected, the word goes in at the cursor with its own space.
  await box.evaluate((el) => el.setSelectionRange(el.value.length - 1, el.value.length - 1))
  await box.press('Shift')
  await label('Search words').fill('misty')
  await button('Insert misty').click()
  assert.match(await box.inputValue(), /stayed misty\.$/)
  await box.press('Control+z')

  // A long selection is never swapped for one word.
  const before = await box.inputValue()
  await box.press('Control+a')
  await label('Search words').fill('misty')
  await button('Insert misty').click()
  assert.equal(await box.inputValue(), before + ' misty')
  await box.press('Control+z')
  assert.equal(await box.inputValue(), before)

  await button('Sentences').click()
  await panel.getByText('Ending a scene', { exact: true }).waitFor()
  await screenshot('words-sentences')
  // A pattern goes in with its first blank selected, ready for a word from the lists.
  const whole = await box.inputValue()
  await box.press('Control+End')
  await button('Insert The scent of ___ and ___ hung over ___.').click()
  assert.equal(await box.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)), '___')
  await button('Find').click()
  await label('Search words').fill('woodsmoke')
  await screenshot('words-pattern')
  await button('Replace ___ with woodsmoke').click()
  assert.equal(await box.inputValue(), whole + ' The scent of woodsmoke and ___ hung over ___.')
  // Chrome keeps one undo list for the page, so the search text is undone in between.
  for (let i = 0; i < 3; i++) await box.press('Control+z')
  assert.equal(await box.inputValue(), whole)
  await button('Check').click()
  await box.evaluate((el) => { el.scrollTop = 0 })
  await page.evaluate(() => scrollTo(0, 0))
  await button('Show could of').click()
  assert.equal(await box.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)), 'could of')
  assert.ok(
    await box.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 80 || el.scrollHeight <= el.clientHeight),
    'the mistake is not scrolled into view',
  )
  await screenshot('words-check')
  await button('Fix could of').click()
  assert.match(await box.inputValue(), /He could have stayed\.$/)
  await page.getByText('Saved', { exact: true }).waitFor()
  await button('Check').press('Escape')
  assert.equal(await panel.count(), 0)
  assert.equal(await button('Words').evaluate((el) => el === document.activeElement), true)

  // In scenes the panel reads and changes the open scene only.
  await page.goto(base + '/novel/' + id + '/chapter/' + scenic.id + '/editor?scene=' + parts[1].id)
  const second = label('Manuscript of Two')
  await second.waitFor()
  await button('Words').click()
  await panel.waitFor()
  assert.equal(await label('Scene details').count(), 0)
  await select(second, 'very')
  await button('Replace very with ancient').click()
  assert.equal(await second.inputValue(), 'The road was ancient long.')
  assert.equal(await label('Manuscript of One').inputValue(), 'The hill was quiet.')
  await button('Close words').click()
  await label('Scene details').waitFor()

  // Any word: its meaning, its base form and words related to it.
  await button('Words').click()
  await label('Search words').fill('trudging')
  await panel.getByText('“trudging” is a form of “trudge”.', { exact: false }).waitFor()
  await label('Search words').fill('walk')
  await button('stride').first().click()
  assert.equal(await label('Search words').inputValue(), 'stride')
  await button('Keep stride in My words').first().click()
  await panel.locator('[aria-label="Keep stride in My words"][aria-pressed=true]').first().waitFor()
  await screenshot('words-dictionary')

  // A made-up word gets a meaning of the writer's own.
  await label('Search words').fill('Eldertree')
  await button('Write its meaning in My words').click()
  await label('Meaning or note, in any language').fill('Karaang kahoy sa lasang')
  await button('Save word').click()
  await button('Remove Eldertree').waitFor()
  await button('Remove Eldertree').click()
  await panel.getByText('“Eldertree” was removed.', { exact: false }).waitFor()
  await button('Undo').click()
  await button('Edit Eldertree').click()
  // The label wraps the box, so its text now holds the old meaning too.
  await page.getByLabel('Meaning or note, in any language').fill('Karaan nga kahoy')
  await button('Save word').click()
  await panel.getByText('Karaan nga kahoy', { exact: true }).waitFor()

  // Harder words are picked from a pasted page, and stay after looking one up.
  await panel.getByText('Learn from a text', { exact: true }).click()
  await label('Paste a page you admire').fill(
    'Woodsmoke drifted over the ferry. Old Odile sharpened her rapier on a rough-hewn bench, and the strident gulls kept away from Odile.',
  )
  await button('Find words to learn').click()
  const lessons = panel.getByRole('region', { name: 'Words to learn' })
  await lessons.waitFor()
  const learned = await lessons.locator('strong').allTextContents()
  for (const word of ['woodsmoke', 'rapier', 'rough-hewn', 'strident']) assert.ok(learned.includes(word), word + ': ' + learned)
  for (const word of ['old', 'odile', 'the']) assert.ok(!learned.includes(word), word)
  await screenshot('words-lessons')
  await lessons.getByRole('button', { name: 'strident', exact: true }).click()
  await panel.getByText('Dictionary', { exact: true }).waitFor()
  await button('My words').click()
  assert.equal(await lessons.locator('strong').count(), learned.length)
  await button('Keep strident in My words').click()
  await button('Remove strident').waitFor()

  // The list belongs to the account, so another chapter has it too.
  await page.goto(base + '/novel/' + id + '/chapter/' + plain.id + '/editor')
  await button('Words').click()
  await button('My words').click()
  await button('Remove strident').waitFor()
  assert.deepEqual(await panel.getByRole('button', { name: /^Remove / }).evaluateAll((all) => all.map((b) => b.ariaLabel)),
    ['Remove strident', 'Remove Eldertree', 'Remove stride'])
  await screenshot('words-mine')
  await page.goto(base + '/novel/' + id + '/chapter/' + scenic.id + '/editor?scene=' + parts[1].id)
  await button('Words').click()
  for (const width of [800, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await label('Search words').fill('Nervous')
    await panel.getByText('stammered', { exact: true }).waitFor()
    await fits(String(width))
    await screenshot('words-' + width)
  }
  // On a phone the line must land above the panel. The box ends at its last line.
  await page.setViewportSize({ width: 390, height: 800 })
  await second.fill('The road went on.\n\n'.repeat(40) + 'He could of stayed.')
  await page.evaluate(() => scrollTo(0, 0))
  await button('Check').click()
  await button('Show could of').click()
  await page.waitForTimeout(300)
  await screenshot('words-phone-show')
  const [end, sheet] = await Promise.all([second.boundingBox(), panel.boundingBox()])
  assert.ok(end.y + end.height > 0 && end.y + end.height <= sheet.y + 10, 'the panel hides the mistake')
  assert.deepEqual(errors, [])
  console.log('Passed word lookup, replace, undo, insert, sentences, check, dictionary, saved words, pasted text, scenes and mobile layout.')
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
