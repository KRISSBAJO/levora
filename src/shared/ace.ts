export const praise='Instrumental Nigerian fast praise, Yoruba juju and gospel highlife. Punchy acoustic kit and nimble picked bass, gangan talking drum answering the snare, shekere and agogo, syncopated clean guitars, gospel piano, Hammond swells and bright brass stabs. Percussion break, rolling fill, full band return. Warm wide studio mix, no vocals or speech.'
export type Recipe={prompt:string;bpm:number;key:string;seconds:number}
export const demo:Recipe={prompt:praise,bpm:138,key:'D',seconds:20}
export function requestBody(r:Recipe){
  if(!r.prompt?.trim()||r.prompt.length>1500||!Number.isInteger(r.bpm)||r.bpm<40||r.bpm>220||
    ![15,20,30,60,120].includes(r.seconds)||!/^([A-G][b#]?)$/.test(r.key))throw Error('Check the description, key, duration and tempo.')
  return {prompt:r.prompt,lyrics:'[Instrumental]',vocal_language:'unknown',audio_duration:r.seconds,bpm:r.bpm,key_scale:r.key+' Major',time_signature:'4',batch_size:1,inference_steps:8,model:'acestep-v15-turbo',audio_format:'wav',thinking:false,use_cot_caption:false,use_cot_language:false,use_format:false}
}
export function audioPath(result:unknown){
  const rows=typeof result==='string'?JSON.parse(result):result
  const file=rows?.[0]?.file
  if(typeof file!=='string'||!file.startsWith('/v1/audio?path=')||file.includes('#'))throw Error('ACE-Step did not return a local audio file.')
  return file
}
