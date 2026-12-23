import { useEffect, useRef, useState, type FormEvent } from 'react'
import confetti from 'canvas-confetti'
import { Brand } from './shared'
import AtlasMap from './AtlasMap'
import {
  BookOpen,
  Feather,
  PenTool,
  GraduationCap,
  ListTree,
  Bird,
  Shuffle,
  Lightbulb,
  Pencil,
  Eraser,
  Compass,
  WandSparkles,
  Rocket,
  Heart,
  Search,
  Book,
  Ghost,
  Castle,
  Star,
  Users,
  Folders,
  FileInput,
  Globe,
  MessageCircle,
  UserRound,
  Play,
  Mic,
  Newspaper,
  Megaphone,
  ArrowLeft,
  ArrowRight,
  X,
  Plus,
  Check,
  type LucideIcon,
} from 'lucide-react'
import {
  api,
  ApiError,
  message,
  newChapter,
  newNovel,
  type Author,
  type MapAnswers as Answers,
  type MapDraft as Draft,
} from './model'
import './onboarding.css'

const choices = {
  writer: ['Beginner', 'Hobbyist', 'Professional', 'Student'],
  method: ['Plotter', 'Pantser', 'Plantser'],
  stages: ['New Idea', 'Writing', 'Editing', 'Just Exploring'],
  genres: [
    'Fantasy',
    'Sci-Fi',
    'Romance',
    'Thriller',
    'Literary',
    'Horror',
    'Historical',
    'Children/YA',
  ],
  needs: ['Characters', 'Organization', 'Writing', 'Importing'],
  discovery: [
    'Google Search',
    'Social Media',
    'Friend/Colleague',
    'Writer Community',
    'YouTube',
    'Podcast',
    'Blog/Article',
    'Advertisement',
    'Other',
  ],
}
const stops = [
  {
    title: 'Welcome to CrosSTales',
    prompt: 'Your writing journey starts here.',
  },
  { title: 'Welcome to CrosSTales', prompt: 'What should we call you?' },
  {
    title: 'What kind of writer are you?',
    prompt: 'What kind of writer are you?',
    field: 'writer',
  },
  {
    title: 'How do you approach a story?',
    prompt: 'Your writing method',
    field: 'method',
  },
  {
    title: 'Where are you in your novel?',
    prompt: 'Your writing stage',
    field: 'stages',
  },
  {
    title: 'Your writing niche',
    prompt: 'What do you mainly write?',
    field: 'genres',
  },
  {
    title: 'Your writing desk',
    prompt: 'What would you like help with?',
    field: 'needs',
  },
  {
    title: 'How did you find CrosSTales?',
    prompt: 'How did you find us?',
    field: 'discovery',
  },
  { title: 'Chapter One', prompt: 'What is your novel called?' },
] as const
const icons: Record<string, LucideIcon> = {
  Beginner: Feather,
  Hobbyist: BookOpen,
  Professional: PenTool,
  Student: GraduationCap,
  Plotter: ListTree,
  Pantser: Bird,
  Plantser: Shuffle,
  'New Idea': Lightbulb,
  Writing: Pencil,
  Editing: Eraser,
  'Just Exploring': Compass,
  Fantasy: WandSparkles,
  'Sci-Fi': Rocket,
  Romance: Heart,
  Thriller: Search,
  Literary: Book,
  Horror: Ghost,
  Historical: Castle,
  'Children/YA': Star,
  Characters: Users,
  Organization: Folders,
  Importing: FileInput,
  'Google Search': Search,
  'Social Media': MessageCircle,
  'Friend/Colleague': UserRound,
  'Writer Community': Users,
  YouTube: Play,
  Podcast: Mic,
  'Blog/Article': Newspaper,
  Advertisement: Megaphone,
  Other: Plus,
}
const methods: Record<string, string> = {
  Plotter: 'I plan my story first.',
  Pantser: 'I discover it as I write.',
  Plantser: 'I do a little of both.',
}
const titleByGenre: Record<string, [string, string, string?]> = {
  Fantasy: [
    'What will you call your world',
    'Untitled Fantasy',
    'The Untitled Epic',
  ],
  'Sci-Fi': ['What will you call your universe', 'Untitled Sci-Fi'],
  Romance: ['What will you call your love story', 'Untitled Romance'],
  Thriller: ['What will you call your thriller', 'Untitled Thriller'],
  Horror: ['What will you call your horror story', 'Untitled Horror'],
  Historical: [
    'What will you call your chronicle',
    'Untitled Historical',
    'Untitled Chronicle',
  ],
  Literary: ['What will you call your story', 'Untitled Story'],
  'Children/YA': ['What will you call your adventure', 'Untitled Adventure'],
}
const titleHelp: Record<string, string> = {
  Beginner:
    'Start with a place, a character or a feeling. You can rename the book later.',
  Student:
    'A working title is enough for a first draft. You can change it later.',
  Professional:
    'Use a working title for now. Edit it in Novel details anytime.',
}
const nextSteps: Record<string, string> = {
  Characters:
    'Open Characters and introduce your protagonist. What would they risk to get what they want?',
  Organization:
    'Open Notes and sketch three turning points. Pin the one that changes everything.',
  Writing:
    'Start a scene with a decision. Give your narrator one detail that only they would notice.',
  Importing:
    'Paste a scene from your draft here. Add another chapter when the scene changes.',
}
const genreLimit = 15
const captions = [
  'Begin your journey',
  'What should we call you?',
  'What kind of writer are you?',
  'Your writing method',
  'Where are you in the process?',
  'Find your audience',
  'What would help you most?',
  'How did our paths cross?',
  'Creating your workspace',
]
const blank: Answers = {
  name: '',
  writer: '',
  method: '',
  stages: [],
  genres: [],
  other: '',
  needs: [],
  discovery: '',
  title: '',
}
function readDraft(key: string, saved?: Draft): Draft {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (
      stored &&
      Number.isSafeInteger(stored.revision ?? 0) &&
      (stored.revision ?? 0) === (saved?.revision ?? 0) &&
      Number.isInteger(stored.step) &&
      stored.step >= 0 &&
      stored.step < stops.length &&
      Object.entries(blank).every(([k, v]) =>
        Array.isArray(v)
          ? Array.isArray(stored.answers[k]) &&
            stored.answers[k].length <= 2 &&
            stored.answers[k].every((x: unknown) => typeof x === 'string')
          : typeof stored.answers[k] === 'string',
      )
    )
      return { ...stored, revision: stored.revision ?? 0 }
  } catch {
    /* A browser may disable session storage. */
  }
  return saved ?? { revision: 0, step: 0, answers: blank }
}

function celebrate() {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (motion.matches) return

  const options = {
    particleCount: 5,
    spread: 55,
    colors: ['#eec083', '#8b5a2b', '#5d4037', '#10b981', '#f7f3e8'],
    zIndex: 9999,
    disableForReducedMotion: true,
  }
  const until = performance.now() + 2500
  function burst(now: number) {
    if (motion.matches) {
      confetti.reset()
      return
    }
    if (now >= until) return
    void confetti({ ...options, angle: 60, origin: { x: 0, y: 0.8 } })
    void confetti({ ...options, angle: 120, origin: { x: 1, y: 0.8 } })
    requestAnimationFrame(burst)
  }
  requestAnimationFrame(burst)
}

export default function Onboarding({
  author,
  onComplete,
}: {
  author: Author
  onComplete: (destination: string) => void
}) {
  const key = 'crosstales:welcome-map:v1:' + author.email
  const [draft, setDraft] = useState(() =>
    readDraft(key, author.onboardingDraft),
  )
  const { step, answers } = draft
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [addingGenre, setAddingGenre] = useState(
    () => draft.step === 5 && !!answers.other,
  )
  const genreFocus = useRef<string | null>(null)
  const genreOptions = useRef<HTMLDivElement>(null)
  const [savingStep, setSavingStep] = useState(false)
  const [conflict, setConflict] = useState(false)
  const textInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const stop = stops[step],
    field = 'field' in stop ? stop.field : undefined
  const selected = field ? answers[field] : undefined
  const multiple = Array.isArray(selected)
  const hasExisting = Boolean(author.hasNovels)
  const primaryGenre = answers.genres[0] || ''
  const knownGenre = Object.hasOwn(titleByGenre, primaryGenre)
  const [titleQuestion, defaultTitle, example = defaultTitle] = knownGenre
    ? titleByGenre[primaryGenre]
    : [
        'What will you call your novel',
        'Untitled Novel',
        'The Untitled Masterpiece',
      ]
  const TitleIcon = hasExisting
    ? Check
    : knownGenre
      ? icons[primaryGenre]
      : BookOpen
  const other = answers.other.trim()
  const canAdd =
    !!other &&
    other.length <= genreLimit &&
    answers.genres.length < 2 &&
    !answers.genres.includes(other)
  const empty = field && !selected?.length
  const percent = Math.round(((step + 1) / stops.length) * 100)
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(draft))
    } catch {
      /* Keep the form usable without storage. */
    }
  }, [key, draft])
  useEffect(() => {
    window.scrollTo(0, 0)
    const target = textInput.current ?? heading.current
    target?.focus({ preventScroll: true })
  }, [step])
  useEffect(() => {
    if (step === 8 && error && !busy && !conflict) {
      const target = textInput.current ?? heading.current
      target?.focus()
    }
  }, [error, step, busy, conflict])
  useEffect(() => {
    if (genreFocus.current === null || !genreOptions.current) return
    const inputs = Array.from(genreOptions.current.querySelectorAll('input'))
    const target =
      inputs.find((input) => input.value === genreFocus.current) ?? inputs[0]
    target?.focus()
    genreFocus.current = null
  }, [answers.genres])
  function update<K extends keyof Answers>(k: K, v: Answers[K]) {
    setDraft((d) => ({ ...d, answers: { ...d.answers, [k]: v } }))
  }
  function showError(e: unknown) {
    setConflict(e instanceof ApiError && e.status === 409)
    setError(message(e))
  }
  async function go(next: number) {
    if (savingStep || conflict) return
    setError('')
    setAddingGenre(false)
    if (next < step) {
      setDraft((d) => ({ ...d, step: next }))
      return
    }
    setSavingStep(true)
    try {
      const saved = await api<{ revision: number }>('onboarding', 'PUT', {
        ...draft,
        step: next,
      })
      setDraft((d) => ({ ...d, step: next, revision: saved.revision }))
    } catch (e) {
      showError(e)
    } finally {
      setSavingStep(false)
    }
  }
  function pick(value: string) {
    if (!field) return
    if (!multiple) {
      update(field, value)
      return
    }
    const values = selected.includes(value)
      ? selected.filter((v) => v !== value)
      : [...selected, value]
    if (field === 'genres' && !choices.genres.includes(value))
      genreFocus.current = ''
    if (values.length <= 2) update(field, values)
  }
  function addGenre() {
    if (!canAdd) return
    genreFocus.current = other
    setDraft((d) => ({
      ...d,
      answers: {
        ...d.answers,
        genres: [...d.answers.genres, other],
        other: '',
      },
    }))
    setAddingGenre(false)
  }
  async function finish(later = false) {
    if (busy) return
    setBusy(true)
    setError('')
    const genres = answers.genres
    const name = answers.name.trim()
    const doc = newNovel(
      later || !answers.title.trim() ? defaultTitle : answers.title.trim(),
      primaryGenre || 'Other',
      '',
      name,
    )
    doc.chapters = [
      newChapter('Welcome to your novel'),
      newChapter('What to do next'),
    ]
    doc.chapters[0].description =
      'What changes for your character on the first page? Start with a line of dialogue or a detail they notice. Your work saves as you type.'
    doc.chapters[1].description =
      nextSteps[answers.needs[0]] ??
      'Sketch the next scene, introduce a character, or leave yourself a note for tomorrow.'
    try {
      const result = await api<{ id: string; destination: string }>(
        'onboarding',
        'POST',
        {
          name,
          revision: draft.revision,
          experience: answers.writer,
          focus: answers.needs.join(', '),
          document: doc,
          answers: {
            writer: answers.writer,
            method: answers.method,
            stages: answers.stages,
            genres,
            needs: answers.needs,
            discovery: answers.discovery,
          },
        },
      )
      try {
        sessionStorage.removeItem(key)
        // A link saved before signup belongs to the returning-author flow.
        sessionStorage.removeItem('crosstales:after-signin')
        if (result.destination.endsWith('/chapters')) {
          const plan =
            ['', 'Beginner', 'Student'].includes(answers.writer) ||
            [
              '',
              'Social Media',
              'Friend/Colleague',
              'Writer Community',
            ].includes(answers.discovery)
          sessionStorage.setItem(
            'crosstales:first-editor:' + result.id,
            plan ? 'plan' : 'write',
          )
        }
      } catch {
        /* The response has already been committed. */
      }
      onComplete(result.destination)
      celebrate()
    } catch (e) {
      showError(e)
      setBusy(false)
    }
  }
  const blocked =
    busy || savingStep || conflict || (step === 1 && !answers.name.trim())
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (blocked) return
    if (step === 8) void finish()
    else go(step + 1)
  }
  const prompt =
    step === 8 && hasExisting
      ? 'Your novels are already in the library. Save these preferences and pick up where you left off.'
      : stop.prompt
  const question =
    step !== 8
      ? stop.title
      : hasExisting
        ? 'You’re all set!'
        : titleQuestion +
          (answers.name.trim() ? ', ' + answers.name.trim() : '') +
          '?'
  const values = [
    '',
    answers.name.trim(),
    answers.writer,
    answers.method,
    answers.stages.join(', '),
    answers.genres.join(' & '),
    answers.needs.join(', '),
    answers.discovery,
    '',
  ]
  return (
    <main className="atlas-stage">
      <header className="atlas-topbar">
        {step > 0 && !busy && (
          <button
            type="button"
            aria-label="Go back"
            disabled={savingStep || conflict}
            onClick={() => void go(step - 1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
        )}
        <Brand />
      </header>
      <div className="atlas-sheet">
        <AtlasMap step={step} values={values} />
        <aside className="atlas-cartouche" aria-label="Map inscription">
          {step === 0 ? (
            <>
              <strong>Begin your journey</strong>
              <p>From your writing desk to the first page of your story.</p>
            </>
          ) : (
            <>
              <span>The map of</span>
              <strong
                className={
                  hasExisting || answers.title.trim() ? '' : 'untitled'
                }
              >
                {hasExisting
                  ? 'The Collected Works'
                  : answers.title.trim() || 'Untitled'}
                {step === 8 && !hasExisting && !busy && (
                  <i className="atlas-caret" aria-hidden="true" />
                )}
              </strong>
              <small>
                by{' '}
                <i className={answers.name.trim() ? '' : 'blank-name'}>
                  {answers.name.trim()}
                  {step === 1 && (
                    <span className="atlas-caret" aria-hidden="true" />
                  )}
                </i>
              </small>
            </>
          )}
        </aside>
        {step > 0 && (
          <p className="atlas-caption" aria-hidden="true">
            <span>✧</span> {captions[step]}
          </p>
        )}
        <section aria-label="Writing studio onboarding" className="atlas-panel">
          <div className="atlas-panel-head">
            <Brand />
            <div aria-live="polite">
              Step {step + 1} of {stops.length} <b>{percent}%</b>
            </div>
          </div>
          <div
            className="atlas-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={stops.length}
            aria-valuenow={step + 1}
            aria-label="Onboarding progress"
          >
            <span style={{ width: percent + '%' }} />
          </div>
          {busy ? (
            <div className="atlas-building" role="status">
              <BookOpen aria-hidden="true" />
              <h1>Opening your workspace</h1>
              <p>Saving your writing preferences…</p>
            </div>
          ) : (
            <form key={step} onSubmit={submit}>
              <fieldset
                disabled={savingStep || conflict}
                className="atlas-question"
              >
                {step === 0 && (
                  <img
                    className="atlas-welcome-art"
                    src="/art/writing-desk.webp"
                    alt="Books, ink and a quill"
                  />
                )}
                {step === 8 && (
                  <TitleIcon className="atlas-title-icon" aria-hidden="true" />
                )}
                <h1 ref={heading} tabIndex={-1}>
                  {question}
                </h1>
                {step === 0 ? (
                  <p className="atlas-intro">
                    Answer a few questions to set up your writing desk and start
                    your first chapter.
                  </p>
                ) : step === 1 ? (
                  <label className="atlas-prompt">
                    {prompt}
                    <input
                      ref={textInput}
                      type="text"
                      name="penName"
                      aria-label="Pen name"
                      autoComplete="nickname"
                      required
                      maxLength={80}
                      placeholder="Pen names welcome"
                      value={answers.name}
                      onChange={(e) => update('name', e.target.value)}
                    />
                  </label>
                ) : step === 8 ? (
                  hasExisting ? (
                    <p className="atlas-intro">{prompt}</p>
                  ) : (
                    <label className="atlas-prompt">
                      {titleHelp[answers.writer] ||
                        'You can change the title as your story grows.'}
                      <input
                        ref={textInput}
                        name="novelTitle"
                        aria-label="Novel title"
                        maxLength={240}
                        placeholder={example}
                        value={answers.title}
                        onChange={(e) => update('title', e.target.value)}
                      />
                    </label>
                  )
                ) : (
                  field && (
                    <fieldset className="atlas-choices">
                      <legend className={field === 'genres' ? '' : 'sr-only'}>
                        {prompt}
                      </legend>
                      {multiple && (
                        <p className="atlas-hint">Choose up to two.</p>
                      )}
                      <div
                        className={'atlas-options atlas-options-' + field}
                        ref={genreOptions}
                      >
                        {choices[field]
                          .concat(
                            field === 'genres'
                              ? answers.genres.filter(
                                  (v) => !choices.genres.includes(v),
                                )
                              : [],
                          )
                          .map((v) => {
                            const checked = multiple
                              ? selected.includes(v)
                              : selected === v
                            const chip =
                              field === 'genres' || field === 'discovery'
                            const custom =
                              field === 'genres' && !choices.genres.includes(v)
                            const Icon =
                              chip && checked
                                ? Check
                                : !custom && Object.hasOwn(icons, v)
                                  ? icons[v]
                                  : Globe
                            return (
                              <label className="atlas-choice" key={v}>
                                <input
                                  name={field}
                                  value={v}
                                  aria-label={v}
                                  aria-description={
                                    custom
                                      ? 'Uncheck to remove this genre'
                                      : undefined
                                  }
                                  type={multiple ? 'checkbox' : 'radio'}
                                  checked={checked}
                                  onChange={() => pick(v)}
                                  disabled={
                                    multiple &&
                                    selected.length === 2 &&
                                    !checked
                                  }
                                />
                                <span>
                                  <Icon aria-hidden="true" />
                                  {v}
                                  {field === 'method' && (
                                    <small>{methods[v]}</small>
                                  )}
                                  {custom && <X size={14} aria-hidden="true" />}
                                  {checked && !chip && (
                                    <Check
                                      className="atlas-check"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                              </label>
                            )
                          })}
                        {field === 'genres' && (
                          <button
                            type="button"
                            className="atlas-other"
                            disabled={
                              answers.genres.length >= 2 && !addingGenre
                            }
                            aria-expanded={addingGenre}
                            onClick={() => {
                              update('other', '')
                              setAddingGenre(!addingGenre)
                            }}
                          >
                            <Plus size={18} /> Other
                          </button>
                        )}
                      </div>
                      {field === 'genres' && addingGenre && (
                        <div className="atlas-custom">
                          <label>
                            Other genre
                            <span
                              className="atlas-remaining"
                              aria-hidden="true"
                            >
                              {genreLimit - answers.other.length}
                            </span>
                            <input
                              autoFocus
                              aria-label="Other genre"
                              aria-description="Up to 15 characters"
                              placeholder="e.g. Cozy mystery"
                              maxLength={genreLimit}
                              value={answers.other}
                              onChange={(e) => update('other', e.target.value)}
                              onKeyDown={(e) => {
                                if (
                                  e.key === 'Enter' &&
                                  !e.nativeEvent.isComposing
                                ) {
                                  e.preventDefault()
                                  addGenre()
                                }
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            className="atlas-other"
                            disabled={!canAdd}
                            onClick={addGenre}
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </fieldset>
                  )
                )}
              </fieldset>
              {error && (
                <p className="error" role="alert">
                  {error}
                  {conflict && (
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => location.reload()}
                    >
                      Reload saved map
                    </button>
                  )}
                </p>
              )}
              <div className="atlas-actions">
                {step > 0 && (
                  <button
                    className="atlas-back"
                    type="button"
                    disabled={busy || savingStep || conflict}
                    onClick={() => go(step - 1)}
                  >
                    Back
                  </button>
                )}
                <button className="atlas-next" type="submit" disabled={blocked}>
                  {step === 0
                    ? 'Let’s go'
                    : step === 8
                      ? hasExisting
                        ? 'Go to Dashboard'
                        : 'Start writing'
                      : 'Next'}
                  {step === 8 && <ArrowRight size={18} aria-hidden="true" />}
                </button>
              </div>
              {empty && (
                <button
                  type="button"
                  className="atlas-later"
                  disabled={blocked}
                  onClick={() => go(step + 1)}
                >
                  Skip
                </button>
              )}
              {step === 8 && !hasExisting && (
                <button
                  type="button"
                  className="atlas-later"
                  disabled={blocked}
                  onClick={() => void finish(true)}
                >
                  I’ll name it later
                </button>
              )}
            </form>
          )}
        </section>
      </div>
    </main>
  )
}
