import type { CSSProperties } from 'react'
import { GENRE_IDS, type GenreId } from '@shared/groove'
import art from '../assets/styles.webp'

/** The picture for each style, in the order of GENRES, then all grooves and the church's own. */
export function styleArt(style: GenreId | 'all' | 'mine'): CSSProperties {
  const i = style === 'all' ? 12 : style === 'mine' ? 13 : GENRE_IDS.indexOf(style)
  return { backgroundImage: `url(${art})`, backgroundSize: '400% 400%', backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%` }
}
