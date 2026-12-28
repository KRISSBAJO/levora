// ASSURANCE, Phoebe Palmer Knapp, 1873. D major, 9/8, Crowning Glory No. 1 (1890), no. 131.
// One third of a pulse per eighth. The last pulse of each phrase carries the next pickup.
import type {Hymn} from './readHymn'
function bar(text:string){
  let at=0
  return text.split(' ').map(token=>{
    const [midi,ticks]=token.split(':').map(Number)
    const note={at:at/3,midi,beats:(ticks||1)/3}
    at+=ticks||1
    return note
  })
}
const verse=['69:3 69:3 67 69 71','69:6 69 66 69','74:3 73:2 73 71 69 67','69:6 66 64 62',
  '69:3 69:3 67 69 71','69:6 62 64 66','67:3 64:3 62 64 61','62:6 69 69 69']
const refrain=['74:3 69:3 71 71 71','69:6 69 69 69','71:3 74:3 73 73 71','73:6 73 74 76',
  '74:3 69:3 71 69 71','69:6 62 64 66','67:3 64:3 62:1.5 64:0.5 61','62:6 66 64 62']
const verses=[
 ['Blessed assurance, Jesus is mine!','O what a foretaste of glory divine!','Heir of salvation, purchase of God,','Born of His Spirit, washed in His blood.'],
 ['Perfect submission, perfect delight,','Visions of rapture now burst on my sight;','Angels descending bring from above','Echoes of mercy, whispers of love.'],
 ['Perfect submission, all is at rest,','I in my Savior am happy and blest,','Watching and waiting, looking above,','Filled with His goodness, lost in His love.']
]
const chorus=['This is my story, this is my song,','Praising my Savior all the day long;','This is my story, this is my song,','Praising my Savior all the day long.']
const bars=[[],bar('66 64 62').map(n=>({...n,at:n.at+2}))]
const chords=['D','A7 A7 D'],names=['Intro'],sizes=[2],words=['@2.3 '+verses[0][0]]
for(let i=0;i<3;i++){
  bars.push(...verse.map(bar),...refrain.map(bar))
  chords.push('D','D','D A A7','A7 A7 D','D','D','G G A7','D','D D G','D','G D A7','A','D','D','G G A7','D')
  names.push('Verse '+(i+1),'Chorus '+(i+1))
  sizes.push(8,8)
  for(const [lines,next] of [[verses[i],chorus],[chorus,verses[i+1]]]){
    words.push(['@1.1 '+lines[0],'@2.3 '+lines[1],'@4.3 '+lines[2],'@6.3 '+lines[3],next?'@8.3 '+next[0]:''].join('\n'))
  }
}
bars[bars.length-1]=bar('62:9')
bars.push([],[])
chords.push('G','D');names.push('Amen');sizes.push(2);words.push('Amen')
export const assurance:Hymn={title:'Blessed Assurance',meter:'9/8',bpm:82,bars,chords,words,names,sizes}
