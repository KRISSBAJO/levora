import { useState } from 'react'
import { Icon } from '../components/Icon'
import { cover } from './covers'
import { isBuiltInTemplate, type ServiceTemplate, type TemplateSlot } from '@shared/setlist'
import type { Feel } from '@shared/groove'
import { useLibrary } from './LibraryContext'
import { Empty, ReorderList, buttonClass, moveItem, smallInput, useAutosave } from './ui'

/** Service templates: the order of a kind of service, without the songs. */
export function TemplatesTab({ onUse }: { onUse(templateId: string): void }) {
  const lib = useLibrary()
  const [selected, setSelected] = useState(lib.templates[0]?.id ?? '')
  const template = lib.templates.find((t) => t.id === selected) ?? null

  const duplicate = async (t: ServiceTemplate): Promise<void> => {
    const saved = await lib.save('template', { ...t, id: '', name: `${t.name} (my version)` })
    setSelected(saved.id)
  }

  return (
    <div className="sl-stack">
      <ul aria-label="Templates" className="sl-cards" data-small>
        {lib.templates.map((t) => (
          <li key={t.id}>
            <button type="button" style={cover(t.id)} aria-current={t.id === selected ? 'true' : undefined} onClick={() => setSelected(t.id)}>
              <span><strong>{t.name}</strong><small>{t.slots.length} slots</small></span>
            </button>
          </li>
        ))}
      </ul>
      {template ? (
        isBuiltInTemplate(template.id) ? (
          <section aria-label={`Template: ${template.name}`} className="sl-stack">
            <div className="sl-bar">
              <h2>{template.name}</h2>
              <button type="button" className="sl-go" onClick={() => onUse(template.id)}><Icon name="plus" size={20} />New service from this</button>
              <button type="button" className="sl-quiet" onClick={() => void duplicate(template)}>Duplicate to edit</button>
            </div>
            <ol className="sl-slots">
              {template.slots.map((s, i) => (
                <li key={i} data-feel={s.feel}><b>{s.kind === 'spontaneous' ? <Icon name="hands" size={20} /> : i + 1}</b><strong>{s.label}</strong><small>{s.feel === 'praise' ? 'Praise' : 'Worship'}</small></li>
              ))}
            </ol>
          </section>
        ) : (
          <TemplateEditor key={template.id} template={template} onUse={onUse} onDeleted={() => setSelected(lib.templates[0]?.id ?? '')} />
        )
      ) : (
        <Empty title="Choose a template." />
      )}
    </div>
  )
}

function TemplateEditor({ template, onUse, onDeleted }: { template: ServiceTemplate; onUse(id: string): void; onDeleted(): void }) {
  const lib = useLibrary()
  const [draft, change] = useAutosave<ServiceTemplate>(template, (t) => lib.save('template', t))
  if (!draft) return null
  const setSlot = (i: number, patch: Partial<TemplateSlot>): void =>
    change((d) => ({ ...d, slots: d.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  return (
    <section aria-label={`Template: ${draft.name}`} className="sl-stack">
      <div className="flex flex-wrap items-center gap-3">
        <input
          aria-label="Template name"
          value={draft.name}
          onChange={(e) => change((d) => ({ ...d, name: e.target.value }))}
          className="h-12 min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 text-2xl font-semibold hover:border-line focus:border-accent"
        />
        <button type="button" className="sl-go" onClick={() => onUse(draft.id)}>
          New service from this
        </button>
      </div>
      <input
        aria-label="Template description"
        value={draft.description}
        placeholder="What this service is for"
        onChange={(e) => change((d) => ({ ...d, description: e.target.value }))}
        className={`${smallInput} w-full`}
      />
      <ReorderList
        items={draft.slots}
        keyOf={(s) => String(draft.slots.indexOf(s))}
        label="Slots"
        itemLabel={(s, i) => `${i + 1}. ${s.label}`}
        onMove={(a, b) => change((d) => ({ ...d, slots: moveItem(d.slots, a, b) }))}
      >
        {(s, i) => (
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label={`Slot ${i + 1} label`} value={s.label} onChange={(e) => setSlot(i, { label: e.target.value })} className={`${smallInput} flex-1 font-semibold`} />
            <select aria-label={`Slot ${i + 1} kind`} value={s.kind} onChange={(e) => setSlot(i, { kind: e.target.value as TemplateSlot['kind'] })} className={smallInput}>
              <option value="song">Song</option>
              <option value="spontaneous">Spontaneous worship</option>
            </select>
            <select aria-label={`Slot ${i + 1} feel`} value={s.feel} onChange={(e) => setSlot(i, { feel: e.target.value as Feel })} className={smallInput}>
              <option value="worship">Worship</option>
              <option value="praise">Praise</option>
            </select>
            <button
              type="button"
              aria-label={`Remove slot ${i + 1}`}
              onClick={() => change((d) => ({ ...d, slots: d.slots.filter((_, j) => j !== i) }))}
              className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-raised hover:text-danger"
            >
              Remove
            </button>
          </div>
        )}
      </ReorderList>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          onClick={() => change((d) => ({ ...d, slots: [...d.slots, { kind: 'song', label: 'Song', feel: 'worship', timeSignature: '4/4', bpm: null }] }))}
        >
          + Slot
        </button>
        <button type="button" className={`${buttonClass} ml-auto`} onClick={() => void lib.remove('template', draft.id).then(onDeleted)}>
          Delete template
        </button>
      </div>
    </section>
  )
}
