import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Brand, Dialog, Policy, Rule } from './shared'
import { RelationshipMap, Moodboard, BookDesign } from './tools'
import { api, message, newNovel, type Novel } from './model'

function sample(): Novel {
  const n = newNovel(
    'The Midnight Archive',
    'Fantasy',
    'A cartographer finds a city that vanishes from every map.',
    'The CrosSTales Studio',
  )
  n.chapters[0].title = 'The last light in the archive'
  n.chapters[0].body =
    'By midnight, every map in the archive had changed.\n\nMara held her lantern closer. Where the old river crossed the city wall, someone had drawn a door.'
  n.characters = [
    ['m', 'Mara', 'Cartographer'],
    ['o', 'Orin', 'Archivist'],
    ['e', 'Elian', 'Keeper'],
  ].map(([id, name, role]) => ({ id, name, role, bio: '' }))
  n.links = [
    { id: 'a', from: 'm', to: 'o', label: 'Mentor' },
    { id: 'b', from: 'o', to: 'e', label: 'Rivals' },
    { id: 'c', from: 'e', to: 'm', label: 'Allies' },
  ]
  n.pins = [
    {
      id: 'a',
      text: 'The city disappears at dawn.',
      x: 24,
      y: 30,
      color: 'Honey',
    },
    { id: 'b', text: 'Mara keeps the last map.', x: 72, y: 44, color: 'Sage' },
    {
      id: 'c',
      text: 'A lantern in the east tower.',
      x: 42,
      y: 73,
      color: 'Rose',
    },
  ]
  return n
}
const faq = [
  [
    'What can I keep in a novel?',
    'Each novel has its own manuscript, cast, relationships, notes, world entries, and moodboard.',
  ],
  [
    'Does the editor save as I write?',
    'Yes. The save indicator at the top of the studio shows when the server has saved your latest changes.',
  ],
  [
    'Can I work on another device?',
    'Sign into the same CrosSTales server to open your library. If two devices edit the same version, the studio offers you a draft download and lets you reload the saved copy.',
  ],
  [
    'How do I export my writing?',
    'Open Book design in a novel. Download a TXT, DOCX, or EPUB file, or open the print dialog to save a PDF.',
  ],
]
function Start({ small = false }: { small?: boolean }) {
  return (
    <a className={small ? 'start-small' : 'start-writing'} href="/studio">
      {!small && <span aria-hidden="true">✒</span>}
      {small ? 'Start writing' : 'Start writing for free'}
    </a>
  )
}
const floatingWords =
  'Draft Chapter Arc Story Ink Imagine Dialogue Page World Plan Author Voice Novel Dream Theme Verse Plot Scene Compose Ideas Lore Motif'.split(
    ' ',
  )
const wordPositions = Array.from({ length: 82 }, (_, i) => ({
  x: ((i * 61.80339) % 100) / 100,
  y: ((i * i * 13.35 + i * 29.15) % 100) / 100,
  depth: 0.4 + (i % 5) * 0.15,
}))

function WordField() {
  const field = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const layer = field.current!
    const hero = layer.parentElement!
    const words = layer.querySelectorAll('span')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let x = 0
    let y = 0

    function follow() {
      frame = 0
      const bounds = layer.getBoundingClientRect()
      const px = x - bounds.left
      const py = y - bounds.top
      const panX = (px / bounds.width - 0.5) * 42
      const panY = (py / bounds.height - 0.5) * 32
      words.forEach((word, i) => {
        const anchor = wordPositions[i]
        const dx = px - anchor.x * bounds.width
        const dy = py - anchor.y * bounds.height
        // Nearby words lean toward the pointer while distant words drift with it.
        const pull = 0.4 * Math.max(0, 1 - (dx * dx + dy * dy) / 210 ** 2) ** 2
        const tx = panX * anchor.depth + dx * pull
        const ty = panY * anchor.depth + dy * pull
        word.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`
      })
    }
    function move(e: PointerEvent) {
      if (reduced.matches || e.pointerType === 'touch') return
      x = e.clientX
      y = e.clientY
      if (!frame) frame = requestAnimationFrame(follow)
    }
    function reset() {
      cancelAnimationFrame(frame)
      frame = 0
      words.forEach((word) => word.style.removeProperty('transform'))
    }
    hero.addEventListener('pointermove', move)
    hero.addEventListener('pointerleave', reset)
    hero.addEventListener('pointercancel', reset)
    reduced.addEventListener('change', reset)
    return () => {
      cancelAnimationFrame(frame)
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', reset)
      hero.removeEventListener('pointercancel', reset)
      reduced.removeEventListener('change', reset)
    }
  }, [])

  return (
    <div ref={field} className="word-field" aria-hidden="true">
      {wordPositions.map(({ x, y }, i) => (
        <span
          key={i}
          style={
            {
              left: x * 100 + '%',
              top: y * 100 + '%',
              animationDelay: -i * 0.73 + 's',
              '--drift': (i % 2 === 0 ? 1 : -1) * (10 + (i % 17)) + 'px',
            } as CSSProperties
          }
        >
          {floatingWords[i % floatingWords.length]}
        </span>
      ))}
    </div>
  )
}
function FeatureRequest({ close }: { close: () => void }) {
  const [result, setResult] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <Dialog title="Request a feature" close={close}>
      {result ? (
        <p role="status">{result}</p>
      ) : (
        <form
          className="fields"
          onSubmit={async (e) => {
            e.preventDefault()
            const idea = String(
              new FormData(e.currentTarget).get('idea'),
            ).trim()
            setBusy(true)
            try {
              await api('feedback', 'POST', { idea })
              setResult(
                'Your suggestion has been saved for this studio’s owner.',
              )
            } catch (e) {
              setError(message(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          <label>
            What would make writing easier?
            <textarea
              name="idea"
              minLength={5}
              maxLength={2000}
              required
              rows={5}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            Send suggestion
          </button>
        </form>
      )}
    </Dialog>
  )
}
export default function Landing() {
  const [menu, setMenu] = useState(false),
    [policy, setPolicy] = useState(''),
    [demo, setDemo] = useState(''),
    [novel, edit] = useState(sample)
  const [storyTab, setStoryTab] = useState('Relationship map')
  const [extra, setExtra] = useState('')
  useEffect(() => {
    const show = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
    }
    window.addEventListener('keydown', show)
    return () => window.removeEventListener('keydown', show)
  }, [])
  const links = [
    ['The library', 'novels'],
    ['Relationships', 'relationships'],
    ['Moodboard', 'moodboard'],
    ['Features', 'features'],
    ['Book design', 'design'],
    ['FAQ', 'faq'],
  ]
  const demoView = (type: string) =>
    type === 'Relationship map' ? (
      <RelationshipMap doc={novel} edit={edit} />
    ) : type === 'Moodboard' ? (
      <Moodboard doc={novel} edit={edit} />
    ) : type === 'Book design' ? (
      <BookDesign doc={novel} edit={edit} />
    ) : (
      <div className="editor-paper">
        <h3>{novel.chapters[0].title}</h3>
        <textarea
          aria-label="Sample manuscript"
          className="manuscript"
          value={novel.chapters[0].body}
          onChange={(e) =>
            edit({
              ...novel,
              chapters: [{ ...novel.chapters[0], body: e.target.value }],
            })
          }
        />
      </div>
    )
  return (
    <main className="landing">
      <a className="skip" href="#novels">
        Skip to content
      </a>
      <header className="landing-nav">
        <Brand light />
        <div className="landing-links flex items-center gap-4">
          <a className="desktop-link" href="#features">
            Features
          </a>
          <button
            className="desktop-link"
            aria-label="Browse resources"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            Resources ﹀
          </button>
          <button className="desktop-link" onClick={() => location.assign('/pricing')}>
            Pricing
          </button>
          <button
            className="desktop-link feature-request"
            onClick={() => setExtra('feedback')}
          >
            Feature request
          </button>
          <Start small />
          <button
            className="menu-open"
            aria-label={menu ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <i />
            <i />
            <i />
          </button>
        </div>
        {menu && (
          <nav className="landing-menu" aria-label="Site navigation">
            {links.map(([s, id]) => (
              <a href={'#' + id} key={id} onClick={() => setMenu(false)}>
                {s}
              </a>
            ))}
            <button className="phone-menu-item" onClick={() => {setMenu(false); location.assign('/pricing')}}>Pricing</button>
            <button className="phone-menu-item" onClick={() => {setMenu(false); setExtra('feedback')}}>Request a feature</button>
            <a href="/signin">Sign in</a>
          </nav>
        )}
      </header>
      <section className="hero">
        <div className="hero-haze" aria-hidden="true" />
        <WordField />
        <div className="margin-marker" aria-hidden="true">
          <b>Ⅰ</b>
          <span>✒</span>
        </div>
        <div className="hero-copy">
          <h1>Free Novel Writing Software</h1>
          <h2>Your novel, your characters, and your world in one place</h2>
          <p>
            Plan your <em>chapters</em>, get to know your <em>characters</em>,
            and map the <em>relationships</em> that hold your story together.
          </p>
          <Start />
          <div className="hero-facts">
            <span>✓ &nbsp; No credit card required</span>
            <span>✧ &nbsp; Free to use</span>
          </div>
          <p className="hero-postscript">Draft, design, publish.</p>
        </div>
        <div className="torn-edge" />
      </section>
      <section id="novels" className="marketing-section">
        <div className="section-text">
          <h2>
            One shelf for your <i>whole story.</i>
          </h2>
          <Rule />
          <p>From your first character sketch to your final chapter.</p>
        </div>
        <div className="example-spread">
          <figure className="sample-card">
            <figcaption>The Midnight Archive</figcaption>
            <img
              src="/art/novel-cover.webp"
              alt="A lantern-lit fantasy archive"
            />
            <small>Novel · Fantasy</small>
          </figure>
          <div>
            <h3>Give every idea a home.</h3>
            <p>
              A growing cast, a missing subplot, a note you wrote three chapters
              ago. Keep them together in a library that belongs to your novel.
            </p>
            <a className="text-link" href="/studio">
              Open the writing studio
            </a>
          </div>
          <figure className="sample-card character-card">
            <figcaption>Mara</figcaption>
            <img
              src="/art/character-portrait.webp"
              alt="Mara, the cartographer in The Midnight Archive"
            />
            <small>Character · Cartographer</small>
          </figure>
        </div>
      </section>
      <section id="relationships" className="marketing-section night">
        <div className="section-text">
          <h2>
            Follow the ties between <i>your characters.</i>
          </h2>
          <p>
            Find the allies, rivals, and mentors behind every turning point.
          </p>
        </div>
        <div className="demo-frame">
          <div className="demo-bar">
            {['Relationship map', 'Character profiles'].map((t) => (
              <button
                key={t}
                aria-pressed={t === storyTab}
                onClick={() => setStoryTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {storyTab === 'Relationship map' ? (
            <div className="preview-map">{demoView('Relationship map')}</div>
          ) : (
            <div className="profile-sample">
              <img src="/art/character-portrait.webp" alt="Mara" />
              <div>
                <small>Character profile</small>
                <h3>Mara</h3>
                <p>
                  A cartographer following a city that disappears from every
                  map.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
      <section id="moodboard" className="marketing-section">
        <div className="section-text">
          <h2>
            See the world <i>you’re writing.</i>
          </h2>
          <p>
            Move a card on the sample moodboard to arrange the clues in Mara’s
            story.
          </p>
        </div>
        <div className="demo-frame light">{demoView('Moodboard')}</div>
        <button className="outline expand" onClick={() => setDemo('Moodboard')}>
          Expand moodboard
        </button>
      </section>
      <section id="features" className="marketing-section features">
        <div className="section-text">
          <h2>
            A place for every part of <i>your novel.</i>
          </h2>
        </div>
        <div className="feature-grid">
          {[
            [
              'Chapters',
              'Draft scenes, group chapters by volume, and track revisions.',
            ],
            ['Characters', 'Collect names, roles, profiles, and connections.'],
            [
              'Notes',
              'Pin research and organize ideas for the chapters ahead.',
            ],
          ].map(([t, p]) => (
            <article key={t}>
              <h3>{t}</h3>
              <p>{p}</p>
              <a href="/studio">Open studio</a>
            </article>
          ))}
        </div>
      </section>
      <section id="writing" className="marketing-section night">
        <div className="section-text">
          <h2>
            Room to <i>just write.</i>
          </h2>
          <p>
            Draft a line below. Your signed-in studio adds autosave, focus mode,
            and chapter snapshots.
          </p>
        </div>
        <div className="demo-frame light">{demoView('Writing canvas')}</div>
        <button
          className="outline expand"
          onClick={() => setDemo('Writing canvas')}
        >
          Expand editor
        </button>
      </section>
      <section id="design" className="marketing-section">
        <div className="section-text">
          <h2>
            Turn the manuscript <i>into a book.</i>
          </h2>
          <p>
            Choose an interior style, write a dedication, and take a copy with
            you.
          </p>
        </div>
        <div className="mini-design">
          <img
            src="/art/novel-cover.webp"
            alt="The Midnight Archive sample cover"
          />
          <div>
            <small>CrosSTales Editions</small>
            <h3>The Midnight Archive</h3>
            <Rule />
            <p>{novel.chapters[0].body.slice(0, 95)}…</p>
            <button className="outline" onClick={() => setDemo('Book design')}>
              Open book designer
            </button>
          </div>
        </div>
      </section>
      <section id="faq" className="marketing-section faq">
        <div className="section-text">
          <h2>Frequently asked questions</h2>
        </div>
        {faq.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <footer className="landing-footer">
        <h2>Ready to begin your novel?</h2>
        <Start />
        <div className="footer-bottom">
          <Brand light />
          <span>Draft, design, publish.</span>
          <button onClick={() => setPolicy('Terms of Service')}>
            Terms of Service
          </button>
          <button onClick={() => setPolicy('Privacy Policy')}>
            Privacy Policy
          </button>
        </div>
      </footer>
      {demo && (
        <Dialog title={demo} close={() => setDemo('')}>
          {demoView(demo)}
        </Dialog>
      )}
      {policy && <Policy kind={policy} close={() => setPolicy('')} />}

      {extra === 'feedback' && <FeatureRequest close={() => setExtra('')} />}
    </main>
  )
}
