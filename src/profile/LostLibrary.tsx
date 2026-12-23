import { useState } from 'react'
import { BookOpen, Library, RotateCcw, Search } from 'lucide-react'
import { api, type RecordData } from '../model'
import { restoreChapters } from '../chapters'
import { readBoards, withBoards } from '../moodboard/storage'
import { Heading, Loading, useResource, useAction, date } from './shared'

type Item = {
  id: string | number
  kind: string
  title: string
  novel: string
  source: string | null
  count?: number
  deleted: number
  expires?: number
}
type Shelf = { days: number; capacity: number; items: Item[] }
async function restore(item: Item) {
  if (typeof item.id === 'number') {
    await api('account/shelf', 'POST', { id: item.id })
    return
  }
  const path = 'novels/' + item.novel
  const { revision, document: doc } = await api<RecordData>(path)
  let document = doc
  if (item.kind === 'Chapter') {
    const index =
      doc.trash?.findIndex((batch) => 'chapter-' + batch.deleted === item.id) ??
      -1
    if (index < 0) throw Error('This chapter is no longer in the trash.')
    document = restoreChapters(doc, index)
  } else {
    const boards = readBoards(doc.pins)
    if (!boards.some((b) => 'board-' + b.id === item.id && b.deleted))
      throw Error('This moodboard is no longer in the trash.')
    document = withBoards(
      doc,
      boards.map((b) =>
        'board-' + b.id === item.id ? { ...b, deleted: undefined } : b,
      ),
    )
  }
  await api(path, 'PUT', { revision, document })
}

export default function LostLibrary({
  refresh,
}: {
  refresh: () => Promise<void>
}) {
  const { data, reload, error } = useResource<Shelf>('account/shelf')
  const [type, select] = useState('All')
  const [search, query] = useState('')
  const { busy, run, notice } = useAction()
  if (!data) return <Loading error={error} retry={reload} />
  const { days, capacity, items } = data
  const used = items.filter((i) => i.expires).length
  const shown = items
    .filter(
      (i) =>
        (type === 'All' || type === i.kind) &&
        (i.title + ' ' + (i.source || ''))
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => b.deleted - a.deleted)
  return (
    <>
      <Heading title="Lost Library">
        Bring deleted work back to the novel it came from.
      </Heading>
      <div className="pf-hero pf-library">
        <div>
          <span>Recovery shelf</span>
          <h2>
            {used} of {capacity} places
          </h2>
          <p>
            Saved for up to {days} days. When the shelf fills, the oldest item
            leaves first.
          </p>
        </div>
        <div className="pf-spines" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <i
              key={i}
              style={{
                height: 52 + ((i * 31) % 44) + '%',
                animationDelay: i * 15 + 'ms',
              }}
            />
          ))}
        </div>
      </div>
      <p className="pf-caption">
        Chapters and moodboards stay in each novel’s own trash and don’t count
        toward this limit.
      </p>
      <h2 className="pf-rule">On the shelves</h2>
      <div className="pf-card">
        <div className="pf-search">
          <span className="pf-field-icon">
            <input
              aria-label="Search deleted items"
              placeholder="Search by title or novel"
              type="search"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
            <Search size={16} />
          </span>
          <select
            value={type}
            aria-label="Filter by type"
            onChange={(e) => select(e.target.value)}
          >
            <option value="All">All types</option>
            {[
              'Novel',
              'Chapter',
              'Scene',
              'Character',
              'Note',
              'Moodboard',
              'Volume',
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {notice}
        {error && <Loading error={error} retry={reload} />}
        {shown.length ? (
          shown.map((i) => {
            const blocked = !i.source && i.kind !== 'Novel'
            const remaining = i.expires
              ? Math.max(1, Math.ceil((i.expires - Date.now() / 1000) / 86400))
              : 0
            return (
              <div className="pf-row" key={i.novel + '-' + i.id}>
                <BookOpen />
                <div>
                  <strong>
                    {i.title}
                    {(i.count || 0) > 1 ? ' + ' + (i.count! - 1) + ' more' : ''}
                  </strong>
                  <p>
                    {i.kind} {i.source && ' · ' + i.source} · {date(i.deleted)}{' '}
                    ·{' '}
                    {remaining
                      ? remaining +
                        ' day' +
                        (remaining > 1 ? 's' : '') +
                        ' left'
                      : 'Novel trash'}
                  </p>
                </div>
                <button
                  className="pf-btn"
                  disabled={busy || blocked}
                  onClick={() =>
                    run(async () => {
                      await restore(i)
                      reload()
                      await refresh()
                    }, i.kind + ' restored.')
                  }
                >
                  <RotateCcw />
                  {blocked ? 'Restore novel first' : 'Restore'}
                </button>
              </div>
            )
          })
        ) : (
          <div className="pf-empty">
            <Library />
            <h3>
              {items.length ? 'No matching items' : 'Your shelves are empty'}
            </h3>
            <p>
              {items.length
                ? 'Try another title or item type.'
                : 'Deleted novels, chapters, characters and notes will appear here.'}
            </p>
          </div>
        )}
      </div>
    </>
  )
}
