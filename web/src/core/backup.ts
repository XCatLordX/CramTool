import type { Library, LibraryData, Plan } from './library'
import { newQuestion } from './library'
import { THEME_COLORS, type QuestionType, type ThemeColor, type ThemeMode } from './models'
import { isObj } from './lenientJson'
import { MAX_PERIODS, decodePeriods, encodePeriods, migratePeriods, type TimetableEntry } from './timetable'

// 備份檔格式（JSON）——與 Android、iOS 版完全相同，三邊可以互相還原。
// 欄位都當作可能缺少，給預設值，才能讀舊版或另一個平台的備份。

export class BackupError extends Error {}

export const APP_ID = 'CramTool'
export const FORMAT = 1

/* eslint-disable @typescript-eslint/no-explicit-any */
export type BackupFile = {
  app?: string; format?: number; exportedAt?: number; appVersion?: string
  banks?: any[]; questions?: any[]; folders?: any[]; notes?: any[]; answerLog?: any[]; exams?: any[]; plans?: Plan[]; timetable?: any[]
  settings?: Record<string, string>
}

export function decodeBackup(text: string): BackupFile {
  let f: unknown
  try { f = JSON.parse(text) } catch { throw new BackupError('這不是 CramTool 備份檔，或檔案已損壞') }
  if (!isObj(f as any) || (f as BackupFile).app !== APP_ID) throw new BackupError('這不是 CramTool 備份檔')
  if (((f as BackupFile).format ?? 1) > FORMAT) throw new BackupError('備份檔來自較新版本的 App，請先更新 App')
  return f as BackupFile
}

/** 摘要文字：「2 個題庫（30 題）、1 個資料夾、3 篇筆記」 */
export function backupSummary(f: BackupFile): string {
  let s = `${f.banks?.length ?? 0} 個題庫（${f.questions?.length ?? 0} 題）、${f.folders?.length ?? 0} 個資料夾、${f.notes?.length ?? 0} 篇筆記`
  if (f.exams?.length) s += `、${f.exams.length} 次模擬考`
  if (f.plans?.length) s += `、${f.plans.length} 個計畫`
  if (f.timetable?.length) s += `、${f.timetable.length} 堂課`
  return s
}

export function exportBackup(d: LibraryData, appVersion: string): BackupFile {
  return {
    app: APP_ID, format: FORMAT, exportedAt: Date.now(), appVersion,
    banks: d.banks.map(b => ({ id: b.id, name: b.name, description: b.description, createdAt: b.createdAt })),
    questions: d.questions.map(q => ({
      id: q.id, bankId: q.bankId, chapter: q.chapter, type: q.type, stem: q.stem, options: q.options, answers: q.answers,
      explanation: q.explanation, orderInBank: q.orderInBank, attempts: q.attempts, correctCount: q.correctCount, wrongCount: q.wrongCount,
      lastAnsweredAt: q.lastAnsweredAt, lastResultCorrect: q.lastResultCorrect, inWrongBook: q.inWrongBook, reviewStreak: q.reviewStreak, starred: q.starred,
    })),
    folders: d.folders.map(f => ({ id: f.id, parentId: f.parentId, name: f.name, createdAt: f.createdAt })),
    notes: d.notes.map(n => ({
      id: n.id, folderId: n.folderId, title: n.title, content: n.content, createdAt: n.createdAt, updatedAt: n.updatedAt,
      lastOpenedAt: n.lastOpenedAt, readPosition: 0, viewMode: n.viewMode, lessonPage: n.lessonPage,
      completedPages: [...n.completed].sort().join('\n'), pageCount: n.pageCount, sourceType: 0, sourcePath: null,
    })),
    answerLog: d.logs.map(l => ({ questionId: l.questionId, bankId: l.bankId, chapter: l.chapter, correct: l.correct, answeredAt: l.answeredAt, mode: l.mode })),
    exams: d.exams.map(e => ({
      bankId: e.bankId, bankName: e.bankName, startedAt: e.startedAt, finishedAt: e.finishedAt, timeLimitSec: e.timeLimitSec,
      durationSec: e.durationSec, total: e.total, correct: e.correct, unanswered: e.unanswered,
    })),
    plans: d.plans,
    timetable: (d.timetable ?? []).map(e => ({
      day: e.day, period: e.period, span: e.span, title: e.title, room: e.room, teacher: e.teacher, note: e.note, color: e.color, createdAt: e.createdAt,
    })),
    settings: {
      themeMode: d.settings.theme, soundEnabled: String(d.settings.soundEnabled), hapticsEnabled: String(d.settings.hapticsEnabled),
      shuffleOptions: String(d.settings.shuffleOptions), masteryThreshold: String(d.settings.masteryThreshold), fontScale: String(d.settings.fontScale),
      themeColor: d.settings.themeColor, pureBlack: String(d.settings.pureBlack), quizCount: String(d.settings.quizCount),
      timetablePeriods: encodePeriods(d.settings.periods), timetableWeekend: String(d.settings.timetableWeekend),
      timetableTeacher: String(d.settings.timetableTeacher),
    },
  }
}

const TYPES: QuestionType[] = ['SINGLE', 'MULTIPLE', 'TRUE_FALSE', 'FILL', 'SHORT']
const bool = (s: string | undefined) => s === 'true' ? true : s === 'false' ? false : undefined
const str = (v: unknown, d = '') => typeof v === 'string' ? v : d
const num = (v: unknown, d = 0) => typeof v === 'number' && Number.isFinite(v) ? v : d
const numOrNull = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null

/** replace = 先清空現有資料再還原（並套用備份中的設定）；false = 合併。id 全部重新編號。 */
export function restoreBackup(lib: Library, f: BackupFile, replace: boolean) {
  const d: LibraryData = replace ? { ...lib.snapshot(), banks: [], questions: [], folders: [], notes: [], logs: [], exams: [], plans: [], timetable: [] } : lib.snapshot()
  d.banks = [...d.banks]; d.questions = [...d.questions]; d.folders = [...d.folders]; d.notes = [...d.notes]
  d.logs = [...d.logs]; d.exams = [...d.exams]; d.plans = [...d.plans]; d.timetable = [...(d.timetable ?? [])]; d.settings = { ...d.settings }
  const newId = () => d.nextId++
  const now = Date.now()
  const bankMap = new Map<number, number>()
  for (const b of f.banks ?? []) {
    const id = newId(); bankMap.set(b.id, id)
    d.banks.push({ id, name: str(b.name, '題庫'), description: str(b.description), createdAt: num(b.createdAt, now) })
  }
  const qMap = new Map<number, number>()
  for (const q of f.questions ?? []) {
    const b = bankMap.get(q.bankId)
    if (b === undefined) continue
    const id = newId(); qMap.set(q.id, id)
    const n = newQuestion(id, b, {
      chapter: str(q.chapter), type: TYPES.includes(q.type) ? q.type : 'SINGLE', stem: str(q.stem),
      options: Array.isArray(q.options) ? q.options : [], answers: Array.isArray(q.answers) ? q.answers : [], explanation: str(q.explanation),
    }, num(q.orderInBank))
    n.attempts = num(q.attempts); n.correctCount = num(q.correctCount); n.wrongCount = num(q.wrongCount)
    n.lastAnsweredAt = numOrNull(q.lastAnsweredAt); n.lastResultCorrect = typeof q.lastResultCorrect === 'boolean' ? q.lastResultCorrect : null
    n.inWrongBook = q.inWrongBook === true; n.reviewStreak = num(q.reviewStreak); n.starred = q.starred === true
    d.questions.push(n)
  }
  for (const l of f.answerLog ?? []) {
    d.logs.push({ questionId: qMap.get(l.questionId) ?? -1, bankId: bankMap.get(l.bankId) ?? -1, chapter: str(l.chapter), correct: l.correct === true, answeredAt: num(l.answeredAt), mode: l.mode === 1 ? 1 : 0 })
  }
  for (const e of f.exams ?? []) {
    d.exams.push({
      id: newId(), bankId: bankMap.get(e.bankId) ?? -1, bankName: str(e.bankName), startedAt: num(e.startedAt), finishedAt: num(e.finishedAt),
      timeLimitSec: num(e.timeLimitSec), durationSec: num(e.durationSec), total: num(e.total), correct: num(e.correct), unanswered: num(e.unanswered),
    })
  }
  const fMap = new Map<number, number>()
  for (const fo of f.folders ?? []) fMap.set(fo.id, newId())
  for (const fo of f.folders ?? []) {
    d.folders.push({ id: fMap.get(fo.id)!, parentId: fo.parentId != null ? fMap.get(fo.parentId) ?? null : null, name: str(fo.name, '資料夾'), createdAt: num(fo.createdAt, now) })
  }
  const nMap = new Map<number, number>()
  const restoredBanks = d.banks.slice(-bankMap.size)
  for (const n of f.notes ?? []) {
    const id = newId(); nMap.set(n.id, id)
    const title = str(n.title, '未命名筆記')
    // 筆記的小測驗題庫在備份裡是同名「📖 標題」題庫：接回去，作答紀錄才不會重來
    const quizBank = restoredBanks.find(b => b.name === `📖 ${title}`)
    d.notes.push({
      id, folderId: n.folderId != null ? fMap.get(n.folderId) ?? null : null, title, content: str(n.content),
      createdAt: num(n.createdAt, now), updatedAt: num(n.updatedAt, num(n.createdAt, now)), lastOpenedAt: numOrNull(n.lastOpenedAt),
      viewMode: num(n.viewMode), lessonPage: num(n.lessonPage),
      completed: str(n.completedPages).split('\n').filter(x => x.trim()), pageCount: num(n.pageCount), quizBankId: quizBank?.id ?? null,
    })
  }
  for (const p of f.plans ?? []) {
    const np: Plan = { ...p }
    const lt = typeof p.linkType === 'number' ? p.linkType : 0
    const lid = typeof p.linkId === 'number' ? p.linkId : null
    np.linkId = lid === null ? null : lt === 1 ? bankMap.get(lid) ?? null : lt === 2 ? nMap.get(lid) ?? null : lid
    if (np.linkId == null) np.linkType = 0
    np.syncCalendar = false
    d.plans.push(np)
  }
  // 課表：合併時略過完全相同的課（同一天、同節次、同名稱）
  for (const t of f.timetable ?? []) {
    if (!isObj(t) || typeof t.title !== 'string') continue
    const e: TimetableEntry = {
      id: 0, day: Math.min(7, Math.max(1, num(t.day, 1))), period: Math.max(1, num(t.period, 1)), span: Math.min(MAX_PERIODS, Math.max(1, num(t.span, 1))),
      title: t.title, room: str(t.room), teacher: str(t.teacher), note: str(t.note),
      color: (str(t.color) in THEME_COLORS ? t.color : 'BLUE') as ThemeColor, createdAt: num(t.createdAt, now),
    }
    if (d.timetable!.some(o => o.day === e.day && o.period === e.period && o.span === e.span && o.title === e.title)) continue
    d.timetable!.push({ ...e, id: newId() })
  }
  const s = f.settings
  if (replace && s) {
    if (['SYSTEM', 'LIGHT', 'DARK'].includes(s.themeMode)) d.settings.theme = s.themeMode as ThemeMode
    const se = bool(s.soundEnabled); if (se !== undefined) d.settings.soundEnabled = se
    const he = bool(s.hapticsEnabled); if (he !== undefined) d.settings.hapticsEnabled = he
    const so = bool(s.shuffleOptions); if (so !== undefined) d.settings.shuffleOptions = so
    const mt = parseInt(s.masteryThreshold, 10); if (mt >= 1 && mt <= 10) d.settings.masteryThreshold = mt
    const fs = parseFloat(s.fontScale); if (fs >= 0.5 && fs <= 3) d.settings.fontScale = fs
    if (s.themeColor in THEME_COLORS) d.settings.themeColor = s.themeColor as ThemeColor
    const pb = bool(s.pureBlack); if (pb !== undefined) d.settings.pureBlack = pb
    const qc = parseInt(s.quizCount, 10); if (qc >= 0) d.settings.quizCount = qc
    const pp = decodePeriods(s.timetablePeriods); if (pp) d.settings.periods = migratePeriods(pp).slice(0, MAX_PERIODS)
    const tw = bool(s.timetableWeekend); if (tw !== undefined) d.settings.timetableWeekend = tw
    const tt = bool(s.timetableTeacher); if (tt !== undefined) d.settings.timetableTeacher = tt
  }
  lib.apply(d)
  lib.changed()
}
