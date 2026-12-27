import { playUrgentChime, usePreferences } from './preferences'
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useRef,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  BookMarked,
  History,
  Maximize2,
  Minimize2,
  Search,
  ArrowLeft,
  BookOpen,
  ChartNoAxesColumn,
  Globe,
  LayoutPanelTop,
  NotebookText,
  Users,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import {
  download,
  uid,
  words,
  type Novel,
  type Chapter,
  type Character,
  type Note,
  type Author,
} from './model'
import { Brand, Dialog, Rule } from './shared'
import { Opening } from './opening'
import StudioNav from './StudioNav'
import './writer.css'
import { useManuscript } from './useManuscript'
import SessionPill from './SessionPill'
import ChapterCatalogue from './ChapterCatalogue'
import ChapterDialog from './ChapterDialog'
import SceneEditor from './SceneEditor'
import { contents, snapshot, textOf } from './scenes'
import FirstSteps from './FirstSteps'
import { arrange, descendants, removeChapters, statusOf } from './chapters'
import { BookDesign, RelationshipMap, Analysis } from './tools'

import plans from './editions/plans.json'
import {FeatureLink} from './editions/FeatureLink'
const Workshop = lazy(() => import('./editions/Workshop'))
const Moodboard = lazy(() => import('./moodboard/Moodboard'))

const sections = [
  'Chapters',
  'Characters',
  'Relationships',
  'Notes',
  'Worldbuilding',
  'Moodboard',
  'Novel analyzer',
  'Book design',
] as const
type Section = (typeof sections)[number]
const paths: Record<Section, string> = {
  Chapters: 'chapters',
  Characters: 'characters',
  Relationships: 'relationships',
  Notes: 'notes',
  Worldbuilding: 'planner',
  Moodboard: 'moodboard',
  'Novel analyzer': 'analyzer',
  'Book design': 'book-design',
}
const icons: Record<Section, LucideIcon> = {
  Chapters: BookOpen,
  Characters: Users,
  Relationships: Waypoints,
  Notes: NotebookText,
  Worldbuilding: Globe,
  Moodboard: LayoutPanelTop,
  'Novel analyzer': ChartNoAxesColumn,
  'Book design': BookMarked,
}
// Small screens scroll the tabs sideways.
const showTab = (tab: HTMLElement | null) =>
  tab?.scrollIntoView({ block: 'nearest', inline: 'center' })
export type PanelProps = { doc: Novel; edit: (next: Novel) => void }
type Field = {
  name: string
  label: string
  value?: string
  options?: string[]
  area?: boolean
  required?: boolean
}
type EditorForm = {
  title: string
  fields: Field[]
  save: (values: Record<string, string>) => void
}
export default function Studio({
  id,
  navigate,
  author,
  logout,
  route,
  activeChapter,
}: {
  id: string
  navigate: (url: string) => void
  author: Author
  logout: () => void
  route: string
  activeChapter?: string
}) {
  const manuscript = useManuscript(id)
  const { doc, edit, status, problem, flush, load, conflict } = manuscript
  const { chime } = usePreferences()
  useEffect(() => {
    if (conflict && chime) playUrgentChime()
  }, [conflict, chime])
  const plan = author.edition?.plan ?? 'wanderer'
  const tool = (['timeline','atlas','insights','revisions'] as const).find(k => k === route)
  const section = tool ? (tool === 'timeline' || tool === 'atlas' ? 'Worldbuilding' : 'Novel analyzer') : sections.find((s) => paths[s] === route) || 'Chapters'
  const catalogue = route === 'chapters'
  const [search, setSearch] = useState('')
  const [focus, setFocus] = useState(false)
  const [editor, setEditor] = useState<EditorForm>()
  const [confirm, setConfirm] = useState<{
    title: string
    note?: string
    label?: string
    action: () => void
    /** A second way to go ahead. */
    other?: { label: string; action: () => void }
  }>()
  const [chapterEditor, setChapterEditor] = useState<{
    chapter?: Chapter
    parent?: string
  }>()
  const [history, setHistory] = useState(false)
  const [reference, setReference] = useState(false)
  const [find, setFind] = useState(false)
  const firstRunKey = 'crosstales:first-editor:' + id
  const [firstAction, setFirstAction] = useState(() => {
    const params = new URLSearchParams(location.search)
    const action = params.get('onRamp')
    return activeChapter &&
      params.get('firstRun') === '1' &&
      (action === 'plan' || action === 'write')
      ? action
      : null
  })
  const canvas = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    setSearch('')
    setEditor(undefined)
    setChapterEditor(undefined)
    setConfirm(undefined)
  }, [route])
  useEffect(() => {
    if (!firstAction || !doc?.chapters.some((c) => c.id === activeChapter))
      return
    // Consume the invitation only after the requested chapter has loaded.
    try {
      sessionStorage.removeItem(firstRunKey)
    } catch {
      /* Optional first-run hint. */
    }
    const url = new URL(location.href)
    url.searchParams.delete('firstRun')
    url.searchParams.delete('onRamp')
    window.history.replaceState(window.history.state, '', url)
  }, [activeChapter, doc, firstAction, firstRunKey])
  function dismissWelcome() {
    setFirstAction(null)
  }
  if (!doc)
    return !problem ? <Opening /> : (
      <main className="load-page">
        <Brand />
        <h1>{status}</h1>
        {problem && (
          <>
            <p className="error" role="alert">{problem}</p>
            <button onClick={() => void load()}>Try again</button>
          </>
        )}
        <a href="/library">Return to library</a>
      </main>
    )
  const chapter = activeChapter
    ? doc.chapters.find((c) => c.id === activeChapter)
    : doc.chapters[0]
  const writing = !catalogue && section === 'Chapters' && !!chapter
  const props = { doc, edit }
  const filtered = (s: string) => s.toLowerCase().includes(search.toLowerCase())
  const go = async (url: string) => {
    if (!(await flush())) return
    const destination = url.match(/\/chapter\/([a-f\d-]+)\/editor/i)
    if (destination) manuscript.activity.session?.switchTo(destination[1])
    // Keep the manuscript and paper header mounted across its own tool tabs.
    // Entering or leaving the editor keeps the unload and recovery safeguards.
    if (!writing && !activeChapter && url.startsWith('/novel/' + id + '/') && !url.includes('/chapter/')) {
      if (location.pathname + location.search !== url) navigate(url)
    } else location.assign(url)
  }
  const openRoute = (suffix: string) => go('/novel/' + id + '/' + suffix)
  function openChapter(c: Chapter, scene?: string) {
    let query = ''
    try {
      const action = sessionStorage.getItem(firstRunKey)
      if (action === 'plan' || action === 'write')
        query = '?firstRun=1&onRamp=' + action
    } catch {
      /* Storage is optional. */
    }
    if (scene)
      query += (query ? '&' : '?') + 'scene=' + encodeURIComponent(scene)
    void openRoute('chapter/' + c.id + '/editor' + query)
  }
  const select = (s: Section) => {
    void openRoute(paths[s])
  }
  function showNovel() {
    if (!doc) return
    setEditor({
      title: 'Novel details',
      fields: [
        {
          name: 'title',
          label: 'Novel title',
          value: doc.title,
          required: true,
        },
        { name: 'genre', label: 'Genre', value: doc.genre },
        {
          name: 'synopsis',
          label: 'Synopsis',
          value: doc.synopsis,
          area: true,
        },
      ],
      save: (v) => edit({ ...doc, ...v }),
    })
  }
  function removeChapterIds(ids: string[], done?: () => void) {
    if (!doc) return
    const nested = new Set(
      ids.flatMap((c) => descendants(doc.chapters, c).map((x) => x.id)),
    )
    for (const c of ids) nested.delete(c)
    const finish = (keep: boolean) => () => {
      edit(removeChapters(doc, ids, keep))
      done?.()
    }
    const title =
      ids.length === 1
        ? doc.chapters.find((c) => c.id === ids[0])?.title
        : ids.length + ' chapters'
    setConfirm({
      title: 'Delete ' + title + '?',
      note:
        'You can restore the text, scenes and versions from the recycle bin.' +
        (nested.size
          ? ` You can keep the ${nested.size === 1 ? 'chapter' : nested.size + ' chapters'} nested underneath.`
          : ''),
      label: nested.size ? 'Delete all' : 'Delete',
      action: finish(false),
      other: nested.size
        ? { label: 'Keep nested chapters', action: finish(true) }
        : undefined,
    })
  }
  function characterForm(c?: Character) {
    if (!doc) return
    const cap = plans[plan].characters
    if (!c && cap !== null && doc.characters.length >= cap) {
      setConfirm({title:'Character limit reached', note:plans[plan].name+' includes '+cap+' characters per novel. Your current cast stays editable.', label:'Compare editions', action:()=>void go('/plans')})
      return
    }
    setEditor({
      title: c ? 'Edit character' : 'New character',
      fields: [
        {
          name: 'name',
          label: 'Character name',
          value: c?.name,
          required: true,
        },
        { name: 'role', label: 'Role', value: c?.role },
        { name: 'bio', label: 'Profile', value: c?.bio, area: true },
      ],
      save: (v) => {
        const next = {
          id: c?.id || uid(),
          name: v.name,
          role: v.role,
          bio: v.bio,
        }
        edit({
          ...doc,
          characters: c
            ? doc.characters.map((x) => (x.id === c.id ? next : x))
            : [...doc.characters, next],
        })
      },
    })
  }
  function noteForm(n?: Note) {
    if (!doc) return
    const world = n ? ['Location', 'Faction', 'Lore'].includes(n.category) : section === 'Worldbuilding'
    setEditor({
      title: n ? 'Edit entry' : world ? 'New world entry' : 'New note',
      fields: [
        { name: 'title', label: 'Title', value: n?.title, required: true },
        {
          name: 'category',
          label: 'Category',
          value: n?.category,
          options: world
            ? ['Location', 'Faction', 'Lore']
            : ['Note', 'Plot', 'Research'],
        },
        { name: 'body', label: 'Description', value: n?.body, area: true },
      ],
      save: (v) => {
        const next = {
          id: n?.id || uid(),
          pinned: n?.pinned || false,
          title: v.title,
          category: v.category,
          body: v.body,
        }
        edit({
          ...doc,
          notes: n
            ? doc.notes.map((x) => (x.id === n.id ? next : x))
            : [...doc.notes, next],
        })
      },
    })
  }
  function updateChapter(changes: Partial<Chapter>, sceneText = false) {
    if (doc && chapter)
      edit(
        {
          ...doc,
          chapters: doc.chapters.map((c) =>
            c.id === chapter.id ? { ...c, ...changes, edited: Date.now() } : c,
          ),
        },
        sceneText,
      )
  }
  const searchInput = (
    <input
      type="search"
      className="finder"
      aria-label={'Search ' + section.toLowerCase()}
      placeholder={'Search ' + section.toLowerCase() + '…'}
      value={search}
      onChange={(e) => setSearch(e.target.value)}
    />
  )
  const remove = (title: string, action: () => void) =>
    setConfirm({ title: 'Delete ' + title + '?', action })
  const notes = doc.notes
    .filter(
      (n) =>
        ['Location', 'Faction', 'Lore'].includes(n.category) ===
        (section === 'Worldbuilding'),
    )
    .filter((n) => filtered(n.title + ' ' + n.body))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const navigation = (
    <nav aria-label="Novel tools">
      {sections.map((s, i) => {
        const Icon = icons[s]
        return (
          <button
            key={s}
            ref={s === section && !writing ? showTab : undefined}
            title={s}
            aria-label={s}
            style={{ '--i': i } as CSSProperties}
            aria-current={s === section ? 'page' : undefined}
            onClick={() => select(s)}
          >
            <Icon size={17} aria-hidden="true" />
            {s}
          </button>
        )
      })}
    </nav>
  )
  let content: ReactNode
  if (tool) {
    content = <Suspense fallback={<p role="status">Opening…</p>}><Workshop key={tool} tool={tool} id={id} plan={plan} doc={doc} go={go}/></Suspense>
  } else if (catalogue) {
    content = (
      <ChapterCatalogue
        nav={navigation}
        checklist={
          <FirstSteps
            novelId={id}
            doc={doc}
            go={(place) => {
              if (place !== 'Writing') select(place)
              else if (doc.chapters[0]) openChapter(doc.chapters[0])
              else setChapterEditor({})
            }}
          />
        }
        novelId={id}
        doc={doc}
        open={openChapter}
        add={(parent) => setChapterEditor({ parent })}
        edit={(chapter) => setChapterEditor({ chapter })}
        remove={removeChapterIds}
        change={edit}
      />
    )
  } else if (section === 'Chapters') {
    content = (
      <div className={'chapter-layout ' + (focus ? 'focus-mode' : '')}>
        <aside className="chapter-list">
          <button className="back-chapters" aria-label="All chapters" onClick={() => select('Chapters')}>
            <ArrowLeft size={17}/><span><b>{doc.title}</b>All chapters</span>
          </button>
          {searchInput}
          <button
            className="outline w-full"
            onClick={() => setChapterEditor({})}
          >
            + New chapter
          </button>
          {arrange(doc.chapters)
            .filter(({ chapter: c }) => filtered(c.title + ' ' + c.body))
            .map(({ chapter: c, number }) => (
              <button
                className={
                  'chapter-item ' + (c.id === chapter?.id ? 'active' : '')
                }
                key={c.id}
                onClick={() => openChapter(c)}
              >
                <small>
                  {c.interlude ? 'Interlude' : 'Chapter ' + number}
                  {c.volume && ' · ' + c.volume}
                </small>
                <strong>{c.title}</strong>
                <small>
                  {words(c.body)} words · {statusOf(c)}
                </small>
              </button>
            ))}
        </aside>
        {chapter ? (
          <div className="editor-paper">
            <div className="editor-tools flex flex-wrap justify-between items-center gap-2">
              <span>{statusOf(chapter)} · {words(chapter.body)} words</span>
              <span aria-live="polite">{status}</span>
              <SessionPill key={chapter.id} id={id} chapter={chapter.id} activity={manuscript.activity}/>
            </div>
            <h2>{chapter.title}</h2>
            {firstAction && (
              <aside className="first-editor">
                <p>
                  {firstAction === 'plan'
                    ? 'What happens in this scene? Jot down an idea before you write.'
                    : 'Start with a line of dialogue, an image, or a detail only your narrator would notice.'}
                </p>
                <div>
                  <button
                    className="text-link"
                    onClick={() => {
                      dismissWelcome()
                      if (firstAction === 'plan') select('Notes')
                      else canvas.current?.focus()
                    }}
                  >
                    {firstAction === 'plan'
                      ? 'Open planning notes'
                      : 'Write my first line'}
                  </button>
                  <button className="quiet" onClick={dismissWelcome}>
                    Dismiss
                  </button>
                </div>
              </aside>
            )}
            <SceneEditor
              tools={<>
                <button className="writer-command" title="Find / replace" aria-label="Find / replace" onClick={() => setFind(true)}><Search size={14}/></button>
                <button className="writer-command" aria-label="Versions" onClick={() => setHistory(true)}><History size={14}/>History</button>
                <button className="writer-command" aria-label={focus ? 'Exit focus' : 'Focus mode'} onClick={() => setFocus(v => !v)}>
                  {focus ? <Minimize2 size={14}/> : <Maximize2 size={14}/>}
                  {focus ? 'Exit focus' : 'Focus'}
                </button>
              </>}
              key={chapter.id}
              chapter={chapter}
              cast={doc.characters}
              canvas={canvas}
              flush={flush}
              update={(patch, sceneText) => {
                if (firstAction) dismissWelcome()
                updateChapter(patch, sceneText)
              }}
            />
            <div className="editor-bottom flex flex-wrap items-center gap-3">
              <span className="mr-auto">{words(chapter.body)} words</span>
              <button onClick={() => setChapterEditor({ chapter })}>
                Details
              </button>
              <button
                onClick={() => setReference(!reference)}
                aria-expanded={reference}
              >
                Reference
              </button>
              <button
                onClick={() =>
                  removeChapterIds(
                    [chapter.id],
                    () => void openRoute('chapters'),
                  )
                }
              >
                Delete
              </button>
            </div>
            {reference && (
              <aside className="chapter-reference">
                <h3>Chapter reference</h3>
                {chapter.description && <p>{chapter.description}</p>}
                <p>
                  {chapter.volume || 'Unassigned'} · {statusOf(chapter)}
                </p>
                <h4>Cast in this chapter</h4>
                {doc.characters
                  .filter((c) =>
                    chapter.body.toLowerCase().includes(c.name.toLowerCase()),
                  )
                  .map((c) => (
                    <details key={c.id}>
                      <summary>{c.name}</summary>
                      <p>{c.bio || c.role}</p>
                    </details>
                  ))}
                {!doc.characters.some((c) =>
                  chapter.body.toLowerCase().includes(c.name.toLowerCase()),
                ) && <p>No character names found in this chapter.</p>}
                <h4>Pinned notes</h4>
                {doc.notes
                  .filter((n) => n.pinned)
                  .map((n) => (
                    <details key={n.id}>
                      <summary>{n.title}</summary>
                      <p>{n.body}</p>
                    </details>
                  ))}
                {!doc.notes.some((n) => n.pinned) && (
                  <p>Pin a note to see it here.</p>
                )}
              </aside>
            )}
          </div>
        ) : (
          <div className="empty-panel">
            <h2>Chapter unavailable</h2>
            <button className="primary" onClick={() => select('Chapters')}>
              Return to chapters
            </button>
          </div>
        )}
      </div>
    )
  } else if (section === 'Characters') {
    content = (
      <>
        <div className="panel-toolbar">
          {searchInput}
          <button className="primary" onClick={() => characterForm()}>
            + New character
          </button>
        </div>
        <div className="entry-grid">
          {doc.characters
            .filter((c) => filtered(c.name + ' ' + c.role + ' ' + c.bio))
            .map((c) => (
              <article className="entry" key={c.id}>
                <span className="initial">{c.name.charAt(0)}</span>
                <small>{c.role || 'Character'}</small>
                <h3>{c.name}</h3>
                <p>{c.bio}</p>
                <div className="actions">
                  <button onClick={() => characterForm(c)}>Edit</button>
                  <button
                    onClick={() =>
                      remove(c.name + ' and their relationships', () =>
                        edit({
                          ...doc,
                          characters: doc.characters.filter(
                            (x) => x.id !== c.id,
                          ),
                          links: doc.links.filter(
                            (l) => l.from !== c.id && l.to !== c.id,
                          ),
                        }),
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
        </div>
        {!doc.characters.length && (
          <p className="empty-panel">Add the first member of your cast.</p>
        )}
      </>
    )
  } else if (section === 'Notes' || section === 'Worldbuilding') {
    content = (
      <>
        {section === 'Worldbuilding' && <div className="ed-shortcuts">
          <FeatureLink tool="timeline" plan={plan} open={()=>void openRoute('timeline')}/>
          <FeatureLink tool="atlas" plan={plan} open={()=>void openRoute('atlas')}/>
        </div>}
        <div className="panel-toolbar">
          {searchInput}
          <button className="primary" onClick={() => noteForm()}>
            + {section === 'Notes' ? 'New note' : 'New world entry'}
          </button>
        </div>
        <div className="entry-grid">
          {notes.map((n) => (
            <article className="entry" key={n.id}>
              <small>
                {n.pinned ? 'Pinned · ' : ''}
                {n.category}
              </small>
              <h3>{n.title}</h3>
              <p>{n.body}</p>
              <div className="actions">
                <button onClick={() => noteForm(n)}>Edit</button>
                <button
                  onClick={() =>
                    edit({
                      ...doc,
                      notes: doc.notes.map((x) =>
                        x.id === n.id ? { ...x, pinned: !x.pinned } : x,
                      ),
                    })
                  }
                >
                  {n.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button
                  onClick={() =>
                    remove(n.title, () =>
                      edit({
                        ...doc,
                        notes: doc.notes.filter((x) => x.id !== n.id),
                      }),
                    )
                  }
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
        {!notes.length && (
          <p className="empty-panel">
            {search
              ? 'No entries match your search.'
              : section === 'Notes'
                ? 'Keep your plot ideas and research together.'
                : 'Build the locations, factions, and lore of your novel.'}
          </p>
        )}
      </>
    )
  } else if (section === 'Relationships')
    content = <RelationshipMap {...props} />
  else if (section === 'Moodboard')
    content = (
      <Suspense fallback={<Opening />}>
        <Moodboard novelId={id}
          {...props}
          navigation={navigation}
          status={status}
          flush={flush}
          openStory={({ kind, storyId }) => {
            if (kind === 'character') {
              const character = doc.characters.find((item) => item.id === storyId)
              if (character) characterForm(character)
            } else if (kind === 'note') {
              const note = doc.notes.find((item) => item.id === storyId)
              if (note) noteForm(note)
            } else {
              const linked = doc.chapters.find((item) => item.id === storyId)
              if (linked) openChapter(linked)
            }
          }}
        />
      </Suspense>
    )
  else if (section === 'Novel analyzer') content = <>
    <div className="ed-shortcuts">
      <FeatureLink tool="insights" plan={plan} open={()=>void openRoute('insights')}/>
      <FeatureLink tool="revisions" plan={plan} open={()=>void openRoute('revisions')}/>
    </div>
    <Analysis doc={doc} />
  </>
  else content = <BookDesign {...props} />
  return (
    <main className={'studio-shell workspace ' + (writing ? 'writing ' : '') + (focus ? 'focused' : '')}>
      {!writing && <StudioNav author={author} logout={async () => {if (await flush()) logout()}} novel={id} go={go}>
        <button className="nav-name" title="Novel details" onClick={showNovel}>
          {doc.title}
        </button>
        <span aria-live="polite">{status}</span>
      </StudioNav>}
      <section className="workspace-main">
        {!catalogue && section !== 'Moodboard' && <div className="studio-nav">
          {navigation}
          {writing && <div className="writer-links">
            <button title="Home" aria-label="Home" onClick={async () => {if (await flush()) location.assign('/home')}}><img alt="" width="25" src="/brand/swords.svg" /></button>
            <button title="Library" aria-label="Library" onClick={async () => {if (await flush()) location.assign('/novels')}}><BookOpen size={18}/></button>
            <button title="Novel details" aria-label="Novel details" onClick={showNovel}><NotebookText size={18}/></button>
          </div>}
        </div>}
        <h1 className="sr-only">{section}</h1>
        {problem && (
          <div className="error" role="alert">
            {problem}
            <div className="actions">
              {conflict ? (
                <button
                  onClick={() =>
                    setConfirm({
                      title:
                        'Replace your unsaved draft with the server version?',
                      action: () => void load(true),
                    })
                  }
                >
                  Reload saved version
                </button>
              ) : (
                <button onClick={() => void flush()}>Retry save</button>
              )}
              <button
                onClick={() =>
                  download(
                    doc.title + '-draft.json',
                    JSON.stringify(doc, null, 2),
                    'application/json',
                  )
                }
              >
                Download draft
              </button>
            </div>
          </div>
        )}
        {content}
      </section>
      {chapterEditor && (
        <ChapterDialog
          doc={doc}
          {...chapterEditor}
          close={() => setChapterEditor(undefined)}
          change={edit}
          save={(next, saved) => {
            edit(next)
            setSearch('')
            setChapterEditor(undefined)
            if (!chapterEditor.chapter) openChapter(saved)
          }}
        />
      )}
      {editor && (
        <Dialog title={editor.title} close={() => setEditor(undefined)}>
          <form
            className="fields"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault()
              const values = Object.fromEntries(
                Array.from(new FormData(e.currentTarget), ([k, v]) => [
                  k,
                  String(v).trim(),
                ]),
              )
              if (editor.fields.some((f) => f.required && !values[f.name]))
                return
              editor.save(values)
              setEditor(undefined)
            }}
          >
            {editor.fields.map((f, i) => (
              <label key={f.name}>
                {f.label}
                {f.options ? (
                  <select name={f.name} defaultValue={f.value}>
                    {f.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : f.area ? (
                  <textarea name={f.name} rows={5} defaultValue={f.value} />
                ) : (
                  <input
                    name={f.name}
                    required={f.required}
                    pattern={f.required ? '.*\\S.*' : undefined}
                    maxLength={240}
                    defaultValue={f.value}
                    autoFocus={i === 0}
                  />
                )}
              </label>
            ))}
            <button className="primary">Save</button>
          </form>
        </Dialog>
      )}
      {history && chapter && (
        <Dialog title="Chapter versions" close={() => setHistory(false)}>
          <button className="ed-secondary mb-4" onClick={()=>void openRoute('revisions?chapter='+chapter.id)}>View daily drafts {plan!=='wanderer'&&'& compare versions'}</button>
          <p>Keep up to ten snapshots of this chapter.</p>
          <button
            className="outline my-4"
            onClick={() =>
              updateChapter({
                history: snapshot(chapter),
              })
            }
          >
            Save a snapshot
          </button>
          {chapter.history.map((h, i) => (
            <div className="snapshot" key={i}>
              <p>{textOf(h).slice(0, 110) || 'Blank chapter'}</p>
              <button
                onClick={() => {
                  setHistory(false)
                  setConfirm({
                    title: 'Restore this chapter version?',
                    action: () =>
                      updateChapter({
                        ...contents(h),
                        history: snapshot(chapter),
                      }),
                  })
                }}
              >
                Restore
              </button>
            </div>
          ))}
        </Dialog>
      )}
      {find && chapter && (
        <ReplaceText
          bodies={chapter.scenes?.map((s) => s.body) ?? [chapter.body]}
          close={() => setFind(false)}
          apply={(bodies) => {
            updateChapter({
              ...contents(
                chapter.scenes?.map((s, i) => ({ ...s, body: bodies[i] })) ??
                  bodies[0],
              ),
              history: snapshot(chapter),
            })
            setFind(false)
          }}
        />
      )}
      {confirm && (
        <Dialog title={confirm.title} close={() => setConfirm(undefined)}>
          {confirm.note && <p>{confirm.note}</p>}
          <div className="actions">
            <button onClick={() => setConfirm(undefined)}>Cancel</button>
            {confirm.other && (
              <button
                onClick={() => {
                  confirm.other?.action()
                  setConfirm(undefined)
                }}
              >
                {confirm.other.label}
              </button>
            )}
            <button
              className="primary"
              onClick={() => {
                confirm.action()
                setConfirm(undefined)
              }}
            >
              {confirm.label ?? 'Confirm'}
            </button>
          </div>
        </Dialog>
      )}
      <div className="visually-print-only">
        <h1>{doc.title}</h1>
        <p>{doc.design.author}</p>
        <Rule />
      </div>
    </main>
  )
}

function ReplaceText({
  bodies,
  close,
  apply,
}: {
  bodies: string[]
  close: () => void
  apply: (v: string[]) => void
}) {
  const [query, setQuery] = useState(''),
    [replacement, setReplacement] = useState('')
  const parts = bodies.map((body) => (query ? body.split(query) : [body]))
  const count = parts.reduce((n, p) => n + p.length - 1, 0)
  return (
    <Dialog title="Find and replace" close={close}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault()
          if (count) apply(parts.map((p) => p.join(replacement)))
        }}
      >
        <label>
          Find
          <input
            autoFocus
            required
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Replace with
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
        </label>
        <p>{count} matches in this chapter</p>
        <button className="primary" disabled={!count}>
          Replace all
        </button>
      </form>
    </Dialog>
  )
}
