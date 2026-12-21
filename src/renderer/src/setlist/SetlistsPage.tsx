import { useState } from 'react'
import { setlistFromTemplate } from '@shared/setlist'
import type { RouteId } from '../navigation'
import { useLibrary } from './LibraryContext'
import { ServicesTab } from './ServicesTab'
import { SongsTab } from './SongsTab'
import { TemplatesTab } from './TemplatesTab'
import { HistoryTab } from './HistoryTab'

type Tab = 'services' | 'songs' | 'templates' | 'history'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'services', label: 'Services' },
  { id: 'songs', label: 'Songs' },
  { id: 'templates', label: 'Templates' },
  { id: 'history', label: 'History' }
]

const KEY = 'levora.setlists.view'
/** Tab and selection survive moving to the stage and back (this session only). */
function readView(): { tab: Tab; setlist: string; song: string } {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '{}')
    return { tab: TABS.some((t) => t.id === v.tab) ? v.tab : 'services', setlist: String(v.setlist ?? ''), song: String(v.song ?? '') }
  } catch {
    return { tab: 'services', setlist: '', song: '' }
  }
}

/** Plan services in advance: songs with their arrangements, setlists, templates and what was played. */
export function SetlistsPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const lib = useLibrary()
  const [view, setViewState] = useState(readView)
  const setView = (patch: Partial<typeof view>): void =>
    setViewState((v) => {
      const next = { ...v, ...patch }
      sessionStorage.setItem(KEY, JSON.stringify(next))
      return next
    })

  const play = (setlistId: string, index: number): void => {
    lib.setStage(setlistId, index)
    onNavigate('live-stage')
  }

  const fromTemplate = async (templateId: string): Promise<void> => {
    const t = lib.templates.find((x) => x.id === templateId)
    if (!t) return
    const date = new Date().toISOString().slice(0, 10)
    const s = await lib.save('setlist', setlistFromTemplate(t, '', `${t.name} ${date}`, date))
    setView({ tab: 'services', setlist: s.id })
  }

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col px-6 py-8 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Setlists</h1>
          <p className="mt-2 text-muted">
            Prepare services in advance: songs with their tempo, groove and arrangement, in the order you will play them.
          </p>
        </div>
        {lib.stageSetlist && (
          <button
            type="button"
            onClick={() => onNavigate('live-stage')}
            className="min-h-11 rounded-xl bg-ok/15 px-4 font-semibold text-ok hover:bg-ok/25"
          >
            On stage: {lib.stageSetlist.name}
          </button>
        )}
      </div>

      <div role="tablist" aria-label="Setlists" className="mt-6 flex gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={view.tab === t.id}
            onClick={() => setView({ tab: t.id })}
            className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${view.tab === t.id ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
          >
            {t.label}
            {t.id === 'songs' && lib.songs.length > 0 && <span className="ml-1.5 text-xs opacity-70">{lib.songs.length}</span>}
          </button>
        ))}
      </div>

      <div className="mt-6 min-h-0 flex-1" role="tabpanel" aria-label={TABS.find((t) => t.id === view.tab)?.label}>
        {view.tab === 'services' ? (
          <ServicesTab
            selected={view.setlist}
            onSelect={(id) => setView({ setlist: id })}
            onPlay={play}
            onSongs={(songId) => setView({ tab: 'songs', ...(songId ? { song: songId } : {}) })}
          />
        ) : view.tab === 'songs' ? (
          <SongsTab selected={view.song} onSelect={(id) => setView({ song: id })} onRehearse={(id) => {
            lib.setRehearsal({ ...lib.rehearsal, on: true })
            play(`song:${id}`, 0)
          }} />
        ) : view.tab === 'templates' ? (
          <TemplatesTab onUse={(id) => void fromTemplate(id)} />
        ) : (
          <HistoryTab />
        )}
      </div>
    </div>
  )
}
