import { groups, type Entry, type Section } from './content'

/** The spelling the dictionary uses: small letters, plain apostrophes and no accents. */
export const plain = (word: string) =>
  word.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'")

const entries: Entry[] = groups.flatMap((g) => g.sections.flatMap((s) => s.entries))

/** Lets "whispering" find "whispered", "alleys" find "alley" and "silk" find "silken". */
function stem(word: string) {
  const short = word.replace(/(?<!s)s$/, '').replace(/(?:ing|ed|en|ie|e|y)$/, '')
  return short.length > 2 ? short : word
}

/** Looks up a word, a feeling or a kind of place. Exact words come first. */
export function find(query: string): Section[] {
  const text = query.trim().toLowerCase()
  const terms = text.match(/[\p{L}’'-]+/gu) ?? []
  if (text.length < 2 || !terms.length) return []
  const stems = terms.map(stem)
  const exact = entries.filter(([word]) => word.toLowerCase() === text || stems.includes(stem(word.toLowerCase())))
  const named = groups.filter((g) => g.name.toLowerCase() === text || g.forms?.includes(text))
  const near = entries.filter((e) => !exact.includes(e) && (' ' + e[0] + ' ' + e[1]).toLowerCase().includes(' ' + text))
  // A group already lists its own words.
  const listed = new Set(named.flatMap((g) => g.sections.flatMap((s) => s.entries)))
  return [
    { title: 'Meaning', entries: exact.filter((e) => !listed.has(e)) },
    ...named.flatMap((g) => g.sections),
    // A word found in this many meanings, like "the", is too ordinary to help.
    { title: 'Related words', entries: named.length || near.length > 25 ? [] : near },
  ].filter((s) => s.entries.length)
}

const novelWords = new Map(
  groups.filter((g) => g.kind === 'Novel words').flatMap((g) => g.sections[0].entries).map((e) => [stem(e[0]), e]),
)
export const novelWord = (word: string) => novelWords.get(stem(word))

/** Each different word of a text with the first sentence that uses it. Names are left out. */
export function vocabulary(text: string): Map<string, string> {
  const seen = new Map<string, { sentence: string; name: boolean; inside: boolean }>()
  for (const [sentence] of text.matchAll(/[^.!?…\n]+(?:[.!?…]+[”"’')]*)?/gu)) {
    for (const m of sentence.matchAll(/\p{L}[\p{L}’'-]*/gu)) {
      const word = m[0].replace(/[’']s$|[’'-]+$/u, '').toLowerCase()
      if (word.length < 3) continue
      const capital = m[0][0] !== m[0][0].toLowerCase()
      // The first word of a sentence or a quotation has a capital anyway.
      const first = !/\p{L}/u.test(sentence.slice(0, m.index)) || /[“"]$/.test(sentence.slice(0, m.index))
      const known = seen.get(word) ?? { sentence: sentence.trim(), name: true, inside: false }
      seen.set(word, { ...known, name: known.name && capital, inside: known.inside || !first })
    }
  }
  return new Map([...seen].filter(([, w]) => !(w.name && w.inside)).map(([word, w]) => [word, w.sentence]))
}
