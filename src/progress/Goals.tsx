import { useState, type FormEvent } from 'react'
import { MoreVertical, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { count, saveDesk } from '../home/desk'
import { api } from '../model'
import { arrows, useAction } from '../profile/shared'
import { Dialog } from '../shared'
import {
  deskGoals,
  forNovel,
  kinds,
  measure,
  onDesk,
  pace,
  spec,
  type Goal,
  type Kind,
} from './targets'
import { Bar, Card, Count, type ProgressData } from './parts'

const tabs = ['daily', 'weekly', 'project'] as const
const types = Object.keys(kinds) as Kind[]
const day = (date: string) =>
  new Date(date).toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' })

export default function Goals(props: ProgressData) {
  const { goals } = props
  // An empty value opens the dialog for a new goal.
  const [editing, edit] = useState<Goal | 'new'>()
  return (
    <>
      <div className="pf-card pg-summary">
        <p>
          <Count value={goals.length} /> <b>Active goals</b>
        </p>
        <ul>
          {tabs.map((tab) => (
            <li key={tab}>
              <strong>
                {goals.filter((g) => spec(g.type).tab === tab).length}
              </strong>{' '}
              {tab}
            </li>
          ))}
        </ul>
        <button className="pf-cta" onClick={() => edit('new')}>
          <Plus /> New Goal
        </button>
      </div>
      <div className="pg-grid">
        {tabs.map((tab) => {
          const list = goals.filter((g) => spec(g.type).tab === tab)
          return (
            <Card
              key={tab}
              title={tab + ' goals'}
              span={tab === 'project' ? 8 : 6}
              className="pg-goals"
              action={<span className="pg-count">{list.length}</span>}
            >
              {list.length ? (
                <ul>
                  {list.map((goal) => (
                    <Row
                      key={goal.id}
                      {...props}
                      goal={goal}
                      edit={() => edit(goal)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="pg-empty">No {tab} goals set yet</p>
              )}
            </Card>
          )
        })}
        <Card title="A word to the wise" icon={Sparkles} span={4} className="pg-wise">
          <h3>Start small</h3>
          <p>
            Two hundred words on most days will carry a draft further than one
            long weekend a month.
          </p>
          <h3>Build the habit first</h3>
          <p>
            Set a Daily Time goal of 15 minutes. Once sitting down feels
            normal, raise the word count.
          </p>
        </Card>
      </div>
      {editing && (
        <GoalDialog
          {...props}
          goal={editing === 'new' ? undefined : editing}
          close={() => edit(undefined)}
        />
      )}
    </>
  )
}

function Row({
  goal,
  data,
  sessions,
  timeZone,
  reload,
  edit,
}: ProgressData & { goal: Goal; edit: () => void }) {
  const [menu, open] = useState(false)
  const [asking, ask] = useState(false)
  const { busy, run, notice } = useAction()
  const { label, unit, icon: Icon } = spec(goal.type)
  const current = measure(goal, data, sessions, timeZone)
  const plan = pace(goal, current, data.todayKey)
  const percent = Math.min(100, Math.floor((current / goal.target) * 100))
  const month = goal.type === 'monthly_words'
  const title = data.shelf.find((n) => n.id === goal.novel)?.title
  const keep = (e: { currentTarget: HTMLElement }) => {
    ask(false)
    e.currentTarget
      .closest('li')
      ?.querySelector<HTMLElement>('.pg-menu button')
      ?.focus()
  }
  return (
    <li className="pg-goal">
      <Icon aria-hidden="true" />
      <div>
        <strong>{label}</strong>
        <small>
          {count(goal.target, unit)}
          {goal.novel && ' · ' + (title ?? 'Deleted novel')}
        </small>
      </div>
      {plan && <span className="pg-pace" data-state={plan.state}>{plan.state}</span>}
      <span className="pg-reached">
        <strong>{percent}%</strong>
        <small>{count(current, unit)}</small>
      </span>
      <div
        className="pg-menu"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) open(false)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          open(false)
          e.currentTarget.querySelector('button')?.focus()
        }}
      >
        <button
          aria-label={'Options for ' + label}
          aria-expanded={menu}
          onClick={() => open(!menu)}
        >
          <MoreVertical size={17} />
        </button>
        {menu && (
          <div className="pf-popup">
            {(title || !goal.novel) && (
              <button
                onClick={() => {
                  open(false)
                  edit()
                }}
              >
                <Pencil size={15} /> Edit
              </button>
            )}
            {/* Home always shows the two desk targets, so they can only change. */}
            {!onDesk(goal.type) && (
              <button
                onClick={() => {
                  open(false)
                  ask(true)
                }}
              >
                <Trash2 size={15} /> Delete
              </button>
            )}
          </div>
        )}
      </div>
      <Bar value={current} of={goal.target} label={label} />
      {plan && (
        <p>
          {plan.behind > 0 && count(plan.behind, unit) + ' behind plan. '}
          {plan.daysLeft > 0 &&
            `Write ${count(plan.perDay, unit)} a day to ${month ? 'reach this month’s target' : 'finish on time'}. `}
          {!month && 'Due ' + day(goal.deadline) + '. '}
          {plan.daysLeft > 0 &&
            count(plan.daysLeft, 'day') + ' left' + (month ? ' this month.' : '.')}
        </p>
      )}
      {goal.notes && <p className="pg-notes">{goal.notes}</p>}
      {asking && (
        <div className="pg-confirm" role="group" aria-label={'Delete ' + label}>
          <span>Delete this goal? Its target and notes go too.</span>
          <button
            className="pf-cta"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api(`studio/goals/${goal.id}/${goal.revision}`, 'DELETE')
                reload()
              })
            }
          >
            Delete
          </button>
          <button className="pf-btn" disabled={busy} autoFocus onClick={keep}>
            Keep
          </button>
          {notice}
        </div>
      )}
    </li>
  )
}

function GoalDialog({
  goal,
  goals,
  data,
  sessions,
  timeZone,
  reload,
  close,
}: ProgressData & { goal?: Goal; close: () => void }) {
  const [type, choose] = useState<Kind>(goal?.type ?? 'daily_words')
  const [target, aim] = useState(goal?.target ?? kinds.daily_words.first)
  const [novel, link] = useState(goal?.novel || '')
  const [conflict, warn] = useState<Goal>()
  const { busy, run, notice } = useAction()
  const { tab, label, unit, range, presets, hint } = spec(type)
  const [min, max, step] = range
  const project = forNovel(type)
  function pick(next: Kind) {
    choose(next)
    aim(spec(next).first)
    link('')
  }
  async function save(form: HTMLFormElement, replaced?: Goal) {
    const text = new FormData(form)
    if (onDesk(type)) await saveDesk({ [deskGoals[type]]: target })
    else {
      const old = replaced ?? goal
      await api('studio/goals', 'PUT', {
        id: old?.id ?? crypto.randomUUID(),
        revision: old?.revision ?? 0,
        type,
        target,
        novel,
        deadline: String(text.get('deadline') ?? ''),
        notes: String(text.get('notes') ?? '').trim(),
        created: goal?.created ?? data.todayKey,
        start:
          goal?.start ??
          (project ? measure({ type, novel }, data, sessions, timeZone) : 0),
      })
    }
    close()
    reload()
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const same =
      !goal && goals.find((g) => g.type === type && g.novel === novel)
    if (same && !conflict) return warn(same)
    run(() => save(form, conflict))
  }
  return (
    <Dialog
      className="pg-dialog"
      title={goal ? 'Edit Target' : 'New Target'}
      close={close}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy} hidden={!!conflict}>
          {goal ? (
            <p>
              <strong>{label}</strong> · {hint}
            </p>
          ) : (
            <>
              <div
                className="pg-tabs"
                role="tablist"
                aria-label="Goal type"
                onKeyDown={arrows}
              >
                {tabs.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    tabIndex={tab === id ? 0 : -1}
                    onClick={() => pick(types.find((t) => spec(t).tab === id)!)}
                  >
                    {id} goals
                  </button>
                ))}
              </div>
              <div className="pg-types" role="tabpanel" aria-label={tab + ' goals'}>
                {types
                  .filter((t) => spec(t).tab === tab)
                  .map((t) => {
                    const { icon: Icon, label, hint } = spec(t)
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={t === type}
                        onClick={() => pick(t)}
                      >
                        <Icon aria-hidden="true" />
                        <span>
                          <strong>{label}</strong>
                          <small>{hint}</small>
                        </span>
                      </button>
                    )
                  })}
              </div>
            </>
          )}
          <h3>Set target</h3>
          <div className="pg-presets">
            {presets.map(([name, value]) => (
              <button
                key={name}
                type="button"
                aria-pressed={target === value}
                onClick={() => aim(value)}
              >
                {name}
                <small>{count(value, unit)}</small>
              </button>
            ))}
          </div>
          <input
            type="range"
            aria-label={label + ' slider'}
            min={min}
            max={max}
            step={step}
            value={target}
            onChange={(e) => aim(+e.target.value)}
          />
          <label>
            Custom {label.toLowerCase()} ({unit}s)
            <input
              type="number"
              required
              min={1}
              max={onDesk(type) ? 1_000_000 : 10_000_000}
              step={1}
              value={target || ''}
              onChange={(e) => aim(+e.target.value)}
            />
          </label>
          {project && (
            <>
              <h3>Project details</h3>
              <label>
                Novel
                <select
                  required
                  disabled={!!goal}
                  value={novel}
                  onChange={(e) => link(e.target.value)}
                >
                  <option value="">Choose a novel</option>
                  {data.shelf.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Deadline <em>Optional</em>
                <input
                  type="date"
                  name="deadline"
                  min={data.todayKey}
                  defaultValue={goal?.deadline}
                />
              </label>
              <label>
                Notes <em>Optional</em>
                <textarea
                  name="notes"
                  rows={2}
                  maxLength={2000}
                  defaultValue={goal?.notes}
                />
              </label>
            </>
          )}
          <aside>
            <strong>Good to know</strong>
            <ul>
              <li>Pick a target you can reach on nine days out of ten.</li>
              <li>Missing a goal never ends your streak.</li>
              <li>You can change a target at any time without losing progress.</li>
            </ul>
          </aside>
        </fieldset>
        {conflict && (
          <div role="alert">
            <h3>Goal conflict detected</h3>
            <p>
              You already have a {label} goal of {count(conflict.target, unit)}
              {novel && ' for this novel'}. Replace it with{' '}
              {count(target, unit)}?
            </p>
          </div>
        )}
        {notice}
        <footer>
          <button
            type="button"
            className="pf-btn"
            onClick={() => (conflict ? warn(undefined) : close())}
          >
            {conflict ? 'Go back' : 'Cancel'}
          </button>
          <button className="pf-cta" disabled={busy}>
            {conflict ? 'Replace Goal' : goal ? 'Save Changes' : 'Confirm Goal'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
