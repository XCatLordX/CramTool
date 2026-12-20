import { Observable, type Library } from './library'
import type { Question } from './models'
import { gradeChoice, gradeFill } from './grader'
import { optionOrder } from './shuffle'

/** 音效／震動提示（畫面層負責播放） */
export type Cue = 'correct' | 'wrong' | 'finish'

export interface QuizRequest {
  title: string
  questionIds: number[]
  /** 錯題複習模式：結果頁顯示移出錯題本的題數 */
  isReview?: boolean
  /** 從筆記小節小測驗進入：結果頁顯示「繼續下一節」 */
  lessonNoteId?: number
  /** 小測驗所屬的小節標題 */
  lessonSection?: string
}

export interface AnswerRecord { question: Question; correct: boolean }

const isChoice = (q: Question) => q.type === 'SINGLE' || q.type === 'MULTIPLE'
const identity = (n: number) => Array.from({ length: n }, (_, i) => i)

/** 刷題流程：一題一題作答，立即顯示對錯 */
export class QuizSession extends Observable {
  readonly questions: Question[]
  index = 0
  /** 目前這題選了哪些選項（原始索引） */
  selected = new Set<number>()
  input = ''
  revealed = false
  /** null = 簡答題尚未自評 */
  correct: boolean | null = null
  records: AnswerRecord[] = []
  finished = false
  /** 本次練習中被移出錯題本的題數 */
  masteredCount = 0
  readonly optionOrder = new Map<number, number[]>()
  onCue?: (c: Cue) => void
  private committed = false

  constructor(private lib: Library, readonly request: QuizRequest, rand: () => number = Math.random) {
    super()
    this.questions = lib.questions(request.questionIds)
    if (lib.settings.shuffleOptions) for (const q of this.questions) if (isChoice(q)) {
      const o = optionOrder(q.options, lib.lastOptionOrder.get(q.id), rand)
      this.optionOrder.set(q.id, o); lib.lastOptionOrder.set(q.id, o)
    }
  }

  get current(): Question | undefined { return this.questions[this.index] }
  get isLast() { return this.index >= this.questions.length - 1 }
  order(q: Question) { return this.optionOrder.get(q.id) ?? identity(q.options.length) }

  toggleOption(original: number) {
    const q = this.current
    if (!q || this.revealed) return
    if (q.type === 'MULTIPLE') {
      const s = new Set(this.selected)
      if (s.has(original)) s.delete(original); else s.add(original)
      this.selected = s
    } else this.selected = new Set([original])
    this.emit()
  }

  setInput(s: string) { this.input = s; this.emit() }

  get canSubmit() {
    const q = this.current
    if (!q) return false
    return q.type === 'FILL' ? this.input.trim() !== '' : q.type === 'SHORT' ? true : this.selected.size > 0
  }

  submit() {
    const q = this.current
    if (!q || this.revealed) return
    this.correct = q.type === 'FILL' ? gradeFill(q, this.input) : q.type === 'SHORT' ? null : gradeChoice(q, this.selected)
    this.revealed = true
    if (this.correct !== null) this.onCue?.(this.correct ? 'correct' : 'wrong')
    this.emit()
  }

  /** 簡答自評，或填空題自動批改太嚴格時手動改判 */
  judge(ok: boolean) {
    if (!this.revealed || this.correct === ok) return
    this.correct = ok
    this.onCue?.(ok ? 'correct' : 'wrong')
    this.emit()
  }

  next() {
    this.commitCurrent()
    if (this.isLast) this.finish()
    else {
      this.index++
      this.selected = new Set(); this.input = ''; this.revealed = false; this.correct = null; this.committed = false
    }
    this.emit()
  }

  finishEarly() { this.commitCurrent(); this.finish(); this.emit() }

  /** 使用者直接離開畫面時呼叫：已看過答案的那題仍要記錄 */
  abandon() { if (!this.finished) this.commitCurrent() }

  private finish() {
    this.finished = true
    if (this.records.length) this.onCue?.('finish')
  }

  private commitCurrent() {
    const q = this.current
    if (!q || !this.revealed || this.correct === null || this.committed) return
    this.committed = true
    this.records.push({ question: q, correct: this.correct })
    const wasWrong = this.lib.question(q.id)?.inWrongBook === true
    this.lib.recordAnswer(q.id, this.correct)
    if (wasWrong && this.lib.question(q.id)?.inWrongBook === false) this.masteredCount++
  }

  get wrongRecords() { return this.records.filter(r => !r.correct) }
  get rightCount() { return this.records.filter(r => r.correct).length }
}

export interface ExamRequest {
  bankId: number; bankName: string; questionIds: number[]
  /** 0 = 不限時 */
  timeLimitSec: number
  shuffleOptions: boolean
}

export interface ExamItem { question: Question; answered: boolean; correct: boolean | null; flagged: boolean }

/** 模擬考：全部作答完交卷，交卷後才看成績與解析 */
export class ExamSession extends Observable {
  readonly questions: Question[]
  readonly optionOrder = new Map<number, number[]>()
  readonly startedAt: number
  index = 0
  selected = new Map<number, Set<number>>()
  texts = new Map<number, string>()
  flagged = new Set<number>()
  finished = false
  autoSubmitted = false
  elapsedSec = 0
  items: ExamItem[] = []
  selfGrades = new Map<number, boolean>()
  resultId: number | null = null
  onCue?: (c: Cue) => void

  constructor(private lib: Library, readonly request: ExamRequest, now = Date.now(), rand: () => number = Math.random) {
    super()
    this.startedAt = now
    this.questions = lib.questions(request.questionIds)
    for (const q of this.questions) {
      if (request.shuffleOptions && isChoice(q)) {
        const o = optionOrder(q.options, lib.lastOptionOrder.get(q.id), rand)
        this.optionOrder.set(q.id, o); lib.lastOptionOrder.set(q.id, o)
      } else this.optionOrder.set(q.id, identity(q.options.length))
    }
  }

  get current(): Question | undefined { return this.questions[this.index] }
  order(q: Question) { return this.optionOrder.get(q.id) ?? identity(q.options.length) }
  get remainingSec(): number | null { return this.request.timeLimitSec > 0 ? Math.max(0, this.request.timeLimitSec - this.elapsedSec) : null }

  /** 由畫面每秒呼叫；時間到自動交卷 */
  tick(now = Date.now()) {
    if (this.finished) return
    this.elapsedSec = Math.floor((now - this.startedAt) / 1000)
    if (this.remainingSec === 0) this.submit(true, now)
    else this.emit()
  }

  isAnswered(q: Question) {
    return q.type === 'FILL' || q.type === 'SHORT' ? (this.texts.get(q.id) ?? '').trim() !== '' : (this.selected.get(q.id)?.size ?? 0) > 0
  }
  get answeredCount() { return this.questions.filter(q => this.isAnswered(q)).length }

  toggleOption(q: Question, original: number) {
    if (this.finished) return
    const cur = new Set(this.selected.get(q.id) ?? [])
    if (q.type === 'MULTIPLE') { if (cur.has(original)) cur.delete(original); else cur.add(original) }
    else { const had = cur.has(original); cur.clear(); if (!had) cur.add(original) }
    this.selected.set(q.id, cur)
    this.emit()
  }

  setText(q: Question, s: string) { if (!this.finished) { this.texts.set(q.id, s); this.emit() } }
  text(q: Question) { return this.texts.get(q.id) ?? '' }
  toggleFlag(q: Question) { if (this.flagged.has(q.id)) this.flagged.delete(q.id); else this.flagged.add(q.id); this.emit() }
  goTo(i: number) { this.index = Math.min(Math.max(0, i), Math.max(0, this.questions.length - 1)); this.emit() }

  submit(auto = false, now = Date.now()) {
    if (this.finished) return
    this.finished = true
    this.autoSubmitted = auto
    this.elapsedSec = Math.floor((now - this.startedAt) / 1000)
    this.items = this.questions.map(q => {
      const answered = this.isAnswered(q)
      const c = !answered ? false : q.type === 'SHORT' ? null : q.type === 'FILL' ? gradeFill(q, this.texts.get(q.id) ?? '') : gradeChoice(q, this.selected.get(q.id) ?? new Set())
      return { question: q, answered, correct: c, flagged: this.flagged.has(q.id) }
    })
    this.onCue?.('finish')
    // 未作答也算答錯，收進錯題本
    for (const it of this.items) if (it.correct !== null) this.lib.recordAnswer(it.question.id, it.correct, 1, now)
    this.resultId = this.lib.addExam(this.result(now))
    this.emit()
  }

  /** 簡答題自評（可改判，作答紀錄只記第一次） */
  gradeShort(q: Question, ok: boolean) {
    const first = !this.selfGrades.has(q.id)
    this.selfGrades.set(q.id, ok)
    if (first) this.lib.recordAnswer(q.id, ok, 1)
    if (this.resultId !== null) {
      const old = this.lib.exams.find(e => e.id === this.resultId)
      this.lib.updateExam({ ...this.result(old?.finishedAt ?? Date.now()), id: this.resultId })
    }
    this.emit()
  }

  correctOf(it: ExamItem): boolean | null { return it.correct ?? this.selfGrades.get(it.question.id) ?? null }
  get correctCount() { return this.items.filter(i => this.correctOf(i) === true).length }
  get pendingShort() { return this.items.filter(i => i.correct === null && !this.selfGrades.has(i.question.id)) }
  get score() { return this.items.length ? Math.round(this.correctCount * 100 / this.items.length) : 0 }
  get wrongIds() { return this.items.filter(i => this.correctOf(i) === false).map(i => i.question.id) }

  private result(now: number) {
    return {
      id: 0, bankId: this.request.bankId, bankName: this.request.bankName, startedAt: this.startedAt, finishedAt: now,
      timeLimitSec: this.request.timeLimitSec, durationSec: this.elapsedSec, total: this.items.length,
      correct: this.correctCount, unanswered: this.items.filter(i => !i.answered).length,
    }
  }
}
