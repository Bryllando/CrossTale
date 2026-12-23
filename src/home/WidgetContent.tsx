import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
} from 'lucide-react'
import {
  ago,
  chapterLink,
  count,
  monthStats,
  type Widget,
  type HomeData,
  type Desk,
} from './desk'

type Actions = {
  desk: Desk
  data: HomeData
  save: (change: Partial<Desk>) => Promise<boolean>
}
function Calendar({ data }: Pick<Actions, 'data'>) {
  const [selection, select] = useState(data.todayKey)
  const [year, month, day] = selection.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, 1))
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const selected = data.activity.find((item) => item.day === selection)
  const change = (delta: number) =>
    select(
      new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10),
    )
  return (
    <div>
      <div className="desk-row">
        <button aria-label="Previous month" onClick={() => change(-1)}>
          <ChevronLeft size={16} />
        </button>
        <b>
          {date.toLocaleDateString('en', {
            timeZone: 'UTC',
            month: 'long',
            year: 'numeric',
          })}
        </b>
        <button
          aria-label="Next month"
          disabled={selection.slice(0, 7) >= data.todayKey.slice(0, 7)}
          onClick={() => change(1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="desk-calendar">
        {'SMTWTFS'.split('').map((label, i) => (
          <b key={i}>{label}</b>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = selection.slice(0, 8) + String(i + 1).padStart(2, '0')
          const words =
            data.activity.find((item) => item.day === key)?.words || 0
          return (
            <button
              key={key}
              aria-pressed={day === i + 1}
              aria-label={key + ', ' + count(words, 'word')}
              title={count(words, 'word')}
              style={i ? {} : { gridColumnStart: 1 + date.getUTCDay() }}
              data-active={words > 0}
              onClick={() => select(key)}
              disabled={key > data.todayKey}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <p>
        {selection} · {count(selected?.words || 0, 'word')} ·{' '}
        {count(selected?.minutes || 0, 'minute')}
      </p>
    </div>
  )
}

function FocusTimer({ desk, save }: Omit<Actions, 'data'>) {
  const [now, setNow] = useState(Date.now)
  const { end, remaining } = desk.timer || { end: 0, remaining: 1500 }
  const running = end > now
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [running])
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : remaining
  return (
    <>
      <strong className="widget-stat">
        {String(Math.floor(left / 60)).padStart(2, '0')}:
        {String(left % 60).padStart(2, '0')}
      </strong>
      <div className="desk-row">
        <button
          className="desk-link"
          onClick={() => {
            setNow(Date.now())
            void save({
              timer: running
                ? { remaining: left, end: 0 }
                : {
                    remaining: left || 1500,
                    end: Date.now() + (left || 1500) * 1000,
                  },
            })
          }}
        >
          {running
            ? 'Pause'
            : !left
              ? 'Restart'
              : left === 1500
                ? 'Start'
                : 'Resume'}
        </button>
        <button
          aria-label="Reset timer"
          title="Reset"
          onClick={() => save({ timer: { end: 0, remaining: 1500 } })}
        >
          <RotateCcw size={15} />
        </button>
      </div>
      <p role="status">
        {left ? '25-minute writing sprint' : 'Session complete'}
      </p>
    </>
  )
}

function Todos({ desk: { todos }, save }: Omit<Actions, 'data'>) {
  const [text, setText] = useState('')
  return (
    <div className="desk-todos">
      <form
        className="desk-row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            text.trim() &&
            (await save({
              todos: [...todos, { text: text.trim(), done: false }],
            }))
          )
            setText('')
        }}
      >
        <input
          aria-label="New task"
          required
          maxLength={200}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task…"
        />
        <button className="desk-link" disabled={!text.trim()}>
          Add
        </button>
      </form>
      {todos.map(({ text, done }, i) => (
        <div key={i} className="desk-row">
          <label>
            <input
              type="checkbox"
              checked={done}
              onChange={() =>
                save({
                  todos: todos.map((t, j) =>
                    j === i ? { ...t, done: !done } : t,
                  ),
                })
              }
            />
            <span>{text}</span>
          </label>
          <button
            aria-label={'Remove task ' + text}
            onClick={() => save({ todos: todos.filter((_, j) => j !== i) })}
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
const fortunes = [
  'A visitor arrives carrying an object your hero lost years ago.',
  'An old promise will complicate a new alliance.',
  'A character’s smallest habit will give them away.',
  'A careful plan depends on someone who is always late.',
  'A map leads to a place everyone insists is gone.',
]
const prompts = [
  'Write a scene in which the person telling the truth sounds the least convincing.',
  'Open a chapter with a door that was supposed to stay locked.',
  'Give two strangers the same memory. Change one detail.',
  'Describe a familiar street through the eyes of someone leaving for good.',
  'Write a dinner scene where nobody mentions the empty chair.',
  'Have a rival offer a gift your protagonist cannot refuse.',
  'Write the letter a character carries but never sends.',
]
const quotes = [
  'The first draft is a place to ask questions.',
  'Let an ordinary detail carry an extraordinary secret.',
  'The smallest gesture can turn a scene.',
  'A chapter can begin with the sound of a single footstep.',
  'Leave a little room for your characters to surprise you.',
  'An unfinished page is an invitation to return.',
  'Write the line you would stay up late to read.',
]
const tips = [
  'Read a dialogue exchange aloud. Cut the lines both characters already know.',
  'Try ending a scene one paragraph earlier. What does the reader still want to know?',
  'Circle the verbs in a paragraph. Replace one weak verb with a precise action.',
  'Give your antagonist a reason to believe they are helping.',
]
export default function WidgetContent({
  name,
  data: d,
  desk,
  save,
}: Actions & { name: Widget }) {
  const [index, setIndex] = useState(0)
  const day = Math.floor(Date.parse(d.todayKey) / 86400000)
  const { shelf } = d
  const last = d.last ?? d.recent[0]
  const novel = last?.novel || shelf[0]?.id
  switch (name) {
    case 'Last written':
      return last ? (
        <>
          <blockquote><span>
            {last.excerpt
              ? '“' + last.excerpt + '”'
              : 'Start writing in this chapter.'}
          </span></blockquote>
          <div className="desk-row last-edit">
            <div>
              <b>
                {last.title} · {last.chapterTitle}
              </b>
              <p>{d.last ? ago(last.edited) : last.words ? 'From your library' : 'Ready to start'}</p>
            </div>
            <a className="desk-link" href={chapterLink(last)}>
              Continue writing <ArrowRight size={16} />
            </a>
          </div>
        </>
      ) : (
        <>
          <p>Write a line in a chapter to pick it up here.</p>
          <a className="desk-link" href="/novels">
            Open your library <ArrowRight size={16} />
          </a>
        </>
      )
    case 'Writing streak':
      return (
        <>
          <strong className="widget-stat">{d.streak}</strong>
          <p>
            {d.streak === 1 ? 'Day' : 'Days'} streak
            {desk.paused ? ' · Paused' : ''}
          </p>
          {!desk.paused && <small>{Math.min(d.today, 50)} / 50 words today</small>}
        </>
      )
    case 'Words inked':
      return (
        <>
          <strong className="widget-stat" title={d.words.toLocaleString()}>
            {d.words.toLocaleString('en', {
              notation: 'compact',
              maximumFractionDigits: 1,
            })}
          </strong>
          <p>{count(d.today, 'word')} typed today</p>
        </>
      )
    case 'Level progress':
      return (
        <>
          <div className="desk-level">
            <b>{1 + Math.floor(d.xp / 80)}</b>
            <div>
              <b>Level {1 + Math.floor(d.xp / 80)}</b>
              <p>{d.xp.toLocaleString()} lifetime XP</p>
            </div>
          </div>
          <progress max={80} value={d.xp % 80} aria-label="Level progress" />
          <p>
            {d.xp % 80} / 80 XP · {count(d.achievements.length, 'achievement')}
          </p>
        </>
      )
    case 'Calendar':
      return <Calendar data={d} />
    case 'Daily progress':
      return (
        <>
          <strong className="widget-stat">{d.today.toLocaleString()}</strong>
          <progress
            max={desk.daily}
            value={d.today}
            aria-label="Daily target"
          />
          <p>of {count(desk.daily, 'word')} today</p>
        </>
      )
    case 'Today’s writing':
      return (
        <>
          <strong className="widget-stat">{d.todayMinutes} min</strong>
          <p>{count(d.today, 'word')} typed today</p>
        </>
      )
    case 'Goal pace': {
      const { days, count: total } = monthStats(d)
      return (
        <>
          <strong className="widget-stat">
            {Math.ceil(Math.max(0, desk.goal - total) / days).toLocaleString()}
          </strong>
          <p>Words a day to reach {desk.goal.toLocaleString()} this month</p>
        </>
      )
    }
    case 'To-do list':
      return <Todos desk={desk} save={save} />
    case 'Focus timer':
      return <FocusTimer desk={desk} save={save} />
    case 'Notifications': {
      const pending = desk.todos.filter((t) => !t.done).length
      return (
        <>
          <p>
            {pending
              ? count(pending, 'task') + ' remaining.'
              : 'Your to-do list is clear.'}
          </p>
          {d.achievements.map((a) => (
            <div key={a.title}>
              {a.title} · +{a.xp} XP
            </div>
          ))}
          <small>Local reminders and achievements</small>
        </>
      )
    }
    case 'Fortune cookie':
      return (
        <>
          <p>
            {index
              ? fortunes[(index + day) % fortunes.length]
              : 'A story idea is waiting inside.'}
          </p>
          <button className="desk-link" onClick={() => setIndex((i) => i + 1)}>
            {index ? 'Another fortune' : 'Open cookie'}
          </button>
        </>
      )
    case 'Daily quote':
      return <q>{quotes[day % quotes.length]}</q>
    case 'Daily prompt':
      return <p>{prompts[day % prompts.length]}</p>
    case 'Tips':
      return (
        <>
          <p>{tips[index % tips.length]}</p>
          <button className="desk-link" onClick={() => setIndex((i) => i + 1)}>
            Next tip <ArrowRight size={15} />
          </button>
        </>
      )
    case 'Project snapshot': {
      const b = shelf[index % shelf.length]
      return b ? (
        <>
          <a className="desk-title" href={'/novel/' + b.id + '/chapters'}>
            {b.title}
          </a>
          <p>
            {count(b.words, 'word')} · {count(b.chapters, 'chapter')} ·{' '}
            {count(b.characters, 'character')}
          </p>
          {shelf.length > 1 && (
            <button
              className="desk-link"
              onClick={() => setIndex((i) => i + 1)}
            >
              Next novel <ArrowRight size={15} />
            </button>
          )}
        </>
      ) : (
        <a href="/novels" className="desk-link">
          Start a novel
        </a>
      )
    }
    case 'Character spotlight': {
      const projects = shelf.filter((b) => b.spotlight)
      const project = projects[index % projects.length]
      const character = project?.spotlight
      return character ? (
        <>
          <a
            className="desk-title"
            href={'/novel/' + project.id + '/characters'}
          >
            {character.name}
          </a>
          <p>
            {character.role} · {project.title}
          </p>
          <p className="line-clamp-3">{character.bio}</p>
          {projects.length > 1 && (
            <button
              className="desk-link"
              onClick={() => setIndex((i) => i + 1)}
            >
              Next character <ArrowRight size={15} />
            </button>
          )}
        </>
      ) : (
        <a
          className="desk-link"
          href={novel ? '/novel/' + novel + '/characters' : '/novels'}
        >
          Build your cast
        </a>
      )
    }
    case 'Quick actions':
      return (
        <div className="desk-buttons">
          <a className="desk-link" href="/novels">
            Novels
          </a>
          {novel &&
            ['Chapters', 'Notes', 'Moodboard', 'Characters'].map((tab) => (
              <a
                className="desk-link"
                key={tab}
                href={'/novel/' + novel + '/' + tab.toLowerCase()}
              >
                {tab}
              </a>
            ))}
        </div>
      )
  }
}
