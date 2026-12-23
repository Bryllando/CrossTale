import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, Upload } from 'lucide-react'
import { readCover } from './libraryFiles'
import { message } from './model'
import { Dialog } from './shared'
import './new-story.css'

const choices = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Historical',
  'Horror',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Thriller',
  'Wuxia',
  'Xianxia',
]

export default function NewStory({
  save,
  close,
  startImport,
  busy,
  error,
  setCover,
}: {
  save: (e: FormEvent<HTMLFormElement>) => Promise<void>
  close: () => void
  startImport: () => void
  busy: boolean
  error: string
  setCover: (url?: string) => void
}) {
  const [title, name] = useState('')
  const [genres, select] = useState(['Fantasy'])
  const [other, customize] = useState(false)
  const [custom, write] = useState('')
  const [synopsis, describe] = useState('')
  const [review, check] = useState(false)
  const [warning, warn] = useState('')
  const [processing, wait] = useState(false)
  const [file, choose] = useState<File>()
  const [src, preview] = useState('')
  const [fit, contain] = useState(false)
  const [position, move] = useState(50)
  const focus = useRef<HTMLHeadingElement>(null)
  const selected = other ? [...genres, custom.trim()] : genres
  const locked = busy || processing
  useEffect(() => {
    if (!file) {
      preview('')
      return
    }
    const url = URL.createObjectURL(file)
    preview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  useEffect(() => {
    if (review) focus.current?.focus()
  }, [review])
  return (
    <Dialog
      title={review ? 'Review novel' : 'Create novel'}
      close={() => {
        if (!locked) close()
      }}
      className="new-story"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (locked) return
          if (review) return save(e)
          if (!title.trim()) return warn('Give this novel a title.')
          if (!selected.length || (other && !custom.trim()))
            return warn('Choose or enter a genre.')
          warn('')
          wait(true)
          try {
            setCover(
              file ? await readCover(file, { fit, position }) : undefined,
            )
            check(true)
          } catch (err) {
            warn(message(err))
          } finally {
            wait(false)
          }
        }}
      >
        <fieldset disabled={locked} className="story-cover">
          <span>Cover</span>
          <label className="story-upload">
            {src ? (
              <img
                alt="Cover preview"
                src={src}
                style={{
                  objectFit: fit ? 'contain' : 'cover',
                  objectPosition: fit
                    ? 'center'
                    : position + '% ' + position + '%',
                }}
              />
            ) : (
              <>
                <ImagePlus size={21} />
                Choose cover
              </>
            )}
            {!review && (
              <input
                type="file"
                aria-label="Choose cover"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  choose(e.target.files?.[0])
                  move(50)
                  warn('')
                }}
              />
            )}
          </label>
          {!review && (
            <>
              {src && !fit ? (
                <label>
                  Position
                  <input
                    type="range"
                    aria-label="Cover position"
                    min={0}
                    max={100}
                    value={position}
                    onChange={(e) => move(+e.target.value)}
                  />
                </label>
              ) : (
                <p>
                  {src
                    ? 'The entire cover will be shown.'
                    : 'Choose a cover to position it in the card.'}
                </p>
              )}
              <div className="cover-mode">
                <button
                  type="button"
                  aria-pressed={!fit}
                  disabled={!file}
                  onClick={() => contain(false)}
                >
                  Fill
                </button>
                <button
                  type="button"
                  aria-pressed={fit}
                  disabled={!file}
                  onClick={() => contain(true)}
                >
                  Fit
                </button>
                {file && (
                  <button type="button" onClick={() => choose(undefined)}>
                    Remove
                  </button>
                )}
              </div>
            </>
          )}
        </fieldset>
        <fieldset disabled={locked} className="story-fields">
          <span>New story</span>
          <h2 ref={focus} tabIndex={-1}>
            {review ? 'Review novel' : 'Create novel'}
          </h2>
          <input type="hidden" name="genre" value={selected.join(', ')} />
          <label>
            Title
            <input
              name="title"
              value={title}
              autoFocus
              readOnly={review}
              maxLength={240}
              required
              onChange={(e) => name(e.target.value)}
              placeholder="Give your story a name…"
            />
          </label>
          <div className="story-genres">
            <span>Genre</span>
            {review ? (
              <p>{selected.join(', ')}</p>
            ) : (
              <>
                <div>
                  {choices.map((g) => (
                    <button
                      type="button"
                      key={g}
                      aria-pressed={genres.includes(g)}
                      disabled={selected.length >= 3 && !genres.includes(g)}
                      onClick={() =>
                        select(
                          genres.includes(g)
                            ? genres.filter((s) => s !== g)
                            : [...genres, g],
                        )
                      }
                    >
                      {g}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={other}
                    disabled={!other && selected.length >= 3}
                    onClick={() => customize(!other)}
                  >
                    + Other
                  </button>
                </div>
                {other && (
                  <input
                    aria-label="Other genre"
                    required
                    maxLength={40}
                    pattern="[^,]+"
                    value={custom}
                    onChange={(e) => write(e.target.value)}
                  />
                )}
                <p>{selected.length}/3 selected</p>
              </>
            )}
          </div>
          <label>
            Synopsis <small>{synopsis.length}/500</small>
            <textarea
              name="synopsis"
              value={synopsis}
              readOnly={review}
              onChange={(e) => describe(e.target.value)}
              maxLength={500}
              rows={4}
              placeholder={review ? 'No synopsis' : 'What’s this story about?'}
            />
          </label>
          {(warning || error) && <p role="alert">{warning || error}</p>}
          <button className="story-submit" type="submit">
            {locked
              ? 'Working…'
              : review
                ? 'Create novel'
                : 'Continue to review'}
          </button>
          <div className="story-alternatives">
            <button
              type="button"
              onClick={() => (review ? check(false) : close())}
            >
              {review ? 'Back' : 'Cancel'}
            </button>
            {!review && (
              <button type="button" onClick={startImport}>
                <Upload size={12} />
                Import instead
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </Dialog>
  )
}
