import { DEFAULT_PERIODS, type PeriodTime } from './timetable'
export type QuestionType = 'SINGLE' | 'MULTIPLE' | 'TRUE_FALSE' | 'FILL' | 'SHORT'

export const typeLabel: Record<QuestionType, string> = {
  SINGLE: '單選', MULTIPLE: '多選', TRUE_FALSE: '是非', FILL: '填空', SHORT: '簡答',
}

export interface Bank { id: number; name: string; description: string; createdAt: number }

/**
 * 題目＋作答統計。answers：選擇題為正確選項索引字串（"0","2"）；填空為可接受答案；簡答為參考答案。
 */
export interface Question {
  id: number; bankId: number; chapter: string; type: QuestionType; stem: string
  options: string[]; answers: string[]; explanation: string; orderInBank: number
  attempts: number; correctCount: number; wrongCount: number
  lastAnsweredAt: number | null; lastResultCorrect: boolean | null
  /** 是否在錯題本中 */
  inWrongBook: boolean
  /** 進入錯題本後連續答對的次數，達門檻即自動移出 */
  reviewStreak: number
  starred: boolean
}

export const correctIndices = (q: Question): Set<number> =>
  new Set(q.answers.map(a => parseInt(a, 10)).filter(n => !Number.isNaN(n)))

export interface Folder { id: number; parentId: number | null; name: string; createdAt: number }

export interface Note {
  id: number; folderId: number | null; title: string; content: string
  createdAt: number; updatedAt: number; lastOpenedAt: number | null
  /** 0 = 自動（多個小節就分頁）、1 = 捲動、2 = 分頁 */
  viewMode: number
  lessonPage: number
  /** 已完成的小節標題 */
  completed: string[]
  pageCount: number
  /** 筆記內嵌小測驗自動建立的題庫 */
  quizBankId: number | null
}

export const completedCount = (n: Note) => Math.min(n.completed.length, n.pageCount)

export type AnswerMode = 0 | 1 // 0 = 練習、1 = 模擬考

export interface AnswerLog { questionId: number; bankId: number; chapter: string; correct: boolean; answeredAt: number; mode: AnswerMode }

export interface ExamResult {
  id: number; bankId: number; bankName: string; startedAt: number; finishedAt: number
  timeLimitSec: number; durationSec: number; total: number; correct: number; unanswered: number
}

export const examScore = (e: { total: number; correct: number }) => e.total === 0 ? 0 : Math.round(e.correct * 100 / e.total)

export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK'

/** 主題色（淺色／深色模式的主色），名稱與 Android 版相同，備份互通 */
export const THEME_COLORS = {
  INDIGO: { label: '靛藍', light: '#3949AB', dark: '#9FA8DA' },
  BLUE: { label: '海洋藍', light: '#1565C0', dark: '#90CAF9' },
  TEAL: { label: '青綠', light: '#00796B', dark: '#80CBC4' },
  GREEN: { label: '森林綠', light: '#2E7D32', dark: '#A5D6A7' },
  ORANGE: { label: '暖橘', light: '#E65100', dark: '#FFB74D' },
  PINK: { label: '櫻花粉', light: '#C2185B', dark: '#F48FB1' },
  PURPLE: { label: '葡萄紫', light: '#6A1B9A', dark: '#CE93D8' },
  BROWN: { label: '咖啡', light: '#6D4C41', dark: '#BCAAA4' },
  GRAY: { label: '石墨灰', light: '#455A64', dark: '#B0BEC5' },
} as const
export type ThemeColor = keyof typeof THEME_COLORS

export interface Settings {
  theme: ThemeMode
  soundEnabled: boolean
  hapticsEnabled: boolean
  /** 刷題時每次打亂選擇題的選項順序 */
  shuffleOptions: boolean
  /** 錯題連續答對幾次後自動移出錯題本 */
  masteryThreshold: number
  /** 閱讀字體大小倍率 */
  fontScale: number
  themeColor: ThemeColor
  /** 深色模式用純黑背景 */
  pureBlack: boolean
  /** 上次選的刷題題數（0 = 全部） */
  quizCount: number
  /** 課表：每節上課時間、是否顯示週末 */
  periods: PeriodTime[]
  timetableWeekend: boolean
  /** 課表格子上顯示老師名稱 */
  timetableTeacher: boolean
}

export const defaultSettings = (): Settings => ({
  theme: 'SYSTEM', soundEnabled: true, hapticsEnabled: true, shuffleOptions: true, masteryThreshold: 2, fontScale: 1,
  themeColor: 'INDIGO', pureBlack: false, quizCount: 20,
  periods: DEFAULT_PERIODS.map(p => ({ ...p })), timetableWeekend: false, timetableTeacher: true,
})
