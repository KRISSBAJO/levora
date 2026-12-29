import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { noteName } from '@shared/hardware'
import type { OwnId } from '@shared/band/handKeys'
import { LONGEST, cut, edges, findNote, type OwnSound } from '../audio/ownSound'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { keepOwnSound, removeOwnSound, tryOwnSound } from './ownSounds'

/** A recording being worked on. */
interface Raw {
  channels: Float32Array[]
  rate: number
  from: number
  to: number
  midi: number
  /** False when no note could be heard in it. */
  sure: boolean
}
const MOST_TAKES = 8
const BIGGEST = 80e6

async function read(file: Blob): Promise<Raw> {
  if (file.size > BIGGEST) throw Error('That file is too large. Use one under 80 MB.')
  let sound: AudioBuffer
  try {
    sound = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer())
  } catch {
    throw Error('Levora cannot read that file. Try a WAV, MP3, FLAC or M4A.')
  }
  const channels = Array.from({ length: Math.min(2, sound.numberOfChannels) }, (_, i) => sound.getChannelData(i))
  const [from, to] = edges(channels[0], sound.sampleRate)
  if (to - from < 0.06) throw Error('Nothing could be heard in that.')
  const a = Math.round(from * sound.sampleRate)
  const midi = findNote(channels[0].subarray(a, Math.min(channels[0].length, a + sound.sampleRate * 4)), sound.sampleRate)
  // The rest of a long file is let go of.
  const keep = Math.min(channels[0].length, Math.round((from + 30) * sound.sampleRate))
  return { channels: channels.map((c) => c.slice(0, keep)), rate: sound.sampleRate, from, to, midi: midi ?? 60, sure: midi !== null }
}

interface Props {
  /** One of the player's own, to change; null for a new one. */
  sound: OwnSound | null
  /** The microphone chosen in Settings, or ''. */
  input: string
  /** Plays a note of what is being made. */
  onHear(id: OwnId, midi: number): void
  onDone(sound: OwnSound | null): void
}

/** Turns a recording into a keyboard sound: record or choose, trim, name, play. */
export function SoundMaker({ sound, input, onHear, onDone }: Props) {
  const [takes, setTakes] = useState<Raw[]>(() => sound?.takes.map((t) => ({ channels: t.data, rate: t.rate, from: 0, to: t.data[0].length / t.rate, midi: t.midi, sure: true })) ?? [])
  const [at, setAt] = useState(0)
  const [name, setName] = useState(sound?.name ?? '')
  const [holds, setHolds] = useState(sound?.id.startsWith('own:h') ?? false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [mic, setMic] = useState<{ stop(): void } | null>(null)
  const [heard, setHeard] = useState({ level: 0, seconds: 0 })
  const [sure, setSure] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  const stopMic = useRef<(() => void) | null>(null)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; stopMic.current?.(); tryOwnSound(null) }
  }, [])
  const id = useMemo(() => sound?.id.slice(6) ?? crypto.randomUUID(), [sound])
  const make = (): OwnSound => ({
    id: sound?.id ?? `own:${holds ? 'h' : 'd'}-${id}`, name: name.trim() || 'My sound', made: sound?.made ?? new Date().toISOString(),
    takes: takes.map((t) => ({ midi: t.midi, rate: t.rate, data: cut(t.channels, t.rate, t.from, t.to) }))
  })
  const add = async (blob: Blob, called = ''): Promise<void> => {
    setBusy('Listening for the note…')
    setError('')
    try {
      const raw = await read(blob)
      if (!alive.current) return
      setAt(takes.length)
      setTakes((all) => [...all, raw])
      if (!name && called) setName(called.replace(/\.[^.]+$/, '').slice(0, 40))
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setBusy('')
    }
  }
  const record = async (): Promise<void> => {
    setError('')
    let stream: MediaStream
    try {
      // As it is: a phone call's clean-up would spoil an instrument.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: input ? { ideal: input } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch {
      return setError('Levora cannot hear a microphone. Check that one is plugged in and allowed.')
    }
    if (!alive.current) return stream.getTracks().forEach((t) => t.stop())
    const chunks: Blob[] = []
    const tape = new MediaRecorder(stream, { audioBitsPerSecond: 256000 })
    const ctx = new AudioContext()
    const ear = ctx.createAnalyser()
    ctx.createMediaStreamSource(stream).connect(ear)
    const wave = new Float32Array(1024)
    const began = performance.now()
    const look = window.setInterval(() => {
      ear.getFloatTimeDomainData(wave)
      const seconds = (performance.now() - began) / 1000
      setHeard({ level: Math.min(1, Math.max(...wave.map(Math.abs)) * 1.4), seconds })
      if (seconds >= LONGEST) stop()
    }, 70)
    const stop = (): void => {
      stopMic.current = null
      window.clearInterval(look)
      if (tape.state !== 'inactive') tape.stop()
      if (alive.current) setMic(null)
    }
    tape.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    tape.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      void ctx.close()
      if (alive.current) void add(new Blob(chunks, { type: tape.mimeType }))
    }
    tape.start()
    stopMic.current = stop
    setMic({ stop })
  }
  const hear = (up = 0): void => {
    const s = make()
    tryOwnSound(s)
    onHear(s.id as OwnId, Math.round(takes[at].midi) + up)
  }
  const save = async (): Promise<void> => {
    const s = make()
    setBusy('Saving…')
    try {
      await keepOwnSound(s)
      onDone(s)
    } catch {
      setBusy('')
      setError('There was no room to save this sound. Delete one you do not use and try again.')
    }
  }
  const remove = async (): Promise<void> => {
    try {
      await removeOwnSound(sound!.id)
      onDone(null)
    } catch {
      setError('This sound could not be deleted. Try again.')
    }
  }
  const take = takes[at]
  const edit = (patch: Partial<Raw>): void => setTakes((all) => all.map((t, i) => (i === at ? { ...t, ...patch } : t)))
  const picture = useMemo(() => {
    if (!take) return ''
    const x = take.channels[0]
    const size = x.length / 240
    const tops = Array.from({ length: 240 }, (_, i) => { let m = 0; for (let k = Math.floor(i * size); k < (i + 1) * size; k += 4) m = Math.max(m, Math.abs(x[k] ?? 0)); return m })
    const top = Math.max(...tops, 1e-4)
    return tops.map((t, i) => `M${i * 2 + 1} ${(50 - (t / top) * 46).toFixed(1)}V${(50 + (t / top) * 46).toFixed(1)}`).join('')
  }, [take?.channels])
  const long = take ? take.channels[0].length / take.rate : 1
  const sources = (
    <>
      <button type="button" className="ks-source" disabled={!!busy} onClick={() => void record()}><BandIcon name="mic" size={34} /><strong>Record it</strong><small>Sing, pluck or play one note</small></button>
      <button type="button" className="ks-source" disabled={!!busy} onClick={() => file.current?.click()}><Icon name="folder" size={34} /><strong>Choose a file</strong><small>WAV, MP3, FLAC or M4A</small></button>
    </>
  )
  return (
    <section className="ks-shelf ks-maker" aria-label="Make a sound" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(null) } }}>
      <header>
        <input aria-label="Name of your sound" placeholder="Name your sound" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        {sound && <button type="button" className="ks-soft" data-sure={sure} onBlur={() => setSure(false)} onClick={() => { if (sure) void remove(); else setSure(true) }}>{sure ? 'Yes, delete it' : 'Delete'}</button>}
        <button type="button" className="ks-soft" onClick={() => onDone(null)}>Cancel</button>
        <button type="button" className="ks-go" disabled={!takes.length || !!busy || !!mic} onClick={() => void save()}>Save</button>
      </header>
      <input ref={file} type="file" hidden accept="audio/*,.wav,.mp3,.flac,.m4a,.ogg" aria-label="Sound file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f, f.name) }} />
      {error && <p className="ks-warn" role="alert">{error}</p>}
      {mic ? (
        <div className="ks-taping" role="status" style={{ '--level': heard.level } as CSSProperties}>
          <button type="button" aria-label="Stop recording" onClick={mic.stop}><Icon name="stop" size={38} /></button>
          <strong>{heard.seconds.toFixed(1)} s</strong><span>Play one note and let it ring</span>
        </div>
      ) : busy ? <div className="ks-taping" role="status"><strong>{busy}</strong></div>
        : !take ? <div className="ks-sources">{sources}</div> : (
          <div className="ks-bench">
            <div className="ks-trim" style={{ '--from': take.from / long, '--to': take.to / long } as CSSProperties}>
              <svg viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden="true"><path d={picture} /></svg>
              <input type="range" aria-label="Start" min={0} max={long} step={0.005} value={take.from} onChange={(e) => edit({ from: Math.min(Number(e.target.value), take.to - 0.08) })} />
              <input type="range" aria-label="End" min={0} max={long} step={0.005} value={take.to} onChange={(e) => edit({ to: Math.min(take.from + LONGEST, Math.max(Number(e.target.value), take.from + 0.08)) })} />
            </div>
            <div className="ks-bench-row">
              <div className="ks-note" role="group" aria-label="Its note"><small>{take.sure ? 'Its note' : 'No clear note. Choose one'}</small>
                <button type="button" aria-label="Note down" onClick={() => edit({ midi: take.midi - 1, sure: true })}><Icon name="minus" size={17} /></button>
                <output>{noteName(Math.round(take.midi))}</output>
                <button type="button" aria-label="Note up" onClick={() => edit({ midi: take.midi + 1, sure: true })}><Icon name="plus" size={17} /></button>
              </div>
              {!sound && <div className="ks-kind" role="radiogroup" aria-label="While a key is held">
                <button type="button" role="radio" aria-checked={!holds} title="Like a bell, a guitar or a piano" onClick={() => setHolds(false)}>Rings out</button>
                <button type="button" role="radio" aria-checked={holds} title="Like a voice, a flute or an organ: it goes on while the key is down" onClick={() => setHolds(true)}>Keeps going</button>
              </div>}
              <div className="ks-tries" role="group" aria-label="Hear it">
                <button type="button" aria-label="Hear it lower" onClick={() => hear(-5)}><Icon name="down" size={18} /></button>
                <button type="button" className="ks-go" onClick={() => hear()}><Icon name="play" size={18} />Hear it</button>
                <button type="button" aria-label="Hear it higher" onClick={() => hear(5)}><Icon name="up" size={18} /></button>
              </div>
            </div>
            <div className="ks-notes" role="group" aria-label="Notes in this sound">
              {takes.map((t, i) => <span key={i} data-on={i === at}><button type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{noteName(Math.round(t.midi))}</button>{takes.length > 1 && <button type="button" aria-label={`Take out ${noteName(Math.round(t.midi))}`} onClick={() => { setTakes(takes.filter((_, n) => n !== i)); setAt(0) }}>×</button>}</span>)}
              {takes.length < MOST_TAKES && <><button type="button" onClick={() => void record()}><BandIcon name="mic" size={16} />Add a note</button><button type="button" onClick={() => file.current?.click()}><Icon name="folder" size={16} />From a file</button></>}
              <small>{takes.length > 1 ? 'Each key plays the nearest one.' : 'More notes keep it natural high and low.'}</small>
            </div>
          </div>
        )}
    </section>
  )
}
