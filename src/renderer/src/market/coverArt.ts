import type { CSSProperties } from 'react'
import { COVERS } from '@shared/packs/pack'
import art from '../assets/covers.webp'

/** A cover from our own displays and photographs, four across. */
export const coverArt = (n: number): CSSProperties => {
  const i = ((n % COVERS) + COVERS) % COVERS
  return { backgroundImage: `url(${art})`, backgroundSize: '400% 400%', backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%` }
}
export const COVER_NAMES = ['Fire', 'Starlit piano', 'Organ', 'Harvest', 'Drum', 'Christmas', 'Sunrise', 'Water', 'Drum room', 'Gold', 'Candles', 'Shekere', 'Rose window', 'Northern lights', 'Velvet', 'Prism']
