import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'

/** 打包後產生 sw.js：預先快取所有檔案，離線也能開（新版上線時快取名稱跟著換） */
function serviceWorker(): Plugin {
  return {
    name: 'cramtool-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const pub = readdirSync('public', { recursive: true, withFileTypes: true })
        .filter(d => d.isFile()).map(d => `${d.parentPath ?? (d as unknown as { path: string }).path}/${d.name}`.replace(/^public\/?/, ''))
      const files = ['./', ...Object.keys(bundle), ...pub].map(f => (f.startsWith('./') ? f : `./${f}`))
      const version = createHash('sha256').update(files.join('|') + Object.values(bundle).map(b => ('code' in b ? b.code : String(b.source).length)).join('')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(version, files) })
    },
  }
}

const swSource = (version: string, files: string[]) => `// 自動產生
const CACHE = 'cramtool-${version}'
const FILES = ${JSON.stringify(files)}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cramtool-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (req.mode === 'navigate') {
    // 網頁本身：先試網路（拿到新版），離線時用快取。
    // 只有 app 本體（/ 或 index.html）存成 './'，其他頁面（例如 privacy.html）照自己的網址存，免得離線時打開 app 變成別頁
    const path = new URL(req.url).pathname
    const key = path.endsWith('/') || path.endsWith('/index.html') ? './' : req
    e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)) } return r })
      .catch(() => caches.match(key, { ignoreSearch: true })))
    return
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)) }
    return r
  })))
})
`

// base './'：放在 GitHub Pages 的子路徑（/CramTool/）也能正常載入
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  build: { target: 'safari15', sourcemap: false },
  server: { fs: { allow: ['..'] } },
  test: { globals: true, environment: 'node' },
} as never)
