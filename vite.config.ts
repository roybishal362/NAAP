import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { voiceMiddleware } from './server/voice.mjs'

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'studio-voice',
    configureServer(server) { server.middlewares.use('/api/voice', voiceMiddleware()) },
    configurePreviewServer(server) { server.middlewares.use('/api/voice', voiceMiddleware()) },
  }, {
    // Link previews need absolute image URLs. On Vercel the production domain is known at build time.
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('__NAAP_SITE__',
      process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : (process.env.NAAP_SITE_URL ?? '')),
  }],
  server: { port: 5173 },
})
