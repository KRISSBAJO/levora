import { useEffect, useRef } from 'react'
import { INSTRUMENTS } from '@shared/kit'
import { stepsPerBar, type Groove } from '@shared/groove'

/** The drum pattern: one row per drum. The playhead moves without redrawing the page. */
export function BeatGrid({ groove, part, change, at }: {
  groove: Groove; part: 'mainA' | 'mainB'; change(g: Groove): void
  /** The step being heard in this pattern, or null. */
  at(): number | null
}) {
  const { tracks, bars } = groove.parts[part]!
  const width = stepsPerBar(groove)
  const steps = bars * width
  const head = useRef<HTMLElement>(null)
  const read = useRef(at)
  read.current = at
  useEffect(() => {
    const timer = setInterval(() => {
      const step = read.current()
      if (!head.current) return
      head.current.style.opacity = step === null ? '0' : '1'
      if (step !== null) head.current.style.setProperty('--at', String(step % steps))
    }, 50)
    return () => clearInterval(timer)
  }, [steps])
  return (
    <div className="bb-grid" style={{ '--steps': steps }  as React.CSSProperties}>
      <div>
        <i ref={head} aria-hidden="true" />
        {tracks.map((track, i) => {
          const name = INSTRUMENTS.find((s) => s.id === track.instrument)?.name ?? track.instrument
          return (
            <div key={i} className="bb-row">
              <span>{name}</span>
              {track.steps.map((v, j) => (
                <button
                  key={j} type="button" aria-pressed={!!v} aria-label={`${name} step ${j + 1}`} data-beat={j % groove.stepsPerBeat === 0} data-bar={j % width === 0}
                  onClick={() => {
                    const next = structuredClone(groove)
                    next.parts[part]!.tracks[i].steps[j] = v ? 0 : 0.8
                    change(next)
                  }}
                ><b style={{ opacity: v ? 0.4 + 0.6 * v : 0 }} /></button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
