import { hasOwnSounds } from '@shared/band/handPart'
import { isOwn } from '@shared/band/handKeys'
import { useOwnSounds } from '../keys/ownSounds'
import { useMemo, useState, type ReactNode } from 'react'
import { readPanel, type MySound } from '@shared/band/handPanel'
import { kitSampleIds } from '@shared/kit'
import { COVERS, MOODS, MOST, ownWork, sanitizePack, type Mood, type Pack } from '@shared/packs/pack'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { errorMessage } from '../ipcError'
import type { RouteId } from '../navigation'
import { KEYS_STORE } from '../keys/store'
import { COVER_NAMES, coverArt } from './coverArt'
import type { Packs } from './usePacks'

const MAKER = 'levora.packMaker'
const tail = (id: string): string => id.split(':').pop()!
function mySounds(): MySound[] {
  try {
    return readPanel(JSON.parse(localStorage.getItem(KEYS_STORE) ?? '{}')).mine
  } catch {
    return []
  }
}

interface Props {
  packs: Packs
  edit: Pack | null
  onBack(): void
  onNavigate(id: RouteId): void
  onDone(pack: Pack): Promise<void>
}

/** Puts the church's own kits, grooves and keys sounds under one cover, to share as a file. */
export function PackMaker({ packs, edit, onBack, onNavigate, onDone }: Props) {
  const own = useMemo(() => ownWork({ kits: packs.kits, grooves: packs.grooves }, packs.records), [packs.kits, packs.grooves, packs.records])
  const recorded = useOwnSounds()
  // One that has lost its recording would be silent somewhere else too.
  const sounds = useMemo(() => mySounds().filter((m) => m.scene.layers.every((l) => !l || !isOwn(l.sound) || recorded.some((r) => r.id === l.sound))), [recorded])
  const [name, setName] = useState(edit?.name ?? '')
  const [about, setAbout] = useState(edit?.about ?? '')
  const [maker, setMaker] = useState(edit?.maker ?? localStorage.getItem(MAKER) ?? '')
  const [mood, setMood] = useState<Mood>(edit?.mood ?? 'Worship')
  const [cover, setCover] = useState(edit?.cover ?? 6)
  const [picked, setPicked] = useState(() => new Set(edit ? [...edit.kits, ...edit.grooves, ...edit.sounds].map((x) => tail(x.id)) : []))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const has = (id: string): boolean => picked.has(tail(id))
  const toggle = (id: string): void => setPicked((p) => { const n = new Set(p); if (!n.delete(tail(id))) n.add(tail(id)); return n })
  const chosen = { kits: own.kits.filter((k) => has(k.id)), grooves: own.grooves.filter((g) => has(g.id)), sounds: sounds.filter((s) => has(s.id)) }
  const count = chosen.kits.length + chosen.grooves.length + chosen.sounds.length
  const voices = recorded.filter((r) => chosen.sounds.some((s) => s.scene.layers.some((l) => l?.sound === r.id))).map(({ id, name }) => ({ id, name }))
  const recordings = voices.length > 0 || chosen.kits.some((k) => kitSampleIds(k).length)
  const over = chosen.kits.length > MOST.kits || chosen.grooves.length > MOST.grooves || chosen.sounds.length > MOST.sounds || voices.length > MOST.voices

  const save = async (): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      localStorage.setItem(MAKER, maker.trim())
      await onDone(sanitizePack({ ...chosen, voices, id: edit?.id ?? `my-${crypto.randomUUID()}`, version: (edit?.version ?? 0) + 1, name, about, maker, mood, cover, chords: 'G | Em | C | D' }))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }
  const list = (title: string, icon: ReactNode, items: { id: string; name: string; scene?: MySound['scene'] }[], most: number, to: RouteId, where: string) => (
    <section aria-label={title}>
      <h2>{icon}{title}<small>{items.filter((x) => has(x.id)).length > most ? `At most ${most}` : ''}</small></h2>
      {items.length ? <div className="mk-picks">{items.map((x) => (
        <button key={x.id} type="button" role="checkbox" aria-checked={has(x.id)} onClick={() => toggle(x.id)}><span>{has(x.id) && <Icon name="check" size={15} />}</span>{x.name}{x.scene && hasOwnSounds(x.scene) && <BandIcon name="mic" size={16} />}</button>
      ))}</div> : <button type="button" className="mk-empty" onClick={() => onNavigate(to)}><Icon name="plus" size={18} />Make one in {where}</button>}
    </section>
  )

  return (
    <form className="mk-maker" aria-label="Make a pack" onSubmit={(e) => { e.preventDefault(); if (name.trim() && count && !over && !busy) void save() }}>
      <header className="mk-bar">
        <button type="button" className="mk-soft" aria-label="Back" onClick={onBack}><Icon name="chevron" size={20} /></button>
        <h1>{edit ? 'Change your pack' : 'Make a pack'}</h1>
        <span className="mk-does"><button type="submit" className="mk-go" disabled={!name.trim() || !count || over || busy}><Icon name="up" size={18} />{busy ? 'Saving…' : 'Save the pack'}</button></span>
      </header>
      {error && <p className="mk-note" role="alert" data-bad>{error}</p>}
      <div className="mk-make">
        <div className="mk-look">
          <div className="mk-cover" style={coverArt(cover)}><strong>{name.trim() || 'Your pack'}</strong><small>{maker.trim() || 'Your church'}</small></div>
          <div className="mk-covers" role="radiogroup" aria-label="Cover">
            {Array.from({ length: COVERS }, (_, i) => <button key={i} type="button" role="radio" aria-checked={cover === i} aria-label={COVER_NAMES[i]} title={COVER_NAMES[i]} style={coverArt(i)} onClick={() => setCover(i)} />)}
          </div>
        </div>
        <div className="mk-words">
          <label>Name<input value={name} maxLength={60} placeholder="Sunday at Grace" onChange={(e) => setName(e.target.value)} /></label>
          <label>Made by<input value={maker} maxLength={60} placeholder="Your church or your name" onChange={(e) => setMaker(e.target.value)} /></label>
          <label>In a few words<input value={about} maxLength={200} placeholder="What is it good for?" onChange={(e) => setAbout(e.target.value)} /></label>
          <div className="mk-moods" role="radiogroup" aria-label="Mood">{MOODS.map((m) => <button key={m} type="button" role="radio" aria-checked={mood === m} onClick={() => setMood(m)}>{m}</button>)}</div>
          <div className="mk-choose">
            {list('Drum kits', <Icon name="drum" size={19} />, own.kits, MOST.kits, 'drum-studio', 'Drum Studio')}
            {list('Grooves', <Icon name="grid" size={19} />, own.grooves, MOST.grooves, 'pattern-editor', 'Pattern Editor')}
            {list('Keys sounds', <Icon name="keys" size={19} />, sounds, MOST.sounds, 'keys-studio', 'Keys Studio')}
          </div>
          {recordings && <p className="mk-rights"><Icon name="alert" size={17} />This pack has recordings in it. Only share recordings you made or have permission to pass on.</p>}
        </div>
      </div>
    </form>
  )
}
