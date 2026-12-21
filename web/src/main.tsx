import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { initStore } from './ui/store'
import './styles.css'

async function main() {
  await initStore()
  createRoot(document.getElementById('root')!).render(<App />)
  // 離線快取（GitHub Pages 是 https，可以註冊 Service Worker）
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* 不影響使用 */ })
  }
}
void main()
