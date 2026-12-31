/**
 * Levora's help (Phase 12C): guides, hands-on tutorials and troubleshooting.
 *
 * One source for the Help screen in the app (offline) and for
 * docs/USER_GUIDE.md, which is generated from it (npm run docs).
 * Screen and button names here must match the app.
 */

export type HelpBlock =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'keys'; rows: [key: string, does: string][] }
  | { kind: 'tip'; text: string }
  | { kind: 'warn'; text: string }

export interface HelpSection {
  heading: string
  blocks: HelpBlock[]
}

export type HelpCategory = 'start' | 'perform' | 'prepare' | 'sound' | 'band' | 'care'

export interface HelpGuide {
  id: string
  title: string
  summary: string
  category: HelpCategory
  /** The screen this guide is about (a route id), for "Open the screen". */
  screen?: string
  sections: HelpSection[]
}

export interface TutorialStep {
  id: string
  title: string
  text: string
  /** The screen to open for this step. */
  screen?: string
}

export interface Tutorial {
  id: string
  title: string
  summary: string
  minutes: number
  steps: TutorialStep[]
}

export const CATEGORIES: { id: HelpCategory; label: string }[] = [
  { id: 'start', label: 'Getting started' },
  { id: 'perform', label: 'Leading worship' },
  { id: 'prepare', label: 'Preparing services' },
  { id: 'sound', label: 'Sound and hardware' },
  { id: 'band', label: 'The band and AI' },
  { id: 'care', label: 'Looking after Levora' }
]

export const TUTORIALS: Tutorial[] = [
  {
    id: 'first-rehearsal',
    title: 'Your first rehearsal',
    summary: 'Get sound out, play a groove and learn the controls you need on a Sunday.',
    minutes: 10,
    steps: [
      {
        id: 'sound',
        title: 'Check the sound',
        screen: 'settings',
        text: 'In Settings › Sound, choose the output (speakers, headphones or the church desk). Start with the master volume low and raise it at the desk.'
      },
      {
        id: 'play',
        title: 'Press Play',
        screen: 'live-stage',
        text: 'On the Live Stage, press Play (or Space). Levora plays the Worship groove at the tempo shown. Press Stop (S) to finish at the end of the bar.'
      },
      {
        id: 'tempo',
        title: 'Set the tempo',
        screen: 'live-stage',
        text: 'Use − and + beside the tempo, or tap T four times with the worship leader. The change lands on the beat; the band never jumps.'
      },
      {
        id: 'feel',
        title: 'Change the feel and the energy',
        screen: 'live-stage',
        text: 'Press Praise (P) for an up-tempo song and Worship (W) to come back. Build (↑) and Bring Down (↓) move the intensity from 1 to 5 one step at a time.'
      },
      {
        id: 'transitions',
        title: 'Play a fill and an ending',
        screen: 'live-stage',
        text: 'Fill (F) plays a fill into the next bar. Break (B) drops out for a bar so the congregation can be heard. Ending (E) plays an ending and stops.'
      },
      {
        id: 'panic',
        title: 'Know where Panic is',
        screen: 'live-stage',
        text: 'Panic (Esc) silences everything at once, even when the stage is locked or the AI is driving. Press it once now so your hands know where it is.'
      },
      {
        id: 'lock',
        title: 'Lock the stage for the service',
        screen: 'live-stage',
        text: 'Lock (L) stops accidental taps changing the song; Stop and Panic still work. Stage mode (M) fills the screen with the current section, the countdown and the main buttons.'
      }
    ]
  },
  {
    id: 'prepare-service',
    title: "Prepare Sunday's service",
    summary: 'Add songs with their tempo and arrangement, put them in a service and load it on the stage.',
    minutes: 15,
    steps: [
      {
        id: 'song',
        title: 'Add a song',
        screen: 'setlists',
        text: 'Setlists › Songs › New song. Enter its title, tempo, time signature, starting feel and intensity. If you do not know the tempo, tap it on the Live Stage first.'
      },
      {
        id: 'arrangement',
        title: 'Shape the arrangement',
        screen: 'setlists',
        text: 'Add the sections (Intro, Verse, Chorus, Bridge, Tag…), set how many bars each has, and move them into order. Choose "hold" for a section that repeats until you move on.'
      },
      {
        id: 'chords',
        title: 'Add chords for the band (optional)',
        screen: 'setlists',
        text: "Type each section's chords with | between bars, for example G D | Em C. Levora finds the key, and the bass, keys and organ follow the chords."
      },
      {
        id: 'service',
        title: 'Build the service',
        screen: 'setlists',
        text: 'Setlists › Services › New service, from a template or empty. Fill each slot with a song, add Spontaneous worship where the leader may flow, and reorder with the arrows.'
      },
      {
        id: 'rehearse',
        title: 'Rehearse it',
        screen: 'setlists',
        text: 'Rehearsal mode plays a song slower so the team can learn it, and nothing is added to the history.'
      },
      {
        id: 'load',
        title: 'Load it on the stage',
        screen: 'setlists',
        text: 'Press Load on stage. The stage shows each song in order; [ and ] move between songs while nothing is playing. Levora remembers the service if the computer restarts.'
      },
      {
        id: 'check',
        title: 'Check it before people arrive',
        screen: 'home',
        text: 'Home › Check the service. Test the sound and the projector for real, and tap anything marked in the song list to put it right.'
      }
    ]
  },
  {
    id: 'build-band',
    title: 'Add the band',
    summary: 'Bring in bass, keys, organ and percussion with the drummer, and control them live.',
    minutes: 10,
    steps: [
      {
        id: 'chords',
        title: 'Give the band chords',
        screen: 'musicians',
        text: "The band plays the song's chords. For free play, type a chord loop on the Musicians screen, for example G | D | Em | C."
      },
      {
        id: 'choose',
        title: 'Choose your musicians',
        screen: 'musicians',
        text: "Switch on Bass, Keys, Organ and Percussion as you need them, and tap a picture to pick its style. The play button gives a short example."
      },
      {
        id: 'arrangement',
        title: 'Choose how the band builds',
        screen: 'musicians',
        text: 'Under the pictures, "Build up" starts with keys and organ, brings in bass at intensity 2 and percussion at 3. "All in" keeps everyone playing.'
      },
      {
        id: 'stage',
        title: 'Control the band on stage',
        screen: 'live-stage',
        text: "The Band tab on the Live Stage takes any musician in or out with one tap. Key − and + move the band a semitone at a time to match the leader."
      },
      {
        id: 'mix',
        title: 'Balance the band',
        screen: 'mixer',
        text: 'In the Mixer each musician has its own channel. Keep the band under the live singers: the choir and worship leader are the music, and Levora supports them.'
      }
    ]
  }
]

export const GUIDES: HelpGuide[] = [
  {
    id: 'welcome',
    title: 'Welcome to Levora',
    summary: 'What Levora does, what it needs, and the promises it keeps on stage.',
    category: 'start',
    screen: 'home',
    sections: [
      {
        heading: 'What Levora is',
        blocks: [
          {
            kind: 'p',
            text: 'Levora is a virtual worship drummer, with an optional band of bass, keys, organ and percussion. An operator runs it from the Live Stage, following the worship leader. The choir and the worship leader stay live.'
          }
        ]
      },
      {
        heading: 'Promises on stage',
        blocks: [
          {
            kind: 'list',
            items: [
              'It works offline. Losing the internet never interrupts a service.',
              'Panic (Esc) always silences everything at once, whatever else is happening, including the AI.',
              'Timing comes from the audio clock, not the screen, so it stays steady for hours.',
              'Kits, grooves, songs and services are saved as you go and survive a crash or power cut.',
              'Updates never install during a performance.'
            ]
          }
        ]
      },
      {
        heading: 'What you need',
        blocks: [
          {
            kind: 'list',
            items: [
              'A Windows, Mac or Linux computer (a laptop is fine).',
              'A way into the sound system: a cable from the headphone output, or better, a USB audio interface.',
              'Optional: a MIDI foot pedal or pads, phones for the remote, a microphone or line input for the AI to listen.'
            ]
          },
          { kind: 'tip', text: 'New to Levora? Start with the tutorial "Your first rehearsal".' }
        ]
      }
    ]
  },
  {
    id: 'live-stage',
    title: 'The Live Stage',
    summary: 'Every control for running worship, from Play to Panic.',
    category: 'perform',
    screen: 'live-stage',
    sections: [
      {
        heading: 'Transport',
        blocks: [
          {
            kind: 'list',
            items: [
              'Play starts at once. Count In plays one or two bars of click first (choose 1 bar or 2 bars).',
              '"Start with intro" plays the groove\'s intro before the main pattern.',
              'Stop ends the music at once, with a very short fade. For a musical finish, press Ending.',
              'Panic stops instantly and clears everything queued.'
            ]
          }
        ]
      },
      {
        heading: 'Feel and intensity',
        blocks: [
          {
            kind: 'p',
            text: 'Worship is the gentle feel and Praise the energetic one. Each time signature has a groove for each, chosen in the Groove Library. Intensity runs from 1 (softest) to 5 (fullest); Build and Bring Down move it one step at the next bar.'
          }
        ]
      },
      {
        heading: 'Transitions',
        blocks: [
          {
            kind: 'list',
            items: [
              'Fill: a fill into the next bar.',
              'Repeat: play the current section again instead of moving on.',
              'Break: the drums and band drop out for a bar.',
              "Ending: the groove's ending, then stop."
            ]
          },
          { kind: 'p', text: 'Up Next shows what happens at the next bar, so you can act early.' }
        ]
      },
      {
        heading: 'Before the service: one check',
        blocks: [
          { kind: 'p', text: 'Home › Check the service (or tap the readiness light on the Live Stage, then Check the whole service). It opens only while the band is stopped.' },
          {
            kind: 'list',
            items: [
              'Sound: Test plays kick and snare through the real output. Say whether you heard it.',
              'Songs: finds empty slots, missing grooves and sections without chords for the band.',
              'Lyrics: finds sung sections with no words, and words timed outside their section.',
              'Projector: Test shows a slide on the second screen. Walk to the back row and see if you can read it.',
              'A laptop running on battery is pointed out. A dashed circle means not tested or not used; it is not a fault.'
            ]
          }
        ]
      },
      {
        heading: 'If Levora or the computer crashes',
        blocks: [
          { kind: 'p', text: 'While the band plays, Levora writes down its place every bar. Start Levora again and it asks at once: Resume from Chorus 2, for example.' },
          {
            kind: 'list',
            items: [
              'Resume starts the band at that section, at the same tempo, feel and intensity.',
              'If the singers have moved on, tap another section first. Count in first gives everyone a bar to join.',
              'A held pad comes back too, and so does the projector, with the words following again.',
              'Nothing ever starts by itself. The offer is gone after three hours, or once you press Play.'
            ]
          }
        ]
      },
      {
        heading: 'Following the leader',
        blocks: [
          { kind: 'p', text: "The row above the play controls holds the song's own sections: Verse, Chorus, Bridge and whatever else it has, plus Tag. When the leader calls one, tap it." },
          {
            kind: 'list',
            items: [
              'One tap: the band goes there when this section ends, with a fill leading in. The section you are in reads "again".',
              'A second tap: it goes on the very next bar. A third tap cancels.',
              'Tag plays the last line (four bars) again. Tap it up to three times for more rounds. If the song has its own Tag section, it goes there.',
              'If the band has already started the ending, a tap still brings everyone back in on the next bar.',
              'Lyrics set to follow the beat go with the band. A chorus or bridge typed once is shown every time it is sung, and when songs run straight on, the next song\'s words carry on by themselves.'
            ]
          }
        ]
      },
      {
        heading: 'From one song to the next',
        blocks: [
          { kind: 'p', text: 'The strip under the song map shows this song, the next one, and what happens in between. Choose it for this song, or press Every song. It is saved with the service, and you can plan it in Setlists too.' },
          {
            kind: 'list',
            items: [
              'Stop: the song ends and the stage waits.',
              'Pad: the song ends into a soft held chord, for talking or prayer. The next song is ready; press Play or Count In and the pad fades out under it.',
              'Straight on: the next song starts on the very next beat. When the two speeds are close, a fill slides the tempo and leads into the new key. When they are far apart, the song ends, the pad holds, and one bar is counted in at the new speed.',
              'The Pad button holds or releases the chord at any time, even with nothing playing.',
              'Ending moves on early in the same way. Stop and Panic end the pad as well.'
            ]
          }
        ]
      },
      {
        heading: 'The band',
        blocks: [
          {
            kind: 'list',
            items: [
              'Band: tap a player to rest them or bring them in, and choose the sound of the keys and percussion. The chord now and the key are beside the tabs.',
              'Moments, Solos and Groove: tap a picture to cue the band, such as Fire up, Voices only or a sax solo. Choose when it starts: now, next beat, next bar or section end. A dashed outline means it is waiting: tap again to cancel.',
              'Signature: play one of Levora’s own sounds over the song.',
              'Levels: turn a knob for level, tap a player to mute, or use the headphones to hear one alone.'
            ]
          }
        ]
      },
      {
        heading: 'Songs and sections',
        blocks: [
          {
            kind: 'p',
            text: 'With a service loaded, the top shows the song and the section bar its arrangement. A taller section has more energy. Tap a section to jump to it at the next bar; tap it again to cancel. Between songs, the arrows (or [ and ]) move to the previous or next song.'
          }
        ]
      },
      {
        heading: 'Keyboard shortcuts',
        blocks: [
          {
            kind: 'keys',
            rows: [
              ['Space', 'Play'],
              ['S', 'Stop now, with a very short fade'],
              ['Esc', 'Panic: silence everything now'],
              ['C', 'Count in'],
              ['T', 'Tap tempo'],
              ['W / P', 'Worship / Praise feel'],
              ['↑ / ↓', 'Build / Bring down'],
              ['F', 'Fill'],
              ['R', 'Repeat the section'],
              ['B', 'Break'],
              ['E', 'Ending'],
              ['1 to 9', "The leader's calls, in the order shown"],
              ['A', 'This section again'],
              ['H', 'Hold or release the pad'],
              ['K', 'Click (metronome) on or off'],
              ['L', 'Lock or unlock the stage'],
              ['M or F11', 'Stage mode: the Performance view, full screen'],
              ['[ / ]', 'Previous / next song (while stopped)'],
              ['Ctrl+B', 'Show or hide the navigation labels'],
              ['Ctrl+,', 'Settings'],
              ['F1', 'Help']
            ]
          },
          {
            kind: 'tip',
            text: 'Shortcuts do nothing while you are typing in a box. Keys and pedals assigned in Mixer › Controllers come first.'
          }
        ]
      },
      {
        heading: 'Lock and stage mode',
        blocks: [
          {
            kind: 'p',
            text: 'Lock stops accidental changes during the service; Stop, Panic and unlocking still work. The screen is kept awake while playing.'
          },
          {
            kind: 'p',
            text: 'Stage mode (M) is the view for playing a service. It shows the current section, a countdown to the next one in bars and then beats, and large Play, Stop, Fill, Build and Ending buttons that never move. The order of service is on the left; tap a song between songs. Songs, tempo, band and mix wait under Tools. Behind it all, a drum kit plays what the band plays against a moving sky; change or turn off the Stage show under Tools.'
          },
          {
            kind: 'warn',
            text: 'Close other programs before a service, and turn off system sounds and notifications: they can come through the church speakers.'
          }
        ]
      }
    ]
  },
  {
    id: 'singer',
    title: 'Follow the Singer',
    summary: 'Sing, and the band finds the song, the key and the beat, and joins in.',
    category: 'perform',
    screen: 'singer',
    sections: [
      {
        heading: 'Sing, and let the band come in',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Give the singer a microphone of their own, close to the mouth. In Follow the Singer, choose it at the top.',
              'Press the big microphone button and start to sing. The lights come up as Levora finds the key, the speed and the song.',
              'The band comes in on a first beat, usually after 8 to 15 seconds, and stays with the singer.',
              'To finish, press "Ending" for an ending, or "Stop the band" to stop at once.'
            ]
          },
          { kind: 'p', text: 'Levora knows the tunes of the hymns and praise songs on its own shelf, and hymns you imported with their melody. For those it brings the right song, in the singer’s key, at the place being sung. The hollow notes ahead of the voice are the ones it expects next.' },
          { kind: 'p', text: 'For a song it does not know, it plays the drums in your time with one deep home note under the voice, because it cannot know the chords. Choose 4/4, 3/4 or 6/8 first. When you put a song with chords on the stage, it moves those chords to the singer’s key.' },
          { kind: 'p', text: '"Knows the words" listens for the words of your own songs as well, and puts a song from Setlists on the stage when it hears it.' }
        ]
      },
      {
        heading: 'You stay in charge',
        blocks: [
          { kind: 'p', text: 'Stop and Panic work as always, and after them the band does not come back until you press "Listen again". Your own tempo change is kept, and Levora leaves the speed alone for a while after it. Nothing happens while the stage is locked.' },
          { kind: 'p', text: 'Turn off "Joins by itself" and the band waits for "Bring the band in". "Keeps your time" slows down and speeds up with the singer. "Soft and strong" plays softer or bigger with the voice.' },
          { kind: 'p', text: 'When the singer goes up a key, Levora asks before it moves the band. While a service is on the stage, the band joins the songs of that service by itself, and other songs only when you tap.' },
          { kind: 'p', text: 'It goes on listening when you open another page. The Live Stage shows a line with what it hears.' }
        ]
      },
      {
        heading: 'What helps it',
        blocks: [
          { kind: 'p', text: 'It listens to one voice. A choir, a room microphone, or loud speakers close to the singer make it slower and less sure. Very free, slow singing has no beat to find: bring the band in yourself.' },
          { kind: 'p', text: 'It does not change or tune the voice. The sound is not saved and never leaves this computer.' },
          { kind: 'tip', text: 'Try it with your own singer at rehearsal before you use it in a service.' }
        ]
      }
    ]
  },
  {
    id: 'words',
    title: 'Words Only: lyrics without sound',
    summary: 'Show the words on the church screen while your own band plays. Levora stays silent.',
    category: 'perform',
    screen: 'words',
    sections: [
      {
        heading: 'Show the words',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Words Only: press "Add songs" and tap the ones you will sing.',
              'With two screens, choose the projector beside "Start screen". Then press "Start screen".',
              'Press Next as the church sings, or tap any slide to jump to it. After the last slide the words clear, and Next goes on to the next song.'
            ]
          },
          { kind: 'p', text: '"Hide words" leaves only the background, and "Black" makes the screen black. Press the same button again, or Next, and the words come back. Look changes the background and the letters.' },
          {
            kind: 'keys',
            rows: [
              ['→  ↓  Page Down  Space', 'Next words'],
              ['←  ↑  Page Up  Backspace', 'Previous words'],
              ['B', 'Black screen'],
              ['C', 'Hide the words, keep the background']
            ]
          }
        ]
      },
      {
        heading: 'Let the slides follow the singers',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Connect the lead singer’s microphone to this computer, or a feed from the sound desk with the voice loud and clear.',
              'In Words Only, press "Follow the singers" and start singing. Levora finds the song, puts it on the screen and turns the slides. "Following" means it knows the place.',
              'Keep a hand near Next. Your press always wins, and nothing turns by itself for five seconds after it.'
            ]
          },
          { kind: 'p', text: 'Levora listens for the words, so type them as you sing them. When it cannot hear them, in an instrumental or a prayer, the slide stays. The first time a chorus is sung again, its words can come about three seconds late; after that Levora expects it.' },
          { kind: 'p', text: 'To find a song, Levora tries the opening and the chorus of every song that has words, and every verse of the songs on today’s list. While it is not certain, it asks "Is it this song?" beside today’s songs: tap the right one to show it at once. When the singing carries on as that song does, Levora shows it by itself, usually about ten seconds after the singing starts. A line that is only quoted in a sermon should stay a guess. Songs on today’s list are found sooner.' },
          { kind: 'p', text: 'It knows English best. Try songs in other languages at rehearsal first. The sound is never saved and never leaves this computer.' }
        ]
      },
      {
        heading: 'Add a song',
        blocks: [
          { kind: 'p', text: 'Add songs › New song. Paste the words: two lines make a slide, and an empty line starts a new one. Put names such as [Verse 1] and [Chorus] on their own line. To sing the chorus again, type [Chorus] with nothing under it. "Upload songs" reads a Word document (.docx) with one song or many: Levora takes the lines in colour, bold, larger or capital letters as titles, writes out lines marked (x2), and shows you the songs before it saves them. It also takes text files: one song in each .txt file, or many in one file with a line such as === Song title === above each. Titles with nothing under them are skipped, so you can fill the file in over time and upload it again.' },
          { kind: 'p', text: 'Chord books: "Upload songs" also reads a PDF with chords written above the words, even a whole book in two columns. Tick the songs you sing, check them and save. The words come to Words Only; the chords go to the band as songs in Setlists, and to the stage\'s screen with the words. Each song is set up with its own speed, drums and band: Levora knows how about 200 well-loved songs usually go, and guesses for the others from their words. Change it with "Sound" and the tempo, set how long each chord lasts, and open "Bars for the band" to correct single bars. The chorus comes back after each verse, and the band grows through the song. A chord book has no tune in it: the band plays under your singers, not the melody. Verses without chords of their own borrow them from the first verse. Rehearse a song before you play it in a service. A PDF that is only pictures of pages cannot be read.' },
          { kind: 'p', text: 'Add songs › Praise songs lists 40 African praise songs by title. They come without words, because the words belong to their writers. Tap one and paste the words your church may use. They stay on this computer, and Levora can then show the song and listen for it.' },
          { kind: 'tip', text: 'Words are kept on this computer and work without internet. They are part of a full backup (Settings), which is also how to move them to another computer.' }
        ]
      },
      {
        heading: 'From a pedal or a phone',
        blocks: [
          { kind: 'p', text: 'A USB page-turner pedal works as it is. For a MIDI pedal, open Mixer › Controllers, tap "Next words", then press the pedal. A phone that controls the stage shows the words with a large Next button while the screen is on.' },
          { kind: 'p', text: 'While the screen is on, Play and Count In from a pedal or phone do nothing, so the band cannot start by accident. To have Levora play with the words, use the Live Stage instead: one page takes the projector over from the other.' }
        ]
      }
    ]
  },
  {
    id: 'setlists',
    title: 'Songs and services',
    summary: 'The song library, arrangements, chords, services, rehearsal and history.',
    category: 'prepare',
    screen: 'setlists',
    sections: [
      {
        heading: 'Songs',
        blocks: [
          {
            kind: 'p',
            text: 'Each song keeps its tempo, time signature, key, starting feel and intensity, how it ends, notes, and an arrangement of sections. "Add the example songs" fills an empty library so you can try things.'
          },
          {
            kind: 'list',
            items: [
              'Sections repeat a set number of times, or "hold" until you move on (for spontaneous moments).',
              'Chords are typed per section with | between bars, for example "G D | Em C". Levora shows the key they are in, and "Use" fills it in.',
              'Transpose the whole song a semitone at a time, chords and key together.'
            ]
          }
        ]
      },
      {
        heading: 'Services',
        blocks: [
          {
            kind: 'p',
            text: 'A service is the running order for a day: songs, spontaneous worship and notes. Start from a template (Templates tab) or from empty; the slots still to fill are counted at the top. Under each item, choose how it leads into the next: stop, hold a pad, or go straight on. Load on stage sends it to the Live Stage. Services can be exported and imported as .levoraset files to share them.'
          }
        ]
      },
      {
        heading: 'Rehearsal and history',
        blocks: [
          {
            kind: 'p',
            text: 'Rehearsal mode slows a song to a chosen percentage and keeps it out of the history. The History tab lists each song played on stage with its service, length, tempo and how it ended.'
          }
        ]
      }
    ]
  },
  {
    id: 'grooves',
    title: 'Grooves and patterns',
    summary: 'Choose grooves from the library and write your own in the Pattern Editor.',
    category: 'prepare',
    screen: 'groove-library',
    sections: [
      {
        heading: 'Groove Library',
        blocks: [
          {
            kind: 'p',
            text: 'Sixty-four built-in grooves in twelve styles: contemporary worship, Nigerian praise, Yoruba, Igbo, African, Ghanaian, South African, American and Caribbean gospel, hymns, prophetic worship and celebration. Tap a style to see its grooves, then narrow them by feel and time signature. The bars at the right choose how full they sound. They are programmed patterns written for Levora, not recordings.'
          },
          {
            kind: 'steps',
            items: [
              'Find a groove and press play to hear it. Tap its name for details and to edit it.',
              'Press Worship or Praise beside the stage icon to put it on the Live Stage for its time signature.',
              'The stage now plays it whenever that feel is chosen.'
            ]
          }
        ]
      },
      {
        heading: 'Pattern Editor',
        blocks: [
          {
            kind: 'p',
            text: 'Press play and paint: drag across a drum to add notes, or over notes to take them off. Each picture along the top is a part (intro, Main A and B, fills, break, ending). The five bars under a drum say how full the band must be before it joins in, and the tall bars at the top let you hear that. Levora\'s own grooves stay safe: your first change makes a copy. The folder button starts a new groove or brings in a MIDI file.'
          }
        ]
      }
    ]
  },
  {
    id: 'marketplace',
    title: 'The Marketplace',
    summary: 'Hear, add and share packs of kits, grooves and keys sounds.',
    category: 'prepare',
    screen: 'marketplace',
    sections: [
      {
        heading: 'Adding a pack',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press play on a cover. The band plays through the pack, and your own kit comes back when it stops. Listening is off while the stage is playing.',
              'Open the pack and press Add. It is free, and works without the internet.',
              'Kits appear in Drum Studio, grooves under From packs in the Groove Library, and keys sounds on the Packs shelf in Keys Studio.',
              'Put on stage uses its kit and grooves on the Live Stage. Undo puts back what you had.'
            ]
          },
          {
            kind: 'p',
            text: 'Remove takes a pack away. Any kit or groove you have changed stays. The packs are kits shaped from Levora\'s own drums and grooves programmed for Levora, not recordings of other players.'
          }
        ]
      },
      {
        heading: 'Sharing your own',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press Make a pack. Choose a cover, a name, and which of your kits, grooves and saved keys sounds go in.',
              'Press Save the pack. You get one file to send any way you like.',
              'The other church opens Marketplace and presses Open a pack. They can listen before they add it.'
            ]
          },
          {
            kind: 'p',
            text: 'Recordings in your kits and keys sounds go with the pack; a sound with a microphone on it holds one. Only share recordings you made or have permission to pass on.'
          }
        ]
      }
    ]
  },
  {
    id: 'keys-studio',
    title: 'Playing the keys',
    summary: 'Play piano, organ and strings by hand, or lead with one finger.',
    category: 'sound',
    screen: 'keys-studio',
    sections: [
      {
        heading: 'Keys Studio',
        blocks: [
          {
            kind: 'p',
            text: 'Touch the keys, or type A to L on your computer (Z and X move lower and higher, Space is the sustain pedal). Pressing nearer the front of a key plays it louder.'
          },
          {
            kind: 'p',
            text: 'To play from a phone or iPad, press "Phone or iPad" and scan the code. The keyboard opens there, with the scenes, Sustain, and − and + to move lower and higher. Keep Keys Studio open while you play. The sound comes from the computer.'
          }
        ]
      },
      {
        heading: 'Layers, scenes and the big knob',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a scene: Prayer, Verse, Chorus or Big Finish (keys C, V, B and N). Notes you are holding ring on, so the change is smooth.',
              'The pictures under the piano are the layers of the open scene, up to eight. Tap Mix for a fader for each one, tap + to add one, or tap its picture to choose from 28 sounds in three drawers: Keys, Soft and Synth. A fourth drawer, Mine, holds sounds you make. Concert grand is the most lifelike piano: play softly and it is a soft recording, not a loud one turned down. Vintage electric is round when you play softly and barks when you hit it hard.',
              'The button under a fader gives that sound to all the keys, your left hand or your right hand. Blue and pink lines on the keys show which is which, and your notes glow in the same colors.',
              'With a grand piano open, reach inside it: drag across the strings to strum them, tap the black dampers to let every note ring, and drag the tuning pins to tune your keys to another piano. Double-click the pins to go back to A 440. The band stays at A 440.',
              'With an organ open, press its tabs to add or take away pipes: Deep sounds an octave lower, Bright two octaves higher, and Swirl spins the speaker. Notes you are holding change too.',
              'With any other sound open, turn the eight knobs on the synth to shape it, from Bright to Warmth. The left buttons make it move and the right ones play your keys in a rhythm. Tap a lit button again to stop it. These controls belong to the first sound in your layers.',
              'Turn up Fullness to go from soft and warm to full and bright. Layers marked with a wave come in as you turn it.',
              'Pitch bends the notes and springs back. Mod adds vibrato, or spins the organ speaker faster.'
            ]
          },
          {
            kind: 'p',
            text: 'What you change is kept in that scene. The round arrow beside the scenes puts the current one back as it came.'
          }
        ]
      },
      {
        heading: 'Ready-made sounds',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap the picture at the top left of the piano to see 39 sounds made for prayer, worship, praise, African, big and synth moments. Tap one to load it into the open scene and hear it. "Just the Grand", the first one, is the concert piano on its own.',
              'Undo brings back what was there before. Save keeps the sound you have now under Mine.',
              'With a song on the stage, turn on This song to give that song four scenes of its own. They open with the song, and your usual scenes stay as they were.'
            ]
          }
        ]
      },
      {
        heading: 'Synth sounds',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Open a layer and tap Synth. The nine sounds with glowing lines are made live as you play: 80s and 90s electric pianos, glassy bells, wide pads, brass, strings, a gliding lead and a bass.',
              'Tap Shape, which every sound has. Bright opens the sound, Soft start lets it swell in, Ring on keeps it going after you let go, and Glide slides from note to note.',
              'Glide lead and Synth bass play one note at a time. Hold one key and press another to slide between them.',
              'As it was made puts all four dials back.'
            ]
          }
        ]
      },
      {
        heading: 'Your keyboard\'s own faders and knobs',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Connect your keyboard, tap Touch, then Faders.',
              'Press "Set up" beside Faders and move each fader on your keyboard, one after another, from the left. Do the same for Knobs.',
              'Faders set how loud each layer is. Knobs turn Bright, Space or Echo: you choose which.',
              'When a fader is not where the screen says, a green line shows where it is. Move it to the screen\'s fader and it takes over, so the sound never jumps.'
            ]
          }
        ]
      },
      {
        heading: 'Record your part',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press Record, then "Record with the band". The band counts in and plays, and its own keys rest. Or choose "On my own": it starts with your first note.',
              'Press Finish. Your take appears in the list. Press play to hear it back.',
              'Turn on "Give to band". From then on the band plays your part in that song, on the Live Stage too. It follows the sections, the tempo and the key.',
              'A part you recorded on your own goes round and round in the song on the stage.'
            ]
          },
          { kind: 'p', text: 'A song has one part at a time. Turn it off and the band\'s own keys come back. To quieten the part, turn down Keys in the Mixer (Organ, for organ sounds). Panic stops everything.' }
        ]
      },
      {
        heading: 'Make a sound of your own',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a layer picture, then Mine, then "Make a sound".',
              'Record one note with a microphone, or choose a sound file. Levora trims it and finds its note. If the note is wrong, change it with − and +.',
              'Choose "Rings out" for a bell or guitar, or "Keeps going" for a voice or flute.',
              'Add more notes, high and low, to keep it natural across the keyboard. Name it and press Save.'
            ]
          },
          { kind: 'p', text: 'Use recordings you made or have the right to use. Your parts and your own sounds are in Levora\'s backups. A sound goes to another church only if you put it in a pack.' }
        ]
      },
      {
        heading: 'Effects and rhythm',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a layer picture, then Effects. Space is the room, Echo repeats in time with the song, Width spreads the sound and Warmth rounds it.',
              'Under the dials, choose a movement: Breathe, Pump, Chop, Open or Sway. It moves with the beat.',
              'Tap Rhythm and hold a chord: Levora plays it for you as a ripple, a roll, a highlife line and more. The pictures show what each one plays.',
              'With the band playing, rhythms lock to its beat. On your own, they start with your first key at the tempo on the stage.'
            ]
          }
        ]
      },
      {
        heading: 'One-finger chords',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose the key. When a song is on the stage, Levora starts in its key.',
              'Hold one of the large buttons, or keys 1 to 8, for a full two-handed chord. The button for the chord the song is on is ringed in green.',
              'Turn on Hold and a chord keeps sounding until you tap the next one.',
              'Follow plays along by itself: keep it down and your chords change with the song.'
            ]
          }
        ]
      },
      {
        heading: 'Watch and learn',
        blocks: [
          {
            kind: 'p',
            text: 'Press Play and the keys light up in green as the band plays them. Your own notes are gold, so you can see when your hands match.'
          }
        ]
      },
      {
        heading: 'Touch',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press Touch above the keys. Light, Medium or Firm sets how hard your MIDI keyboard has to be played.',
              'The pedal picture follows your foot. If your pedal and keyboard send the whole travel, rest it half way and piano notes fade sooner instead of stopping. An on-off pedal works as before.',
              'With the Concert grand, Ringing sets how much its other strings sing along while the pedal is down or keys are held, and Key noise sets how much you hear of the keys and the pedal. Turn either down to nothing for a cleaner sound.'
            ]
          }
        ]
      },
      {
        heading: 'A real keyboard',
        blocks: [
          {
            kind: 'p',
            text: 'Plug in a MIDI keyboard and tap "Connect a keyboard". While Keys Studio is open it plays the keys, with its wheels, sustain pedal and expression pedal, and its first four program buttons change the scene; on other screens it goes back to playing the drums. Its drum pads stay drums all the time, as long as they send on another channel than the keys: Drum Studio › Pads finds out for you. Controls you mapped still work, and Panic silences your playing too. When the keyboard\'s name tells its size, as with an MPK mini, an amber line under the piano shows which keys it is on. Press its octave buttons, play a note, and the line moves there.'
          }
        ]
      }
    ]
  },
  {
    id: 'guitar-studio',
    title: 'Playing guitar',
    summary: 'Play electric, acoustic and nylon guitar, with pedals, a capo and strumming.',
    category: 'sound',
    screen: 'guitar-studio',
    sections: [
      {
        heading: 'Guitar Studio',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose Electric, Acoustic or Nylon, then one of its sounds under the neck.',
              'Tap a chord (keys 1 to 8). Levora puts the fingers on the neck, the way a guitarist holds it.',
              'Swipe across the strings on the body to strum it yourself, or press ↓ and ↑. Near the bridge the strings are muted.',
              'Or choose a strumming, such as Worship, Finger picking or Highlife. Tap a chord and Levora strums it, in time with the band or at the stage tempo.'
            ]
          },
          {
            kind: 'p',
            text: 'Follow appears when the song has chords for the band: tap it once and your chords change with the song. With Hold on, a chord goes on until you tap the next one. Space silences the guitar.'
          }
        ]
      },
      {
        heading: 'Solos',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a string on the neck to play that note. Slide along the string to slide the note, or push it up or down to bend it.',
              'Turn on Safe notes to see the notes that always fit the key. The orange ones are home.',
              'The letters A to L play safe notes from the computer keyboard.'
            ]
          },
          {
            kind: 'p',
            text: 'A MIDI keyboard plays the guitar too while this screen is open, with its bend wheel and sustain pedal.'
          }
        ]
      },
      {
        heading: 'Pedals, knobs and capo',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press the switch on a pedal to turn it on, and drag its knob for more or less. Echo keeps time with the song.',
              'Swell makes every note fade in, for soft moments.',
              'On the electric, drag Gain and Tone on the body itself, and tap the pickup switch: warm, both, or bright.',
              'Press + beside No capo to move the capo up. When another place makes the chords of your key easier, an Easy button shows it.'
            ]
          },
          {
            kind: 'p',
            text: 'The guitar has its own Guitar channel in the Mixer. The guitar played by the band itself is separate, and guitar parts cannot be recorded yet.'
          }
        ]
      }
    ]
  },
  {
    id: 'sax-studio',
    title: 'Playing saxophone',
    summary: 'Play alto, tenor and soprano, ask Levora for a phrase, or let it take a solo.',
    category: 'sound',
    screen: 'sax-studio',
    sections: [
      {
        heading: 'Sax Studio',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose Alto, Tenor or Soprano, then one of its sounds under the horn.',
              'Touch the horn above one of the dots to play that note. The orange dots are home.',
              'Slide sideways to join the notes, as a player does in one breath. Move your finger up to blow harder, down for softer.',
              'The letters A to L play too. Hold Shift for a strong note, and press ↑ or ↓ while a note sounds for more or less breath. Space silences the saxophone.'
            ]
          },
          {
            kind: 'p',
            text: 'Safe notes shows only the notes that fit your key, and the key follows the song. Turn it off to have every note. A MIDI keyboard plays the saxophone too, with its bend and vibrato wheels; a breath controller or expression pedal is your breath.'
          }
        ]
      },
      {
        heading: 'Levora plays',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap Answer, Rise, Fall, Swell, Run, Riff, Shout or Ending (keys 1 to 8). Levora plays that phrase in your key, in time with the band.',
              'Choose a style for it: Worship, Smooth, Gospel, Highlife or Praise.',
              'Tap Solo (key 0) and Levora goes on by itself, following the chords of the song, until you tap it again or play a note yourself.'
            ]
          },
          {
            kind: 'p',
            text: 'With two or three saxophones, the others join in harmony under every note, yours and Levora\'s.'
          }
        ]
      },
      {
        heading: 'Pedals and knobs',
        blocks: [
          {
            kind: 'p',
            text: 'Press the switch on Vibrato, Growl, Echo or Reverb to turn it on, and drag its knob for more or less. Tone goes from warm to bright. The saxophone has its own Sax channel in the Mixer. Its parts cannot be recorded yet.'
          }
        ]
      }
    ]
  },
  {
    id: 'trumpet-studio',
    title: 'Playing trumpet',
    summary: 'Play it open or muted, ask Levora for a phrase, or let it take a solo.',
    category: 'sound',
    screen: 'trumpet-studio',
    sections: [
      {
        heading: 'Trumpet Studio',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose Open, Straight mute or Harmon mute, or tap the bell to change it. Then choose one of its sounds under the trumpet.',
              'Touch the trumpet above one of the dots to play that note. The orange dots are home, and the valves go down as a player presses them.',
              'Slide sideways to join the notes in one breath. Move your finger up to blow harder, down for softer.',
              'The letters A to L play too. Hold Shift for a strong note, and press ↑ or ↓ while a note sounds for more or less breath. Space silences the trumpet.'
            ]
          },
          {
            kind: 'p',
            text: 'Safe notes shows only the notes that fit your key, and the key follows the song. A MIDI keyboard plays the trumpet too, with its bend and vibrato wheels; a breath controller or expression pedal is your breath.'
          }
        ]
      },
      {
        heading: 'Levora plays',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap Answer, Rise, Fall, Swell, Fanfare, Riff, Shout or Ending (keys 1 to 8). Levora plays that phrase in your key, in time with the band.',
              'Choose a style for it: Worship, Smooth, Gospel, Highlife or Praise.',
              'Tap Solo (key 0) and Levora goes on by itself, following the chords of the song, until you tap it again or play a note yourself.'
            ]
          },
          {
            kind: 'p',
            text: 'With two or three trumpets, the others join in harmony under every note, yours and Levora\'s.'
          }
        ]
      },
      {
        heading: 'Pedals and knobs',
        blocks: [
          {
            kind: 'p',
            text: 'Wah moves a rubber cup over the bell with every note, so it opens like a voice. Vibrato, Echo and Reverb have a switch and a knob too, and Tone goes from warm to bright. The trumpet has its own Trumpet channel in the Mixer. Its parts cannot be recorded yet.'
          }
        ]
      }
    ]
  },
  {
    id: 'drum-kits',
    title: 'Drum kits and sounds',
    summary: 'Play and tune the kit, load your own WAV samples, and share kits.',
    category: 'sound',
    screen: 'drum-studio',
    sections: [
      {
        heading: 'Finding the studios',
        blocks: [
          {
            kind: 'p',
            text: 'Press Studios in the menu, then a picture: Drum Studio, Keys Studio, Guitar Studio, Sax Studio, Trumpet Studio or AI Studio. Press Studios again to go back and choose another.'
          }
        ]
      },
      {
        heading: 'Drum Studio',
        blocks: [
          {
            kind: 'p',
            text: 'Tap a drum on the kit, or one of the 16 pictures under it, to hear it and choose it. The letter on each picture plays it from the keyboard. Soft, Medium and Hard let you hear the drum at each strength. Under Shape, set its pitch, loudness, side (left or right) and ring. The arrow beside a setting puts it back. The kit you choose here is the one your band plays. "Wooden kit" and "Glass kit", in the corner of the picture, change how it looks, not how it sounds.'
          }
        ]
      },
      {
        heading: 'Real drum pads',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Plug in your pads, or a keyboard that has them. In Drum Studio press "Connect pads", then "Set up my pads".',
              'Hit each pad once as its picture lights up, then press any piano key. Pad 1 becomes the kick, pad 2 the snare, and so on.',
              'To change one, hit the pad, then tap the drum you want in the row below.'
            ]
          },
          {
            kind: 'tip',
            text: 'If a pad does nothing, it may be sending controls instead of notes: press the CC button beside the pads. If Levora says your pads send the same notes as your keys, choose another program on the keyboard. On an Akai MPK mini, hold PROG SELECT and hit pad 2, then set up again.'
          }
        ]
      },
      {
        heading: 'Play on a phone or iPad',
        blocks: [
          {
            kind: 'steps',
            items: [
              'In Drum Studio or Keys Studio, press "Phone or iPad".',
              'On the phone, on the same Wi-Fi, scan the square code with the camera. The drums or keys open at once, with nothing to install.',
              'Play with as many fingers as you like. The middle of a pad is louder than its edge.'
            ]
          },
          {
            kind: 'p',
            text: 'The sound comes from the computer, never from the phone. The drums play from any page of Levora; the keys need Keys Studio to be open. If the phone leaves or loses the Wi-Fi, the notes it held are let go. To stop a phone from playing, remove it on Team Screens. This needs the desktop app, and works without internet.'
          },
          {
            kind: 'tip',
            text: 'The top of the phone shows the delay from finger to computer sound. Pads, slow chords and percussion feel fine; for fast drumming or piano runs, a USB keyboard or drum pad is quicker. Bluetooth speakers add much more delay, so use a cable.'
          }
        ]
      },
      {
        heading: 'Your own sounds',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a drum, then Sounds, then "Use my own sound" and choose a WAV file. You can also drag files straight onto any drum. The built-in kit is never changed: Levora makes a copy for you.',
              'Add several sounds to one drum and they take turns, so repeated hits do not sound robotic. "Soft and hard hits" gives each strength its own sounds.',
              'Every sound you add is kept under "My sounds", ready for any other drum. "Back to the built-in sound" undoes it.'
            ]
          },
          {
            kind: 'warn',
            text: "Only use samples you are licensed to use. Levora's built-in sounds are synthesized, so they can be shared freely."
          },
          {
            kind: 'p',
            text: 'The Kits button makes, copies, renames, shares and deletes kits. "Share this kit" saves a .levorakit file to give to another church, with every sound inside. "Open a kit file" checks the file is complete and undamaged before adding it.'
          }
        ]
      }
    ]
  },
  {
    id: 'studio',
    title: 'Rehearse',
    summary: 'Play with the whole band on one stage, record it and listen back.',
    category: 'prepare',
    screen: 'studio',
    sections: [
      {
        heading: 'Play with the band',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose Free play, a song or a service at the top.',
              'In free play, tap Worship or Praise, then tap a groove. The star keeps a groove at the front of the row.',
              'If the stage says "Give the band chords", tap it, then tap a key and a set of chords. Bass, keys, organ and guitar have nothing to play until they have chords.',
              'Press the big Play button at the foot of the screen, or Count in for a bar of clicks first.',
              'Tap an instrument on the stage to add it or rest it. Those in the light are in the band.'
            ]
          },
          { kind: 'p', text: 'Each instrument moves with the notes you hear. The large letter at the top is the chord being played now, and the lines of lights at the foot of the stage show the drums in this bar. Tap a drum to hear it, or drag the kit to turn it.' },
          { kind: 'p', text: 'Tap a part of the song to go there. The arrows beside the bars build the music up or bring it down. Fill and Ending come in at the next good moment. A song or service brings its own grooves.' }
        ]
      },
      {
        heading: 'Guitar, sax and trumpet',
        blocks: [
          { kind: 'p', text: 'These three join the band here, with the sound you last chose in their own studios. The guitar keeps the rhythm. The horns leave the verses to the singers, take turns answering, and come together for a big chorus. Sax solo and Trumpet solo put one of them in front; tap again to go back. Horn hit makes them shout on the next beat.' },
          { kind: 'tip', text: 'They are for rehearsal only. When you open the Live Stage they leave, so they never play in a service.' }
        ]
      },
      {
        heading: 'Record and listen back',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Press Record on the stage. It records what the house hears, without the click and without any microphone.',
              'Press it again to stop, or stop the band and the recording ends by itself after the last chord.',
              'Tap the headphones to listen back. Tap the picture of the sound to jump to a place, tap the name to change it, or save the recording as a file for a phone.'
            ]
          },
          { kind: 'p', text: 'Recordings stay on this computer, up to 20 minutes each. They are not part of a backup, so save the ones you want to keep as files. Recordings longer than 12 minutes are saved as WebM files, which some phones cannot play.' }
        ]
      }
    ]
  },
  {
    id: 'ai-studio',
    title: 'AI Studio',
    summary: 'Make an instrumental from a style and a band, on this computer.',
    category: 'sound',
    screen: 'ai-studio',
    sections: [
      {
        heading: 'Make a take',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Tap a style, then tap the players you want.',
              'Set the tempo, key and length, and press Make music. Levora starts the music maker by itself, then makes your take. It can take several minutes.',
              'Press play on the record to hear it. Save it before closing Levora, or choose Split and mix to work on the instruments.'
            ]
          },
          { kind: 'p', text: 'It needs the music maker installed, about 10 GB of free disk space and enough free memory; Levora says so if there is too little. It makes instrumentals and does not sing. Prefer to write? "Use your own words" shows the description, and you can change it or paste your own. The bar under it shows how much the music maker can read; if it is too long, "Trim to fit" shortens it, and "Bring my words back" undoes that. Stop the Live Stage first: nothing here plays during worship.' }
        ]
      }
    ]
  },
  {
    id: 'beat-band',
    title: 'Beat & Band',
    summary: 'Make a song for the band, from a style, a groove, a recording or a carol.',
    category: 'sound',
    screen: 'beat-band',
    sections: [
      {
        heading: 'Make a song',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Choose where to start: Full band, Single groove, My recording or Christmas. Then tap a picture. Tap it again for a new version.',
              'Press the round play button at the bottom. Tap a part of the song map to practise it on repeat.',
              'Set the key, tempo and energy. Tap a player to add or rest them, turn the knob for level, and use the headphones to hear one alone.',
              'Save keeps the song. Put on stage saves it and makes it the song on the Live Stage, with this band.'
            ]
          },
          { kind: 'p', text: 'Chords, the drum pattern and the notes for each player are there when you want them: open them at the bottom of the page. You can paste a whole chord line, such as C | G | Am | F, into any chord box.' }
        ]
      },
      {
        heading: 'Start from a recording',
        blocks: [
          { kind: 'p', text: 'Split a song gives drums, bass, voices and everything else their own level. You can put a new band around it, save any part, or give its chords to the band. It works best with steady 4/4 songs up to 10 minutes and can take longer than the song. Your recording stays on this computer. Only use music you have the right to use.' }
        ]
      }
    ]
  },
  {
    id: 'mixer',
    title: 'Mixer, outputs and controllers',
    summary: 'Balance every instrument, send a click to the musicians, and use pedals and pads.',
    category: 'sound',
    screen: 'mixer',
    sections: [
      {
        heading: 'Mixer',
        blocks: [
          {
            kind: 'p',
            text: 'Each drum group and each musician has a strip with a fader, a pan knob, mute and solo (the headphones). Touching a fader never makes the level jump: it moves from where it is. Double-click a fader or knob to reset it.'
          },
          {
            kind: 'list',
            items: [
              'Tap a name to open its tone. Pull the dots on the curve up or down; the middle dot also moves sideways. Room and Echo add space, and Even out tames loud hits.',
              'Tap Room to change the size of the room and the echo.',
              'Tap Master for the speaker guard: the loudest level Levora will ever send.',
              'The ready-made mixes along the top suit different rooms. "Put it back" undoes the last one you loaded, and "Save mix" keeps your own.'
            ]
          }
        ]
      },
      {
        heading: 'Outputs',
        blocks: [
          {
            kind: 'p',
            text: 'Choose how Levora is connected and the picture shows where every sound goes. One cable sends everything to the desk. Split cable puts the house on the left and the click on the right. Audio interface gives the house and the musicians their own outputs, and needs four or more.'
          },
          {
            kind: 'tip',
            text: 'Press Test on the house and the musicians before the service, and turn Click off in the house so the congregation never hears it. If the chosen device is unplugged, Levora falls back to the system default and says so.'
          }
        ]
      },
      {
        heading: 'Controllers',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Turn MIDI on and connect a foot pedal, pad or keyboard. Its name appears at the top.',
              'Tap a pedal on the pedalboard (Play, Fill, Build…), then press the real pedal or key. Its light comes on.',
              'Tap a drum pad to hear it, then "Choose its pad" and hit the pad you want for it.'
            ]
          },
          { kind: 'p', text: 'Computer keys can be assigned the same way. Esc always stays Panic.' }
        ]
      }
    ]
  },
  {
    id: 'team-screens',
    title: 'Team Screens',
    summary: 'Chords, a countdown and your messages on the musicians’ own tablets, and Levora’s tempo for other software.',
    category: 'perform',
    screen: 'team-screens',
    sections: [
      {
        heading: 'Put a tablet on a music stand',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Team Screens: press "Add a phone or tablet".',
              'On each tablet or phone, on the same Wi-Fi, scan the square code with the camera. Or open the address shown and type the number.',
              'Tap what you play, then "Open my chart". The tablet is remembered: next week, open the same page.'
            ]
          },
          {
            kind: 'p',
            text: 'It shows the chord now, the chord after it, every bar of this section, and what is next with a countdown in bars and then beats. Chords come from the song (Setlists) and move with the band’s key. A tablet can only watch unless you let it control the stage. This needs the desktop app, and works without internet.'
          },
          {
            kind: 'tip',
            text: 'Guitar with a capo, trumpet or saxophone? Choose it at the top right of the tablet and the chords are written for that instrument. Set the tablet’s own screen to stay on.'
          }
        ]
      },
      {
        heading: 'Send a message',
        blocks: [
          {
            kind: 'p',
            text: 'Tap a few words such as "Softer" or "Last time", or type your own: on Team Screens, on the Live Stage (Message, once a tablet has joined) or on a phone that controls the stage. It fills every tablet. Each musician taps it away, and Levora shows who has seen it. After 45 seconds it goes by itself.'
          }
        ]
      },
      {
        heading: 'Keep other software in time',
        blocks: [
          {
            kind: 'p',
            text: 'In Mixer › Controllers, under "Tempo for other software", tap a MIDI output. Levora sends MIDI clock: the tempo from the count-in on, Start on the first downbeat and Stop when the band stops. In the other program, choose to follow external MIDI clock. For a program on the same computer you also need a virtual MIDI cable. Levora leads; it does not follow another program’s tempo. In 6/8 and 12/8 the other program counts quarter notes, so its number is one and a half times Levora’s.'
          }
        ]
      }
    ]
  },
  {
    id: 'remote',
    title: 'Phone remote',
    summary: 'Control the stage, or just watch it, from phones on the church Wi-Fi.',
    category: 'perform',
    screen: 'settings',
    sections: [
      {
        heading: 'Pair a phone',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Settings › Phones: turn on the phone remote.',
              'Press "Pair a phone". On the phone (on the same Wi-Fi), open the address shown and enter the pairing code.',
              'Choose what it can do: control the stage (play, stop, build…), or watch only (the song, section and beat; good for musicians).'
            ]
          },
          {
            kind: 'p',
            text: 'Paired phones are remembered until you forget them. Repeated wrong codes lock pairing for a while, and the remote only works on the local network, never across the internet. It needs the desktop app.'
          }
        ]
      }
    ]
  },
  {
    id: 'ai',
    title: 'The AI drummer',
    summary: 'Recommendations, live listening and spoken cues, with you always in charge.',
    category: 'band',
    screen: 'ai-assistant',
    sections: [
      {
        heading: 'Modes',
        blocks: [
          {
            kind: 'list',
            items: [
              'Off: nothing changes on its own (the default).',
              'Suggest: ideas appear on the stage, and you tap "Do it".',
              'Auto: it makes the change itself, within the limits you set (confidence needed, furthest tempo change).'
            ]
          },
          {
            kind: 'p',
            text: 'Whatever you press wins over the AI. It goes quiet after Stop or Panic and never overrides them. Everything it does is listed under What the AI did.'
          }
        ]
      },
      {
        heading: 'Listening',
        blocks: [
          {
            kind: 'p',
            text: 'With an input chosen, Levora follows the live tempo and the energy of the room, and can follow the chords a live player plays. A line from the keyboard or desk works better than a microphone in the room.'
          }
        ]
      },
      {
        heading: 'Spoken cues',
        blocks: [
          { kind: 'p', text: 'On the Voice cues tab, tap a cue or type a phrase to try it.' },
          {
            kind: 'keys',
            rows: [
              ['"One more time"', 'Repeat the section'],
              ['"Take it higher"', 'Build'],
              ['"Bring it down"', 'Bring down'],
              ['"Everybody clap"', 'Praise feel'],
              ['"Let\'s worship"', 'Worship feel'],
              ['"Hold it"', 'Break'],
              ['"Let\'s finish"', 'Ending']
            ]
          },
          {
            kind: 'warn',
            text: 'Spoken cues need a speech recognizer. Levora has no offline one yet; where the system provides one, it may send audio to an online service. Everything else the AI does stays on this computer.'
          }
        ]
      }
    ]
  },
  {
    id: 'band',
    title: 'The virtual band',
    summary: 'Bass, keys, organ and percussion that follow the drummer and the chords.',
    category: 'band',
    screen: 'musicians',
    sections: [
      {
        heading: 'The musicians',
        blocks: [
          {
            kind: 'list',
            items: [
              'Bass: follows the kick and the chords, from simple roots to gospel runs.',
              'Keys: piano, electric piano, pads or strings, from held chords to comping as the intensity rises.',
              'Organ: a drawbar organ with a rotary speaker, for worship swells or gospel stabs.',
              'Percussion: talking drum, congas, bongos, shekere and djembe, in worship, gospel, highlife and African ensembles. It needs no chords.'
            ]
          },
          { kind: 'p', text: 'Every musician is off until you choose it: tap the power button on its picture. A picture in colour is playing; a grey one is off. The sounds are synthesized for now.' }
        ]
      },
      {
        heading: 'Signature sounds',
        blocks: [
          {
            kind: 'p',
            text: "Fourteen arrangements with instruments made for Levora: kora, kalimba, balafon, log drum, clay pot, choir, church claps and stamping feet. Eight are African praise and six are worship. On the Musicians screen, open Signature sounds and tap a cover to hear it with a full band. The stage button opens it on the Live Stage, and + plays its instruments over every song. They are also in the song library under Signature."
          },
          {
            kind: 'p',
            text: 'To use the instruments with another song, tap its picture under Signature on the Live Stage (in Stage mode, open Tools). It follows the chords, meter and intensity, and can be changed while the band plays. Its level is under Levels. Without chords, only the claps, stamps and drums play.'
          }
        ]
      },
      {
        heading: 'Playing together',
        blocks: [
          {
            kind: 'p',
            text: "All musicians share the drummer's clock and the song's chords. When piano and organ both play, the organ holds higher chords and the keys' pad steps aside. With \"Follow me\", the band plays the chords a live keyboard or guitar plays instead of the chart."
          }
        ]
      },
      {
        heading: 'Key',
        blocks: [
          {
            kind: 'p',
            text: "Move the whole band with −½ and +½ on the Band strip. If the input hears the leader in another key, Levora suggests the move; it never moves the band on its own."
          }
        ]
      }
    ]
  },
  {
    id: 'backup',
    title: 'Backups and recovery',
    summary: "Keep the church's library safe and get it back after a disaster.",
    category: 'care',
    screen: 'settings',
    sections: [
      {
        heading: 'Automatic backups',
        blocks: [
          {
            kind: 'p',
            text: 'Levora backs up everything once a day when it has changed, never while playing, into the backups folder (Settings › Backup): songs, services, kits, grooves, keys scenes, recorded parts, your own sounds and settings. It keeps the number you choose; backups you save yourself are never removed.'
          },
          {
            kind: 'tip',
            text: 'Once a month, use "Save a backup…" to put a copy on a USB stick or in a cloud folder. A backup on the same computer does not help if the computer is lost.'
          }
        ]
      },
      {
        heading: 'Restore',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Install Levora on the new or repaired computer.',
              'Settings › Backup › "Restore from a file…", and choose the .levorabackup file.',
              'Check what it holds and press "Restore and restart". Your parts, keys scenes and sounds come back with the rest.'
            ]
          },
          {
            kind: 'p',
            text: 'The whole file is checked before anything changes, and the current library is saved first, so a restore can be undone from the backups folder. A backup made by an older Levora has no recorded parts, keys scenes or sounds of your own: the ones on the computer stay as they are.'
          }
        ]
      }
    ]
  },
  {
    id: 'updates',
    title: 'Installing and updating',
    summary: 'Install Levora, keep it up to date safely, and choose Stable or Beta.',
    category: 'care',
    screen: 'settings',
    sections: [
      {
        heading: 'Installing',
        blocks: [
          {
            kind: 'p',
            text: 'Run the installer for your computer. On Windows you can choose the folder, and uninstalling keeps the library. A test version that is not yet signed may show a Windows SmartScreen warning ("More info", then "Run anyway").'
          }
        ]
      },
      {
        heading: 'Updates',
        blocks: [
          {
            kind: 'p',
            text: 'When online, Levora checks every few hours (Settings › Updates & help). A new version downloads only when nothing is playing, and installs when Levora closes or when you press "Restart and update". It never restarts by itself, and never during a performance.'
          },
          {
            kind: 'tip',
            text: 'Keep the church computer on Stable. Use Beta on a rehearsal computer to try new versions first.'
          }
        ]
      }
    ]
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'No sound, delays, crackles, and getting help.',
    category: 'care',
    sections: [
      {
        heading: 'No sound',
        blocks: [
          {
            kind: 'list',
            items: [
              'Check the status bar shows "Audio running". If not, click anywhere in Levora: the system needs a first click before it allows sound.',
              'Settings › Sound: check the output device and the master volume.',
              'Mixer: check the master and channel faders, and that nothing is muted.',
              "Check the cable, the desk channel and the computer's own volume."
            ]
          }
        ]
      },
      {
        heading: 'Sound is late, or crackles',
        blocks: [
          {
            kind: 'list',
            items: [
              'Late (you press and hear it a moment after): choose Fast in Settings › Sound, and use a USB audio interface.',
              'Crackles: choose Safe in Settings › Sound, close other programs, plug the laptop in and set its power mode to best performance.',
              'Bluetooth speakers and headphones always add a delay; use a cable.'
            ]
          }
        ]
      },
      {
        heading: 'Something went wrong',
        blocks: [
          {
            kind: 'list',
            items: [
              'Press Panic, then Play. If the audio froze, Levora rebuilds it and keeps the musical position.',
              'If the library could not be opened, Levora uses its last good copy and says so in Settings › Updates & help.',
              'For help, use "Save a support report…" in Settings › Updates & help and send the file. It holds the version, setup and recent errors, not your songs or names.'
            ]
          }
        ]
      },
      {
        heading: 'Before every service',
        blocks: [
          {
            kind: 'steps',
            items: [
              'Plug the laptop into power, and turn off sleep, notifications and system sounds.',
              'Open the Live Stage and check the readiness line at the top.',
              'Play a few bars at low volume with the sound engineer.',
              'Load the service and Lock the stage.'
            ]
          }
        ]
      }
    ]
  }
]

/** Every searchable line of a guide, lower-cased, for the Help search. */
export function guideText(g: HelpGuide): string {
  const parts: string[] = [g.title, g.summary]
  for (const s of g.sections) {
    parts.push(s.heading)
    for (const b of s.blocks) {
      if (b.kind === 'p' || b.kind === 'tip' || b.kind === 'warn') parts.push(b.text)
      else if (b.kind === 'keys') parts.push(...b.rows.flat())
      else parts.push(...b.items)
    }
  }
  return parts.join('\n').toLowerCase()
}

/** Guides matching every word of the query, those with a word in the title first. */
export function searchGuides(query: string, guides: HelpGuide[] = GUIDES): HelpGuide[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return guides
  const inTitle = (g: HelpGuide): number => Number(words.some((w) => g.title.toLowerCase().includes(w)))
  return guides.filter((g) => words.every((w) => guideText(g).includes(w))).sort((a, b) => inTitle(b) - inTitle(a))
}
