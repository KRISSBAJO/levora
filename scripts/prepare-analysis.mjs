import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const dir = fileURLToPath(new URL('../src/renderer/public/models/', import.meta.url))
const path = join(dir,'htdemucs.onnx')
const expected = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077'
await mkdir(dir,{recursive:true})
const bytes = await readFile(path).catch(async err => {
  if (err.code !== 'ENOENT') throw err
  const res = await fetch('https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx')
  if (!res.ok) throw Error('Demucs model download failed: '+res.status)
  return Buffer.from(await res.arrayBuffer())
})
if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Unexpected model data. Check the local HTDemucs file.')
try { await writeFile(path,bytes,{flag:'wx'}) } catch(err) { if(err.code!=='EEXIST') throw err }
const wasm = 'ort-wasm-simd-threaded.wasm'
await copyFile(new URL('../node_modules/onnxruntime-web/dist/'+wasm,import.meta.url),join(dir,wasm))
console.log('Offline song analysis assets verified.')
