import { useState } from 'react'
import type { Song } from '@shared/setlist'
import { Icon } from '../components/Icon'
import { ChordBookReview } from './ChordBookReview'
import { bookOf, type ChordSong } from './chordBook'
import { readPdf } from './pdfText'
import { saveChords } from './saveChords'

/** "Chord book" among the songs: choose a PDF, tick songs, and the band has their chords. */
export function ChordBookTile({ songs, save }: { songs: Song[]; save(song: Song): Promise<unknown> }) {
  const [found, setFound] = useState<ChordSong[] | null>(null)
  const [note, setNote] = useState('')
  const read = async (file: File): Promise<void> => {
    try {
      setNote('Reading…')
      setFound(bookOf(await readPdf(file, (n, of) => setNote(`Page ${n} of ${of}`)), file.name))
      setNote('')
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  return (
    <li>
      <label data-new className="cb-tile">
        <Icon name="folder" size={34} /><span><strong>Chord book</strong><small role="status">{note || 'PDF with chords over the words'}</small></span>
        <input type="file" accept=".pdf" aria-label="Upload a chord book" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void read(file) }} />
      </label>
      {found && <ChordBookReview found={found} have={songs.map((s) => s.title)} onClose={() => setFound(null)} onSave={async (chosen) => {
        try {
          setNote(await saveChords(chosen, songs, save, (q) => window.confirm(q)))
        } catch (e) {
          setNote((e as Error).message)
        }
        setFound(null)
      }} />}
    </li>
  )
}
