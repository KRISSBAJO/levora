/**
 * Level 3, worship-leader cues: what the leader says, and what the drummer
 * does. Leaders say these to the congregation as much as to the band, so a
 * cue is matched as a phrase inside whatever was said, allowing for small
 * recognition errors. Stop and Panic are never voice commands: a misheard
 * word must never silence the music.
 */
import type { AiAction } from './director'

export interface VoiceCue {
  id: string
  /** The roadmap's spoken instruction, shown to the operator. */
  example: string
  /** Phrases that mean the same (lower case, plain words). */
  phrases: string[]
  action: AiAction
  /** What the drummer does, for the operator. */
  response: string
}

export const VOICE_CUES: VoiceCue[] = [
  {
    id: 'repeat',
    example: 'One more time',
    phrases: ['one more time', 'once more', 'again again', 'sing it again', 'lets sing it again', 'one more'],
    action: { kind: 'repeat' },
    response: 'Repeat section'
  },
  {
    id: 'higher',
    example: 'Take it higher',
    phrases: ['take it higher', 'take it up', 'go higher', 'lift it up', 'lift it', 'come on louder', 'turn it up'],
    action: { kind: 'build' },
    response: 'Increase intensity'
  },
  {
    id: 'down',
    example: 'Bring it down',
    phrases: ['bring it down', 'take it down', 'bring it low', 'softly now', 'calm it down'],
    action: { kind: 'bring-down' },
    response: 'Reduce intensity'
  },
  {
    id: 'clap',
    example: 'Everybody clap',
    phrases: ['everybody clap', 'clap your hands', 'lets clap', 'give him a clap', 'everybody dance', 'lets dance'],
    action: { kind: 'feel', feel: 'praise' },
    response: 'Switch to praise rhythm'
  },
  {
    id: 'worship',
    example: "Let's worship",
    phrases: ['lets worship', 'let us worship', 'worship him', 'lets go into worship'],
    action: { kind: 'feel', feel: 'worship' },
    response: 'Transition to worship'
  },
  {
    id: 'hold',
    example: 'Hold it',
    phrases: ['hold it', 'hold on', 'hold it there'],
    action: { kind: 'event', event: 'break' },
    response: 'Musical break'
  },
  {
    id: 'finish',
    example: "Let's finish",
    phrases: ['lets finish', 'let us finish', 'lets end it', 'lets bring it to an end', 'take us home'],
    action: { kind: 'event', event: 'ending' },
    response: 'Trigger ending'
  }
]

export interface CueMatch {
  cue: VoiceCue
  /** The words heard that matched. */
  heard: string
  /** 0–1: match quality times the recognizer's own confidence. */
  confidence: number
}

/** Lower case, no punctuation or apostrophes ("Let's" → "lets"). */
export function normalizeSpeech(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

/** How alike two words are, 0–1 ("higher" / "hire" is close; "it" / "at" is not good enough for short words). */
function wordScore(a: string, b: string): number {
  const d = editDistance(a, b)
  const len = Math.max(a.length, b.length)
  if (len <= 2) return d === 0 ? 1 : 0
  return Math.max(0, 1 - d / len)
}

/** Best alignment of `phrase` anywhere in `words`, 0–1. */
function phraseScore(words: string[], phrase: string[]): { score: number; at: number } {
  let best = { score: 0, at: -1 }
  for (let start = 0; start + phrase.length <= words.length; start++) {
    let s = 0
    for (let k = 0; k < phrase.length; k++) s += wordScore(words[start + k], phrase[k])
    const score = s / phrase.length
    if (score > best.score) best = { score, at: start }
  }
  return best
}

/**
 * The cue in what was heard, or null. `recognizerConfidence` is the speech
 * engine's own 0–1 confidence for the words.
 */
export function matchCue(text: string, recognizerConfidence = 1, cues: VoiceCue[] = VOICE_CUES): CueMatch | null {
  const words = normalizeSpeech(text)
  if (!words.length) return null
  let best: CueMatch | null = null
  for (const cue of cues) {
    for (const p of cue.phrases) {
      const phrase = normalizeSpeech(p)
      const { score, at } = phraseScore(words, phrase)
      // Longer phrases are less likely to match by accident.
      const weight = score * (phrase.length >= 3 ? 1 : phrase.length === 2 ? 0.92 : 0.8)
      if (score >= 0.75 && (!best || weight * recognizerConfidence > best.confidence)) {
        best = { cue, heard: words.slice(at, at + phrase.length).join(' '), confidence: Math.round(weight * recognizerConfidence * 100) / 100 }
      }
    }
  }
  return best
}
