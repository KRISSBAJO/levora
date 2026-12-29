import { useRef, useState, type ReactNode } from 'react'
import { isOwn } from '@shared/band/handKeys'
import { GENRE_LABEL, type Groove } from '@shared/groove'
import { changedParts, planRemove, type Pack } from '@shared/packs/pack'
import type { PackSample } from '@shared/packs/packFile'
import type { OwnSound } from '@shared/band/ownSounds'
import type { AppSettings } from '@shared/types'
import { Cover } from '../keys/SoundShelf'
import { Icon } from '../components/Icon'
import { errorMessage } from '../ipcError'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'
import { useLibrary } from '../setlist/LibraryContext'
import { styleArt } from '../groove/styleArt'
import stage from '../assets/stage.webp'
import { coverArt } from './coverArt'
import { Inside } from './MarketPage'
import type { DemoState } from './packDemo'
import type { Packs } from './usePacks'
import '../keys/keysStudio.css'

interface Props {
  pack: Pack
  samples: PackSample[]
  voices?: OwnSound[]
  from: 'store' | 'mine' | 'file'
  packs: Packs
  playing: DemoState | null
  performing: boolean
  notice: { bad?: boolean; text: string } | null
  onHear(part: string | null): void
  onStop(): void
  onBack(): void
  onNavigate(id: RouteId): void
  onShare(pack: Pack): Promise<boolean>
  onEdit(): void
}
type Undo = Pick<AppSettings, 'activeKitId' | 'grooveSlots'>

/** One pack: hear it, add it, put it on stage. */
export function PackPage({ pack, samples, voices, from, packs, playing, performing, notice, onHear, onStop, onBack, onNavigate, onShare, onEdit }: Props) {
  const { settings, update } = useSettings()
  const lib = useLibrary()
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const [said, setSaid] = useState<{ bad?: boolean; text: string; undo?: Undo } | null>(null)
  const [sure, setSure] = useState(false)
  const made = packs.records.some((r) => r.id === pack.id && r.state === 'made')
  const is = packs.standing(pack)
  const mine = is !== 'new'
  const have = { kits: packs.kits, grooves: packs.grooves }
  const changed = mine ? changedParts(pack, have) : []
  const on = playing?.pack === pack.id
  const message = said ?? notice

  const act = async (work: () => Promise<void>): Promise<void> => {
    if (working.current) return
    working.current = true
    setBusy(true)
    onStop()
    try {
      await work()
    } catch (err) {
      setSaid({ bad: true, text: errorMessage(err) })
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  const add = (): Promise<void> => act(async () => {
    const { kept } = await packs.add(pack, samples, voices)
    setSaid({ text: kept ? `Added. ${kept === 1 ? 'One part you had changed was' : `${kept} parts you had changed were`} left as you made ${kept === 1 ? 'it' : 'them'}.` : 'Added to your library.' })
  })

  const goes = sure ? planRemove(pack, have) : null
  const songs = goes ? lib.songs.filter((s) => goes.grooves.some((g) => g.id === s.grooves.worship || g.id === s.grooves.praise)).length : 0
  const remove = (): Promise<void> => act(async () => {
    const { kept } = await packs.remove(pack.id)
    setSure(false)
    setSaid({ text: kept ? `Removed. ${kept === 1 ? 'The part you changed is' : `The ${kept} parts you changed are`} still in your library.` : 'Removed.' })
  })

  /* ---------- the stage ---------- */

  const kitOn = (id: string): boolean => settings?.activeKitId === id
  const grooveOn = (g: Groove): boolean => settings?.grooveSlots[g.timeSignature][g.feel] === g.id
  const now = (): Undo => ({ activeKitId: settings!.activeKitId, grooveSlots: structuredClone(settings!.grooveSlots) })
  const put = (change: Partial<Undo>, text: string): Promise<void> => act(async () => {
    const undo = now()
    await update(change)
    setSaid({ text, undo })
  })
  const useKit = (id: string, name: string): Promise<void> => put({ activeKitId: id }, `${name} is on stage.`)
  const useGroove = (g: Groove): Promise<void> => {
    const grooveSlots = now().grooveSlots
    grooveSlots[g.timeSignature][g.feel] = g.id
    return put({ grooveSlots }, `${g.name} now plays for ${g.feel} in ${g.timeSignature}.`)
  }
  const useAll = (): Promise<void> => {
    const { grooveSlots } = now()
    const chosen: Groove[] = []
    for (const g of pack.grooves) {
      if (chosen.some((c) => c.timeSignature === g.timeSignature && c.feel === g.feel)) continue
      chosen.push(g)
      grooveSlots[g.timeSignature][g.feel] = g.id
    }
    const kit = pack.kits[0]
    return put({ grooveSlots, ...(kit ? { activeKitId: kit.id } : {}) }, `On stage: ${[...(kit ? [`the ${kit.name} kit`] : []), ...chosen.map((g) => `${g.name} (${g.feel} ${g.timeSignature})`)].join(', ')}.`)
  }

  const row = (id: string, name: string, about: string, picture: ReactNode, extra: ReactNode) => {
    const sounding = on && playing.now.includes(id)
    const alone = on && playing.part === id
    return (
      <li key={id} data-now={sounding}>
        <button type="button" className="mk-row-play" aria-label={alone ? `Stop ${name}` : `Listen to ${name}`} aria-pressed={alone} disabled={performing || busy} onClick={() => onHear(id)}>
          {picture}<span>{alone && playing.loading ? <i className="mk-wait" /> : <Icon name={alone ? 'stop' : 'play'} size={17} className="fill-current" />}</span>
        </button>
        <span className="mk-row-name"><strong>{name}</strong><small>{changed.includes(id) ? 'Changed by you' : about}</small></span>
        {extra}
      </li>
    )
  }
  const stageButton = (active: boolean, name: string, press: () => void) => mine && (
    <button type="button" className="mk-stage" aria-pressed={active} disabled={performing || busy} aria-label={active ? `${name} is on stage` : `Put ${name} on stage`} title={active ? 'On stage' : 'Put on stage'} onClick={() => { if (!active) press() }}><Icon name={active ? 'check' : 'stage'} size={17} /></button>
  )

  return (
    <article className="mk-pack" aria-label={pack.name}>
      <section className="mk-front mk-lead" data-playing={on && !playing.loading}>
        <i style={coverArt(pack.cover)} aria-hidden="true" />
        <button type="button" className="mk-back" onClick={onBack}><Icon name="chevron" size={20} />{from === 'store' ? 'Store' : 'My packs'}</button>
        <div>
          <p>{pack.mood}{pack.maker && <> · by {pack.maker}</>}{from === 'file' && ' · from a file'}</p>
          <h1>{pack.name}</h1>
          {pack.about && <p>{pack.about}</p>}
          <Inside pack={pack} />
          <div>
            <button type="button" className="mk-go" aria-pressed={on} disabled={performing || busy} onClick={() => (on ? onStop() : onHear(null))}>
              {on && playing.loading ? <i className="mk-wait" /> : <Icon name={on ? 'stop' : 'play'} size={20} className="fill-current" />}{on ? 'Stop' : 'Listen'}
            </button>
            {made ? <>
              <button type="button" disabled={busy} onClick={() => void act(async () => { if (await onShare(pack)) setSaid({ text: 'Saved. Send the file to another church: they open it here with “Open a pack”.' }) })}><Icon name="up" size={18} />Save the file</button>
              <button type="button" disabled={busy} onClick={onEdit}><Icon name="grid" size={18} />Change it</button>
            </> : is === 'added' ? (pack.kits.length + pack.grooves.length > 0 && (
              <button type="button" disabled={performing || busy} onClick={() => void useAll()}><Icon name="stage" size={18} />Put on stage</button>
            )) : (
              <button type="button" disabled={busy || !packs.ready} onClick={() => void add()}><Icon name="plus" size={18} />{busy ? 'Adding…' : is === 'update' ? 'Update' : is === 'partly' ? 'Put back what is missing' : 'Add, free'}</button>
            )}
            {(mine || made) && !sure && <button type="button" className="mk-quiet" disabled={performing || busy} onClick={() => setSure(true)}>{made ? 'Delete' : 'Remove'}</button>}
          </div>
        </div>
        {is === 'added' && !made && <span className="mk-added"><Icon name="check" size={17} />Added</span>}
      </section>

      {sure && (
        <div className="mk-note mk-sure" role="alertdialog" aria-label={made ? `Delete ${pack.name}?` : `Remove ${pack.name}?`}>
          <p>{made ? 'Delete this pack? Your kits, grooves and sounds stay, and so do files you have already saved.' : <>
            Remove this pack?{goes && goes.kept.length > 0 && ` What you changed stays (${goes.kept.length}).`}{songs > 0 && ` ${songs === 1 ? 'One of your songs uses' : `${songs} of your songs use`} its grooves and will go back to the usual one.`}
          </>}</p>
          <button type="button" className="mk-soft" autoFocus onClick={() => setSure(false)}>Keep it</button>
          <button type="button" className="mk-danger" disabled={busy || performing} onClick={() => void (made ? act(async () => { await packs.forgetMade(pack.id); onBack() }) : remove())}>{made ? 'Delete' : 'Remove'}</button>
        </div>
      )}
      {message && (
        <p className="mk-note" role={message.bad ? 'alert' : 'status'} data-bad={message.bad}>{message.text}
          {said?.undo && <button type="button" className="mk-soft" disabled={performing} onClick={() => { const { undo } = said; void act(async () => { await update(undo!); setSaid({ text: 'Put back as it was.' }) }) }}>Undo</button>}
        </p>
      )}
      {performing && <p className="mk-note"><Icon name="lock" size={16} />The stage is playing, so listening is off.</p>}

      <div className="mk-parts">
        {pack.kits.length > 0 && <section aria-label="Drum kits">
          <h2><Icon name="drum" size={19} />Drum kits{mine && <button type="button" onClick={() => onNavigate('drum-studio')}>Drum Studio</button>}</h2>
          <ul>{pack.kits.map((k) => row(k.id, k.name, 'Drum kit', <i style={{ backgroundImage: `url(${stage})`, backgroundSize: '210%', backgroundPosition: '62% 40%' }} />, stageButton(kitOn(k.id), k.name, () => void useKit(k.id, k.name))))}</ul>
        </section>}
        {pack.grooves.length > 0 && <section aria-label="Grooves">
          <h2><Icon name="grid" size={19} />Grooves{mine && <button type="button" onClick={() => onNavigate('groove-library')}>Groove Library</button>}</h2>
          <ul>{pack.grooves.map((g) => row(g.id, g.name, `${g.timeSignature} · ${g.bpm} BPM · ${GENRE_LABEL[g.genre]}`, <i style={styleArt(g.genre)} />, stageButton(grooveOn(g), g.name, () => void useGroove(g))))}</ul>
        </section>}
        {pack.sounds.length > 0 && <section aria-label="Keys sounds">
          <h2><Icon name="keys" size={19} />Keys sounds{mine && <button type="button" title="They are under Sounds, on the Packs shelf" onClick={() => onNavigate('keys-studio')}>Keys Studio</button>}</h2>
          <ul>{pack.sounds.map((s) => row(s.id, s.name, s.scene.layers.some((l) => l && isOwn(l.sound)) ? 'Keys, with a recording of their own' : 'Keys', <b className="ks-cover"><Cover scene={s.scene} /></b>, null))}</ul>
        </section>}
      </div>
    </article>
  )
}
