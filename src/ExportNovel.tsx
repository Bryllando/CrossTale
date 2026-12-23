import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, BookOpen, Check, CircleCheck, CircleX, Download, FileArchive,
  FileCode, FileText, FileType, Infinity as Unlimited, LoaderCircle, Printer,
} from 'lucide-react'
import { Dialog } from './shared'
import { api, message, type BookCard, type RecordData } from './model'
import {
  downloadBundle, downloadMarkdown, exportBook, exportCover, printManuscript,
  selectedManuscript, type Includes,
} from './export'
import './export-novel.css'

const scopes = [
  ['full', 'Full Novel', 'Everything — chapters, characters, notes'],
  ['chapters', 'Chapters Only', 'Just the writing'],
  ['characters', 'Characters Only', 'Profiles and relationships'],
  ['notes', 'Notes Only', 'All your annotations'],
] as const
const sections = [
  ['chapters', 'Chapters'],
  ['characters', 'Characters'],
  ['notes', 'Notes'],
  ['cover', 'Cover Image'],
] as const
const formats = [
  ['crosstales', 'CrosSTales Bundle', 'Save your selections together and import them back into CrosSTales.', FileArchive],
  ['epub', 'E-Reader', 'A reflowable e-book with a table of contents for reading on any screen.', BookOpen],
  ['pdf', 'Manuscript PDF', 'Open the print dialog and select Save as PDF for a printable manuscript.', Printer],
  ['docx', 'Word Document', 'An editable document for Microsoft Word and Google Docs.', FileType],
  ['txt', 'Plain Text', 'A lightweight text file without formatting or images.', FileText],
  ['md', 'Markdown', 'Keep headings and paragraph breaks in Markdown editors.', FileCode],
] as const
type Scope = (typeof scopes)[number][0]
type Format = (typeof formats)[number][0]

export default function ExportNovel({ book, close }: { book: BookCard; close: () => void }) {
  const [step, setStep] = useState(0)
  const [scope, setScope] = useState<Scope>('full')
  const [include, setInclude] = useState<Includes>({
    chapters: true, characters: true, notes: true, cover: true,
  })
  const [format, setFormat] = useState<Format>('crosstales')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stage = useRef<HTMLElement>(null)
  const selected = scope === 'full' ? include : {
    chapters: scope === 'chapters', characters: scope === 'characters',
    notes: scope === 'notes', cover: false,
  }
  useEffect(() => {
    const panel = stage.current
    panel?.closest('dialog')?.scrollTo(0, 0)
    panel?.querySelector('h3')?.focus({ preventScroll: true })
  }, [step])

  async function start() {
    if (busy) return
    setBusy(true)
    setError('')
    setStep(2)
    try {
      const { document } = await api<RecordData>('novels/' + book.id)
      if (!stage.current) return
      const manuscript = selectedManuscript(document, selected)
      if (!manuscript.chapters.length)
        throw new Error('No content found. Go back and choose another scope.')
      const cover = selected.cover ? document.cover : undefined
      if (format === 'crosstales') return downloadBundle(document, selected)
      if (format === 'md') return downloadMarkdown(manuscript, cover)
      if (format === 'pdf') {
        await printManuscript(manuscript, cover)
        return
      }
      if (cover && format !== 'txt') manuscript.image = await exportCover(cover)
      if (!stage.current) return
      exportBook(manuscript, format)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="Export Novel" subtitle={book.title} className="export-novel" close={close}>
      <div className="export-progress">
        <ol aria-label="Export progress">
          {['Scope', 'Format', 'Download'].map((name, i) => (
            <li key={name} aria-current={step === i ? 'step' : undefined}
              className={i < step ? 'complete' : ''}>
              <b><span>{i < step ? <Check size={12} /> : i + 1}</span></b>
              {name}
            </li>
          ))}
        </ol>
        <small><Unlimited size={18} /> Local exports</small>
      </div>
      <section key={step} ref={stage} className="export-stage">
        {step === 0 && <>
          <h3 tabIndex={-1}>What do you want to export?</h3>
          <div className="export-options">
            {scopes.map(([value, name, description]) => (
              <button key={value} aria-pressed={scope === value} onClick={() => setScope(value)}>
                {name}
                <small>{description}</small>
              </button>
            ))}
          </div>
          {scope === 'full' && (
            <div className="export-include" role="group" aria-label="Include in export">
              <p>Include in export:</p>
              <div>
                {sections.map(([key, name]) => (
                  <label key={key}>
                    <input type="checkbox" checked={include[key]}
                      onChange={() => setInclude({ ...include, [key]: !include[key] })} />
                    {name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <footer>
            <button onClick={close}>Cancel</button>
            <button onClick={() => setStep(1)}
              disabled={!selected.chapters && !selected.characters && !selected.notes}>
              Choose Format <ArrowRight size={18} />
            </button>
          </footer>
        </>}
        {step === 1 && <>
          <h3 tabIndex={-1}>Choose your export format</h3>
          <div className="export-options formats">
            {formats.map(([value, label, description, Icon]) => (
              <button key={value} aria-pressed={format === value} onClick={() => setFormat(value)}>
                <span className="export-format">
                  <Icon size={32} />
                  <span>.{value}<small>{label}</small></span>
                  {format === value && <CircleCheck size={16} />}
                  {value === 'crosstales' && <b>Recommended</b>}
                </span>
                <small>{description}</small>
              </button>
            ))}
          </div>
          <footer>
            <button onClick={() => setStep(0)}>Back</button>
            <button onClick={start}>Export Now <Download size={18} /></button>
          </footer>
        </>}
        {step === 2 && <>
          <div className="export-result" role="status">
            {busy ? <LoaderCircle size={72} className="animate-spin" />
              : error ? <CircleX size={72} /> : <CircleCheck size={72} />}
            <h3 tabIndex={-1}>
              {busy ? 'Preparing your export…' : error ? 'Unable to export'
                : format === 'pdf' ? 'Print dialog opened' : 'Download started'}
            </h3>
            <p>{error || book.title + ' · ' + format.toUpperCase()}</p>
          </div>
          {!busy && <footer>
            <button onClick={() => setStep(error ? 0 : 1)}>Back</button>
            <button onClick={error ? start : close}>{error ? 'Try again' : 'Done'}</button>
          </footer>}
        </>}
      </section>
    </Dialog>
  )
}
