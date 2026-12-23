import { useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { Dialog } from '../shared'
import { newChapter, uid, type Novel } from '../model'
import type { StoryKind } from './board'

const labels = { character: 'Character', note: 'Note', chapter: 'Chapter' }
export default function StoryPicker({
  doc,
  kind,
  close,
  add,
}: {
  doc: Novel
  kind: StoryKind
  close: () => void
  add: (ids: string[], updated?: Novel) => void
}) {
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const entries =
    kind === 'character'
      ? doc.characters
      : kind === 'note'
        ? doc.notes
        : doc.chapters
  const filtered = entries.filter((entry) =>
    ('name' in entry ? entry.name : entry.title)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  const all =
    filtered.length > 0 && filtered.every((item) => selected.includes(item.id))
  const title = labels[kind]
  return (
    <Dialog
      title={'Add ' + title}
      subtitle="To your board"
      className="mb-dialog mb-picker"
      close={close}
    >
      <div className="mb-options">
        <button aria-pressed={!creating} onClick={() => setCreating(false)}>
          Select Existing
        </button>
        <button aria-pressed={creating} onClick={() => setCreating(true)}>
          Create New
        </button>
      </div>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault()
          if (!creating) {
            if (selected.length) add(selected)
            return
          }
          const form = new FormData(e.currentTarget)
          const name = String(form.get('title')).trim()
          const details = String(form.get('details')).trim()
          if (!name) return
          const id = uid()
          const next = { ...doc }
          if (kind === 'character')
            next.characters = [
              ...doc.characters,
              { id, name, role: String(form.get('role')).trim(), bio: details },
            ]
          if (kind === 'note')
            next.notes = [
              ...doc.notes,
              {
                id,
                title: name,
                category: 'Note',
                pinned: false,
                body: details,
              },
            ]
          if (kind === 'chapter')
            next.chapters = [
              ...doc.chapters,
              { ...newChapter(name), id, description: details },
            ]
          add([id], next)
        }}
      >
        {creating ? (
          <>
            <label>
              {kind === 'character' ? 'Character name' : 'Title'}
              <input
                autoFocus
                required
                maxLength={240}
                name="title"
                pattern=".*\S.*"
              />
            </label>
            {kind === 'character' && (
              <label>
                Role
                <input name="role" />
              </label>
            )}
            <label>
              {kind === 'character' ? 'Profile' : 'Description'}
              <textarea
                rows={3}
                name="details"
                maxLength={kind === 'chapter' ? 150 : undefined}
              />
            </label>
          </>
        ) : (
          <>
            <div className="mb-find">
              <Search size={16} />
              <input
                type="search"
                autoFocus
                placeholder={'Search ' + kind + 's...'}
                aria-label={'Search ' + kind + 's'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                type="button"
                onClick={() =>
                  setSelected(all ? [] : filtered.map((item) => item.id))
                }
              >
                {all ? 'Clear all' : 'Select all'}
              </button>
            </div>
            <div className="mb-pick-items">
              {filtered.map((item) => {
                const chosen = selected.includes(item.id)
                return (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={chosen}
                    onClick={() =>
                      setSelected(
                        chosen
                          ? selected.filter((id) => id !== item.id)
                          : [...selected, item.id],
                      )
                    }
                  >
                    <span>{'name' in item ? item.name : item.title}</span>
                    <small>
                      {'role' in item
                        ? item.role
                        : 'category' in item
                          ? item.category
                          : item.status}
                    </small>
                    {chosen && <Check size={16} />}
                  </button>
                )
              })}
              {!filtered.length && (
                <p>
                  {search
                    ? 'No matching ' + kind + 's.'
                    : 'No ' + kind + 's found for this novel.'}
                </p>
              )}
            </div>
          </>
        )}
        <footer>
          {!creating && (
            <span>
              {selected.length
                ? selected.length + ' selected'
                : 'Select ' + kind + 's above'}
            </span>
          )}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            type="submit"
            disabled={!creating && !selected.length}
          >
            <Plus size={15} />
            {creating ? 'Create and Add' : 'Add to Board'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
