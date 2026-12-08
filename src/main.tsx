import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Recovery } from './app/Recovery.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Recovery><App /></Recovery>
  </StrictMode>,
)

// Offline shell: the app opens with no network (the book is already on the phone). Production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
