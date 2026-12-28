import type { CSSProperties } from 'react'
import skies from '../assets/sounds.webp'

const SKIES = 14

const pick = (id: string): number => {
  let h = 7
  for (const c of id) h = (Math.imul(h ^ c.charCodeAt(0), 16777619) ^ (h >>> 13)) >>> 0
  return h % SKIES
}
const sky = (i: number): CSSProperties => ({
  backgroundImage: `url(${skies})`, backgroundSize: '400% 400%', backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%`
})

/** The picture a song, service or template keeps wherever it is shown. */
export const cover = (id: string): CSSProperties => sky(pick(id))

/** The songs of one service in order: each keeps its picture, unless the one before it has the same. */
export function covers(ids: string[]): CSSProperties[] {
  let last = -1
  return ids.map((id) => {
    const own = pick(id)
    last = own === last ? (own + 5) % SKIES : own
    return sky(last)
  })
}

const day = (d: Date): string => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const todayISO = (now = new Date()): string => day(now)

/** "Today", "Tomorrow", "Sunday" this week, else the date. */
export function when(date: string, now = new Date()): string {
  if (!date) return ''
  const days = Math.round((Date.parse(date) - Date.parse(day(now))) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return new Date(`${date}T12:00`).toLocaleDateString(undefined, days > 1 && days < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' })
}

const VIEW = 'levora.setlists.view'
export type SetlistsView = { tab: 'services' | 'songs' | 'templates' | 'history'; setlist: string; song: string }
/** Tab and selection survive moving to the stage and back (this session only). */
export function readView(): SetlistsView {
  try {
    const v = JSON.parse(sessionStorage.getItem(VIEW) ?? '{}')
    return { tab: ['services', 'songs', 'templates', 'history'].includes(v.tab) ? v.tab : 'services', setlist: String(v.setlist ?? ''), song: String(v.song ?? '') }
  } catch {
    return { tab: 'services', setlist: '', song: '' }
  }
}
export const writeView = (v: SetlistsView): void => sessionStorage.setItem(VIEW, JSON.stringify(v))
