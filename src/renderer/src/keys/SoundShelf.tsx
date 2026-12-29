import { useState, type CSSProperties } from 'react'
import { isOwn, type HandSound } from '@shared/band/handKeys'
import { SYNTH_ID } from '@shared/band/synthPatches'
import { READY, SHELVES } from '@shared/band/handLibrary'
import { MOST_MINE, type HandScene, type MySound } from '@shared/band/handPanel'
import { Icon } from '../components/Icon'
import { artOf, soundName } from './LayerDesk'

const PHOTOS = new Set<HandSound>(['piano', 'concert', 'organ', 'sub', ...SYNTH_ID])

/** A cover made from the first two sounds inside. */
export function Cover({ scene }: { scene: HandScene }) {
  const [a, b] = scene.layers.flatMap((l) => (l ? [l.sound] : []))
  // Each name tints the skies its own way. Instruments keep their colours.
  const hue = [...(scene.name ?? '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)
  const look = (s: HandSound): CSSProperties => ({ ...artOf(s), filter: scene.name && !PHOTOS.has(s) && !isOwn(s) ? `hue-rotate(${hue}deg)` : undefined })
  return <><i style={look(a ?? 'piano')} aria-hidden="true" />{b && <i className="ks-slice" style={look(b)} aria-hidden="true" />}</>
}

interface Props {
  scene: HandScene
  mine: MySound[]
  packs: MySound[]
  canUndo: boolean
  onLoad(scene: HandScene): void
  onUndo(): void
  onSave(name: string): void
  onRemove(id: string): void
  onClose(): void
}

/** Ready-made sounds as pictures. Tapping one loads it into the open scene and plays it. */
export function SoundShelf({ scene, mine, packs, canUndo, onLoad, onUndo, onSave, onRemove, onClose }: Props) {
  const [shelf, setShelf] = useState('All')
  const [name, setName] = useState<string | null>(null)
  const [sure, setSure] = useState<string | null>(null)
  const all = [...mine.map((m) => ({ ...m, scene: { ...m.scene, name: m.name }, shelf: 'Mine' })), ...packs.map((p) => ({ ...p, shelf: 'Packs' })), ...READY]
  const shown = all.filter((s) => shelf === 'All' || s.shelf === shelf)
  const full = mine.length >= MOST_MINE
  return (
    <section className="ks-shelf" aria-label="Sounds" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header>
        {name === null ? <>
          <div className="ks-chips" role="radiogroup" aria-label="Kind of sound">
            {['All', ...SHELVES, ...(packs.length ? ['Packs'] : []), 'Mine'].map((s) => <button key={s} type="button" role="radio" aria-checked={shelf === s} onClick={() => { setShelf(s); setSure(null) }}>{s}</button>)}
          </div>
          {canUndo && <button type="button" className="ks-soft" onClick={onUndo}>Undo</button>}
          <button type="button" className="ks-soft" disabled={full} title={full ? 'You have saved as many as fit. Remove one first.' : 'Keep the sound you have now'} onClick={() => setName(scene.name ?? '')}><Icon name="plus" size={16} />Save</button>
        </> : (
          <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onSave(name.trim()); setName(null); setShelf('Mine') } }}>
            <input autoFocus aria-label="Name for this sound" placeholder="Name this sound" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="ks-go" disabled={!name.trim()}>Save</button>
            <button type="button" className="ks-soft" onClick={() => setName(null)}>Cancel</button>
          </form>
        )}
        <button type="button" className="ks-soft ks-done" onClick={onClose}>Done</button>
      </header>
      <div className="ks-wall">
        {shown.map((s) => {
          const own = s.shelf === 'Mine'
          return (
            <div key={`${s.shelf}:${s.id}`}>
              <button type="button" className="ks-cover" aria-pressed={scene.name === s.name} aria-label={s.name} title={s.scene.layers.flatMap((l) => (l ? [soundName(l.sound)] : [])).join(' + ')} onClick={() => { setSure(null); onLoad(s.scene) }}>
                <Cover scene={s.scene} /><strong>{s.name}</strong>
              </button>
              {own && <button type="button" className="ks-bin" data-sure={sure === s.id} aria-label={sure === s.id ? `Yes, remove ${s.name}` : `Remove ${s.name}`} onBlur={() => setSure(null)} onClick={() => { if (sure === s.id) onRemove(s.id); else setSure(s.id) }}>{sure === s.id ? 'Remove?' : '×'}</button>}
            </div>
          )
        })}
        {!shown.length && <p>Nothing saved yet. Shape a sound you like, then tap Save.</p>}
      </div>
    </section>
  )
}
