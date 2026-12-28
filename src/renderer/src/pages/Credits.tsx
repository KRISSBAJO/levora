import { useEffect, useRef } from 'react'
import { mountCredits } from '../../../../website/credits.js'
import '../../../../website/credits.css'

export function Credits() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { mountCredits(root.current!) }, [])
  return <section className="credits-list"><h1>Credits &amp; licenses</h1><div ref={root}/></section>
}
