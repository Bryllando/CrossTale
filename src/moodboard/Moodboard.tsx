import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react'
import type { PanelProps } from '../Studio'
import { api, uid } from '../model'
import type { Usage } from '../editions/types'
import plans from '../editions/plans.json'
import type { Board, CardData } from './board'
import { fits, readBoards, withBoards } from './storage'
import BoardGallery from './BoardGallery'
import BoardLoader from './BoardLoader'

const Canvas = lazy(() => import('./Canvas'))
const boardId = () => new URLSearchParams(location.search).get('board')

// Mounts alongside the canvas, so it reports the board once the canvas is on
// screen and clears the report when the canvas closes.
function Mounted({
  id,
  report,
}: {
  id: string
  report: (id: string | null) => void
}) {
  useEffect(() => {
    report(id)
    return () => report(null)
  }, [id, report])
  return null
}

type Props = PanelProps & {
  novelId: string
  navigation: ReactNode
  status: string
  flush: () => Promise<boolean>
  openStory: (card: CardData) => void
}

export default function Moodboard({
  novelId,
  doc,
  edit,
  navigation,
  status,
  flush,
  openStory,
}: Props) {
  const [active, setActive] = useState(boardId)
  const [mounted, setMounted] = useState<string | null>(null)
  const [warning, setWarning] = useState('')
  const [remaining, setRemaining] = useState<number>()
  const [quotaError,setQuotaError] = useState(false)
  useEffect(() => {
    let active = true
    api<Usage>('membership').then(({books,edition}) => {
      const cap = plans[edition.plan].boards
      const other = books.reduce((sum,b) => sum + (b.id === novelId ? 0 : b.boards), 0)
      if(active) setRemaining(cap === null ? Infinity : cap - other)
    }).catch(() => { if(active) setQuotaError(true) })
    return () => {active = false}
  }, [novelId])
  const boards = useMemo(() => {
    try {
      return readBoards(doc.pins)
    } catch {
      return null
    }
  }, [doc.pins])
  useEffect(() => {
    const back = () => setActive(boardId())
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  if (!boards)
    return (
      <>
        <div className="studio-nav">{navigation}</div>
        <p role="alert">
          This board format could not be read. The original cards have been
          preserved.
        </p>
      </>
    )

  const board = boards.find((b) => b.id === active && !b.deleted)
  function open(id: string) {
    history.pushState({ gallery: true }, '', location.pathname + '?board=' + id)
    setActive(id)
  }
  function close() {
    void flush()
    if (history.state?.gallery) history.back()
    else {
      history.replaceState(null, '', location.pathname)
      setActive(null)
    }
  }
  function save(next: Board[], novel = doc) {
    const count = next.filter(b => !b.deleted).length
    if (count > (boards?.filter(b => !b.deleted).length ?? 0) && (remaining === undefined || count > remaining)) {
      setWarning(remaining === undefined ? (quotaError ? 'Could not check your usage. Reload to try again.' : 'Checking your usage. Try again in a moment.') : 'Moodboard limit reached across your library.')
      return false
    }
    const manuscript = withBoards(novel, next)
    if (!fits(manuscript)) {
      setWarning(
        'This change would exceed the 12 MB novel limit. Use a smaller image or remove a snapshot.',
      )
      return false
    }
    setWarning('')
    edit(manuscript)
    return true
  }

  return (
    <>
      {warning && (
        <div role="alert" className="mb-size-warning error">
          {warning}
          {warning.startsWith('Moodboard limit') && <button onClick={async()=>{if(await flush()) location.assign('/plans')}}>Compare editions</button>}
          <button onClick={() => setWarning('')}>Dismiss</button>
        </div>
      )}
      {board && (
        <BoardLoader key={board.id} ready={mounted === board.id} />
      )}
      {board ? (
        <Suspense fallback={null}>
          <Mounted id={board.id} report={setMounted} />
          <Canvas
            key={board.id}
            board={board}
            doc={doc}
            status={status}
            flush={flush}
            back={close}
            openStory={openStory}
            change={(next, novel) =>
              save(
                boards.map((b) => (b.id === next.id ? next : b)),
                novel,
              )
            }
          />
        </Suspense>
      ) : (
        <>
          {active && (
            <p role="status">
              This board is unavailable. Check the trash or choose another
              board.
            </p>
          )}
          <BoardGallery
            navigation={navigation}
            doc={doc}
            boards={boards}
            open={open}
            change={save}
            create={(title) => {
              const item: Board = {
                id: uid(),
                title,
                updated: Date.now(),
                nodes: [],
                edges: [],
              }
              if (save([...boards, item])) open(item.id)
            }}
          />
        </>
      )}
    </>
  )
}
