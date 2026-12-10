import { useCallback, useEffect, useRef, useState } from 'react'
import { load, save } from '../storage'
import { BATTLE_PATH, type Board, type Command, type MatchView, type Message, type Profile, type Search } from './protocol'

const TOKEN = 'rep-battle-guest'
export function useBattle() {
  const socket = useRef<WebSocket | null>(null)
  const offset = useRef(0)
  const [online, setOnline] = useState(false)
  const [profile, setProfile] = useState<Profile | null | undefined>()
  const [search, setSearch] = useState<Search | null>(null)
  const [match, setMatch] = useState<MatchView | null>(null)
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState('')
  const send = useCallback((command: Command) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(command))
  }, [])
  const serverNow = useCallback(() => Date.now() + offset.current, [])

  useEffect(() => {
    let disposed = false
    let retry = 0
    let bestRtt = Infinity
    let token = load('localStorage', TOKEN)
    function connect() {
      bestRtt = Infinity
      const url = new URL(BATTLE_PATH, location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(url)
      socket.current = ws
      ws.onopen = () => {
        send({ type: 'hello', token })
        send({ type: 'ping', sentAt: Date.now() })
      }
      ws.onmessage = ({ data }) => {
        const message: Message = JSON.parse(data)
        switch (message.type) {
          case 'hello':
            token = message.token
            save('localStorage', TOKEN, token)
            setProfile(message.profile)
            setOnline(true)
            setError('')
            break
          case 'profile': setProfile(message.profile); break
          case 'state': setSearch(message.search); setMatch(message.match); break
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
        if (disposed) return
        setOnline(false)
        if (code !== 4001) retry = window.setTimeout(connect, 500)
      }
    }
    connect()
    const ping = window.setInterval(() => send({ type: 'ping', sentAt: Date.now() }), 3_000)
    return () => {
      disposed = true
      clearTimeout(retry)
      clearInterval(ping)
      socket.current?.close()
    }
  }, [send])

  function act(command: Command) {
    setError('')
    send(command)
  }
  return { online, profile, search, match, board, error, send, act, serverNow }
}
