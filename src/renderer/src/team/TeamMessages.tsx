import { useEffect, useRef, useState } from 'react'
import { MESSAGE_LENGTH, QUICK_MESSAGES } from '@shared/remote'
import { Icon } from '../components/Icon'
import { bridge } from '../bridge'
import { useRemote } from '../remote/RemoteContext'
import './team.css'

/** Tap a few words, or type them: they fill every screen at once. */
export function TeamMessages({ onTry }: { onTry?(text: string): void }) {
  const { status } = useRemote()
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const m = status?.message ?? null
  const screens = status?.devices.filter((d) => d.connected).length ?? 0
  const say = (t: string): void => {
    setFailed(false)
    onTry?.(t.trim())
    // Nothing to send to yet: the picture on the page still shows what would happen.
    if (onTry && !status?.running) return
    bridge.sendTeamMessage(t).catch(() => setFailed(true))
  }
  return (
    <section className="team-say" aria-label="Messages to the band">
      {m ? (
        <div className="team-said" role="status">
          <strong>{m.text}</strong>
          <span>{m.from && `From ${m.from}. `}{m.seen.length ? `Seen by ${m.seen.join(', ')}` : `On ${screens} screen${screens === 1 ? '' : 's'}`}</span>
          <button type="button" onClick={() => say('')}>Clear</button>
        </div>
      ) : failed ? <p role="alert">Not sent. Try again.</p> : null}
      <div className="team-quick">
        {QUICK_MESSAGES.map((q) => <button key={q} type="button" onClick={() => say(q)}>{q}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { say(text); setText('') } }}>
        <input value={text} maxLength={MESSAGE_LENGTH} onChange={(e) => setText(e.target.value)} placeholder="Or type a message" aria-label="Message to the band" />
        <button type="submit" disabled={!text.trim()}>Send</button>
      </form>
    </section>
  )
}

/** The same, one tap away on the Live Stage. Only there when a screen could show it. */
export function StageMessages() {
  const { status } = useRemote()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event): void => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [open])
  if (!status?.running || !status.devices.length) return null
  const lit = open || !!status.message
  return (
    <div ref={box} className="team-stage">
      <button type="button" aria-expanded={open} aria-label="Message the band" title="Message the band" data-on={lit} onClick={() => setOpen(!open)}>
        <Icon name="message" size={18} /><span>Message</span>
      </button>
      {open && <div role="dialog" aria-label="Message the band"><TeamMessages /></div>}
    </div>
  )
}
