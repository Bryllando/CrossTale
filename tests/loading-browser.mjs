import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'

const scratch = await mkdtemp(join(tmpdir(), 'crosstales-loading-'))
const output = process.env.CROSSTALES_QA_FRAMES || '.qa/parity/frames'
await mkdir(output, { recursive: true })
const server = spawn(resolve(process.env.CARGO_TARGET_DIR || 'server/target',
  'debug/crosstales' + (process.platform === 'win32' ? '.exe' : '')), [], {
  env: {...process.env, CROSSTALES_ADDR:'127.0.0.1:0', CROSSTALES_DB:join(scratch,'test.sqlite3')},
  windowsHide:true, stdio:['ignore','pipe','inherit'],
})
const stopped = once(server,'exit')
let browser, page
try {
  const [line] = await Promise.race([
    once(server.stdout,'data'),
    stopped.then(() => { throw new Error('The test server stopped during startup') })
  ])
  const base = String(line).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  browser = await chromium.launch(process.env.CHROME_PATH ?
    {executablePath:process.env.CHROME_PATH} : {channel:'chrome'})
  const context = await browser.newContext({ viewport:{width:1440,height:900} })
  const request = async (path, data) => {
    const response = await context.request.fetch(base+'/api/'+path, {
      method: data ? 'POST' : 'GET', headers:{'X-CrosSTales':'1'}, data,
    })
    assert.ok(response.ok(), await response.text())
    return response.json()
  }
  page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(15000)
  const btn = name => page.getByRole('button',{name,exact:true})
  const click = name => btn(name).click()
  const screen = async name => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({path:output+'/'+name+'.png'})
  }
  const ready = async selector => {
    await page.locator(selector).first().waitFor()
    await page.locator('#studio-cover').waitFor({state:'hidden'})
    assert.equal(await page.locator('#root').getAttribute('inert'),null)
  }
  const covered = async phase => {
    await page.locator('#studio-cover[data-phase="'+phase+'"]:visible').waitFor()
    assert.equal(await page.locator('#studio-cover:visible').count(),1)
    assert.equal(await page.locator('#root').evaluate(el=>el.inert), true)
  }
  // Hold the response explicitly. Capture timing is independent of CPU speed.
  async function hold(pattern) {
    let release
    const gate = new Promise(done=>{release=done})
    await page.route(pattern,async route=>{
      await gate
      await route.continue().catch(()=>{})
    },{times:1})
    return release
  }
  await page.goto(base+'/home')
  await page.waitForURL('**/signin')
  await ready('input[type=password]')
  await screen('01-signin')
  const email = randomUUID()+'@example.test', password = randomUUID()
  await request('signup',{email,password,name:'Iris'})
  const chapter = {id:randomUUID(),title:'A distant light',volume:'',status:'Pending',history:[],body:''}
  const documentData = {
    title:'The Lighthouse Letters',genre:'Mystery',synopsis:'The lamp has been dark for a century. Tonight, it answers.',
    chapters:[chapter], characters:[], notes:[], links:[],
    pins:[{id:randomUUID(),text:'An old promise',color:'Sage',x:40,y:40}],
    design:{author:'Iris',dedication:'',theme:'Classic'},
  }
  const {id} = await request('onboarding',{name:'Iris',experience:'Student',focus:'Organization',document:documentData,
    answers:{writer:'Student',method:'Plotter',stages:['Writing'],genres:['Mystery'],needs:['Organization'],discovery:''}})
  const editor = '/novel/'+id+'/chapter/'+chapter.id+'/editor'
  const editorBody = page.getByLabel('Chapter manuscript')
  const apiNovel = '**/api/novels/'+id
  const apiDesk = '**/api/home?desk=1'
  await page.goto(base+editor)
  await ready('.manuscript')
  const draft = 'The lantern on the western shore blinked twice. Iris held her breath until the reply came from the fog.'
  await editorBody.fill(draft)
  await page.getByText('Saved',{exact:true}).waitFor()
  const bundle = await hold('**/assets/index-*.js')
  const profile = await hold('**/api/session')
  const desk = await hold(apiDesk)
  await page.goto(base+'/home',{waitUntil:'commit'})
  await page.locator('#studio-cover:visible').waitFor()
  assert.equal(await page.locator('#studio-cover [role=status]').innerText(),'LOADING...')
  assert.equal(await page.locator('#root').evaluate(el=>el.inert),true)
  await page.waitForTimeout(450)
  await screen('01b-boot')
  bundle()
  await covered('profile')
  await screen('02-profile')
  profile()
  await covered('desk')
  await page.getByText('Loading your desk...', {exact:true}).waitFor()
  // The drawn word must match the spoken status and never need the busy main thread.
  assert.deepEqual(await page.locator('.cover-ink').evaluate(el=>({
    text:[...el.children].map(i=>i.dataset.c).join('')+el.dataset.tail,
    moves:[...new Set(el.getAnimations({subtree:true}).flatMap(a=>a.effect.getKeyframes().flatMap(Object.keys)))]
      .filter(k=>!['offset','computedOffset','easing','composite'].includes(k)).sort(),
  })),{text:'Loading your desk...',moves:['opacity','transform']})
  await screen('03-desk-wait')
  desk()
  await ready('.desk-hero')
  assert.ok(await page.locator('main').evaluate(el=>el === document.activeElement))
  await screen('04-home')
  const start = await page.evaluate(()=>performance.timeOrigin)
  const fastBooks = await request('novels')
  await page.route('**/api/novels', route=>route.fulfill({json:fastBooks}), {times:1})
  await page.evaluate(()=>{
    window.shown = 0
    const cover = document.getElementById('studio-cover')
    const observer = new MutationObserver(() => { if (!cover.hidden) window.shown++ })
    observer.observe(cover,{attributeFilter:['hidden']})
    window.endWatch = ()=>observer.disconnect()
  })
  await click('Library')
  await ready('.library-page')
  await btn(documentData.title).waitFor()
  assert.equal(await page.evaluate(()=>performance.timeOrigin),start)
  assert.equal(await page.evaluate(()=>{ window.endWatch(); return window.shown }),0)
  await page.goBack()
  await ready('.desk-hero')
  assert.equal(await page.evaluate(()=>performance.timeOrigin),start)
  await page.getByRole('button',{name:/Getting started/}).click()
  await page.getByRole('button',{name:/Your first wins/}).click()
  await page.locator('.desk-challenge summary').click()
  await screen('04c-compact')
  console.log('PASS   Sign-in guard, profile and dashboard hand-off')
  await click('Customize')
  await screen('04b-customize')
  await click('Add widgets')
  const gallery = page.getByRole('dialog')
  assert.equal(await gallery.locator('.widget-choices button').count(),18)
  await screen('05-widget-library')
  await click('Utilities')
  assert.equal(await gallery.locator('.widget-choices button').count(),3)
  await page.getByLabel('Search widgets').fill('focus timer')
  await click('Add Focus timer')
  await click('Continue')
  await click('Cancel')
  assert.equal(await page.getByRole('heading',{name:'Focus timer'}).count(),0)
  await click('Customize')
  await click('Move Writing streak up')
  await page.getByLabel('Accent for Writing streak').selectOption('Ocean')
  await page.getByLabel('Size of Writing streak').selectOption('2')
  await click('Ink & wax')
  await page.getByText('Preview only.',{exact:false}).waitFor()
  await click('Clean cards')
  await click('Add widgets')
  await click('Add Focus timer')
  await click('Continue')
  await click('Done')
  await btn('Customize').waitFor()
  await page.reload()
  await ready('.desk-hero')
  const settings = (await request('home?desk=1')).desk
  assert.equal(settings.widgets[0].name,'Writing streak')
  assert.equal(settings.widgets[0].accent,'Ocean')
  assert.equal(settings.widgets[0].size,2)
  assert.equal(settings.widgets.length,5)
  assert.equal(settings.style,'Clean cards')
  await click('Customize')
  await click('Restore defaults')
  await click('Done')
  await btn('Customize').waitFor()
  console.log('PASS   Gallery, cancel, add, order, resize, accents, styles and defaults')
  const novel = await hold(apiNovel)
  await page.getByRole('link',{name:'Continue writing',exact:true}).click()
  await covered('studio')
  await page.waitForTimeout(440)
  await screen('06-editor-wait')
  novel()
  await ready('.manuscript')
  assert.equal(await editorBody.inputValue(),draft)
  await screen('07-editor')
  await click('All chapters')
  await ready('.chapter-card')
  await page.waitForTimeout(550)
  await screen('08-chapters')
  const library = await hold('**/api/novels')
  await click('Library')
  await covered('library')
  await page.waitForTimeout(420)
  await screen('08b-library-wait')
  library()
  await ready('.library-page')
  await btn(documentData.title).waitFor()
  await screen('09-novels')
  await click(documentData.title)
  await ready('.chapter-card')
  const toolStart = await page.evaluate(()=>performance.timeOrigin)
  await click('Moodboard')
  const board = page.getByRole('link',{name:'Moodboard',exact:true})
  await board.waitFor()
  assert.equal(await page.evaluate(()=>performance.timeOrigin),toolStart)
  await page.waitForTimeout(580)
  await screen('10-gallery')
  const canvas = await hold('**/assets/Canvas-*.js')
  await board.click()
  await covered('canvas')
  await page.waitForTimeout(450)
  await screen('11-canvas-wait')
  canvas()
  await ready('.mb-canvas')
  await screen('12-canvas')
  await page.getByTitle('Back to moodboards').click()
  await board.waitFor()
  await page.goForward()
  await ready('.mb-canvas')
  await page.reload()
  await ready('.mb-canvas')
  await page.goBack()
  await board.waitFor()
  const wins = page.waitForResponse(apiDesk)
  await page.goto(base + '/novels')
  await btn(documentData.title).waitFor()
  await wins
  const holdDesk = await hold(apiDesk)
  await click('Home')
  await covered('desk')
  await page.goBack()
  await btn(documentData.title).waitFor()
  await ready('.library-page')
  holdDesk()
  assert.equal(await page.locator('.desk-hero').count(),0)
  console.log('PASS   Resume, chapter catalogue, library and board history')
  await page.route(apiDesk,route=>route.fulfill({status:503,json:{error:'Test service unavailable'}}),{times:1})
  await page.goto(base+'/home')
  await ready('[role=alert]')
  await screen('13-retry')
  await click('Retry')
  await ready('.desk-hero')
  await page.route(apiNovel,route=>route.fulfill({status:503,json:{error:'Test service unavailable'}}),{times:1})
  await page.goto(base+editor)
  await ready('[role=alert]')
  await click('Try again')
  await ready('.manuscript')
  assert.equal(await editorBody.inputValue(),draft)
  const chunk = '**/assets/Moodboard-*.js'
  // The browser may retry a failed module preload when import() runs.
  await page.route(chunk, route=>route.fulfill({status:503,body:''}))
  await page.goto(base+'/novel/'+id+'/moodboard')
  await ready('main[role=alert]')
  await page.unroute(chunk)
  await screen('14-import-retry')
  await click('Try again')
  await board.waitFor()
  await ready('.board-gallery')
  await page.goto(base+'/novel/not-a-route')
  await ready('main.load-page')
  await page.getByRole('heading',{name:'Page not found'}).waitFor()
  const entry = '**/assets/index-*.js'
  await page.route(entry, route=>route.fulfill({status:503,body:''}))
  await page.goto(base+'/home')
  await covered('error')
  await screen('15-entry-failure')
  await page.unroute(entry)
  assert.ok((await page.locator('#studio-cover [role=status]').boundingBox()).width > 100)
  await page.getByRole('link',{name:'Reload and try again'}).click()
  await ready('.desk-hero')
  const interrupt = await hold(apiNovel)
  await page.goto(base+editor)
  await covered('studio')
  await page.goto(base+'/novels')
  await ready('.library-page')
  interrupt()
  await btn(documentData.title).waitFor()
  assert.equal(await page.locator('.manuscript').count(),0)
  await page.emulateMedia({reducedMotion:'reduce'})
  const delay = await hold('**/api/session')
  await page.goto(base+'/home')
  await covered('profile')
  assert.equal(await page.locator('#studio-cover').evaluate(el=>el.getAnimations({subtree:true}).length),0)
  delay()
  await ready('.desk-hero')
  await page.setViewportSize({width:1536,height:704})
  await screen('home-1536')
  for(const width of [390,320]){
    await page.setViewportSize({width,height:844})
    const unfreeze = await hold(apiNovel)
    await page.goto(base+editor)
    await covered('studio')
    await screen('loading-'+width)
    unfreeze()
    await ready('.manuscript')
    for(const [label,path,selector] of [
      ['home','/home','.desk-hero'],['editor',editor,'.manuscript'],
      ['chapters','/novel/'+id+'/chapters','.chapter-card'],['library','/novels','.library-page'],
    ]){
      await page.goto(base+path)
      await ready(selector)
      if(label==='library')await btn(documentData.title).waitFor()
      await screen(label+'-'+width)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,label+' overflow '+width)
    }
  }
  console.log('PASS   Failed load, retry, interrupted load, reduced motion, 390 and 320 px')
  await context.clearCookies()
  await page.goto(base+editor)
  await page.waitForURL('**/signin')
  await ready('input[type=password]')
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('crosstales:after-signin')),editor)
  await page.getByLabel('Email Address').fill(email)
  await page.locator('input[name=password]').fill(password)
  await page.locator('form').getByRole('button',{name:'Sign In',exact:true}).click()
  await ready('.manuscript')
  assert.equal(await editorBody.inputValue(), draft)
  assert.equal(new URL(page.url()).pathname,editor)
  console.log('PASS   Expired session, saved return path and editor resume after sign-in')
  await page.setViewportSize({width:1440,height:900})
  await page.getByLabel('Editor font').selectOption('Serif')
  await page.getByLabel('Text size').selectOption('20')
  await page.reload()
  await ready('.manuscript')
  assert.equal(await page.getByLabel('Editor font').inputValue(),'Serif')
  assert.equal(await editorBody.evaluate(el=>getComputedStyle(el).fontSize),'20px')
  const beforePaste = await request('home?desk=1')
  // Simulate the input event without using the machine's clipboard.
  await editorBody.evaluate(el=>{
    el.setRangeText(' two pasted words',el.value.length,el.value.length,'end')
    el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:' two pasted words'}))
  })
  await page.getByText('Saved',{exact:true}).waitFor()
  const pasted = await request('home?desk=1')
  assert.equal(pasted.pasted, beforePaste.pasted + 3)
  assert.equal(pasted.words, beforePaste.words)
  await click('Library')
  await ready('.library-page')
  await click('Import novel')
  await gallery.locator('input[multiple]').setInputFiles(['2 Rain.md','1 Fog.txt'].map(name=>({
    name, mimeType:'text/plain', buffer:Buffer.from('Writing test '+name)
  })))
  await gallery.locator('input[name=title]').fill('Harbour')
  await gallery.locator('input[name=genre]').fill('Adventure')
  await gallery.getByRole('button',{name:'Import novel'}).click()
  await ready('.chapter-card')
  assert.equal(await page.locator('.chapter-card').count(),2)
  assert.deepEqual(await page.locator('.chapter-card h3').allTextContents(),['1 Fog','2 Rain'])
  await click('Library')
  await ready('.library-page')
  await page.getByLabel('Filter by genre').selectOption('Adventure')
  assert.equal(await page.locator('.library-card').count(),1)
  await page.getByLabel('Options for Harbour').click()
  await click('Duplicate')
  await click('Duplicate novel')
  await btn('Harbour (copy)').waitFor()
  await click('Select Novels')
  await click('Select all')
  const download = page.waitForEvent('download')
  await click('Export texts (.zip)')
  const file = await download
  const entries = Object.values(unzipSync(await readFile(await file.path()))).map(bytes=>strFromU8(bytes))
  assert.equal(entries.length,3)
  assert.equal(entries.filter(text=>text.includes('Writing test 1 Fog.txt')).length,2)
  assert.equal((await request('home?desk=1')).words, beforePaste.words)
  assert.deepEqual(errors,[])
  console.log('PASS   Editor preferences, simulated paste, ordered import, filtering, duplicate, bulk export and no page errors')
} catch(e){
  await page?.screenshot({path:output+'/failure.png'}).catch(()=>{})
  throw e
} finally {
  await browser?.close()
  server.kill()
  await stopped
  await rm(scratch,{recursive:true,force:true})
}
