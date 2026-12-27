import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  Plus,
  RotateCcw,
} from 'lucide-react'
import { Dialog } from '../shared'
import {
  accents,
  catalog,
  defaults,
  names,
  slot,
  styles,
  type Desk,
  type Slot,
  type Widget,
} from './desk'

type Editor = { desk: Desk; update: (patch: Partial<Desk>) => void }

export function WidgetTools({ desk, update, item }: { item: Slot } & Editor) {
  const i = desk.widgets.indexOf(item)
  const name = item.name
  function edit(change: Partial<Slot>) {
    update({
      widgets: desk.widgets.map((w) => (w === item ? { ...w, ...change } : w)),
    })
  }
  function move(j: number) {
    const next = [...desk.widgets]
    next.splice(i, 1)
    next.splice(j, 0, item)
    update({ widgets: next })
  }
  return (
    <div className="widget-tools">
      <GripVertical aria-hidden size={16} />
      <button
        aria-label={'Move ' + name + ' up'}
        disabled={!i}
        onClick={() => move(i - 1)}
      >
        <ArrowUp size={15} />
      </button>
      <button
        aria-label={'Move ' + name + ' down'}
        disabled={i === desk.widgets.length - 1}
        onClick={() => move(i + 1)}
      >
        <ArrowDown size={15} />
      </button>
      <select
        aria-label={'Size of ' + name}
        value={item.size}
        onChange={(e) => edit({ size: Number(e.target.value) as Slot['size'] })}
      >
        <option value={1}>Small</option>
        <option value={2}>Wide</option>
        <option value={4}>Full</option>
      </select>
      <select
        aria-label={'Accent for ' + name}
        value={item.accent}
        onChange={(e) => edit({ accent: e.target.value as Slot['accent'] })}
      >
        {Object.keys(accents).map((color) => (
          <option key={color}>{color}</option>
        ))}
      </select>
      <label>
        <input
          aria-label={name}
          type="checkbox"
          checked
          onChange={() =>
            update({ widgets: desk.widgets.filter((w) => w !== item) })
          }
        />{' '}
        Show
      </label>
    </div>
  )
}

export function Customize({
  paid,
  desk,
  update,
  cancel,
  done,
}: Editor & { paid:boolean; cancel: () => void; done: () => void }) {
  const [gallery, show] = useState(false)
  const [query, search] = useState('')
  const [category, filter] = useState('All widgets')
  const selected = desk.widgets.map((w) => w.name)
  const visible = names.filter(
    (name) =>
      (category === 'All widgets' || category === catalog[name][1]) &&
      (name + ' ' + catalog[name][2])
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const toggle = (name: Widget) =>
    update({
      widgets: selected.includes(name)
        ? desk.widgets.filter((w) => w.name !== name)
        : [...desk.widgets, slot(name)],
    })
  return (
    <>
      <div className="desk-buttons">
        <button className="desk-link" onClick={() => show(true)}>
          <Plus size={15} /> Add widgets
        </button>
        <button
          className="desk-link"
          onClick={() =>
            update({
              widgets: defaults.widgets,
              style: defaults.style,
              ink: false,
            })
          }
        >
          <RotateCcw size={14} /> Restore defaults
        </button>
        <button className="desk-link" onClick={cancel}>
          Cancel
        </button>
        <button className="desk-link main-action" onClick={done}>
          <Check size={15} /> Done
        </button>
      </div>
      <div className="desk-options">
        <div className="desk-row">
          <b>Desk style</b>
          <span>
            {selected.length} of {names.length} widgets
          </span>
        </div>
        <div className="desk-buttons">
          {styles.map((style, i) => (
            <button
              aria-label={style}
              className="desk-link"
              key={style}
              aria-pressed={style === desk.style}
              onClick={() => update({ style })}
            >
              <i data-paper={i} />
              {style}{!paid && i>0 && <small> · PRO</small>}
            </button>
          ))}
          <label>
            <input
              type="checkbox"
              checked={desk.ink}
              onChange={(e) => update({ ink: e.target.checked })}
            />{' '}
            Ink spots{!paid && ' · PRO'}
          </label>
        </div>
        {!paid && (desk.ink || desk.style!==defaults.style) && <p role="status">Preview only. <a className="underline" href="/plans">Compare editions</a> to keep this look, or <button className="underline" onClick={()=>update({style:defaults.style,ink:false})}>return to Clean cards</button> to save your other changes.</p>}
        <p>
          Drag a card or use its arrows to move it. Uncheck Show to remove it.
        </p>
      </div>
      {gallery && (
        <Dialog
          className="widget-library"
          title="Shape your writing desk"
          subtitle="Choose widgets for your writing desk."
          close={() => show(false)}
        >
          <details className="selected-widgets" open={desk.widgets.length <= 5}>
            <summary>On your desk ({selected.length})</summary>
            {desk.widgets.map((item) => {
              const [Icon] = catalog[item.name]
              return (
                <div key={item.name} className="desk-row">
                  <b><Icon size={16} />{item.name}</b>
                  <WidgetTools desk={desk} update={update} item={item} />
                </div>
              )
            })}
          </details>
          <h3>Browse widgets</h3>
          <input
            type="search"
            aria-label="Search widgets"
            placeholder="Search widgets…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="desk-buttons">
            {['All widgets', 'Continue writing', 'Progress', 'Planning', 'Projects', 'Inspiration', 'Utilities'].map((c) => (
              <button
                className="desk-link"
                key={c}
                aria-pressed={category === c}
                onClick={() => filter(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="widget-choices">
            {visible.map((name) => {
              const [Icon, , description] = catalog[name]
              const active = selected.includes(name)
              return (
                <button
                  aria-label={(active ? 'Remove ' : 'Add ') + name}
                  aria-pressed={active}
                  key={name}
                  onClick={() => toggle(name)}
                >
                  <Icon />
                  <span>
                    <b>{name}</b>
                    <small>{description}</small>
                  </span>
                  {active ? <Check /> : <Plus />}
                </button>
              )
            })}
            {!visible.length && (
              <p role="status">
                No widgets match. Try a different search or category.
              </p>
            )}
          </div>
          <footer className="desk-row">
            <span aria-live="polite">
              {selected.length} of {names.length} on your desk
            </span>
            <button
              className="desk-link main-action"
              onClick={() => show(false)}
            >
              Continue <Check size={15} />
            </button>
          </footer>
        </Dialog>
      )}
    </>
  )
}
