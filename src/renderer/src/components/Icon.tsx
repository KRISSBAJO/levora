/** Levora's own line icons (24px grid, 1.75 stroke). No icon font: works offline. */
const PATHS = {
  home: 'M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  stage: 'M3 20h18M5 20V9l7-5 7 5v11M9.5 20v-5.5h5V20M12 9.5v.01',
  keys: 'M3 5h18v14H3zM9 13v6M15 13v6M7.500 5v8h3V5M13.500 5v8h3V5',
  guitar: 'M13.500 10.500 20 4M18.500 2.500l3 3M14 10c1.500 1.500.8 3-.5 3.800-1 .7-.5 2-1.200 3.400C11 19.800 7.500 21 5 19s-1.500-6.200 1-7.500c1.400-.7 2.800-.1 3.500-1.200C10.500 9 12.500 8.500 14 10zM9 16.500a1.300 1.300 0 1 0 0-2.600 1.300 1.300 0 0 0 0 2.600z',
  trumpet: 'M3 7.500v7M3 11c2.500 0 3.500 1 6 1h12M21 10.500v3M8 12v2.500a2.500 2.500 0 0 0 2.500 2.500h5a2.500 2.500 0 0 0 0-5M10 12V8.500M12.500 12V8.500M15 12V8.500M9.300 8h1.400M11.800 8h1.400M14.300 8h1.400',
  sax: 'M4.500 3H8l2 2.500v10a4.500 4.500 0 0 0 9 0V10M16.500 10h6M10 8.500h3.500M10 12h3.500M10 15.500h2.500',
  drum: 'M4 8c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8M8 10.6v8M16 10.6v8',
  library: 'M5 4h3v16H5zM10.5 4h3v16h-3zM16 5.2l2.9-.8 3.1 15.2-2.9.8z',
  grid: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  sliders: 'M6 4v6M6 14v6M12 4v2M12 10v10M18 4v10M18 18v2M4 12h4M10 8h4M16 16h4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.5 3.5 5.2',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  store: 'M4 9h16l-1-4H5zM5 9v11h14V9M9.5 20v-6h5v6M4 9c0 1.5 1.2 2.5 2.7 2.5S9.3 10.5 9.3 9M9.3 9c0 1.5 1.2 2.5 2.7 2.5s2.7-1 2.7-2.5M14.7 9c0 1.5 1.2 2.5 2.7 2.5S20 10.5 20 9',
  folder: 'M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  chevron: 'M15 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  alert: 'M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.01',
  wifiOff: 'M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.2-2.4M19 13a10 10 0 0 0-2.4-1.6M2 9.5a15 15 0 0 1 4.3-2.7M22 9.5A15 15 0 0 0 10.6 5.6M12 20h.01',
  play: 'M7 4.5v15l12.5-7.5z',
  stop: 'M6 6h12v12H6z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6',
  metronome: 'M9 3h6l4 18H5zM12 17l5-11M8 17h8',
  fill: 'M4 18l4-6 3 3 4-7 5 10M4 6h3M10 4h3',
  repeat: 'M17 2.5 20.5 6 17 9.5M3.5 11V9.5A3.5 3.5 0 0 1 7 6h13.5M7 21.5 3.5 18 7 14.5M20.5 13v1.5a3.5 3.5 0 0 1-3.5 3.5H3.5',
  pause: 'M8 5v14M16 5v14',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  unlock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  collapse: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  octagon: 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3zM12 7.5v5.5M12 16.3v.01',
  hands: 'M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7L4 14.5a1.6 1.6 0 0 1 2.6-1.8L7 13.5',
  wave: 'M2 12h2l2-5 3 10 3-14 3 12 2-6 2 3h3',
  tablet: 'M5 3.500h14v17H5zM11 17.500h2',
  phone: 'M7.500 2.500h9v19h-9zM11 18.500h2',
  message: 'M4 5h16v11h-9l-4.500 4v-4H4z',
  minus: 'M5 12h14',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.5v.01'
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export function LevoraMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="text-accent" aria-hidden="true">
      <path d="M2 14v4 M7.6 8v16 M13.2 3v26 M18.8 10v12 M24.4 7v18 M30 14v4"
        stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  )
}
