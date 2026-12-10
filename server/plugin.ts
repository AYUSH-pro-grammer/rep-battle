import type { IncomingMessage, Server } from 'node:http'
import type { Plugin } from 'vite'
import { WebSocketServer, type WebSocket } from 'ws'
import { DUEL_PATH, type ServerMessage } from '../src/duel/protocol.ts'
import { BATTLE_PATH, type Message } from '../src/battle/protocol.ts'
import { BattleHub } from './battle.ts'
import { Ratings } from './ratings.ts'
import { DuelHub, type Peer } from './hub.ts'

const HEARTBEAT_MS = 5000
const MAX_MESSAGES_PER_SECOND = 30

/** Adds the duel server to `vite` and `vite preview`, on the same port as the app. */
export function duelServer(): Plugin {
  const attach = (server: { httpServer: unknown }) => {
    if (server.httpServer) attachDuels(server.httpServer as Server)
  }
  return { name: 'duel-server', configureServer: attach, configurePreviewServer: attach }
}

function attachDuels(http: Server): void {
  const seconds = Number(process.env.DUEL_SECONDS)
  const hub = new DuelHub(seconds > 0 ? { roundMs: seconds * 1000 } : {})
  const ratings = new Ratings(process.env.BATTLE_DB ?? '.rep-battle.sqlite')
  const battle = new BattleHub(ratings)
  const clock = setInterval(() => {
    try { battle.tick() } catch (error) { console.error('Battle timer failed', error) }
  }, 50)
  clock.unref()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })

  http.on('upgrade', (req, socket, head) => {
    // Vite has its own WebSocket on this server; leave every other path to it.
    const path = req.url?.split('?')[0]
    if (path !== DUEL_PATH && path !== BATTLE_PATH) return
    if (!sameOrigin(req)) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (path === BATTLE_PATH) serveBattle(battle, ws)
      else serve(hub, ws, req)
    })
  })
  http.on('close', () => {
    for (const ws of wss.clients) ws.terminate()
    clearInterval(clock)
    ratings.db.close()
  })
}

/** Stops other websites from opening duels through a visitor's browser. */
function sameOrigin(req: IncomingMessage): boolean {
  try {
    return new URL(req.headers.origin ?? '').host === req.headers.host
  } catch {
    return false
  }
}

function serve(hub: DuelHub, ws: WebSocket, req: IncomingMessage): void {
  const send = (message: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message))
  }
  const peer: Peer = { send }
  let alive = true
  let recent = 0
  const everySecond = setInterval(() => (recent = 0), 1000)
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, HEARTBEAT_MS)
  const stopSharing = sharePublicOrigin(req, send)

  ws.on('pong', () => (alive = true))
  ws.on('message', (data) => {
    if (++recent > MAX_MESSAGES_PER_SECOND) return ws.terminate()
    hub.receive(peer, data.toString())
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    clearInterval(everySecond)
    clearInterval(heartbeat)
    stopSharing()
    hub.disconnect(peer)
  })
}

/**
 * A QR code that says "localhost" is useless on another phone. When the page was
 * opened that way, look for an ngrok tunnel to this port on this computer and
 * send its address. Keeps looking, in case ngrok is started later.
 */
function sharePublicOrigin(
  req: IncomingMessage,
  send: (message: ServerMessage) => void,
): () => void {
  const host = req.headers.host ?? ''
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host)) return () => {}
  const port = req.socket.localPort
  const look = async () => {
    const origin = await findNgrok(port)
    if (!origin) return
    clearInterval(timer)
    send({ type: 'public-origin', origin })
  }
  const timer = setInterval(look, 3000)
  void look()
  return () => clearInterval(timer)
}

async function findNgrok(port: number | undefined): Promise<string | null> {
  try {
    const res = await fetch('http://127.0.0.1:4040/api/tunnels', {
      signal: AbortSignal.timeout(1000),
    })
    const { tunnels } = (await res.json()) as {
      tunnels: { public_url: string; config: { addr: string } }[]
    }
    const match = tunnels.find(
      (t) => t.public_url.startsWith('https://') && t.config.addr.endsWith(`:${port}`),
    )
    return match?.public_url ?? null
  } catch {
    return null
  }
}

function serveBattle(hub: BattleHub, ws: WebSocket) {
  const peer = {
    send: (payload: Message) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload))
    },
    close: () => ws.close(4001, 'Guest opened another tab'),
  }
  let seen = true
  let recent = 0
  let windowStarted = Date.now()
  const heartbeat = setInterval(() => {
    if (!seen) return ws.terminate()
    seen = false
    ws.ping()
  }, HEARTBEAT_MS)
  ws.on('pong', () => { seen = true })
  ws.on('message', (data) => {
    const now = Date.now()
    if (now - windowStarted >= 1000) {
      recent = 0
      windowStarted = now
    }
    if (++recent > MAX_MESSAGES_PER_SECOND) return ws.terminate()
    try {
      hub.receive(peer, data.toString())
    } catch (error) {
      console.error('Battle message failed', error)
      peer.send({ type: 'error', text: 'Battle is temporarily unavailable. Please retry.' })
    }
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    clearInterval(heartbeat)
    hub.disconnect(peer)
  })
}
