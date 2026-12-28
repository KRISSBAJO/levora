import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../components/Icon'
import { More } from '../band/parts'
import { Qr } from './Qr'
import { usePairing } from './usePairing'
import './playOnPhone.css'

/** One button in each studio: scan, and the phone or iPad is the instrument. */
export function PlayOnPhone({ what }: { what: 'drums' | 'keys' }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={button} type="button" className="mus-toggle" aria-haspopup="dialog" title="Play on a phone or iPad" onClick={() => setOpen(true)}><Icon name="phone" size={18} />Phone or iPad</button>
      {open && createPortal(<Scan what={what} onClose={() => { setOpen(false); button.current?.focus() }} />, document.body)}
    </>
  )
}

function Scan({ what, onClose }: { what: 'drums' | 'keys'; onClose(): void }) {
  const p = usePairing()
  const box = useRef<HTMLDivElement>(null)
  const start = useRef(p.add)
  const end = useRef(p.done)
  end.current = p.done
  const { desktop } = p
  useEffect(() => {
    box.current?.focus()
    if (!desktop) return
    start.current()
    return () => end.current()
  }, [desktop])
  const players = p.status?.devices.filter((d) => d.plays && d.connected) ?? []
  return (
    <div className="pop-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className="pop" role="dialog" aria-modal="true" aria-label={`Play the ${what} on a phone or iPad`} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
        <button type="button" className="pop-close" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
        <h2>Scan to play the {what}</h2>
        {!desktop ? <p className="pop-note"><Icon name="lock" size={18} />Phones connect to the Levora desktop app</p>
          : p.live && p.url ? (
            <>
              <Qr text={`${p.url}/${what}#${p.code}`} label="Code to scan" />
              <p>or open <b>{p.url.replace('http://', '')}/{what}</b> and type <b aria-label="Pairing code">{p.code}</b></p>
              {p.urls.length > 1 && <More label="Can’t open it? Try another network"><div className="mus-segments" role="radiogroup" aria-label="Network">{p.urls.map((u, i) => <button key={u} type="button" role="radio" aria-checked={u === p.url} onClick={() => p.setPick(i)}>{u.replace(/^http:\/\/|:\d+$/g, '')}</button>)}</div></More>}
            </>
          ) : p.running && !p.url ? <p className="pop-note" role="alert"><Icon name="wifiOff" size={18} />Join the Wi-Fi your phone uses</p>
            : p.running && !p.busy && !p.error ? <button type="button" className="pop-go" onClick={p.add}>Show a new code</button>
            : !p.error && <p role="status">Getting ready…</p>}
        {p.error && <p role="alert">{p.error}</p>}
        <ul aria-label="Playing now" aria-live="polite">{players.map((d) => <li key={d.id}><i />{d.name}</li>)}</ul>
        <small>The sound comes from this computer.</small>
      </div>
    </div>
  )
}
