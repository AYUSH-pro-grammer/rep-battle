import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { BattleApp } from './battle/BattleApp'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('duel') ? <App /> : <BattleApp />}
  </StrictMode>,
)
