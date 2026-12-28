import { badChords } from '@shared/band/harmony'
import { Icon } from '../components/Icon'

const split = (line: string): string[] => line.split('|').map((c) => c.trim())
/** Bars with no usable chord, by position. */
export const wrongBars = (line: string): number[] => split(line).flatMap((c, i) => (!c || badChords(c).length ? [i] : []))

/** One box per bar. A song with set parts keeps its number of bars; a loop can grow and shrink. */
export function ChordBars({ line, parts, now, onChange }: {
  line: string; parts?: { name: string; bars: number }[]; now: number; onChange(line: string): void
}) {
  const bars = split(line)
  const wrong = new Set(wrongBars(line))
  const write = (next: string[]): void => onChange(next.join(' | '))
  const cell = (i: number) => (
    <input
      key={i} aria-label={`Chord in bar ${i + 1}`} value={bars[i] ?? ''} maxLength={40} data-now={i === now} data-bad={wrong.has(i)} spellCheck={false}
      onFocus={(e) => e.target.select()}
      onChange={(e) => write(bars.map((c, k) => (k === i ? e.target.value.replaceAll('|', '') : c)))}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData('text')
        if (!pasted.includes('|')) return
        e.preventDefault()
        const next = [...bars.slice(0, i), ...split(pasted.trim().replace(/^\||\|$/g, ''))]
        write(parts ? bars.map((c, k) => next[k] ?? c) : next.slice(0, 1024))
      }}
    />
  )
  if (!parts) {
    return (
      <div className="bb-bars">
        {bars.map((_, i) => cell(i))}
        <button type="button" aria-label="Add a bar" title="Add a bar" onClick={() => write([...bars, bars.at(-1) || 'C'])}><Icon name="plus" size={16} /></button>
        <button type="button" aria-label="Remove the last bar" title="Remove the last bar" disabled={bars.length < 2} onClick={() => write(bars.slice(0, -1))}><Icon name="minus" size={16} /></button>
      </div>
    )
  }
  let from = 0
  return (
    <div className="bb-chart">
      {parts.map((p, k) => {
        const start = from
        from += p.bars
        return <div key={k}><h3>{p.name}</h3><div className="bb-bars">{Array.from({ length: p.bars }, (_, i) => cell(start + i))}</div></div>
      })}
    </div>
  )
}
