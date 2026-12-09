import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Recovery } from './app/Recovery.tsx'

// "/" is the website; "/app" (and everything under it) is the product. Old links "/?sample" and "/?demo" still open the app.
const Landing = lazy(() => import('./ui/Landing.tsx').then((m) => ({ default: m.Landing })));
const { pathname, search } = location;
const isSite = pathname === '/' || pathname === '/index.html';
if (isSite && /[?&](sample|demo)\b/.test(search)) location.replace('/app' + search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isSite && !/[?&](sample|demo)\b/.test(search)
      ? <Suspense fallback={null}><Landing /></Suspense>
      : <Recovery><App /></Recovery>}
  </StrictMode>,
)

// Offline shell: the app opens with no network (the book is already on the phone). Production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
