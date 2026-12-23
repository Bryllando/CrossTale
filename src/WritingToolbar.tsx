import { useState, type CSSProperties, type ReactNode } from 'react'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ChevronDown, Paintbrush, Plus, Type } from 'lucide-react'
import './writing-toolbar.css'

const faces = {
  Sans: 'var(--font-sans)',
  Serif: 'Georgia, serif',
  Typewriter: 'monospace',
  Book: 'var(--font-display)',
}
const alignments = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }
const sizes = [14, 16, 18, 20, 22, 24, 28]
const leading = [1.25, 1.5, 1.75, 2]
const defaults = {face: 'Sans', size: 16, spacing: 1.75, align: 'left'}
const preferenceKey = 'crosstales:editor-display'
function readDisplay() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) || 'null')
    if (saved && Object.hasOwn(faces,saved.face) && sizes.includes(saved.size) &&
        leading.includes(saved.spacing) && Object.hasOwn(alignments,saved.align))
      return saved as typeof defaults
  } catch { /* Optional per-device preferences. */ }
  return defaults
}
export function useWritingStyle() {
  const [display, setDisplay] = useState(readDisplay)
  const style: CSSProperties = {
    fontFamily: faces[display.face as keyof typeof faces],
    fontSize: display.size,
    textAlign: display.align as CSSProperties['textAlign'],
    lineHeight: display.spacing,
  }
  function change(patch: Partial<typeof defaults>) {
    const next = {...display, ...patch}
    setDisplay(next)
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)) } catch {}
  }
  return {display, style, change}
}

/** Font, spacing and alignment affect the writing surface only. */
export function WritingToolbar({writing, insert, children}: {
  writing: ReturnType<typeof useWritingStyle>
  insert: (text: string) => void
  children: ReactNode
}) {
  const {display, change} = writing
  const Alignment = alignments[display.align as keyof typeof alignments]
  return (
    <div className="writing-toolbar" role="group" aria-label="Writing tools">
      <label className="writing-type" title="Editor font">
        <Type size={16}/>
        <select aria-label="Editor font" value={display.face} onChange={(e) => change({face:e.target.value})}>
          {Object.keys(faces).map((face) => <option key={face}>{face}</option>)}
        </select>
      </label>
      <select title="Text size" aria-label="Text size" value={display.size}
        onChange={(e) => change({size:Number(e.target.value)})}>
        {sizes.map((size) => <option key={size}>{size}</option>)}
      </select>
      <label className="writing-choice" title="Text alignment">
        <Alignment size={17}/>
        <select aria-label="Text alignment" value={display.align} onChange={(e) => change({align:e.target.value})}>
          {Object.keys(alignments).map((align) => <option key={align} value={align}>{align[0].toUpperCase()+align.slice(1)}</option>)}
        </select>
      </label>
      <label className="writing-choice" title="Insert punctuation">
        <Plus size={16}/>Insert<ChevronDown size={13}/>
        <select aria-label="Insert punctuation" value="" onChange={(e) => insert(e.target.value)}>
          <option disabled value="">Insert</option>
          <option value="quote">“ ” Dialogue quotes</option>
          <option value="—">— Em dash</option>
          <option value="–">– En dash</option>
          <option value="…">… Ellipsis</option>
          <option value="’">’ Apostrophe</option>
        </select>
      </label>
      <details className="writing-format" onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
      }} onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }
      }}>
        <summary><Paintbrush size={16}/>Format<ChevronDown size={13}/></summary>
        <div>
          <strong>Editor display</strong>
          <p>Display preferences stay on this device. Your manuscript stays in plain text.</p>
          <label>Line spacing
            <select value={display.spacing} onChange={(e) => change({spacing:Number(e.target.value)})}>
              {leading.map((spacing) => <option key={spacing}>{spacing}</option>)}
            </select>
          </label>
          <button onClick={() => change(defaults)}>Reset display</button>
          <strong>Change selected text</strong>
          <button onClick={() => insert('upper')}>UPPERCASE</button>
          <button onClick={() => insert('lower')}>lowercase</button>
        </div>
      </details>
      <div className="writing-commands">{children}</div>
    </div>
  )
}
