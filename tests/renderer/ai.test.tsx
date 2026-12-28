import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { PerformanceController, type PerformanceOutput } from '../../src/renderer/src/audio/performance'
import { SmartHumanizer } from '../../src/renderer/src/audio/humanize'
import type { Hit } from '../../src/renderer/src/audio/grooveEngine'
import type { TickSource } from '../../src/renderer/src/audio/timer'
import { runAiAction } from '../../src/renderer/src/ai/AiContext'
import { DEFAULT_SETTINGS } from '@shared/types'

const ticks = (): TickSource => ({ start() {}, stop() {} })
const output = (): PerformanceOutput => ({
  now: () => 0,
  outputLatency: 0,
  ensureRunning: async () => {},
  idle() {},
  trigger() {},
  stopAll() {},
  panic() {},
  onReset: () => () => {}
})
function rng(seed: number): () => number {
  let s = seed
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff
}

describe('musical humanization', () => {
  const hits: Hit[] = [
    { sound: 'kick', at: 0, velocity: 0.9, bus: 'drums' },
    { sound: 'snare', at: 0, velocity: 0.9, bus: 'drums' },
    { sound: 'hatClosed', at: 0, velocity: 0.7, bus: 'drums' },
    { sound: 'hatClosed', at: 0.5, velocity: 0.7, bus: 'drums' },
    { sound: 'clickAccent', at: 0, velocity: 1, bus: 'click' }
  ]
  const average = (feel: 'worship' | 'praise', sound: string, at = 0): { shift: number; velocity: number } => {
    const h = new SmartHumanizer(rng(4))
    let shift = 0
    let velocity = 0
    for (let i = 0; i < 400; i++) {
      const out = h.apply(hits, { feel, intensity: 2, beatIndex: 1, beatsPerBar: 4 }).find((x) => x.sound === sound && x.at === at)!
      shift += out.shift ?? 0
      velocity += out.velocity
    }
    return { shift: shift / 400, velocity: velocity / 400 }
  }

  it('lays the backbeat back in worship, keeps the kick on the grid, and leaves the click alone', () => {
    expect(average('worship', 'snare').shift).toBeGreaterThan(average('praise', 'snare').shift + 0.003)
    expect(Math.abs(average('worship', 'kick').shift)).toBeLessThan(0.002)
    expect(average('praise', 'hatClosed').shift).toBeLessThan(0)
    const out = new SmartHumanizer(rng(1)).apply(hits, { feel: 'worship', intensity: 3, beatIndex: 0, beatsPerBar: 4 })
    expect(out.find((x) => x.bus === 'click')).toEqual(hits[4])
  })

  it('plays the hi-hat strong on the beat and softer between', () => {
    expect(average('worship', 'hatClosed', 0).velocity).toBeGreaterThan(average('worship', 'hatClosed', 0.5).velocity + 0.1)
  })
})

describe('AI changes on the stage', () => {
  it('are marked as the AI, follow the stage rules, and never toggle by accident', () => {
    const c = new PerformanceController(output(), { bpm: 72, timeSignature: '4/4' }, ticks())
    const seen: string[] = []
    c.onAction((a, by) => seen.push(`${by}:${a.type}`))
    c.dispatch({ type: 'play' })
    runAiAction(c, { kind: 'event', event: 'fill' })
    runAiAction(c, { kind: 'event', event: 'fill' }) // a second Fill press would make a long fill
    expect(c.getState().queuedEvent).toBe('fill')
    runAiAction(c, { kind: 'repeat' })
    runAiAction(c, { kind: 'repeat' }) // already holding: stays on
    expect(c.getState().repeat).toBe(true)
    runAiAction(c, { kind: 'release-repeat' })
    expect(c.getState().repeat).toBe(false)
    runAiAction(c, { kind: 'feel', feel: 'praise' })
    runAiAction(c, { kind: 'feel', feel: 'praise' })
    expect(c.getState().nextFeel).toBe('praise')
    expect(seen).toEqual(['operator:play', 'ai:event', 'ai:repeat', 'ai:repeat', 'ai:feel'])
    // The lock holds against the AI as it does against everyone.
    c.dispatch({ type: 'lock', locked: true })
    runAiAction(c, { kind: 'build' })
    runAiAction(c, { kind: 'tempo', bpm: 90 })
    expect(c.getState()).toMatchObject({ targetIntensity: 2, bpm: 72 })
  })
})

describe('AI Assistant screen', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  const renderAt = (hash: string, ai: Partial<typeof DEFAULT_SETTINGS.ai> = {}): void => {
    window.localStorage.setItem('levora.settings', JSON.stringify({ ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, ...ai } }))
    window.location.hash = hash
    render(
      <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
        <PerformanceProvider>
          <App />
        </PerformanceProvider>
      </SettingsProvider>
    )
  }

  it('starts off, and a typed cue shows what the drummer would do', async () => {
    renderAt('#/ai-assistant')
    expect(await screen.findByRole('radio', { name: /^Off/ })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('tab', { name: 'Voice cues' }))
    expect(screen.getByText('“Take it higher”')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Phrase'), 'Church, take it higher!')
    await userEvent.click(screen.getByRole('button', { name: 'Try' }))
    expect(screen.getByText(/Heard “take it higher” → Build/)).toHaveTextContent('The AI is off, so nothing happened')
  })

  it('suggests on the stage in Suggest mode, and AI off clears it', async () => {
    renderAt('#/ai-assistant', { mode: 'suggest' })
    await userEvent.click(await screen.findByRole('tab', { name: 'Voice cues' }))
    await userEvent.type(screen.getByLabelText('Phrase'), "let's finish")
    await userEvent.click(screen.getByRole('button', { name: 'Try' }))
    expect(screen.getByText(/suggested on the stage/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Drummer' }))
    expect(within(screen.getByRole('region', { name: 'What the AI did' })).getByText('Ending')).toBeInTheDocument()

    window.location.hash = '#/live-stage'
    const strip = await screen.findByRole('region', { name: 'AI drummer' })
    expect(within(strip).getByText('Ending')).toBeInTheDocument()
    expect(within(strip).getByRole('button', { name: 'Do it' })).toBeInTheDocument()
    await userEvent.click(within(strip).getByRole('button', { name: 'AI off' }))
    expect(screen.queryByRole('region', { name: 'AI drummer' })).not.toBeInTheDocument()
  })

  it('turns the AI on from Voice cues, and a tapped cue is tried', async () => {
    renderAt('#/ai-assistant', { voice: true })
    await userEvent.click(await screen.findByRole('tab', { name: 'Voice cues' }))
    await userEvent.click(screen.getByRole('button', { name: 'Turn the AI on' }))
    expect(JSON.parse(window.localStorage.getItem('levora.settings')!).ai.mode).toBe('suggest')
    await userEvent.click(screen.getByRole('button', { name: /Bring it down/ }))
    expect(screen.getByText(/Heard “bring it down”/)).toHaveTextContent('suggested on the stage')
  })

  it('recommends grooves for the stage and shows a variation', async () => {
    renderAt('#/ai-assistant')
    await userEvent.click(await screen.findByRole('tab', { name: 'Grooves & fills' }))
    const list = await screen.findByRole('list', { name: 'Recommended grooves' })
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0)
    expect(within(list).getAllByRole('button', { name: /Use for Worship|On stage/ }).length).toBeGreaterThan(0)
    expect(within(list).getAllByRole('button', { name: /^Hear / })).toHaveLength(5)
    await userEvent.click(screen.getByRole('button', { name: 'Make a new idea' }))
    expect(screen.getByLabelText('Main A pattern')).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Idea' })).getByRole('radio', { name: 'New fill' }))
    expect(screen.getByLabelText('Fill pattern')).toBeInTheDocument()
  })
})
