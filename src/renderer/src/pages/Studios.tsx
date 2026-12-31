import type { CSSProperties } from 'react'
import { NAV_ITEMS, type RouteId } from '../navigation'
import drums from '../assets/drums.webp'
import keys from '../assets/keys.webp'
import guitar from '../assets/guitar.webp'
import sax from '../assets/sax.webp'
import trumpet from '../assets/trumpet.webp'
import { styleArt } from '../groove/styleArt'
import './studios.css'

const STUDIOS: { id: RouteId; line: string; art: CSSProperties }[] = [
  { id: 'drum-studio', line: 'Play and shape the kit', art: { backgroundImage: `url(${drums})` } },
  { id: 'keys-studio', line: 'Grand, organ and synth', art: { backgroundImage: `url(${keys})` } },
  { id: 'guitar-studio', line: 'Electric, acoustic and nylon', art: { backgroundImage: `url(${guitar})` } },
  { id: 'sax-studio', line: 'Alto, tenor and soprano', art: { backgroundImage: `url(${sax})`, backgroundPosition: '6% 50%' } },
  { id: 'trumpet-studio', line: 'Open, straight and harmon mute', art: { backgroundImage: `url(${trumpet})` } },
  { id: 'ai-studio', line: 'Make backing music', art: { ...styleArt('all'), backgroundPosition: '66.67% 66.67%' } }
]

/** Every instrument in one place: pick a picture and play. */
export function Studios({ onNavigate }: { onNavigate(id: RouteId): void }) {
  return (
    <div className="studios">
      <h1>Studios</h1>
      <nav aria-label="Studios">
        {STUDIOS.map(({ id, line, art }) => {
          const { label } = NAV_ITEMS.find((n) => n.id === id)!
          return (
            <button key={id} type="button" aria-label={label} onClick={() => onNavigate(id)}>
              <i style={art} /><span><strong>{label}</strong><small>{line}</small></span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
