import type {Hymn} from './readHymn'

// Four phrases per stanza, with a short instrumental lead-in and plagal cadence.
function strophic(title:string,bpm:number,melody:string[],chart:string,verses:string[][],amen:string[]):Hymn {
  const chords=chart.split('|')
  function bar(notes:string){
    let at=0
    return notes.split(' ').map(token=>{
      const [midi,beats=1]=token.split(':').map(Number)
      const note={midi,at,beats}
      at+=beats
      return note
    })
  }
  return {title,bpm,meter:'4/4',
    names:['Intro',...verses.map((_,i)=>'Verse '+(i+1)),'Amen'],
    sizes:[2,...verses.map(()=>melody.length),2],
    chords:[chords[0],chords[3],...verses.flatMap(()=>chords),...amen],
    bars:[bar(melody[0]),bar(melody[3]),...verses.flatMap(()=>melody.map(bar)),[],[]],
    words:['',...verses.map(lines=>lines.map((s,i)=>'@'+(1+4*i)+'.1 '+s).join('\n')),'Amen']}
}

// ERIE, Charles C. Converse (1868). Joseph Scriven's three stanzas.
const dotted=(s:string)=>s.split(' ').map((n,i)=>n+(i?':0.5':':1.5')).join(' ')
const head=dotted('72 72 74 72 69 65'),answer='65:2 62:2',close=dotted('60 65 69 67 65 64')
export const erie=strophic('What a Friend We Have in Jesus',88,[
  head,answer,dotted('60 65 69 65 72 69'),'67:4',
  head,answer,close,'65:4',
  dotted('67 66 67 69 70 67'),'69:2 72:2',dotted('74 74 72 69 70 69'),'67:4',
  head,answer,close,'65:4'
],'F|Bb|F|C|F|Bb|F F C7 C7|F|C7|F|Bb Bb F F|C|F|Bb|F F C7 C7|F',
[
  [
    "What a friend we have in Jesus,\nAll our sins and griefs to bear!",
    "What a privilege to carry\nEverything to God in prayer!",
    "O what peace we often forfeit,\nO what needless pain we bear,",
    "All because we do not carry\nEverything to God in prayer!"
  ],
  [
    "Have we trials and temptations?\nIs there trouble anywhere?",
    "We should never be discouraged,\nTake it to the Lord in prayer.",
    "Can we find a friend so faithful,\nWho will all our sorrows share?",
    "Jesus knows our every weakness,\nTake it to the Lord in prayer."
  ],
  [
    "Are we weak and heavy laden,\nCumbered with a load of care?",
    "Precious Savior, still our refuge,\nTake it to the Lord in prayer.",
    "Do thy friends despise, forsake thee?\nTake it to the Lord in prayer.",
    "In His arms He’ll take and shield thee,\nThou wilt find a solace there."
  ]
],['Bb','F'])

// NICAEA, John B. Dykes (1861), D major. Reginald Heber, 1826.
// Public domain score https://hymnary.org/media/fetch/216646
export const nicaea=strophic('Holy, Holy, Holy',72,[
  '62 62 66 66','69:2 69:2','71:2 71 71','69:2 66:2',
  '69:1.5 69:0.5 69 69','74:2 73 69','64 69 71:1.5 69:0.5','69:4',
  '62 62 66 66','69:2 69:2','71:1.5 71:0.5 71 71','69:2 69:2',
  '74:2 69 69','71:2 66:2','67 64 64:1.5 62:0.5','62:4'
],'D|A D|G|D|A D|Bm A|A A E7 A|A|D|A D|G|D|D F#7|G D|Em A7|D',[
  ['Holy, holy, holy!\nLord God Almighty!',
   'Early in the morning\nOur song shall rise to Thee.',
   'Holy, holy, holy!\nMerciful and mighty!',
   'God in three Persons,\nBlessed Trinity!'],
  ['Holy, holy, holy!\nAll the saints adore Thee,',
   'Casting down their golden crowns\nAround the glassy sea;',
   'Cherubim and seraphim\nFalling down before Thee,',
   'Which wert, and art, and\nEvermore shalt be.'],
  ['Holy, holy, holy!\nThough the darkness hide Thee,',
   'Though the eye of sinful man\nThy glory may not see,',
   'Only Thou art holy;\nThere is none beside Thee,',
   'Perfect in power,\nIn love, and purity.'],
  ['Holy, holy, holy!\nLord God Almighty!',
   'All Thy works shall praise Thy name\nIn earth and sky and sea.',
   'Holy, holy, holy!\nMerciful and mighty!',
   'God in three Persons,\nBlessed Trinity!']
],['G','D'])

export type HymnScore={
  title:string;source:string;key:string;written:string;bpm:number;meter:number;pick:number
  notes:[number,number,number][];chart:string[];slides:[number,string][][]
}

// Pickups sound at the end of the preceding section, including the introduction.
export function expandScore(s:HymnScore):Hymn {
  const {title,bpm,meter,notes,chart,slides,key}=s
  const size=chart.length/meter
  const bars:Hymn['bars']=Array.from({length:size},()=>[])
  const pickup:Hymn['bars'][number]=[]
  for(const [ticks,midi,duration] of notes){
    const start=ticks/24
    const bar=Math.floor(start/meter)
    const event={midi,at:start-bar*meter,beats:duration/24}
    if(bar<0)pickup.push(event)
    else bars[bar].push(event)
  }
  const chords=bars.map((_,i)=>{
    const row=chart.slice(i*meter,(i+1)*meter)
    return row.every(c=>c===row[0])?row[0]:row.join(' ')
  })
  function cue(at:number,text:string){
    const beat=Math.max(0,at)
    return '@'+(1+Math.floor(beat/meter))+'.'+(1+beat%meter)+' '+text
  }
  const entrance=(i:number,span:number)=>s.pick&&slides[i]?[cue(span*meter-Math.ceil(s.pick),slides[i][0][1])]:[]
  const leadIn=[...bars.at(-1)!,...pickup]
  const names=['Intro',...slides.map((_,i)=>'Verse '+(i+1)),'Amen']
  const fifths='Gb Db Ab Eb Bb F C G D A E B'.split(' ')
  const subdominant=fifths[fifths.indexOf(key)-1]??key
  return {
    title,bpm,meter:s.written,names,sizes:[2,...slides.map(()=>size),2],
    chords:[key,chords.at(-1)!,...slides.flatMap(()=>chords),subdominant,key],
    bars:[[],leadIn,...slides.flatMap((_,i)=>i===slides.length-1?bars:[...bars.slice(0,-1),leadIn]),[],[]],
    words:[entrance(0,2).join('\n'),...slides.map((lines,i)=>[
      ...lines.map(([at,text])=>cue(at,text)),...entrance(i+1,size)
    ].join('\n')),'Amen']
  }
}
