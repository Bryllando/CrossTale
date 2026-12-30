import { Star } from 'lucide-react'
import { api, uid } from '../model'
import { useAction, useResource } from '../profile/shared'

export type SavedWord = { id: string; revision: number; word: string; meaning: string }

/** The author's own word list. It follows the account into every novel. */
export function useSavedWords() {
  const { data, set, error, reload } = useResource<SavedWord[]>('studio/words')
  const { busy, run, notice } = useAction()
  const list = data ?? []
  const find = (word: string) => list.find((w) => w.word.toLowerCase() === word.trim().toLowerCase())
  async function put(word: string, meaning: string, old?: SavedWord) {
    const next = await api<SavedWord>('studio/words', 'PUT', {
      id: old?.id ?? uid(),
      revision: old?.revision ?? 0,
      word: word.trim(),
      meaning: meaning.trim().slice(0, 500),
    })
    set((now = []) => (old ? now.map((w) => (w.id === old.id ? next : w)) : [next, ...now]))
  }
  async function drop(item: SavedWord) {
    await api(`studio/words/${item.id}/${item.revision}`, 'DELETE')
    set((now = []) => now.filter((w) => w.id !== item.id))
  }
  return { list, ready: !!data, error, reload, find, put, drop, busy, run, notice }
}
export type Saved = ReturnType<typeof useSavedWords>

export function Keep({ word, meaning, saved }: { word: string; meaning: string; saved: Saved }) {
  const item = saved.find(word)
  return (
    <button
      aria-label={`Keep ${word} in My words`}
      aria-pressed={!!item}
      disabled={!saved.ready || saved.busy}
      onClick={() => void saved.run(() => (item ? saved.drop(item) : saved.put(word, meaning)))}
    >
      <Star size={15} fill={item ? 'currentColor' : 'none'} />
    </button>
  )
}

export type Placing = { picked: string; use: (word: string) => void }
export function Place({ word, picked, use }: Placing & { word: string }) {
  if (picked.toLowerCase() === word.toLowerCase()) return null
  const action = picked ? 'Replace' : 'Insert'
  return (
    <button
      aria-label={action + ' ' + (picked ? picked + ' with ' : '') + word}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => use(word)}
    >
      {action}
    </button>
  )
}
