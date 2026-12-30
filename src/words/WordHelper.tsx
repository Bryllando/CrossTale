import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { check, kinds, type Finding } from './check'
import { groups, links, patterns, rewrites, type Entry, type Section } from './content'
import Dictionary from './Dictionary'
import { find } from './find'
import MyWords from './MyWords'
import { Keep, Place, useSavedWords, type Placing, type Saved } from './parts'
import './words.css'

type Props = {
  /** The word selected in the manuscript, if there is one. */
  picked: string
  text: string
  place: (word: string) => void
  show: (start: number, end: number) => void
  swap: (start: number, end: number, text: string) => void
  close: () => void
}
const tabs = ['Find', 'Sentences', 'Check', 'My words'] as const

export default function WordHelper({ picked, text, place, show, swap, close }: Props) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Find')
  const [query, setQuery] = useState(picked)
  // A word with no meaning yet, on its way to My words.
  const [unknown, setUnknown] = useState('')
  const saved = useSavedWords()
  const placed = useRef('')
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The new word stays selected. Looking it up would lose the list it came from.
    if (/\p{L}/u.test(picked) && picked.toLowerCase() !== placed.current.toLowerCase()) setQuery(picked)
  }, [picked])
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [tab, query])
  function use(word: string) {
    placed.current = word
    place(word)
  }
  const list = (sections: Section[]) =>
    sections.map((s) => (
      <section key={s.title}>
        <h4>{s.title}</h4>
        {s.note && <p>{s.note}</p>}
        <ul>
          {s.entries.map((entry) => (
            <Word key={entry[0]} entry={entry} picked={picked} use={use} saved={saved} />
          ))}
        </ul>
      </section>
    ))
  function look(word: string) {
    setQuery(word)
    setTab('Find')
  }
  const results = find(query)
  const word = query.trim()

  return (
    <aside
      className="word-panel"
      aria-label="Words"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <header>
        <strong>Words</strong>
        <button aria-label="Close words" onClick={close}>
          <X size={17} />
        </button>
      </header>
      <div className="word-tabs" role="group" aria-label="Word tools">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              setUnknown('')
              setTab(t)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="word-body" ref={body}>
        {saved.notice}
        {tab === 'Find' && (
          <>
            <input
              type="search"
              aria-label="Search words"
              placeholder="Try nervous, said or misty"
              maxLength={60}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {word ? (
              <>
                <button className="word-back" onClick={() => setQuery('')}>
                  <ArrowLeft size={14} />
                  All lists
                </button>
                {list(results)}
                <Dictionary
                  word={word}
                  picked={picked}
                  use={use}
                  look={look}
                  saved={saved}
                  listed={results.flatMap((s) => s.entries.map(([w]) => w))}
                  missing={results.length ? undefined : () => {
                    setUnknown(word)
                    setTab('My words')
                  }}
                />
              </>
            ) : (
              <>
                <p>Select or type any word to see its meaning, or open a list.</p>
                {(['Feelings', 'Novel words', 'Instead of'] as const).map((kind) => (
                  <section key={kind}>
                    <h4>{kind}</h4>
                    <div className="word-lists">
                      {groups
                        .filter((g) => g.kind === kind)
                        .map((g) => (
                          <button key={g.name} onClick={() => setQuery(g.name)}>
                            {g.name}
                          </button>
                        ))}
                    </div>
                  </section>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'Sentences' && (
          <>
            {list(patterns)}
            <section>
              <h4>Show, don’t tell</h4>
              <p>Learn the idea, then write your own.</p>
              <ul>
                {rewrites.map(([plain, better, why]) => (
                  <li key={plain}>
                    <s>{plain}</s>
                    <q>{better}</q>
                    <p>{why}</p>
                  </li>
                ))}
              </ul>
            </section>
            {list(links)}
          </>
        )}
        {tab === 'Check' && <Check text={text} show={show} swap={swap} />}
        {/* Stays on the page, so a pasted text is still there after looking up a word. */}
        <div className="word-mine" hidden={tab !== 'My words'}>
          <MyWords saved={saved} look={look} picked={picked} use={use} start={unknown} />
        </div>
      </div>
    </aside>
  )
}

function Word({ entry, saved, ...placing }: Placing & { entry: Entry; saved: Saved }) {
  const [word, meaning, example, also, careful] = entry
  return (
    <li>
      <div>
        <strong>{word}</strong>
        <Keep word={word} meaning={meaning} saved={saved} />
        <Place word={word} {...placing} />
      </div>
      <p>{meaning}</p>
      <q>{example}</q>
      {also && <p><b>Also:</b> {also}</p>}
      {careful && <p><b>Careful:</b> {careful}</p>}
    </li>
  )
}

function Check({ text, show, swap }: Pick<Props, 'text' | 'show' | 'swap'>) {
  const findings = useMemo(() => check(text), [text])
  const [last, setLast] = useState({ key: '', nth: 0 })
  function next(f: Finding) {
    const key = f.kind + f.text
    const nth = last.key === key ? (last.nth + 1) % f.spots.length : 0
    setLast({ key, nth })
    show(...f.spots[nth])
  }
  return (
    <>
      <p>
        {findings.length
          ? 'These are suggestions. Keep any word you chose on purpose.'
          : 'Nothing to point out here.'}
      </p>
      {(Object.keys(kinds) as Finding['kind'][]).map((kind) => {
        const rows = findings.filter((f) => f.kind === kind)
        return (
          rows.length > 0 && (
            <section key={kind}>
              <h4>{kinds[kind][0]}</h4>
              <p>{kinds[kind][1]}</p>
              <ul>
                {rows.map((f) => (
                  <li key={f.text}>
                    <div>
                      <strong>
                        {f.text}
                        {f.fix && <><ArrowRight size={13} aria-label="becomes" />{f.fix}</>}
                      </strong>
                      <button aria-label={'Show ' + f.text} onClick={() => next(f)}>
                        {last.key === f.kind + f.text && f.spots.length > 1
                          ? last.nth + 1 + ' of ' + f.spots.length
                          : f.spots.length > 1
                            ? 'Show ' + f.spots.length
                            : 'Show'}
                      </button>
                      {f.fix && (
                        <button aria-label={'Fix ' + f.text} onClick={() => swap(...f.spots[0], f.fix!)}>
                          Fix
                        </button>
                      )}
                    </div>
                    {f.why && <p>{f.why}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )
        )
      })}
    </>
  )
}
