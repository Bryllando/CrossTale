import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, message, type Novel, type RecordData } from './model'
import { WritingActivity, type Activity } from './activity'

// A second tab may be editing the same novel. Keep its pending copy separate.
function pendingCopy(id: string): (RecordData & { activity?: Activity }) | undefined {
  try {
    const draft = JSON.parse(
      sessionStorage.getItem('crosstales:draft:' + id) || 'null',
    )
    if (
      draft?.id === id &&
      Number.isInteger(draft.revision) &&
      Array.isArray(draft.document?.chapters)
    )
      return draft
  } catch {
    // A blocked storage area shouldn't prevent opening the server copy.
  }
}

export function useManuscript(id: string) {
  const [doc, setDoc] = useState<Novel>()
  const [status, setStatus] = useState('Opening…')
  const [problem, setProblem] = useState('')
  const [conflict, setConflict] = useState(false)
  const [activity] = useState(() => new WritingActivity())
  useEffect(() => activity.listen(), [activity])
  const data = useRef<Novel | undefined>(undefined),
    revision = useRef(0),
    dirty = useRef(false)
  const locked = useRef(false),
    saving = useRef<Promise<boolean> | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const backupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const backup = useCallback(() => {
    clearTimeout(backupTimer.current)
    try {
      const key = 'crosstales:draft:' + id
      if (!dirty.current) sessionStorage.removeItem(key)
      else
        sessionStorage.setItem(
          key,
          JSON.stringify({
            id,
            revision: revision.current,
            document: data.current,
            activity: activity.pending,
          }),
        )
      return true
    } catch {
      return false
    }
  }, [id, activity])
  const load = useCallback(
    async (discardPending = false) => {
      setProblem('')
      setStatus('Opening…')
      try {
        const row = await api<RecordData>('novels/' + id)
        // Access to the novel must be verified before offering any pending text.
        const pending = !discardPending && pendingCopy(id)
        if (pending) {
          activity.restore(pending.activity)
          data.current = pending.document
          revision.current = pending.revision
          dirty.current = true
          locked.current = pending.revision !== row.revision
          setConflict(locked.current)
          setDoc(pending.document)
          setStatus('Unsaved changes')
          setProblem(
            locked.current
              ? 'This tab recovered a draft, but the saved novel has changed. Download your draft before reloading the saved version.'
              : 'Recovered unsaved changes from this tab. Review them and retry saving.',
          )
          return
        }
        activity.restore()
        data.current = row.document
        revision.current = row.revision
        dirty.current = false
        locked.current = false
        backup()
        setDoc(row.document)
        setStatus('Saved')
        setProblem('')
        setConflict(false)
      } catch (e) {
        setProblem(message(e))
        setStatus('Could not open novel')
      }
    },
    [id, backup, activity],
  )
  useEffect(() => {
    void load()
    return () => {
      clearTimeout(timer.current)
      clearTimeout(backupTimer.current)
    }
  }, [load])
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current)
    if (locked.current) return false
    if (saving.current) return saving.current
    const write = async () => {
      while (dirty.current && data.current) {
        const snapshot = data.current
        const batch = { ...activity.pending }
        setStatus('Saving…')
        try {
          const result = await api<{ revision: number }>(
            'novels/' + id,
            'PUT',
            { revision: revision.current, document: snapshot, activity: batch },
          )
          activity.saved(batch)
          revision.current = result.revision
          dirty.current = data.current !== snapshot
          backup()
        } catch (e) {
          locked.current = e instanceof ApiError && e.status === 409
          setConflict(locked.current)
          const cached = backup()
          setProblem(
            message(e) +
              (cached
                ? ''
                : ' This tab could not store a backup. Download the draft before leaving.'),
          )
          setStatus('Unsaved changes')
          return false
        }
      }
      setProblem('')
      setStatus('Saved')
      return true
    }
    saving.current = write()
    try {
      return await saving.current
    } finally {
      saving.current = undefined
    }
  }, [id, backup, activity])
  function edit(next: Novel, sceneText = false) {
    activity.edit(data.current, next)
    data.current = next
    dirty.current = true
    setDoc(next)
    setStatus('Unsaved changes')
    clearTimeout(timer.current)
    clearTimeout(backupTimer.current)
    if (sceneText) backupTimer.current = setTimeout(backup, 1000)
    timer.current = setTimeout(() => void flush(), sceneText ? 3000 : 550)
  }
  useEffect(() => {
    function protect(e: BeforeUnloadEvent) {
      if (dirty.current) {
        backup()
        e.preventDefault()
        e.returnValue = ''
      }
    }
    function visibility() {
      if (document.visibilityState === 'hidden' && dirty.current) {
        backup()
        void flush()
      }
    }
    window.addEventListener('beforeunload', protect)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('beforeunload', protect)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [flush, backup])
  return { doc, edit, flush, status, problem, conflict, load, activity }
}
