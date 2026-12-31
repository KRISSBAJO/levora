import type { CSSProperties } from 'react'
import './loader.css'

/** The heights of the bars in Levora's mark. */
const BARS = [4, 16, 26, 12, 18, 4]

/**
 * Levora getting ready: the mark plays a slow bar of music over its own
 * reflection. Only transforms move, so it keeps time while a page is built.
 */
export function Loader({ what, fill = false }: {
  /** What is on its way, such as "Rehearse". */
  what: string
  /** Lies over the box it is in, rather than taking the page. */
  fill?: boolean
}) {
  return <div className="loader" data-fill={fill} role="status" aria-label={`Opening ${what}`}>
    <div className="loader-mark" aria-hidden="true">
      {BARS.map((h, i) => <i key={i} style={{ '--h': h, '--i': i } as CSSProperties} />)}
    </div>
    <span aria-hidden="true">{what}</span>
  </div>
}
