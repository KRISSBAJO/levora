import * as ort from 'onnxruntime-web/wasm'
import {DemucsProcessor} from 'demucs-web'
import {analyzeTracks,rate,type Tracks} from './chordAnalysis'
const send=(status:string)=>self.postMessage({status})
self.onmessage=async({data})=>{
  try{
    const {left,right,bpm}=data
    const resource=async(name:string)=>{
      const res=await fetch(new URL('models/'+name,data.base))
      if(!res.ok)throw Error('Local model missing')
      return res.arrayBuffer()
    }
    const wasm=data.wasm??await resource('ort-wasm-simd-threaded.wasm')
    const model=data.model??await resource('htdemucs.onnx')
    ort.env.wasm.numThreads=1
    ort.env.wasm.wasmBinary=wasm
    send('Getting ready to split the song…')
    let completed=0
    const chunk=257985*3
    let total=0
    for(let i=0;i<left.length;i+=chunk)total+=Math.ceil((Math.min(left.length,i+chunk+rate)-Math.max(0,i-rate))/257985)
    const processor=new DemucsProcessor({ort,sessionOptions:{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false},
      onProgress:()=>send('Splitting the song · '+Math.min(99,Math.round(++completed/total*100))+'%')})
    const session=await processor.loadModel(model)
    send('Splitting the song. This can take a few minutes…')
    const tracks={} as Tracks
    const names=['drums','bass','other','vocals'] as const
    for(const name of names)tracks[name]=new Float32Array(left.length)
    // Bound peak memory and overlap neighboring windows at chunk boundaries.
    for(let i=0;i<left.length;i+=chunk){
      const from=Math.max(0,i-rate),to=Math.min(left.length,i+chunk+rate)
      const stems=await processor.separate(left.subarray(from,to),right.subarray(from,to))
      for(const name of names){
        const stem=stems[name]
        for(let j=from;j<to;j++){
          const v=(stem.left[j-from]+stem.right[j-from])*.5
          const weight=from===0?1:Math.min(1,(j-from)/(2*rate))
          tracks[name][j]=weight*v+(1-weight)*tracks[name][j]
        }
      }

    }
    await session.release()
    send('Mapping the tempo and chords…')
    const result=analyzeTracks(tracks,bpm)
    self.postMessage({result},{transfer:names.map(n=>tracks[n].buffer)})
  }catch(err){self.postMessage({error:String(err)})}
}
