import type { IconName } from './components/Icon'

export type RouteId =
  | 'account'
  | 'home'
  | 'studio'
  | 'live-stage'
  | 'words'
  | 'singer'
  | 'studios'
  | 'drum-studio'
  | 'keys-studio'
  | 'guitar-studio'
  | 'sax-studio'
  | 'trumpet-studio'
  | 'beat-band'
  | 'ai-studio'
  | 'groove-library'
  | 'pattern-editor'
  | 'setlists'
  | 'mixer'
  | 'musicians'
  | 'team-screens'
  | 'ai-assistant'
  | 'marketplace'
  | 'my-library'
  | 'settings'
  | 'help'
  | 'credits'

export interface NavItem {
  id: RouteId
  label: string
  icon: IconName
  purpose: string
  /** Roadmap phase that delivers this screen. */
  phase: number
  /** Planned capabilities, shown until the screen is built. */
  planned: string[]
  group: 'perform' | 'create' | 'band' | 'system'
  /** Reached from this page instead of from the menu, which stays lit on it. */
  inside?: RouteId
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: 'home', group: 'perform', phase: 1, purpose: 'Overview and quick access', planned: [] },
  {id:'account',label:'Account',icon:'lock',group:'system',phase:9,purpose:'Operator profiles and cloud sign-in',planned:[]},
  { id: 'studio', label: 'Rehearse', icon: 'wave', group: 'perform', phase: 8, purpose: 'Play with the whole band', planned: [] },
  {
    id: 'live-stage',
    label: 'Live Stage',
    icon: 'stage',
    group: 'perform',
    phase: 5,
    purpose: 'Run a whole worship session from one screen.',
    planned: [
      'Play, Stop, Count In and Panic',
      'Worship and Praise feels',
      'Fill, Repeat, Build, Bring Down, Break and Ending',
      'Tap tempo and visual beat counter',
      'Full-screen mode, keyboard shortcuts and performance lock'
    ]
  },
  { id: 'singer', label: 'Follow the Singer', icon: 'mic', group: 'perform', phase: 10, purpose: 'Sing, and the band finds the song, the key and the beat, and joins in.', planned: [] },
  { id: 'words', label: 'Words Only', icon: 'message', group: 'perform', phase: 9, purpose: 'Show the words while the church’s own band plays.', planned: [] },
  { id: 'studios', label: 'Studios', icon: 'keys', group: 'create', phase: 11, purpose: 'Drums, keys, guitar, saxophone, trumpet and AI: pick one and play.', planned: [] },
  { id:'ai-studio',inside:'studios',label:'AI Studio',icon:'spark',group:'create',phase:3,purpose:'Generate instrumental audio locally.',planned:[] },
  { id:'beat-band',label:'Beat & Band',icon:'spark',group:'create',phase:3,purpose:'Arrange instruments, analyze recordings and mix a live band.',planned:[] },
  {
    id: 'drum-studio',
    inside: 'studios',
    label: 'Drum Studio',
    icon: 'drum',
    group: 'create',
    phase: 3,
    purpose: 'Play and shape the virtual acoustic drum kit.',
    planned: [
      'Interactive kit: kick, snare, hi-hats, toms, cymbals and hand percussion',
      'WAV upload with drag-and-drop assignment',
      'Velocity layers and round-robin variations',
      'Hi-hat choke, cymbal decay and per-instrument tuning',
      'Custom kits with import and export'
    ]
  },
  { id: 'keys-studio', inside: 'studios', label: 'Keys Studio', icon: 'keys', group: 'create', phase: 11, purpose: 'Play piano, organ and strings by hand, or with one finger.', planned: [] },
  { id: 'guitar-studio', inside: 'studios', label: 'Guitar Studio', icon: 'guitar', group: 'create', phase: 11, purpose: 'Play electric, acoustic and nylon guitar, with pedals and strumming.', planned: [] },
  { id: 'sax-studio', inside: 'studios', label: 'Sax Studio', icon: 'sax', group: 'create', phase: 11, purpose: 'Play alto, tenor and soprano saxophone, or let Levora take a solo.', planned: [] },
  { id: 'trumpet-studio', inside: 'studios', label: 'Trumpet Studio', icon: 'trumpet', group: 'create', phase: 11, purpose: 'Play the trumpet, open or muted, or let Levora sound the fanfare.', planned: [] },
  {
    id: 'groove-library',
    label: 'Groove Library',
    icon: 'library',
    group: 'create',
    phase: 6,
    purpose: 'Browse worship, praise, African and international grooves.',
    planned: [
      'Contemporary worship, Nigerian praise, Yoruba and Igbo gospel',
      'Highlife, makossa, soukous, South African and Caribbean gospel',
      'Intros, variations, fills, breaks and endings per groove',
      'Soft, medium and high intensity levels'
    ]
  },
  {
    id: 'pattern-editor',
    label: 'Pattern Editor',
    icon: 'grid',
    group: 'create',
    phase: 4,
    purpose: 'Create and edit rhythms in a step sequencer.',
    planned: [
      'Step sequencer with per-note velocity',
      'MIDI pattern import',
      'Swing and humanization',
      '4/4, 3/4, 6/8, 12/8 and 2/4',
      'Fills, breaks, intros and endings'
    ]
  },
  {
    id: 'setlists',
    label: 'Setlists',
    icon: 'list',
    group: 'create',
    phase: 7,
    purpose: 'Prepare services and arrangements in advance.',
    planned: [
      'Song library with tempo, time signature and groove',
      'Service templates and drag-and-drop arrangements',
      'Spontaneous worship mode and saved transitions',
      'Rehearsal mode and performance history'
    ]
  },
  {
    id: 'mixer',
    label: 'Mixer',
    icon: 'sliders',
    group: 'system',
    phase: 8,
    purpose: 'Balance and route every instrument.',
    planned: [
      'Per-instrument channels with EQ, compression, reverb and pan',
      'Master limiter and level meters',
      'Separate click output for musicians',
      'Front-of-house routing and USB interface support'
    ]
  },
  {
    id: 'musicians',
    label: 'Musicians',
    icon: 'users',
    group: 'band',
    phase: 11,
    purpose: 'Manage the virtual band.',
    planned: []
  },
  { id: 'team-screens', label: 'Team Screens', icon: 'tablet', group: 'band', phase: 9, purpose: 'Chords, countdown and messages on the band’s own tablets.', planned: [] },
  {
    id: 'ai-assistant',
    label: 'AI Assistant',
    icon: 'spark',
    group: 'band',
    phase: 10,
    purpose: 'Intelligent accompaniment that keeps the operator in control.',
    planned: [
      'Groove and fill suggestions',
      'Live tempo and section tracking',
      'Spoken worship-leader cues',
      'Instant manual override; never overrides emergency stop'
    ]
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    icon: 'store',
    group: 'system',
    phase: 12,
    purpose: 'Packs of kits, grooves and keys sounds to hear, add and share.',
    planned: []
  },
  {
    id: 'my-library',
    label: 'My Library',
    icon: 'folder',
    group: 'system',
    phase: 3,
    purpose: 'Imported samples, kits and saved patterns.',
    planned: ['Imported WAV samples', 'Saved kits', 'Saved patterns', 'Import and export']
  },
  { id: 'settings', label: 'Settings', icon: 'gear', group: 'system', phase: 1, purpose: 'Audio, hardware and preferences', planned: [] }
]

export const NAV_GROUPS: Record<NavItem['group'], string> = {
  perform: 'Workspace',
  create: 'Create',
  band: 'Band',
  system: 'System'
}

/** Help sits below the navigation, outside the roadmap's twelve destinations. */
export const HELP_ITEM: NavItem = {
  id: 'help',
  label: 'Help',
  icon: 'help',
  group: 'system',
  phase: 12,
  purpose: 'Guides, tutorials and troubleshooting',
  planned: []
}

export function findRoute(id: string | null | undefined): NavItem {
  if (id === 'credits') return { ...HELP_ITEM, id, label: 'Credits', purpose: 'Sources and licenses' }
  if (id === 'help') return HELP_ITEM
  return NAV_ITEMS.find((n) => n.id === id) ?? NAV_ITEMS[0]
}

/** Roadmap phases, used on Home to show where the build stands. */
export const PHASES = [
  { n: 1, name: 'Application foundation', release: 1 },
  { n: 2, name: 'Audio engine', release: 1 },
  { n: 3, name: 'Acoustic drum kit', release: 1 },
  { n: 4, name: 'Groove and rhythm engine', release: 1 },
  { n: 5, name: 'Live performance stage', release: 1 },
  { n: 6, name: 'Groove library', release: 2 },
  { n: 7, name: 'Setlists and arrangement', release: 2 },
  { n: 8, name: 'Mixer and hardware', release: 2 },
  { n: 9, name: 'Cloud and mobile remote', release: 3 },
  { n: 10, name: 'AI drummer', release: 3 },
  { n: 11, name: 'Virtual band', release: 4 },
  { n: 12, name: 'Commercialization', release: 4 }
] as const

/** The phase currently complete. Bump as each phase meets its acceptance criteria. */
export const COMPLETED_PHASE = 8
