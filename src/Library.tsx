import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Check, ChevronDown, Copy, Download, FileInput, MoreVertical, Pencil,
  Plus, Search, SquarePen, Trash2, UsersRound, X,
} from 'lucide-react'
import {
  api, message, newNovel, type Author, type BookCard, type RecordData,
} from './model'
import { Dialog, Rule } from './shared'
import StudioNav from './StudioNav'
import { useOpening } from './opening'
import FirstWins from './home/FirstWins'
import NewStory from './NewStory'
import ExportNovel from './ExportNovel'
import ShareNovel from './ShareNovel'
import { exportSelection, readChapters, readCover, titleOf } from './libraryFiles'
import './library.css'

import plans from './editions/plans.json'

type Action = 'new' | 'import' | 'edit' | 'copy' | 'delete'
const headings = {
  new: 'Start a new novel',
  import: 'Import a novel',
  edit: 'Edit novel',
  copy: 'Duplicate novel',
  delete: 'Delete novel',
}
const genresOf = (book: BookCard) => book.genre.split(',').map((g) => g.trim()).filter(Boolean)
const date = (timestamp: number) => new Date(timestamp * 1000).toLocaleDateString()

export default function Library({
  author, open, logout, go,
}: {
  author: Author
  open: (id: string) => void
  logout: () => void
  go: (url: string) => void
}) {
  const [books, setBooks] = useState<BookCard[]>([])
  const [loaded, setLoaded] = useState(false)
  const [search, setSearch] = useState('')
  const [genre, setGenre] = useState('')
  const [selected, setSelected] = useState<string[]>()
  const [exportBook, setExport] = useState<BookCard>()
  const [shareBook, setShare] = useState<BookCard>()
  const [dialog, setDialog] = useState<{action: Action; book?: BookCard}>()
  const [files, setFiles] = useState<File[]>([])
  const [cover, setCover] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useOpening(!loaded && !error ? 'library' : null)
  const searchField = useRef<HTMLInputElement>(null)
  const titleField = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDetailsElement | null>(null)

  async function refresh() {
    setError('')
    try {
      setBooks(await api<BookCard[]>('novels'))
      setLoaded(true)
    } catch (e) {
      setError(message(e))
    }
  }
  useEffect(() => {
    void refresh()
    const close = (e: Event) => {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
    }
  }, [])

  const [limitOpen, showLimit] = useState(false)
  const plan = plans[author.edition?.plan ?? 'wanderer']
  function begin(action: Action, book?: BookCard) {
    if (menu.current) menu.current.open = false
    if (['copy','new','import'].includes(action) && plan.novels !== null && books.length >= plan.novels) {
      showLimit(true)
      return
    }
    setError('')
    setFiles([])
    setCover(book?.cover)
    setDialog({action, book})
  }
  useEffect(() => {
    if (!loaded || new URLSearchParams(location.search).get('new') !== '1') return
    // Consume the request once. Refresh and Back should not launch another form.
    history.replaceState(history.state, '', location.pathname)
    begin('new')
  }, [loaded])
  function closeDialog() {
    if (busy) return
    setError('')
    setDialog(undefined)
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !dialog) return
    const {action, book} = dialog
    const values = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (book && action === 'delete') {
        await api('novels/' + book.id + '?revision=' + book.revision, 'DELETE')
      } else if (action==='import' && bundle) {
        if(files.length!==1 || files[0].size>12*1024*1024)
          throw new Error('Choose one CrosSTales bundle under 12 MB.')
        const item=await files[0].text().then(text=>{try{return JSON.parse(text)}catch{return null}})
        if(item?.format!=='CrosSTales'||item.version!==1||typeof item.document?.title!=='string')
          throw new Error('This file is not a supported CrosSTales bundle.')
        const created=await api<RecordData>('novels','POST',item.document)
        open(created.id)
        return
      } else {
        const title = String(values.get('title')).trim()
        if (!title) throw new Error('Give this novel a title.')
        const genre = String(values.get('genre')).trim()
        const synopsis = String(values.get('synopsis')).trim()
        const source = book ? await api<RecordData>('novels/' + book.id) : null
        if (book && source?.revision !== book.revision)
          throw new Error('This novel changed. Close this dialog and reload the library.')
        const draft = source?.document ?? newNovel(title, genre, synopsis, author.name)
        const document = { ...draft, title, genre, synopsis, cover }
        if (action === 'import') document.chapters = await readChapters(files)
        if (source && action === 'edit') {
          await api('novels/' + source.id, 'PUT', {revision: source.revision, document})
        } else {
          document.created = Math.floor(Date.now() / 1000)
          const created = await api<RecordData>('novels', 'POST', document)
          if (action !== 'copy') {
            open(created.id)
            return
          }
        }
      }
      setDialog(undefined)
      setSearch('')
      setGenre('')
      await refresh()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const genres = [...new Set(['Action','Adventure','Comedy','Drama','Fantasy','Historical','Horror','Mystery','Romance','Sci-Fi','Slice of Life','Sports','Thriller','Wuxia','Xianxia',...books.flatMap(genresOf)])].sort()
  const bundle = files.some(file=>/\.crosstales$/i.test(file.name))
  const filtered = books.filter((b) =>
    (!genre || genresOf(b).includes(genre)) &&
    [b.title, b.genre, b.synopsis].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const action = dialog?.action
  const book = dialog?.book
  return (
    <main className="novel-library">
      <StudioNav author={author} logout={logout} go={go} />
      {limitOpen && <Dialog title="Your library is full" className="ed-dialog" close={() => showLimit(false)}>
        <p>{plan.name} includes {plan.novels} novels. You can keep editing all your current novels.</p>
        <button className="ed-primary" onClick={() => go('/plans')}>Compare editions</button>
      </Dialog>}
      <div className="library-page">
        <div className="library-head">
          <h1 aria-label="Your library">Novels</h1>
          {loaded && <dl className="novel-totals"><div><dt>Total novels</dt><dd>{books.length}</dd></div></dl>}
        </div>
        {error && !dialog && <p role="alert" className="error">
          {error} <button onClick={() => void refresh()}>Reload</button>
        </p>}
        {loaded && <>
          <div className="library-controls">
            <label className="tool genre-filter">
              <span aria-hidden>Genre:</span>
              <strong aria-hidden>{genre || 'All Genres'}</strong>
              <select aria-label="Filter by genre" title={genre || 'All Genres'} value={genre} onChange={(e) => {
                setGenre(e.target.value)
                if (selected) setSelected([])
              }}>
                <option value="">All Genres</option>
                {genres.map((g) => <option key={g}>{g}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden />
            </label>
            {!selected && <button className="tool library-import" aria-label="Import novel"
              onClick={() => begin('import')}><FileInput size={16}/> Import</button>}
            {!!books.length && <>
              <div className="library-search">
                <input type="search" value={search} aria-label="Search your library"
                  placeholder="Search title, genre, synopsis…"
                  ref={searchField} onChange={(e) => {
                    setSearch(e.target.value)
                    if (selected) setSelected([])
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearch('')
                      e.currentTarget.blur()
                    }
                  }}
                />
                <button className="tool" aria-label="Search" onClick={() => searchField.current?.focus()}>
                  <Search size={17} />
                </button>
              </div>
              <button className="tool" aria-pressed={!!selected}
                aria-label={selected ? 'Cancel selection' : 'Select Novels'}
                title={selected ? 'Cancel selection' : 'Select Novels'}
                disabled={busy} onClick={() => setSelected(selected ? undefined : [])}>
                {selected ? <X size={18} /> : <SquarePen size={17} />}
              </button>
            </>}
          </div>
          {selected && <div className="library-batch">
            <span role="status">{selected.length} selected</span>
            <button className="tool" disabled={busy} onClick={() => setSelected(
              selected.length === filtered.length ? [] : filtered.map((b) => b.id)
            )}>{selected.length === filtered.length ? 'Clear selection' : 'Select all'}</button>
            <button className="tool" disabled={!selected.length || busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  await exportSelection(filtered.filter((b) => selected.includes(b.id)))
                } catch (e) {
                  setError(message(e))
                } finally {
                  setBusy(false)
                }
              }}><Download size={16} /> {busy ? 'Exporting…' : 'Export texts (.zip)'}</button>
          </div>}
          {!books.length && (
            <div className="empty-library">
              <img src="/art/writing-desk.webp" alt="" />
              <h2>Your first novel starts here.</h2>
              <p>Create a novel to open your manuscript, gather your characters, and begin a chapter.</p>
              <Rule />
              <button className="text-link" onClick={() => begin('new')}>Create your first novel</button>
            </div>
          )}
          <div className="library-grid">
            {filtered.map((b, i) => (
              <article key={b.id} className="library-card">
                <button className="library-book" aria-label={b.title}
                  aria-pressed={selected?.includes(b.id)}
                  onClick={() => {
                    if (!selected) return open(b.id)
                    setSelected(selected.includes(b.id) ? selected.filter((id) => id !== b.id) : [...selected, b.id])
                  }}>
                  <span className="library-jacket">
                    <img src={b.cover?.startsWith('data:image/webp;base64,') ? b.cover : '/art/novel-cover.webp'} alt="" />
                    {!b.cover && <span>{b.title}<small>{author.name}</small></span>}
                  </span>
                  <span className="library-index">{i + 1}</span>
                  <span className="library-details">
                    <strong>{b.title}</strong>
                    <span className="library-meta">
                      <span>Chapters <b>{b.chapters}</b></span>
                      {b.volumes !== undefined && <span>Volumes <b>{b.volumes}</b></span>}
                    </span>
                    <span className="library-genres">{genresOf(b).map((g,i) => <span key={i}>{g}</span>)}</span>
                    <span className="library-synopsis">{b.synopsis || 'No Description'}</span>
                    <span className="library-meta dates">
                      {b.created && <span>Created <time>{date(b.created)}</time></span>}
                      <span>Last activity <time>{date(b.changed)}</time></span>
                    </span>
                  </span>
                  {selected && <span className="library-tick">{selected.includes(b.id) && <Check size={16}/>}</span>}
                </button>
                {!selected && <button className="library-export" title="Export Novel" aria-label={'Export Novel '+b.title} onClick={()=>setExport(b)}><Download size={17}/></button>}
                {!selected && <details className="library-menu" onToggle={(e) => {
                  if (e.currentTarget.open) menu.current = e.currentTarget
                }} onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.currentTarget.open = false
                    e.currentTarget.querySelector('summary')?.focus()
                  }
                }}>
                  <summary aria-label={'Options for ' + b.title}><MoreVertical size={19}/></summary>
                  <div>
                    <button onClick={() => begin('edit', b)}><Pencil size={15}/>Edit novel</button>
                    <button onClick={() => begin('copy', b)}><Copy size={15}/>Duplicate</button>
                    <button onClick={() => { if (menu.current) menu.current.open = false; setShare(b) }}><UsersRound size={15}/>Share</button>
                    <button aria-label={'Delete ' + b.title} onClick={() => begin('delete', b)}>
                      <Trash2 size={15}/>Delete</button>
                  </div>
                </details>}
              </article>
            ))}
          </div>
          {books.length > 0 && <p className="library-count">
            {filtered.length
              ? 'Showing ' + (filtered.length === books.length ? 'all ' : '') + filtered.length +
                (filtered.length === 1 ? ' novel' : ' novels')
              : 'No novels match your search.'}
          </p>}
          <p className="library-lost">Deleted a novel? <a href="/profile?tab=lost-library">Find it in the Lost Library</a></p>
          {!selected && <button className="add-chapter" aria-label="+ New novel"
            title="New novel" onClick={() => begin('new')}><Plus size={32} /></button>}
          {!!books.length && <FirstWins />}
        </>}
      </div>
      {shareBook && <ShareNovel book={shareBook} close={()=>setShare(undefined)}/>}
      {exportBook && <ExportNovel book={exportBook} close={()=>setExport(undefined)}/>}
      {action === 'new' ? (
        <NewStory save={save} busy={busy} error={error} setCover={setCover}
          close={closeDialog} startImport={() => begin('import')} />
      ) : action && (
        <Dialog title={action === 'delete' ? 'Delete ' + book?.title + '?' : headings[action]}
          className="library-dialog" close={closeDialog}>
          <form className="fields" onSubmit={save}>
            {action === 'delete' ? (
              <p>This moves the novel and its contents to the Lost Library for {plan.name === 'Wanderer' ? 7 : 30} days. Restore it from your profile while space is available.</p>
            ) : <>
              {action === 'import' && <label>
                Text files or CrosSTales bundle
                <input type="file" multiple required accept=".txt,.md,.crosstales" onChange={(e) => {
                  const next = Array.from(e.target.files || []).sort((a, b) =>
                    a.name.localeCompare(b.name, undefined, { numeric: true }))
                  setFiles(next)
                  if (titleField.current && next.length && !titleField.current.value)
                    titleField.current.value = titleOf(next[0])
                }}/>
                <small>{bundle?'The selected content will open as a new novel. Existing books are kept.':'Choose one .crosstales bundle or a set of UTF-8 .txt or .md files. Text files become chapters in file name order.'}</small>
                {files.length > 0 && <small>{files.map(titleOf).join(' → ')}</small>}
              </label>}
              {!bundle && <><label>Novel title
                <input name="title" ref={titleField} autoFocus required maxLength={240}
                  defaultValue={action === 'copy' ? book?.title.slice(0, 233) + ' (copy)' : book?.title}/>
              </label>
              <label>Genre
                <input name="genre" defaultValue={book?.genre} maxLength={100}
                  placeholder="Fantasy, Romance"/>
              </label>
              <label>Synopsis
                <textarea name="synopsis" rows={3} defaultValue={book?.synopsis}
                  placeholder="What is your story about?" />
              </label>
              <label>Cover image
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    e.target.value = ''
                    setBusy(true)
                    setError('')
                    try { setCover(await readCover(file)) }
                    catch (e) { setError(message(e)) }
                    finally { setBusy(false) }
                  }} />
              </label>
              {cover && <div className="flex items-center gap-4">
                <img src={cover} width="68" alt="Cover preview"/>
                <button type="button" className="text-link" onClick={() => setCover(undefined)}>Remove cover</button>
              </div>}</>}
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions">
              <button type="button" disabled={busy} onClick={closeDialog}>
                {action === 'delete' ? 'Keep novel' : 'Cancel'}
              </button>
              <button className="primary" disabled={busy}>
                {busy ? 'Working…' : action === 'edit' ?
                  'Save changes' : action === 'import' ? 'Import novel' : headings[action]}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </main>
  )
}
