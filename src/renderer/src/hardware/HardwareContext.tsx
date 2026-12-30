import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  MidiMatcher,
  actionFor,
  applyCurve,
  describeTrigger,
  isPadNote,
  padFor,
  parseMidi,
  type HardwareAction,
  type MidiEvent,
  type PadSpot,
  type Trigger
} from '@shared/hardware'
import type { InstrumentId } from '@shared/kit'
import { wordsDesk } from '../words/wordsDesk'
import { usePerformance } from '../audio/PerformanceContext'
import { useLibrary } from '../setlist/LibraryContext'
import { ClockOut } from './clockOut'
import { useSettings } from '../settings/SettingsContext'

export type MidiStatus = 'off' | 'unsupported' | 'starting' | 'ready' | 'denied'

export interface MidiDevice {
  id: string
  name: string
  connected: boolean
}

export interface Activity {
  device: string
  text: string
  at: number
}

export type PadListener = (pad: PadSpot, drum: InstrumentId | null, velocity: number) => void

interface HardwareValue {
  status: MidiStatus
  devices: MidiDevice[]
  /** Where Levora can send its tempo. */
  outputs: MidiDevice[]
  /** The last message any device sent (for the activity light). */
  activity: Activity | null
  /** While set, the next control pressed (MIDI or key) is captured instead of acting. */
  learning: string | null
  learn(id: string): Promise<Trigger | null>
  cancelLearn(): void
  perform(action: HardwareAction): void
  /**
   * Sends notes, pedals, wheels, faders and knobs to a page being played, in place of the
   * drums. Mapped controls still act, and drum pads that can be told apart from
   * the keys still play the drums. Returns a function that ends it.
   */
  playNotes(listener: (e: MidiEvent, velocity: number) => void): () => void
  /** Hears every pad hit, with the drum it played. Returns a function that ends it. */
  onPad(listener: PadListener): () => void
  /** For the stage's key handler: true if a key mapping handled the key. */
  handleKey(e: KeyboardEvent): boolean
}

const Ctx = createContext<HardwareValue | null>(null)

/** Keys never captured by Learn: they would make the stage unusable. */
const RESERVED_KEYS = new Set(['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta', 'F11', 'CapsLock'])

/**
 * MIDI keyboards, drum pads and foot pedals, and key mappings (USB page-turner
 * pedals type keys). Panic and Stop act at once, like the on-screen buttons;
 * everything else goes through the stage, so the lock still protects it.
 */
export function HardwareProvider({ children }: { children: ReactNode }) {
  const perf = usePerformance()
  const lib = useLibrary()
  const { settings, update } = useSettings()
  const hw = settings?.hardware
  const [status, setStatus] = useState<MidiStatus>('off')
  const [devices, setDevices] = useState<MidiDevice[]>([])
  const [outputs, setOutputs] = useState<MidiDevice[]>([])
  const midi = useRef<MIDIAccess | null>(null)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [learning, setLearning] = useState<string | null>(null)
  const learnResolve = useRef<((t: Trigger | null) => void) | null>(null)
  const matcher = useRef(new MidiMatcher())
  const padListeners = useRef(new Set<PadListener>())
  const player = useRef<((e: MidiEvent, velocity: number) => void) | null>(null)

  // Everything a message handler needs, read at the moment the message arrives.
  const live = useRef({ perf, lib, settings, update })
  live.current = { perf, lib, settings, update }

  const perform = useCallback((action: HardwareAction) => {
    if (wordsDesk.take(action)) return
    const { perf, lib, settings, update } = live.current
    if (!perf) return
    const c = perf.controller
    const state = c.getSnapshot()
    const stopped = state.transport === 'stopped' && !state.locked
    const step = (d: number): void => {
      const to = lib.stageIndex + d
      if (stopped && lib.stageSetlist && to >= 0 && to < lib.stageSlots.length) lib.setStage(lib.stageSetlist.id, to)
    }
    switch (action) {
      case 'play':
        return c.dispatch({ type: 'play' })
      case 'stop':
        return c.dispatch({ type: 'stop' })
      case 'panic':
        return c.dispatch({ type: 'panic' })
      case 'count-in':
        return c.dispatch({ type: 'count-in' })
      case 'worship':
      case 'praise':
        return c.dispatch({ type: 'feel', feel: action })
      case 'fill':
      case 'break':
      case 'ending':
        return c.dispatch({ type: 'event', event: action })
      case 'repeat':
        return c.dispatch({ type: 'repeat' })
      case 'again':
      case 'verse':
      case 'chorus':
      case 'bridge':
      case 'tag':
        return c.dispatch({ type: 'call', name: action })
      case 'build':
        return c.dispatch({ type: 'build' })
      case 'bring-down':
        return c.dispatch({ type: 'bring-down' })
      case 'pad':
        return c.dispatch({ type: 'pad' })
      case 'tap':
        return c.dispatch({ type: 'tap', at: performance.now() })
      case 'next-song':
        return step(1)
      case 'previous-song':
        return step(-1)
      case 'metronome':
        if (!state.locked && settings) void update({ metronome: !settings.metronome })
    }
  }, [])

  const finishLearn = useCallback((t: Trigger | null) => {
    const resolve = learnResolve.current
    learnResolve.current = null
    setLearning(null)
    resolve?.(t)
  }, [])

  const onMessage = useCallback(
    (device: string, data: ArrayLike<number>) => {
      const e: MidiEvent | null = parseMidi(data)
      if (!e) return
      const fired = matcher.current.fire(e, device)
      if (e.type !== 'noteoff') {
        setActivity({ device, text: fired ? describeTrigger(fired) : e.type === 'cc' ? `CC ${e.number} = ${e.value}` : '', at: Date.now() })
      }
      if (learnResolve.current) {
        if (fired) finishLearn(fired)
        return
      }
      const h = live.current.settings?.hardware
      if (!h) return
      const action = fired ? actionFor(h.mappings, fired) : null
      if (action) return perform(action)
      if (player.current && !isPadNote(h, e)) {
        return player.current(e, applyCurve(e.value, h.velocityCurve))
      }
      const pad = padFor(h, e)
      const engine = live.current.perf?.engine
      const velocity = applyCurve(e.value, h.velocityCurve)
      if (pad && engine) engine.trigger(pad, engine.now() + 0.002, { velocity, bus: 'drums' })
      if (e.type === 'noteon') for (const l of padListeners.current) l({ channel: e.channel, number: e.number }, pad, velocity)
    },
    [finishLearn, perform]
  )

  // Connect to MIDI when it is turned on; follow devices being plugged in and out.
  useEffect(() => {
    if (!hw?.midiEnabled) {
      setStatus('off')
      setDevices([])
      setOutputs([])
      return
    }
    const nav = navigator as Navigator & { requestMIDIAccess?: Navigator['requestMIDIAccess'] }
    if (typeof nav.requestMIDIAccess !== 'function') {
      setStatus('unsupported')
      return
    }
    let access: MIDIAccess | null = null
    let alive = true
    const attach = (): void => {
      if (!access) return
      const list: MidiDevice[] = []
      for (const input of access.inputs.values()) {
        const name = input.name || 'MIDI device'
        input.onmidimessage = (ev) => ev.data && onMessage(name, ev.data)
        list.push({ id: input.id, name, connected: input.state !== 'disconnected' })
      }
      setDevices(list)
      // Windows' built-in synthesizer has no use for a tempo.
      setOutputs([...access.outputs.values()].filter((o) => !/wavetable synth/i.test(o.name ?? '')).map((o) => ({ id: o.id, name: o.name || 'MIDI device', connected: o.state !== 'disconnected' })))
    }
    setStatus('starting')
    nav.requestMIDIAccess({ sysex: false }).then(
      (a) => {
        if (!alive) return
        access = a
        midi.current = a
        a.onstatechange = attach
        attach()
        setStatus('ready')
        // Pads should sound on the first hit: have the audio device ready.
        void live.current.perf?.engine.ensureRunning(false)
      },
      () => alive && setStatus('denied')
    )
    return () => {
      alive = false
      midi.current = null
      if (access) {
        access.onstatechange = null
        for (const input of access.inputs.values()) input.onmidimessage = null
      }
    }
  }, [hw?.midiEnabled, onMessage])

  // Levora's tempo for other music software. Read by name each time, so a cable put back in just works.
  const clockTo = hw?.midiEnabled ? hw.clockTo.join('\n') : ''
  useEffect(() => {
    if (!perf || !clockTo) return
    const names = clockTo.split('\n')
    const clock = new ClockOut(
      (byte, at) => {
        for (const o of midi.current?.outputs.values() ?? []) {
          if (!names.includes(o.name || 'MIDI device') || o.state === 'disconnected') continue
          try {
            o.send([byte], at)
          } catch {
            /* being unplugged: the band plays on */
          }
        }
      },
      (time) => perf.engine.heardAt(time)
    )
    const off = perf.controller.onClock((b) => clock.beat(b))
    return () => {
      off()
      clock.stop()
    }
  }, [perf, clockTo])

  const learn = useCallback(
    (id: string) => {
      learnResolve.current?.(null)
      setLearning(id)
      return new Promise<Trigger | null>((resolve) => {
        learnResolve.current = resolve
      })
    },
    []
  )

  // While learning, a key press is captured too (USB pedals that type keys).
  useEffect(() => {
    if (!learning) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') return finishLearn(null)
      if (RESERVED_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      e.stopPropagation()
      finishLearn({ source: 'key', key: e.key })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [learning, finishLearn])

  const handleKey = useCallback(
    (e: KeyboardEvent): boolean => {
      const h = live.current.settings?.hardware
      if (!h || learnResolve.current || e.repeat) return false
      const action = actionFor(h.mappings, { source: 'key', key: e.key })
      if (!action) return false
      e.preventDefault()
      perform(action)
      return true
    },
    [perform]
  )

  const playNotes = useCallback((listener: (e: MidiEvent, velocity: number) => void) => {
    player.current = listener
    return () => {
      if (player.current === listener) player.current = null
    }
  }, [])

  const onPad = useCallback((listener: PadListener) => {
    padListeners.current.add(listener)
    return () => void padListeners.current.delete(listener)
  }, [])

  const value = useMemo<HardwareValue>(
    () => ({ status, devices, outputs, activity, learning, learn, cancelLearn: () => finishLearn(null), perform, handleKey, playNotes, onPad }),
    [status, devices, outputs, activity, learning, learn, finishLearn, perform, handleKey, playNotes, onPad]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useHardware(): HardwareValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useHardware needs HardwareProvider')
  return v
}
