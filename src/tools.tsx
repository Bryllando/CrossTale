import { useRef, useState } from 'react'
import { uid, words, type Novel, type Pin } from './model'
import type { PanelProps } from './Studio'
import { exportBook } from './export'
import { Dialog, Rule } from './shared'

export function RelationshipMap({ doc, edit }: PanelProps) {
  const [adding, setAdding] = useState(false)
  const [from, setFrom] = useState('')
  const [selected, setSelected] = useState('')
  const points = doc.characters.map((c, i, a) => ({
    c,
    x: 320 + 220 * Math.cos((2 * Math.PI * i) / a.length - Math.PI / 2),
    y: 200 + 135 * Math.sin((2 * Math.PI * i) / a.length - Math.PI / 2),
  }))
  const names = new Map(points.map((p) => [p.c.id, p]))
  return (
    <>
      <div className="panel-toolbar">
        <p>{doc.links.length} {doc.links.length === 1 ? 'connection' : 'connections'} in your cast</p>
        <button
          className="primary"
          disabled={points.length < 2}
          onClick={() => {
            setFrom(points[0].c.id)
            setAdding(true)
          }}
        >
          + Add connection
        </button>
      </div>
      {points.length < 2 && (
        <p className="empty-panel">
          Create two character profiles to map their relationship.
        </p>
      )}
      {points.length > 0 && (
        <svg
          className="cast-map"
          viewBox="0 0 640 400"
          role="img"
          aria-label="Character relationship map"
        >
          {doc.links.map((l) => {
            const a = names.get(l.from)!,
              b = names.get(l.to)!
            return (
              <g
                key={l.id}
                opacity={
                  selected && ![l.from, l.to].includes(selected) ? 0.24 : 1
                }
              >
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#ab8154"
                  strokeWidth="2"
                />
                <text
                  className="map-label"
                  x={(a.x + b.x) / 2}
                  y={(a.y + b.y) / 2 - 6}
                >
                  {l.label}
                </text>
              </g>
            )
          })}
          {points.map(({ c, x, y }) => (
            <g
              key={c.id}
              className="map-node"
              onClick={() => setSelected(selected === c.id ? '' : c.id)}
            >
              <circle
                cx={x}
                cy={y}
                r={26}
                fill={selected === c.id ? '#855629' : '#e4cdad'}
                stroke="#9b7144"
              />
              <text
                x={x}
                y={y + 7}
                fill={selected === c.id ? 'white' : '#382719'}
              >
                {c.name.charAt(0)}
              </text>
              <text className="map-label" x={x} y={y + 45}>
                {c.name.slice(0, 24)}
              </text>
            </g>
          ))}
        </svg>
      )}
      {points.length > 1 && (
        <label className="inline-field">
          Highlight character
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">All characters</option>
            {doc.characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {doc.links
        .filter((l) => !selected || l.from === selected || l.to === selected)
        .map((l) => (
          <div className="list-line" key={l.id}>
            <span>
              {names.get(l.from)?.c.name} · <b>{l.label}</b> ·{' '}
              {names.get(l.to)?.c.name}
            </span>
            <button
              onClick={() =>
                edit({ ...doc, links: doc.links.filter((x) => x.id !== l.id) })
              }
            >
              Remove
            </button>
          </div>
        ))}
      {adding && (
        <Dialog title="Connect two characters" close={() => setAdding(false)}>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              const label = String(f.get('label')).trim()
              if (!label) return
              edit({
                ...doc,
                links: [
                  ...doc.links,
                  { id: uid(), from, to: String(f.get('to')), label },
                ],
              })
              setAdding(false)
            }}
          >
            <label>
              From
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                {doc.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              To
              <select name="to" key={from}>
                {doc.characters
                  .filter((c) => c.id !== from)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Relationship
              <input
                name="label"
                placeholder="e.g. Reluctant allies"
                required
                maxLength={240}
              />
            </label>
            <button className="primary">Add connection</button>
          </form>
        </Dialog>
      )}
    </>
  )
}
export function Moodboard({ doc, edit }: PanelProps) {
  const board = useRef<HTMLDivElement>(null)
  const [pin, setPin] = useState<Pin>()
  const [drag, setDrag] = useState<{ id: string; x: number; y: number }>()
  function position(x: number, y: number) {
    const r = board.current!.getBoundingClientRect()
    return {
      x: Math.min(100, Math.max(0, Math.round(((x - r.left) / r.width) * 100))),
      y: Math.min(100, Math.max(0, Math.round(((y - r.top) / r.height) * 100))),
    }
  }
  return (
    <>
      <div className="panel-toolbar">
        <p>Drag a card to arrange your board. Select it to edit.</p>
        <button
          className="primary"
          onClick={() =>
            setPin({ id: uid(), text: '', x: 50, y: 50, color: 'Honey' })
          }
        >
          + Add card
        </button>
      </div>
      <div ref={board} className="pinboard">
        {doc.pins.map((p) => {
          const pos = drag?.id === p.id ? drag : p
          return (
            <button
              className={'pin ' + p.color.toLowerCase()}
              key={p.id}
              style={{
                left: 'calc(' + pos.x + '% + ' + (50 - pos.x) * 1.3 + 'px)',
                top: 'calc(' + pos.y + '% + ' + (50 - pos.y) * 0.9 + 'px)',
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                if (
                  e.currentTarget.hasPointerCapture(e.pointerId) &&
                  (drag || Math.abs(e.movementX) + Math.abs(e.movementY) > 1)
                )
                  setDrag({ id: p.id, ...position(e.clientX, e.clientY) })
              }}
              onPointerCancel={() => setDrag(undefined)}
              onPointerUp={(e) => {
                e.currentTarget.releasePointerCapture(e.pointerId)
                if (drag) {
                  edit({
                    ...doc,
                    pins: doc.pins.map((x) =>
                      x.id === p.id
                        ? { ...x, ...position(e.clientX, e.clientY) }
                        : x,
                    ),
                  })
                  setDrag(undefined)
                } else setPin(p)
              }}
              onClick={(e) => {
                if (e.detail === 0) setPin(p)
              }}
            >
              {p.text}
            </button>
          )
        })}
      </div>
      {pin && (
        <Dialog title="Moodboard card" close={() => setPin(undefined)}>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              const next = {
                ...pin,
                text: String(f.get('text')).trim(),
                color: String(f.get('color')),
                x: Number(f.get('x')),
                y: Number(f.get('y')),
              }
              if (!next.text) return
              edit({
                ...doc,
                pins: [...doc.pins.filter((p) => p.id !== pin.id), next],
              })
              setPin(undefined)
            }}
          >
            <label>
              Card text
              <textarea required name="text" rows={3} defaultValue={pin.text} />
            </label>
            <label>
              Paper color
              <select name="color" defaultValue={pin.color}>
                {['Honey', 'Rose', 'Sage'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-4">
              {(['x', 'y'] as const).map((k) => (
                <label key={k}>
                  {k === 'x' ? 'Horizontal' : 'Vertical'} position
                  <input
                    type="number"
                    min="0"
                    max="100"
                    name={k}
                    defaultValue={pin[k]}
                    required
                  />
                </label>
              ))}
            </div>
            <button className="primary">Save card</button>
            {doc.pins.some((p) => p.id === pin.id) && (
              <button
                type="button"
                onClick={() => {
                  edit({
                    ...doc,
                    pins: doc.pins.filter((p) => p.id !== pin.id),
                  })
                  setPin(undefined)
                }}
              >
                Delete card
              </button>
            )}
          </form>
        </Dialog>
      )}
    </>
  )
}
export function Analysis({ doc }: { doc: Novel }) {
  const counts = doc.chapters.map((c) => words(c.body)),
    total = counts.reduce((s, n) => s + n, 0)
  return (
    <>
      <div className="stats-grid">
        {[
          ['Words', total],
          ['Chapters', counts.length],
          ['Characters', doc.characters.length],
          ['Reading time', Math.ceil(total / 225) + ' min'],
        ].map(([k, v]) => (
          <div className="stat" key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="entry mt-6">
        <h2>Chapter word counts</h2>
        {doc.chapters.map((c, i) => (
          <div className="word-row" key={c.id}>
            <span>{c.title}</span>
            <progress
              max={Math.max(...counts, 1)}
              value={counts[i]}
              aria-label={c.title + ' word count'}
            />
            <b>{counts[i]}</b>
          </div>
        ))}
      </div>
    </>
  )
}
export function BookDesign({ doc, edit }: PanelProps) {
  const change = (k: keyof Novel['design'], v: string) =>
    edit({ ...doc, design: { ...doc.design, [k]: v } })
  return (
    <div className="design-layout">
      <div className="fields designer-controls">
        <label>
          Author name
          <input
            value={doc.design.author}
            onChange={(e) => change('author', e.target.value)}
          />
        </label>
        <label>
          Interior theme
          <select
            value={doc.design.theme}
            onChange={(e) => change('theme', e.target.value)}
          >
            {['Classic', 'Modern', 'Manuscript'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Dedication
          <textarea
            rows={3}
            value={doc.design.dedication}
            onChange={(e) => change('dedication', e.target.value)}
          />
        </label>
        <h3>Export manuscript</h3>
        <div className="flex flex-wrap gap-2">
          {['txt', 'docx', 'epub'].map((k) => (
            <button
              className="outline"
              key={k}
              onClick={() => exportBook(doc, k)}
            >
              {k.toUpperCase()}
            </button>
          ))}
          <button className="outline" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
      </div>
      <article className={'print-book ' + doc.design.theme.toLowerCase()}>
        <header>
          <small>CrosSTales Editions</small>
          <h2>{doc.title}</h2>
          <Rule />
          <p>{doc.design.author}</p>
          {doc.design.dedication && <i>{doc.design.dedication}</i>}
        </header>
        {doc.chapters.map((c) => (
          <section key={c.id}>
            <small>{c.volume}</small>
            <h3>{c.title}</h3>
            <p>{c.body}</p>
          </section>
        ))}
      </article>
    </div>
  )
}
