import {fireEvent,render,screen} from '@testing-library/react'
import {it,expect,vi} from 'vitest'
import {PraisePanel} from '../../src/renderer/src/display/PraisePanel'
import {praiseTitles,savedPraise} from '../../src/renderer/src/display/praiseList'
import {africanSongs} from '../../src/renderer/src/live/repertoire'

it('loads each title as a standalone African song',()=>{
  expect(new Set(africanSongs.map(e=>e.song.id)).size).toBe(40)
  for(const [i,{category,song}] of africanSongs.entries()){
    expect(category.startsWith('African')).toBe(true)
    expect(song.title).toBe(praiseTitles[i].title)
    expect(song.grooves[song.feel]).toBeTruthy()
    expect(song.sections.map(s=>s.name)).toEqual(['Intro','Verse','Chorus','Outro'])
  }
})
it('keeps each numbered text with its own title and protects individual edits',()=>{
  localStorage.clear()
  const onLoaded=vi.fn()
  render(<PraisePanel song={praiseTitles[23]} busy={false} onLoaded={onLoaded}/>)
  const save=()=>{
    fireEvent.change(screen.getByLabelText('Bulk praise lyrics'),{target:{value:'[24]\nOne\nTwo\n[23]\nOther'}})
    fireEvent.click(screen.getByText('Save individual lyrics'))
  }
  save()
  expect(savedPraise()).toEqual({24:'One\nTwo',23:'Other'})
  localStorage.setItem('levora.words.v1.'+praiseTitles[23].title,'["","Edited"]')
  save()
  expect(onLoaded).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('status').textContent).toContain('24')
})
