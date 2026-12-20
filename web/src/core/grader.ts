import { correctIndices, type Question } from './models'

/** 全形轉半形、忽略大小寫、空白與結尾標點 */
export const normalize = (s: string) =>
  s.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[.。,，;；]+$/, '')

export function gradeChoice(q: Question, selected: Set<number>): boolean {
  const c = correctIndices(q)
  return selected.size > 0 && selected.size === c.size && [...selected].every(i => c.has(i))
}

export function gradeFill(q: Question, input: string): boolean {
  const n = normalize(input)
  return n !== '' && q.answers.some(a => normalize(a) === n)
}
