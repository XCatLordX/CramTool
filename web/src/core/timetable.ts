import type { ThemeColor } from './models'

/** 週課表上的一堂課（欄位與 Android 版相同，備份互通） */
export interface TimetableEntry {
  id: number
  /** 1 = 星期一 … 7 = 星期日 */
  day: number
  /** 第幾節（從 1 開始） */
  period: number
  /** 連堂節數 */
  span: number
  title: string
  room: string
  teacher: string
  note: string
  color: ThemeColor
  createdAt: number
}

/** 一節課的時間（一天中的分鐘數） */
export interface PeriodTime { start: number; end: number }

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']
export const weekdayName = (d: number) => '星期' + WEEKDAY_LABELS[Math.min(6, Math.max(0, d - 1))]
export const MAX_PERIODS = 14

/** 預設：8:10 開始，每節 50 分鐘、下課 10 分鐘，中午休息 */
export const DEFAULT_PERIODS: PeriodTime[] = [
  [490, 540], [550, 600], [610, 660], [670, 720], [790, 840], [850, 900], [910, 960], [970, 1020],
].map(([start, end]) => ({ start, end }))

export const fmtMin = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
export const parseTime = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0) }
export const toInputTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export const encodePeriods = (l: PeriodTime[]) => l.map(p => `${p.start}-${p.end}`).join(',')
export function decodePeriods(s: string | undefined): PeriodTime[] | null {
  if (!s) return null
  const l = s.split(',').map(part => part.split('-').map(x => parseInt(x.trim(), 10)))
    .filter(n => n.length === 2 && n[0] >= 0 && n[0] < 1440 && n[1] >= 0 && n[1] <= 1440)
    .map(([start, end]) => ({ start, end }))
  return l.length ? l : null
}

/** 新增一節：接在最後一節後面，下課 10 分鐘、上 50 分鐘 */
export function nextPeriod(l: PeriodTime[]): PeriodTime {
  const last = l[l.length - 1]
  if (!last) return { start: 490, end: 540 }
  const s = Math.min(last.end + 10, 1380)
  return { start: s, end: Math.min(s + 50, 1439) }
}

export const lastPeriod = (e: Pick<TimetableEntry, 'period' | 'span'>) => e.period + e.span - 1
export const overlaps = (a: Pick<TimetableEntry, 'id' | 'day' | 'period' | 'span'>, b: Pick<TimetableEntry, 'id' | 'day' | 'period' | 'span'>) =>
  a.id !== b.id && a.day === b.day && b.period <= lastPeriod(a) && a.period <= lastPeriod(b)

export const periodRange = (e: Pick<TimetableEntry, 'period' | 'span'>) =>
  e.span > 1 ? `第 ${e.period}–${lastPeriod(e)} 節` : `第 ${e.period} 節`

export function periodTimeRange(e: Pick<TimetableEntry, 'period' | 'span'>, periods: PeriodTime[]): string | null {
  const s = periods[e.period - 1]
  if (!s) return null
  const t = periods[lastPeriod(e) - 1] ?? s
  return `${fmtMin(s.start)}–${fmtMin(t.end)}`
}

/** JS 的 getDay()：0 = 星期日 → 轉成 1..7（星期一 = 1） */
export const isoWeekday = (d = new Date()) => d.getDay() === 0 ? 7 : d.getDay()
export const nowMinutes = (d = new Date()) => d.getHours() * 60 + d.getMinutes()
