import { useLayoutEffect, useRef, useState } from 'react'
import {
  applyNodeChanges,
  applyEdgeChanges,
  type NodeChange,
  type EdgeChange,
  type XYPosition,
} from '@xyflow/react'
import { uid, type Novel } from '../model'
import type { Board, Card, CardData, Content, Link } from './board'
import { contentOf } from './storage'

const sizes: Record<CardData['kind'], [number, number]> = {
  sticky: [200, 200],
  quote: [280, 130],
  text: [280, 96],
  shape: [150, 150],
  todo: [340, 260],
  palette: [260, 100],
  image: [220, 220],
  drawing: [150, 150],
  chapter: [240, 210],
  character: [220, 300],
  note: [260, 300],
}

export function makeCard(
  data: CardData,
  center: XYPosition,
  size = sizes[data.kind],
): Card {
  const [width, height] = size
  const position = {
    x: Math.round(center.x - width / 2),
    y: Math.round(center.y - height / 2),
  }
  return {
    id: uid(),
    type: 'card',
    position,
    width,
    height,
    data,
    selected: true,
  }
}

type Graph = Pick<Content, 'nodes' | 'edges'>
function deselect(graph: Graph): Graph {
  return {
    nodes: graph.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
    edges: graph.edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
  }
}
export function selected(graph: Graph) {
  const nodes = graph.nodes.filter((n) => n.selected)
  const ids = new Set(nodes.map((n) => n.id))
  return {
    nodes,
    edges: graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
  }
}

export function useBoard(
  board: Board,
  change: (b: Board, novel?: Novel) => boolean,
) {
  // Pointer movement and selection belong to the current view. Commit each
  // drag/resize once, even when React Flow emits multiple changes per frame.
  const [view, setView] = useState(board)
  const current = useRef(board)
  const saved = useRef(board)
  const past = useRef<Content[]>([])
  const future = useRef<Content[]>([])
  const group = useRef({ key: '', time: 0 })
  const store = useRef(change)
  useLayoutEffect(() => {
    store.current = change
    if (saved.current !== board) {
      saved.current = board
      show(board)
      past.current = []
      future.current = []
    }
  }, [board, change])
  function show(next: Board) {
    current.current = next
    setView(next)
  }
  function persist(changes: Partial<Board>, novel?: Novel) {
    const next = { ...current.current, ...changes, updated: Date.now() }
    const clean = { ...next, ...contentOf(next) }
    if (!store.current(clean, novel)) {
      show(saved.current)
      return false
    }
    saved.current = clean
    show(next)
    return true
  }
  function commit(changes: Partial<Content>, key = '', novel?: Novel) {
    const previous = saved.current
    if (!persist(changes, novel)) return false
    const time = Date.now()
    if (!key || key !== group.current.key || time - group.current.time > 650) {
      past.current = [...past.current.slice(-39), contentOf(previous)]
    }
    group.current = { key, time }
    future.current = []
    return true
  }
  function undo(redo = false) {
    const [from, to] = redo
      ? [future.current, past.current]
      : [past.current, future.current]
    const previous = contentOf(saved.current)
    const next = from.at(-1)
    if (next && persist(next)) {
      from.pop()
      to.push(previous)
      group.current.key = ''
    }
  }
  function onNodesChange(changes: NodeChange<Card>[]) {
    const nodes = applyNodeChanges(changes, current.current.nodes)
    if (
      changes.some(
        (c) =>
          (c.type === 'position' && !c.dragging && c.position) ||
          (c.type === 'dimensions' && c.resizing === false),
      )
    )
      commit({ nodes })
    else show({ ...current.current, nodes })
  }
  function onEdgesChange(changes: EdgeChange<Link>[]) {
    show({
      ...current.current,
      edges: applyEdgeChanges(changes, current.current.edges),
    })
  }
  function update(id: string, patch: Partial<CardData>) {
    commit(
      {
        nodes: current.current.nodes.map((n) =>
          n.id !== id ? n : { ...n, data: { ...n.data, ...patch } },
        ),
      },
      id + Object.keys(patch).join(),
    )
  }
  function layer(id: string, front: boolean) {
    const nodes = [...current.current.nodes]
    const index = nodes.findIndex((n) => n.id === id)
    if (index < 0) return
    const [node] = nodes.splice(index, 1)
    if (front) nodes.push(node)
    else nodes.unshift(node)
    commit({ nodes })
  }
  function remove(id?: string) {
    const { nodes, edges } = current.current
    const rest = nodes.filter((n) => (id ? n.id !== id : !n.selected))
    const ids = new Set(rest.map((n) => n.id))
    const kept = edges.filter(
      (e) =>
        (id ? e.id !== id : !e.selected) &&
        ids.has(e.source) &&
        ids.has(e.target),
    )
    if (rest.length !== nodes.length || kept.length !== edges.length)
      commit({ nodes: rest, edges: kept })
  }
  function add(nodes: Card[], links: Link[] = [], novel?: Novel) {
    if (!nodes.length) return
    const base = deselect(current.current)
    return commit(
      { nodes: base.nodes.concat(nodes), edges: base.edges.concat(links) },
      '',
      novel,
    )
  }
  function duplicate(id?: string, copied?: Graph) {
    const { nodes, edges } =
      copied ??
      (id
        ? { nodes: current.current.nodes.filter((n) => n.id === id), edges: [] }
        : selected(current.current))
    const ids = new Map(nodes.map((n) => [n.id, uid()]))
    add(
      nodes.map((n) => ({
        ...n,
        id: ids.get(n.id)!,
        selected: true,
        position: { x: n.position.x + 32, y: n.position.y + 32 },
      })),
      edges.map((e) => ({
        ...e,
        id: uid(),
        source: ids.get(e.source)!,
        target: ids.get(e.target)!,
      })),
    )
  }
  function selectAll(all: boolean) {
    show({
      ...current.current,
      ...deselect(current.current),
      nodes: current.current.nodes.map((n) => ({ ...n, selected: all })),
    })
  }
  return {
    view,
    current,
    add,
    commit,
    persist,
    undo,
    canUndo: !!past.current.length,
    canRedo: !!future.current.length,
    onNodesChange,
    onEdgesChange,
    update,
    layer,
    remove,
    duplicate,
    selectAll,
  }
}
