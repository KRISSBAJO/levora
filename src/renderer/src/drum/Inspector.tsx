import { useRef, useState, type DragEvent } from 'react'
import { INSTRUMENTS, TUNE_RANGE, evenLayerCeilings, type InstrumentId, type VelocityLayer } from '@shared/kit'
import { Icon } from '../components/Icon'
import { PLAY_KEYS } from './KitVisual'
import type { KitEditor } from './useKitEditor'

const NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>

interface Props {
  id: InstrumentId
  editor: KitEditor
  onDropFiles(id: InstrumentId, e: DragEvent, layerIndex?: number): void
}

/** Everything about one kit piece: how it sounds and which samples it plays. */
export function Inspector({ id, editor, onDropFiles }: Props) {
  const inst = editor.kit.instruments[id]
  const [velocity, setVelocity] = useState(0.85)
  const fileInput = useRef<HTMLInputElement>(null)
  const [fileLayer, setFileLayer] = useState<number | undefined>(undefined)
  const set = (patch: Parameters<KitEditor['editInstrument']>[1]): void => void editor.editInstrument(id, patch)

  const layers = inst.layers
  const sampleCount = layers.reduce((n, l) => n + l.samples.length, 0)

  return (
    <aside aria-label={`${NAME[id]} settings`} className="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-3xl border border-line bg-surface p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Selected</div>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{NAME[id]}</h2>
          <p className="mt-1 text-sm text-muted">
            {sampleCount === 0
              ? 'Built-in sound. Drop WAV files here or on the drum.'
              : `${sampleCount} sample${sampleCount === 1 ? '' : 's'} in ${layers.length} velocity layer${layers.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <kbd className="rounded-md border border-line px-2 py-0.5 text-xs font-semibold text-muted">{PLAY_KEYS[id]}</kbd>
      </header>

      <div className="flex items-center gap-3 rounded-2xl bg-raised/60 p-3">
        <button
          type="button"
          onClick={() => editor.audition(id, velocity)}
          className="flex min-h-12 min-w-24 items-center justify-center gap-2 rounded-xl bg-accent px-4 font-semibold text-accent-ink active:scale-[0.97]"
        >
          <Icon name="play" size={18} /> Play
        </button>
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
          <span className="flex justify-between">
            <span>Velocity</span>
            <span className="tabular-nums text-text">{Math.round(velocity * 100)}</span>
          </span>
          <input
            type="range"
            aria-label="Audition velocity"
            min={5}
            max={100}
            value={Math.round(velocity * 100)}
            onChange={(e) => setVelocity(Number(e.target.value) / 100)}
            className="accent-[var(--accent)]"
          />
        </label>
      </div>

      <section className="grid gap-3">
        <Knob
          label="Tune"
          value={inst.tune}
          min={-TUNE_RANGE}
          max={TUNE_RANGE}
          step={0.5}
          format={(v) => (v === 0 ? '0 st' : `${v > 0 ? '+' : ''}${v} st`)}
          onChange={(tune) => set({ tune })}
        />
        <Knob label="Volume" value={inst.volume} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}`} onChange={(volume) => set({ volume })} />
        <Knob
          label="Pan"
          value={inst.pan}
          min={-1}
          max={1}
          step={0.05}
          format={(v) => (Math.abs(v) < 0.025 ? 'Center' : `${Math.round(Math.abs(v) * 100)} ${v < 0 ? 'L' : 'R'}`)}
          onChange={(pan) => set({ pan })}
        />
        <Knob
          label="Decay"
          value={inst.decay}
          min={0.1}
          max={1}
          step={0.05}
          format={(v) => (v >= 0.999 ? 'Natural' : `${Math.round(v * 100)}%`)}
          onChange={(decay) => set({ decay })}
        />
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Velocity layers</h3>
          {layers.length > 1 && (
            <button
              type="button"
              className="text-xs font-semibold text-accent hover:underline"
              onClick={() => {
                const c = evenLayerCeilings(layers.length)
                editor.updateLayers(id, layers.map((l, i) => ({ ...l, maxVelocity: c[i] })))
              }}
            >
              Spread evenly
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">
          Soft hits use the lower layers, hard hits the higher ones. Samples in a layer take turns, so repeated hits never
          sound identical.
        </p>

        <ol className="mt-3 flex flex-col-reverse gap-2">
          {layers.map((layer, i) => (
            <LayerCard
              key={i}
              index={i}
              layer={layer}
              floor={i === 0 ? 0 : layers[i - 1].maxVelocity}
              isTop={i === layers.length - 1}
              onCeiling={(maxVelocity) =>
                editor.updateLayers(id, layers.map((l, j) => (j === i ? { ...l, maxVelocity } : l)))
              }
              onRemoveSample={(sampleId) =>
                editor.updateLayers(
                  id,
                  layers.map((l, j) => (j === i ? { ...l, samples: l.samples.filter((s) => s.sampleId !== sampleId) } : l))
                )
              }
              onRemoveLayer={() => {
                const rest = layers.filter((_, j) => j !== i)
                if (rest.length) rest[rest.length - 1] = { ...rest[rest.length - 1], maxVelocity: 1 }
                editor.updateLayers(id, rest)
              }}
              onDrop={(e) => onDropFiles(id, e, i)}
              onChooseFiles={() => {
                setFileLayer(i)
                fileInput.current?.click()
              }}
            />
          ))}
        </ol>

        {layers.length === 0 && (
          <DropZone
            onDrop={(e) => onDropFiles(id, e)}
            onChoose={() => {
              setFileLayer(undefined)
              fileInput.current?.click()
            }}
            text="Drop WAV files here"
          />
        )}

        <button
          type="button"
          onClick={() => void editor.addLayer(id)}
          disabled={layers.length >= 8}
          className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-semibold text-muted hover:text-text disabled:opacity-40"
        >
          <Icon name="plus" size={16} /> Add velocity layer
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".wav,audio/wav"
          multiple
          hidden
          aria-label="Choose WAV files"
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            const done = await editor.importFiles(files)
            editor.assign(id, done.map((s) => ({ sampleId: s.id, name: s.name })), fileLayer)
          }}
        />
      </section>
    </aside>
  )
}

function LayerCard(props: {
  index: number
  layer: VelocityLayer
  floor: number
  isTop: boolean
  onCeiling(v: number): void
  onRemoveSample(id: string): void
  onRemoveLayer(): void
  onDrop(e: DragEvent): void
  onChooseFiles(): void
}) {
  const { layer, floor, isTop } = props
  const [over, setOver] = useState(false)
  return (
    <li
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        props.onDrop(e)
      }}
      className={`rounded-2xl border p-3 ${over ? 'border-accent bg-accent-soft' : 'border-line bg-bg/40'}`}
    >
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold">
          Layer {props.index + 1}
          <span className="ml-2 font-normal text-muted tabular-nums">
            {Math.round(floor * 100)}–{Math.round(layer.maxVelocity * 100)}
          </span>
        </span>
        <button type="button" onClick={props.onRemoveLayer} className="text-xs text-muted hover:text-danger">
          Remove
        </button>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-raised" aria-hidden="true">
        <span
          className="absolute inset-y-0 rounded-full bg-accent"
          style={{ left: `${floor * 100}%`, width: `${Math.max(1, (layer.maxVelocity - floor) * 100)}%` }}
        />
      </div>
      {!isTop && (
        <input
          type="range"
          aria-label={`Layer ${props.index + 1} top velocity`}
          min={Math.round(floor * 100) + 1}
          max={99}
          value={Math.round(layer.maxVelocity * 100)}
          onChange={(e) => props.onCeiling(Number(e.target.value) / 100)}
          className="mt-1 w-full accent-[var(--accent)]"
        />
      )}
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {layer.samples.map((s, i) => (
          <li key={s.sampleId} className="flex items-center gap-1 rounded-lg bg-raised px-2 py-1 text-xs">
            <span className="text-muted tabular-nums">{i + 1}</span>
            <span className="max-w-36 truncate" title={s.name}>
              {s.name}
            </span>
            <button
              type="button"
              aria-label={`Remove ${s.name}`}
              onClick={() => props.onRemoveSample(s.sampleId)}
              className="ml-0.5 text-muted hover:text-danger"
            >
              ×
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={props.onChooseFiles}
            className="rounded-lg border border-dashed border-line px-2 py-1 text-xs text-muted hover:text-text"
          >
            + WAV
          </button>
        </li>
      </ul>
    </li>
  )
}

function DropZone({ onDrop, onChoose, text }: { onDrop(e: DragEvent): void; onChoose(): void; text: string }) {
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        onDrop(e)
      }}
      className={`mt-3 flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center text-sm ${
        over ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted'
      }`}
    >
      <Icon name="folder" size={24} />
      <span className="font-semibold">{text}</span>
      <button type="button" onClick={onChoose} className="text-xs font-semibold text-accent hover:underline">
        or choose files
      </button>
    </div>
  )
}

function Knob({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format(v: number): string
  onChange(v: number): void
}) {
  return (
    <label className="grid grid-cols-[64px_1fr_64px] items-center gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(label === 'Volume' ? 0.85 : label === 'Decay' ? 1 : 0)}
        className="accent-[var(--accent)]"
      />
      <span className="text-right font-semibold tabular-nums">{format(value)}</span>
    </label>
  )
}
