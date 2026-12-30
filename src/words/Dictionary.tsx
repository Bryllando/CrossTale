import { useEffect, useState } from 'react'
import { useResource } from '../profile/shared'
import { plain } from './find'
import { Keep, Place, type Placing, type Saved } from './parts'

const relations = {
  same: 'Same meaning',
  near: 'Close to it',
  exact: 'More exact',
  wider: 'More general',
  opposite: 'Opposite',
}
type Sense = Record<keyof typeof relations, string[]> & {
  kind: string
  meaning: string
  example: string
  label: string
}
type Found = { word: string; level: string; senses: Sense[] }
type Props = Placing & {
  word: string
  saved: Saved
  look: (word: string) => void
  /** Words shown above with their own buttons. */
  listed: string[]
  /** Offers to write a meaning when no list has the word. */
  missing?: () => void
}

/** Waits for a pause in typing, then looks the word up. */
export default function Dictionary(props: Props) {
  const [word, ask] = useState(props.word)
  useEffect(() => {
    const wait = setTimeout(() => ask(props.word), 250)
    return () => clearTimeout(wait)
  }, [props.word])
  return <Results key={word} {...props} word={word} />
}

/** Two of each kind, so the noun "walk" does not hide the verb. */
const main = (senses: Sense[]) =>
  senses.filter((s, i) => senses.slice(0, i).filter((other) => other.kind === s.kind).length < 2)

function Results({ word, saved, look, listed, missing, ...placing }: Props) {
  const { data, error, reload } = useResource<Found[]>('words/' + encodeURIComponent(plain(word)))
  const [all, showAll] = useState(false)
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={reload}>Try again</button>
      </p>
    )
  if (!data) return <p role="status">Looking up “{word}”…</p>
  if (!data.length)
    return missing ? (
      <section>
        <p>“{word}” is not in the dictionary. It may be a name, or a word you made up.</p>
        <button className="word-add" onClick={missing}>Write its meaning in My words</button>
      </section>
    ) : null
  return (
    <section>
      <h4>Dictionary</h4>
      {data.map((found) => (
        <div className="word-entry" key={found.word}>
          <div>
            <strong>{found.word}</strong>
            <small>{found.level}</small>
            {!listed.includes(found.word) && (
              <>
                <Keep word={found.word} meaning={found.senses[0]?.meaning ?? ''} saved={saved} />
                <Place word={found.word} {...placing} />
              </>
            )}
          </div>
          {plain(found.word) !== plain(word) && (
            <p>“{word}” is a form of “{found.word}”. Change the ending of a new word to fit your sentence.</p>
          )}
          {found.level === 'Rare' && <p>Many readers may not know this word. Let the scene make it clear.</p>}
          <ol>
            {(all ? found.senses : main(found.senses)).map((s, i) => (
              <li key={i}>
                <small>{s.kind}{s.label && ' · ' + s.label}</small>
                <p>{s.meaning}</p>
                {s.example && <q>{s.example}</q>}
                {(Object.keys(relations) as (keyof typeof relations)[]).map(
                  (r) =>
                    s[r].length > 0 && (
                      <div className="word-lists" key={r}>
                        <b>{relations[r]}</b>
                        {s[r].map((other) => (
                          <button key={other} onClick={() => look(other)}>{other}</button>
                        ))}
                      </div>
                    ),
                )}
              </li>
            ))}
          </ol>
          {!all && found.senses.length > main(found.senses).length && (
            <button className="word-add" onClick={() => showAll(true)}>
              Show all {found.senses.length} meanings
            </button>
          )}
        </div>
      ))}
      <p className="word-credit">
        Meanings: <a href="https://en-word.net" target="_blank" rel="noreferrer">Open English WordNet</a>, CC BY 4.0.
        Common or rare: Google Books counts from{' '}
        <a href="https://github.com/hackerb9/gwordlist" target="_blank" rel="noreferrer">gwordlist</a>, CC BY 3.0.
      </p>
    </section>
  )
}
