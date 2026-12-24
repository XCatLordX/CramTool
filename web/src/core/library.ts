import { type AnswerLog, type AnswerMode, type Bank, type ExamResult, type Folder, type Note, type Question, type QuestionType, type Settings, defaultSettings, completedCount } from './models'
import type { ParsedQuestion } from './parser'
import { extractQuizzes } from './lesson'
import { dayKey, type ChapterStat } from './stats'
import { MAX_PERIODS, migratePeriods, overlaps, remapPeriod, type PeriodTime, type TimetableEntry } from './timetable'

/** 簡單的可訂閱物件：React 用 useSyncExternalStore 觀察 version */
export class Observable {
  private listeners = new Set<() => void>()
  version = 0
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  getVersion = () => this.version
  protected emit() { this.version++; this.listeners.forEach(f => f()) }
}

export type QuestionSource = 'all' | 'unanswered' | 'wrongBook' | 'everWrong' | 'starred'
export const sourceLabel: Record<QuestionSource, string> = {
  all: '全部', unanswered: '未作答', wrongBook: '錯題本', everWrong: '曾答錯', starred: '已收藏',
}
export const sourceMatches = (s: QuestionSource, q: Question) =>
  s === 'all' ? true : s === 'unanswered' ? q.attempts === 0 : s === 'wrongBook' ? q.inWrongBook : s === 'everWrong' ? q.wrongCount > 0 : q.starred

export interface Summary { total: number; answered: number; wrong: number }
export interface BankSummary extends Summary { bank: Bank }
export interface ChapterSummary extends Summary { chapter: string }
export interface BankStat extends Summary { bankId: number; name: string; attempts: number; correct: number }

/** Android 的學習計畫：網頁版暫不支援，原樣保留，備份回 Android 時不會遺失 */
export type Plan = Record<string, unknown> & { linkType?: number; linkId?: number | null }

export interface LibraryData {
  version: number; nextId: number
  banks: Bank[]; questions: Question[]; folders: Folder[]; notes: Note[]
  logs: AnswerLog[]; exams: ExamResult[]; settings: Settings; plans: Plan[]
  timetable?: TimetableEntry[]
}

export const emptyData = (): LibraryData => ({
  version: 1, nextId: 1, banks: [], questions: [], folders: [], notes: [], logs: [], exams: [], settings: defaultSettings(), plans: [], timetable: [],
})

const now = () => Date.now()

/** 所有資料與操作（規則與 Android／iOS 版相同） */
export class Library extends Observable {
  banks: Bank[] = []
  questionsById = new Map<number, Question>()
  folders: Folder[] = []
  notes: Note[] = []
  logs: AnswerLog[] = []
  exams: ExamResult[] = []
  settings: Settings = defaultSettings()
  plans: Plan[] = []
  timetable: TimetableEntry[] = []
  private nextId = 1
  /** 每題上次顯示的選項順序：下次出題時避開（不存檔） */
  lastOptionOrder = new Map<number, number[]>()

  constructor(data?: LibraryData) { super(); if (data) this.apply(data) }

  apply(d: LibraryData) {
    this.nextId = d.nextId; this.banks = d.banks; this.folders = d.folders; this.notes = d.notes
    this.logs = d.logs; this.exams = d.exams; this.settings = { ...defaultSettings(), ...d.settings }; this.settings.periods = migratePeriods(this.settings.periods); this.plans = d.plans ?? []
    this.timetable = d.timetable ?? []
    this.questionsById = new Map(d.questions.map(q => [q.id, q]))
  }

  snapshot(): LibraryData {
    return {
      version: 1, nextId: this.nextId, banks: this.banks,
      questions: [...this.questionsById.values()].sort((a, b) => a.id - b.id),
      folders: this.folders, notes: this.notes, logs: this.logs, exams: this.exams, settings: this.settings, plans: this.plans,
      timetable: this.timetable,
    }
  }

  changed() { this.emit() }
  private newId() { return this.nextId++ }

  setSettings(p: Partial<Settings>) { this.settings = { ...this.settings, ...p }; this.changed() }

  // ---- 課表

  classes() { return [...this.timetable].sort((a, b) => a.day - b.day || a.period - b.period) }
  classById(id: number) { return this.timetable.find(e => e.id === id) }
  /** 同時段的其他課（允許，課表上並排顯示） */
  sameTime(e: Pick<TimetableEntry, 'id' | 'day' | 'period' | 'span'>) { return this.timetable.filter(o => overlaps(e, o)) }

  /** 新增（id = 0）或修改 */
  saveClass(e: Omit<TimetableEntry, 'id' | 'createdAt'> & { id?: number }) {
    const id = e.id || 0
    if (id) this.timetable = this.timetable.map(o => o.id === id ? { ...o, ...e, id } : o)
    else this.timetable = [...this.timetable, { ...e, id: this.newId(), createdAt: now() }]
    this.changed()
  }

  /** 換一套節次（例如台大 1–10 節 → 完整 0–D 節）：已排的課依節次名稱對到新位置 */
  applyPeriods(next: PeriodTime[]) {
    const from = this.settings.periods
    this.timetable = this.timetable.map(e => ({ ...e, period: remapPeriod(e.period, from, next) }))
    this.setSettings({ periods: next.slice(0, MAX_PERIODS) })
  }

  deleteClass(id: number) { this.timetable = this.timetable.filter(e => e.id !== id); this.changed() }

  // ---- 題庫查詢

  bank(id: number) { return this.banks.find(b => b.id === id) }
  question(id: number) { return this.questionsById.get(id) }
  questions(ids: number[]): Question[] { return ids.map(i => this.questionsById.get(i)).filter((q): q is Question => !!q) }
  questionsOf(bankId: number): Question[] {
    return [...this.questionsById.values()].filter(q => q.bankId === bankId)
      .sort((a, b) => a.orderInBank !== b.orderInBank ? a.orderInBank - b.orderInBank : a.id - b.id)
  }

  get bankSummaries(): BankSummary[] {
    const agg = new Map<number, Summary>()
    for (const q of this.questionsById.values()) {
      const a = agg.get(q.bankId) ?? { total: 0, answered: 0, wrong: 0 }
      agg.set(q.bankId, { total: a.total + 1, answered: a.answered + (q.attempts > 0 ? 1 : 0), wrong: a.wrong + (q.inWrongBook ? 1 : 0) })
    }
    return [...this.banks].sort((a, b) => b.createdAt - a.createdAt).map(bank => ({ bank, ...(agg.get(bank.id) ?? { total: 0, answered: 0, wrong: 0 }) }))
  }

  /** 章節依第一次出現的題號排序 */
  chapters(bankId: number): ChapterSummary[] {
    const agg = new Map<string, Summary>()
    for (const q of this.questionsOf(bankId)) {
      const a = agg.get(q.chapter) ?? { total: 0, answered: 0, wrong: 0 }
      agg.set(q.chapter, { total: a.total + 1, answered: a.answered + (q.attempts > 0 ? 1 : 0), wrong: a.wrong + (q.inWrongBook ? 1 : 0) })
    }
    return [...agg].map(([chapter, s]) => ({ chapter, ...s }))
  }

  /** 錯題本：最近答錯的在前 */
  get wrongQuestions(): Question[] {
    return [...this.questionsById.values()].filter(q => q.inWrongBook).sort((a, b) => (b.lastAnsweredAt ?? 0) - (a.lastAnsweredAt ?? 0))
  }
  get wrongCount() { let n = 0; for (const q of this.questionsById.values()) if (q.inWrongBook) n++; return n }

  // ---- 題庫操作

  /** targetBankId 為 null 時建立新題庫；否則附加到既有題庫 */
  importQuestions(bankName: string, description: string, parsed: ParsedQuestion[], targetBankId: number | null = null): number {
    let bankId: number
    if (targetBankId !== null && this.bank(targetBankId)) bankId = targetBankId
    else { bankId = this.newId(); this.banks.push({ id: bankId, name: bankName, description, createdAt: now() }) }
    let start = -1
    for (const q of this.questionsById.values()) if (q.bankId === bankId) start = Math.max(start, q.orderInBank)
    start++
    parsed.forEach((p, i) => {
      const id = this.newId()
      this.questionsById.set(id, newQuestion(id, bankId, p, start + i))
    })
    this.banks = [...this.banks]
    this.changed()
    return bankId
  }

  renameBank(id: number, name: string) {
    this.banks = this.banks.map(b => b.id === id ? { ...b, name } : b); this.changed()
  }

  deleteBanks(ids: Set<number>) {
    this.banks = this.banks.filter(b => !ids.has(b.id))
    for (const [id, q] of this.questionsById) if (ids.has(q.bankId)) this.questionsById.delete(id)
    this.notes = this.notes.map(n => n.quizBankId !== null && ids.has(n.quizBankId) ? { ...n, quizBankId: null } : n)
    this.changed()
  }

  resetStats(bankIds?: Set<number>) {
    for (const [id, q] of this.questionsById) {
      if (bankIds && !bankIds.has(q.bankId)) continue
      this.questionsById.set(id, { ...q, attempts: 0, correctCount: 0, wrongCount: 0, lastAnsweredAt: null, lastResultCorrect: null, inWrongBook: false, reviewStreak: 0 })
    }
    if (bankIds) this.logs = this.logs.filter(l => !bankIds.has(l.bankId)); else { this.logs = []; this.exams = [] }
    this.changed()
  }

  /** 記錄一次作答並套用錯題本規則：答錯 → 進錯題本；錯題連續答對達門檻 → 移出 */
  recordAnswer(questionId: number, correct: boolean, mode: AnswerMode = 0, time = now()) {
    const old = this.questionsById.get(questionId)
    if (!old) return
    const q = { ...old }
    this.logs = [...this.logs, { questionId: q.id, bankId: q.bankId, chapter: q.chapter, correct, answeredAt: time, mode }]
    if (!correct) { q.inWrongBook = true; q.reviewStreak = 0 } else if (q.inWrongBook) {
      q.reviewStreak++
      if (q.reviewStreak >= this.settings.masteryThreshold) { q.inWrongBook = false; q.reviewStreak = 0 }
    }
    q.attempts++
    if (correct) q.correctCount++; else q.wrongCount++
    q.lastAnsweredAt = time; q.lastResultCorrect = correct
    this.questionsById.set(questionId, q)
    this.changed()
  }

  private updateQ(id: number, f: (q: Question) => Question) {
    const q = this.questionsById.get(id); if (!q) return
    this.questionsById.set(id, f(q)); this.changed()
  }
  setStarred(id: number, v: boolean) { this.updateQ(id, q => ({ ...q, starred: v })) }
  setInWrongBook(id: number, v: boolean) { this.updateQ(id, q => ({ ...q, inWrongBook: v, reviewStreak: 0 })) }

  // ---- 模擬考

  addExam(r: ExamResult): number { const e = { ...r, id: this.newId() }; this.exams = [...this.exams, e]; this.changed(); return e.id }
  updateExam(r: ExamResult) { this.exams = this.exams.map(e => e.id === r.id ? r : e); this.changed() }

  // ---- 筆記與資料夾

  note(id: number) { return this.notes.find(n => n.id === id) }
  folder(id: number) { return this.folders.find(f => f.id === id) }
  subfolders(parent: number | null) {
    return this.folders.filter(f => f.parentId === parent).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }))
  }
  notesIn(folder: number | null) { return this.notes.filter(n => n.folderId === folder).sort((a, b) => b.updatedAt - a.updatedAt) }

  /** 資料夾路徑（最上層在前） */
  folderPath(id: number | null): Folder[] {
    const path: Folder[] = []
    let cur = id, guard = 0
    while (cur !== null && guard++ < 64) { const f = this.folder(cur); if (!f) break; path.unshift(f); cur = f.parentId }
    return path
  }

  createFolder(name: string, parent: number | null): number {
    const id = this.newId(); this.folders = [...this.folders, { id, parentId: parent, name, createdAt: now() }]; this.changed(); return id
  }
  renameFolder(id: number, name: string) { this.folders = this.folders.map(f => f.id === id ? { ...f, name } : f); this.changed() }

  /** 刪除資料夾：連同裡面的子資料夾與筆記一起刪除 */
  deleteFolders(ids: Set<number>) {
    const all = new Set(ids)
    let grew = true
    while (grew) {
      grew = false
      for (const f of this.folders) if (f.parentId !== null && all.has(f.parentId) && !all.has(f.id)) { all.add(f.id); grew = true }
    }
    this.deleteNotes(new Set(this.notes.filter(n => n.folderId !== null && all.has(n.folderId)).map(n => n.id)))
    this.folders = this.folders.filter(f => !all.has(f.id))
    this.changed()
  }

  /** 移動筆記與資料夾（資料夾不能移到自己裡面） */
  move(noteIds: Set<number>, folderIds: Set<number>, target: number | null) {
    const targetPath = new Set(this.folderPath(target).map(f => f.id))
    this.folders = this.folders.map(f => folderIds.has(f.id) && !targetPath.has(f.id) ? { ...f, parentId: target } : f)
    this.notes = this.notes.map(n => noteIds.has(n.id) ? { ...n, folderId: target } : n)
    this.changed()
  }

  createNote(title: string, content: string, folder: number | null): number {
    const id = this.newId(), t = now()
    this.notes = [...this.notes, { id, folderId: folder, title, content, createdAt: t, updatedAt: t, lastOpenedAt: null, viewMode: 0, lessonPage: 0, completed: [], pageCount: 0, quizBankId: null }]
    this.syncQuizzes(id)
    this.changed()
    return id
  }

  updateNote(id: number, title: string, content: string) {
    this.notes = this.notes.map(n => n.id === id ? { ...n, title, content, updatedAt: now() } : n)
    this.syncQuizzes(id)
    this.changed()
  }

  deleteNotes(ids: Set<number>) {
    const quizBanks = new Set(this.notes.filter(n => ids.has(n.id) && n.quizBankId !== null).map(n => n.quizBankId!))
    this.notes = this.notes.filter(n => !ids.has(n.id))
    if (quizBanks.size) this.deleteBanks(quizBanks)
    this.changed()
  }

  /** 閱讀狀態（開啟時間、頁碼、頁數、閱讀模式）——不改「更新時間」 */
  updateReading(id: number, p: Partial<Pick<Note, 'lastOpenedAt' | 'lessonPage' | 'pageCount' | 'viewMode' | 'completed'>>) {
    const n = this.note(id); if (!n) return
    const next = { ...n, ...p }
    if (JSON.stringify(next) === JSON.stringify(n)) return
    this.notes = this.notes.map(x => x.id === id ? next : x)
    this.changed()
  }

  setSectionCompleted(id: number, title: string, done: boolean) {
    const n = this.note(id); if (!n) return
    const s = new Set(n.completed)
    if (done) s.add(title); else s.delete(title)
    this.updateReading(id, { completed: [...s] })
  }

  /**
   * 筆記內嵌小測驗 → 題庫「📖 筆記名稱」，章節 = 小節標題。
   * 以「小節＋題目文字」比對：沒變的題目保留作答紀錄。回傳題目總數。
   */
  syncQuizzes(noteId: number): number {
    const note = this.note(noteId)
    if (!note) return 0
    const setBank = (quizBankId: number | null) => { this.notes = this.notes.map(n => n.id === noteId ? { ...n, quizBankId } : n) }
    const quizzes = extractQuizzes(note.content).filter(q => q.questions.length)
    let bankId = note.quizBankId !== null && this.bank(note.quizBankId) ? note.quizBankId : null
    if (!quizzes.length) {
      if (bankId !== null) {
        this.banks = this.banks.filter(b => b.id !== bankId)
        for (const [id, q] of this.questionsById) if (q.bankId === bankId) this.questionsById.delete(id)
      }
      setBank(null)
      return 0
    }
    const name = `📖 ${note.title}`
    if (bankId !== null) this.banks = this.banks.map(b => b.id === bankId ? { ...b, name } : b)
    else {
      bankId = this.newId()
      this.banks = [...this.banks, { id: bankId, name, description: `筆記「${note.title}」各小節的小測驗（自動建立）`, createdAt: now() }]
    }
    const bid = bankId
    const existing = new Map<string, Question>()
    for (const q of this.questionsById.values()) if (q.bankId === bid) existing.set(`${q.chapter}\u0001${q.stem.trim()}`, q)
    const keep = new Set<number>()
    let order = 0
    for (const sq of quizzes) for (const pq of sq.questions) {
      const old = existing.get(`${sq.section}\u0001${pq.stem.trim()}`)
      if (old) {
        keep.add(old.id)
        this.questionsById.set(old.id, { ...old, type: pq.type, options: pq.options, answers: pq.answers, explanation: pq.explanation, orderInBank: order })
      } else {
        const id = this.newId()
        this.questionsById.set(id, newQuestion(id, bid, { ...pq, chapter: sq.section }, order))
        keep.add(id)
      }
      order++
    }
    for (const q of existing.values()) if (!keep.has(q.id)) this.questionsById.delete(q.id)
    setBank(bid)
    return order
  }

  /** 小節小測驗的題目 id（依題號） */
  quizQuestionIds(noteId: number, section: string): number[] {
    const b = this.note(noteId)?.quizBankId
    if (b == null) return []
    return this.questionsOf(b).filter(q => q.chapter === section).map(q => q.id)
  }

  // ---- 統計

  get activeDays() { return new Set(this.logs.map(l => dayKey(new Date(l.answeredAt)))) }

  get chapterStats(): ChapterStat[] {
    const agg = new Map<string, ChapterStat>()
    const counts = new Map<string, number>()
    for (const q of this.questionsById.values()) { const k = `${q.bankId}\u0001${q.chapter}`; counts.set(k, (counts.get(k) ?? 0) + 1) }
    for (const l of this.logs) {
      const k = `${l.bankId}\u0001${l.chapter}`
      const b = this.bank(l.bankId)
      if (!b) continue
      const a = agg.get(k) ?? { bankId: l.bankId, bankName: b.name, chapter: l.chapter, attempts: 0, correct: 0, questions: counts.get(k) ?? 0 }
      agg.set(k, { ...a, attempts: a.attempts + 1, correct: a.correct + (l.correct ? 1 : 0) })
    }
    return [...agg.values()]
  }

  get bankStats(): BankStat[] {
    return this.bankSummaries.map(s => {
      const ls = this.logs.filter(l => l.bankId === s.bank.id)
      return { bankId: s.bank.id, name: s.bank.name, total: s.total, answered: s.answered, wrong: s.wrong, attempts: ls.length, correct: ls.filter(l => l.correct).length }
    })
  }

  /** 筆記學習進度 */
  get lessonProgress() {
    return this.notes.reduce((a, n) => ({ done: a.done + completedCount(n), total: a.total + n.pageCount }), { done: 0, total: 0 })
  }

}

export function newQuestion(id: number, bankId: number, p: { chapter: string; type: QuestionType; stem: string; options: string[]; answers: string[]; explanation: string }, orderInBank: number): Question {
  return {
    id, bankId, chapter: p.chapter, type: p.type, stem: p.stem, options: p.options, answers: p.answers, explanation: p.explanation, orderInBank,
    attempts: 0, correctCount: 0, wrongCount: 0, lastAnsweredAt: null, lastResultCorrect: null, inWrongBook: false, reviewStreak: 0, starred: false,
  }
}
