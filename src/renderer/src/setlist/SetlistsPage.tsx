import { useState } from 'react'
import { setlistFromTemplate } from '@shared/setlist'
import { Icon, type IconName } from '../components/Icon'
import type { RouteId } from '../navigation'
import { useLibrary } from './LibraryContext'
import { readView, writeView, type SetlistsView } from './covers'
import { ServicesTab } from './ServicesTab'
import { SongsTab } from './SongsTab'
import { TemplatesTab } from './TemplatesTab'
import { HistoryTab } from './HistoryTab'
import './setlists.css'

const TABS: Array<{ id: SetlistsView['tab']; label: string; icon: IconName }> = [
  { id: 'services', label: 'Services', icon: 'stage' },
  { id: 'songs', label: 'Songs', icon: 'wave' },
  { id: 'templates', label: 'Templates', icon: 'grid' },
  { id: 'history', label: 'History', icon: 'list' }
]

/** Plan services in advance: songs with their arrangements, setlists, templates and what was played. */
export function SetlistsPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const lib = useLibrary()
  const [view, setViewState] = useState(readView)
  const setView = (patch: Partial<SetlistsView>): void =>
    setViewState((v) => {
      const next = { ...v, ...patch }
      writeView(next)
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
    <div className="setlists">
      <header>
        <h1>Setlists</h1>
        <div role="tablist" aria-label="Setlists">
          {TABS.map((t) => (
            // Tapping the tab you are on goes back to its pictures.
            <button key={t.id} type="button" role="tab" aria-selected={view.tab === t.id}
              onClick={() => setView({ tab: t.id, ...(t.id !== view.tab ? {} : t.id === 'services' ? { setlist: '' } : t.id === 'songs' ? { song: '' } : {}) })}>
              <Icon name={t.icon} size={19} />{t.label}
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" aria-label={TABS.find((t) => t.id === view.tab)?.label}>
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
