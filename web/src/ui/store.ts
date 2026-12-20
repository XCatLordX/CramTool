import { useEffect, useState, useSyncExternalStore } from 'react'
import { Library, Observable, emptyData, type LibraryData } from '../core/library'
import { QuizSession, ExamSession, type QuizRequest, type ExamRequest, type Cue } from '../core/sessions'
import { parseBank } from '../core/parser'
import sampleBank from '../../../samples/sample_bank.json?raw'

export const APP_VERSION = '1.0.0'

// ---------- 儲存：IndexedDB（單一 JSON），比 localStorage 容量大，且可要求不被瀏覽器清除

const DB = 'cramtool', STORE = 'kv', KEY = 'library'

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

async function loadData(): Promise<LibraryData | null> {
  try {
    const db = await openDb()
    return await new Promise((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(KEY)
      r.onsuccess = () => res((r.result as LibraryData) ?? null)
      r.onerror = () => rej(r.error)
    })
  } catch { return null }
}

async function saveData(d: LibraryData) {
  const db = await openDb()
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(d, KEY)
    tx.oncomplete = () => res()
    tx.onerror = () => rej(tx.error)
  })
}

export const lib = new Library()
let saveTimer: number | undefined
let saveError = false

export async function initStore() {
  const reset = new URLSearchParams(location.search).has('reset')
  const d = reset ? null : await loadData()
  if (d) lib.apply({ ...emptyData(), ...d })
  lib.subscribe(() => {
    window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(flush, 400)
  })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  window.addEventListener('pagehide', flush)
  // 要求「持續性儲存」，降低 Safari 在空間不足時清掉資料的機會
  try { await navigator.storage?.persist?.() } catch { /* 不支援就算了 */ }
}

function flush() {
  window.clearTimeout(saveTimer)
  saveData(lib.snapshot()).then(() => { saveError = false }).catch(() => {
    if (!saveError) { saveError = true; toast('存檔失敗：瀏覽器儲存空間不足或被封鎖，請盡快匯出備份') }
  })
}

/** 觀察 Library 或 Session 的變化 */
export function useObs<T extends Observable>(o: T): T {
  useSyncExternalStore(o.subscribe, o.getVersion)
  return o
}

export const useLib = () => useObs(lib)

// ---------- 路由（hash，GitHub Pages 不需要伺服器設定）

export function useRoute(): string[] {
  const get = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const [r, setR] = useState(get)
  useEffect(() => {
    const f = () => setR(get())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return r
}

export const go = (path: string) => { location.hash = '#/' + path.replace(/^\//, '') }
// ---------- 刷題／模擬考（只存在記憶體）

class Sessions extends Observable {
  quiz: QuizSession | null = null
  exam: ExamSession | null = null
  set(q: QuizSession | null, e: ExamSession | null) { this.quiz = q; this.exam = e; this.emit() }
}
export const sessions = new Sessions()

export function startQuiz(req: QuizRequest) {
  if (!req.questionIds.length) { toast('沒有符合條件的題目'); return }
  sessions.quiz?.abandon()
  const s = new QuizSession(lib, req)
  s.onCue = cue
  sessions.set(s, sessions.exam)
  go('quiz')
}

export function startExam(req: ExamRequest) {
  if (!req.questionIds.length) { toast('沒有符合條件的題目'); return }
  const s = new ExamSession(lib, req)
  s.onCue = cue
  sessions.set(sessions.quiz, s)
  go('exam')
}

// ---------- 提示訊息

class Toasts extends Observable { text: string | null = null; show(t: string) { this.text = t; this.emit() }; clear() { this.text = null; this.emit() } }
export const toasts = new Toasts()
let toastTimer: number | undefined
export function toast(t: string) {
  toasts.show(t)
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toasts.clear(), 2600)
}

export async function copyText(t: string, msg = '已複製') {
  try { await navigator.clipboard.writeText(t); toast(msg) } catch {
    const ta = document.createElement('textarea')
    ta.value = t; document.body.appendChild(ta); ta.select()
    try { document.execCommand('copy'); toast(msg) } catch { toast('複製失敗，請手動選取') }
    ta.remove()
  }
}

// ---------- 音效（WebAudio 合成，不需要音檔）與震動

let audio: AudioContext | null = null
function tone(freqs: number[], dur: number, type: OscillatorType = 'sine', gap = 0.09) {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const t0 = audio.currentTime
    freqs.forEach((f, i) => {
      const o = audio!.createOscillator(), g = audio!.createGain()
      o.type = type; o.frequency.value = f
      const st = t0 + i * gap
      g.gain.setValueAtTime(0.0001, st)
      g.gain.exponentialRampToValueAtTime(0.18, st + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, st + dur)
      o.connect(g).connect(audio!.destination)
      o.start(st); o.stop(st + dur + 0.02)
    })
  } catch { /* 瀏覽器不支援 */ }
}

export function cue(c: Cue) {
  const s = lib.settings
  if (s.soundEnabled) {
    if (c === 'correct') tone([660, 880], 0.18)
    else if (c === 'wrong') tone([220, 185], 0.22, 'triangle', 0.11)
    else tone([523, 659, 784, 1047], 0.25, 'sine', 0.1)
  }
  if (s.hapticsEnabled && 'vibrate' in navigator) {
    try { navigator.vibrate(c === 'correct' ? 20 : c === 'wrong' ? [40, 60, 40] : [30, 40, 30, 40, 60]) } catch { /* iPad 不支援 */ }
  }
}

// ---------- 範例

export function loadSampleBank(): number {
  const r = parseBank(sampleBank)
  const id = lib.importQuestions(r.bankName ?? '範例題庫', r.description, r.questions)
  toast(`已加入範例題庫（${r.questions.length} 題）`)
  return id
}

// ---------- 檔案

export function downloadText(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function pickTextFile(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise(res => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = accept
    input.onchange = async () => {
      const f = input.files?.[0]
      res(f ? { name: f.name, text: await f.text() } : null)
    }
    input.click()
  })
}

/** 是否為寬螢幕（iPad 橫直向、桌機） */
export function useWide() {
  const q = '(min-width: 760px)'
  const [w, setW] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q), f = () => setW(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return w
}
