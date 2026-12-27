import {
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  Check,
  ChevronDown,
  Grid2X2,
  ImagePlus,
  LockKeyhole,
  MonitorSmartphone,
  Palette,
  Sun,
} from 'lucide-react'
import {
  usePreview,
  usePreferences,
  useSavePreferences,
  useChangePreferences,
  defaults,
  type StudioPrefs,
} from '../preferences'
import { type Edition, canUse } from '../editions/types'
import { styles, type Desk } from '../home/desk'
import { message } from '../model'
import { Dialog } from '../shared'
import { Toggle, useAction } from './shared'

const themes = [
  ['parchment', 'Light', 'Antique Parchment', '#dec596', '#774d2d'],
  ['dark', 'Dark', 'Dark Mode', '#151419', '#e3ac73'],
  ['mulled', 'Winter: Mulled Wine', 'Dark', '#350e1c', '#ef96ad'],
  ['evergreen', 'Winter: Evergreen Velvet', 'Dark', '#0f2c23', '#9fceb2'],
  ['ivory', 'Ivory Study', 'Light', '#fffaf1', '#8a7763'],
  ['midnight', 'Moonlit Ink', 'Dark', '#101523', '#99b0dd'],
  ['forest', 'Forest Ledger', 'Light', '#c4cfb6', '#52734b'],
  ['rosewater', 'Rosewater Atelier', 'Light', '#dfbcc4', '#924360'],
  ['lavender', 'Lavender Reverie', 'Light', '#d9c9f0', '#735298'],
  ['rosewood', 'Rosewood', 'Dark', '#41242d', '#f2b399'],
  ['ember', 'Halloween: Ember smoke', 'Dark', '#342531', '#ffa661'],
  ['imperial', 'Imperial', 'Legend', '#ebbc91', '#842739'],
]
const nameOf = (theme: string) =>
  themes.find((t) => t[0] === theme) ?? themes[0]
const displayName = (id: string) =>
  ['parchment', 'dark'].includes(id) ? nameOf(id)[2] : nameOf(id)[1]
const descriptions = [
  'Flat cards with a fine border, small icons and one accent colour.',
  'Ink headings, brush strokes and wax seals on your writing milestones.',
  'Ruled pages with double margins, handwritten headings and tape.',
  'A desk of clipped manuscripts, calendar pages and ink wells.',
]
type AppearanceProps = {
  edition: Edition
  update: (e: Edition) => void
  desk: Desk
  reload: () => void
}
function Options({
  name,
  labels,
  value,
  set,
}: {
  name: string
  labels: [string, ReactNode][]
  value: string
  set: (value: string) => void
}) {
  return (
    <div className="pref-mode" role="radiogroup" aria-label={name}>
      {labels.map(([v, label]) => (
        <label key={v}>
          <input
            type="radio"
            name={name}
            value={v}
            checked={value === v}
            onChange={() => set(v)}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}
function MiniStudio() {
  return (
    <div
      className="pref-mini"
      role="img"
      aria-label="CrosSTales studio preview"
    >
      <div>
        <b>CrosSTales</b>
        <i />
        <i />
        <i />
        <em />
      </div>
      <span />
      <strong />
      <section>
        <div>
          <i />
          <b />
        </div>
        <div>
          <b />
          <i />
          <i />
          <i />
          <em />
        </div>
        <div>
          <i />
          <b />
          <u />
        </div>
      </section>
    </div>
  )
}
async function photo(file: File) {
  if (
    !['image/webp', 'image/png', 'image/jpeg'].includes(file.type) ||
    file.size > 15 * 1024 * 1024
  )
    throw Error('Choose a PNG, JPEG or WebP under 15 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    for (const size of [1600, 1200, 900, 640]) {
      const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      canvas
        .getContext('2d')!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/webp', 0.78)
      if (data.length <= 262144) return data
    }
    throw Error('Try a smaller background image.')
  } finally {
    bitmap.close()
  }
}
export default function Appearance({
  edition,
  update,
  desk,
  reload,
}: AppearanceProps) {
  const prefs = usePreferences(),
    change = useChangePreferences(),
    preview = usePreview(),
    save = useSavePreferences()
  const active = edition.style.theme
  const [draft, setDraft] = useState<Partial<StudioPrefs> & { theme?: string }>(
    {},
  )
  const [style, setStyle] = useState<Desk['style']>()
  // Which device look the list edits. Unset, it tracks the device's own mode.
  const [slot, setSlot] = useState<'dayTheme' | 'nightTheme'>()
  const [upgrading, upgrade] = useState(false)
  const [load, loading] = useState(false),
    [error, fail] = useState(''),
    [note, notify] = useState('')
  const themeAction = useAction(),
    deskAction = useAction()
  const paid = canUse(edition)
  const free = (id: string) =>
    ['parchment', 'dark'].includes(id) ||
    (!!edition.winterFree && ['mulled', 'evergreen'].includes(id))
  const locked = (id: string) =>
    !free(id) && (!paid || (id === 'imperial' && edition.plan !== 'legend'))
  const chosen = { ...prefs, theme: active, ...draft }
  const target = !chosen.follow
    ? 'theme'
    : (slot ??
      (matchMedia('(prefers-color-scheme: dark)').matches
        ? 'nightTheme'
        : 'dayTheme'))
  const current = chosen[target]
  const worn = chosen.follow
    ? [chosen.dayTheme, chosen.nightTheme]
    : [chosen.theme]
  const legendOnly = worn.includes('imperial')
  const look = nameOf(current)
  const deskStyle = style ?? desk.style
  const inkChanged = chosen.ink !== prefs.ink
  const dirty = Object.entries(draft).some(
    ([key, v]) =>
      v !== (key === 'theme' ? active : prefs[key as keyof StudioPrefs]),
  )
  const blocked =
    worn.some(locked) ||
    (!paid && !!(chosen.ink || chosen.background))
  const deskLocked = !paid && (deskStyle !== styles[0] || chosen.ink)
  const changedStyle = deskStyle !== desk.style || inkChanged
  function tryLook(patch: typeof draft) {
    setDraft((prev) => ({ ...prev, ...patch }))
    notify('')
  }
  useLayoutEffect(() => {
    // Show the slot being edited, even when the device is in the other mode.
    preview(
      chosen.follow && slot ? { ...draft, follow: false, theme: current } : draft,
    )
    return () => preview()
  }, [draft, slot, current, chosen.follow, preview])
  function discard() {
    setDraft({})
    setSlot(undefined)
    notify('Changes discarded.')
    fail('')
  }
  function saveLook() {
    themeAction.run(async () => {
      const result = await save(draft)
      update(result)
      setDraft({})
      setSlot(undefined)
      notify('Look saved.')
      if (inkChanged) reload()
    })
  }
  const ink = (
    <Toggle
      label="Ink spots"
      description="A few splashes of ink on the page background, away from your text."
      checked={chosen.ink}
      change={(ink) => tryLook({ ink })}
    />
  )
  const themeList = (ready: boolean) => (
    <>
      <h4>{ready ? 'Ready to use' : 'Try now, keep with Pro'}</h4>
      {themes
        .filter(([id]) => free(id) === ready)
        .map(([id, name, subtitle, paper, accent]) => (
          <label key={id} className="pref-swatch">
            <input
              type="radio"
              aria-label={name}
              name="studio-theme"
              checked={id === current}
              onChange={() => tryLook({ [target]: id })}
            />
            <i
              style={{ '--sample': paper, '--dot': accent } as CSSProperties}
            />
            <span>
              <b>{name}</b>
              <small>{subtitle}</small>
              {chosen.follow && id === chosen.dayTheme && (
                <em className="in-use">Light device</em>
              )}
              {chosen.follow && id === chosen.nightTheme && (
                <em className="in-use">Dark device</em>
              )}
            </span>
            {!chosen.follow && id === active && !prefs.follow && (
              <em className="in-use">In use</em>
            )}
            {locked(id) ? (
              <>
                <LockKeyhole size={13} />
                <em>{id === 'imperial' ? 'Legend' : 'PRO'}</em>
              </>
            ) : ready && ['mulled', 'evergreen'].includes(id) && !paid ? (
              <em>Free until Jan 6</em>
            ) : null}
          </label>
        ))}
    </>
  )
  return (
    <section className="pf-card pref-appearance">
      <h2>
        <Palette />
        Theme &amp; display
      </h2>
      <div className="pref-split">
        <Toggle
          label="Show list scrollbars"
          description="Show styled scrollbars on chapter, character, note and moodboard lists."
          checked={prefs.scrollbars}
          change={(scrollbars) => change({ scrollbars })}
        />
        <Toggle
          label="Collapse sub-chapters with their chapter"
          description="On the Chapters board, hide nested chapters when their parent is collapsed."
          checked={prefs.collapse}
          change={(collapse) => change({ collapse })}
        />
      </div>
      <div className="pref-banner">
        <Palette />
        <div>
          <h4>Your writing space</h4>
          <h3>Choose your look</h3>
          <p>Try a look across the studio, then keep the one you love.</p>
          <p>
            {paid
              ? 'Your edition includes all Pro looks and background images.'
              : 'Try every look. Keep Pro themes, images and ink with Storyteller or Legend.'}
          </p>
        </div>
        <span>
          <i />
          {dirty ? 'Previewing' : 'Wearing'}{' '}
          <b>{worn.map(displayName).join(' and ')}</b>
        </span>
      </div>
      <Options
        name="Theme mode"
        labels={[
          [
            'one',
            <>
              <Sun size={16} />
              One look
            </>,
          ],
          [
            'device',
            <>
              <MonitorSmartphone size={16} />
              Follow my device
            </>,
          ],
        ]}
        value={chosen.follow ? 'device' : 'one'}
        set={(mode) => {
          // Drop looks tried in the other mode so they cannot block saving.
          setDraft(({ theme, dayTheme, nightTheme, ...rest }) => ({
            ...rest,
            follow: mode === 'device',
          }))
          setSlot(undefined)
          notify('')
        }}
      />
      <div className="pref-picker">
        <div role="radiogroup" aria-label="Preset theme">
          {themeList(true)}
          {themeList(false)}
        </div>
        <div className="pref-preview">
          {chosen.follow && (
            <Options
              name="Device look"
              labels={[
                ['dayTheme', 'When your device is light'],
                ['nightTheme', 'When your device is dark'],
              ]}
              value={target}
              set={(v) => setSlot(v as typeof slot)}
            />
          )}
          <MiniStudio />
          <h3>
            {look[1]} <small>{look[2]}</small>
            {locked(current) && (
              <small>{current === 'imperial' ? 'Legend' : 'PRO'}</small>
            )}
          </h3>
          <div className="pref-commands">
            {blocked ? (
              <button className="pf-cta" onClick={() => upgrade(true)}>
                Keep it with {legendOnly ? 'Legend' : 'PRO'}
              </button>
            ) : (
              <button
                className="pf-cta"
                disabled={!dirty || themeAction.busy || load}
                onClick={saveLook}
              >
                {themeAction.busy ? 'Saving…' : dirty ? 'Save look' : 'Saved'}
              </button>
            )}
            <button
              className="pf-btn"
              disabled={!dirty || themeAction.busy}
              onClick={discard}
            >
              Keep {prefs.follow ? 'device mode' : displayName(active)}
            </button>
            <button
              className="pf-link"
              onClick={() => {
                setSlot(undefined)
                tryLook({
                  theme: 'parchment',
                  follow: false,
                  dayTheme: defaults.dayTheme,
                  nightTheme: defaults.nightTheme,
                  ink: false,
                  effects: 'full',
                  background: '',
                  dim: defaults.dim,
                  blur: 0,
                  position: 'center',
                })
              }}
            >
              Reset to default
            </button>
          </div>
          <div role="status">
            {blocked
              ? legendOnly
                ? 'Imperial is reserved for Legend.'
                : 'You can preview this look. Keep it with Storyteller or Legend.'
              : chosen.follow
                ? 'The studio switches between these looks with your device.'
                : note}
          </div>
          {themeAction.notice}
          {upgrading && (
            <Dialog title="Make this look yours" close={() => upgrade(false)}>
              <p>
                Upgrade to {legendOnly ? 'Legend' : 'Storyteller or Legend'} to
                keep it. Your preview stays open.
              </p>
              <div className="pref-commands">
                <a className="pf-cta" href="/plans">
                  Compare editions
                </a>
                <button className="pf-btn" onClick={() => upgrade(false)}>
                  Not now
                </button>
              </div>
            </Dialog>
          )}
        </div>
      </div>
      <h3 className="pref-finish">Finishing touches</h3>
      <div className="pref-split">
        <div className="pref-box pref-ink">
          {ink}
          {!paid && <LockKeyhole size={12} />}
        </div>
        <div className="pref-box">
          <b>Seasonal effects</b>
          <Options
            name="Seasonal effects"
            labels={[
              ['full', 'Full'],
              ['subtle', 'Subtle'],
              ['off', 'Off'],
            ]}
            value={chosen.effects}
            set={(v) => tryLook({ effects: v as StudioPrefs['effects'] })}
          />
          <p>
            {chosen.effects === 'off'
              ? 'Seasonal decorations are hidden.'
              : chosen.effects === 'subtle'
                ? 'A lighter touch with fewer decorations.'
                : 'The full set of seasonal decorations.'}{' '}
            Motion respects your device settings.
          </p>
          <p>Decorations stay outside the editor and creative canvases.</p>
        </div>
      </div>
      <details className="pref-box pref-image">
        <summary>
          <b>Background image</b>
          <small>
            Optional image, position, dim and blur{!paid && ' · PRO'}
          </small>
          <ChevronDown size={16} />
        </summary>
        <div>
          <div>
            {chosen.background ? (
              <img
                src={chosen.background}
                alt="Background preview"
                style={{ objectPosition: chosen.position }}
              />
            ) : (
              <ImagePlus />
            )}
          </div>
          <section>
            <h4>
              {chosen.background ? 'Your custom image' : 'No custom image'}
            </h4>
            <b>Add your own image</b>
            <p>
              Choose a photo on this device or keep your theme’s plain
              background.
            </p>
            <label className="pf-cta">
              {load ? 'Preparing…' : 'Choose image'}
              <input
                type="file"
                accept="image/webp,image/png,image/jpeg"
                aria-label="Choose image"
                disabled={load}
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  e.target.value = ''
                  loading(true)
                  fail('')
                  try {
                    tryLook({ background: await photo(f) })
                  } catch (e) {
                    fail(message(e))
                  } finally {
                    loading(false)
                  }
                }}
              />
            </label>
            {chosen.background && (
              <button
                className="pf-link"
                onClick={() => tryLook({ background: '' })}
              >
                Remove image
              </button>
            )}
            {error && <p role="alert">{error}</p>}
          </section>
        </div>
        <fieldset disabled={!chosen.background}>
          <legend>Image treatment</legend>
          <label>
            Position
            <select
              value={chosen.position}
              onChange={(e) => tryLook({ position: e.target.value })}
            >
              {[
                'top left',
                'top center',
                'top right',
                'center left',
                'center',
                'center right',
                'bottom left',
                'bottom center',
                'bottom right',
              ].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Dim <output>{chosen.dim}%</output>
            <input
              type="range"
              min="0"
              max="90"
              value={chosen.dim}
              onChange={(e) => tryLook({ dim: +e.target.value })}
            />
          </label>
          <label>
            Blur <output>{chosen.blur}px</output>
            <input
              type="range"
              min="0"
              max="24"
              value={chosen.blur}
              onChange={(e) => tryLook({ blur: +e.target.value })}
            />
          </label>
        </fieldset>
      </details>
      {dirty && (
        <div className="pref-commands">
          {blocked ? (
            <a href="/plans" className="pf-cta">
              Compare editions
            </a>
          ) : (
            <button
              className="pf-cta"
              disabled={load || themeAction.busy}
              onClick={saveLook}
            >
              Save changes
            </button>
          )}
          <button className="pf-btn" onClick={discard}>
            Discard changes
          </button>
        </div>
      )}
      <div className="pref-desk-title">
        <Grid2X2 />
        <div>
          <h4>Home page</h4>
          <h3>Desk style</h3>
          <p>
            Change how your widgets look. You can also try these styles in
            Customize on Home.
          </p>
        </div>
      </div>
      <div className="pref-desks" role="radiogroup" aria-label="Desk style">
        {styles.map((v, i) => (
          <label key={v}>
            <input
              type="radio"
              name="desk-style"
              aria-label={v}
              checked={deskStyle === v}
              onChange={() => setStyle(v)}
            />
            <span className="pref-desk-example" data-style={i}>
              <i />
              <i />
              <i />
            </span>
            <b>{v}</b>
            {!!i && !paid && (
              <em>
                <LockKeyhole size={10} />
                PRO
              </em>
            )}
            <small>{descriptions[i]}</small>
            {deskStyle === v && <Check size={14} />}
          </label>
        ))}
      </div>
      {deskLocked && (
        <p>
          {deskStyle !== styles[0] ? deskStyle : 'Ink spots'} is a Pro feature.
          You’re previewing it. Upgrade to keep it.
        </p>
      )}
      <div className="pref-ink">
        {ink}
        {!paid && <LockKeyhole size={12} />}
      </div>
      <div className="pref-commands">
        <b>{changedStyle ? 'Unsaved change' : 'Current desk style'}</b>
        {deskLocked ? (
          <a
            className="pf-cta"
            href="/plans"
            aria-label="Save desk style"
            title="Compare editions to keep this style"
          >
            Save desk style
          </a>
        ) : (
          <button
            className="pf-cta"
            disabled={!changedStyle || deskAction.busy}
            onClick={() =>
              deskAction.run(async () => {
                const result = await save({ ink: chosen.ink, style: deskStyle })
                update(result)
                reload()
                setStyle(undefined)
                setDraft(({ ink, ...rest }) => rest)
              }, 'Desk style saved.')
            }
          >
            Save desk style
          </button>
        )}
        <button
          className="pf-btn"
          disabled={!changedStyle || deskAction.busy}
          onClick={() => {
            setStyle(undefined)
            setDraft(({ ink, ...rest }) => rest)
          }}
        >
          Cancel
        </button>
      </div>
      {deskAction.notice}
    </section>
  )
}
