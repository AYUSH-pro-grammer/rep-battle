import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { duelServer } from './server/plugin.ts'

// Lets an HTTPS tunnel you start yourself reach the local server.
const allowedHosts = ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app']

export default defineConfig({
  plugins: [react(), duelServer()],
  server: { port: 5173, strictPort: true, allowedHosts,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/*.sqlite*', '**/.rep-battle.sqlite*'] },
  },
  preview: { port: 4173, strictPort: true, allowedHosts },
})
