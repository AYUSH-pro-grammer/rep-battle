import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { duelServer } from './server/plugin.ts'

// Lets an HTTPS tunnel you start yourself, or a Render web service, reach the server.
const allowedHosts = ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.onrender.com']

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  plugins: [react(), duelServer()],
  // Each game is its own page, apart from the React app.
  build: {
    // The licenses of every bundled package (React, three.js and others), served at /licenses.md.
    license: { fileName: 'licenses.md' },
    // three.js makes Ridge Run's page large, and only that page loads it.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: {
        app: page('./index.html'),
        volleyball: page('./games/volleyball/index.html'),
        candyRun: page('./games/candy-run/index.html'),
        boxing: page('./games/boxing/index.html'),
        ridgeRun: page('./games/ridge-run/index.html'),
      },
    },
  },
  server: { port: 5173, strictPort: true, allowedHosts,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/*.sqlite*', '**/.rep-battle.sqlite*'] },
  },
  preview: { port: 4173, strictPort: true, allowedHosts },
})
