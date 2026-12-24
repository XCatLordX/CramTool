import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseBank, mergeResults } from '../parser'
import { gradeChoice, gradeFill } from '../grader'
import { canShuffle, displayLetter, optionOrder, remapLetters } from '../shuffle'
import { inlineSpans, parseMarkdown, plainText, guessTitle } from '../markdown'
import { appendContinuation, extractQuizzes, paginate, stripOuterFence } from '../lesson'
import { lastDays, niceMax, streak } from '../stats'
import { Library } from '../library'
import { QuizSession, ExamSession } from '../sessions'
import { decodeBackup, exportBackup, restoreBackup } from '../backup'
import { samplePrompt } from '../prompts'
import { newQuestion } from '../library'
import { examScore } from '../models'
import { DEFAULT_PERIODS, NTU_FULL, decodePeriods, encodePeriods, labelOf, layoutLanes, migratePeriods, nextPeriod, periodRange, periodTimeRange } from '../timetable'

const sample = () => readFileSync(resolve(__dirname, '../../../../samples/sample_bank.json'), 'utf8')

/** 可重現的亂數（測試用） */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

function sampleLibrary() {
  const lib = new Library()
  const id = lib.importQuestions('資料結構', '', parseBank(sample()).questions)
  return { lib, id }
}

describe('parser', () => {
  it('reads the shared sample bank', () => {
    const r = parseBank(sample())
    expect(r.questions).toHaveLength(8)
    expect(r.questions[0].type).toBe('SINGLE')
    expect(r.questions[0].answers).toEqual(['1'])
    expect(r.questions[0].options).toEqual(['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'])
    expect(r.warnings).toEqual([])
  })

  it('tolerates LLM formats', () => {
    const raw = `這是題目：
\`\`\`json
{
  bank: '資料結構',
  // 註解
  "questions": [
    {"題目": "哪些是線性結構？", "options": ["A. 陣列", "B. 樹", "C. 佇列"], "answer": "AC", "章節": "Ch1",},
    {"question": "堆疊是 LIFO", "answer": true},
    {"question": "二元樹每個節點最多幾個子節點", "answer": "2"},
    {"question": "選 2", "options": ["x", "y", "z"], "answer": 2},
    {"question": "物件選項", "options": {"B": "乙", "A": "甲"}, "correct_answer": "乙"},
    {"question": "沒有答案", "options": ["1", "2"]},
  ]
}
\`\`\``
    const r = parseBank(raw)
    expect(r.bankName).toBe('資料結構')
    expect(r.questions).toHaveLength(5)
    expect(r.questions[0].type).toBe('MULTIPLE')
    expect(r.questions[0].options).toEqual(['陣列', '樹', '佇列'])
    expect(r.questions[0].answers).toEqual(['0', '2'])
    expect(r.questions[0].chapter).toBe('Ch1')
    expect(r.questions[1].type).toBe('TRUE_FALSE')
    expect(r.questions[1].answers).toEqual(['0'])
    expect(r.questions[2].type).toBe('FILL')
    expect(r.questions[3].answers).toEqual(['2'])
    expect(r.questions[4].options).toEqual(['甲', '乙'])
    expect(r.questions[4].answers).toEqual(['1'])
    expect(r.warnings).toHaveLength(1)
  })

  it('salvages truncated output and merges', () => {
    const full = sample()
    const cut = full.slice(0, Math.floor(full.length * 2 / 3))
    const r = parseBank(cut)
    expect(r.truncated).toBe(true)
    expect(r.questions.length).toBeGreaterThan(2)
    expect(r.questions.length).toBeLessThan(8)
    const [m, dup] = mergeResults(r, parseBank(full))
    expect(m.questions).toHaveLength(8)
    expect(dup).toBe(r.questions.length)
    expect(m.truncated).toBe(false)
  })

  it('errors', () => {
    expect(() => parseBank('沒有 JSON')).toThrow()
    expect(() => parseBank('{"questions": []}')).toThrow()
  })

  it('grades', () => {
    const q = newQuestion(1, 1, { chapter: 'c', type: 'FILL', stem: 's', options: [], answers: ['O(n log n)'], explanation: '' }, 0)
    expect(gradeFill(q, 'ｏ(n log n)。')).toBe(true)
    expect(gradeFill(q, ' ')).toBe(false)
    const m = { ...q, type: 'MULTIPLE' as const, answers: ['0', '2'] }
    expect(gradeChoice(m, new Set([2, 0]))).toBe(true)
    expect(gradeChoice(m, new Set([0]))).toBe(false)
  })
})

describe('option shuffle', () => {
  const four = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)']
  it('never keeps the original order and moves around', () => {
    const r = seeded(1)
    const pos = new Set<number>()
    for (let i = 0; i < 200; i++) {
      const o = optionOrder(four, null, r)
      expect([...o].sort()).toEqual([0, 1, 2, 3])
      expect(o).not.toEqual([0, 1, 2, 3])
      pos.add(o.indexOf(0))
    }
    expect(pos.size).toBe(4)
  })
  it('avoids previous', () => {
    const r = seeded(7)
    let last: number[] | null = null
    for (let i = 0; i < 100; i++) { const o = optionOrder(['甲', '乙'], last, r); if (last) expect(o).not.toEqual(last); last = o }
  })
  it('keeps order when options refer to each other', () => {
    expect(canShuffle(['貓', '狗', '魚', '以上皆是'])).toBe(false)
    expect(canShuffle(['x', 'y', 'None of the above'])).toBe(false)
    expect(canShuffle(['x', 'y', 'z', 'A 和 B'])).toBe(false)
    expect(canShuffle(['60 分以上', 'Java, Python', 'a, b', 'DNA'])).toBe(true)
    expect(optionOrder(['貓', '狗', '以上皆非'])).toEqual([0, 1, 2])
  })
  it('remaps letters', () => {
    const order = [2, 0, 3, 1]
    expect(displayLetter(0, order)).toBe('B')
    expect(displayLetter(2, null)).toBe('C')
    expect(remapLetters('答案是 A。(C) 錯在…；選項 B 也不對，D選項 太慢。答案：A、C', order, 4))
      .toBe('答案是 B。(A) 錯在…；選項 D 也不對，C選項 太慢。答案：B、A')
    expect(remapLetters('A stack is LIFO (see DNA).', order, 4)).toBe('A stack is LIFO (see DNA).')
  })
})

describe('notes', () => {
  it('parses markdown blocks', () => {
    const b = parseMarkdown(`# 標題
第一段
第二行

- 項目 **粗體**
  接續
1. 第一
- [x] 完成
> 引言
---
| a | b |
|---|---|
| 1 | 2 \\| 3 |
\`\`\`swift
let x = 1
\`\`\`
$$x^2$$
![圖](a.png)`)
    expect(b).toEqual([
      { k: 'heading', level: 1, text: '標題' },
      { k: 'paragraph', text: '第一段\n第二行' },
      { k: 'list', depth: 0, marker: null, text: '項目 **粗體** 接續', checked: null },
      { k: 'list', depth: 0, marker: '1.', text: '第一', checked: null },
      { k: 'list', depth: 0, marker: null, text: '完成', checked: true },
      { k: 'quote', text: '引言' },
      { k: 'rule' },
      { k: 'table', header: ['a', 'b'], rows: [['1', '2 | 3']] },
      { k: 'code', language: 'swift', code: 'let x = 1' },
      { k: 'math', text: 'x^2' },
      { k: 'image', alt: '圖', src: 'a.png' },
    ])
    expect(plainText('**粗** [連結](u) `c` *斜*')).toBe('粗 連結 c 斜')
    expect(guessTitle('\n\n## 嗨 **你**\n內文')).toBe('嗨 你')
  })

  it('splits inline spans', () => {
    const s = inlineSpans('普通 **粗 *斜*** `code` $x$ [連](http://a) a_b_c')
    expect(s.map(x => x.text)).toEqual(['普通 ', '粗 ', '斜', ' ', 'code', ' ', 'x', ' ', '連', ' a_b_c'])
    expect(s[2].styles).toEqual(['bold', 'italic'])
    expect(s[4].styles).toEqual(['code'])
    expect(s[8].styles).toEqual([{ link: 'http://a' }])
  })

  it('paginates the sample lesson like Android', () => {
    const pages = paginate(parseMarkdown(samplePrompt))
    expect(pages.map(p => p.title)).toEqual(['導讀', '4 堆疊與佇列', '4.1 堆疊（Stack）', '4.2 佇列（Queue）', '5 樹', '5.1 二元樹'])
    expect(pages.map(p => p.depth)).toEqual([0, 1, 2, 2, 1, 2])
    expect(pages[2].chapter).toBe('4 堆疊與佇列')
    expect(pages[1].chapter).toBeNull()
    const qz = extractQuizzes(samplePrompt)
    expect(qz.map(q => q.section)).toEqual(['4.1 堆疊（Stack）', '4.2 佇列（Queue）', '5.1 二元樹'])
    expect(qz.map(q => q.questions.length)).toEqual([3, 3, 3])
    expect(qz.every(q => q.warnings.length === 0)).toBe(true)
    expect(qz[0].questions[0].chapter).toBe('4.1 堆疊（Stack）')
  })

  it('strips fences and appends continuation', () => {
    expect(stripOuterFence('```markdown\n# A\n```')).toBe('# A')
    expect(appendContinuation('# A\n內容\n（未完，請回覆「繼續」）\n', '```md\n### 1.2\n```')).toBe('# A\n內容\n\n### 1.2')
  })

  it('computes stats', () => {
    const today = new Date(2026, 2, 10, 12)
    const s = streak(new Set(['2026-03-10', '2026-03-09', '2026-03-08', '2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04']), today)
    expect(s).toEqual({ current: 3, best: 4 })
    expect(streak(new Set(['2026-03-09']), today).current).toBe(1)
    const logs = [true, false].map(c => ({ questionId: 1, bankId: 1, chapter: 'c', correct: c, answeredAt: today.getTime(), mode: 0 as const }))
    const bars = lastDays(logs, today, 3)
    expect(bars.map(b => b.day)).toEqual(['2026-03-08', '2026-03-09', '2026-03-10'])
    expect(bars[2].total).toBe(2)
    expect(niceMax(37)).toBe(50)
  })
})

describe('library', () => {
  it('imports and lists chapters', () => {
    const { lib, id } = sampleLibrary()
    expect(lib.questionsOf(id)).toHaveLength(8)
    expect(lib.bankSummaries[0].total).toBe(8)
    lib.importQuestions('x', '', [{ chapter: '新', type: 'FILL', stem: 's', options: [], answers: ['a'], explanation: '' }], id)
    expect(lib.questionsOf(id).at(-1)!.orderInBank).toBe(8)
    expect(lib.chapters(id).at(-1)!.chapter).toBe('新')
  })

  it('applies wrong-book rules', () => {
    const { lib, id } = sampleLibrary()
    const q = lib.questionsOf(id)[0].id
    lib.recordAnswer(q, false)
    expect(lib.question(q)!.inWrongBook).toBe(true)
    expect(lib.wrongCount).toBe(1)
    lib.recordAnswer(q, true)
    expect(lib.question(q)!.inWrongBook).toBe(true)
    lib.recordAnswer(q, true)
    expect(lib.question(q)!.inWrongBook).toBe(false)
    expect(lib.question(q)!.attempts).toBe(3)
    lib.resetStats(new Set([id]))
    expect(lib.question(q)!.attempts).toBe(0)
    expect(lib.logs).toEqual([])
  })

  it('runs a quiz session with shuffled options', () => {
    const { lib, id } = sampleLibrary()
    const ids = lib.questionsOf(id).map(q => q.id)
    const r = seeded(5)
    const s = new QuizSession(lib, { title: 't', questionIds: ids }, r)
    const cues: string[] = []
    s.onCue = c => cues.push(c)
    const q0 = s.current!
    expect(s.order(q0)).not.toEqual([0, 1, 2, 3])
    s.toggleOption(0); s.submit()
    expect(s.correct).toBe(false)
    s.next()
    const s2 = new QuizSession(lib, { title: 't', questionIds: [q0.id] }, r)
    expect(s2.order(q0)).not.toEqual(s.order(q0))
    lib.setSettings({ shuffleOptions: false })
    expect(new QuizSession(lib, { title: 't', questionIds: [q0.id] }).order(q0)).toEqual([0, 1, 2, 3])
    s.finishEarly()
    expect(s.finished).toBe(true)
    expect(s.records).toHaveLength(1)
    expect(cues).toEqual(['wrong', 'finish'])
    expect(lib.question(q0.id)!.inWrongBook).toBe(true)
  })

  it('runs a timed exam', () => {
    const { lib, id } = sampleLibrary()
    const qs = lib.questionsOf(id)
    const e = new ExamSession(lib, { bankId: id, bankName: '資料結構', questionIds: qs.map(q => q.id), timeLimitSec: 60, shuffleOptions: true }, 0, seeded(9))
    e.toggleOption(qs[0], 1)
    const short = qs.find(q => q.type === 'SHORT')
    if (short) e.setText(short, '用兩個堆疊')
    e.tick(30_000)
    expect(e.remainingSec).toBe(30)
    e.tick(61_000)
    expect(e.finished && e.autoSubmitted).toBe(true)
    expect(e.correctCount).toBe(1)
    expect(lib.exams).toHaveLength(1)
    expect(lib.exams[0].unanswered).toBe(qs.length - e.answeredCount)
    if (short) {
      e.gradeShort(short, true)
      expect(lib.exams[0].correct).toBe(2)
      expect(e.pendingShort).toEqual([])
    }
    expect(lib.logs.every(l => l.mode === 1)).toBe(true)
  })

  it('manages notes, folders and quiz sync', () => {
    const lib = new Library()
    const f = lib.createFolder('期中', null)
    const sub = lib.createFolder('Ch4', f)
    const n = lib.createNote('資料結構', samplePrompt, sub)
    const bankId = lib.note(n)!.quizBankId!
    expect(lib.bank(bankId)!.name).toBe('📖 資料結構')
    expect(lib.questionsOf(bankId)).toHaveLength(9)
    const ids = lib.quizQuestionIds(n, '4.1 堆疊（Stack）')
    expect(ids).toHaveLength(3)
    lib.recordAnswer(ids[0], true)
    lib.updateNote(n, '資料結構', samplePrompt + '\n補充')
    expect(lib.question(ids[0])!.attempts).toBe(1)
    expect(lib.folderPath(sub).map(x => x.name)).toEqual(['期中', 'Ch4'])
    lib.move(new Set(), new Set([f]), sub)
    expect(lib.folder(f)!.parentId).toBeNull()
    lib.move(new Set([n]), new Set(), null)
    expect(lib.note(n)!.folderId).toBeNull()
    lib.updateNote(n, '資料結構', '# 沒有測驗')
    expect(lib.bank(bankId)).toBeUndefined()
    lib.deleteFolders(new Set([f]))
    expect(lib.folders).toEqual([])
    expect(lib.notes).toHaveLength(1)
  })

  it('round-trips backups and keeps quiz bank links', () => {
    const { lib, id } = sampleLibrary()
    const q = lib.questionsOf(id)[0].id
    lib.recordAnswer(q, false)
    const f = lib.createFolder('夾', null)
    const n = lib.createNote('筆記', samplePrompt, f)
    lib.setSectionCompleted(n, '導讀', true)
    lib.setSettings({ masteryThreshold: 3 })
    // 存檔／讀檔
    const again = new Library(JSON.parse(JSON.stringify(lib.snapshot())))
    expect(again.question(q)!.inWrongBook).toBe(true)
    expect(again.note(n)!.completed).toEqual(['導讀'])

    const text = JSON.stringify(exportBackup(lib.snapshot(), '1.0'))
    const other = new Library()
    restoreBackup(other, decodeBackup(text), true)
    expect(other.banks).toHaveLength(2)
    expect(other.wrongCount).toBe(1)
    expect(other.logs[0].questionId).toBe(other.wrongQuestions[0].id)
    expect(other.settings.masteryThreshold).toBe(3)
    expect(other.notes[0].folderId).toBe(other.folders[0].id)
    // 筆記接回原本的小測驗題庫，而不是重建
    expect(other.bank(other.notes[0].quizBankId!)!.name).toBe('📖 筆記')
    restoreBackup(other, decodeBackup(text), false)
    expect(other.banks).toHaveLength(4)
    expect(() => decodeBackup('{"app":"X"}')).toThrow()
  })

  it('reads Android backups', () => {
    const json = `{"app":"CramTool","format":1,"exportedAt":1,"appVersion":"0.10.1",
     "banks":[{"id":5,"name":"生物","description":"","createdAt":10}],
     "questions":[{"id":50,"bankId":5,"chapter":"Ch40","type":"MULTIPLE","stem":"哪些？","options":["a","b","c"],"answers":["0","2"],
                   "explanation":"","orderInBank":0,"attempts":2,"correctCount":1,"wrongCount":1,"lastAnsweredAt":null,
                   "lastResultCorrect":false,"inWrongBook":true,"reviewStreak":0,"starred":true},
                  {"id":51,"bankId":5,"chapter":"Ch40","type":"FILL","stem":"填空","answers":["x"]}],
     "folders":[{"id":1,"parentId":null,"name":"上層","createdAt":0},{"id":2,"parentId":1,"name":"下層"}],
     "notes":[{"id":7,"folderId":2,"title":"講義","content":"# 講義","completedPages":"導讀\\n1.1","pageCount":3,"sourceType":1,"sourcePath":"/data/x.pdf"}],
     "answerLog":[{"questionId":50,"bankId":5,"chapter":"Ch40","correct":false,"answeredAt":100,"mode":1}],
     "exams":[{"bankId":5,"bankName":"生物","startedAt":1,"finishedAt":2,"total":10,"correct":7}],
     "plans":[{"title":"期中考","type":0,"date":1700000000000,"linkType":1,"linkId":5,"done":false}],
     "settings":{"themeMode":"DARK","masteryThreshold":"4","soundStyle":"SOFT"}}`
    const lib = new Library()
    restoreBackup(lib, decodeBackup(json), true)
    expect(lib.questionsById.size).toBe(2)
    const q = [...lib.questionsById.values()].find(x => x.type === 'MULTIPLE')!
    expect(q.answers).toEqual(['0', '2'])
    expect(q.starred && q.inWrongBook).toBe(true)
    expect(lib.logs[0].questionId).toBe(q.id)
    expect(lib.logs[0].mode).toBe(1)
    expect(examScore(lib.exams[0])).toBe(70)
    expect(lib.folderPath(lib.notes[0].folderId).map(f => f.name)).toEqual(['上層', '下層'])
    expect(lib.notes[0].completed).toEqual(['導讀', '1.1'])
    expect(lib.settings.theme).toBe('DARK')
    expect(lib.settings.masteryThreshold).toBe(4)
    const back = exportBackup(lib.snapshot(), 'web')
    expect(back.plans).toHaveLength(1)
    expect(back.plans![0].linkId).toBe(lib.banks[0].id)
  })
})

describe('課表', () => {
  it('同時段的課允許，並排成多欄', () => {
    const lib = new Library()
    const base = { room: '', teacher: '', note: '', color: 'BLUE' as const }
    lib.saveClass({ ...base, day: 1, period: 1, span: 2, title: '生物' })
    lib.saveClass({ ...base, day: 1, period: 2, span: 1, title: '化學' })
    lib.saveClass({ ...base, day: 1, period: 3, span: 1, title: '物理' })
    lib.saveClass({ ...base, day: 2, period: 1, span: 1, title: '數學' })
    expect(lib.classes().map(e => e.title)).toEqual(['生物', '化學', '物理', '數學'])
    const [bio, chem, phy] = lib.classes()
    expect(lib.sameTime({ ...chem, id: 0 }).map(e => e.title)).toEqual(['生物', '化學'])
    const lanes = layoutLanes(lib.classes().filter(e => e.day === 1))
    expect(lanes.get(bio.id)).toEqual([0, 2])
    expect(lanes.get(chem.id)).toEqual([1, 2])
    expect(lanes.get(phy.id)).toEqual([0, 1])   // 第 3 節沒有重疊：整欄寬
    lib.saveClass({ ...bio, room: 'A101' })
    expect(lib.classById(bio.id)?.room).toBe('A101')
  })

  it('台大節次：預設 1–10 節，換完整節次時課跟著節次名稱走', () => {
    expect(DEFAULT_PERIODS.length).toBe(10)
    expect(DEFAULT_PERIODS[2]).toEqual({ start: 620, end: 670, label: '3' })
    expect(NTU_FULL.map(p => p.label).join('')).toBe('012345678910ABCD')
    expect(migratePeriods(decodePeriods('490-540,550-600,610-660,670-720,790-840,850-900,910-960,970-1020')!)).toEqual(DEFAULT_PERIODS)
    expect(decodePeriods(encodePeriods(NTU_FULL))).toEqual(NTU_FULL)
    const lib = new Library()
    lib.saveClass({ day: 2, period: 3, span: 2, title: '普通化學', room: '', teacher: '', note: '', color: 'BLUE' })
    lib.applyPeriods(NTU_FULL)
    const e = lib.classes()[0]
    expect(e.period).toBe(4)
    expect(periodRange(e, lib.settings.periods)).toBe('第 3–4 節')
    expect(labelOf(lib.settings.periods, 12)).toBe('A')
    expect(nextPeriod(NTU_FULL.slice(0, 12)).label).toBe('B')
  })

  it('節次時間編碼與 Android 相同，新增一節接在最後', () => {
    expect(encodePeriods(DEFAULT_PERIODS).startsWith('490-540@1,550-600@2')).toBe(true)
    expect(decodePeriods('490-540, 550-600')).toEqual([{ start: 490, end: 540 }, { start: 550, end: 600 }])
    expect(decodePeriods('abc')).toBeNull()
    expect(nextPeriod(DEFAULT_PERIODS)).toEqual({ start: 1110, end: 1160, label: '11' })
    expect(periodTimeRange({ period: 1, span: 2 }, DEFAULT_PERIODS)).toBe('8:10–10:00')
  })

  it('備份帶著課表與節次設定；合併不重複加入相同的課', () => {
    const lib = new Library()
    lib.saveClass({ day: 3, period: 5, span: 2, title: '生物實驗', room: 'Lab', teacher: '王老師', note: '', color: 'GREEN' })
    lib.setSettings({ periods: [...DEFAULT_PERIODS, nextPeriod(DEFAULT_PERIODS)], timetableWeekend: true })
    const text = JSON.stringify(exportBackup(lib.snapshot(), 'web'))
    const f = decodeBackup(text)
    expect(f.timetable).toEqual([{ day: 3, period: 5, span: 2, title: '生物實驗', room: 'Lab', teacher: '王老師', note: '', color: 'GREEN', createdAt: expect.any(Number) }])
    expect(f.settings?.timetablePeriods.split(',').length).toBe(11)

    const other = new Library()
    restoreBackup(other, f, true)
    expect(other.classes()[0]).toMatchObject({ title: '生物實驗', span: 2, color: 'GREEN' })
    expect(other.settings.periods.length).toBe(11)
    expect(other.settings.timetableWeekend).toBe(true)
    restoreBackup(other, f, false)
    expect(other.classes().length).toBe(1)
  })
})

describe('課表顯示老師設定', () => {
  it('預設顯示，可關閉，跟著備份走', () => {
    const lib = new Library()
    expect(lib.settings.timetableTeacher).toBe(true)
    lib.setSettings({ timetableTeacher: false })
    const f = decodeBackup(JSON.stringify(exportBackup(lib.snapshot(), 'web')))
    expect(f.settings?.timetableTeacher).toBe('false')
    const other = new Library()
    restoreBackup(other, f, true)
    expect(other.settings.timetableTeacher).toBe(false)
  })
})
