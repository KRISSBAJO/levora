import {useState} from 'react'
import type {Groove} from '@shared/groove'
import {players,type Player,type PartEdit} from '@shared/score'
import {phrase,voices} from '../audio/songScore'
import {themes} from '../audio/carolThemes'
import type {BandSettings} from '@shared/band/settings'
import './score.css'

const names={melody:'Melody',keys:'Piano',bass:'Bass',organ:'Organ',guitar:'Guitar',brass:'Brass',kit:'Drums',percussion:'Percussion'}
const symbols=['.','1','3','5','8','C']
const pitchName=(n:number)=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][((n%12)+12)%12]+(Math.floor(n/12)-1)

export function ScoreEditor({g,change,sections,index,select,loop,toggle,band,updateBand,cursor,playing}:{
  g:Groove;change:(g:Groove)=>void;sections:{name:string;bars:number}[];index:number;select:(n:number)=>void
  loop:boolean;toggle:()=>void;band:BandSettings;updateBand:(b:BandSettings)=>void;cursor:number;playing:boolean
}){
  const [brush,setBrush]=useState('1')
  const [bar,setBar]=useState(1)
  const section=sections[index]
  const edits=g.score?.[index]??{}
  const theme=themes.get(g.description)!
  const lead=theme.line(section.name,bar)
  const save=(row:typeof edits)=>change({...g,score:{...g.score,[index]:row}})
  const patch=(id:Player,part:PartEdit)=>save({...edits,[id]:{...edits[id],...part}})
  const start=sections.slice(0,index).reduce((n,s)=>n+s.bars,0)
  const here=playing&&cursor>=start&&cursor<start+section.bars
  return <section className="score-panel" aria-label="Instrument tracks">
    <div className="arr-band">
      <h3>Instrument tracks</h3>
      <select aria-label="Edit section" value={index} onChange={e=>{select(+e.target.value);setBar(1)}}>
        {sections.map((s,i)=><option key={i} value={i}>{i+1}. {s.name} · {s.bars} bars</option>)}
      </select>
      <button className="tool" aria-pressed={loop} onClick={toggle}>Loop section</button>
      <button className="tool" disabled={!Object.keys(edits).length} onClick={()=>save({})}>Reset section</button>
      <span>{here?'Playing bar '+(cursor-start+1):loop?'Loop ready':'Full song'}</span>
    </div>
    <div className="score-brush">
      {['Rest','Root','Third','Fifth','Octave','Chord'].map((label,i)=><button key={label} aria-pressed={brush===symbols[i]} onClick={()=>setBrush(symbols[i])}>{label}</button>)}
      <p>Pick a note, then click an eighth note below. The pattern follows each chord in this section.</p>
    </div>
    <div className="score-scroll">
      {players.map(id=>{
        const edit=edits[id]??{}
        const voice=voices.find(v=>v===id)
        const line=voice?phrase(g,index,section.name,voice):''
        const name=names[id]
        const source=id==='melody'?'keys':id==='keys'||id==='organ'||id==='bass'||id==='percussion'?id:null
        return <div className="score-row" key={id}>
          <strong>{name}</strong>
          <button className="score-mute" aria-label={'Mute '+name+' in section'} aria-pressed={!!edit.mute} onClick={()=>patch(id,{mute:!edit.mute})}>M</button>
          <input type="range" min={0} max={150} aria-label={name+' section volume'} value={Math.round((edit.gain??1)*100)} onChange={e=>patch(id,{gain:+e.target.value/100})}/>
          <output>{Math.round((edit.gain??1)*100)}%</output>
          <div className="score-cells" style={{opacity:edit.mute?.38:1}}>
            {line?[...line].map((value,i)=><button key={i} aria-label={name+' step '+(i+1)+' '+value}
              data-note={value!=='.'} onClick={()=>patch(id,{pattern:line.slice(0,i)+(value===brush?'.':brush)+line.slice(i+1)})}>{value==='.'?'·':value==='C'?'Chord':value}</button>)
            :id==='melody'?<>
              <select aria-label="Melody bar" value={bar} onChange={e=>setBar(+e.target.value)}>
                {Array.from({length:section.bars},(_,i)=><option key={i} value={i+1}>Bar {i+1}</option>)}
              </select>
              {lead.map((n,i)=>{
                const key=bar+'-'+i
                const offset=edit.notes?.[key]??0
                return <select key={key} aria-label={'Melody note '+(i+1)} value={offset} onChange={e=>patch(id,{notes:{...edit.notes,[key]:+e.target.value}})}>
                  <option value={99}>Rest</option>
                  {Array.from({length:25},(_,j)=><option key={j} value={j-12}>{pitchName(n.midi+j-12+(edit.pitch??0))}{j===12?' •':''}</option>)}
                </select>
              })}
              {!lead.length&&<p>Held note or rest</p>}
            </>:<p>{id==='kit'?'Edit drum hits in the A/B grid below':'Uses the percussion ensemble below'}</p>}
          </div>
          {source&&!band[source].on?<button className="tool" onClick={()=>updateBand({...band,[source]:{...band[source],on:true}})}>Enable</button>
            :voice||id==='melody'?<select aria-label={name+' octave'} value={edit.pitch??0} onChange={e=>patch(id,{pitch:+e.target.value})}>
              <option value={-12}>−1 oct</option><option value={0}>Normal</option><option value={12}>+1 oct</option>
            </select>:<span/>}
        </div>
      })}
    </div>
    <p>Use Preview band to hear edits. Save copy keeps all sections together. The rehearsal MP3 stays unchanged.</p>
  </section>
}
