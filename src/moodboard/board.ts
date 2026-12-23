import type { Edge, Node } from '@xyflow/react'
import type { Novel } from '../model'
import { createContext } from 'react'

export type StoryKind = 'character' | 'note' | 'chapter'
export type CardKind =
  | StoryKind
  | 'sticky'
  | 'text'
  | 'quote'
  | 'todo'
  | 'palette'
  | 'shape'
  | 'image'
  | 'drawing'
export type Shape =
  | 'rectangle'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'hexagon'
  | 'star'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-down'
export type CardData = {
  kind: CardKind
  text?: string
  title?: string
  color?: string
  ink?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  align?: 'left' | 'center' | 'right'
  rotation?: number
  radius?: number
  baseW?: number
  baseH?: number
  storyId?: string
  src?: string
  frame?: string
  fit?: 'contain' | 'cover' | 'fill'
  shape?: Shape
  stroke?: number
  tasks?: { text: string; done: boolean }[]
  colors?: string[]
  points?: number[][]
}
export type Card = Node<CardData, 'card'>
export type Link = Edge<
  {
    pattern: 'solid' | 'dashed' | 'flowing'
    color: string
    thickness: number
    behind?: boolean
  },
  'thread'
>
export type Content = {
  nodes: Card[]
  edges: Link[]
  background?: string
  grid?: boolean
}
export type Board = Content & {
  id: string
  title: string
  updated: number
  deleted?: number
  snapshots?: { title: string; time: number; content: Content }[]
}
export const CardContext = createContext<{
  doc: Novel
  locked: boolean
  update: (id: string, patch: Partial<CardData>) => void
  remove: (id: string) => void
  duplicate: (id: string) => void
  openStory: (data: CardData) => void
  layer: (id: string, front: boolean) => void
}>(null!)
