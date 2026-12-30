import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { ArrowDown, ArrowUp, BookA, Plus, Scissors, Trash2, X } from 'lucide-react'
import { type Chapter, type Character, type Scene, words } from './model'
import {
  beats,
  contents,
  mergeScenes,
  newScene,
  reorderScenes,
  sceneBreak,
  sceneColors,
  snapshot,
  splitAtBreaks,
} from './scenes'
import './scenes.css'
import { Dialog } from './shared'
import { WritingToolbar, useWritingStyle } from './WritingToolbar'

const WordHelper = lazy(() => import('./words/WordHelper'))

type Operation = 'convert' | 'split' | 'add' | 'merge' | 'delete' | 'flatten'
export default function SceneEditor({
  chapter,
  cast,
  canvas,
  update,
  flush,
  tools,
}: {
  tools?: ReactNode
  chapter: Chapter
  cast: Character[]
  canvas: RefObject<HTMLTextAreaElement | null>
  update: (patch: Partial<Chapter>, sceneText?: boolean) => void
  flush: () => Promise<boolean>
}) {
  const writing = useWritingStyle()
  const scenes = chapter.scenes ?? []
  const [selected, setSelected] = useState(() =>
    new URLSearchParams(location.search).get('scene'),
  )
  const [panel, setPanel] = useState(!!selected)
  const [focus, setFocus] = useState(false)
  const [operation, setOperation] = useState<Operation>()
  const [busy, setBusy] = useState(false)
  const [helping, setHelping] = useState(false)
  const [picked, setPicked] = useState('')
  const helpButton = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<{
    id: string
    start: number
    end: number
  }>()
  const index = Math.max(
    0,
    scenes.findIndex((s) => s.id === selected),
  )
  const current = scenes[index]
  const split = !current && sceneBreak.test(chapter.body)

  function choose(id: string) {
    setSelected(id)
    setPanel(true)
    setSelection(undefined)
    setPicked('')
    const url = new URL(location.href)
    url.searchParams.set('scene', id)
    window.history.replaceState(window.history.state, '', url)
    if (selected === id)
      document
        .getElementById('scene-' + id)
        ?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(() => {
    if (selected)
      document
        .getElementById('scene-' + selected)
        ?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  useEffect(() => {
    if (!focus) return
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [focus])

  function changeScene(id: string, patch: Partial<Scene>) {
    const next = scenes.map((s) => (s.id === id ? { ...s, ...patch } : s))
    update(contents(next), patch.body !== undefined)
  }
  const field = () =>
    current
      ? document.getElementById('scene-' + current.id)?.querySelector('textarea')
      : canvas.current
  /** Changes part of the manuscript, then selects the new text or the range given. */
  function swap(start: number, end: number, text: string, select = [start, start + text.length]) {
    const box = field()
    if (!box) return
    box.focus()
    box.setSelectionRange(start, end)
    // Typed in rather than set as a value, so Ctrl+Z can undo it.
    document.execCommand('insertText', false, text)
    box.setSelectionRange(select[0], select[1])
    // A selection made by code does not reach onSelect.
    setPicked(pickedWord(box))
  }
  function insertText(command: string) {
    const box = field()
    if (!box) return
    const from = box.selectionStart
    const to = box.selectionEnd
    const original = box.value.slice(from, to)
    const replace = command === 'upper' || command === 'lower' || command === 'quote'
    const start = replace ? from : to
    const text = command === 'upper' ? original.toUpperCase()
      : command === 'lower' ? original.toLowerCase()
      : command === 'quote' ? '“' + original + '”'
      : command
    const end = start + text.length
    swap(start, to, text, command === 'quote' ? [start + 1, end - 1] : [replace ? start : end, end])
  }
  /** The selection when it is short enough to be a word. A longer one must not be replaced by one. */
  const pickedWord = (box: HTMLTextAreaElement) => {
    const text = box.value.slice(box.selectionStart, box.selectionEnd)
    return text.length > 60 || text.includes('\n') ? '' : text.trim()
  }
  const pick = (e: SyntheticEvent<HTMLTextAreaElement>) => setPicked(pickedWord(e.currentTarget))
  function placeWord(word: string) {
    const box = field()
    if (!box) return
    const old = pickedWord(box)
    const capital = !!old && old[0] !== old[0].toLowerCase()
    const space = !old && /[^\s“‘"'(—-]$/.test(box.value.slice(0, box.selectionEnd))
    const text = (space ? ' ' : '') + (capital ? word[0].toUpperCase() + word.slice(1) : word)
    // A double-click can also select the space after the word.
    const start = old ? box.value.indexOf(old, box.selectionStart) : box.selectionEnd
    const blank = start + text.indexOf('___')
    swap(start, start + old.length, text, text.includes('___') ? [blank, blank + 3] : undefined)
  }
  function showText(start: number, end: number) {
    const box = field()
    if (!box) return
    // Focusing again scrolls to the cursor, but not to a longer selection.
    box.focus()
    box.setSelectionRange(start, start)
    box.blur()
    box.focus()
    box.setSelectionRange(start, end)
    setPicked(pickedWord(box))
  }
  function move(step: number) {
    const next = reorderScenes(scenes, index, index + step)
    update(contents(next))
    requestAnimationFrame(() => choose(current.id))
  }
  function close() {
    setOperation(undefined)
    setSelection(undefined)
  }
  async function confirm(form: HTMLFormElement) {
    if (busy) return
    const values = new FormData(form)
    const title = String(values.get('title') || '').trim()
    if (operation === 'add' && !title) return
    setBusy(true)
    // Do not convert a stale copy after a failed save.
    if (!(await flush())) {
      setBusy(false)
      close()
      return
    }
    let next = scenes
    let target = current?.id
    if (operation === 'convert' || operation === 'split') {
      next =
        operation === 'split'
          ? splitAtBreaks(chapter.body)
          : [newScene('Scene 1', chapter.body)]
      target = next[0].id
    } else if (operation === 'add') {
      const at = selection ? scenes.findIndex((s) => s.id === selection.id) : -1
      const source = scenes[at]
      const created = newScene(
        title,
        selection && source
          ? source.body.slice(selection.start, selection.end)
          : '',
      )
      next = [...scenes]
      if (selection && source) {
        next[at] = {
          ...source,
          body:
            source.body.slice(0, selection.start) +
            source.body.slice(selection.end),
        }
        next.splice(at + 1, 0, created)
      } else next.push(created)
      target = created.id
    } else if (operation === 'merge') {
      const into = Number(values.get('into'))
      next = mergeScenes(scenes, index, into)
      target = scenes[into].id
    } else if (operation === 'delete') {
      next = scenes.filter((s) => s.id !== current.id)
      target = next[Math.min(index, next.length - 1)]?.id
    } else if (operation === 'flatten') {
      next = []
    }
    const version = next.length
      ? next
      : operation === 'delete'
        ? ''
        : chapter.body
    update({ ...contents(version), history: snapshot(chapter) })
    if (next.length) choose(target)
    else {
      const url = new URL(location.href)
      url.searchParams.delete('scene')
      window.history.replaceState(window.history.state, '', url)
      setSelected(null)
      setFocus(false)
      setPanel(false)
    }
    setBusy(false)
    close()
  }
  const labels = {
    convert: ['Start writing in scenes?', 'Convert chapter'],
    split: ['Split at scene breaks?', 'Convert chapter'],
    add: [
      selection ? 'Move selection to a new scene' : 'New scene',
      'Create scene',
    ],
    merge: ['Merge into another scene', 'Merge scenes'],
    delete: ['Delete this scene?', 'Delete scene'],
    flatten: ['Merge all scenes into one chapter?', 'Convert chapter'],
  }
  return (
    <>
      <WritingToolbar writing={writing} insert={insertText}>
        <button
          ref={helpButton}
          className="writer-command"
          aria-expanded={helping}
          onClick={() => setHelping(!helping)}
        >
          <BookA size={14} />
          Words
        </button>
        {tools}
      </WritingToolbar>
      {helping && (
        <Suspense>
          <WordHelper
            picked={picked}
            text={current?.body ?? chapter.body}
            place={placeWord}
            show={showText}
            swap={swap}
            close={() => {
              setHelping(false)
              helpButton.current?.focus()
            }}
          />
        </Suspense>
      )}
      {!current ? (
        <>
          <div className="scene-tools">
            <button onClick={() => setOperation('convert')}>
              <Plus size={15} />
              Add a scene
            </button>
            <button
              onClick={() => insertText('\n\n***\n\n')}
            >
              Insert scene break
            </button>
            {split && (
              <button onClick={() => setOperation('split')}>
                <Scissors size={15} />
                Split at scene breaks
              </button>
            )}
          </div>
          <textarea
            ref={canvas}
            aria-label="Chapter manuscript"
            className="manuscript"
            style={writing.style}
            placeholder={chapter.description || 'Begin your chapter…'}
            value={chapter.body}
            onSelect={pick}
            onChange={(e) => update({ body: e.target.value })}
          />
        </>
      ) : (
        <>
          <div className="scene-tools scene-tabs">
            {scenes.map((s) => (
              <button
                key={s.id}
                aria-pressed={current.id === s.id}
                onClick={() => choose(s.id)}
              >
                <span style={{ color: sceneColors[s.status] }}>●</span>
                {s.title}
              </button>
            ))}
            <button
              onClick={() => {
                setSelection(undefined)
                setOperation('add')
              }}
            >
              <Plus size={16} />
              Add scene
            </button>
          </div>
          <div className={'scene-workspace' + (panel && !helping ? ' with-details' : '')}>
            <div className="scene-draft">
              {scenes.map((s) => (
                <section
                  id={'scene-' + s.id}
                  key={s.id}
                  className={focus && current.id !== s.id ? 'dim-scene' : ''}
                >
                  <button
                    className="scene-heading"
                    onClick={() => choose(s.id)}
                  >
                    {s.title}
                    <small style={{ color: sceneColors[s.status] }}>
                      {s.status}
                    </small>
                  </button>
                  <textarea
                    className="manuscript"
                    style={writing.style}
                    aria-label={'Manuscript of ' + s.title}
                    placeholder="Write this scene…"
                    value={s.body}
                    onFocus={() => {
                      setSelected(s.id)
                      const url = new URL(location.href)
                      url.searchParams.set('scene', s.id)
                      window.history.replaceState(window.history.state, '', url)
                    }}
                    onSelect={(e) => {
                      pick(e)
                      const { selectionStart: start, selectionEnd: end } =
                        e.currentTarget
                      setSelection(
                        end > start ? { id: s.id, start, end } : undefined,
                      )
                    }}
                    onChange={(e) => {
                      setSelection(undefined)
                      changeScene(s.id, { body: e.target.value })
                    }}
                  />
                  {selection?.id === s.id && (
                    <button
                      className="outline"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setOperation('add')}
                    >
                      Make a scene
                    </button>
                  )}
                </section>
              ))}
            </div>
            {panel && !helping && (
              <aside className="scene-details" aria-label="Scene details">
                <header>
                  <strong>Scene details</strong>
                  <span>{words(current.body)} words</span>
                  <button
                    aria-label="Delete scene"
                    onClick={() => setOperation('delete')}
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    aria-label="Close scene details"
                    onClick={() => {
                      setPanel(false)
                      setFocus(false)
                    }}
                  >
                    <X size={17} />
                  </button>
                </header>
                <label>
                  Scene title
                  <input
                    key={current.id}
                    maxLength={240}
                    defaultValue={current.title}
                    onChange={(e) => {
                      if (e.target.value.trim())
                        changeScene(current.id, {
                          title: e.target.value.trim(),
                        })
                    }}
                    onBlur={(e) => {
                      e.target.value = current.title
                    }}
                  />
                </label>
                <label>
                  Scene status
                  <select
                    aria-label="Scene status"
                    value={current.status}
                    onChange={(e) =>
                      changeScene(current.id, {
                        status: e.target.value as Scene['status'],
                      })
                    }
                  >
                    {Object.keys(sceneColors).map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                </label>
                <div className="scene-order">
                  <span>
                    Scene {index + 1} of {scenes.length}
                  </span>
                  <button
                    disabled={!index}
                    aria-label="Move scene up"
                    onClick={() => move(-1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    disabled={index === scenes.length - 1}
                    aria-label="Move scene down"
                    onClick={() => move(1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                </div>
                <button className="outline" onClick={() => setFocus(!focus)}>
                  {focus ? 'Show all scenes' : 'Focus on this scene'}
                </button>
                <label>
                  Summary
                  <textarea
                    maxLength={500}
                    rows={3}
                    value={current.summary ?? ''}
                    onChange={(e) =>
                      changeScene(current.id, { summary: e.target.value })
                    }
                  />
                </label>
                <label>
                  Point of view
                  <select
                    aria-label="Point of view"
                    value={current.pov ?? ''}
                    onChange={(e) =>
                      changeScene(current.id, { pov: e.target.value })
                    }
                  >
                    <option value="">POV unset</option>
                    {cast.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Location
                  <input
                    maxLength={500}
                    value={current.location ?? ''}
                    onChange={(e) =>
                      changeScene(current.id, { location: e.target.value })
                    }
                  />
                </label>
                <details>
                  <summary>Story detail</summary>
                  {[...beats, 'notes' as const].map((field) => (
                    <label key={field}>
                      {field}
                      <textarea
                        maxLength={500}
                        rows={2}
                        value={current[field] ?? ''}
                        onChange={(e) =>
                          changeScene(current.id, { [field]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </details>
                {scenes.length > 1 && (
                  <button
                    className="text-link"
                    onClick={() => setOperation('merge')}
                  >
                    Merge into another scene…
                  </button>
                )}
                <button
                  className="text-link"
                  onClick={() => setOperation('flatten')}
                >
                  Merge all scenes into one chapter…
                </button>
              </aside>
            )}
          </div>
        </>
      )}
      {operation && (
        <Dialog
          title={labels[operation][0]}
          close={() => {
            if (!busy) close()
          }}
        >
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault()
              void confirm(e.currentTarget)
            }}
          >
            {operation === 'add' ? (
              <label>
                Scene title
                <input
                  name="title"
                  autoFocus
                  required
                  pattern=".*\S.*"
                  maxLength={240}
                />
              </label>
            ) : (
              <>
                {operation === 'merge' && (
                  <label>
                    Keep the details of
                    <select name="into">
                      {scenes.map(
                        (s, i) =>
                          i !== index && (
                            <option key={s.id} value={i}>
                              {s.title}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
                )}
                <p>
                  {operation === 'delete'
                    ? 'This removes the scene and its text.'
                    : operation === 'split'
                      ? 'Each break starts a new scene. Your text stays in reading order.'
                      : operation === 'convert'
                        ? 'Your current manuscript becomes the first scene.'
                        : 'The text will be combined in reading order.'}{' '}
                  A copy will be kept in Versions.
                </p>
              </>
            )}
            <div className="actions">
              <button type="button" disabled={busy} onClick={close}>
                Cancel
              </button>
              <button className="ink" disabled={busy}>
                {busy ? 'Saving…' : labels[operation][1]}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
