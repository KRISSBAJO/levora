import { useRef, useState } from 'react'
import { builtInMixerPresets, MAX_MIXER_PRESETS, sanitizeMixer, type MixerPreset, type MixerSettings } from '@shared/mixer'
import { usePerformance } from '../audio/PerformanceContext'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import { useMixer } from './MixerContext'
import { MixerConsole } from './MixerConsole'
import { OutputsTab } from './OutputsTab'
import { ControllersTab } from './ControllersTab'
import { LevelProvider } from './meters'
import '../band/musicians.css'
import './mixer.css'

type Tab = 'mixer' | 'outputs' | 'controllers'
const TABS: Array<{ id: Tab; label: string; icon: BandIconName }> = [
  { id: 'mixer', label: 'Desk', icon: 'steps' },
  { id: 'outputs', label: 'Outputs', icon: 'plug' },
  { id: 'controllers', label: 'Controllers', icon: 'pedal' }
]
const KEY = 'levora.mixer.tab'

/** Balance the band, send the house and the click where they belong, and connect pads and pedals. */
export function MixerPage() {
  const perf = usePerformance()
  const [tab, setTabState] = useState<Tab>(() => {
    const t = sessionStorage.getItem(KEY)
    return TABS.some((x) => x.id === t) ? (t as Tab) : 'mixer'
  })
  const setTab = (t: Tab): void => {
    sessionStorage.setItem(KEY, t)
    setTabState(t)
  }
  return (
    <LevelProvider engine={perf?.engine ?? null}>
      <div className="musicians mixer-page">
        <header>
          <h1>Mixer</h1>
          <div role="tablist" aria-label="Mixer" className="mus-tabs">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.id === 'mixer' ? <Icon name="sliders" size={18} /> : <BandIcon name={t.icon} size={18} />}{t.label}
              </button>
            ))}
          </div>
        </header>
        <div className="mixer-tab" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
          {tab === 'mixer' ? <><Rooms /><MixerConsole /></> : tab === 'outputs' ? <OutputsTab /> : <ControllersTab />}
        </div>
      </div>
    </LevelProvider>
  )
}

const LOOK: Record<string, { icon: BandIconName; name: string }> = {
  'builtin:natural': { icon: 'glass', name: 'Natural' },
  'builtin:sanctuary': { icon: 'hall', name: 'Large sanctuary' },
  'builtin:small-room': { icon: 'laptop', name: 'Small room' },
  'builtin:mono-house': { icon: 'speaker', name: 'Mono house' },
  'builtin:praise-punch': { icon: 'bolt', name: 'Praise punch' }
}
/** A mix without what a preset leaves alone, so the one in use can be lit. */
const shape = (m: MixerSettings): string => {
  const s = sanitizeMixer(m)
  return JSON.stringify({ ...s, clickMute: false, channels: Object.values(s.channels).map((c) => ({ ...c, solo: false })) })
}

/** Ready-made and saved mixes. They set the channels and the room; outputs and master stay. */
function Rooms() {
  const { settings, update } = useSettings()
  const { mix, change } = useMixer()
  const [naming, setNaming] = useState<string | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const before = useRef<MixerSettings | null>(null)
  if (!settings) return null
  const mine = settings.mixerPresets
  const now = shape(mix.mixer)

  const load = (mixer: MixerSettings, keepSolo = false): void =>
    change((s) => ({
      ...s,
      mixer: {
        ...mixer,
        clickMute: s.mixer.clickMute,
        channels: Object.fromEntries(Object.entries(mixer.channels).map(([k, c]) => [k, keepSolo ? c : { ...c, solo: false }])) as MixerSettings['channels']
      }
    }))
  const apply = (p: MixerPreset): void => {
    before.current = mix.mixer
    setCanUndo(true)
    load(p.mixer)
  }
  const save = async (): Promise<void> => {
    const name = (naming ?? '').trim() || 'My mix'
    const existing = mine.find((p) => p.name.toLowerCase() === name.toLowerCase())
    const id = existing?.id ?? `mix-${Date.now().toString(36)}`
    const preset = { id, name, mixer: mix.mixer }
    await update({ mixerPresets: existing ? mine.map((p) => (p.id === id ? preset : p)) : [...mine, preset] })
    setNaming(null)
  }

  return (
    <div className="desk-rooms" role="group" aria-label="Ready-made mixes">
      {builtInMixerPresets().map((p) => (
        <button key={p.id} type="button" title={p.name} aria-pressed={shape(p.mixer) === now} onClick={() => apply(p)}>
          <BandIcon name={LOOK[p.id].icon} size={18} />{LOOK[p.id].name}
        </button>
      ))}
      {mine.map((p) => (
        <span key={p.id} className="desk-mine">
          <button type="button" aria-pressed={shape(p.mixer) === now} onClick={() => apply(p)}><Icon name="folder" size={17} />{p.name}</button>
          <button type="button" aria-label={`Delete ${p.name}`} title={`Delete ${p.name}`} onClick={() => void update({ mixerPresets: mine.filter((x) => x.id !== p.id) })}>×</button>
        </span>
      ))}
      <span className="desk-rooms-end">
        {canUndo && naming === null && (
          <button type="button" onClick={() => { if (before.current) load(before.current, true); setCanUndo(false) }}><Icon name="repeat" size={17} />Put it back</button>
        )}
        {naming === null ? (
          <button type="button" disabled={mine.length >= MAX_MIXER_PRESETS} onClick={() => setNaming('')}><BandIcon name="save" size={18} />Save mix</button>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void save() }}>
            <input autoFocus aria-label="Mix name" placeholder="Sunday, main hall" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNaming(null)} />
            <button type="submit" aria-label="Save"><Icon name="check" size={18} /></button>
          </form>
        )}
      </span>
    </div>
  )
}
