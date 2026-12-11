import { useCallback, useEffect, useRef, useState } from 'react'
import { BATTLE_PATH, type Board, type Command, type MatchInvite, type MatchView, type Message, type Profile, type Search } from './protocol'

/** The live connection for matchmaking and matches. The session cookie says who this is. */
export function useBattle(userId: string | null, onSignedOut: () => void = () => {}) {
  const socket = useRef<WebSocket | null>(null)
  const offset = useRef(0)
  const signedOut = useRef(onSignedOut)
  useEffect(() => { signedOut.current = onSignedOut }, [onSignedOut])
  const [attempt, setAttempt] = useState(0)
  const [online, setOnline] = useState(false)
  const [profile, setProfile] = useState<Profile | null | undefined>()
  const [search, setSearch] = useState<Search | null>(null)
  const [match, setMatch] = useState<MatchView | null>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const [invites, setInvites] = useState<MatchInvite[]>([])
  /** Goes up whenever friends or challenges change, so screens can fetch again. */
  const [social, setSocial] = useState(0)
  const [error, setError] = useState('')
  const [elsewhere, setElsewhere] = useState(false)
  const send = useCallback((command: Command) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(command))
  }, [])
  const serverNow = useCallback(() => Date.now() + offset.current, [])

  useEffect(() => {
    if (!userId) return
    let disposed = false
    let retry = 0
    let attempts = 0
    let bestRtt = Infinity
    setElsewhere(false)
    function connect() {
      bestRtt = Infinity
      const url = new URL(BATTLE_PATH, location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(url)
      let opened = false
      socket.current = ws
      ws.onopen = () => {
        opened = true
        attempts = 0
        send({ type: 'ping', sentAt: Date.now() })
      }
      ws.onmessage = ({ data }) => {
        const message: Message = JSON.parse(data)
        switch (message.type) {
          case 'hello':
            setProfile(message.profile)
            setOnline(true)
            setError('')
            break
          case 'profile': setProfile(message.profile); break
          case 'state': setSearch(message.search); setMatch(message.match); setInvites(message.invites ?? []); break
          case 'social': setSocial((n) => n + 1); break
          case 'board': setBoard(message.board); break
          case 'error': setError(message.text); break
          case 'pong': {
            const rtt = Date.now() - message.sentAt
            if (rtt <= bestRtt) {
              bestRtt = rtt
              offset.current = message.now - message.sentAt - rtt / 2
            }
            break
          }
        }
      }
      ws.onclose = ({ code }) => {
        if (disposed || socket.current !== ws) return
        setOnline(false)
        if (code === 4001) {
          setElsewhere(true)
          setError('')
          checkSession()
          return
        }
        // A refused connection may mean the session ended, e.g. signed out in another tab.
        if (!opened) checkSession()
        attempts++
        retry = window.setTimeout(connect, Math.min(5000, 400 * attempts))
      }
    }
    function checkSession() {
      fetch('/api/me', { credentials: 'same-origin' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { user: unknown } | null) => { if (!disposed && data && !data.user) signedOut.current() })
        .catch(() => {})
    }
    connect()
    const ping = window.setInterval(() => send({ type: 'ping', sentAt: Date.now() }), 3_000)
    return () => {
      disposed = true
      clearTimeout(retry)
      clearInterval(ping)
      socket.current?.close()
      socket.current = null
      setOnline(false)
      setSearch(null)
      setMatch(null)
      setInvites([])
    }
  }, [send, userId, attempt])

  const act = useCallback((command: Command) => {
    setError('')
    send(command)
  }, [send])
  const reconnect = useCallback(() => setAttempt((n) => n + 1), [])
  const clearError = useCallback(() => setError(''), [])
  return { online, profile, search, match, board, invites, social, error, elsewhere, send, act, serverNow, reconnect, clearError }
}
export type Battle = ReturnType<typeof useBattle>
