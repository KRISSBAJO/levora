import { useCallback, useEffect, useRef, useState } from 'react'
import { PAD_BANK, PAD_LAYOUT, actionFor, actionLabel, padsLikeKeys, samePad, setPads, type PadSpot } from '@shared/hardware'
import type { InstrumentId } from '@shared/kit'
import { Icon } from '../components/Icon'
import { useHardware } from '../hardware/HardwareContext'
import { useSettings } from '../settings/SettingsContext'
import { DrumPicture, NAME } from './KitPads'

interface Props {
  /** The pad that the next drum tapped is for. */
  at: number | null
  onAt(at: number | null): void
  onHear(id: InstrumentId, velocity: number): void
  onClose(): void
}
/** As they sit on a controller: 1 to 4 nearest the player. */
const ORDER = [4, 5, 6, 7, 0, 1, 2, 3]

/** The player's own drum pads, as a picture: each shows its drum, and lights when it is hit. */
export function PadPanel({ at, onAt, onHear, onClose }: Props) {
  const { settings, update } = useSettings()
  const hw = useHardware()
  const [bank, setBank] = useState(0)
  const [step, setStep] = useState<number | null>(null)
  const [found, setFound] = useState<PadSpot[]>([])
  const [word, setWord] = useState('')
  const [lit, setLit] = useState<number | null>(null)
  const now = useRef({ hw, settings, onAt })
  now.current = { hw, settings, onAt }
  /** Counts setups, so one that was left behind stops. */
  const run = useRef(0)
  const off = useRef(0)
  const box = useRef<HTMLElement>(null)

  const flash = useCallback((i: number) => {
    window.clearTimeout(off.current)
    setLit(i)
    off.current = window.setTimeout(() => setLit(null), 150)
  }, [])
  const { onPad } = hw
  useEffect(() => onPad((pad) => {
    const i = now.current.settings?.hardware.pads.findIndex((p) => samePad(p, pad)) ?? -1
    if (i < 0) return
    setBank(Math.floor(i / PAD_BANK))
    now.current.onAt(i)
    flash(i)
  }), [onPad, flash])
  const leave = useCallback(() => {
    if (run.current) now.current.hw.cancelLearn()
    run.current = 0
    setStep(null)
  }, [])
  useEffect(() => () => { window.clearTimeout(off.current); leave() }, [leave])
  useEffect(() => box.current?.focus(), [])

  if (!settings) return null
  const h = settings.hardware
  const names = hw.devices.filter((d) => d.connected).map((d) => d.name)
  const pads = Array.from({ length: PAD_BANK }, (_, i) => h.pads[bank * PAD_BANK + i] ?? null)
  const ready = pads.some(Boolean)

  const keep = async (list: PadSpot[], keys: number | null): Promise<void> => {
    leave()
    const latest = now.current.settings
    if (list.length && latest) await update({ hardware: setPads(latest.hardware, bank, list, keys) })
  }
  /** Asks for each pad in turn, then for one piano key, to know them apart. */
  const setUp = async (): Promise<void> => {
    const id = Date.now()
    run.current = id
    const list: PadSpot[] = []
    setFound([])
    setWord('')
    onAt(null)
    while (list.length < PAD_BANK) {
      const i = list.length
      setStep(i)
      const t = await now.current.hw.learn(`pads:${i}`)
      if (run.current !== id) return
      if (!t) return leave()
      if (t.source !== 'midi') continue
      if (t.type !== 'note') {
        setWord('That pad sends a control, not a note. Press CC beside the pads, then hit it again.')
        continue
      }
      const pad = { channel: t.channel ?? 1, number: t.number }
      const again = list.findIndex((p) => samePad(p, pad))
      if (again >= 0) {
        setWord(`That was pad ${again + 1}.`)
        continue
      }
      setWord('')
      list.push(pad)
      setFound([...list])
      onHear(PAD_LAYOUT[bank * PAD_BANK + i], 0.85)
    }
    // The second bank sits beside the same keys.
    if (bank > 0) return keep(list, now.current.settings?.hardware.keysChannel ?? null)
    setStep(PAD_BANK)
    for (;;) {
      const t = await now.current.hw.learn('pads:keys')
      if (run.current !== id) return
      if (!t) return leave()
      if (t.source !== 'midi' || t.type !== 'note') continue
      return keep(list, t.channel)
    }
  }

  const akai = names.some((n) => /mpk ?mini/i.test(n))
  const says = hw.status === 'unsupported' || hw.status === 'denied' ? 'Pads are not available here'
    : hw.status === 'starting' ? 'Looking…'
    : names.length === 0 ? 'Plug in your pads'
    : step === PAD_BANK ? 'Now press any piano key'
    : step !== null ? `Hit pad ${step + 1}`
    : !ready ? (bank ? 'Switch your pads to bank B' : 'Your pads are here')
    : at !== null && h.pads[at] ? `Pad ${(at % PAD_BANK) + 1}: tap a drum below to change it` : 'Hit a pad'
  const go = (label: string) => <button type="button" className="pp-go" onClick={() => void setUp()}><Icon name="drum" size={20} />{label}</button>

  return (
    <section ref={box} tabIndex={-1} className="pp" aria-label="Your pads" onKeyDown={(e) => { if (e.key === 'Escape' && step === null) onClose() }}>
      <header>
        <div><small>{names.join(', ') || 'Drum pads'}</small><h2 role="status">{says}</h2></div>
        {names.length > 0 && step === null && <div className="mus-segments" role="radiogroup" aria-label="Bank">{['A', 'B'].map((b, i) => <button key={b} type="button" role="radio" aria-checked={bank === i} onClick={() => { setBank(i); onAt(null) }}>{b}</button>)}</div>}
        <button type="button" className="pp-close" aria-label="Close pads" onClick={onClose}>×</button>
      </header>
      <div className="pp-pads" data-waiting={names.length === 0}>
        {ORDER.map((n) => {
          const i = bank * PAD_BANK + n
          const pad = step === null ? pads[n] : found[n] ?? null
          const does = pad && step === null ? actionFor(h.mappings, { source: 'midi', type: 'note', ...pad }) : null
          const drum = !pad || does ? null : step === null ? h.padMap[String(pad.number)] ?? null : PAD_LAYOUT[i]
          const name = does ? actionLabel(does) : drum ? NAME[drum] : pad ? 'Nothing yet' : ''
          return (
            <button key={n} type="button" disabled={!pad || step !== null} data-next={step === n} data-lit={lit === i} aria-pressed={at === i} aria-label={`Pad ${n + 1}${name ? `, ${name}` : ''}`}
              onClick={() => { onAt(i); if (drum) onHear(drum, 0.85) }}>
              <b>{n + 1}</b>{drum && <DrumPicture id={drum} />}<span>{name}</span>
            </button>
          )
        })}
      </div>
      <footer>
        {word && step !== null && <p role="alert">{word}</p>}
        {step === PAD_BANK ? <button type="button" onClick={() => void keep(found, null)}>It has no keys</button>
          : step !== null ? <>{step > 0 && <button type="button" onClick={() => void keep(found, bank ? h.keysChannel : null)}>That is all of them</button>}<button type="button" onClick={leave}>Cancel</button></>
          : names.length > 0 && !ready ? go('Set up my pads')
          : names.length > 0 && <>
            {padsLikeKeys(h) && <p>{akai ? 'Some pads send the same notes as your keys, so in Keys Studio they play the piano. To keep them drums, hold PROG SELECT, hit pad 2, then set up again.' : 'Your pads send on the same channel as your keys, so in Keys Studio they play the piano. Give the pads channel 10 in the keyboard’s own settings, then set up again.'}</p>}
            <button type="button" onClick={() => void setUp()}>Set up again</button></>}
      </footer>
    </section>
  )
}
