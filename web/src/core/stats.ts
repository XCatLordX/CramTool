import type { AnswerLog } from './models'

export interface DayBar { day: string; total: number; correct: number }
export interface Streak { current: number; best: number }
export interface ChapterStat { bankId: number; bankName: string; chapter: string; attempts: number; correct: number; questions: number }

export const accuracy = (s: { attempts?: number; total?: number; correct: number }) => {
  const n = s.attempts ?? s.total ?? 0
  return n === 0 ? 0 : s.correct / n
}

const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** 最近 days 天（含今天），沒有作答的日子補 0 */
export function lastDays(logs: AnswerLog[], today: Date, days = 14): DayBar[] {
  const map = new Map<string, [number, number]>()
  for (const l of logs) {
    const k = dayKey(new Date(l.answeredAt))
    const v = map.get(k) ?? [0, 0]
    map.set(k, [v[0] + 1, v[1] + (l.correct ? 1 : 0)])
  }
  return Array.from({ length: days }, (_, i) => {
    const k = dayKey(addDays(today, -(days - 1 - i)))
    const v = map.get(k) ?? [0, 0]
    return { day: k, total: v[0], correct: v[1] }
  })
}

/** 連續學習天數：今天有作答就從今天算起；今天還沒作答則從昨天算起 */
export function streak(active: Set<string>, today: Date): Streak {
  if (!active.size) return { current: 0, best: 0 }
  let back = active.has(dayKey(today)) ? 0 : 1
  let current = 0
  while (active.has(dayKey(addDays(today, -back)))) { current++; back++ }
  const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
  let best = 0, run = 0, prev: string | null = null
  for (const k of [...active].sort()) {
    run = prev !== null && dayKey(addDays(fromKey(prev), 1)) === k ? run + 1 : 1
    best = Math.max(best, run); prev = k
  }
  return { current, best }
}

/** 需要加強的章節：作答次數夠多、正確率最低的前幾名 */
export function weakChapters(stats: ChapterStat[], minAttempts = 3, limit = 5): ChapterStat[] {
  return stats.filter(s => s.attempts >= minAttempts && accuracy(s) < 1)
    .sort((a, b) => accuracy(a) !== accuracy(b) ? accuracy(a) - accuracy(b) : b.attempts - a.attempts)
    .slice(0, limit)
}

/** 圖表 y 軸上限：取「好看」的整數 */
export function niceMax(v: number): number {
  if (v <= 5) return 5
  return [10, 20, 30, 50, 100, 150, 200, 300, 500, 1000].find(x => x >= v) ?? Math.ceil(v / 1000) * 1000
}

export const formatClock = (sec: number) => `${Math.floor(sec / 60)}:${pad(sec % 60)}`
