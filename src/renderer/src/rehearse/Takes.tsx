import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AudioEngine } from '../audio/engine'
import { fileOf, Tape, type Take } from '../audio/tape'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const when = (at: number): string => new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

/** The red button on the stage, and the shelf of what it recorded. */
export function Takes({ tape, engine, name, playing }: { tape: Tape; engine: AudioEngine; name: string; playing: boolean }) {
  const { recording, takes, message } = useSyncExternalStore(tape.subscribe, tape.getState)
  const [open, setOpen] = useState(false), [now, setNow] = useState(0), [level, setLevel] = useState(0)
  const had = useRef(false)
  useEffect(() => {
    // A finished recording is shown at once.
    if (had.current && !recording) setOpen(true)
    had.current = !!recording
    if (!recording) return
    setOpen(false)
    const tick = (): void => { setNow((Date.now() - recording.from) / 1000); setLevel(tape.level()) }
    tick()
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [recording, tape])
  if (!Tape.supported()) return null
  return <>
    <div className="tk-bar">
      <button className="tk-rec" aria-pressed={!!recording} aria-label={recording ? 'Stop recording' : 'Record'} title={recording ? 'Stop and keep it' : 'Record what the house hears'}
        style={{ '--level': Math.min(1, level * 1.3) } as React.CSSProperties} onClick={() => recording ? tape.stop() : void tape.start(name)}>
        <i aria-hidden="true" />{recording ? clock(now) : 'Record'}
      </button>
      {takes.length > 0 && <button className="tk-shelf" aria-expanded={open} title="What you recorded" onClick={() => setOpen(!open)}><BandIcon name="headphones" size={19} />{takes.length}<span className="sr-only"> recordings</span></button>}
    </div>
    {message && <p className="tk-say" role="status">{message}</p>}
    {open && takes.length > 0 && <Shelf {...{ tape, engine, takes, busy: !!recording || playing }} onClose={() => setOpen(false)} />}
  </>
}

function Shelf({ tape, engine, takes, busy, onClose }: { tape: Tape; engine: AudioEngine; takes: Take[]; busy: boolean; onClose(): void }) {
  const [on, setOn] = useState<{ id: string; at: number; going: boolean } | null>(null)
  const [sure, setSure] = useState(''), [saving, setSaving] = useState(''), [say, setSay] = useState('')
  const player = useRef<HTMLAudioElement | null>(null), token = useRef(0)
  const halt = (): void => {
    token.current++
    const el = player.current
    player.current = null
    if (el) { el.pause(); URL.revokeObjectURL(el.src) }
    setOn(null)
  }
  useEffect(() => halt, [])
  // The band and a recording are never heard together.
  useEffect(() => { if (busy) halt() }, [busy])
  const hear = async (t: Take, from = 0): Promise<void> => {
    if (on?.id === t.id && player.current) {
      const el = player.current
      if (from) el.currentTime = from * t.seconds
      if (el.paused) await el.play().catch(halt)
      else if (!from) el.pause()
      return
    }
    halt()
    const mine = token.current
    try {
      const el = await engine.hearFile(t.audio)
      if (!el) throw Error()
      if (mine !== token.current) { el.pause(); URL.revokeObjectURL(el.src); return }
      player.current = el
      const show = (): void => { if (player.current === el) setOn({ id: t.id, at: Math.min(1, el.currentTime / t.seconds), going: !el.paused }) }
      el.ontimeupdate = el.onpause = el.onplay = show
      el.onended = halt
      if (from) el.currentTime = from * t.seconds
      await el.play()
      setSay('')
    } catch { if (mine === token.current) { halt(); setSay('This recording could not be played.') } }
  }
  const save = async (t: Take): Promise<void> => {
    setSaving(t.id)
    try {
      const file = await fileOf(t), a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = file.name.replace(/[\\/:*?"<>|]/g, '-')
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      setSay('')
    } catch { setSay('This recording could not be saved.') }
    setSaving('')
  }
  return <section className="tk" aria-label="Recordings">
    <header><h3>Listen back</h3><button aria-label="Close recordings" onClick={onClose}><Icon name="close" size={18} /></button></header>
    {say && <p role="alert">{say}</p>}
    <ul>{takes.map((t) => { const mine = on?.id === t.id; return <li key={t.id} data-on={mine}>
      <button className="tk-play" disabled={busy} aria-label={`${mine && on.going ? 'Pause' : 'Play'} ${t.name}`} title={busy ? 'Stop the band first' : undefined} onClick={() => void hear(t)}><Icon name={mine && on.going ? 'pause' : 'play'} size={20} className="fill-current" /></button>
      <div>
        <input aria-label="Name" defaultValue={t.name} key={t.name} maxLength={60} onBlur={(e) => { if (!e.target.value.trim()) e.target.value = t.name; void tape.rename(t.id, e.target.value) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <small>{when(t.at)} · {mine ? clock(on.at * t.seconds) + ' / ' : ''}{clock(t.seconds)}</small>
      </div>
      <button aria-label={`Save ${t.name} to a file`} title="Save a file for a phone or computer" disabled={saving === t.id} data-busy={saving === t.id} onClick={() => void save(t)}><BandIcon name="save" size={19} /></button>
      {sure === t.id ? <button className="tk-sure" autoFocus onBlur={() => setSure('')} onClick={() => { if (mine) halt(); void tape.remove(t.id) }}>Delete</button>
        : <button aria-label={`Delete ${t.name}`} title="Delete" onClick={() => setSure(t.id)}><Icon name="close" size={17} /></button>}
      <button className="tk-wave" tabIndex={-1} aria-hidden="true" disabled={busy} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); void hear(t, Math.max(0.001, (e.clientX - r.left) / r.width)) }}>
        {t.shape.map((v, i) => <i key={i} data-past={mine && i / t.shape.length <= on.at} style={{ height: `${6 + v * 94}%` }} />)}
      </button>
    </li> })}</ul>
  </section>
}
