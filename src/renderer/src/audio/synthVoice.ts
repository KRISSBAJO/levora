/** The synth of one layer: sends its notes to the engine on the audio thread, and hears when each has ended. */
import { SYNTHS, type Shape, type SynthId } from '@shared/band/synthPatches'
import worklet from './synth.worklet.js?url&no-inline'

const ready = new WeakMap<BaseAudioContext, Promise<boolean>>()
const here = new WeakSet<BaseAudioContext>()
/** Has the synth ready on an audio device. False where it cannot run; another sound then stands in. */
export function synthReady(ctx: BaseAudioContext): Promise<boolean> {
  let r = ready.get(ctx)
  if (!r) {
    r = ctx.audioWorklet ? ctx.audioWorklet.addModule(worklet).then(() => { here.add(ctx); return true }, () => false) : Promise.resolve(false)
    ready.set(ctx, r)
  }
  return r
}

export interface SynthNote {
  /** Lets go, on the audio clock. */
  off(time: number): void
  damp(lift: number): void
  cut(): void
}

export class SynthLayer {
  readonly node: AudioWorkletNode
  private next = 1
  private playing = new Map<number, () => void>()

  static at(ctx: BaseAudioContext, id: SynthId, shape: Shape, to: AudioNode): SynthLayer | null {
    return here.has(ctx) ? new SynthLayer(ctx, id, shape, to) : null
  }
  private constructor(private ctx: BaseAudioContext, id: SynthId, shape: Shape, to: AudioNode) {
    this.node = new AudioWorkletNode(ctx, 'levora-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { patch: SYNTHS[id], shape } })
    this.node.port.onmessage = ({ data }: MessageEvent<number[]>) => {
      for (const id of data) {
        const done = this.playing.get(id)
        this.playing.delete(id)
        done?.()
      }
    }
    this.node.connect(to)
  }
  /** In hundredths of a semitone, for the wheels. */
  get cents(): AudioParam {
    return this.node.parameters.get('cents')!
  }
  shape(shape: Shape): void {
    this.node.port.postMessage({ shape })
  }
  on(midi: number, velocity: number, time: number, ended: () => void): SynthNote {
    const id = this.next++
    this.playing.set(id, ended)
    const send = (type: string, time: number, more: object = {}): void => this.node.port.postMessage({ type, id, time, ...more })
    send('on', time, { midi, velocity })
    return {
      // Never before the note has had a moment to speak.
      off: (at) => send('off', Math.max(at, time + 0.03)),
      damp: (lift) => send('damp', Math.max(this.ctx.currentTime, time + 0.03), { lift }),
      cut: () => send('cut', 0)
    }
  }
  close(): void {
    this.node.port.postMessage({ end: true })
    this.node.port.onmessage = null
    // An open line keeps its processor on the audio thread for as long as the app runs.
    this.node.port.close()
    this.node.disconnect()
    this.playing.clear()
  }
}
