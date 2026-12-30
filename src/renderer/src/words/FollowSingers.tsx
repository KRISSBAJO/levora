import type { Guess, Tune } from '@shared/ai/songFinder'
import type { TrackPage } from '@shared/ai/wordTracker'
import { useEffect, useRef, useState } from 'react'
import { listInputs, type InputDevice } from '../ai/listeningEngine'
import { Icon } from '../components/Icon'
import { Follower, SURE, type FollowState } from './follower'
import type { Place } from './sheets'

/** The microphone chosen on this computer. */
const MIC = 'levora.sheets.mic.v1'

interface Props {
  /** The song on the screen, or the one laid out when there is none yet. */
  song: string
  pages: TrackPage[]
  place: Place | null
  /** Every song that may be sung. */
  songs: Tune[]
  onTurn(place: Place): void
  /** Songs it may be, best first. */
  onGuesses(guesses: Guess[]): void
}
/** One button: Levora listens to the lead singer, finds the song and turns the slides. A hand on Next always wins. */
export function FollowSingers({ song, pages, place, songs, onTurn, onGuesses }: Props) {
  const [follow, setFollow] = useState<FollowState>({ state: 'off', note: '' })
  const [inputs, setInputs] = useState<InputDevice[]>([])
  const [mic, setMic] = useState(() => localStorage.getItem(MIC) ?? '')
  const turned = useRef<(page: number) => void>(() => {})
  /** Where the follower itself went: any other change of place came from a hand. */
  const own = useRef<Place | null>(null)
  turned.current = (page) => {
    own.current = { title: song, page }
    onTurn(own.current)
  }
  const heard = useRef<(guesses: Guess[], found: Guess | null) => void>(() => {})
  heard.current = (guesses, found) => {
    // The song already on the screen needs no finding, unless it has not begun or has ended.
    const here = found?.title === song && place && place.page < pages.length
    if (found && !here) {
      own.current = { title: found.title, page: found.page }
      onTurn(own.current)
      // Another song is followed as soon as it is on the screen.
      if (found.title === song) follower.current?.follow(pages, found.page)
    }
    onGuesses(found ? [] : guesses)
  }
  const follower = useRef<Follower | null>(null)
  follower.current ??= new Follower(setFollow, (page) => turned.current(page), (g, f) => heard.current(g, f))
  useEffect(() => () => follower.current?.stop(), [])

  const on = follow.state !== 'off'
  const words = JSON.stringify(pages)
  useEffect(() => {
    if (on) follower.current?.follow(pages, place ? place.page : -1)
  }, [on, song, words]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => follower.current?.know(songs), [songs])
  useEffect(() => {
    if (on && place && place !== own.current) follower.current?.chose(place.page)
  }, [place]) // eslint-disable-line react-hooks/exhaustive-deps

  const listen = (device: string): void => {
    void follower.current?.start(device).then(listInputs).then(setInputs, () => {})
  }
  const status = follow.state === 'starting' ? 'Getting ready…' : follow.state === 'off' ? follow.note : follow.seeking && !follow.singing ? 'Listening for a song' : !follow.singing ? 'Waiting for these words' : follow.sure >= SURE ? 'Following' : 'Finding the place'
  return (
    <div className="words-follow" data-hears={follow.state === 'on' && follow.singing}>
      <button type="button" aria-pressed={on} onClick={() => (on ? follower.current?.stop() : listen(mic))}><Icon name="mic" size={20} />Follow the singers</button>
      {follow.state === 'on' && <meter aria-label="Microphone level" min={0} max={1} value={Math.min(1, follow.level * 5)} />}
      {/* What went wrong is said at once; the rest is only news. */}
      <p role={follow.state === 'off' && follow.note ? 'alert' : 'status'}>{status}</p>
      {on && inputs.length > 1 && (
        <select aria-label="Microphone" value={mic} onChange={(e) => {
          setMic(e.target.value)
          try { localStorage.setItem(MIC, e.target.value) } catch { /* Kept until Levora closes. */ }
          listen(e.target.value)
        }}>
          {!inputs.some((i) => i.id === mic) && <option value={mic}>Usual microphone</option>}
          {inputs.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
        </select>
      )}
    </div>
  )
}
