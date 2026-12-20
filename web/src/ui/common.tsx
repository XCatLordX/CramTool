import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Observable } from '../core/library'
import { go, toasts, useObs } from './store'

export function Header({ title, back, actions, sub }: { title: ReactNode; back?: string; actions?: ReactNode; sub?: ReactNode }) {
  return (
    <header className="topbar">
      {back !== undefined && <button className="icon-btn" aria-label="返回" onClick={() => go(back)}>‹</button>}
      <div className="topbar-title">
        <h1>{title}</h1>
        {sub && <div className="topbar-sub">{sub}</div>}
      </div>
      <div className="topbar-actions">{actions}</div>
    </header>
  )
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>{icon}</div>
      <h2>{title}</h2>
      {children}
    </div>
  )
}

export function Progress({ value, label }: { value: number; label?: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  )
}

export function ToastHost() {
  const t = useObs(toasts)
  return t.text ? <div className="toast" role="status">{t.text}</div> : null
}

// ---------- 對話框（取代 alert／confirm／prompt，iPad 加到主畫面後原生對話框很醜）

interface DialogReq {
  title: string; message?: ReactNode; input?: string; placeholder?: string
  confirm?: string; cancel?: string | null; danger?: boolean; multiline?: boolean
  resolve: (v: string | boolean | null) => void
}
class Dialogs extends Observable {
  cur: DialogReq | null = null
  open(r: DialogReq) { this.cur = r; this.emit() }
  close() { this.cur = null; this.emit() }
}
const dialogs = new Dialogs()

export const confirmDialog = (title: string, message?: ReactNode, opts: { confirm?: string; danger?: boolean } = {}) =>
  new Promise<boolean>(res => dialogs.open({ title, message, confirm: opts.confirm ?? '確定', danger: opts.danger, resolve: v => res(v === true) }))

export const promptDialog = (title: string, initial = '', opts: { placeholder?: string; confirm?: string; message?: ReactNode } = {}) =>
  new Promise<string | null>(res => dialogs.open({
    title, input: initial, placeholder: opts.placeholder, message: opts.message, confirm: opts.confirm ?? '確定',
    resolve: v => res(typeof v === 'string' ? v : null),
  }))

export const alertDialog = (title: string, message?: ReactNode) =>
  new Promise<void>(res => dialogs.open({ title, message, confirm: '好', cancel: null, resolve: () => res() }))

export function DialogHost() {
  const d = useObs(dialogs)
  const r = d.cur
  const [val, setVal] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (r?.input !== undefined) { setVal(r.input); setTimeout(() => inputRef.current?.select(), 30) }
  }, [r])
  if (!r) return null
  const done = (v: string | boolean | null) => { dialogs.close(); r.resolve(v) }
  const ok = () => done(r.input !== undefined ? (val.trim() ? val.trim() : null) : true)
  return (
    <Modal onClose={() => done(null)} label={r.title}>
      <h2 className="dialog-title">{r.title}</h2>
      {r.message && <div className="dialog-msg">{r.message}</div>}
      {r.input !== undefined && (
        <input ref={inputRef} className="field" value={val} placeholder={r.placeholder} autoFocus
          onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') ok() }} />
      )}
      <div className="dialog-actions">
        {r.cancel !== null && <button className="btn ghost" onClick={() => done(null)}>{r.cancel ?? '取消'}</button>}
        <button className={`btn ${r.danger ? 'danger' : 'primary'}`} onClick={ok}
          disabled={r.input !== undefined && !val.trim()}>{r.confirm ?? '確定'}</button>
      </div>
    </Modal>
  )
}

export function Modal({ children, onClose, label, wide }: { children: ReactNode; onClose: () => void; label: string; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onClose])
  return (
    <div className="scrim" onClick={onClose}>
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

/** 底部動作選單 */
export function ActionMenu({ title, items, onClose }: {
  title?: string; onClose: () => void
  items: { label: string; onClick: () => void; danger?: boolean; icon?: string }[]
}) {
  return (
    <Modal onClose={onClose} label={title ?? '選單'}>
      {title && <h2 className="dialog-title">{title}</h2>}
      <div className="menu-list">
        {items.map(it => (
          <button key={it.label} className={`menu-item ${it.danger ? 'danger' : ''}`} onClick={() => { onClose(); it.onClick() }}>
            {it.icon && <span className="menu-icon" aria-hidden>{it.icon}</span>}{it.label}
          </button>
        ))}
      </div>
      <button className="btn ghost block" onClick={onClose}>取消</button>
    </Modal>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="row toggle-row">
      <div className="row-main">
        <div className="row-title">{label}</div>
        {hint && <div className="row-sub">{hint}</div>}
      </div>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  )
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={String(o.value)} role="radio" aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** 左右滑動手勢（閱讀分頁、刷題換題） */
export function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null)
  return {
    onTouchStart: (e: React.TouchEvent) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY, t: Date.now() } },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current; start.current = null
      if (!s) return
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x, dy = t.clientY - s.y
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - s.t < 700) {
        const sel = window.getSelection()
        if (sel && !sel.isCollapsed) return
        if (dx < 0) onLeft(); else onRight()
      }
    },
  }
}

export const pct = (v: number) => `${Math.round(v * 100)}%`

export function formatDate(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function relTime(ms: number) {
  const diff = Date.now() - ms
  if (diff < 60_000) return '剛剛'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分鐘前`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小時前`
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`
  const d = new Date(ms)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}
