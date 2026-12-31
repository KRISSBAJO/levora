import {mountStage} from './photoStage.js'
const kit=document.querySelector('#kit')
const hero=kit.closest('.hero')
const label=document.querySelector('#hit-name')
const lead=hero.querySelector('.lead')
const original=lead.textContent
const photo=kit.cloneNode()
photo.id='cinema'
photo.hidden=false
kit.before(photo)
hero.classList.add('cinematic')
photo.addEventListener('playhit',e=>kit.dispatchEvent(new CustomEvent('playhit',{detail:e.detail})))
for(const name of ['strike','still','silence','downbeat']){
  kit.addEventListener(name,e=>{
    if(!photo.hidden)photo.dispatchEvent(new CustomEvent(name,{detail:e.detail}))
  })
}
let mounted=false
function cinematic(){
  hero.classList.remove('concert')
  hero.classList.add('cinematic')
  lead.textContent=original
  kit.hidden=true
  photo.hidden=false
  if(!mounted){
    mounted=true
    try{if(!mountStage(photo,hero.querySelector('.poster'),label))photo.hidden=true}
    catch(error){photo.hidden=true;console.error(error)}
  }
  photo.dispatchEvent(new CustomEvent('still',{detail:hero.classList.contains('still')}))
}
async function startStage(){
  try{
    const {mountKit}=await import('./prismStage.js')
    hero.classList.replace('cinematic','concert')
    photo.hidden=true
    kit.hidden=false
    if(!mountKit(kit,label,null,cinematic,{horns:true}))return cinematic()
    lead.textContent='Drag to rotate. Tap to play.'
  }catch(error){cinematic();console.error(error)}
}
startStage()
