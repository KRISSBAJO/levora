import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { isBuiltIn, type InstrumentId, type SampleRef } from '@shared/kit'
import { usePerformance } from '../audio/PerformanceContext'
import { Icon, type IconName } from '../components/Icon'
import { styleArt } from '../groove/styleArt'
import { givePad } from '@shared/hardware'
import { BandIcon } from '../band/BandIcon'
import { useHardware } from '../hardware/HardwareContext'
import { useSettings } from '../settings/SettingsContext'
import { PadPanel } from './PadPanel'
import { DrumPanel, SAMPLE_DRAG_TYPE } from './DrumPanel'
import { PlayOnPhone } from '../remote/PlayOnPhone'
import { drumsFromPhones } from '../remote/playing'
import { Kit3D } from './Kit3D'
import { KitPads, PictureColours, PLAY_KEYS } from './KitPads'
import { useKitEditor } from './useKitEditor'
import '../band/musicians.css'
import './drumStudio.css'

const KEY_TO_PIECE = Object.fromEntries(
  Object.entries(PLAY_KEYS).map(([id, key]) => [key.toLowerCase(), id as InstrumentId])
) as Record<string, InstrumentId>

/** Drum Studio: play the kit, shape each piece, and build kits from your own WAV samples. */
export function DrumStudio() {
  const editor = useKitEditor()
  const perf = usePerformance()
  const { kit, kits, notice } = editor
  const [selected, setSelected] = useState<InstrumentId>('snare')
  const [hits, setHits] = useState<Partial<Record<InstrumentId, number>>>({})
  const [renaming, setRenaming] = useState(false)

  const { audition } = editor
  const auditionRef = useRef(audition)
  auditionRef.current = audition
  const show = useCallback((id: InstrumentId) => {
    setSelected(id)
    const stamp = performance.now()
    setHits((h) => ({ ...h, [id]: stamp }))
    setTimeout(() => setHits((h) => (h[id] === stamp ? { ...h, [id]: undefined } : h)), 140)
  }, [])
  const hit = useCallback((id: InstrumentId, velocity = 0.85) => {
    auditionRef.current(id, velocity)
    show(id)
  }, [show])

  /* ---------- real drum pads ---------- */

  const { settings, update } = useSettings()
  const { status, devices, onPad } = useHardware()
  const [padsOpen, setPadsOpen] = useState(false)
  /** The real pad that the next drum tapped is for. */
  const [padAt, setPadAt] = useState<number | null>(null)
  // The pad has sounded already, on its way in: only its picture is left to do.
  useEffect(() => onPad((_, drum) => { if (drum) show(drum) }), [onPad, show])
  const openPads = (): void => {
    if (settings && !settings.hardware.midiEnabled) void update({ hardware: { ...settings.hardware, midiEnabled: true } })
    setPadsOpen(true)
  }
  const closePads = (): void => { setPadsOpen(false); setPadAt(null) }
  const tapped = (id: InstrumentId, velocity: number): void => {
    const pad = padsOpen && padAt !== null ? settings?.hardware.pads[padAt] : null
    if (settings && pad) void update({ hardware: givePad(settings.hardware, pad, id) })
    hit(id, velocity)
  }

  useEffect(() => drumsFromPhones(hit), [hit])

  // Computer keyboard plays the kit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (el && ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const id = KEY_TO_PIECE[e.key.toLowerCase()]
      if (!id) return
      e.preventDefault()
      hit(id, e.shiftKey ? 1 : 0.8)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hit])

  /** A drop on a drum or a layer: WAV files from the computer, or sounds from the list. */
  const dropOn = async (id: InstrumentId, e: DragEvent, layerIndex?: number): Promise<void> => {
    setSelected(id)
    const fromLibrary = e.dataTransfer.getData(SAMPLE_DRAG_TYPE)
    if (fromLibrary) {
      try {
        editor.assign(id, JSON.parse(fromLibrary) as SampleRef[], layerIndex)
      } catch {
        /* ignore malformed drag data */
      }
      return
    }
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    const done = await editor.importFiles(files)
    editor.assign(id, done.map((s) => ({ sampleId: s.id, name: s.name })), layerIndex)
  }

  const name = kit.name.replace(/ \(built-in\)$/, '')
  return (
    <div className="ds">
      <PictureColours />
      <header>
        <h1>Drum Studio</h1>
        {renaming ? (
          <input
            autoFocus
            aria-label="Kit name"
            defaultValue={kit.name}
            className="ds-name"
            onBlur={(e) => {
              const next = e.target.value.trim()
              if (next && next !== kit.name) editor.rename(next)
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              const input = e.target as HTMLInputElement
              if (e.key === 'Escape') input.value = kit.name
              if (e.key === 'Enter' || e.key === 'Escape') input.blur()
            }}
          />
        ) : (
          <label className="ds-kit" title="Choose a kit"><Icon name="drum" size={18} />
            <select aria-label="Kit" value={kit.id} disabled={editor.busy} onChange={(e) => void editor.selectKit(e.target.value)}>
              {kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </label>
        )}
        <KitMenu editor={editor} onRename={() => setRenaming(true)} />
        <button type="button" className="mus-toggle ds-plug" aria-expanded={padsOpen} data-on={devices.some((d) => d.connected)} title="Play the drums on real pads" onClick={() => (padsOpen ? closePads() : openPads())}><BandIcon name="plug" size={18} />{status === 'off' ? 'Connect pads' : 'Pads'}<i /></button>
        <PlayOnPhone what="drums" />
        <button type="button" className="mus-toggle" onClick={() => { window.location.hash = '/beat-band' }}><Icon name="spark" size={17} />Beat &amp; Band</button>
      </header>

      {notice && (
        <div role={notice.tone === 'error' ? 'alert' : 'status'} className="ds-notice" data-error={notice.tone === 'error'}>
          <Icon name={notice.tone === 'error' ? 'alert' : 'check'} size={18} />
          <span>{notice.text}</span>
          <button type="button" onClick={() => editor.setNotice(null)} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="ds-main">
        <section className="ds-stage" aria-label="The kit">
          <i style={styleArt('mine')} aria-hidden="true" />
          {perf && <Kit3D engine={perf.engine} chosen={selected} onPlay={hit} onDrop={(id, e) => void dropOn(id, e)} fallback={<p className="ds-flat">Play the kit with the pads below.</p>} />}
          <div className="ds-title"><small>Your band plays</small><h2>{name}</h2><p>Tap a drum to hear and shape it</p></div>
          {padsOpen && <PadPanel at={padAt} onAt={setPadAt} onHear={hit} onClose={closePads} />}
        </section>
        <DrumPanel key={selected} id={selected} editor={editor} onHit={(v) => hit(selected, v)} onDropFiles={(id, e, layer) => void dropOn(id, e, layer)} />
      </div>

      <KitPads kit={kit} selected={selected} hits={hits} onHit={tapped} onDrop={(id, e) => void dropOn(id, e)} />
    </div>
  )
}

/** What can be done with a whole kit, out of the way until needed. */
function KitMenu({ editor, onRename }: { editor: ReturnType<typeof useKitEditor>; onRename(): void }) {
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const close = (): void => { setOpen(false); setSure(false) }
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => { if (!box.current?.contains(e.target as Node)) close() }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  const locked = isBuiltIn(editor.kit)
  const item = (label: string, icon: IconName, act: () => void, needsOwn = false) =>
    <button type="button" disabled={editor.busy || (needsOwn && locked)} title={needsOwn && locked ? 'Make a copy first: the built-in kit stays as it is' : undefined} onClick={() => { close(); act() }}><Icon name={icon} size={18} />{label}</button>
  return (
    // Escape is also Panic everywhere, so it closes the menu and still reaches the rest of the app.
    <div className="ds-menu" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { close(); opener.current?.focus() } }}>
      <button ref={opener} type="button" className="mus-toggle" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}><Icon name="folder" size={17} />Kits</button>
      {open && (
        <div role="group" aria-label="Kit actions">
          {item('New kit', 'plus', () => void editor.newKit())}
          {item('Copy this kit', 'drum', () => void editor.duplicate())}
          {item('Rename', 'list', onRename, true)}
          <hr />
          {item('Open a kit file', 'folder', () => void editor.importKit())}
          {item('Share this kit', 'up', () => void editor.exportKit(), true)}
          <hr />
          {sure
            ? <div className="ds-sure"><p>Delete “{editor.kit.name}”?</p><button type="button" className="ds-delete" onClick={() => { close(); void editor.remove() }}>Delete</button><button type="button" onClick={() => setSure(false)}>Keep it</button></div>
            : <button type="button" className="ds-danger" disabled={editor.busy || locked} onClick={() => setSure(true)}><Icon name="minus" size={18} />Delete this kit</button>}
        </div>
      )}
    </div>
  )
}
