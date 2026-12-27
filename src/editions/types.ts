import catalog from './plans.json'
export type Plan = keyof typeof catalog
export const plans = Object.keys(catalog) as Plan[]
export type Bookplate = {
  theme: string
  frame: string
  title: string
  banner: string
}
export type Edition = {
  preferences?: Partial<import('../preferences').StudioPrefs>
  winterFree?: boolean
  plan: Plan
  mode: 'preview' | 'stripe-test' | 'disabled'
  until: number | null
  style: Bookplate
}
export type Usage = {
  edition: Edition
  maxBytes: number
  books: {
    id: string
    title: string
    bytes: number
    characters: number
    chapters: number
    final: number
    boards: number
    notes: number
    links: number
  }[]
}
export const price = (p: Plan) =>
  p === 'wanderer' ? 'Free' : '₱' + catalog[p].price.toLocaleString('en-PH')
export const term = (p: Plan) =>
  p === 'storyteller' ? '/ month' : p === 'legend' ? 'lifetime' : 'forever'
export const canUse = (edition?: Edition) =>
  !!edition && edition.plan !== 'wanderer'
export const tools = {
  timeline: {
    title: 'Interactive timeline',
    detail: 'Arrange story events, mark dates and link them to chapters.',
  },
  atlas: {
    title: 'Worldbuilding Atlas',
    detail: 'Place towns, kingdoms and hidden paths on a map of your world.',
  },
  insights: {
    title: 'Advanced analytics',
    detail:
      'Compare chapter pacing and see how many words each point of view receives.',
  },
  revisions: {
    title: 'Version comparison',
    detail: 'See what changed between a saved daily draft and your manuscript.',
  },
  design: {
    title: 'Book Designer',
    detail:
      'Decorate print editions with illuminated chapter openings and ornaments.',
  },
  theme: {
    title: 'Premium themes',
    detail:
      'Write on forest or midnight stationery and choose your author frame.',
  },
  cosmetics: {
    title: 'Lifetime cosmetics',
    detail: 'Use the dragon banner, royal frame and Keeper of Legends title.',
  },
}
export type Tool = keyof typeof tools
export const usagePath = '/profile?tab=usage'
