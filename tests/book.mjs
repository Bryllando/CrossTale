import assert from 'node:assert/strict'

// Public pages only. The main browser test covers creating a real local
// account and signing back in with the disposable test database.
export async function checkBook(page, base) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const shot = (name) => page.screenshot({ path: '.qa/book-' + name + '.png' })
  const seekOpening = (tab, progress) =>
    tab
      .locator('.book-jacket[data-ready]')
      .evaluate(async (jacket, progress) => {
        const { duration, delay } = jacket.getAnimations()[0].effect.getTiming()
        const parts = document.querySelectorAll(
          '.book-cover, .book-pages, .book-jacket, .opening-stack',
        )
        for (const part of parts) {
          for (const animation of part.getAnimations()) {
            if (
              delay + duration * progress >=
              animation.effect.getComputedTiming().endTime
            ) {
              animation.finish()
              continue
            }
            animation.pause()
            animation.currentTime = delay + duration * progress
          }
        }
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        )
      }, progress)
  const resumeOpening = (tab) =>
    tab.evaluate(() => {
      for (const animation of document.getAnimations()) {
        if (animation.playState === 'paused') animation.play()
      }
    })
  const checkOpening = async (tab, compact = false) => {
    await seekOpening(tab, 0.55)
    const sample = await tab.evaluate(() => {
      const stack = document.querySelector('.opening-stack')
      const spine = stack.getBoundingClientRect().left
      const pages = Array.from(stack.querySelectorAll('.paper-surface'), (p) =>
        p.getBoundingClientRect(),
      )
      return {
        widths: pages.map((p) => Math.round(p.width)),
        acrossSpine: pages[0].left < spine && pages.at(-1).right > spine,
        inert: document.querySelector('.book-pages').inert,
        fits: document.documentElement.scrollWidth <= innerWidth,
      }
    })
    assert.equal(sample.widths.length, 4)
    assert.ok(new Set(sample.widths).size >= 3)
    assert.ok(sample.acrossSpine && sample.inert && sample.fits)
    await tab.screenshot({
      path: compact ? '.qa/book-opening-phone.png' : '.qa/book-opening.png',
    })
    await resumeOpening(tab)
  }
  const resize = (width, height) => page.setViewportSize({ width, height })
  const settled = async () => {
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.book-jacket, .turning').waitFor({ state: 'detached' })
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations === 1)
          .map((a) => a.finished.catch(() => {})),
      ),
    )
  }
  const fits = async () => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    const box = await page.locator('.book-cover').boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width)
  }

  await resize(1815, 900)
  await page.goto(base)
  const word = page.locator('.word-field span').first()
  await word.waitFor()
  await page.mouse.move(320, 365)
  await page.waitForFunction(
    () => !!document.querySelector('.word-field span').style.transform,
  )
  const position = () => word.evaluate((el) => el.style.transform)
  const a = await position()
  await page.mouse.move(1630, 320)
  await page.waitForFunction(
    (first) =>
      document.querySelector('.word-field span').style.transform !== first,
    a,
  )
  await page
    .locator('.hero-copy')
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await shot('hero')
  await page.locator('.landing-nav .brand').hover()
  assert.equal(await position(), '')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.mouse.move(400, 400)
  assert.equal(await position(), '')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await resize(1440, 900)
  await page.goto(base + '/novels')
  await page.waitForURL('**/signin')
  const cover = page.locator('.book-jacket[data-ready]')
  await cover.waitFor()
  assert.ok(await cover.locator('img').evaluate((img) => img.naturalWidth > 0))
  await seekOpening(page, 0)
  await shot('cover')
  await checkOpening(page)
  await settled()
  assert.equal(await page.locator('.opening-stack').count(), 0)
  assert.equal(await page.locator('.book-pages').getAttribute('inert'), null)
  await page.goto(base + '/studio')
  await cover.waitFor()
  await page.keyboard.press('Escape')
  await settled()
  const replay = page.getByRole('button', { name: 'Replay book opening' })
  await replay.click()
  const print = page.locator('.book-sheet')
  const printBoxes = () =>
    print.locator('h1, .plate img, .stamp, .contents').evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return [x, y, width, height]
      }),
    )
  await seekOpening(page, 0.84)
  assert.equal(await print.evaluate((el) => getComputedStyle(el).opacity), '1')
  const curled = await printBoxes()
  assert.equal(curled.length, 4)
  await shot('printed-leaf')
  await seekOpening(page, 0.999)
  const landing = await printBoxes()
  assert.ok(curled[0][2] < landing[0][2])
  await resumeOpening(page)
  await cover.waitFor({ state: 'detached' })
  const flat = (await printBoxes()).flat()
  const before = landing.flat()
  for (const [i, value] of flat.entries()) {
    assert.ok(Math.abs(value - before[i]) < 1, 'Print moved after landing')
  }
  assert.ok(
    await print.evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .every((a) => a.playState === 'finished'),
    ),
  )
  await replay.click()
  await cover.waitFor()
  await page.keyboard.press('Escape')
  await settled()
  await shot('welcome')
  await page.getByRole('button', { name: 'Sign In to CrosSTales' }).click()
  await page.waitForURL('**/signin')
  await settled()
  await shot('signin')
  const provider = page.locator('.provider')
  assert.equal(await provider.innerText(), 'Sign In with Google')
  if (await provider.getAttribute('href')) {
    assert.equal(await provider.getAttribute('href'), '/api/auth/google')
  } else {
    await provider.click()
    await page.getByRole('button', { name: 'Continue with email' }).click()
    await page.waitForFunction(() => document.activeElement.id === 'email')
  }
  const tabs = page.getByRole('navigation', { name: 'Account pages' })
  const join = tabs.getByRole('button', { name: 'Sign Up' })
  const leaf = page.locator('.turning')
  async function verifyTurn(direction) {
    const forward = direction === 'forward'
    const frames = await leaf.evaluate(async (el, forward) => {
      const flip = el.getAnimations().find((a) => a.id === 'turn-sheet')
      flip.pause()
      const duration = flip.effect.getTiming().duration
      const surface = el.querySelector('.paper-surface')
      const faces = Array.from(surface.querySelectorAll('path'))
      const seek = async (elapsed) => {
        flip.currentTime = elapsed
        await new Promise(requestAnimationFrame)
      }
      const revealed = document.querySelector(
        forward ? '.book-invite' : '.book-left .plate',
      )
      const samples = []
      for (const progress of [0.05, 0.4, 0.95]) {
        await seek(duration * progress)
        samples.push({
          opacity: getComputedStyle(el).opacity,
          faces: faces.map((face) => {
            const style = getComputedStyle(face)
            return [style.opacity, style.fillOpacity]
          }),
          height: surface.getBoundingClientRect().height,
          widths: faces.map((face) => face.getBoundingClientRect().width),
          shadow: getComputedStyle(surface).filter,
          visibility: getComputedStyle(revealed).visibility,
        })
      }
      // Check the uncovered side while the sheet is still in the air.
      const elapsed = duration * 0.55
      await seek(elapsed)
      for (const animation of el.parentElement.getAnimations({
        subtree: true,
      })) {
        if (animation !== flip && animation.playState === 'running')
          animation.currentTime = elapsed
      }
      const sheet = surface.getBoundingClientRect()
      const content = revealed.getBoundingClientRect()
      return {
        duration,
        samples,
        contentOpacity: Number(getComputedStyle(revealed).opacity),
        opaqueStops: Array.from(el.querySelectorAll('stop')).every(
          (stop) => getComputedStyle(stop).stopOpacity === '1',
        ),
        uncovered: forward
          ? sheet.right <= content.left
          : sheet.left >= content.right,
      }
    }, forward)
    assert.equal(frames.duration, 620)
    const [start, curl, end] = frames.samples
    assert.ok(start.widths[0] > 500 && end.widths[1] > 500)
    assert.ok(curl.widths.every((width) => width > 20))
    assert.ok(curl.height > Math.max(start.height, end.height) * 1.08)
    assert.notEqual(curl.shadow, start.shadow)
    assert.ok(frames.opaqueStops)
    assert.ok(frames.uncovered)
    assert.ok(frames.contentOpacity > 0.95)
    for (const frame of frames.samples) {
      assert.equal(frame.opacity, '1')
      assert.deepEqual(frame.faces, [
        ['1', '1'],
        ['1', '1'],
      ])
      assert.equal(frame.visibility, 'visible')
    }
    // Turning either way uncovers the same pair of pages underneath.
    assert.equal(
      await page.locator('.book-cover').getAttribute('data-turn'),
      direction,
    )
    assert.equal(await page.locator('.plate-image').count(), 1)
    assert.equal(await page.locator('.book-left .folio').textContent(), '2')
    assert.equal(
      await page.locator('.book-invite h2').textContent(),
      'Create Account',
    )
    assert.equal(await page.locator('#confirm').count(), 1)
    assert.equal(await page.locator('.stamp').count(), 0)
    assert.equal(await page.locator('form').count(), 1)
    await shot(forward ? 'turn' : 'turn-back')
    await leaf.evaluate((el) => el.getAnimations()[0].play())
    await settled()
  }
  await join.click()
  await verifyTurn('forward')
  await fits()
  assert.equal(await page.locator('form').count(), 1)
  assert.equal(await page.locator('.stamp').count(), 1)
  assert.equal(await provider.innerText(), 'Sign Up with Google')
  assert.deepEqual(
    await page.locator('.stamp').evaluate((el) => {
      const { delay, duration } = el.getAnimations()[0].effect.getTiming()
      return [delay, duration]
    }),
    [260, 520],
  )
  assert.equal(await page.locator('.book-left .folio').textContent(), '4')
  await shot('signup')
  await page.getByRole('button', { name: 'Show password', exact: true }).click()
  assert.equal(await page.locator('#password').getAttribute('type'), 'text')
  assert.equal(await page.locator('#confirm').getAttribute('type'), 'password')
  await page.getByRole('button', { name: 'Show password confirmation' }).click()
  await page.getByRole('button', { name: 'Hide password', exact: true }).click()
  assert.equal(await page.locator('#confirm').getAttribute('type'), 'text')
  assert.equal(await page.locator('#password').getAttribute('type'), 'password')
  await page.goBack()
  await verifyTurn('back')
  assert.equal(await page.locator('.book-invite h2').textContent(), 'Sign In')
  assert.equal(await page.locator('#confirm').count(), 0)
  assert.equal(await page.locator('#password').getAttribute('type'), 'password')
  await page.getByRole('button', { name: /Forgot password/i }).click()
  await page.getByRole('button', { name: 'Back to Sign In' }).click()
  await settled()
  // Reverse a turn before the ink lands. A stale animation must never
  // clear the next page or leave a second form in the document.
  await join.click()
  await tabs.getByRole('button', { name: 'Sign In' }).click()
  await settled()
  assert.equal(await page.locator('.book-sheet').count(), 1)
  assert.equal(await page.locator('form').count(), 1)
  assert.equal(await page.locator('.stamp').count(), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await join.click()
  assert.equal(await leaf.count(), 0)
  assert.equal(
    await page.locator('.stamp').evaluate((el) => el.getAnimations().length),
    0,
  )
  for (const width of [1280, 1024, 768, 390, 320]) {
    await resize(width, width >= 1024 ? 720 : 844)
    await fits()
    if (width === 390 || width === 1024) await shot('signup-' + width)
  }
  await page.locator('.switch-copy button').click()
  await page.waitForURL('**/signin')
  await fits()
  // A new browser profile gets the compact journal. Exercise the Google
  // branch without making a request to the OAuth endpoint.
  const phone = await page.context().browser().newPage()
  try {
    await phone.setViewportSize({ width: 390, height: 844 })
    await phone.emulateMedia({ reducedMotion: 'no-preference' })
    await phone.route('**/api/auth/options', (route) =>
      route.fulfill({
        json: { google: true, emailReset: false },
      }),
    )
    await phone.goto(base + '/signup')
    const art = phone.locator('.book-jacket[data-ready] img')
    await art.waitFor()
    assert.match(
      await art.evaluate((img) => img.currentSrc),
      /traveller-journal\.svg$/,
    )
    await checkOpening(phone, true)
    await phone.getByRole('button', { name: 'Open the journal now' }).click()
    await phone.getByRole('link', { name: 'Sign Up with Google' }).waitFor()
    await phone.locator('.switch-copy button').click()
    const google = phone.getByRole('link', { name: 'Sign In with Google' })
    assert.equal(await google.getAttribute('href'), '/api/auth/google')
    assert.equal(await phone.locator('.book-jacket').count(), 0)
  } finally {
    await phone.close()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Passed book, tabs, stamp timing, password toggles, history, recovery, mobile, pointer and reduced motion.',
  )
}
