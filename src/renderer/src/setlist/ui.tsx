import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../components/Icon'

export const inputClass = 'h-10 w-full rounded-xl border border-line bg-raised px-3 font-semibold'
export const smallInput = 'h-9 rounded-lg border border-line bg-raised px-2 text-sm'
export const buttonClass = 'min-h-10 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised disabled:opacity-40'
export const primaryClass = 'min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-105 disabled:opacity-40'

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm ${className}`}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>
      {children}
    </label>
  )
}

/** The top of an opened service or song: its picture, its name, and the one big button. */
export function Hero({ art, back, onBack, name, label, saving, children, onName }: {
  art: CSSProperties; back: string; onBack(): void; name: string; label: string; saving: boolean; children: ReactNode; onName(name: string): void
}) {
  return (
    <div className="sl-hero">
      <i style={art} aria-hidden="true" />
      <button type="button" className="sl-back" aria-label={back} title={back} onClick={onBack}><Icon name="chevron" size={24} /></button>
      <span className="sl-saved" aria-live="polite">{saving ? 'Saving…' : <><Icon name="check" size={15} />Saved</>}</span>
      <input aria-label={label} title="Tap to rename" value={name} onChange={(e) => onName(e.target.value)} />
      <div>{children}</div>
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line p-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  )
}

/**
 * A list the user can put in order: drag a row by its handle (mouse), or use
 * the up and down buttons (touch and keyboard, where dragging is awkward).
 */
export function ReorderList<T>({
  items,
  keyOf,
  label,
  itemLabel,
  onMove,
  children
}: {
  items: T[]
  keyOf(item: T): string
  label: string
  itemLabel(item: T, index: number): string
  onMove(from: number, to: number): void
  children(item: T, index: number): ReactNode
}) {
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  return (
    <ol aria-label={label} className="reorder flex flex-col gap-2">
      {items.map((item, i) => (
        <li
          key={keyOf(item)}
          onDragOver={(e) => {
            if (dragging === null) return
            e.preventDefault()
            setOver(i)
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (dragging !== null && dragging !== i) onMove(dragging, i)
            setDragging(null)
            setOver(null)
          }}
          className={`flex items-center gap-2 rounded-xl border bg-surface p-2 ${
            over === i && dragging !== null && dragging !== i ? 'border-accent' : 'border-line'
          } ${dragging === i ? 'opacity-50' : ''}`}
        >
          <span
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', String(i))
              setDragging(i)
            }}
            onDragEnd={() => {
              setDragging(null)
              setOver(null)
            }}
            title="Drag to move"
            aria-hidden="true"
            className="grip flex h-9 w-5 cursor-grab items-center justify-center text-muted active:cursor-grabbing"
          >
            ⋮⋮
          </span>
          <div className="min-w-0 flex-1">{children(item, i)}</div>
          <div className="mover flex flex-col">
            <button
              type="button"
              aria-label={`Move ${itemLabel(item, i)} up`}
              disabled={i === 0}
              onClick={() => onMove(i, i - 1)}
              className="flex h-5 w-7 items-center justify-center rounded text-muted hover:bg-raised hover:text-text disabled:opacity-20"
            >
              <Icon name="up" size={14} />
            </button>
            <button
              type="button"
              aria-label={`Move ${itemLabel(item, i)} down`}
              disabled={i === items.length - 1}
              onClick={() => onMove(i, i + 1)}
              className="flex h-5 w-7 items-center justify-center rounded text-muted hover:bg-raised hover:text-text disabled:opacity-20"
            >
              <Icon name="down" size={14} />
            </button>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

/**
 * Edits a copy and saves it a moment after the last change, so typing never
 * waits for storage. Switching to another item saves the pending change first.
 */
export function useAutosave<T extends { id: string }>(
  source: T | null,
  save: (item: T) => Promise<unknown>,
  delay = 400
): [T | null, (change: (draft: T) => T) => void, boolean] {
  const [draft, setDraft] = useState<T | null>(source)
  const [saving, setSaving] = useState(false)
  const pending = useRef<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveRef = useRef(save)
  saveRef.current = save

  const flush = (): void => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const item = pending.current
    pending.current = null
    if (item) {
      setSaving(true)
      void saveRef.current(item).finally(() => setSaving(false))
    }
  }

  // Another item chosen: save what was pending, then show the new one.
  const sourceId = source?.id ?? null
  const shownId = useRef(sourceId)
  useEffect(() => {
    if (shownId.current !== sourceId) {
      flush()
      shownId.current = sourceId
      setDraft(source)
    } else if (!pending.current) {
      setDraft(source)
    }
  }, [source]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const change = (fn: (d: T) => T): void => {
    setDraft((d) => {
      if (!d) return d
      const next = fn(d)
      pending.current = next
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, delay)
      return next
    })
  }
  return [draft, change, saving]
}
