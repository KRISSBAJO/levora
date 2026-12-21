# Levora

*The intelligent virtual worship musician.*

Desktop app (Electron + React + TypeScript + Tailwind CSS) for Windows and macOS. Offline-first: nothing in a performance needs the internet.

## Status

**Phases 1–3 of 12 complete** (Foundation, Audio Engine, Virtual Acoustic Drum Kit), plus the Live Stage screen from Phase 5.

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
| Live Stage | Play, Stop, Count In (1–2 bars), Worship/Praise, Fill, Repeat, Build, Bring Down, Break, Ending, Tap tempo, Lock, Stage mode, Panic. Changes land on the next downbeat; Stop and Panic are never blocked |
| Audio settings | Output device, latency mode, master and click volume, metronome, test sound |
| Recovery | Resumes after the OS takes the device, rebuilds a frozen or lost audio context and keeps the musical position, falls back to the default output if the chosen device is unplugged |
| Drum Studio | Interactive kit with 16 pieces (kick, snare, cross-stick, three hi-hat sounds, three toms, two crashes, ride, splash, cowbell, tambourine, shaker): click, tap or keyboard to play. Per piece: tune ±12 semitones, volume, pan, decay, velocity layers with round-robin samples. Hi-hat choke. Drag WAV files onto a drum |
| Kits | Built-in kit (read-only; first edit makes a copy), New, Duplicate, Rename, Delete, Import/Export as a single `.levorakit` file with its samples, checked by SHA-256 |
| My Library | Every kit and sample on this computer, with length, format, size, which kits use it; unused samples can be removed |
| Sounds | The built-in kit is synthesized. Levora ships no recorded samples yet: real drums come from WAV files you are licensed to use. Grooves are placeholders until Phase 4 |
| Tests | Vitest, 84 tests: WAV parsing, kit model, sample store, kit storage, `.levorakit` round-trip and tamper detection, Drum Studio UI, storage and recovery, settings, stage rules, scheduler (including a simulated 4-hour service with timer jitter), sample memory, grooves, performance controller, UI |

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
