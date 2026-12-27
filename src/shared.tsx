import { useEffect, useRef, type ReactNode } from 'react'

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <a
      className={
        'brand inline-flex items-center gap-2 ' + (light ? 'brand-light' : '')
      }
      href="/"
      aria-label="CrosSTales home"
    >
      <img src="/brand/CrosSTales.svg" width="38" height="38" alt="" />
      <span>CrosSTales</span>
    </a>
  )
}
export function Rule() {
  return (
    <div className="rule" aria-hidden="true">
      <span />✧<span />
    </div>
  )
}
export function Dialog({
  title,
  subtitle,
  className = '',
  close,
  children,
}: {
  title: string
  subtitle?: string
  className?: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'dialog ' + className}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); close() }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="dialog-subtitle">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          onClick={close}
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Policy({ kind, close }: { kind: string; close: () => void }) {
  return (
    <Dialog title={kind} close={close}>
      {kind === 'Privacy Policy' ? (
        <p>
          Your account email, pen name, and manuscripts are stored in this
          installation’s SQLite database. Your browser uses a session cookie to
          keep you signed in. Signing out clears that session. You can delete
          individual novels from your library. A friend can read a novel
          only while you share it with them. While session tracking is on, the
          database also keeps when each writing session began, its length and
          its word count. You can turn tracking off in Preferences.
        </p>
      ) : (
        <p>
          CrosSTales is a writing workspace. Your words and story ideas belong
          to you. Use your own account and keep copies of important manuscripts
          through the export menu in Book Design.
        </p>
      )}
    </Dialog>
  )
}
