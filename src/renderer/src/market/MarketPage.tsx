import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MOODS, kindOf, type Kind, type Mood, type Pack } from '@shared/packs/pack'
import { MAX_RECORDINGS, PACK_EXTENSION, readPackFile, writePackFile, type PackSample } from '@shared/packs/packFile'
import { STORE, featured } from '@shared/packs/store'
import { usePerformance, useStageTransport } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import type { OwnSound } from '@shared/band/ownSounds'
import { bridge } from '../bridge'
import { getOwnSounds, tryOwnSounds } from '../keys/ownSounds'
import { Icon } from '../components/Icon'
import { errorMessage } from '../ipcError'
import type { RouteId } from '../navigation'
import { coverArt } from './coverArt'
import { PackDemo, type DemoState } from './packDemo'
import { PackMaker } from './PackMaker'
import { PackPage } from './PackPage'
import { usePacks } from './usePacks'
import '../band/musicians.css'
import './market.css'

const SHELVES: { kind: Kind; title: string; about: string }[] = [
  { kind: 'bundle', title: 'Whole band packs', about: 'Drums, grooves and keys made for each other' },
  { kind: 'kits', title: 'Drum kits', about: '' },
  { kind: 'grooves', title: 'Grooves', about: '' },
  { kind: 'keys', title: 'Keys sounds', about: '' }
]
const NO_DEMO = (): DemoState | null => null
const never = (): (() => void) => () => undefined
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** What is inside, as icons and numbers. */
export function Inside({ pack }: { pack: Pack }) {
  const parts: [ReactNode, number, string][] = [
    [<Icon key="k" name="drum" size={16} />, pack.kits.length, 'drum kit'],
    [<Icon key="g" name="grid" size={16} />, pack.grooves.length, 'groove'],
    [<BandIcon key="s" name="piano" size={16} />, pack.sounds.length, 'keys sound']
  ]
  return <span className="mk-inside">{parts.filter(([, n]) => n).map(([icon, n, name]) => <span key={name} title={plural(n, name)}>{icon}{n}<span className="sr-only"> {name}{n === 1 ? '' : 's'}</span></span>)}</span>
}

type View = { at: 'store' | 'mine' } | { at: 'pack'; pack: Pack; samples: PackSample[]; voices?: OwnSound[]; from: 'store' | 'mine' | 'file' } | { at: 'maker'; edit: Pack | null }

/** The Marketplace: packs that come with Levora, packs from other churches as files, and packs made here. Works without the internet. */
export function MarketPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const packs = usePacks()
  const perf = usePerformance()
  const performing = useStageTransport() !== 'stopped'
  const [view, setView] = useState<View>({ at: 'store' })
  const [mood, setMood] = useState<Mood | null>(null)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<{ bad?: boolean; text: string } | null>(null)
  const top = useRef<HTMLDivElement>(null)

  /* ---------- listening ---------- */

  const [demo, setDemo] = useState<PackDemo | null>(null)
  useEffect(() => {
    if (!perf) return
    const d = new PackDemo(perf.engine)
    // The stage always wins.
    const off = perf.controller.subscribe(() => {
      const s = perf.controller.getState()
      if (s.transport !== 'stopped' || s.pad) d.stop()
    })
    setDemo(d)
    return () => { off(); d.dispose(); setDemo(null) }
  }, [perf?.engine, perf?.controller]) // eslint-disable-line react-hooks/exhaustive-deps
  const playing = useSyncExternalStore(demo?.subscribe ?? never, demo?.getSnapshot ?? NO_DEMO)
  const hear = (pack: Pack, part: string | null = null, samples: PackSample[] = []): void => {
    if (!demo || !perf) return
    if (playing?.pack === pack.id && playing.part === part) return demo.stop()
    perf.preview.stop()
    void demo.play(pack, part, async (id) => samples.find((s) => s.id === id)?.bytes.slice(0) ?? bridge.readSample(id)).catch((err) => {
      demo.stop()
      setNotice({ bad: true, text: errorMessage(err) })
    })
  }

  // The maker's own sounds can be heard before the pack is added.
  const lent = view.at === 'pack' ? view.voices : undefined
  useEffect(() => {
    if (!lent?.length) return
    tryOwnSounds(lent)
    return () => tryOwnSounds([])
  }, [lent, packs.records])

  /* ---------- moving about ---------- */

  const go = (to: View): void => {
    demo?.stop()
    setNotice(null)
    setView(to)
    top.current?.parentElement?.scrollTo?.({ top: 0 })
  }
  const openFile = async (): Promise<void> => {
    try {
      setNotice(null)
      const file = await bridge.openTextFile({ extension: PACK_EXTENSION, filterName: 'Levora pack' })
      if (!file) return
      if (file.text.length > MAX_RECORDINGS * 2) throw new Error('This pack is too large to open.')
      go({ at: 'pack', ...(await readPackFile(file.text)), from: 'file' })
    } catch (err) {
      setNotice({ bad: true, text: errorMessage(err) })
    }
  }
  const share = async (pack: Pack): Promise<boolean> => {
    const names = new Map((await bridge.listSamples()).map((s) => [s.id, s.name]))
    const content = await writePackFile(pack, async (id) => ({ name: names.get(id) ?? 'Sample', bytes: await bridge.readSample(id) }), getOwnSounds())
    return (await bridge.saveTextFile({ defaultName: pack.name, extension: PACK_EXTENSION, filterName: 'Levora pack', content })).saved
  }

  /* ---------- the store ---------- */

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const match = (p: Pack): boolean => {
    const all = `${p.name} ${p.about} ${p.mood} ${p.maker} ${[...p.kits, ...p.grooves, ...p.sounds].map((x) => x.name).join(' ')}`.toLowerCase()
    return (!mood || p.mood === mood) && words.every((w) => all.includes(w))
  }
  const front = useMemo(() => featured(), [])
  const sorting = !!mood || words.length > 0
  const here = packs.records.filter((r) => r.state === 'added')
  const made = packs.records.filter((r) => r.state === 'made')
  const listed = STORE.filter(match)
  const from = view.at === 'mine' ? 'mine' : 'store'

  const card = (pack: Pack) => {
    const on = playing?.pack === pack.id
    const is = packs.standing(pack)
    const mine = made.some((r) => r.id === pack.id)
    return (
      <li key={pack.id} className="mk-card" data-playing={on && !playing.loading}>
        <button type="button" className="mk-cover" style={coverArt(pack.cover)} aria-label={`Open ${pack.name}`} onClick={() => go({ at: 'pack', pack, samples: [], from })}>
          <strong>{pack.name}</strong>
          <small><Inside pack={pack} /></small>
        </button>
        {(is === 'added' || is === 'partly') && !mine && <span className="mk-have" title="In your library"><Icon name="check" size={16} /><span className="sr-only">Added</span></span>}
        <button type="button" className="mk-hear" aria-label={on ? `Stop ${pack.name}` : `Listen to ${pack.name}`} aria-pressed={on} disabled={performing} onClick={() => hear(pack)}>
          {on && playing.loading ? <i className="mk-wait" /> : <Icon name={on ? 'stop' : 'play'} size={20} className="fill-current" />}
        </button>
      </li>
    )
  }

  if (view.at === 'pack') {
    return <div className="market" ref={top}><PackPage key={view.pack.id} {...view} packs={packs} playing={playing} performing={performing} notice={notice}
      onHear={(part) => hear(view.pack, part, view.samples)} onStop={() => demo?.stop()} onBack={() => go({ at: view.from === 'store' ? 'store' : 'mine' })} onNavigate={onNavigate}
      onShare={share} onEdit={() => go({ at: 'maker', edit: view.pack })} /></div>
  }
  if (view.at === 'maker') {
    return <div className="market" ref={top}><PackMaker packs={packs} edit={view.edit} onBack={() => go({ at: 'mine' })} onNavigate={onNavigate}
      onDone={async (pack) => {
        await packs.keepMade(pack)
        const saved = await share(pack)
        go({ at: 'pack', pack, samples: [], from: 'mine' })
        setNotice({ text: saved ? 'Saved. Send the file to another church: they open it here with “Open a pack”.' : 'Kept in My packs. Press Save the file when you want to share it.' })
      }} /></div>
  }

  return (
    <div className="market" ref={top}>
      <header className="mk-bar">
        <h1>Marketplace</h1>
        <div className="mus-segments" role="group" aria-label="Show">
          <button type="button" aria-pressed={view.at === 'store'} onClick={() => go({ at: 'store' })}><Icon name="store" size={17} />Store</button>
          <button type="button" aria-pressed={view.at === 'mine'} onClick={() => go({ at: 'mine' })}><Icon name="folder" size={17} />My packs{packs.records.length > 0 && <small>{packs.records.length}</small>}</button>
        </div>
        {view.at === 'store' && <label className="mk-find"><Icon name="search" size={18} /><input type="search" aria-label="Search packs" placeholder="Highlife, organ, carol…" value={query} onChange={(e) => setQuery(e.target.value)} /></label>}
        <span className="mk-does">
          <button type="button" className="mk-soft" title="Open a pack file from another church" onClick={() => void openFile()}><Icon name="folder" size={18} />Open a pack</button>
          <button type="button" className="mk-soft" title="Put your own kits, grooves and sounds in a pack" onClick={() => go({ at: 'maker', edit: null })}><Icon name="plus" size={18} />Make a pack</button>
        </span>
      </header>
      {notice && <p className="mk-note" role={notice.bad ? 'alert' : 'status'} data-bad={notice.bad}>{notice.text}</p>}
      {performing && <p className="mk-note"><Icon name="lock" size={16} />The stage is playing, so listening is off.</p>}

      {view.at === 'store' ? <>
        {!sorting && (
          <section className="mk-front" aria-label="Featured pack" data-playing={playing?.pack === front.id && !playing.loading}>
            <i style={coverArt(front.cover)} aria-hidden="true" />
            <div>
              <p>{front.mood === 'Christmas' ? 'For Christmas' : 'This week'}</p>
              <h2>{front.name}</h2>
              <p>{front.about}</p>
              <div>
                <button type="button" className="mk-go" disabled={performing} aria-pressed={playing?.pack === front.id} onClick={() => hear(front)}><Icon name={playing?.pack === front.id ? 'stop' : 'play'} size={20} className="fill-current" />{playing?.pack === front.id ? 'Stop' : 'Listen'}</button>
                <button type="button" onClick={() => go({ at: 'pack', pack: front, samples: [], from: 'store' })}>See inside</button>
              </div>
            </div>
          </section>
        )}
        <div className="mk-moods" role="group" aria-label="Mood">
          {([null, ...MOODS] as const).map((m) => <button key={m ?? 'all'} type="button" aria-pressed={mood === m} onClick={() => setMood(m)}>{m ?? 'All'}</button>)}
        </div>
        {!sorting ? SHELVES.map(({ kind, title, about }) => (
          <section key={kind} className="mk-shelf" data-kind={kind} aria-label={title}>
            <h2>{title}{about && <small>{about}</small>}</h2>
            <ul>{STORE.filter((p) => kindOf(p) === kind).map(card)}</ul>
          </section>
        )) : listed.length ? <section className="mk-shelf" data-kind="found" aria-label="Packs"><ul>{listed.map(card)}</ul></section> : (
          <div className="mk-none"><p>No packs match.</p><button type="button" className="mk-soft" onClick={() => { setQuery(''); setMood(null) }}>Show all</button></div>
        )}
      </> : <>
        {made.length > 0 && <section className="mk-shelf" data-kind="found" aria-label="Made here"><h2>Made here</h2><ul>{made.map((r) => card(r.pack))}</ul></section>}
        {here.length > 0 && <section className="mk-shelf" data-kind="found" aria-label="Added"><h2>Added</h2><ul>{here.map((r) => card(r.pack))}</ul></section>}
        {packs.ready && !packs.records.length && (
          <div className="mk-none">
            <p>Nothing here yet.</p>
            <button type="button" className="mk-go" onClick={() => go({ at: 'store' })}>See the store</button>
          </div>
        )}
      </>}
    </div>
  )
}
