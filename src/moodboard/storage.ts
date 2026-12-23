import type { Novel, Pin } from '../model'
import type { Board, Card, Content } from './board'

// One versioned record per board fits the existing SQLite manuscript API, including
// older running servers. The gallery can reuse unmodified boards (and their images).
const format = 'crosstales:board:1'
const decoded = new WeakMap<Pin, Board>()
const encoded = new WeakMap<Board, Pin>()

function remember(pin: Pin, board: Board) {
  decoded.set(pin, board)
  encoded.set(board, pin)
  return board
}

export function readBoards(pins: Pin[]): Board[] {
  const legacy = pins.filter((p) => !p.color.startsWith('crosstales:board:'))
  const boards = pins
    .filter((p) => p.color.startsWith('crosstales:board:'))
    .map((pin) => {
      const known = decoded.get(pin)
      if (known) return known
      const board = JSON.parse(pin.text)
      if (
        pin.color !== format ||
        board?.id !== pin.id ||
        typeof board.title !== 'string' ||
        !Array.isArray(board.nodes) ||
        !Array.isArray(board.edges)
      )
        throw new Error('Unknown board format')
      return remember(pin, board)
    })
  if (legacy.length) {
    const paper: Record<string, string> = {
      Honey: '#fde68a',
      Rose: '#fecdd3',
      Sage: '#c6e3bd',
    }
    const nodes: Card[] = legacy.map((pin) => ({
      type: 'card',
      id: pin.id,
      width: 200,
      height: 200,
      position: { x: pin.x * 10, y: pin.y * 6 },
      data: {
        kind: 'sticky',
        text: pin.text,
        color: paper[pin.color] ?? paper.Honey,
      },
    }))
    boards.push({
      id: legacy[0].id,
      title: 'Moodboard',
      updated: 0,
      nodes,
      edges: [],
    })
  }
  return boards
}

export function withBoards(doc: Novel, boards: Board[]): Novel {
  const pins = boards.map((board) => {
    const cached = encoded.get(board)
    if (cached) return cached
    const pin = {
      id: board.id,
      color: format,
      x: 0,
      y: 0,
      text: JSON.stringify(board),
    }
    remember(pin, board)
    return pin
  })
  return { ...doc, pins }
}

// Leave room for the revision envelope and don't strand the user with an
// unsaveable manuscript when they import photos or duplicate large boards.
export function fits(doc: Novel) {
  return new Blob([JSON.stringify(doc)]).size < 12 * 1024 * 1024 - 1024
}

export function contentOf({
  nodes,
  edges,
  grid,
  background,
}: Content): Content {
  return {
    nodes: nodes.map(({ id, type, position, width, height, data }) => ({
      id,
      type,
      position,
      width,
      height,
      data,
    })),
    edges: edges.map(({ selected, ...edge }) => edge),
    grid,
    background,
  }
}

export function preference(key: string, fallback = ''): string {
  try {
    return localStorage.getItem('crosstales:board:' + key) ?? fallback
  } catch {
    return fallback
  }
}
export function rememberPreference(key: string, value: string) {
  try {
    localStorage.setItem('crosstales:board:' + key, value)
  } catch {
    /* Private browsing. */
  }
}
