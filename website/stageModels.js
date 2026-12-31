import {installAction} from './hornAction.js'
import {GLTFLoader} from './assets/GLTFLoader.js'
import * as T from './assets/three.js'

// The vintage alto uses a single atlas. Keep fine engraving and normal detail
// while separating the lacquer, bell lining and keywork in local coordinates.
function finishAlto(model){
  const original=model.material
  const m=new T.MeshPhysicalMaterial({
    map:original.map,normalMap:original.normalMap,normalScale:new T.Vector2(.38,.38),
    aoMap:original.aoMap,aoMapIntensity:.35,metalness:.87,roughness:.22,
    clearcoat:1,clearcoatRoughness:.13,envMapIntensity:2.25
  })
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 localAlto;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n localAlto=position;')
    shader.fragmentShader='varying vec3 localAlto;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 p=localAlto;
      float h=p.y+.95;
      float detail=clamp(dot(diffuseColor.rgb,vec3(.28,.57,.15)),0.,1.);
      vec3 gold=vec3(1.,.55,.17)*(.54+detail*.95);
      vec3 blue=vec3(.026,.05,.38)*(.65+detail);
      float bell=1.-smoothstep(-.015,.005,p.x+.29*h-.107);
      float lip=smoothstep(.676,.687,h-.48*(p.x+.22));
      float neck=smoothstep(1.46,1.53,h)*(1.-smoothstep(1.71,1.75,h));
      float bow=1.-smoothstep(.095,.13,h);
      float enamel=max(max(bell*(1.-lip),neck),bow);
      diffuseColor.rgb=mix(gold,blue,enamel);
      if(h>1.76 && p.x>.235)diffuseColor.rgb=vec3(.014,.01,.024);
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      totalEmissiveRadiance+=enamel*edge*mix(vec3(.015,.56,1.),vec3(.65,.02,1.),smoothstep(-.8,.8,normal.x));
    `)
  }
  model.material=m
  model.scale.setScalar(1.94)
  model.position.set(-.085,.35,0)
  model.rotation.y=.41
}

export async function loadStage({horns,refresh,renderer,signal}){
  const loader=new GLTFLoader()
  const [trumpet,sax]=await Promise.all(['trumpet','alto'].map(async name=>{
    const file=await loader.loadAsync(new URL('./assets/'+name+'.glb',import.meta.url).href)
    const model=file.scene.getObjectByProperty('isMesh',true)
    model.material.envMapIntensity=1.7
    model.material.roughness=.72
    model.castShadow=model.receiveShadow=true
    return model
  }))
  if(signal.aborted)return

  for(const [name,model] of [['trumpet',trumpet],['alto',sax]]){
    const pivot=horns[name]
    pivot.children[0].visible=false
    pivot.children[0].traverse(o=>{o.raycast=()=>{}})
    model.geometry.center()
    model.scale.setScalar(1.54)
    model.userData.voice=name
    if(name==='trumpet')model.rotation.set(Math.PI/2,0,Math.PI/2)
    else finishAlto(model)
    pivot.userData.action=installAction(model,name)
    pivot.add(model)
  }
  renderer.shadowMap.needsUpdate=true
  refresh()
}
