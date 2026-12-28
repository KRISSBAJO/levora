/**
 * How much of a description the music model will read. It takes 256 pieces of
 * text and drops the rest, with the tempo, key and length at the very end, so
 * a description that runs over would lose those too. The model's own word list
 * is 11 MB, so this counts the way it does closely enough, and leaves room.
 */
export const READS=192
/** Music words the model's word list breaks into several pieces, by how many. */
const COST=new Map(([
 [2,'afro agogo anthemic apala asiko backbeat banjo bassline bassoon bata benga bongo bubbling cabasa cadence cello cellos chanting choral chorale claps clarinet conga congas cowbell downbeat drawbar drawbars drenched dunun flutes fretless fuji gangan griot gritty grooves groovy guiro guitars hammond harp hausa highlife hihat hosanna ijaw juju kete kora laidback legato licks mandolin marabi maracas maskandi mbira mellow melodic mento moog ngoni nimble offbeat phaser plucked pulsing punchy quartet reggae reverb reverent rhodes rhythmic riffs rimshot sakara sekere semba shaker shakers sitar skank skanking snappy snare soca solos soulful stabs steelpan swells synths thumping tinged toms tremolo triplets trombone trumpets tuba tungba udu uptempo vamps vibrato viola violins waka walkup woro zouk zulu'],
 [3,'afrobeat afrobeats afropop alujo amapiano arpeggio balafon bikutsi cajon calypso cameroonian clavinet congolese cymbal cymbals diminuendo djembes dundun euphoric exuberant fingerpicking fontomfrom ghanaian handclap handclaps hihats irresistible iyalu jamaican jubilant kalimba kizomba kpanlogo kwaito leslie marimba mbalax midtempo nigerian oboe omele ostinato overdriven riddim saxophones shekere snares sotho sousaphone staccato steelpans strummed strumming swahili syncopated syncopation tambourine tambourines timbales timpani trinidadian ukulele vibraphone wurlitzer xhosa xylophone yoruba'],
 [4,'agidigbo arpeggiated arpeggios flugelhorn glockenspiel gudugudu hallelujah mbaqanga nyabinghi pentecostal pizzicato polyrhythmic polyrhythms senegalese']
] as Array<[number,string]>).flatMap(([n,words])=>words.split(' ').map(w=>[w,n] as const)))
const PIECES=/[\p{L}\p{M}]+|\p{N}|[^\s\p{L}\p{M}\p{N}]/gu

function cost(piece:string):number{
 if(!/\p{L}/u.test(piece))return 1
 const known=COST.get(piece.toLowerCase())
 const plain=piece.replace(/[^\x00-\x7f]/g,'').length
 const shouted=piece.length>3&&piece===piece.toUpperCase()
 return Math.max(1,known??0,Math.ceil(plain/(shouted?3:8)))+(piece.length-plain)*1.5
}

export interface Reading{
 /** Share of what the model can read, 1 = full. */
 used:number
 /** The part it will be sent: whole, or up to the last full sentence that fits. */
 kept:string
 /** Words left out. */
 left:number
}

export function reading(text:string):Reading{
 let total=0,end=text.length,over=false
 for(const m of text.matchAll(PIECES)){
  total+=cost(m[0])
  if(!over&&total>READS){over=true;end=m.index}
 }
 if(!over)return {used:total/READS,kept:text,left:0}
 const head=text.slice(0,end)
 const stop=Math.max(head.lastIndexOf('. '),head.lastIndexOf('.\n'),head.lastIndexOf('\n\n'))
 const kept=(stop>head.length/2?head.slice(0,stop+1):head.replace(/\S*$/,'')).trim()
 return {used:total/READS,kept,left:(text.slice(text.indexOf(kept)+kept.length).match(/[\p{L}\p{M}\p{N}]+/gu)??[]).length}
}
