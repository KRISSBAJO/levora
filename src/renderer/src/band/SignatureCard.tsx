import { useEffect, useState } from 'react'
import { SIGNATURE_SOUNDS, type SignatureId, type SignatureSound, type SignatureVoice } from '@shared/band/signature'
import type { BandSettings } from '@shared/band/settings'
import { usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { Icon } from '../components/Icon'
import { signatureSong } from '../live/signatureSongs'
import type { RouteId } from '../navigation'
import { useLibrary } from '../setlist/LibraryContext'
import { BandIcon, type BandIconName } from './BandIcon'

const INSTRUMENT: Partial<Record<SignatureVoice, [BandIconName, string]>> = {
  logDrum: ['logDrum', 'Log drum'], balafon: ['balafon', 'Balafon'], kalimba: ['kalimba', 'Kalimba'], kora: ['kora', 'Kora'],
  choirAh: ['choir', 'Choir'], choirOoh: ['choir', 'Choir'], glass: ['glass', 'Glow'], clap: ['finger', 'Claps'], stomp: ['stomp', 'Stamping feet'],
  uduLow: ['pot', 'Clay pot'], uduTap: ['pot', 'Clay pot']
}
/** Up to four instruments, each once, in the order they are written. */
const instrumentsOf = (s: SignatureSound) =>
  [...new Map(s.layers.flatMap((l) => (INSTRUMENT[l.voice] ? [INSTRUMENT[l.voice]!] : [])))].slice(0, 4)

/** Levora's own sounds as covers: hear each with a full band, open it on the stage, or lay it over every song. */
export function SignatureCard({ band, set, onNavigate }: { band: BandSettings; set(patch: Partial<BandSettings>): void; onNavigate(id: RouteId): void }) {
  const perf = usePerformance()
  const lib = useLibrary()
  const previewing = usePreviewPlaying()
  const performing = useStageTransport() !== 'stopped'
  const [mood, setMood] = useState<'praise' | 'worship'>('praise')
  const [hearing, setHearing] = useState<SignatureId | null>(null)
  useEffect(() => { if (!previewing) setHearing(null) }, [previewing])
  useEffect(() => () => perf?.preview.stop(), [perf])
  if (!perf) return null

  const hear = async (id: SignatureId): Promise<void> => {
    const again = hearing === id && previewing
    perf.preview.stop()
    if (again) return
    const { song, groove, band: players } = signatureSong(id)
    // The song at its middle and at its height.
    const [first, second] = song.feel === 'praise' ? [2, 7] : [2, 6]
    const sections = [song.sections[first], { ...song.sections[second], bars: 8 }].map((s) => ({ name: s.name, bars: s.bars, chords: s.chords, intensity: s.intensity ?? 3, transition: s.transition === 'none' ? undefined : s.transition }))
    setHearing(id)
    await perf.preview.play({ groove, band: players, sections, part: 'mainA', bpm: song.bpm, intensity: 4 })
  }

  return (
    <section aria-label="Signature sounds">
      <div className="mus-moods" role="radiogroup" aria-label="Mood">
        {([['praise', 'djembe', 'African praise'], ['worship', 'glass', 'Worship']] as const).map(([id, icon, name]) => (
          <button key={id} type="button" role="radio" aria-checked={mood === id} onClick={() => setMood(id)}><BandIcon name={icon} size={18} />{name}</button>
        ))}
      </div>
      <div className="mus-covers">
        {SIGNATURE_SOUNDS.map((s, i) => {
          if (s.mood !== mood) return null
          const on = band.signature === s.id
          const playing = hearing === s.id && previewing
          return (
            <article key={s.id} aria-label={s.name} data-on={on} data-playing={playing}>
              <button type="button" className="mus-cover" disabled={performing} aria-pressed={playing} aria-label={(playing ? 'Stop ' : 'Hear ') + s.name} title={s.description}
                onClick={() => void hear(s.id)} style={{ backgroundPosition: `${(i % 4) * (100 / 3)}% ${Math.floor(i / 4) * (100 / 3)}%` }}>
                <span className="mus-instruments">{instrumentsOf(s).map(([icon, name]) => <span key={icon} title={name}><BandIcon name={icon} size={18} /></span>)}</span>
                <span className="mus-play"><Icon name={playing ? 'stop' : 'play'} size={24} /></span>
              </button>
              <div className="mus-cover-foot">
                <strong>{s.name}</strong>
                <button type="button" disabled={performing} aria-label={'Perform ' + s.name} title="Open on the Live Stage"
                  onClick={() => { perf.preview.stop(); lib.setStage('starter:signature-' + s.id); onNavigate('live-stage') }}><Icon name="stage" size={18} /></button>
                <button type="button" aria-pressed={on} aria-label={(on ? 'Remove ' : 'Add ') + s.name + (on ? ' from the band' : ' to the band')}
                  title={on ? 'Playing over every song. Tap to remove.' : 'Play these instruments over every song'} onClick={() => set({ signature: on ? undefined : s.id })}><Icon name={on ? 'check' : 'plus'} size={18} /></button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
