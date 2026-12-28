import {expect,it} from 'vitest'
import {parseSong,lyricSlides,beatSlide,alignRecording} from '../../src/renderer/src/display/importSong'
it('follows beat cues and returns to the first slide on repeat',()=>{
 const text='@1.1 First\nsecond line\n@3.2 Third'
 expect(beatSlide(text,4,4,3,1)).toBe('First\nsecond line')
 expect(beatSlide(text,4,4,3,2)).toBe('Third')
 expect(beatSlide(text,4,4,1,1)).toBe('First\nsecond line')
 expect(beatSlide('',4,4,1,1)).toBe('')
})
it('maps transcript timestamps to beats in the right section',()=>{
 const draft=alignRecording([{seconds:3.5,text:'Test'}],['Intro','Verse'],[2,4],3,120)
 expect(draft).toBe('[Verse]\n@1.2 Test')
 expect(beatSlide(parseSong(draft,['Intro','Verse'])[0].text,4,3,1,1)).toBe('')
})
it('maps pasted sections and preserves odd slide endings',()=>{
 const labels=['Intro','Verse 1','Verse 2','Bridge','Final verse','Outro']
 const blocks=parseSong('[Verse 1]\r\n[One](https://example.org/test)\\\r\nTwo\nThree\nVerse 2:\nFour\n[Bridge]\nFive   [Verse 3]\nSix',labels)
 expect(blocks.map(b=>b.target)).toEqual([1,2,3,4])
 expect(lyricSlides(blocks[0].text)).toEqual(['One\nTwo','Three'])
 expect(blocks[2].text).toBe('Five')
})
it('assigns repeated choruses in order and flags unknown sections',()=>{
 expect(parseSong('[Chorus]\na\n[Chorus]\nb\n[Tag]\nc',['Chorus','Verse','Chorus']).map(b=>b.target)).toEqual([0,2,-1])
})
import {lyrics,page,locate} from '../../src/renderer/src/display/frame'
it('cues two lines at a time and stays inside each verse',()=>{
 const verse=lyrics['Silent Night'][1]
 expect(page(verse,1,24)).toContain('Silent night')
 expect(page(verse,9,24)).toContain('virgin')
 expect(page(verse,24,24)).toContain('peace')
 expect(page('',1,1)).toBe('')
})
it('tracks the section boundary and wraps the arrangement',()=>{
 const sections=[{bars:4},{bars:16}]
 expect(locate(sections,4)).toEqual({index:1,bar:1})
 expect(locate(sections,19)).toEqual({index:1,bar:16})
 expect(locate(sections,20)).toEqual({index:0,bar:1})
})
