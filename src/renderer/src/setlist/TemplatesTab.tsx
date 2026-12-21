import { useState } from 'react'
import { isBuiltInTemplate, type ServiceTemplate, type TemplateSlot } from '@shared/setlist'
import type { Feel } from '@shared/groove'
import { useLibrary } from './LibraryContext'
import { Empty, ReorderList, buttonClass, moveItem, primaryClass, smallInput, useAutosave } from './ui'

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
    <div className="grid min-h-0 gap-4 lg:grid-cols-[18rem_1fr]">
      <ul aria-label="Templates" className="flex flex-col gap-1">
        {lib.templates.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              aria-current={t.id === selected ? 'true' : undefined}
              onClick={() => setSelected(t.id)}
              className={`w-full rounded-xl px-3 py-2 text-left ${t.id === selected ? 'bg-accent-soft text-accent' : 'hover:bg-raised'}`}
            >
              <div className="truncate font-semibold">{t.name}</div>
              <div className="text-xs text-muted">
                {t.slots.length} slots{isBuiltInTemplate(t.id) ? ' · built-in' : ''}
              </div>
            </button>
          </li>
        ))}
      </ul>
      {template ? (
        isBuiltInTemplate(template.id) ? (
          <section aria-label={`Template: ${template.name}`} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="flex-1 text-2xl font-semibold">{template.name}</h2>
              <button type="button" className={buttonClass} onClick={() => void duplicate(template)}>
                Duplicate to edit
              </button>
              <button type="button" className={primaryClass} onClick={() => onUse(template.id)}>
                New service from this
              </button>
            </div>
            <p className="text-muted">{template.description}</p>
            <ol className="flex flex-col gap-1.5">
              {template.slots.map((s, i) => (
                <li key={i} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
                  <span className="w-6 text-center text-muted tabular-nums">{i + 1}</span>
                  <span className="flex-1 font-semibold">{s.label}</span>
                  <span className="text-sm text-muted">
                    {s.kind === 'spontaneous' ? 'Spontaneous · ' : ''}
                    {s.feel === 'praise' ? 'Praise' : 'Worship'}
                  </span>
                </li>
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
    <section aria-label={`Template: ${draft.name}`} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          aria-label="Template name"
          value={draft.name}
          onChange={(e) => change((d) => ({ ...d, name: e.target.value }))}
          className="h-12 min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 text-2xl font-semibold hover:border-line focus:border-accent"
        />
        <button type="button" className={primaryClass} onClick={() => onUse(draft.id)}>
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
