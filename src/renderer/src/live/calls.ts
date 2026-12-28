/**
 * Following the leader: what "Chorus again", "Bridge" and "Tag" mean in the
 * song on the stage. Pure, and shared by the stage, pedals, phones and lyrics.
 */

/** Which kind of section a name is: "Chorus 2", "Final chorus" and "Chorus 1/2" are all "chorus". */
export const familyOf = (name: string): string =>
  name.trim().toLowerCase().replace(/[-_\s]+/g, ' ').replace(/^(final|last) /, '').replace(/([a-z])(\d)/, '$1 $2').replace(/( \d+(\/\d+)?)+$/, '')

/** Other words for what a pedal or phone calls by one name. */
const ALSO: Record<string, RegExp> = { chorus: /^(chorus|refrain|hook)$/, verse: /^(verse|stanza)$/ }
const answers = (family: string, call: string): boolean => (ALSO[call] ? ALSO[call].test(family) : family === call)

const BOOKENDS = /^(intro|introduction|outro|ending|end)$/

export interface CallName {
  id: string
  /** As the song writes it, without its number. */
  label: string
}

/** Section names that are also buttons on the stage. */
const BUTTONS = /^(build|break|fill|repeat|worship|praise|pad)$/

/** What a leader can call in this song, in the order the song brings them. */
export function callNames(sections: { name: string }[]): CallName[] {
  const seen = new Map<string, CallName>()
  for (const { name } of sections) {
    const id = familyOf(name)
    if (id && id !== 'tag' && !BOOKENDS.test(id) && !seen.has(id)) seen.set(id, { id, label: id[0].toUpperCase() + id.slice(1) + (BUTTONS.test(id) ? ' section' : '') })
  }
  // Any song can be tagged: its last line, once more.
  return [...seen.values(), { id: 'tag', label: 'Tag' }]
}

/**
 * The section a call means: this one again if it is one; otherwise the next
 * one coming; otherwise the last one sung, so the song goes on from there.
 */
export function findCall(sections: { name: string }[], at: number, call: string): number | null {
  const is = (i: number): boolean => !!sections[i] && answers(familyOf(sections[i].name), call)
  if (is(at)) return at
  for (let i = at + 1; i < sections.length; i++) if (is(i)) return i
  for (let i = at - 1; i >= 0; i--) if (is(i)) return i
  return null
}

/** Where a tag starts: the last line of a section, four bars or all of a shorter one. */
export const tagBar = (bars: number): number => Math.max(1, bars - 3)
