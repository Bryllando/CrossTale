import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CloudCheck,
  CloudUpload,
  Download,
  Ellipsis,
  FileJson,
  History,
  LayoutGrid,
  Link2,
  LoaderCircle,
  Pencil,
  Redo2,
  Undo2,
} from 'lucide-react'
import { useReactFlow } from '@xyflow/react'
import { Dialog } from '../shared'
import { download } from '../model'
import type { Board, Card, Link } from './board'
import { contentOf } from './storage'
import type { useBoard } from './useBoard'

export async function imageData(file: File, max: number) {
  if (!/^image\/(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(file.type))
    throw new Error('Choose a PNG, JPEG, GIF, AVIF, BMP or WebP image.')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const ratio = Math.min(max / Math.max(bitmap.width, bitmap.height), 1)
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return {
    src: canvas.toDataURL('image/webp', 0.84),
    ratio: canvas.width / canvas.height,
  }
}

export function backgroundStyle(background?: string) {
  if (background?.startsWith('data:image/'))
    return { backgroundImage: 'url("' + background + '")' }
  if (background)
    return { backgroundColor: background, backgroundImage: 'none' }
  return {}
}

type Props = {
  novel: string
  model: ReturnType<typeof useBoard>
  back: () => void
  status: string
  flush: () => Promise<boolean>
  notify: (message: string) => void
  locked: boolean
}
export default function BoardHeader({
  novel,
  model,
  back,
  status,
  flush,
  notify,
  locked,
}: Props) {
  const board = model.view
  const flow = useReactFlow<Card, Link>()
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState(false)
  const [history, setHistory] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function dismiss(e: PointerEvent) {
      if (!actions.current?.contains(e.target as HTMLElement)) setMenu(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu(false)
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  async function png() {
    setBusy(true)
    try {
      const { toCanvas } = await import('html-to-image')
      const root = document.querySelector<HTMLElement>(
        '.mb-canvas .react-flow__viewport',
      )!
      const bounds = flow.getNodesBounds(flow.getNodes())
      const width = board.nodes.length ? Math.ceil(bounds.width + 120) : 1280
      const height = board.nodes.length ? Math.ceil(bounds.height + 120) : 720
      const scale = Math.min(2, 4096 / Math.max(width, height))
      const layer = await toCanvas(root, {
        width,
        height,
        pixelRatio: scale,
        preferredFontFormat: 'woff2',
        style: {
          transform:
            'translate(' + (60 - bounds.x) + 'px,' + (60 - bounds.y) + 'px)',
          transformOrigin: '0 0',
          overflow: 'visible',
        },
        filter: (el) =>
          !el.classList?.contains('mb-no-export') &&
          !el.matches?.(
            '.react-flow__handle,.react-flow__resize-control,.react-flow__edge-interaction,.mc-new-task,.mc-ref-footer button,.mc-bio button',
          ),
      })
      const ctx = layer.getContext('2d')!
      ctx.globalCompositeOperation = 'destination-over'
      if (board.background?.startsWith('data:image/')) {
        const photo = new Image()
        photo.src = board.background
        await photo.decode()
        const zoom = Math.max(
          layer.width / photo.width,
          layer.height / photo.height,
        )
        const w = photo.width * zoom,
          h = photo.height * zoom
        ctx.drawImage(
          photo,
          (layer.width - w) / 2,
          (layer.height - h) / 2,
          w,
          h,
        )
      } else {
        ctx.fillStyle = board.background || '#dfac6d'
        ctx.fillRect(0, 0, layer.width, layer.height)
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        layer.toBlob(resolve),
      )
      if (!blob) throw new Error()
      download(board.title + '.png', blob, 'image/png')
    } catch {
      notify('Could not export this board. Try exporting JSON instead.')
    } finally {
      setBusy(false)
    }
  }
  function snapshot() {
    const item = {
      title: board.title,
      time: Date.now(),
      content: contentOf(board),
    }
    if (model.persist({ snapshots: [item, ...(board.snapshots || [])] }))
      notify('Version saved')
  }
  function restore(item: NonNullable<Board['snapshots']>[number]) {
    if (model.commit(item.content)) {
      setHistory(false)
      requestAnimationFrame(
        () => void flow.fitView({ padding: 0.2, duration: 300 }),
      )
    }
  }

  return (
    <>
      <div className="mb-crumb">
        <button title="Back to moodboards" onClick={back}>
          <ArrowLeft size={14} />
        </button>
        <span>{novel}</span>
        <ChevronRight size={13} />
        <LayoutGrid size={13} />
        {editing ? (
          <input
            autoFocus
            aria-label="Board title"
            maxLength={50}
            defaultValue={board.title}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              const title = e.target.value.trim()
              if (title && title !== board.title) model.persist({ title })
              setEditing(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.value = board.title
              if (e.key === 'Enter' || e.key === 'Escape')
                e.currentTarget.blur()
            }}
          />
        ) : (
          <button
            className="mb-title"
            title="Double-click to rename"
            disabled={locked}
            onDoubleClick={() => setEditing(true)}
            onClick={(e) => {
              if (!e.detail) setEditing(true)
            }}
          >
            <strong>{board.title}</strong>
            <Pencil size={11} />
          </button>
        )}
        <button
          title={status}
          aria-label="Save board"
          onClick={() => void flush()}
        >
          {status === 'Saved' ? (
            <CloudCheck size={18} color="#56783b" />
          ) : (
            <CloudUpload size={18} />
          )}
          <span className="sr-only" aria-live="polite">
            {status}
          </span>
        </button>
      </div>
      <div className="mb-more" ref={actions}>
        <button
          title="Board menu"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {busy ? <LoaderCircle size={17} /> : <Ellipsis size={17} />}
        </button>
        {menu && (
          <div role="menu" onClick={() => setMenu(false)}>
            <button
              role="menuitem"
              disabled={!model.canUndo || locked}
              onClick={() => model.undo()}
            >
              <Undo2 />
              Undo
            </button>
            <button
              role="menuitem"
              disabled={!model.canRedo || locked}
              onClick={() => model.undo(true)}
            >
              <Redo2 />
              Redo
            </button>
            <hr />
            <button role="menuitem" disabled={busy} onClick={() => void png()}>
              <Download />
              Export PNG
            </button>
            <button
              role="menuitem"
              onClick={() =>
                download(
                  board.title + '.json',
                  JSON.stringify(
                    { title: board.title, ...contentOf(board) },
                    null,
                    2,
                  ),
                  'application/json',
                )
              }
            >
              <FileJson />
              Export JSON
            </button>
            <button role="menuitem" onClick={() => setHistory(true)}>
              <History />
              Version history
            </button>
            <hr />
            <button
              role="menuitem"
              onClick={() => {
                setCopied(false)
                setSharing(true)
              }}
            >
              <Link2 />
              Share board
            </button>
          </div>
        )}
      </div>
      {history && (
        <Dialog
          title="Version History"
          className="mb-dialog"
          close={() => setHistory(false)}
        >
          <button className="primary" disabled={locked} onClick={snapshot}>
            Save snapshot
          </button>
          {!board.snapshots?.length && <p>No saved versions yet.</p>}
          {board.snapshots?.map((item, index) => (
            <div className="mb-version" key={item.time}>
              <span>
                {item.title}
                <small>{new Date(item.time).toLocaleString()}</small>
              </span>
              <button
                className="outline"
                disabled={locked}
                onClick={() => restore(item)}
              >
                Restore
              </button>
              <button
                disabled={locked}
                onClick={() =>
                  model.persist({
                    snapshots: board.snapshots?.filter((_, i) => i !== index),
                  })
                }
              >
                Remove
              </button>
            </div>
          ))}
        </Dialog>
      )}
      {sharing && (
        <Dialog
          title="Board link"
          className="mb-dialog"
          close={() => setSharing(false)}
        >
          <p>
            This link opens the board on this installation. Access requires your
            signed-in account.
          </p>
          <input
            ref={field}
            readOnly
            value={location.href}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.href)
                setCopied(true)
              } catch {
                field.current?.select()
              }
            }}
          >
            {copied ? (
              <>
                <Check size={15} />
                Copied
              </>
            ) : (
              'Copy link'
            )}
          </button>
        </Dialog>
      )}
    </>
  )
}
