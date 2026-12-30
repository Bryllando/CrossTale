export const kinds = {
  blank: ['Blanks to fill', 'These are left from a sentence pattern.'],
  fix: ['Likely mistakes', 'Read each one before you fix it.'],
  weak: ['Weak words', 'Try the sentence without it, or use one exact word: “very tired” becomes “exhausted”.'],
  filter: ['Words that add distance', '“She heard the door creak” can be “The door creaked”.'],
  adverb: ['Adverbs after speech', 'Let the words or an action show it: “said quietly” becomes “whispered”.'],
  repeat: ['Repeated close together', 'The same word three or more times within 80 words.'],
  start: ['Same beginning', 'Three or more sentences in a row start the same way.'],
  long: ['Long sentences', 'More than 40 words. Read it aloud. If you run out of breath, split it.'],
} as const
export type Finding = {
  kind: keyof typeof kinds
  text: string
  spots: [start: number, end: number][]
  fix?: string
  why?: string
}

const edge = "(?<![\\p{L}\\p{N}’'-])"
const stop = "(?![\\p{L}\\p{N}’'-])"
const match = (body: string, flags = 'giu') => new RegExp(edge + '(?:' + body + ')' + stop, flags)

const mistakes: [RegExp, (found: string) => string, string][] = [
  [match('(the|an?|and|of|to|in|is|was|were|are|it|he|she|they|we|his|for|with|at|on|but|as|my|your|their|from|be) +\\1'), (s) => s.split(' ')[0], 'The same word is there twice.'],
  [match('(?:could|should|would|might|must) of(?! course)'), (s) => s.slice(0, -2) + 'have', '“Could’ve” sounds like “could of”, but it is short for “could have”.'],
  [match('alot'), (s) => s[0] + ' lot', '“A lot” is two words.'],
  [match('(?:more|less|rather) then(?= \\p{L})'), (s) => s.slice(0, -2) + 'an', '“Than” compares two things. “Then” is about time.'],
  [match('(?:was|were|is|are|am|not) suppose to'), (s) => s.slice(0, -3) + 'd to', 'It is “supposed to”, with a d.'],
  [match('your welcome(?=[.,!])'), (s) => s[0] + 'ou’re welcome', '“You’re” is short for “you are”.'],
  // Only sure cases: "a uniform", "a European" and "a one-way" keep "a".
  [match('a (?!(?:one|once|eu\\p{L}*|is|in|and|or|of|on|as|at|are|if|it)' + stop + ')(?:[aeio]|un(?!i))\\p{L}+'), (s) => s[0] + 'n' + s.slice(1), 'Use “an” before a vowel sound.'],
  [new RegExp(edge + "i(?=[ ’'])", 'gu'), () => 'I', '“I” is always a capital letter.'],
  [/\p{L}+ +(?:[,;!?]|\.(?!\.))(?!\p{L})/gu, (s) => s.replace(/ +/, ''), 'No space before this mark.'],
]
const styles: [Finding['kind'], RegExp][] = [
  ['blank', /___/g],
  ['weak', match('very|really|just|quite|suddenly|somewhat|a bit|(?:began|started) to')],
  ['filter', match('(?:I|he|she|they|we) (?:felt|saw|heard|noticed|reali[sz]ed|watched|wondered)')],
  ['adverb', match('(?:said|asked|replied|answered|whispered|shouted) \\p{L}+ly')],
]
// Words too ordinary to count as repetition.
const common = new Set(
  ('about above after again against almost along already always among another around because been before behind being below ' +
    'between beyond could didn’t does doesn’t doing don’t down during each either enough even ever every from have having ' +
    'here himself herself into itself like little many might more most much must myself never nothing once only other over ' +
    'said same shall should since some something still such than that their them then there these they thing things this ' +
    'those though through together toward towards under until upon wasn’t were what when where which while will with ' +
    'within without would your yours couldn’t wouldn’t there’s that’s they’re you’re').split(' '),
)

/** Reads plain text and points at places worth a second look. It never changes anything. */
export function check(text: string): Finding[] {
  const found = new Map<string, Finding>()
  function add(kind: Finding['kind'], label: string, start: number, end: number, more: Partial<Finding> = {}) {
    const key = kind + ':' + label
    const known = found.get(key)
    if (known) known.spots.push([start, end])
    else found.set(key, { kind, text: label, spots: [[start, end]], ...more })
  }
  for (const [pattern, fix, why] of mistakes)
    for (const m of text.matchAll(pattern))
      add('fix', m[0], m.index, m.index + m[0].length, { fix: fix(m[0]), why })
  for (const [kind, pattern] of styles)
    for (const m of text.matchAll(pattern)) add(kind, m[0].toLowerCase(), m.index, m.index + m[0].length)

  const places = new Map<string, { nth: number; start: number; end: number; name: boolean }[]>()
  let nth = 0
  for (const m of text.matchAll(/\p{L}[\p{L}’'-]*/gu)) {
    nth++
    const word = m[0].toLowerCase().replace(/'/g, '’')
    if (word.length < 4 || common.has(word)) continue
    const list = places.get(word) ?? []
    list.push({ nth, start: m.index, end: m.index + m[0].length, name: /^\p{Lu}/u.test(m[0]) })
    places.set(word, list)
  }
  for (const [word, list] of places) {
    // Always capitalised means a name.
    if (list.every((p) => p.name)) continue
    const close = list.filter((_, i) =>
      [i - 2, i - 1, i].some((from) => list[from] && list[from + 2] && list[from + 2].nth - list[from].nth < 80),
    )
    for (const p of close) add('repeat', word, p.start, p.end)
  }

  // shortcut: "Mr. Reyes" counts as two sentences, use Intl.Segmenter if that misleads writers.
  let run: { word: string; start: number; end: number }[] = []
  const closeRun = () => {
    if (run.length > 2) for (const s of run) add('start', run[0].word, s.start, s.end)
    run = []
  }
  for (const m of text.matchAll(/[^.!?…\n]+(?:[.!?…]+[”"’')]*)?/gu)) {
    const words = [...m[0].matchAll(/\p{L}[\p{L}’'-]*/gu)]
    if (!words.length) continue
    const start = m.index + words[0].index
    if (words.length > 40)
      add('long', words.slice(0, 7).map((w) => w[0]).join(' ') + '…', start, m.index + m[0].trimEnd().length)
    const first = words[0][0]
    if (run.length && run[0].word.toLowerCase() !== first.toLowerCase()) closeRun()
    run.push({ word: first, start, end: start + first.length })
  }
  closeRun()
  return [...found.values()]
}
