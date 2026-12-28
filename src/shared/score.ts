export const players=['melody','keys','bass','organ','guitar','brass','kit','percussion'] as const
export type Player=typeof players[number]
export type PartEdit={notes?:Record<string,number>;mute?:boolean;gain?:number;pattern?:string;pitch?:number}
export type ScoreEdits=Record<number,Partial<Record<Player,PartEdit>>>

// Section indices distinguish repeated refrains. Patterns use two slots per beat.
export function cleanScore(value:unknown):ScoreEdits|undefined {
  if(!value||typeof value!=='object')return
  const score:ScoreEdits={}
  for(const [index,row] of Object.entries(value)){
    if(!/^\d{1,3}$/.test(index)||!row||typeof row!=='object')continue
    for(const player of players){
      const part=row[player]
      if(!part||typeof part!=='object')continue
      const edit:PartEdit={}
      if(player==='melody'&&part.notes&&typeof part.notes==='object'){
        edit.notes={}
        for(const [key,n] of Object.entries(part.notes)){
          if(/^([1-9]|[1-9][0-9])-[0-9]$/.test(key)&&typeof n==='number'&&Number.isInteger(n)&&(Math.abs(n)<=12||n===99))edit.notes[key]=n
        }
      }
      if(part.mute===true)edit.mute=true
      if(Number.isFinite(part.gain))edit.gain=Math.max(0,Math.min(1.5,part.gain))
      if(Number.isInteger(part.pitch))edit.pitch=Math.max(-12,Math.min(12,part.pitch))
      if(typeof part.pattern==='string'&&/^[.1358C]{6,8}$/.test(part.pattern))edit.pattern=part.pattern
      ;(score[+index]??={})[player]=edit
    }
  }
  return score
}
