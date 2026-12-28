// G major. Offsets and holds in quarter-note beats. A held tonic spans the last two bars.
const melody = ['74:1.5 76:.5 74:1','71:3','74:1.5 76:.5 74:1','71:3','81:2 81:1','78:3','79:2 79:1','74:3','76:2 76:1','79:1.5 78:.5 76:1','74:1.5 76:.5 74:1','71:3','76:2 76:1','79:1.5 78:.5 76:1','74:1.5 76:.5 74:1','71:3','81:2 81:1','84:1.5 81:.5 78:1','79:3','83:3','79:1 74:1 71:1','74:1.5 72:.5 69:1','67:6','']
export function silentNightLine(name:string,bar:number){
  const phrase=name==='Intro'?melody[bar-1]:name.startsWith('Verse')?melody[bar-1]:name==='Amen'?melody[19+bar]:''
  let at=0
  return (phrase??'').split(' ').filter(Boolean).map(pair=>{
    const [midi,beats]=pair.split(':').map(Number)
    const event={midi,at,beats}
    at+=beats
    return event
  })
}
