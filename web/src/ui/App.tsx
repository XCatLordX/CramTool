import { useEffect, type ReactNode } from 'react'
import { go, useRoute, useWide, useLib } from './store'
import { DialogHost, ToastHost } from './common'
import { Icon } from './icons'
import { THEME_COLORS } from '../core/models'
import { HomeView } from './views/HomeView'
import { ImportView } from './views/ImportView'
import { BankView, BrowseView } from './views/BankView'
import { QuizView } from './views/QuizView'
import { ExamView } from './views/ExamView'
import { WrongBookView } from './views/WrongBookView'
import { NotesView } from './views/NotesView'
import { NoteEditView } from './views/NoteEditView'
import { NoteReaderView } from './views/NoteReaderView'
import { StatsView } from './views/StatsView'
import { SettingsView } from './views/SettingsView'
import { TimetableView, TimetableEditView, TimetableSettingsView } from './views/TimetableView'

const TABS = [
  { key: '', label: '刷題', icon: Icon.quiz },
  { key: 'wrong', label: '錯題本', icon: Icon.wrong },
  { key: 'notes', label: '筆記', icon: Icon.notes },
  { key: 'timetable', label: '課表', icon: Icon.timetable },
  { key: 'stats', label: '統計', icon: Icon.stats },
  { key: 'settings', label: '設定', icon: Icon.settings },
]

/** 全螢幕流程（刷題、模擬考、閱讀）不顯示分頁列 */
const IMMERSIVE = new Set(['quiz', 'exam', 'note'])

function tabOf(r: string[]): string {
  const h = r[0] ?? ''
  if (h === 'bank' || h === 'import') return ''
  if (h === 'note-new') return 'notes'
  return h
}

export function App() {
  const r = useRoute()
  const wide = useWide()
  const lib = useLib()
  const theme = lib.settings.theme

  const { themeColor, pureBlack } = lib.settings
  useEffect(() => {
    const root = document.documentElement
    const c = THEME_COLORS[themeColor] ?? THEME_COLORS.INDIGO
    root.style.setProperty('--accent-light', c.light)
    root.style.setProperty('--accent-dark', c.dark)
    if (pureBlack) root.setAttribute('data-black', ''); else root.removeAttribute('data-black')
  }, [themeColor, pureBlack])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'SYSTEM') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light')
    root.style.setProperty('--font-scale', String(lib.settings.fontScale))
  }, [theme, lib.settings.fontScale])

  useEffect(() => { window.scrollTo(0, 0) }, [r.join('/')])

  const immersive = IMMERSIVE.has(r[0] ?? '') && !(r[0] === 'note' && r[2] === 'edit')
  const tab = tabOf(r)
  const wrong = lib.wrongCount

  let view: ReactNode
  switch (r[0] ?? '') {
    case '': view = <HomeView />; break
    case 'import': view = <ImportView target={r[1] ? Number(r[1]) : null} />; break
    case 'bank': view = r[2] === 'browse' ? <BrowseView id={Number(r[1])} /> : <BankView id={Number(r[1])} />; break
    case 'quiz': view = <QuizView />; break
    case 'exam': view = <ExamView />; break
    case 'wrong': view = <WrongBookView />; break
    case 'notes': view = <NotesView folderId={r[1] ? Number(r[1]) : null} />; break
    case 'note-new': view = <NoteEditView id={null} folderId={r[1] ? Number(r[1]) : null} />; break
    case 'note': view = r[2] === 'edit' ? <NoteEditView id={Number(r[1])} folderId={null} /> : <NoteReaderView id={Number(r[1])} />; break
    case 'stats': view = <StatsView />; break
    case 'settings': view = <SettingsView />; break
    case 'timetable':
      view = r[1] === 'settings' ? <TimetableSettingsView />
        : r[1] === 'edit' ? <TimetableEditView key={r[2]} id={Number(r[2])} day={1} period={1} />
        : r[1] === 'new' ? <TimetableEditView key={r.join('/')} id={null} day={Number(r[2])} period={Number(r[3])} />
        : <TimetableView />
      break
    default: view = <HomeView />
  }

  const nav = TABS.map(t => (
    <button key={t.key} className={`nav-item ${tab === t.key ? 'on' : ''}`} aria-current={tab === t.key ? 'page' : undefined}
      onClick={() => go(t.key)}>
      <span className="nav-icon"><t.icon />{t.key === 'wrong' && wrong > 0 && <span className="badge">{wrong > 99 ? '99+' : wrong}</span>}</span>
      <span className="nav-label">{t.label}</span>
    </button>
  ))

  return (
    <div className={`app ${wide ? 'is-wide' : 'is-narrow'} ${immersive ? 'immersive' : ''}`}>
      {!immersive && wide && (
        <nav className="sidebar" aria-label="主選單">
          <div className="brand"><img src="icons/icon-192.png" alt="" width={32} height={32} />CramTool</div>
          {nav}
        </nav>
      )}
      <main className="content">{view}</main>
      {!immersive && !wide && <nav className="tabbar" aria-label="主選單">{nav}</nav>}
      <ToastHost />
      <DialogHost />
    </div>
  )
}
