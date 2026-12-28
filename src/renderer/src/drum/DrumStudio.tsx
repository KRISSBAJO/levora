import { ArrangerButton } from './ArrangerPanel'
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { BUILT_IN_KIT_ID, INSTRUMENTS, isBuiltIn, type InstrumentId, type SampleRef } from '@shared/kit'
import { Icon } from '../components/Icon'
import { Inspector } from './Inspector'
import { KitVisual, PLAY_KEYS } from './KitVisual'
import { useKitEditor } from './useKitEditor'

export const SAMPLE_DRAG_TYPE = 'application/x-levora-sample'

const KEY_TO_PIECE = Object.fromEntries(
  Object.entries(PLAY_KEYS).map(([id, key]) => [key.toLowerCase(), id as InstrumentId])
) as Record<string, InstrumentId>

/** Drum Studio: play the kit, shape each piece, and build kits from your own WAV samples. */
export function DrumStudio() {
  const editor = useKitEditor()
  const { kit, kits, samples, notice } = editor
  const [selected, setSelected] = useState<InstrumentId>('snare')
  const [hits, setHits] = useState<Partial<Record<InstrumentId, number>>>({})
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const libraryInput = useRef<HTMLInputElement>(null)

  const hit = useCallback(
    (id: InstrumentId, velocity: number) => {
      editor.audition(id, velocity)
      const stamp = performance.now()
      setHits((h) => ({ ...h, [id]: stamp }))
      setTimeout(() => setHits((h) => (h[id] === stamp ? { ...h, [id]: undefined } : h)), 140)
    },
    [editor]
  )

  // Computer keyboard plays the kit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const id = KEY_TO_PIECE[e.key.toLowerCase()]
      if (!id) return
      e.preventDefault()
      setSelected(id)
      hit(id, e.shiftKey ? 1 : 0.8)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hit])

  /** A drop on a piece or a layer: WAV files from the computer, or samples from the library strip. */
  const dropOn = useCallback(
    async (id: InstrumentId, e: DragEvent, layerIndex?: number) => {
      const fromLibrary = e.dataTransfer.getData(SAMPLE_DRAG_TYPE)
      if (fromLibrary) {
        try {
          const refs = JSON.parse(fromLibrary) as SampleRef[]
          editor.assign(id, refs, layerIndex)
        } catch {
          /* ignore malformed drag data */
        }
        return
      }
      const files = Array.from(e.dataTransfer.files)
      if (files.length === 0) return
      const done = await editor.importFiles(files)
      editor.assign(id, done.map((s) => ({ sampleId: s.id, name: s.name })), layerIndex)
    },
    [editor]
  )

  const builtIn = isBuiltIn(kit)
  const piece = INSTRUMENTS.find(i => i.id === selected)!.name
  const assigned = new Set(kit.instruments[selected].layers.flatMap(l => l.samples.map(s => s.sampleId)))

  return (
    <div className="flex h-full min-h-[680px] flex-col gap-4 p-4 lg:p-5">
      {/* Kit bar */}
      <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
        <Icon name="drum" className="text-accent" />
        {renaming ? (
          <input
            autoFocus
            aria-label="Kit name"
            defaultValue={kit.name}
            onBlur={(e) => {
              editor.rename(e.target.value.trim() || kit.name)
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
            className="h-10 w-64 rounded-xl border border-accent bg-raised px-3 font-semibold"
          />
        ) : (
          <select
            aria-label="Kit"
            value={kit.id}
            onChange={(e) => void editor.selectKit(e.target.value)}
            className="h-10 max-w-72 rounded-xl border border-line bg-raised px-3 font-semibold"
          >
            {kits.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        )}
        <span className="rounded-full bg-ok/15 px-2.5 py-1 text-xs font-semibold text-ok">Playing in the band</span>

        <div className="ml-auto flex flex-wrap gap-2">
          <ArrangerButton/>
          <BarButton onClick={() => void editor.newKit()}>New</BarButton>
          <BarButton onClick={() => void editor.duplicate()}>Duplicate</BarButton>
          <BarButton disabled={builtIn} onClick={() => setRenaming(true)}>
            Rename
          </BarButton>
          <BarButton onClick={() => void editor.importKit()}>Import…</BarButton>
          <BarButton disabled={builtIn} onClick={() => void editor.exportKit()}>
            Export…
          </BarButton>
          {confirmDelete ? (
            <>
              <BarButton
                danger
                onClick={() => {
                  setConfirmDelete(false)
                  void editor.remove()
                }}
              >
                Delete "{kit.name}"
              </BarButton>
              <BarButton onClick={() => setConfirmDelete(false)}>Cancel</BarButton>
            </>
          ) : (
            <BarButton disabled={builtIn} onClick={() => setConfirmDelete(true)}>
              Delete
            </BarButton>
          )}
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 text-sm ${
            notice.tone === 'error' ? 'border-danger/40 text-danger' : 'border-accent/40 bg-accent-soft text-text'
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={() => editor.setNotice(null)} className="text-muted hover:text-text" aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px] gap-4">
        <div className="flex min-h-0 flex-col gap-4">
          <section className="relative min-h-0 flex-1 rounded-3xl border border-line bg-surface p-4">
            <KitVisual
              kit={kit}
              selected={selected}
              hits={hits}
              onHit={hit}
              onSelect={setSelected}
              onDrop={(id, e) => void dropOn(id, e)}
            />
            <p className="pointer-events-none absolute bottom-3 left-5 text-xs text-muted">
              Click or tap to play (center is louder) · keys shown next to each piece, Shift for a hard hit · drop WAV
              files on any drum
            </p>
          </section>

          {/* Sample library strip */}
          <section className="rounded-3xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                Your samples · {samples.length}
              </h2>
              {editor.matchCount>1 && <button type="button" className="rounded-xl border border-line px-3 py-2 text-sm text-accent hover:bg-raised"
                disabled={editor.busy} onClick={()=>void editor.buildMatchedKit()}>
                New kit from {editor.matchCount} matches
              </button>}
              <button
                type="button"
                onClick={() => libraryInput.current?.click()}
                disabled={editor.busy}
                className="flex min-h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised disabled:opacity-50"
              >
                <Icon name="plus" size={16} /> Import WAV
              </button>
              <input
                ref={libraryInput}
                type="file"
                accept=".wav,audio/wav"
                multiple
                hidden
                aria-label="Import WAV files"
                onChange={async (e) => {
                  const files = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  await editor.importFiles(files)
                }}
              />
            </div>
            {samples.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No samples yet. Import WAV files, or drop them straight onto a drum. Levora keeps a copy, so the
                originals can be moved or deleted.
              </p>
            ) : (
              <>
              <p className="mt-2 text-xs text-muted">Select a drum, then add a WAV below. Click the drum to hear it. Changes save automatically.</p>
              <ul className="mt-3 flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                {samples.map((s) => (
                  <li
                    key={s.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(SAMPLE_DRAG_TYPE, JSON.stringify([{ sampleId: s.id, name: s.name }]))
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    onDoubleClick={() => editor.assign(selected, [{ sampleId: s.id, name: s.name }])}
                    title={`Drag onto a drum, or double-click to add to ${INSTRUMENTS.find((i) => i.id === selected)?.name}`}
                    className="flex cursor-grab items-center gap-2 rounded-xl border border-line bg-raised/60 px-3 py-1.5 text-sm active:cursor-grabbing"
                  >
                    <Icon name="wave" size={16} className="text-accent" />
                    <span className="max-w-44 truncate">{s.name}</span>
                    <span className="text-xs text-muted tabular-nums">{s.durationSeconds.toFixed(2)}s</span>
                    <button type="button" disabled={editor.busy || assigned.has(s.id)}
                      aria-label={assigned.has(s.id) ? `${s.name} assigned to ${piece}` : `Add ${s.name} to ${piece}`}
                      className="rounded-lg border border-line px-2 py-1 text-xs text-accent hover:bg-raised disabled:text-ok"
                      onClick={() => editor.assign(selected, [{ sampleId: s.id, name: s.name }])}>
                      {assigned.has(s.id) ? `On ${piece}` : `+ Add to ${piece}`}
                    </button>
                  </li>
                ))}
              </ul>
              </>
            )}
          </section>
        </div>

        <Inspector id={selected} editor={editor} onDropFiles={(id, e, layer) => void dropOn(id, e, layer)} />
      </div>
      {kit.id === BUILT_IN_KIT_ID && (
        <p className="sr-only">The built-in kit is read-only. Your first change makes an editable copy.</p>
      )}
    </div>
  )
}

function BarButton({
  children,
  onClick,
  disabled,
  danger
}: {
  children: ReactNode
  onClick(): void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-10 rounded-xl px-3 text-sm font-semibold disabled:opacity-35 ${
        danger ? 'bg-danger text-white' : 'border border-line hover:bg-raised'
      }`}
    >
      {children}
    </button>
  )
}
