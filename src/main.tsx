import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { requestPersistentStorage } from './db/db.ts'

registerSW({ immediate: true })
void requestPersistentStorage()

// Bloqueia o zoom nativo do navegador (pinça e Ctrl+roda) — o zoom é do canvas.
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey) e.preventDefault()
  },
  { passive: false },
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
