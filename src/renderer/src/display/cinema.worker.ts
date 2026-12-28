/// <reference lib="webworker" />
import type {Scene} from './looks'
import {shader} from './cinemaShaders'

/**
 * Draws every cinematic display off the main thread, so a heavy scene can never
 * delay the operator's buttons or the band's scheduler. One GL context serves
 * all canvases; each view gets a copy of its frame.
 */
type View={canvas:OffscreenCanvas;ctx:OffscreenCanvasRenderingContext2D;scene:Scene;w:number;h:number;
  speed:number;still:boolean;fps:number;time:number;last:number;due:number;drawn:boolean;scale:number;slow:number}
export type CinemaMessage={id:number;canvas?:OffscreenCanvas;scene?:Scene;w?:number;h?:number;speed?:number;still?:boolean;fps?:number;close?:boolean}

const views=new Map<number,View>()
const surface=new OffscreenCanvas(1,1)
let gl:WebGL2RenderingContext|null=null
let parallel:{COMPLETION_STATUS_KHR:number}|null=null
type Program={program:WebGLProgram;ready:boolean;failed:boolean;R:WebGLUniformLocation|null;T:WebGLUniformLocation|null}
let programs=new Map<Scene,Program>()

function start(){
  gl=surface.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'high-performance'})
  if(!gl)return
  parallel=gl.getExtension('KHR_parallel_shader_compile')
  programs=new Map()
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
}
function fetchProgram(scene:Scene):Program|undefined{
  if(!gl)return
  let entry=programs.get(scene)
  if(!entry){
    // Two at a time: opening a wall of tiles must not make the graphics card stutter.
    if([...programs.values()].filter(p=>!p.ready&&!p.failed).length>=2)return
    const program=gl.createProgram()!
    for(const [type,source] of [[gl.VERTEX_SHADER,'#version 300 es\nlayout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0,1);}'],
      [gl.FRAGMENT_SHADER,shader(scene)]] as const){
      const part=gl.createShader(type)!
      gl.shaderSource(part,source);gl.compileShader(part);gl.attachShader(program,part)
    }
    gl.linkProgram(program)
    programs.set(scene,entry={program,ready:false,failed:false,R:null,T:null})
  }
  if(entry.failed)return
  if(!entry.ready){
    if(parallel&&!gl.getProgramParameter(entry.program,parallel.COMPLETION_STATUS_KHR))return
    if(!gl.getProgramParameter(entry.program,gl.LINK_STATUS)){
      if(!gl.isContextLost()){
        entry.failed=true
        const logs=(gl.getAttachedShaders(entry.program)??[]).map(s=>gl!.getShaderInfoLog(s)).join(' ')
        postMessage({failed:scene,reason:logs||gl.getProgramInfoLog(entry.program)})
      }
      return
    }
    entry.R=gl.getUniformLocation(entry.program,'R');entry.T=gl.getUniformLocation(entry.program,'T');entry.ready=true
  }
  return entry
}
function draw(id:number,view:View,now:number){
  const entry=fetchProgram(view.scene)
  if(!gl||!entry)return false
  const w=Math.max(2,Math.round(view.w*view.scale)),h=Math.max(2,Math.round(view.h*view.scale))
  if(surface.width<w||surface.height<h){surface.width=Math.max(surface.width,w);surface.height=Math.max(surface.height,h)}
  if(view.canvas.width!==w||view.canvas.height!==h){view.canvas.width=w;view.canvas.height=h}
  if(!view.still)view.time+=Math.min(.1,(now-view.last)/1000)*view.speed
  view.last=now
  gl.viewport(0,0,w,h);gl.useProgram(entry.program)
  gl.uniform2f(entry.R,w,h);gl.uniform1f(entry.T,view.time)
  gl.drawArrays(gl.TRIANGLES,0,3)
  view.ctx.drawImage(surface,0,surface.height-h,w,h,0,0,w,h)
  if(!view.drawn){view.drawn=true;postMessage({ready:id})}
  return true
}
let frame=0,lastTick=0
function tick(now:number){
  frame=0
  if(!gl||gl.isContextLost())return
  const gap=now-lastTick;lastTick=now
  let waiting=false
  for(const [id,view] of views){
    if(view.still&&view.drawn)continue
    waiting=true
    if(now<view.due-2)continue
    view.due=now+1000/view.fps
    draw(id,view,now)
    // A small church PC: trade sharpness for smoothness. These scenes stay soft and beautiful at half size.
    if(view.fps>=50&&view.drawn){
      view.slow=gap>26&&gap<400?view.slow+1:Math.max(0,view.slow-.25)
      if(view.slow>25&&view.scale>.45){view.scale*=.8;view.slow=0}
    }
  }
  if(waiting)wake()
}
function wake(){if(!frame)frame=requestAnimationFrame(tick)}

surface.addEventListener('webglcontextlost',e=>e.preventDefault())
surface.addEventListener('webglcontextrestored',()=>{start();for(const view of views.values())view.drawn=false;wake()})
start()
if(!gl)postMessage({failed:'all',reason:'WebGL 2 is not available'})

onmessage=({data}:MessageEvent<CinemaMessage>)=>{
  if(data.close){views.delete(data.id);return}
  let view=views.get(data.id)
  if(!view){
    if(!data.canvas||!data.scene)return
    const ctx=data.canvas.getContext('2d',{alpha:false})
    if(!ctx)return
    const speed=data.speed??1
    // Starting from the wall clock means two views of a scene match, so an opening melts into the same background.
    view={canvas:data.canvas,ctx,scene:data.scene,w:2,h:2,speed,still:false,fps:60,time:(Date.now()/1000%1800)*speed,
      last:performance.now(),due:0,drawn:false,scale:1,slow:0}
    views.set(data.id,view)
  }
  if(data.scene)view.scene=data.scene
  if(data.w)view.w=data.w
  if(data.h)view.h=data.h
  if(data.speed!==undefined)view.speed=data.speed
  if(data.fps)view.fps=data.fps
  if(data.still!==undefined)view.still=data.still
  view.drawn=false;view.due=0;view.last=performance.now()
  wake()
}
