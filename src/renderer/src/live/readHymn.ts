import {parseMidi,type MidiDetails} from '@shared/midi'
import {noteName,parseChord} from '@shared/band/harmony'

type Tone={midi:number;at:number;beats:number}
export type Hymn={highlife?:boolean;names?:string[];sizes?:number[];title:string;bpm:number;meter:string;bars:Tone[][];chords:string[];words:string[]}
type Event=Tone & {part:string}
const meters:Record<string,number>={'2/4':2,'3/4':3,'4/4':4,'6/8':2,'9/8':3,'12/8':4}
export function pulses(meter:string){
  if(!Object.hasOwn(meters,meter))throw Error('Use a single 2/4, 3/4, 4/4, 6/8, 9/8 or 12/8 meter.')
  return meters[meter]
}
function estimate(notes:Event[],previous:string){
  // Favor sustained pitches, the bass and continuity. An operator reviews the chart before saving.
  if(!notes.length)return previous
  const low=Math.min(...notes.map(n=>n.midi))%12
  let best=-Infinity,result=previous
  for(let r=0;r<12;r++)for(const third of [4,3]){
    const name=noteName(r)+(third===3?'m':'')
    let score=(low===r?1.1:0)+(name===previous?.35:0)
    for(const n of notes){
      const pc=(n.midi-r+12)%12
      score+=Math.min(n.beats,3)*(pc===0?1.3:pc===third?1.15:pc===7?1:-.85)
    }
    if(score>best){best=score;result=name}
  }
  return result
}
export function readHymn(bytes:Uint8Array,title:string,lead=''){
  if(bytes.length>2_000_000)throw Error('Use an uncompressed score under 2 MB.')
  let meter='4/4',tempo=90
  const events:Event[]=[],words:{at:number;text:string}[]=[],symbols=new Map<number,string>()
  if(String.fromCharCode(...bytes.slice(0,4))==='MThd'){
    const data:MidiDetails={notes:[],words:[]}
    const {ticksPerQuarter:q}=parseMidi(bytes,data)
    meter=data.meter??meter
    tempo=data.bpm??tempo
    for(const n of data.notes)events.push({at:n.tick/q,midi:n.note,beats:n.duration/q,part:'Track '+(n.track+1)+' / Ch '+(n.channel+1)})
    for(const w of data.words)words.push({at:w.tick/q,text:w.text})
  }else{
    const text=new TextDecoder().decode(bytes)
    if(/<!ENTITY/i.test(text))throw Error('XML entity declarations are unsupported.')
    const doc=new DOMParser().parseFromString(text,'application/xml')
    if(doc.documentElement.localName!=='score-partwise')throw Error('Choose MIDI or uncompressed partwise MusicXML (.xml or .musicxml).')
    if(doc.querySelector('repeat, ending, transpose, sound[segno], sound[dal-segno]'))throw Error('Export in concert pitch with repeats written out.')
    title=doc.querySelector('work-title,movement-title')?.textContent?.trim()||title
    tempo=Number(doc.querySelector('sound[tempo]')?.getAttribute('tempo'))||tempo
    let declared=''
    const value=(e:Element,q:string)=>e.querySelector(q)?.textContent?.trim()??''
    const tied=new Map<string,Event>()
    const parts=Array.from(doc.querySelectorAll('score-partwise > part'))
    for(const [p,part] of parts.entries()){
      let divisions=1,base=0
      for(const [bar,m] of Array.from(part.children).entries()){
        if(m.localName!=='measure')continue
        const beats=value(m,'time beats')
        if(beats){
          meter=beats+'/'+value(m,'time beat-type')
          if(declared&&declared!==meter)throw Error('Split mixed meters before importing.')
          declared=meter
        }
        const width=pulses(meter)*(meter.endsWith('/8')?1.5:1)
        divisions=Number(value(m,'divisions'))||divisions
        let cursor=0,last=0,extent=0
        const first=events.length,firstWord=words.length
        for(const e of Array.from(m.children)){
          const duration=Number(value(e,'duration'))/divisions
          if(e.localName==='backup'){cursor-=duration;continue}
          if(e.localName==='forward'){cursor+=duration;extent=Math.max(extent,cursor);continue}
          if(e.localName==='harmony'&&!symbols.has(bar)){
            const kind=value(e,'kind'),suffix:Record<string,string>={major:'',minor:'m',dominant:'7','minor-seventh':'m7','major-seventh':'maj7',diminished:'dim'}
            const name=value(e,'root-step')+({'-1':'b','1':'#'}[value(e,'root-alter')]??'')+suffix[kind]
            if(parseChord(name))symbols.set(bar,name)
          }
          if(e.localName!=='note'||e.querySelector('grace'))continue
          if(!e.querySelector('chord')){last=cursor;cursor+=duration}
          extent=Math.max(extent,cursor)
          if(!e.querySelector('pitch'))continue
          const step='CDEFGAB'.indexOf(value(e,'step'))
          const midi=12*(1+Number(value(e,'octave')))+[0,2,4,5,7,9,11][step]+Number(value(e,'alter'))
          const voice='Part '+(p+1)+' / Voice '+(value(e,'voice')||1)
          const note={at:base+last,midi,beats:duration,part:voice}
          const id=voice+':'+midi
          const prev=e.querySelector('tie[type="stop"]')?tied.get(id):undefined
          if(prev)prev.beats+=duration
          else events.push(note)
          if(e.querySelector('tie[type="start"]'))tied.set(id,prev??note)
          else tied.delete(id)
          const word=value(e,'lyric text')
          if(word)words.push({at:note.at,text:word+(/begin|middle/.test(value(e,'lyric syllabic'))?'-':' ')})
        }
        if(bar===0&&extent<width){
          for(const n of events.slice(first))n.at+=width-extent
          for(const w of words.slice(firstWord))w.at+=width-extent
        }
        if(extent>width+.001)throw Error('Measure '+(bar+1)+' exceeds its meter.')
        base+=width
      }
    }
  }
  const count=pulses(meter),unit=meter.endsWith('/8')?1.5:1
  if(!events.length||events.length>16000)throw Error('Choose a pitched score with 1–16,000 notes.')
  const parts=Array.from(new Set(events.map(n=>n.part)))
  const groups:Event[][]=[]
  for(const n of events){
    n.at/=unit;n.beats/=unit
    if(!Number.isInteger(n.midi)||n.midi<0||n.midi>127||!(n.at>=0&&n.at<512*count)||!(n.beats>0&&n.beats<=64*count))throw Error('Invalid note or score exceeds 512 bars.')
    const i=Math.floor((n.at+1e-7)/count)
    n.at=Math.max(0,n.at-i*count)
    ;(groups[i]??=[]).push(n)
    groups.length=Math.max(groups.length,i+Math.ceil((n.at+n.beats-1e-7)/count))
  }
  if(groups.length>512)throw Error('Split scores longer than 512 bars.')
  const chords:string[]=[],lyrics:string[]=Array(groups.length).fill('')
  const bars=Array.from({length:groups.length},(_,i)=>{
    const notes=groups[i]??[]
    chords.push(symbols.get(i)??estimate(notes,chords[i-1]??'C'))
    const line:Tone[]=[]
    for(const {at,beats,midi} of notes.filter(n=>!lead||n.part===lead).sort((a,b)=>a.at-b.at||b.midi-a.midi)){
      const prev=line.at(-1)
      if(prev&&at-prev.at<.001)continue
      if(prev)prev.beats=Math.min(prev.beats,at-prev.at)
      line.push({at,beats,midi})
    }
    return line
  })
  const seen=new Set<number>()
  for(const w of words.sort((a,b)=>a.at-b.at)){
    const i=Math.floor((w.at/unit+1e-7)/count)
    if(i>=bars.length||seen.has(w.at))continue
    seen.add(w.at)
    lyrics[i]=(lyrics[i]+w.text.replace(/[\\/\r\n]/g,' ')).replace(/-(?=\S)/g,'')
  }
  if(!bars.some(b=>b.length))throw Error('Select a melody part with notes.')
  const hymn:Hymn={title:title.slice(0,90),meter,bars,chords,words:lyrics,bpm:Math.max(30,Math.min(260,Math.round(tempo/unit)))}
  return {hymn,parts}
}
