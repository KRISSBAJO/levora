# Levora

*The intelligent virtual worship musician.*

Desktop app (Electron + React + TypeScript + Tailwind CSS) for Windows and macOS. Offline-first: nothing in a performance needs the internet.

## Status

**Phases 1–8 of 12 complete** (Foundation, Audio Engine, Virtual Acoustic Drum Kit, Groove and Rhythm Engine, Live Performance Stage, African and International Groove Library, Worship Setlist and Arrangement, Professional Mixer and Hardware Integration). Release 2 (Phases 6–8) is code-complete; it still needs checking on a real church system (see below). Phase 5 was the first MVP milestone, a virtual drummer ready for controlled church rehearsals. Phase 7 adds full service preparation.

**Phase 9 (Cloud Platform and Mobile Remote) is in progress.** The local Wi-Fi phone remote is built. The cloud half (accounts, church
workspaces, invitations, roles, backup, sync, groove downloads, kit sharing, subscriptions) is being built separately.

**Phase 10 (AI-Powered Virtual Drummer) is built and needs testing with a real band.** All four levels run offline on this computer,
with no trained model and nothing sent anywhere, except spoken cues (see below). Everything is off until the operator turns it on.
As the roadmap says, this is the highest-risk phase: it has been tested with generated audio and simulated performances, not yet in a
church.

**Phase 11 (Virtual Instrument Expansion) is complete:** a virtual worship band of bass guitarist,
keyboardist, organist and percussionist, each selectable, coordinated with the drummer on one clock. The
choir and worship leader stay live.

**Phase 12 (Commercialization) is under way.** 12A, backup and disaster recovery, 12B, installers and automatic updates, and 12C, documentation and tutorials, are in place. The online parts of
Phase 12 (accounts, subscriptions, paid and creator packs) come with the cloud work. The Marketplace itself is in place
offline: fourteen original packs, and packs shared between churches as files.

| Area | What's in place |
|---|---|
| App shell | Electron main, sandboxed preload bridge, React renderer |
| Storage | Local SQLite (`levora.db` in the user data folder) with versioned migrations, atomic saves, automatic `.bak` backup and corrupt-file recovery |
| Backup and recovery | Settings › Backup and recovery. A `.levorabackup` file holds the whole library: kits and their sounds, grooves, songs, services, history and settings. Automatic backups once a day when the library has changed, never while playing, keeping 5–30 (the oldest automatic ones go; backups saved by hand are never removed). Restore from a file or the backups folder: every part is checked against its SHA-256, and the library inside must open, before anything changes. A backup from a newer Levora is refused. The current library is saved to the folder first, so a restore can be undone; Levora then restarts on the restored files. Support report: version, setup and recent errors as text, with no song titles, device names, network or email addresses, and the home folder shown as ~ |
| Installers and updates | Windows installer (choose the folder, desktop and Start menu shortcuts, the library is kept on uninstall), macOS dmg and zip for Apple silicon and Intel, Linux AppImage and deb, all with the Levora icon. A version tag builds and publishes them on GitHub (`RELEASING.md`). Settings › Updates: checks every six hours when online, downloads only when nothing is playing, installs when Levora closes or on "Restart and update", never during a performance; offline is normal and reported once. Stable and Beta channels, release notes before installing, no downgrades. Code signing is ready to switch on with repository secrets |
| Help and tutorials | Help (F1, or Help at the foot of the navigation), offline: 12 guides in six groups (getting started, leading worship, preparing services, sound and hardware, the band and AI, looking after Levora), every Live Stage shortcut and spoken cue, troubleshooting and a before-every-service checklist. Search across all of it. Three hands-on tutorials (first rehearsal, preparing a service, adding the band) with "Open" buttons for each step and progress kept on the computer. The same text is generated as [docs/USER_GUIDE.md](docs/USER_GUIDE.md) by `npm run docs`, and a test fails if it falls out of step |
| Website | A static landing page in [website/](website/) with real screens, a playable Worship/Praise groove demo and an FAQ. Links and contact details live in `website/config.js`; screenshots can be swapped by file name. Published to GitHub Pages by `.github/workflows/website.yml` once Pages is turned on |
| Look and feel | Levora's own identity: royal violet on a night-blue base, a sanctuary-arch mark (app, installer icon and phone remote), console-style panels, and a status bar on every screen (audio, kit, phones, offline, key hints). The Live Stage header is one console bar; Home shows the service on stage and readiness. Dark and light themes |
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
| Groove library | 64 built-in grooves in 12 styles: contemporary worship, Nigerian praise, Yoruba, Igbo, African, Ghanaian, South African, American and Caribbean gospel, hymns, prophetic worship, celebration. Each has an intro, Main A and B, short and long fills, a break, an ending, and a soft, medium and high version |
| Groove Library screen | Shelved by style, with search and time signature and feel filters. Preview at soft, medium or high intensity; choose for Worship or Praise on the stage; edit. Built-in grooves are read-only; the first edit makes a copy |
| Song library | Songs with tempo, key, time signature, starting feel and intensity, their own Worship and Praise grooves, notes, and an arrangement: sections (Intro, Verse, Chorus, Bridge, Tag, Vamp, Outro or any name) with bars, repeats (once to ×99) or Hold, a feel and intensity change, and a saved transition into the next section (fill, long fill or break). Ends with the ending or loops its last section. Five example songs from the roadmap to start from |
| Services | Setlists with a date, order of service (drag or arrow buttons), tempo per service, empty slots to fill later, spontaneous worship, total length, notes. Duplicate, save as template, export and import as one `.levoraset` file with its songs |
| Templates | Sunday service, Midweek service, Thanksgiving service and Worship night built in (read-only; duplicate to change), plus your own |
| Service on stage | The stage plays the arrangement: each section's feel, intensity and saved transition land on the downbeat, held sections loop until Repeat is released, and the song ends by itself. Previous and next song (buttons or `[` `]`) only while stopped, so a song is never cut off. The operator's own Fill, Break, Ending, Stop and Panic always win over the arrangement |
| Rehearsal mode | Practice at 70, 80, 90 or 100 % of the tempo; one song or the whole service. Rehearsals are not written to the history |
| Performance history | Each song played: when, service, length, tempo, and whether it ended, was stopped or hit Panic. Most played songs |
| Mixer | Six channels (kick, snare, hi-hat, toms, cymbals, percussion) plus click and master. Each channel: fader (−∞ to +6 dB, type a value or double-click for 0), pan, mute, solo, 3-band EQ with sweepable mid, compressor with automatic make-up gain, reverb and delay sends. Reverb (room size, tone) and delay (tempo-synced or fixed, repeats). Master limiter with adjustable ceiling and a gain-reduction meter. Peak meters with hold and clip lamps on every channel and output |
| Mixer presets | Natural, Large sanctuary, Small room (dry), Mono house and Praise punch built in; save your own. A preset sets channels and effects, never the outputs or master level |
| Outputs | Stereo; Split (house in mono on output 1, click and some drums on output 2 for in-ears, with any stereo output); or a USB audio interface with the house and the musicians on separate output pairs. House in mono, click kept out of the house, drums level in the musicians' mix. Test buttons for each output. One device and one clock, so the click cannot drift from the drums. Panic silences every output at once |
| Controllers | Web MIDI, no driver: drum pads, keyboards and MIDI foot switches, hot-plugged. Learn any note, controller (pedals fire once per press) or program change, or a computer key (USB page-turner pedals), for 16 stage actions including Panic, Stop, Fill, next and previous song and tap tempo. Pads play the kit through the mixer with an editable note map (General MIDI by default), MIDI channel and velocity curve |
| Phone remote | Any phone or tablet on the same Wi-Fi opens a page Levora serves (no app store, no internet) and controls the stage: Play, Count in, Worship/Praise, Fill, Repeat, Break, Ending, Build, Bring down, previous and next song, Tap, Click, Stop and Panic. Shows the song, section, bar and beat, tempo, feel, intensity and what comes next, live. Paired with a 6-digit code shown on the computer (open 5 minutes, closes after 5 wrong codes); each phone can be set to Control or Watch only, and forgotten at once. Commands go through the same path as pedals, so the stage lock applies and Stop and Panic always work. If the Wi-Fi drops, the drummer keeps playing and the phone reconnects |
| AI: musical assistance | Groove recommendations for the stage's meter, feel and tempo, with reasons. Fill suggestions from the arrangement (a fill into the chorus, a long fill into the bridge, a break before a much softer section). Pattern variations (ghost notes, kick, hi-hat colour) and new fills built from any groove, keeping the kick on one and the backbeat; listen, try another, save as a new groove. Musical humanization: kick on the grid, backbeat laid back in worship and on top in praise, hi-hat hand accents, slow timing drift. Song tempo from a recording, with half and double alternatives |
| AI: live listening | A microphone or a keyboard's line input (any input device and channel), analysed only, never played. Note onsets, tempo tracking (follows the stage tempo's octave), musical energy 1–5 learned from this band's soft and loud playing, and section changes: louder, softer, the band stopping and starting again |
| AI: worship-leader cues | “One more time” (hold the section for one more pass), “Take it higher”, “Bring it down”, “Everybody clap” (praise), “Let's worship”, “Hold it” (break), “Let's finish” (ending), plus common variants, found anywhere in a sentence and tolerant of small mishearings. Stop and Panic are never voice cues. A box to try any phrase by typing |
| AI: adaptive performance | Off, Suggest (the operator taps “Do it”) or Auto (acts when its confidence is above a threshold the operator sets, suggests the rest). Follows the band's tempo by at most 2 BPM a bar and never past a set drift from the song's tempo. Builds or brings down with the band, suggests the other feel at the extremes, offers a fill where the arrangement has none. A strip on the Live Stage shows what it hears, its suggestions and what it did, with an AI off button. Anything the operator presses wins (the AI keeps out of that kind of change for 10 s); it never stops the music, never presses Panic, never unlocks the stage, and after Stop or Panic it stays quiet until the operator plays again |
| Band: bass guitarist | Selected on the Musicians screen, off until chosen. Fingerstyle, slap, gospel runs and an African (highlife and afrobeat) line, or “follow the feel” (fingerstyle in worship, gospel in praise). Plays the chords written for each song section (“G D/F# \| Em C”, bars split by “\|”, slash chords from their bass note), or free-play chords when no song is loaded. Locks to the drummer's kick pattern on the same clock, states every chord change, walks into the next chord, rests in breaks, holds the root under the ending, and grows with intensity. Its own Bass channel in the mixer. Chord lines can be checked and transposed. Synthesized, like the built-in drums |
| Band: keyboardist | Selected on the Musicians screen, off until chosen. Grand piano, electric piano, worship pad or strings, or “follow the feel” (piano in worship, electric piano in praise), with an optional worship pad under the piano. Plays the same chords as the bass with voice-led voicings around middle C: held chords when quiet, broken chords, then comping on the beat and in eighths as intensity rises. Runs up into the next section in a fill, pushes the next chord early at high intensity, holds the chord through drum breaks and rings out at the ending; pads and strings hold each chord (a continuing chord is held, not struck again) and swell through fills. The left hand stays above the bass guitar's register when the bass plays. Its own Keys channel in the mixer. Synthesized |
| Band: organist | Selected on the Musicians screen, off until chosen. A tonewheel organ with nine drawbars (16′ to 1′) and presets (soft worship, ballad, gospel, shout, full organ), through a rotary speaker: auto (slow, fast when the band builds or in fills), slow, fast or off, with the horn and drum changing speed at their own rates. Worship swells: held chords that rise with the volume pedal into each section and through drum breaks, falling away at the ending. Gospel: 6/9, minor 9 and dominant 13 voicings, backbeat stabs growing into eighth-note shouts, slides into chords and runs into the next section. Plays the bass on the pedals when there is no bass guitar. Held keys stay down across bars instead of being struck again. Its own Organ channel in the mixer. Synthesized |
| Band: percussionist | Selected on the Musicians screen, off until chosen. Talking drum, congas, bongos, shekere and djembe, each switchable, in ensembles: worship (congas and shekere), gospel (conga tumbao, bongo martillo, shekere), highlife, afrobeat and the full African ensemble. Needs no chords. Patterns on a sixteenth grid in simple meters (with the groove's swing) and the 12/8 bell pattern in 6/8 and 12/8, carried across bars. Busier with intensity; the talking drum calls from intensity 3 with pitch glides. Carries the groove through drum breaks, climbs on the talking drum (or rolls) in fills, and lands with the band at the ending. Its own Hand drums channel in the mixer. Synthesized |
| Band coordination | One musical clock and one chord chart for the whole band. Arrangement: “build with the song” (keys and organ first, bass from intensity 2, percussion from 3) or everyone. On the Live Stage a Band strip takes any musician in or out with one tap (what is ringing stops at once), shows the chord, and moves the whole band up or down by semitones, spelling the new key as musicians do (G → Ab). Key detection from a song's chords (with “Use G” and whole-song transposition in the song editor) and from what the input hears over time, with a one-tap suggestion to move the band to the leader's key. Follow a live player: chords recognised from the listening input (major, minor, 7, m7, sus4), taken only once heard steadily and held through silence; the band changes with them from the next beat. When piano and organ both play, the organ holds and sits an octave higher and the keyboard's pad steps aside |
| Sounds | The built-in kit is synthesized. Levora ships no recorded samples yet: real drums come from WAV files you are licensed to use |
| Tests | Vitest, 306 tests: help (content checks against real screens, shortcuts matched to the Live Stage code, search, user guide in step, Help screen and tutorial progress), updates (download only when quiet, waiting for a performance to end, no restart during one, offline reported once, background checks only when on, beta channel, development builds, release notes, Updates screen), : backups (whole-library round trip after loss, damaged and foreign files, newer versions, restoring only a checked backup, keeping and pruning, naming, once-a-day rule, support report scrubbing, Backup and recovery screen), band (chord symbols and lines, transposition, every bass style, kick lock, chord changes, gospel runs, breaks and endings, keyboard voicings and voice leading, keys by intensity, pads and strings, runs, pushes, breaks and endings, gospel organ voicings, swells, stabs, pedals, rotary speed, drawbar limits, hand-drum ensembles, tumbao, the 12/8 bell, talking drum calls and fills, swing, key detection and naming, chord recognition and the chord follower, arrangement and sharing rules, band transposition, on-stage mutes, following a live chord, song key and transposition in the editor, the bass, keys, organ and hand drums on the performance clock, the Musicians screen), AI (groove recommendations, fill and variation rules, tempo from generated recordings, live listening on a simulated band, every roadmap cue, Auto and Suggest, manual override, sleep after Stop and Panic, tempo drift limit, “one more time”, musical humanization, AI changes through the stage lock, AI Assistant screens), phone remote over real HTTP (pairing, wrong-code lockout, expiry, roles, live events, revoke, rate limit, busy port), paired-phone storage, output routing plans, fader taper, mixer and hardware validation, MIDI parsing and pedal edges, pad and key mappings, Mixer, Outputs and Controllers UI with a simulated MIDI device, setlist model and `.levoraset` round-trip, arrangement on stage (saved transitions, held sections, auto ending, song start on stop), service slots, library storage, Setlists UI, groove library (every part, every style, intensity levels, long fill), library search and filters, upcoming groove, readiness, press-to-act Panic, full screen and keep-awake, groove model, MIDI import, groove storage, groove engine (intro, fills, breaks, intensity, bar-synced switching, swing), Pattern Editor and Groove Library UI, WAV parsing, kit model, sample store, kit storage, `.levorakit` round-trip and tamper detection, Drum Studio UI, storage and recovery, settings, stage rules, scheduler (including a simulated 4-hour service with timer jitter), sample memory, grooves, performance controller, UI |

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
website/       Landing page (static, no build step)
```

## Engineering rules (from the roadmap)

- Offline-first: internet failure must never interrupt a performance.
- Musical scheduling uses a dedicated audio clock (Phase 2).
- The operator can always silence playback immediately.
- Saved kits, patterns and setlists survive unexpected shutdowns.
- AI never overrides an emergency stop.

## Database migrations

Migrations live in `src/main/db/migrations.ts` and are append-only. To change the schema, add a new entry with the next version number. Never edit one that has shipped.

## Before a service on a real system

The mixer and controllers were checked in Chromium with the built-in audio output and a simulated MIDI device, not yet with a
church desk, an audio interface with more than two outputs, or physical pads and pedals. Before relying on them:

1. Outputs: choose the routing, press each Test button, and confirm on the desk which channel each one arrives on.
2. Click: with Split or an interface, confirm the congregation never hears the count-in (Stop, Count In, listen in the room).
3. Pedals: learn each pedal, then press Stop and Panic from the pedal while a groove plays.
4. Pads: hit each pad soft and hard and adjust the note map and velocity curve.
5. Run a full set at service volume and watch the master meter: the limiter should only touch the loudest hits.
6. Phone remote: turn it on in Settings, allow Levora on private networks when Windows asks, pair the leader's phone on the
   church Wi-Fi, and press Stop from the phone while a groove plays. Some guest networks block phones from reaching each other
   ("client isolation"); use the staff network, or a small router of your own on stage.

The phone remote was checked in a browser at phone size against the real server, not yet on real phones on a church network.

## Before trusting the AI drummer

The AI was tested with generated audio and simulated performances. At a rehearsal, before using it in a service:

1. Listening: choose the input (a room microphone, or the keyboard's channel on the interface). Play a song and check on
   AI Assistant › Listening that the tempo it hears matches, and that energy moves from 1 to 5 between soft and loud passages.
2. Start with **Suggest**. Watch its suggestions on the stage for a few songs and accept only the good ones.
3. Only then try **Auto**, with the confidence at 85 % or more and the tempo drift small (± 5 %). Keep a hand near AI off.
4. Spoken cues need a speech recognizer. Levora has no offline one yet: in the desktop app spoken cues do not work, and in a
   browser the recognizer sends speech to an online service. The cue responses can be tried by typing.

Some interfaces appear in Windows as several stereo devices instead of one multichannel device. Levora plays the house and the
musicians from one device so the click can never drift; on those interfaces use Split, or the driver's multichannel mode.

## About the example songs

The five example songs (You Are Worthy, Way Maker, Imela, This Kind God, Victory Is Mine) carry the tempo, time signature and feel
from the roadmap's illustrative Sunday service. Their arrangements are generic placeholders: check each against your own chart
before a service. Levora stores no lyrics or chord charts.

## About the groove library

The built-in grooves are programmed patterns written for Levora in the spirit of each style. They are not recordings, and they
are not yet reviewed by drummers from each tradition. Before release, each style should be checked (and corrected in the Pattern
Editor) by church drummers who play it. Names say "-inspired" where a style is only suggested.
