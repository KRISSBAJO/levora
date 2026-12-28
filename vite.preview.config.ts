import {aceClient} from './src/shared/aceClient'
/**
 * Runs only the renderer in a normal browser (no Electron), for quick UI work.
 * Settings fall back to localStorage. Start with: npm run preview:web
 */
import { resolve } from 'node:path'
import { build, defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const shared = {
  root: resolve(__dirname, 'src/renderer'),
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@renderer': resolve(__dirname, 'src/renderer/src')
    }
  },
}

export default defineConfig({
  ...shared,
  plugins: [react(), tailwindcss(), {
    name: 'levora-local-fallback',
    apply: 'serve',
    async configureServer(server) {
      server.middlewares.use('/levora-ace',async(req,res)=>{
        if(req.method!=='POST'||req.headers['content-type']!=='application/json'||!['http://127.0.0.1:5174','http://localhost:5174'].includes(req.headers.origin||'')){res.statusCode=403;res.end();return}
        res.setHeader('Content-Type','application/json')
        try{
          let raw=''
          req.setEncoding('utf8')
          for await(const part of req){raw+=part;if(raw.length>10000)throw Error('Request too large')}
          const {action,value}=JSON.parse(raw)
          const result=await aceClient(action,value)
          if(typeof result==='string')res.end(JSON.stringify({result}))
          else{res.setHeader('Content-Type','audio/wav');res.end(result)}
        }catch(error){res.end(JSON.stringify({error:String(error)}))}
      })
      // Cache a complete production bundle, never the development module graph.
      try {
        const result = await build({
          ...shared, configFile: false, publicDir: false, base: '/levora-offline/',
          plugins: [react(), tailwindcss()], logLevel: 'warn',
          build: { write: false }
        })
        if (!('output' in result)) return
        const files = new Map<string, Buffer>()
        const hash = createHash('sha256')
        for (const item of result.output) {
          const bytes = Buffer.from(item.type === 'chunk' ? item.code : item.source)
          files.set('/levora-offline/' + item.fileName, bytes)
          hash.update(item.fileName).update(bytes)
        }
        const worker = 'const version = "levora-preview-' + hash.digest('hex') +
          '", files = ' + JSON.stringify([...files.keys()]) + ';\n' +
          readFileSync(resolve(__dirname, 'preview-worker.js'), 'utf8')
        server.middlewares.use((req, res, next) => {
          const path = req.url || ''
          if (path === '/preview-worker.js') {
            res.setHeader('Content-Type', 'text/javascript')
            res.setHeader('Cache-Control', 'no-cache')
            return res.end(worker)
          }
          if (path === '/preview-register.js') {
            res.setHeader('Content-Type', 'text/javascript')
            return res.end("navigator.serviceWorker?.register('/preview-worker.js').catch(console.warn)")
          }
          if (!files.has(path)) return next()
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('Content-Type', path.endsWith('.html') ? 'text/html' :
            path.endsWith('.css') ? 'text/css' : 'text/javascript')
          res.end(files.get(path))
        })
      } catch (error) {
        console.warn('Offline preview unavailable', error)
      }
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: '/preview-register.js', defer: true } }]
    }
  }],
  server: { port: 5174, strictPort: true }
})
