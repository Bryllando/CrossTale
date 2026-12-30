// Rebuilds server/dictionary.sqlite3. The file is in the repository, so this is
// only needed to take a newer dictionary. Needs Node.js 22.13 or newer.
import { existsSync } from 'node:fs'
import { readFile, rename, rm } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { unzipSync } from 'fflate'

const sources = {
  meanings: 'https://en-word.net/downloads/english-wordnet-2026-json.zip',
  frequency: 'https://raw.githubusercontent.com/hackerb9/gwordlist/master/frequency-alpha-alldicts.txt',
}
// Local copies can be given instead: node scripts/dictionary.mjs words.zip frequency.txt
async function load(url, file) {
  if (file) return readFile(file)
  const response = await fetch(url)
  if (!response.ok) throw Error(url + ' answered ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}
const [zip, list] = await Promise.all([
  load(sources.meanings, process.argv[2]),
  load(sources.frequency, process.argv[3]),
])
const key = (word) => word.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase()

const ranks = new Map()
for (const line of list.toString('utf8').split('\n')) {
  const [rank, word] = line.trim().split(/\s+/)
  if (/^\d+$/.test(rank) && word && !ranks.has(key(word))) ranks.set(key(word), Number(rank))
}
const entries = {}
const synsets = {}
for (const [path, bytes] of Object.entries(unzipSync(zip))) {
  const name = path.split('/').at(-1)
  if (!name.endsWith('.json') || name === 'frames.json') continue
  Object.assign(name.startsWith('entries') ? entries : synsets, JSON.parse(new TextDecoder().decode(bytes)))
}
if (ranks.size < 100_000 || Object.keys(entries).length < 100_000) throw Error('A source file is incomplete.')

// WordNet marks usage by linking to the synset of a word such as "archaism".
const usage = [
  ['Offensive', ['disparagement', 'obscenity', 'ethnic slur']],
  ['Old-fashioned', ['archaism']],
  ['Informal', ['colloquialism', 'slang']],
]
// Some meanings only say so in words.
const hurtful = /derogatory (?:term|reference|of)|derogatively|offensive (?:terms?|names?)|considered offensive|pejorative/
const labelOf = (sense) => {
  const synset = synsets[sense.synset]
  if (hurtful.test(synset.definition[0])) return 'Offensive'
  const targets = [...(sense.exemplifies ?? []), ...(synset.exemplifies ?? [])]
  const names = targets.flatMap((id) => synsets[id]?.members ?? [])
  return usage.find(([, words]) => words.some((w) => names.includes(w)))?.[0] ?? ''
}

const target = 'server/dictionary.sqlite3'
const draft = target + '.new'
if (existsSync(draft)) await rm(draft)
const db = new DatabaseSync(draft)
db.exec(`
  PRAGMA page_size=4096;
  CREATE TABLE sources (name TEXT PRIMARY KEY, credit TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT NOT NULL UNIQUE, shown TEXT NOT NULL, rank INTEGER);
  CREATE TABLE synsets (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, meaning TEXT NOT NULL, example TEXT NOT NULL);
  -- place is the order among the word's nouns, verbs, adjectives or adverbs.
  CREATE TABLE senses (word INTEGER NOT NULL, nth INTEGER NOT NULL, place INTEGER NOT NULL, synset INTEGER NOT NULL, label TEXT NOT NULL,
    PRIMARY KEY (word, nth)) WITHOUT ROWID;
  CREATE TABLE links (synset INTEGER NOT NULL, kind TEXT NOT NULL, other INTEGER NOT NULL,
    PRIMARY KEY (synset, kind, other)) WITHOUT ROWID;
  CREATE TABLE forms (form TEXT NOT NULL, word INTEGER NOT NULL, kind TEXT NOT NULL,
    PRIMARY KEY (form, word, kind)) WITHOUT ROWID;
  BEGIN;
`)
const insert = (table, marks) => {
  const statement = db.prepare(`INSERT OR IGNORE INTO ${table} VALUES (${marks})`)
  return (...values) => statement.run(...values)
}
const add = {
  source: insert('sources', '?,?'),
  word: insert('words', '?,?,?,?'),
  synset: insert('synsets', '?,?,?,?'),
  sense: insert('senses', '?,?,?,?,?'),
  link: insert('links', '?,?,?'),
  form: insert('forms', '?,?,?'),
}
add.source('Meanings', 'Open English WordNet 2026, derived from Princeton WordNet. CC BY 4.0. https://en-word.net')
add.source('Frequency', 'Google Books counts from hackerb9/gwordlist. CC BY 3.0. https://github.com/hackerb9/gwordlist')

const ids = new Map(Object.keys(synsets).map((id, i) => [id, i + 1]))
const kindOf = (kind) => (kind === 's' ? 'a' : kind[0])
for (const [id, s] of Object.entries(synsets)) {
  const example = s.example?.[0] ?? ''
  add.synset(ids.get(id), kindOf(s.partOfSpeech), s.definition[0], typeof example === 'string' ? example : example.text)
}
const link = (a, kind, b, back) => {
  if (!ids.has(a) || !ids.has(b) || a === b) return
  add.link(ids.get(a), kind, ids.get(b))
  add.link(ids.get(b), back, ids.get(a))
}
for (const [id, s] of Object.entries(synsets)) {
  for (const other of s.similar ?? []) link(id, 'near', other, 'near')
  for (const other of s.hypernym ?? []) link(id, 'wider', other, 'exact')
}
const senseHome = new Map()
for (const parts of Object.values(entries))
  for (const part of Object.values(parts)) for (const s of part.sense) senseHome.set(s.id, s.synset)

const words = new Map()
for (const [shown, parts] of Object.entries(entries)) {
  const word = key(shown)
  // "Polish" and "polish" share one entry, shown in the plain spelling.
  const known = words.get(word) ?? { id: words.size + 1, shown, senses: 0 }
  if (shown === word) known.shown = shown
  words.set(word, known)
  for (const [kind, part] of Object.entries(parts)) {
    for (const [place, s] of part.sense.entries()) {
      add.sense(known.id, known.senses++, place, ids.get(s.synset), labelOf(s))
      for (const other of s.antonym ?? []) link(s.synset, 'opposite', senseHome.get(other), 'opposite')
    }
    for (const form of part.form ?? []) add.form(key(form), known.id, kindOf(kind))
  }
}
for (const [word, { id, shown }] of words) add.word(id, word, shown, ranks.get(word) ?? null)
db.exec('COMMIT; CREATE INDEX senses_by_synset ON senses(synset); VACUUM;')
const total = db.prepare('SELECT (SELECT COUNT(*) FROM words) words, (SELECT COUNT(*) FROM synsets) meanings').get()
db.close()
await rename(draft, target)
console.log(`Saved ${total.words} words and ${total.meanings} meanings in ${target}.`)
