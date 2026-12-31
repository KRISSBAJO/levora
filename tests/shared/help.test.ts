import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CATEGORIES, GUIDES, TUTORIALS, guideText, searchGuides } from '@shared/help/content'
import { userGuideMarkdown } from '@shared/help/markdown'

const ROUTES = ['home', 'studio', 'live-stage', 'singer', 'words', 'studios', 'drum-studio', 'keys-studio', 'guitar-studio', 'sax-studio', 'trumpet-studio', 'groove-library', 'marketplace', 'pattern-editor', 'setlists', 'mixer', 'musicians', 'team-screens', 'ai-assistant', 'ai-studio', 'beat-band', 'my-library', 'settings']
const GUIDE_FILE = join(__dirname, '../../docs/USER_GUIDE.md')

describe('Help content', () => {
  it('has unique ids, a known category and real screens', () => {
    const ids = GUIDES.map((g) => g.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const g of GUIDES) {
      expect(CATEGORIES.map((c) => c.id)).toContain(g.category)
      if (g.screen) expect(ROUTES).toContain(g.screen)
      expect(g.sections.length).toBeGreaterThan(0)
    }
    for (const t of TUTORIALS) {
      expect(new Set(t.steps.map((s) => s.id)).size).toBe(t.steps.length)
      for (const s of t.steps) if (s.screen) expect(ROUTES).toContain(s.screen)
    }
  })

  it('lists the same shortcuts the Live Stage uses', () => {
    const stage = readFileSync(join(__dirname, '../../src/renderer/src/live/LiveStage.tsx'), 'utf8')
    for (const key of ["' '", "e.key === 'Escape'", "'s'", 'c:', 'w:', 'p:', 'f:', 'b:', 'e:', 'r:', 'ArrowUp', 'ArrowDown', "'t'", "'l'", "'m'", "'k'", "'['", "'F11'"]) {
      expect(stage).toContain(key)
    }
    const text = guideText(GUIDES.find((g) => g.id === 'live-stage')!)
    for (const k of ['space', 'esc', 'f1', 'ctrl+b', '[ / ]', 'm or f11']) expect(text).toContain(k)
  })

  it('finds guides by any word in them', () => {
    expect(searchGuides('backup')[0].id).toBe('backup')
    expect(searchGuides('crackles').map((g) => g.id)).toEqual(['troubleshooting'])
    expect(searchGuides('pedal').map((g) => g.id)).toContain('mixer')
    expect(searchGuides('nothing-like-this')).toEqual([])
    expect(searchGuides('  ')).toHaveLength(GUIDES.length)
  })

  it('keeps docs/USER_GUIDE.md in step with the Help screen (npm run docs)', () => {
    const md = userGuideMarkdown()
    if (process.env.UPDATE_DOCS) writeFileSync(GUIDE_FILE, md)
    expect(existsSync(GUIDE_FILE)).toBe(true)
    expect(readFileSync(GUIDE_FILE, 'utf8').replace(/\r\n/g, '\n')).toBe(md)
    for (const g of GUIDES) expect(md).toContain(`## ${g.title}`)
  })
})
