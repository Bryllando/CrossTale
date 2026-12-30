import { useEffect, useState } from 'react'
import { api } from '../model'
import { useAction } from '../profile/shared'
import { novelWord, plain, vocabulary } from './find'
import { Keep, Place, type Placing, type Saved, type SavedWord } from './parts'

type Lesson = { word: string; level: string; meaning: string; sentence: string }
type Draft = { word: string; meaning: string; old?: SavedWord }

export default function MyWords({ saved, look, start, ...placing }: Placing & {
  saved: Saved
  look: (word: string) => void
  /** A word brought here to be explained. */
  start: string
}) {
  const [draft, write] = useState<Draft>({ word: '', meaning: '' })
  const [adding, open] = useState(false)
  useEffect(() => {
    if (!start) return
    write({ word: start, meaning: '' })
    open(true)
  }, [start])
  const [removed, setRemoved] = useState<SavedWord>()
  const same = saved.find(draft.word)
  const taken = !!same && same.id !== draft.old?.id
  return (
    <>
      <details open={adding} onToggle={(e) => open(e.currentTarget.open)}>
        <summary>{draft.old ? 'Change a word' : 'Add a word'}</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!draft.word.trim() || taken) return
            void saved.run(async () => {
              await saved.put(draft.word, draft.meaning, draft.old)
              write({ word: '', meaning: '' })
              open(false)
            })
          }}
        >
          <label>
            Word or phrase
            <input required pattern=".*\S.*" maxLength={240} value={draft.word}
              onChange={(e) => write({ ...draft, word: e.target.value })} />
          </label>
          <label>
            Meaning or note, in any language
            <textarea rows={3} maxLength={500} value={draft.meaning}
              onChange={(e) => write({ ...draft, meaning: e.target.value })} />
          </label>
          {taken && <p role="alert">This word is already in your list.</p>}
          <button disabled={!saved.ready || saved.busy || taken}>Save word</button>
        </form>
      </details>
      <Lessons saved={saved} look={look} />
      <section>
        <h4>Saved words{saved.list.length > 0 && ' (' + saved.list.length + ')'}</h4>
        {removed && (
          <p role="status">
            “{removed.word}” was removed.{' '}
            <button
              className="word-add"
              disabled={saved.busy}
              onClick={() => void saved.run(async () => {
                await saved.put(removed.word, removed.meaning)
                setRemoved(undefined)
              })}
            >
              Undo
            </button>
          </p>
        )}
        {saved.error && (
          <p role="alert">{saved.error} <button onClick={saved.reload}>Try again</button></p>
        )}
        {saved.ready && !saved.list.length && (
          <p>Choose the star beside any word to keep it here. Your list follows you into every novel.</p>
        )}
        <ul>
          {saved.list.map((item) => (
            <li key={item.id}>
              <div>
                <strong><button onClick={() => look(item.word)}>{item.word}</button></strong>
                <Place word={item.word} {...placing} />
              </div>
              {item.meaning && <p>{item.meaning}</p>}
              <div>
                <button
                  aria-label={'Edit ' + item.word}
                  onClick={() => {
                    write({ word: item.word, meaning: item.meaning, old: item })
                    open(true)
                  }}
                >
                  Edit
                </button>
                <button
                  aria-label={'Remove ' + item.word}
                  disabled={saved.busy}
                  onClick={() => void saved.run(async () => {
                    await saved.drop(item)
                    setRemoved(item)
                    if (draft.old?.id === item.id) write({ word: '', meaning: '' })
                  })}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** Picks the harder words out of a pasted text and explains them. */
function Lessons({ saved, look }: { saved: Saved; look: (word: string) => void }) {
  const [text, paste] = useState('')
  const [lessons, teach] = useState<Lesson[]>()
  const { busy, run, notice } = useAction()
  async function read() {
    const seen = vocabulary(text)
    const words = [...seen.keys()]
    const found = words.length
      ? await api<(Omit<Lesson, 'sentence'> & { text: string })[]>('words', 'POST', { words: words.map(plain) })
      : []
    const known = new Map(found.map((f) => [f.text, f]))
    const next = new Map<string, Lesson>()
    for (const [word, sentence] of seen) {
      // Our own explanation is simpler than the dictionary's.
      const own = novelWord(word)
      const other = known.get(plain(word))
      const name = own?.[0] ?? other?.word
      if (name && !next.has(name))
        next.set(name, { word: name, level: other?.level ?? '', meaning: own?.[1] ?? other!.meaning, sentence })
    }
    teach([...next.values()])
  }
  return (
    <details>
      <summary>Learn from a text</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(read)
        }}
      >
        <label>
          Paste a page you admire
          <textarea required rows={5} maxLength={60000} value={text} onChange={(e) => paste(e.target.value)} />
        </label>
        <p>The text is only read, never saved. Learn the words, then write your own sentences.</p>
        <button disabled={busy}>{busy ? 'Reading…' : 'Find words to learn'}</button>
        {notice}
      </form>
      {lessons && (
        <section aria-label="Words to learn">
          <h4>{lessons.length ? lessons.length + (lessons.length === 1 ? ' word' : ' words') + ' to learn' : 'No harder words in this text'}</h4>
          <ul>
            {lessons.map((l) => (
              <li key={l.word}>
                <div>
                  <strong><button onClick={() => look(l.word)}>{l.word}</button></strong>
                  {l.level && <small>{l.level}</small>}
                  <Keep word={l.word} meaning={l.meaning} saved={saved} />
                </div>
                <p>{l.meaning}</p>
                <q>{l.sentence}</q>
              </li>
            ))}
          </ul>
        </section>
      )}
    </details>
  )
}
