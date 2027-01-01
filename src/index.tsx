/* @refresh reload */
import { render } from '@solidjs/web'
import '@fontsource-variable/inter-tight'
import './index.css'
import App from './App.tsx'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // SW registration failed (e.g. non-HTTPS dev host); app still works.
    })
  })
}

const root = document.getElementById('root')

render(() => <App />, root!)
