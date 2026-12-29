/** Pictures for the synth sounds, drawn from their own kind of wave. */
import type { CSSProperties } from 'react'
import type { SynthId } from '@shared/band/synthPatches'

const T = 2 * Math.PI
const saw = (x: number): number => 2 * (x - Math.floor(x)) - 1
type Look = { from: string; to: string; line: string; wave(x: number, strand: number): number }
const LOOKS: Record<SynthId, Look> = {
  ballad: { from: '#5a1f3c', to: '#12070f', line: '#ffb27a', wave: (x, s) => Math.sin(T * 1.5 * x + s * 0.25) * Math.exp(-x * 1.5) + 0.16 * Math.sin(T * 14 * x) * Math.exp(-x * 5) },
  bright: { from: '#7a4a10', to: '#170c04', line: '#ffe08a', wave: (x, s) => Math.sin(T * 2 * x + 1.6 * Math.sin(T * 2 * x) + s * 0.22) * (1 - x * 0.55) },
  crystal: { from: '#1c4a78', to: '#050d1c', line: '#bfe8ff', wave: (x, s) => Math.sin(T * 3 * x + 2 * Math.sin(T * 10.5 * x) + s * 0.12) * Math.exp(-x * 1.7) },
  air: { from: '#2b5f66', to: '#06141a', line: '#b8fff0', wave: (x, s) => Math.sin(T * x + s * 0.34) * (0.45 + 0.35 * Math.sin(Math.PI * x)) },
  analog: { from: '#6b2a12', to: '#140705', line: '#ff9d5c', wave: (x, s) => 0.72 * (Math.sin(T * 1.5 * x + s * 0.3) - 0.5 * Math.sin(T * 3 * x + s * 0.5) + 0.25 * Math.sin(T * 4.5 * x)) },
  fanfare: { from: '#8a5a0c', to: '#1a0f03', line: '#ffd25e', wave: (x, s) => 0.8 * saw(x * 3 + s * 0.035) * Math.min(1, 0.25 + x * 1.6) },
  velvet: { from: '#4b2478', to: '#0d0618', line: '#e0b5ff', wave: (x, s) => 0.6 * (Math.sin(T * 2 * x + s * 0.32) + 0.4 * Math.sin(T * 5 * x + s * 0.7)) },
  glide: { from: '#7c1f2c', to: '#180509', line: '#ff8f8f', wave: (x, s) => 0.8 * Math.sin(T * (1 + 3.2 * x * x) * x + s * 0.2) },
  pulse: { from: '#23407c', to: '#060a17', line: '#8fb6ff', wave: (x, s) => 0.72 * (Math.tanh(9 * Math.sin(T * 2.5 * x + s * 0.06)) - 0.25 * s * 0.1) }
}

/** The color a synth sound is drawn in. */
export const synthInk = (id: SynthId): string => LOOKS[id].line

export function synthArt(id: SynthId): CSSProperties {
  const { from, to, line, wave } = LOOKS[id]
  const path = (strand: number): string => Array.from({ length: 121 }, (_, i) => `${i ? 'L' : 'M'}${i * 2} ${(86 - 46 * wave(i / 120, strand)).toFixed(1)}`).join('')
  const strands = [5, 4, 3, 2, 1].map((s) => `<path d="${path(s)}" stroke-width="1.3" opacity="${(0.62 - s * 0.1).toFixed(2)}"/>`).join('')
  const main = path(0)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice"><radialGradient id="g" cx=".5" cy=".42" r=".8"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></radialGradient><rect width="240" height="180" fill="url(#g)"/><g fill="none" stroke="${line}" stroke-linejoin="round">${strands}<path d="${main}" stroke-width="13" opacity=".12"/><path d="${main}" stroke-width="7" opacity=".2"/><path d="${main}" stroke="#fff" stroke-width="2.4"/></g></svg>`
  return { backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
}
