import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './brandTheme'
import './index.css'

const CHUNK_RELOAD_KEY = 'safinity.chunk-reload'

function reloadForStaleChunk() {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1') return
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
  } catch {
    // private mode
  }
  window.location.reload()
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  reloadForStaleChunk()
})

window.addEventListener('unhandledrejection', (event) => {
  const message = String(event.reason?.message || event.reason || '')
  if (/Failed to fetch dynamically imported module|Expected a JavaScript-or-Wasm module script/i.test(message)) {
    event.preventDefault()
    reloadForStaleChunk()
  }
})

window.addEventListener('load', () => {
  try { sessionStorage.removeItem(CHUNK_RELOAD_KEY) } catch { /* private mode */ }
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
