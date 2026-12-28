import { DEFAULT_BAND, drumsFor, ENSEMBLES, KEYS_SOUNDS, type BandSettings, type Ensemble, type KeysSound } from '@shared/band/settings'
import { level } from '../audio/sessionMix'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Choices, More } from '../band/parts'
import { useSessionDesk } from '../band/SessionDesk'
import { Icon } from '../components/Icon'
import { Knob } from '../mixer/controls'

const ICONS: Record<string, BandIconName> = {
  kit: 'kick', bass: 'finger', keys: 'piano', organ: 'organ', guitar: 'guitar', trumpet: 'brass', trombone: 'brass', signature: 'kora',
  talking: 'talking', dundun: 'dundun', bata: 'bata', agogo: 'agogo', ogene: 'ogene', congas: 'congas', bongos: 'bongos', shekere: 'shekere', djembe: 'djembe'
}
const SOUND_ICONS: Record<KeysSound, BandIconName> = { follow: 'auto', piano: 'piano', epiano: 'epiano', pad: 'pad', strings: 'strings' }
const ENSEMBLE_ICONS: Record<Ensemble, BandIconName> = { worship: 'congas', gospel: 'bongos', highlife: 'talking', afrobeat: 'djembe', nigerian: 'dundun', full: 'shekere' }
const SEATS = [['kit', 'Drums'], ['bass', 'Bass'], ['keys', 'Keys'], ['organ', 'Organ'], ['guitar', 'Guitar'], ['trumpet', 'Trumpet'], ['trombone', 'Trombone'], ['signature', 'Signature sound']] as const
type Hired = 'bass' | 'keys' | 'organ'
const hired = (id: string): id is Hired => id === 'bass' || id === 'keys' || id === 'organ'

/** Who is in the band: tap to add or rest a player, turn the knob for level, headphones to hear one alone. */
export function BandPlayers({ band, change }: { band: BandSettings; change(b: BandSettings): void }) {
  const { visible, mix, setMix } = useSessionDesk(band)
  const heard = new Set(visible.map(([id]) => id))
  const drums = visible.filter(([id]) => band.percussion.on && id in DEFAULT_BAND.percussion.drums)
  const solo = visible.some(([id]) => mix[id]?.solo)
  const seat = (id: string, name: string) => {
    const row = mix[id] ?? { gain: 1, mute: false, solo: false }
    const set = (patch: Partial<typeof row>): void => setMix((m) => ({ ...m, [id]: { ...row, ...patch } }))
    const on = heard.has(id) && !row.mute
    const tap = (): void => {
      if (hired(id)) {
        change({ ...band, [id]: { ...band[id], on: !on } })
        if (row.mute) set({ mute: false })
      } else set({ mute: !row.mute })
    }
    const short = name.split(' · ').pop()!
    return (
      <div key={id} className="bb-seat" data-on={on} data-quiet={on && !level(mix, id)}>
        <button type="button" className="bb-who" aria-pressed={on} title={on ? `Rest ${short}` : `Add ${short}`} onClick={tap}>
          <BandIcon name={ICONS[id] ?? 'kick'} size={30} />{short}
        </button>
        <div>
          <Knob label={`${short} level`} name={null} size={34} value={row.gain} min={0} max={1.25} step={0.01} reset={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(gain) => set({ gain })} />
          <button type="button" className="bb-alone" aria-label={`Hear only ${short}`} title={`Hear only ${short}`} aria-pressed={row.solo} disabled={!on} onClick={() => set({ solo: !row.solo })}><BandIcon name="headphones" size={17} /></button>
        </div>
      </div>
    )
  }
  return (
    <section className="mus-panel" aria-label="Players">
      <div className="bb-line">
        <h2>Who is playing?</h2>
        {solo && <button type="button" className="mus-toggle" onClick={() => setMix((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, solo: false }])))}>Hear everyone</button>}
        <button type="button" className="mus-toggle" role="switch" aria-checked={band.percussion.on} onClick={() => change({ ...band, percussion: { ...band.percussion, on: !band.percussion.on } })}><BandIcon name="talking" size={19} />African percussion</button>
      </div>
      <div className="bb-seats">
        {SEATS.filter(([id]) => hired(id) || heard.has(id)).map(([id, name]) => seat(id, name))}
        {drums.map(([id, name]) => seat(id, name))}
      </div>
      <More label="Change their sounds">
        <div>
          <h3>Keys</h3>
          <Choices label="Keyboard sound" items={KEYS_SOUNDS} icons={SOUND_ICONS} value={band.keys.sound} onPick={(sound) => change({ ...band, keys: { ...band.keys, on: true, sound } })} />
          <h3>Percussion</h3>
          <Choices label="Percussion group" items={ENSEMBLES} icons={ENSEMBLE_ICONS} value={band.percussion.ensemble} onPick={(ensemble) => change({ ...band, percussion: { ...band.percussion, on: true, ensemble, drums: drumsFor(ensemble) } })} />
          <div className="bb-line bb-gap">
            <button type="button" className="mus-toggle" role="switch" aria-checked={band.keys.padUnder} onClick={() => change({ ...band, keys: { ...band.keys, on: true, padUnder: !band.keys.padUnder } })}><BandIcon name="pad" size={19} />Warm pad under the keys</button>
            <button type="button" className="mus-toggle" onClick={() => setMix({})}><Icon name="repeat" size={16} />Reset levels</button>
          </div>
        </div>
      </More>
    </section>
  )
}
