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

/** 一節課的時間（一天中的分鐘數）；label = 節次名稱（台大的 0、A–D 節），沒有就依順序編號 */
export interface PeriodTime { start: number; end: number; label?: string }

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']
export const weekdayName = (d: number) => '星期' + WEEKDAY_LABELS[Math.min(6, Math.max(0, d - 1))]
export const MAX_PERIODS = 16

/** 台大完整節次：0、1–10、A–D */
export const NTU_FULL: PeriodTime[] = ([
  ['0', 430, 480], ['1', 490, 540], ['2', 550, 600], ['3', 620, 670], ['4', 680, 730], ['5', 740, 790], ['6', 800, 850],
  ['7', 860, 910], ['8', 930, 980], ['9', 990, 1040], ['10', 1050, 1100], ['A', 1105, 1155], ['B', 1160, 1210], ['C', 1215, 1265], ['D', 1270, 1320],
] as const).map(([label, start, end]) => ({ start, end, label }))

/** 預設：台大第 1–10 節（8:10–18:20） */
export const DEFAULT_PERIODS: PeriodTime[] = NTU_FULL.slice(1, 11)

/** 舊版預設（8:10 起每節 50 分、8 節）：沒改過的人自動換成新預設 */
const OLD_DEFAULT = '490-540,550-600,610-660,670-720,790-840,850-900,910-960,970-1020'
export const migratePeriods = (l: PeriodTime[]) => encodePeriods(l) === OLD_DEFAULT ? DEFAULT_PERIODS.map(p => ({ ...p })) : l

/** 第 i 節（從 1 開始）的名稱 */
export const labelOf = (l: PeriodTime[], i: number) => l[i - 1]?.label ?? String(i)

export const fmtMin = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
export const parseTime = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0) }
export const toInputTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** 格式："490-540@1,550-600@2"（與 Android 相同；沒有名稱就省略 @…） */
export const encodePeriods = (l: PeriodTime[]) => l.map(p => `${p.start}-${p.end}${p.label ? '@' + p.label : ''}`).join(',')
export function decodePeriods(s: string | undefined): PeriodTime[] | null {
  if (!s) return null
  const l: PeriodTime[] = []
  for (const part of s.split(',')) {
    const [time, rawLabel] = part.split('@')
    const n = time.split('-').map(x => parseInt(x.trim(), 10))
    if (n.length !== 2 || !(n[0] >= 0 && n[0] < 1440 && n[1] >= 0 && n[1] <= 1440)) continue
    const label = rawLabel?.trim().slice(0, 4)
    l.push(label ? { start: n[0], end: n[1], label } : { start: n[0], end: n[1] })
  }
  return l.length ? l : null
}

/** 新增一節：接在最後一節後面，下課 10 分鐘、上 50 分鐘 */
export function nextPeriod(l: PeriodTime[]): PeriodTime {
  const last = l[l.length - 1]
  if (!last) return { start: 490, end: 540 }
  const s = Math.min(last.end + 10, 1380)
  const p: PeriodTime = { start: s, end: Math.min(s + 50, 1439) }
  if (last.label) {
    const n = parseInt(last.label, 10)
    const c = last.label.length === 1 && /[A-Y]/i.test(last.label) ? String.fromCharCode(last.label.charCodeAt(0) + 1) : undefined
    const label = String(n) === last.label ? String(n + 1) : c
    if (label) p.label = label
  }
  return p
}

/** 同一天時間重疊的課並排：回傳每堂課的 [第幾欄, 共幾欄] */
export function layoutLanes(entries: TimetableEntry[]): Map<number, [number, number]> {
  const out = new Map<number, [number, number]>()
  const sorted = [...entries].sort((a, b) => a.period - b.period || b.span - a.span || a.id - b.id)
  let cluster: [TimetableEntry, number][] = []
  let laneEnds: number[] = []
  let clusterEnd = 0
  const flush = () => { for (const [e, lane] of cluster) out.set(e.id, [lane, laneEnds.length]); cluster = []; laneEnds = [] }
  for (const e of sorted) {
    if (e.period > clusterEnd) flush()
    let lane = laneEnds.findIndex(end => end < e.period)
    if (lane < 0) { laneEnds.push(0); lane = laneEnds.length - 1 }
    laneEnds[lane] = lastPeriod(e)
    cluster.push([e, lane])
    clusterEnd = Math.max(clusterEnd, lastPeriod(e))
  }
  flush()
  return out
}

/** 換一套節次：課依「節次名稱」對到新位置，對不到的留在原位置 */
export function remapPeriod(period: number, from: PeriodTime[], to: PeriodTime[]) {
  const label = from[period - 1]?.label
  const i = label ? to.findIndex(p => p.label === label) : -1
  return i >= 0 ? i + 1 : period
}

export const lastPeriod = (e: Pick<TimetableEntry, 'period' | 'span'>) => e.period + e.span - 1
export const overlaps = (a: Pick<TimetableEntry, 'id' | 'day' | 'period' | 'span'>, b: Pick<TimetableEntry, 'id' | 'day' | 'period' | 'span'>) =>
  a.id !== b.id && a.day === b.day && b.period <= lastPeriod(a) && a.period <= lastPeriod(b)

export const periodRange = (e: Pick<TimetableEntry, 'period' | 'span'>, l: PeriodTime[]) =>
  e.span > 1 ? `第 ${labelOf(l, e.period)}–${labelOf(l, lastPeriod(e))} 節` : `第 ${labelOf(l, e.period)} 節`

export function periodTimeRange(e: Pick<TimetableEntry, 'period' | 'span'>, periods: PeriodTime[]): string | null {
  const s = periods[e.period - 1]
  if (!s) return null
  const t = periods[lastPeriod(e) - 1] ?? s
  return `${fmtMin(s.start)}–${fmtMin(t.end)}`
}

/** JS 的 getDay()：0 = 星期日 → 轉成 1..7（星期一 = 1） */
export const isoWeekday = (d = new Date()) => d.getDay() === 0 ? 7 : d.getDay()
export const nowMinutes = (d = new Date()) => d.getHours() * 60 + d.getMinutes()
