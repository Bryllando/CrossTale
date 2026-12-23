import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-intro-'))
const output = '.qa/intro/frames'
await mkdir(output, { recursive: true })
const server = spawn(
  resolve(process.env.CARGO_TARGET_DIR || 'server/target',
    'debug/crosstales' + (process.platform === 'win32' ? '.exe' : '')),
  [],
  {
    env: { ...process.env, CROSSTALES_ADDR: '127.0.0.1:0', CROSSTALES_DB: join(scratch, 'intro.sqlite3') },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const stopped = once(server, 'exit')
let browser
try {
  const [line] = await Promise.race([
    once(server.stdout, 'data'),
    stopped.then(() => { throw new Error('The test server stopped during startup') }),
  ])
  const baseURL = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(process.env.CHROME_PATH ?
    { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  const context = await browser.newContext({ baseURL, viewport: { width: 1899, height: 883 } })
  async function post(path, data) {
    const res = await context.request.post('/api/' + path, { data, headers: { 'X-CrosSTales': '1' } })
    assert.ok(res.ok(), await res.text())
  }
  const credentials = { name: 'Iris', email: randomUUID() + '@example.test', password: randomUUID() }
  await post('signup', credentials)
  await post('onboarding', {
    name: 'Iris', experience: 'Student', focus: 'Organization',
    answers: { writer: 'Student', method: 'Plotter', stages: ['Writing'], genres: ['Mystery'], needs: ['Organization'], discovery: '' },
    document: {
      title: 'Tidal Channels', genre: 'Mystery', synopsis: '',
      chapters: [{ id: randomUUID(), title: 'The beacon', volume: '', status: 'Pending', history: [], body: '' }],
      characters: [], links: [], notes: [], pins: [],
      design: { author: 'Iris', dedication: '', theme: 'Classic' },
    },
  })

  const errors = []
  context.on('weberror', error => errors.push(error.error().message))
  context.setDefaultTimeout(15000)
  const page = await context.newPage()
  const cover = page.locator('#studio-cover')
  const art = cover.locator('img')
  const inert = () => page.locator('#root').evaluate(el => el.inert)
  const shot = name => page.screenshot({ path: output + '/' + name + '.png' })
  const ready = async selector => {
    await page.locator(selector).first().waitFor()
    await cover.waitFor({ state: 'hidden' })
    assert.equal(await inert(), false)
  }
  const button = name => page.getByRole('button', { name, exact: true })
  const signOut = async () => {
    await button('Open profile menu').click()
    await button('Sign out').click()
  }
  async function hold(pattern) {
    let release
    const gate = new Promise(done => { release = done })
    await page.route(pattern, async route => { await gate; await route.continue() }, { times: 1 })
    return release
  }
  const unexpectedArt = []
  page.on('request', request => {
    if (/CrosSTales-Intro|traveller-journal/.test(request.url())) unexpectedArt.push(request.url())
  })
  // A valid cookie must be resolved before any public form or jacket mounts.
  const session = await hold('**/api/session')
  await page.goto('/signin', {waitUntil:'commit'})
  await cover.locator('[role=status]').waitFor()
  assert.equal(await page.locator('.book-stage, .skip-intro').count(), 0)
  assert.equal(await inert(), true)
  session()
  await ready('.library-card')
  assert.equal(new URL(page.url()).pathname, '/novels')
  await page.goto('/studio')
  await ready('.library-card')
  await page.goto('/signup')
  await ready('.library-card')
  const desk = await hold('**/api/home?desk=1')
  await page.goto('/home', {waitUntil:'commit'})
  await page.locator('#studio-cover[data-phase="desk"]:visible').waitFor()
  assert.equal(await cover.locator('button').count(), 0)
  assert.equal(await art.getAttribute('src'), '/brand/CrosSTales-Loop.svg')
  assert.equal(await inert(), true)
  desk()
  await ready('.desk-hero')
  await page.reload()
  await ready('.desk-hero')
  assert.deepEqual(unexpectedArt, [])
  console.log('PASS  Restored session, no login flash, slow data, refresh and no splash')

  // A failed sign-out must keep the workspace visible.
  let failed
  const notice = new Promise(done => { failed = done })
  page.once('dialog', async d => { await d.accept(); failed() })
  await page.route('**/api/signout', route => route.fulfill({ status:503, json:{error:'Try again'} }), {times:1})
  await signOut()
  await notice
  assert.equal(await page.locator('.book-stage').count(), 0)
  await ready('.desk-hero')
  const signout = await hold('**/api/signout')
  await signOut()
  assert.equal(await page.locator('.book-stage').count(), 0)
  signout()
  const journal = page.locator('.book-jacket[data-ready]')
  const closing = page.locator('.book-cover[data-closing]')
  const closed = page.locator('.book-cover[data-closed]')
  const form = '.book-pages:not([inert]) .auth-fields'
  const seekClose = async (amount) => {
    await closing.locator('.book-jacket').evaluate(async (el, amount) => {
      const { delay, duration } = el.getAnimations()[0].effect.getTiming()
      for (const node of document.querySelectorAll('.book-cover, .book-pages, .book-jacket')) {
        for (const animation of node.getAnimations()) {
          animation.pause()
          animation.currentTime = delay + duration * amount
        }
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, amount)
  }
  const finishClose = () => closing.evaluate(el => {
    for (const node of [el, ...el.querySelectorAll('.book-pages, .book-jacket')]) {
      for (const animation of node.getAnimations()) animation.finish()
    }
  })
  const checkFrame = async (name, direction) => {
    await page.waitForFunction(direction => {
      if (document.documentElement.dataset.journey !== direction) return false
      const zoom = document.getAnimations().filter(a =>
        ['return-to-paper', 'reveal-binding'].includes(a.animationName))
      if (zoom.length !== 2) return false
      for (const animation of zoom) {
        animation.pause()
        animation.currentTime = animation.effect.getTiming().duration *
          (direction === 'exit' ? 0.7 : 0.3)
      }
      return true
    }, direction)
    if (direction === 'exit') await seekClose(0)
    const frame = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement, '::view-transition-image-pair(root)')
      const workspace = document.getAnimations().find(a => a.animationName === 'return-to-paper')
      return {
        width: parseFloat(style.width), height: parseFloat(style.height),
        overflow: style.overflow, layer: workspace.effect.pseudoElement,
        fit: getComputedStyle(document.documentElement, workspace.effect.pseudoElement).objectFit,
        reverse: workspace.effect.getTiming().direction === 'reverse',
        expected: parseFloat(document.documentElement.style.getPropertyValue('--spread-width')),
      }
    })
    assert.ok(Math.abs(frame.width - frame.expected) < 2, JSON.stringify(frame))
    assert.equal(frame.overflow, 'hidden')
    assert.equal(frame.fit, page.viewportSize().width > 1024 ? 'contain' : 'cover')
    assert.equal(frame.reverse, direction === 'enter')
    assert.equal(frame.layer, direction === 'exit' ? '::view-transition-old(root)' : '::view-transition-new(root)')
    await shot(name)
    await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        if (['return-to-paper', 'reveal-binding'].includes(a.animationName)) a.finish()
      }
    })
  }
  const checkPullback = async name => {
    await page.waitForURL('**/signin')
    await checkFrame(name, 'exit')
  }
  await checkPullback('zoom-out')
  assert.equal(await page.locator('.desk-hero, .signed-out').count(), 0)
  assert.equal((await context.request.get('/api/session')).status(), 401)
  assert.equal(await page.locator('.auth-fields').isVisible(), false)
  await seekClose(0.57)
  await shot('closing')
  assert.equal(await page.locator('.opening-leaf').count(), 4)
  await finishClose()
  await closed.waitFor()
  // Capture and observe concurrently. PNG encoding can outlast the whole opening.
  const [, direction] = await Promise.all([
    shot('signed-out'),
    journal.evaluate(el => el.getAnimations()[0].effect.getTiming().direction),
  ])
  assert.equal(direction, 'normal')
  await ready(form)
  assert.equal(await page.locator('.book-tabs button').count(), 2)
  assert.equal(await page.locator('.book-jacket').count(), 0)
  assert.equal(await page.locator('.book-invite h2').innerText(), 'Sign In')
  await shot('reopened')
  const submitLogin = async () => {
    await page.getByLabel('Email Address').fill(credentials.email)
    await page.locator('input[name=password]').fill(credentials.password)
    await page.locator('form').getByRole('button', {name:'Sign In',exact:true}).click()
  }
  await page.route('**/api/signin', route =>
    route.fulfill({status:401, json:{error:'Try again'}}), {times:1})
  await submitLogin()
  await page.locator('.auth-fields [role=alert]').waitFor()
  assert.equal(await page.locator('html[data-journey]').count(), 0)
  const signIn = async (preview) => {
    const release = preview === 'zoom-in' ? await hold('**/api/novels') : null
    await submitLogin()
    if (release) {
      await page.locator('html[data-journey="loading"] #studio-cover[data-phase="library"]').waitFor()
      assert.equal(await inert(), true)
      await shot('waiting-for-library')
      release()
    }
    if (preview) await checkFrame(preview, 'enter')
    await ready('.library-card')
    await page.waitForFunction(() => !document.documentElement.dataset.journey)
  }
  await signIn('zoom-in')
  console.log('PASS  Failed and confirmed logout, workspace zoom, closing, automatic reopening and sign-in zoom')

  await page.setViewportSize({width:375,height:740})
  await signOut()
  await checkPullback('zoom-out-mobile')
  await seekClose(0.35)
  await shot('closing-mobile')
  await finishClose()
  await closed.waitFor()
  await shot('closed-mobile')
  await ready(form)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await signIn('zoom-in-mobile')

  // Exercise the real animation clocks and the fallback without view transitions.
  await page.evaluate(() => { document.startViewTransition = undefined })
  await signOut()
  await closing.waitFor()
  await closed.waitFor()
  await journal.waitFor()
  await ready(form)
  await signIn()
  await page.emulateMedia({reducedMotion:'reduce'})
  await signOut()
  await ready(form)
  assert.equal(await page.locator('.book-jacket').count(), 0)
  await shot('signed-out-mobile')
  await button('Sign Up').click()
  await ready('.auth-fields #confirm')
  assert.equal(await page.locator('.book-jacket').count(), 0)
  console.log('PASS  Compact logout and reduced motion')

  // Every fresh entry opens the cover. Tabs only turn a page.
  const guest = await browser.newContext({baseURL})
  guest.on('weberror', error => errors.push(error.error().message))
  const first = await guest.newPage()
  for (const path of ['/studio', '/signin', '/signup']) {
    await first.goto(path)
    await first.locator('.book-jacket[data-ready]').waitFor()
    await first.keyboard.press('Escape')
    await first.locator('.book-jacket').waitFor({state:'detached'})
  }
  await first.locator('.switch-copy button').click()
  await first.waitForURL('**/signin')
  assert.equal(await first.locator('.book-jacket').count(), 0)
  await first.locator(form).waitFor()
  await first.reload()
  await first.locator('.book-jacket[data-ready]').waitFor()
  await first.locator('.jacket-skip').click()
  await first.getByRole('button',{name:'Replay book opening'}).click()
  await first.locator('.book-jacket[data-ready]').waitFor()
  await guest.close()
  assert.deepEqual(errors, [])
  console.log('PASS  Guest entry, tabs, refresh, click, Escape and ribbon replay')
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch, { recursive: true, force: true })
}
