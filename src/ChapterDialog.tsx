import { useState } from 'react'
import {
  nextVolume,
  parentsFor,
  putChapter,
  saveVolumes,
  statuses,
  statusOf,
  volumesOf,
  type VolumeEdit,
} from './chapters'
import { newChapter, words, type Chapter, type Novel } from './model'
import { Dialog } from './shared'

const TITLE_WORDS = 10
const DESCRIPTION = 150
const NEW = 'new'
const NONE = 'none'
const namedVolume = (name: string) => 'volume:' + name
type Kind = 'regular' | 'sub' | 'interlude'
const kinds: Record<
  Kind,
  { label: string; add: string; about: string; create: string }
> = {
  regular: {
    label: 'Regular Chapter',
    add: 'Add New Chapter',
    about: 'The next chapter of your novel',
    create: 'Create Chapter',
  },
  sub: {
    label: 'Sub-chapter',
    add: 'Add Sub-chapter',
    about: 'Numbered under another chapter, like 2.1',
    create: 'Create Sub-chapter',
  },
  interlude: {
    label: 'Interlude',
    add: 'Add Interlude',
    about: 'An unnumbered piece before or after a chapter',
    create: 'Create Interlude',
  },
}

export default function ChapterDialog({
  doc,
  chapter,
  parent,
  close,
  change,
  save,
}: {
  doc: Novel
  chapter?: Chapter
  parent?: string
  close: () => void
  change: (next: Novel) => void
  save: (next: Novel, chapter: Chapter) => void
}) {
  const volumes = volumesOf(doc)
  const parents = parentsFor(doc.chapters, chapter?.id)
  const number = nextVolume(volumes)
  const [kind, setKind] = useState<Kind>(
    chapter?.interlude
      ? 'interlude'
      : chapter?.parent || parent
        ? 'sub'
        : 'regular',
  )
  const [under, setUnder] = useState(chapter?.parent ?? parent ?? '')
  const [side, setSide] = useState(chapter?.interlude ?? 'before')
  const [title, setTitle] = useState(chapter?.title ?? '')
  const [managing, setManaging] = useState(false)
  const [chosen, setChosen] = useState(() => {
    const initial = chapter ? chapter.volume : volumes.at(-1)?.title
    return initial ? namedVolume(initial) : chapter ? NONE : NEW
  })
  const [volumeName, setVolumeName] = useState('')
  const [volumeNumber, setVolumeNumber] = useState(String(number))
  const [status, setStatus] = useState(chapter ? statusOf(chapter) : 'Pending')
  const [description, setDescription] = useState(chapter?.description ?? '')
  const [noParent, setNoParent] = useState(false)

  const holdsChapters =
    !!chapter && doc.chapters.some((c) => c.parent === chapter.id)
  const titleWords = words(title)
  // A longer title from an earlier version can stay as it is.
  const longTitle = titleWords > TITLE_WORDS && title !== chapter?.title
  const longDescription = description.length > DESCRIPTION
  const text = kinds[kind]

  function submit() {
    if (longTitle || longDescription) return
    if (kind !== 'regular' && !parents.some((p) => p.chapter.id === under)) {
      setNoParent(true)
      return
    }
    let list = volumes
    let place = chosen.slice('volume:'.length)
    if (kind === 'regular' && chosen === NEW) {
      const at = Math.min(
        9999,
        Math.max(1, Math.trunc(+volumeNumber) || number),
      )
      place = volumeName.trim() || 'Volume ' + at
      if (!volumes.some((v) => v.title === place))
        list = [...volumes, { title: place, number: at }]
    }
    const next: Chapter = {
      ...(chapter ?? newChapter('')),
      title: title.trim() || 'Untitled',
      description: description.trim(),
      volume: place,
      status,
      parent: kind === 'regular' ? undefined : under,
      interlude: kind === 'interlude' ? side : undefined,
      edited: Date.now(),
    }
    save(putChapter(doc, next, list), next)
  }

  return (
    <Dialog
      title={chapter ? 'Edit chapter' : text.add}
      subtitle={chapter ? undefined : text.about}
      className="chapter-dialog"
      close={close}
    >
      <form
        className="chapter-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <fieldset>
          <legend>Chapter type</legend>
          <div className="choice-row">
            {(Object.keys(kinds) as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                disabled={
                  (k !== 'regular' && !parents.length) ||
                  (k === 'interlude' && holdsChapters)
                }
                onClick={() => setKind(k)}
              >
                {kinds[k].label}
              </button>
            ))}
          </div>
          {holdsChapters && (
            <small>
              A chapter with sub-chapters can’t become an interlude.
            </small>
          )}
        </fieldset>
        {kind !== 'regular' && (
          <label>
            <span>Parent chapter</span>
            <select
              value={under}
              aria-invalid={noParent}
              onChange={(e) => {
                setUnder(e.target.value)
                setNoParent(false)
              }}
            >
              <option value="" disabled>
                Select a chapter
              </option>
              {parents.map((p) => (
                <option key={p.chapter.id} value={p.chapter.id}>
                  {p.number} {p.chapter.title}
                </option>
              ))}
            </select>
            {noParent ? (
              <small className="over" role="alert">
                Select a parent chapter.
              </small>
            ) : (
              <small>It stays in the same volume as its parent.</small>
            )}
          </label>
        )}
        {kind === 'interlude' && (
          <fieldset>
            <legend>Placement</legend>
            <div className="choice-row">
              {(['before', 'after'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={side === s}
                  onClick={() => setSide(s)}
                >
                  {s === 'before' ? 'Before the chapter' : 'After the chapter'}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <label>
          <span>Chapter title</span>
          <span className={'counter' + (longTitle ? ' over' : '')}>
            {titleWords}/{TITLE_WORDS} words
          </span>
          <input
            autoFocus
            aria-label="Chapter title"
            aria-invalid={longTitle}
            maxLength={240}
            placeholder="e.g. The Beginning"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {longTitle && (
            <small className="over" role="alert">
              Shorten the title by {titleWords - TITLE_WORDS}{' '}
              {titleWords - TITLE_WORDS === 1 ? 'word' : 'words'}.
            </small>
          )}
        </label>
        {kind === 'regular' && (
          <div className="volume-choice">
            <label>
              <span>Volume</span>
              <select
                aria-label="Volume"
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
              >
                {volumes.map((v) => (
                  <option key={v.title} value={namedVolume(v.title)}>
                    {v.title}
                  </option>
                ))}
                <option value={NEW}>
                  {volumes.length ? '+ New volume' : 'Create first volume'}
                </option>
                <option value={NONE}>No volume</option>
              </select>
            </label>
            {volumes.length > 0 && (
              <button
                type="button"
                className="text-link manage-volumes"
                onClick={() => setManaging(true)}
              >
                Manage volumes
              </button>
            )}
            {chosen === NEW && (
              <div className="new-volume">
                <input
                  aria-label="Volume name"
                  maxLength={80}
                  placeholder={'Volume ' + (volumeNumber || number)}
                  value={volumeName}
                  onChange={(e) => setVolumeName(e.target.value)}
                />
                <label>
                  <span>#</span>
                  <input
                    aria-label="Volume number"
                    type="number"
                    min={1}
                    max={9999}
                    value={volumeNumber}
                    onChange={(e) => setVolumeNumber(e.target.value)}
                  />
                </label>
              </div>
            )}
          </div>
        )}
        {chapter && (
          <label>
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {[...new Set([...statuses.map((s) => s.name), status])].map(
                (s) => (
                  <option key={s}>{s}</option>
                ),
              )}
            </select>
          </label>
        )}
        <label>
          <span>
            Description <i>(optional)</i>
          </span>
          <span className={'counter' + (longDescription ? ' over' : '')}>
            {description.length}/{DESCRIPTION}
          </span>
          <textarea
            aria-label="Chapter description"
            aria-invalid={longDescription}
            rows={4}
            placeholder="What happens in this chapter?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          {longDescription && (
            <small className="over" role="alert">
              Shorten the description by {description.length - DESCRIPTION}{' '}
              {description.length - DESCRIPTION === 1
                ? 'character'
                : 'characters'}
              .
            </small>
          )}
        </label>
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={close}>
            Cancel
          </button>
          <button className="ink" disabled={longTitle || longDescription}>
            {chapter ? 'Save changes' : text.create}
          </button>
        </div>
      </form>
      {managing && (
        <VolumeManager
          doc={doc}
          close={() => setManaging(false)}
          save={(next, edits) => {
            if (chosen !== NONE && chosen !== NEW) {
              const renamed = edits.find(
                (v) => v.was && namedVolume(v.was) === chosen,
              )
              setChosen(renamed ? namedVolume(renamed.title) : NONE)
            }
            change(next)
            setManaging(false)
          }}
        />
      )}
    </Dialog>
  )
}

export function VolumeManager({
  doc,
  close,
  save,
}: {
  doc: Novel
  close: () => void
  save: (next: Novel, edits: VolumeEdit[]) => void
}) {
  const [rows, setRows] = useState<VolumeEdit[]>(() =>
    volumesOf(doc).map((v) => ({ ...v, was: v.title })),
  )
  const change = (was: string | undefined, next: Partial<VolumeEdit>) =>
    setRows(rows.map((r) => (r.was === was ? { ...r, ...next } : r)))
  const names = rows.map((r) => r.title.trim())
  const problem = names.some((n) => !n)
    ? 'Give every volume a name.'
    : new Set(names).size < names.length
      ? 'Give each volume a different name.'
      : ''
  return (
    <Dialog
      title="Manage volumes"
      subtitle="Change a number to move that volume’s chapters with it."
      className="chapter-dialog"
      close={close}
    >
      <form
        className="chapter-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (problem) return
          const edits = rows.map((r) => ({
            ...r,
            title: r.title.trim(),
            number: Math.min(9999, Math.max(1, Math.trunc(r.number) || 1)),
          }))
          save(saveVolumes(doc, edits), edits)
        }}
      >
        {rows.map((r) => (
          <div className="volume-row" key={r.was}>
            <input
              type="number"
              min={1}
              max={9999}
              aria-label={'Number of ' + r.was}
              value={r.number || ''}
              onChange={(e) => change(r.was, { number: +e.target.value })}
            />
            <input
              aria-label={'Name of ' + r.was}
              maxLength={Math.max(80, r.was?.length ?? 0)}
              value={r.title}
              onChange={(e) => change(r.was, { title: e.target.value })}
            />
            <button
              type="button"
              className="ghost"
              aria-label={'Remove ' + r.was}
              onClick={() => setRows(rows.filter((x) => x.was !== r.was))}
            >
              Remove
            </button>
          </div>
        ))}
        <p className="volume-note">
          Removing a volume keeps its chapters and marks them Unassigned.
        </p>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={close}>
            Cancel
          </button>
          <button className="ink" disabled={!!problem}>
            Save volumes
          </button>
        </div>
      </form>
    </Dialog>
  )
}
