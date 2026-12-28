import { build } from 'vite'
import { resolve } from 'node:path'

// Keep the static Pages demo on the same offline voices and rhythms as Electron.
await build({
  configFile: false,
  build: {
    outDir: 'website/assets', emptyOutDir: false, copyPublicDir: false,
    lib: { entry: resolve('scripts/percussion-demo.ts'), formats: ['iife'], name: 'LevoraPercussion', fileName: ()=>'percussion.js' }
  }
})
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
const map=JSON.parse(readFileSync('src/renderer/src/audio/ensembleIndex.ts','utf8').split('=')[1])
execFileSync('ffmpeg',['-loglevel','error','-y','-i','src/renderer/src/audio/ensemble.flac','-af','atrim=start_sample='+map.congaOpen[0][1],'website/assets/hands.flac'])
