import { mountKit } from './kitScene.js'

const canvas=document.querySelector('#kit')
const poster=document.querySelector('.poster')
const caption=document.querySelector('.instrument figcaption')
const fallback=()=>{poster.hidden=false;canvas.hidden=true;caption.hidden=true}
if(mountKit(canvas,document.querySelector('#hit-name'),document.querySelector('#rotate'),fallback)){
  poster.hidden=true
  caption.hidden=false
}
