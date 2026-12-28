import { useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { TUNE_RANGE, defaultInstrument, evenLayerCeilings, type InstrumentId, type SampleInfo, type VelocityLayer } from '@shared/kit'
import { More } from '../band/parts'
import { Icon } from '../components/Icon'
import { DrumPicture, NAME } from './KitPads'
import type { KitEditor } from './useKitEditor'

export const SAMPLE_DRAG_TYPE = 'application/x-levora-sample'

interface Props {
  id: InstrumentId
  editor: KitEditor
  onHit(velocity: number): void
  onDropFiles(id: InstrumentId, e: DragEvent, layerIndex?: number): void
}

const HITS = [['Soft', 0.3], ['Medium', 0.65], ['Hard', 1]] as const

/** One drum: hear it, shape it, or give it another sound. */
export function DrumPanel({ id, editor, onHit, onDropFiles }: Props) {
  const inst = editor.kit.instruments[id]
  const [tab, setTab] = useState<'shape' | 'sound'>(tabKept)
  const own = inst.layers.reduce((n, l) => n + l.samples.length, 0)
  const pick = (t: 'shape' | 'sound'): void => { tabKept = t; setTab(t) }
  const base = defaultInstrument(id)
  const set = (patch: Parameters<KitEditor['editInstrument']>[1]): void => void editor.editInstrument(id, patch)
  const slider = (label: string, ends: [string, string], key: 'tune' | 'volume' | 'pan' | 'decay', min: number, max: number, step: number, show: (v: number) => string) => {
    const value = inst[key], changed = Math.abs(value - base[key]) > step / 2
    return (
      <div className="ds-slide">
        <div><strong>{label}</strong>
          {changed && <button type="button" aria-label={`Reset ${label.toLowerCase()}`} title="Put it back" onClick={() => set({ [key]: base[key] })}><Icon name="repeat" size={14} /></button>}
          <span>{show(value)}</span></div>
        <div><small aria-hidden="true">{ends[0]}</small><input type="range" aria-label={label} aria-valuetext={show(value)} min={min} max={max} step={step} value={value} style={{ '--at': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
          onChange={(e) => set({ [key]: Number(e.target.value) })} onPointerUp={() => onHit(0.85)} /><small aria-hidden="true">{ends[1]}</small></div>
      </div>
    )
  }
  return (
    <aside aria-label={`${NAME[id]} settings`} className="mus-panel ds-panel">
      <header><DrumPicture id={id} /><div><h2>{NAME[id]}</h2><p>{own ? (own === 1 ? 'Your own sound' : `${own} sounds of your own`) : 'Built-in sound'}</p></div></header>
      <div className="ds-hits" role="group" aria-label="Hear it">
        {HITS.map(([label, v], i) => <button key={label} type="button" title={`Play it ${label === 'Hard' ? 'hard' : label === 'Soft' ? 'softly' : 'normally'}`} onClick={() => onHit(v)}><i aria-hidden="true" data-size={i} />{label}</button>)}
      </div>
      <div className="mus-tabs" role="tablist" aria-label="Drum settings">
        {([['shape', 'Shape'], ['sound', 'Sounds']] as const).map(([t, label]) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => pick(t)}><Icon name={t === 'shape' ? 'sliders' : 'wave'} size={17} />{label}</button>)}
      </div>
      {tab === 'shape' ? (
        <div className="ds-body">
          {slider('Pitch', ['Low', 'High'], 'tune', -TUNE_RANGE, TUNE_RANGE, 0.5, (v) => (v === 0 ? 'Normal' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`))}
          {slider('Loudness', ['Quiet', 'Loud'], 'volume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`)}
          {slider('Side', ['Left', 'Right'], 'pan', -1, 1, 0.05, (v) => (Math.abs(v) < 0.025 ? 'Middle' : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? 'left' : 'right'}`))}
          {slider('Ring', ['Short', 'Long'], 'decay', 0.1, 1, 0.05, (v) => (v >= 0.999 ? 'Natural' : `${Math.round(v * 100)}%`))}
        </div>
      ) : <Sounds id={id} editor={editor} own={own} onDropFiles={onDropFiles} />}
    </aside>
  )
}
/** Moving from drum to drum keeps the same side of the panel open. */
let tabKept: 'shape' | 'sound' = 'shape'

function Sounds({ id, editor, own, onDropFiles }: Pick<Props, 'id' | 'editor' | 'onDropFiles'> & { own: number }) {
  const { layers } = editor.kit.instruments[id]
  const file = useRef<HTMLInputElement>(null)
  const library = useRef<HTMLInputElement>(null)
  const layerFor = useRef<number | undefined>(undefined)
  const choose = (layer?: number): void => { layerFor.current = layer; file.current?.click() }
  const drop = useDrop((e) => onDropFiles(id, e))
  const used = new Set(layers.flatMap((l) => l.samples.map((s) => s.sampleId)))
  const spare = editor.samples.filter((s) => !used.has(s.id))
  const update = (next: VelocityLayer[]): void => void editor.updateLayers(id, next)
  const remove = (sampleId: string, at?: number): void =>
    update(layers.map((l, i) => (at === undefined || i === at ? { ...l, samples: l.samples.filter((s) => s.sampleId !== sampleId) } : l)))
  const inUse = [...new Map(layers.flatMap((l) => l.samples).map((s) => [s.sampleId, s])).values()]
  return (
    <div className="ds-body" {...drop.props} data-over={drop.over}>
      <ul className="ds-sounds" aria-label="Sounds on this drum">
        {own === 0
          ? <li><Icon name="check" size={17} /><span>Built-in sound</span></li>
          : inUse.map((s) => <li key={s.sampleId}><Icon name="wave" size={17} /><span title={s.name}>{s.name}</span><button type="button" aria-label={`Remove ${s.name}`} title="Take it off this drum" onClick={() => remove(s.sampleId)}>×</button></li>)}
      </ul>
      <button type="button" className="ds-add" disabled={editor.busy} onClick={() => choose()}><Icon name="plus" size={22} /><strong>Use my own sound</strong><small>Choose a WAV file, or drop it on any drum</small></button>
      <input ref={file} type="file" accept=".wav,audio/wav" multiple hidden aria-label="Choose WAV files" onChange={async (e) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        const done = await editor.importFiles(files)
        editor.assign(id, done.map((s) => ({ sampleId: s.id, name: s.name })), layerFor.current)
      }} />
      {own > 0 && <button type="button" className="mus-toggle" onClick={() => update([])}><Icon name="repeat" size={16} />Back to the built-in sound</button>}

      <h3>My sounds <button type="button" disabled={editor.busy} onClick={() => library.current?.click()}>Add many</button></h3>
      <input ref={library} type="file" accept=".wav,audio/wav" multiple hidden aria-label="Import WAV files" onChange={async (e) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        await editor.importFiles(files)
      }} />
      {editor.matchCount > 1 && <button type="button" className="mus-toggle" title="Sounds named after a drum go on that drum" disabled={editor.busy} onClick={() => void editor.buildMatchedKit()}><Icon name="spark" size={16} />Make a kit from {editor.matchCount} of these</button>}
      {spare.length ? <ul className="ds-sounds">{spare.map((s) => <Spare key={s.id} sample={s} drum={NAME[id]} busy={editor.busy} onAdd={() => editor.assign(id, [{ sampleId: s.id, name: s.name }])} />)}</ul>
        : <p className="ds-hint">{editor.samples.length ? 'They are all on this drum.' : 'Sounds you add are kept here for every drum.'}</p>}

      <More label="Soft and hard hits">
        <div className="ds-layers">
          <p className="ds-hint">Give soft and hard hits their own sounds. Sounds that share a strength take turns, so it stays lifelike.</p>
          <ol>{layers.map((layer, i) => <Layer key={i} index={i} layer={layer} floor={i ? layers[i - 1].maxVelocity : 0} top={i === layers.length - 1}
            onCeiling={(maxVelocity) => update(layers.map((l, j) => (j === i ? { ...l, maxVelocity } : l)))}
            onRemoveSample={(s) => remove(s, i)}
            onRemove={() => {
              const rest = layers.filter((_, j) => j !== i)
              if (rest.length) rest[rest.length - 1] = { ...rest[rest.length - 1], maxVelocity: 1 }
              update(rest)
            }}
            onDrop={(e) => onDropFiles(id, e, i)} onChoose={() => choose(i)} />)}</ol>
          <div className="ds-row">
            <button type="button" className="mus-toggle" disabled={layers.length >= 8} onClick={() => void editor.addLayer(id)}><Icon name="plus" size={16} />Add a strength</button>
            {layers.length > 1 && <button type="button" className="mus-toggle" onClick={() => { const c = evenLayerCeilings(layers.length); update(layers.map((l, i) => ({ ...l, maxVelocity: c[i] }))) }}>Share evenly</button>}
          </div>
        </div>
      </More>
    </div>
  )
}

function Spare({ sample, drum, busy, onAdd }: { sample: SampleInfo; drum: string; busy: boolean; onAdd(): void }) {
  return (
    <li draggable title="Drag it onto any drum" onDragStart={(e) => {
      e.dataTransfer.setData(SAMPLE_DRAG_TYPE, JSON.stringify([{ sampleId: sample.id, name: sample.name }]))
      e.dataTransfer.effectAllowed = 'copy'
    }}>
      <Icon name="wave" size={17} /><span>{sample.name}</span><small>{sample.durationSeconds.toFixed(1)}s</small>
      <button type="button" disabled={busy} aria-label={`Add ${sample.name} to ${drum}`} title={`Use it on the ${drum.toLowerCase()}`} onClick={onAdd}><Icon name="plus" size={17} /></button>
    </li>
  )
}

function Layer(props: {
  index: number; layer: VelocityLayer; floor: number; top: boolean
  onCeiling(v: number): void; onRemoveSample(id: string): void; onRemove(): void; onDrop(e: DragEvent): void; onChoose(): void
}) {
  const { layer, floor, top, index } = props
  const drop = useDrop(props.onDrop)
  return (
    <li {...drop.props} data-over={drop.over}>
      <div className="ds-row"><strong>{index === 0 && top ? 'Every hit' : index === 0 ? 'Softest' : top ? 'Hardest' : `Strength ${index + 1}`}</strong><small>{Math.round(floor * 100)}–{Math.round(layer.maxVelocity * 100)}</small>
        <button type="button" aria-label={`Remove strength ${index + 1}`} title="Remove" onClick={props.onRemove}>×</button></div>
      <div className="ds-range" aria-hidden="true"><i style={{ left: `${floor * 100}%`, width: `${Math.max(1, (layer.maxVelocity - floor) * 100)}%` }} /></div>
      {!top && <input type="range" aria-label={`Hardest hit for strength ${index + 1}`} min={Math.round(floor * 100) + 1} max={99} value={Math.round(layer.maxVelocity * 100)}
        style={{ '--at': `${layer.maxVelocity * 100}%` } as CSSProperties} onChange={(e) => props.onCeiling(Number(e.target.value) / 100)} />}
      <div className="ds-chips">{layer.samples.map((s) => <span key={s.sampleId}>{s.name}<button type="button" aria-label={`Remove ${s.name} from strength ${index + 1}`} onClick={() => props.onRemoveSample(s.sampleId)}>×</button></span>)}
        <button type="button" onClick={props.onChoose}><Icon name="plus" size={14} />Sound</button></div>
    </li>
  )
}

function useDrop(onDrop: (e: DragEvent) => void) {
  const [over, setOver] = useState(false)
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(true) },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); onDrop(e) }
    }
  }
}
