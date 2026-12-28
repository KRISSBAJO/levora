import {trackGain} from './songScore'
import type {Section} from '../live/stageLogic'
import { beatsInBar, type Groove, type PartId } from '@shared/groove'
import { beatMs } from '../live/stageLogic'
import { partHits, type Rand } from './grooveEngine'
import { BandPlayer } from './bandPlayer'
import { initialLiveState } from '../live/stageLogic'
import type { BandSettings } from '@shared/band/settings'
import { scheduleBand, type PerformanceOutput } from './performance'
import { BeatScheduler } from './scheduler'
import { createTickSource, type TickSource } from './timer'

export interface PreviewOptions {
  sections?:Section[]
  loopSection?:number
  band?: BandSettings
  groove: Groove
  part: PartId
  bpm: number
  intensity: number
}

interface ScheduledBeat {
  time: number
  length: number
  /** Beat number inside the looped part, from 0. */
  beat: number
}

/**
 * Loops one part of a groove so it can be heard while it is edited.
 * Uses the same scheduler and the same hit generator as the live stage, so
 * what you hear here is what the band plays. Edits are picked up on the
 * next beat.
 */
export class PatternPreview {
  private scheduler: BeatScheduler
  private opts: PreviewOptions | null = null
  private beat = 0
  private band = new BandPlayer()
  private recent: ScheduledBeat[] = []
  private listeners = new Set<() => void>()

  constructor(
    private readonly output: Pick<PerformanceOutput, 'now' | 'outputLatency' | 'ensureRunning' | 'idle' | 'trigger' | 'stopAll' | 'playKeys' | 'playBass' | 'playOrgan' | 'playPerc' | 'setRotary' | 'playAccent' | 'playSignature'>,
    ticks: TickSource = createTickSource(),
    public rand: Rand = Math.random
  ) {
    this.scheduler = new BeatScheduler({ now: () => output.now(), ticks, onBeat: (b) => this.onBeat(b.time, b.late) })
  }

  get playing(): boolean {
    return this.opts !== null
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = (): boolean => this.playing
  private emit(): void {
    for (const l of this.listeners) l()
  }

  async play(opts: PreviewOptions): Promise<void> {
    const wasPlaying = this.playing
    this.opts = opts
    if (wasPlaying) return
    this.band.reset()
    this.beat = (opts.sections?.slice(0,opts.loopSection??0).reduce((n,s)=>n+s.bars,0)??0)*beatsInBar(opts.groove.timeSignature)
    this.recent = []
    this.emit()
    await this.output.ensureRunning()
    if (this.opts) this.scheduler.start(this.output.now() + 0.06)
  }

  /** New groove, part, tempo or intensity: heard from the next beat. */
  update(opts: PreviewOptions): void {
    if (!this.opts) return
    if (opts.part !== this.opts.part || opts.groove.id !== this.opts.groove.id) this.beat = 0
    this.opts = opts
  }

  stop(): void {
    if (!this.opts) return
    this.opts = null
    this.scheduler.stop()
    this.output.stopAll(0.05)
    this.output.idle()
    this.recent = []
    this.emit()
  }

  /** The step under the playhead now (what is being heard), or null. */
  position(): { bar: number; step: number } | null {
    const o = this.opts
    if (!o) return null
    const heard = this.output.now() - this.output.outputLatency
    const b = [...this.recent].reverse().find((x) => x.time <= heard)
    if (!b) return null
    const perBar = beatsInBar(o.groove.timeSignature)
    const frac = Math.min(0.999, (heard - b.time) / b.length)
    return {
      bar: Math.floor(b.beat / perBar),
      step: (b.beat % perBar) * o.groove.stepsPerBeat + Math.floor(frac * o.groove.stepsPerBeat)
    }
  }

  private onBeat(time: number, late: boolean): number | null {
    const o = this.opts
    if (!o) return null

    const perBar = beatsInBar(o.groove.timeSignature)
    if(o.loopSection!==undefined && o.sections?.[o.loopSection]){
      const start=o.sections.slice(0,o.loopSection).reduce((n,s)=>n+s.bars,0)*perBar
      const end=start+o.sections[o.loopSection].bars*perBar
      if(this.beat<start||this.beat>=end)this.beat=start
    }
    const bar = Math.floor(this.beat / perBar) + 1
    const sections=o.sections
    let local=bar,idx=0
    if(sections?.length){
      local=(bar-1)%sections.reduce((n,s)=>n+s.bars,0)+1
      while(local>sections[idx].bars)local-=sections[idx++].bars
    }
    const section=sections?.[idx]
    const intensity=section?.intensity??o.intensity
    const part=section?(local===section.bars&&section.transition?section.transition:intensity>=4?'mainB':'mainA'):o.part
    const pattern=o.groove.parts[part]
    const total = (pattern?.bars ?? 1) * perBar
    const beat = ((local-1)*perBar+this.beat%perBar) % total
    this.beat++
    const length = beatMs({ bpm: o.bpm, timeSignature: o.groove.timeSignature }) / 1000
    if (!late) {
      if (o.band) {
        this.band.settings = o.band
        const state = initialLiveState({bpm:o.bpm,timeSignature:o.groove.timeSignature})
        scheduleBand(this.output,this.band,{...state,transport:'playing',bar,barInSection:local,sections:sections??state.sections,sectionIndex:idx,
          beat:beat%perBar+1,feel:o.groove.feel,intensity,part},
          {groove:o.groove,part,startBar:bar-local+1},time,length)
      }
      const gain=trackGain(o.groove,idx,'kit')
      if(gain)for (const h of partHits(o.groove, part, Math.floor(beat / perBar), beat % perBar, intensity, this.rand)) {
        this.output.trigger(h.sound, time + h.at * length + (h.shift ?? 0), { velocity: Math.min(1,h.velocity*gain), bus: 'drums' })
      }
    }
    this.recent.push({ time, length, beat:sections?.length?this.beat-1:beat })
    if (this.recent.length > 8) this.recent.shift()
    return length
  }

  dispose(): void {
    this.stop()
    this.listeners.clear()
  }
}
