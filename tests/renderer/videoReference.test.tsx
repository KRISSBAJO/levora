import {it,expect} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import {VideoLibrary,watchLink} from '../../src/renderer/src/display/VideoReference'

it('keeps a canonical video reference separately for each song',()=>{
  render(<VideoLibrary/>)
  const field=()=>screen.getByPlaceholderText('Paste a YouTube video link') as HTMLInputElement
  fireEvent.change(field(),{target:{value:'https://youtu.be/abcdefghijk?si=foo'}})
  fireEvent.click(screen.getByText('Save link'))
  const choose=(value:string)=>fireEvent.change(screen.getByLabelText('Reference song'),{target:{value}})
  choose('2')
  expect(field().value).toBe('')
  choose('1')
  expect(field().value).toBe('https://www.youtube.com/watch?v=abcdefghijk')
  fireEvent.click(screen.getByText('Remove link'))
  expect(field().value).toBe('')
})
it('rejects invalid and unrelated URLs',()=>{
  for(const url of ['https://youtube.com.example/watch?v=abcdefghijk','javascript:alert(1)','https://youtu.be/no'])expect(watchLink(url)).toBe('')
})
