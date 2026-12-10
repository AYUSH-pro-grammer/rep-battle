import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

const root = createRoot(document.getElementById('root')!)

// ?duel opens the first live duel prototype, which has its own dark styles.
if (new URLSearchParams(location.search).has('duel')) {
  void Promise.all([import('./App'), import('./styles.css')])
    .then(([{ App }]) => root.render(<StrictMode><App /></StrictMode>))
} else {
  void import('./app/Root').then(({ Root }) => root.render(<StrictMode><Root /></StrictMode>))
}
