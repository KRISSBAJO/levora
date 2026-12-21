# Levora

*The intelligent virtual worship musician.*

Desktop app (Electron + React + TypeScript + Tailwind CSS) for Windows and macOS. Offline-first: nothing in a performance needs the internet.

## Status

**Phases 1–7 of 12 complete** (Foundation, Audio Engine, Virtual Acoustic Drum Kit, Groove and Rhythm Engine, Live Performance Stage, African and International Groove Library, Worship Setlist and Arrangement). Phase 5 was the first MVP milestone, a virtual drummer ready for controlled church rehearsals. Phase 7 adds full service preparation.

| Area | What's in place |
|---|---|
| App shell | Electron main, sandboxed preload bridge, React renderer |
| Storage | Local SQLite (`levora.db` in the user data folder) with versioned migrations, atomic saves, automatic `.bak` backup and corrupt-file recovery |
| Themes | Dark, light and follow-system |
| Layout | Desktop and tablet; navigation collapses to icons under 1100 px |
| Navigation | All 12 destinations from the roadmap; screens not yet built show their phase and planned features |
| Settings | Theme, navigation labels, default tempo and time signature, quit confirmation, data folder, reset |
| Error handling | Per-screen error boundaries, global error capture, local error log, renderer crash auto-reload, single-instance lock |
| Audio engine | Web Audio on the sound card's clock; lookahead scheduler woken by a Web Worker; anchor-based beat grid (no drift); limiter on the master; separate click bus |
| Live Stage | Play, Stop, Count In (1–2 bars), Worship/Praise, Fill, Repeat, Build, Bring Down, Break, Ending, Tap tempo, Lock, Stage mode (full screen, no navigation), Panic, time signature, start with intro. Shows the playing groove and part, and which groove and part the next bar plays. Changes land on the next downbeat; Stop and Panic are never blocked |
| Stage safety | Stop, Panic and Tap act on press, not release. The display is kept awake while performing. Closing the app during a performance asks first (setting). Panic stays in view on every supported screen size |
| Readiness | "Ready offline" badge on the stage with a checklist: audio engine, output device, kit in memory, groove, saved library, internet not needed |
| Touch | Instant buttons (no double-tap zoom delay), no text selection or long-press menus on stage, a tighter layout for short screens. Supported from 1024 × 720 (tablets in landscape) |
| Audio settings | Output device, latency mode, master and click volume, metronome, test sound |
| Recovery | Resumes after the OS takes the device, rebuilds a frozen or lost audio context and keeps the musical position, falls back to the default output if the chosen device is unplugged |
| Drum Studio | Interactive kit with 16 pieces (kick, snare, cross-stick, three hi-hat sounds, three toms, two crashes, ride, splash, cowbell, tambourine, shaker): click, tap or keyboard to play. Per piece: tune ±12 semitones, volume, pan, decay, velocity layers with round-robin samples. Hi-hat choke. Drag WAV files onto a drum |
| Kits | Built-in kit (read-only; first edit makes a copy), New, Duplicate, Rename, Delete, Import/Export as a single `.levorakit` file with its samples, checked by SHA-256 |
| My Library | Every kit and sample on this computer, with length, format, size, which kits use it; unused samples can be removed |
| Groove engine | Grooves made of parts: Intro, Main A, Main B, Fill, Long fill, Break, Ending. Fill pressed twice on stage plays the long fill. Changes land on the next downbeat (bar sync); a new part starts from its first bar; crash after a fill, break or intro. Intensity 1–5 picks Main B at 4–5, mutes rows outside their range and scales velocity. Swing, humanized timing and velocity |
| Time signatures | 4/4, 3/4, 6/8, 12/8 and 2/4, with a built-in Worship and Praise groove for each (written for Levora) |
| Pattern Editor | Step sequencer with per-note velocity (click, drag, right-click), rows per instrument with an intensity range, 1–4 bar parts, copy between parts, grid resolution, loop preview with playhead, MIDI import (General MIDI drums, format 0 and 1) |
| Groove library | 50 built-in grooves in 12 styles: contemporary worship, Nigerian praise, Yoruba, Igbo, African, Ghanaian, South African, American and Caribbean gospel, hymns, prophetic worship, celebration. Each has an intro, Main A and B, short and long fills, a break, an ending, and a soft, medium and high version |
| Groove Library screen | Shelved by style, with search and time signature and feel filters. Preview at soft, medium or high intensity; choose for Worship or Praise on the stage; edit. Built-in grooves are read-only; the first edit makes a copy |
| Song library | Songs with tempo, key, time signature, starting feel and intensity, their own Worship and Praise grooves, notes, and an arrangement: sections (Intro, Verse, Chorus, Bridge, Tag, Vamp, Outro or any name) with bars, repeats (once to ×99) or Hold, a feel and intensity change, and a saved transition into the next section (fill, long fill or break). Ends with the ending or loops its last section. Five example songs from the roadmap to start from |
| Services | Setlists with a date, order of service (drag or arrow buttons), tempo per service, empty slots to fill later, spontaneous worship, total length, notes. Duplicate, save as template, export and import as one `.levoraset` file with its songs |
| Templates | Sunday service, Midweek service, Thanksgiving service and Worship night built in (read-only; duplicate to change), plus your own |
| Service on stage | The stage plays the arrangement: each section's feel, intensity and saved transition land on the downbeat, held sections loop until Repeat is released, and the song ends by itself. Previous and next song (buttons or `[` `]`) only while stopped, so a song is never cut off. The operator's own Fill, Break, Ending, Stop and Panic always win over the arrangement |
| Rehearsal mode | Practice at 70, 80, 90 or 100 % of the tempo; one song or the whole service. Rehearsals are not written to the history |
| Performance history | Each song played: when, service, length, tempo, and whether it ended, was stopped or hit Panic. Most played songs |
| Sounds | The built-in kit is synthesized. Levora ships no recorded samples yet: real drums come from WAV files you are licensed to use |
| Tests | Vitest, 156 tests: setlist model and `.levoraset` round-trip, arrangement on stage (saved transitions, held sections, auto ending, song start on stop), service slots, library storage, Setlists UI, groove library (every part, every style, intensity levels, long fill), library search and filters, upcoming groove, readiness, press-to-act Panic, full screen and keep-awake, groove model, MIDI import, groove storage, groove engine (intro, fills, breaks, intensity, bar-synced switching, swing), Pattern Editor and Groove Library UI, WAV parsing, kit model, sample store, kit storage, `.levorakit` round-trip and tamper detection, Drum Studio UI, storage and recovery, settings, stage rules, scheduler (including a simulated 4-hour service with timer jitter), sample memory, grooves, performance controller, UI |

## Commands

```powershell
npm install
```

```powershell
npm run dev
```

```powershell
npm test
```

```powershell
npm run build
```

Renderer only, in a normal browser (no Electron; settings in localStorage):

```powershell
npx vite --config vite.preview.config.ts
```

```powershell
npm run dist:win
```

`npm run dist:mac` must be run on a Mac.

## Layout

```
src/
  main/        Electron main process (window, IPC, database)
    db/        SQLite wrapper, migrations, repositories
  preload/     Safe bridge exposed as window.levora
  renderer/    React UI
  shared/      Types and validation shared by all three
tests/         Vitest suites (main, shared, renderer)
```

## Engineering rules (from the roadmap)

- Offline-first: internet failure must never interrupt a performance.
- Musical scheduling uses a dedicated audio clock (Phase 2).
- The operator can always silence playback immediately.
- Saved kits, patterns and setlists survive unexpected shutdowns.
- AI never overrides an emergency stop.

## Database migrations

Migrations live in `src/main/db/migrations.ts` and are append-only. To change the schema, add a new entry with the next version number. Never edit one that has shipped.

## About the example songs

The five example songs (You Are Worthy, Way Maker, Imela, This Kind God, Victory Is Mine) carry the tempo, time signature and feel
from the roadmap's illustrative Sunday service. Their arrangements are generic placeholders: check each against your own chart
before a service. Levora stores no lyrics or chord charts.

## About the groove library

The built-in grooves are programmed patterns written for Levora in the spirit of each style. They are not recordings, and they
are not yet reviewed by drummers from each tradition. Before release, each style should be checked (and corrected in the Pattern
Editor) by church drummers who play it. Names say "-inspired" where a style is only suggested.
