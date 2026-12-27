import {
  AlignLeft,
  BookOpen,
  LayoutPanelLeft,
  PanelLeft,
  PanelTop,
} from 'lucide-react'
import type { StudioPrefs } from '../preferences'
import './layout-preferences.css'

const navigation = [
  [
    'sidebar',
    'Sidebar',
    PanelLeft,
    'Sidebar stays on the left and moves the content to the right.',
  ],
  [
    'top',
    'Top Bar',
    PanelTop,
    'Profile sections sit across the top, leaving more room for the page.',
  ],
  [
    'tabs',
    'Left Tabs',
    AlignLeft,
    'Compact tabs on the left keep each section within reach.',
  ],
] as const

const layouts = [
  [
    'classic',
    'Classic',
    'The layout you know',
    'Your pages on the left, tools across the top and settings on the right.',
  ],
  [
    'menu',
    'Menu bar',
    'New',
    'Menus across the top, like a word processor, and a wide, quiet page.',
  ],
  [
    'studio',
    'Studio',
    'Studio view',
    'An outline on the left, book settings on the right and a status bar below the page.',
  ],
] as const

export default function LayoutPreferences({
  prefs,
  change,
  match,
}: {
  prefs: StudioPrefs
  change: (patch: Partial<StudioPrefs>) => void
  match: (terms: string) => boolean
}) {
  return (
    <>
      {match('Navigation style profile sidebar top bar left tabs') && (
        <section className="pf-card pf-layout-choice">
          <h2>
            <LayoutPanelLeft /> Navigation style
          </h2>
          <p>Choose how you navigate your profile and account settings.</p>
          <div
            className="pf-nav-options"
            role="radiogroup"
            aria-label="Navigation style"
          >
            {navigation.map(([value, name, Icon]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="navigation"
                  aria-label={name}
                  value={value}
                  checked={prefs.navigation === value}
                  onChange={() => change({ navigation: value })}
                />
                <Icon aria-hidden="true" size={15} /> {name}
              </label>
            ))}
          </div>
          <p aria-live="polite">
            {navigation.find(([value]) => value === prefs.navigation)?.[3]}
          </p>
        </section>
      )}
      {match(
        'Book Designer layout classic menu bar studio pages outline settings',
      ) && (
        <section className="pf-card pf-layout-choice">
          <h2>
            <BookOpen /> Book Designer
          </h2>
          <p>
            Choose where the design tools appear. Your printed pages stay the
            same in every layout.
          </p>
          <div
            className="pf-design-options"
            role="radiogroup"
            aria-label="Book Designer layout"
          >
            {layouts.map(([value, name, tag, description]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="designer"
                  aria-label={name}
                  value={value}
                  checked={prefs.designer === value}
                  onChange={() => change({ designer: value })}
                />
                <span
                  aria-hidden="true"
                  className="pf-layout-drawing"
                  data-preview={value}
                >
                  <i />
                  <i />
                  <i />
                </span>
                <strong>
                  {name}
                  <small>{tag}</small>
                </strong>
                <span>{description}</span>
              </label>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
