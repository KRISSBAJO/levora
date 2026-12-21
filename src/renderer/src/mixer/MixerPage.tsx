import { useState } from 'react'
import { builtInMixerPresets, isBuiltInPreset, MAX_MIXER_PRESETS, type MixerSettings } from '@shared/mixer'
import { usePerformance } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import { useMixer } from './MixerContext'
import { MixerConsole } from './MixerConsole'
import { OutputsTab } from './OutputsTab'
import { ControllersTab } from './ControllersTab'
import { LevelProvider } from './meters'

type Tab = 'mixer' | 'outputs' | 'controllers'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'mixer', label: 'Mixer' },
  { id: 'outputs', label: 'Outputs' },
  { id: 'controllers', label: 'Controllers' }
]
const KEY = 'levora.mixer.tab'

/** Balance the kit, route the house and the click, and connect pads and pedals. */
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
      <div className="mx-auto flex max-w-[90rem] flex-col px-6 py-8 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Mixer</h1>
            <p className="mt-2 text-muted">Balance the kit for the room, send the house and the click where they belong, and connect pads and pedals.</p>
          </div>
          {tab === 'mixer' && <Presets />}
        </div>
        <div role="tablist" aria-label="Mixer" className="mt-6 flex gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${tab === t.id ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="mt-6" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
          {tab === 'mixer' ? <MixerConsole /> : tab === 'outputs' ? <OutputsTab /> : <ControllersTab />}
        </div>
      </div>
    </LevelProvider>
  )
}

/** Built-in and saved mixes. A preset sets channels and effects; outputs and master level stay. */
function Presets() {
  const { settings, update } = useSettings()
  const { mix, change } = useMixer()
  const [saving, setSaving] = useState<string | null>(null)
  const [chosen, setChosen] = useState('')
  if (!settings) return null
  const builtIns = builtInMixerPresets()
  const mine = settings.mixerPresets
  const all = [...builtIns, ...mine]

  const apply = (id: string): void => {
    setChosen(id)
    const p = all.find((x) => x.id === id)
    if (!p) return
    change((s) => ({
      ...s,
      mixer: {
        ...p.mixer,
        clickMute: s.mixer.clickMute,
        channels: Object.fromEntries(Object.entries(p.mixer.channels).map(([k, c]) => [k, { ...c, solo: false }])) as MixerSettings['channels']
      }
    }))
  }

  const save = async (): Promise<void> => {
    const name = (saving ?? '').trim() || 'My mix'
    const existing = mine.find((p) => p.name.toLowerCase() === name.toLowerCase())
    const id = existing?.id ?? `mix-${Date.now().toString(36)}`
    const preset = { id, name, mixer: mix.mixer }
    await update({ mixerPresets: existing ? mine.map((p) => (p.id === id ? preset : p)) : [...mine, preset] })
    setChosen(id)
    setSaving(null)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Mixer preset"
        value={chosen}
        onChange={(e) => apply(e.target.value)}
        className="h-10 min-w-56 rounded-xl border border-line bg-raised px-3 text-sm font-semibold"
      >
        <option value="" disabled>
          Load a preset…
        </option>
        <optgroup label="Built in">
          {builtIns.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
        {mine.length > 0 && (
          <optgroup label="Saved">
            {mine.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {saving === null ? (
        <>
          <button
            type="button"
            disabled={mine.length >= MAX_MIXER_PRESETS}
            onClick={() => setSaving(mine.find((p) => p.id === chosen)?.name ?? '')}
            className="min-h-10 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised disabled:opacity-40"
          >
            Save mix…
          </button>
          {chosen && !isBuiltInPreset(chosen) && (
            <button
              type="button"
              onClick={() => {
                void update({ mixerPresets: mine.filter((p) => p.id !== chosen) })
                setChosen('')
              }}
              className="min-h-10 rounded-xl px-3 text-sm text-muted hover:bg-raised hover:text-danger"
            >
              Delete preset
            </button>
          )}
        </>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <input
            autoFocus
            aria-label="Preset name"
            placeholder="e.g. Sunday, main hall"
            value={saving}
            onChange={(e) => setSaving(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setSaving(null)}
            className="h-10 w-56 rounded-xl border border-line bg-raised px-3 text-sm"
          />
          <button type="submit" className="min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink">
            Save
          </button>
          <button type="button" onClick={() => setSaving(null)} className="min-h-10 rounded-xl px-3 text-sm text-muted hover:bg-raised">
            Cancel
          </button>
        </form>
      )}
    </div>
  )
}
