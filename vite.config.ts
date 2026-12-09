import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { aiMiddleware, voiceMiddleware } from './server/voice.mjs'

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'studio-voice',
    configureServer(server) { server.middlewares.use('/api/voice', voiceMiddleware()); server.middlewares.use('/api/ai', aiMiddleware()) },
    configurePreviewServer(server) { server.middlewares.use('/api/voice', voiceMiddleware()); server.middlewares.use('/api/ai', aiMiddleware()) },
  }, {
    name: 'offline-route-assets',
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle).filter(file => file.startsWith('assets/') && (/\.(js|css)$/.test(file) || /(?:(?:archivo-latin|anek-devanagari-devanagari)-wdth-|baskervville-latin-400-normal-).*\.woff2$/.test(file))).map(file => '/' + file)
      const source = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + JSON.stringify(assets) + ';') })
    },
  }, {
    // Link previews need absolute image URLs. On Vercel the production domain is known at build time.
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('__NAAP_SITE__',
      process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : (process.env.NAAP_SITE_URL ?? '')),
  }],
  server: { port: 5173 },
})
