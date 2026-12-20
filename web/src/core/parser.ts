import { parseLenient, isObj, type Json } from './lenientJson'
import type { QuestionType } from './models'

export interface ParsedQuestion {
  chapter: string; type: QuestionType; stem: string; options: string[]; answers: string[]; explanation: string
}

export interface ParseResult {
  bankName: string | null
  description: string
  questions: ParsedQuestion[]
  warnings: string[]
  /** 內容被截斷，只救回完整的題目 */
  truncated: boolean
}

export class ParseError extends Error {}

export const DEFAULT_CHAPTER = '未分類'
export const TRUE_FALSE_OPTIONS = ['正確 (O)', '錯誤 (X)']

const BANK_KEYS = ['bank', 'title', 'name', 'subject', '題庫', '科目']
const DESC_KEYS = ['description', 'desc', '說明']
const LIST_KEYS = ['questions', 'items', 'data', '題目']
const STEM_KEYS = ['question', 'stem', 'q', 'text', 'prompt', '題目', '題幹']
const OPTION_KEYS = ['options', 'choices', 'option', '選項']
const ANSWER_KEYS = ['answer', 'answers', 'correct', 'correct_answer', 'correctAnswer', '答案']
const INDEX_KEYS = ['answerIndex', 'answer_index', 'correct_index', 'correctIndex']
const TYPE_KEYS = ['type', 'question_type', 'questionType', 'kind', '題型']
const CHAPTER_KEYS = ['chapter', 'section', 'topic', 'unit', 'category', '章節', '範圍', '單元']
const EXPLAIN_KEYS = ['explanation', 'analysis', 'reason', 'rationale', 'solution', '解析', '詳解', '說明']

const OPTION_PREFIX = /^\s*[(（[]?\s*([A-Za-z])\s*[)）\].、:：．]\s*/

type Obj = { [k: string]: Json }

const content = (v: Json | undefined): string | null =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : null

function str(o: Obj, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k]
    if (v === undefined || v === null) continue
    if (Array.isArray(v)) {
      const j = v.map(content).filter((x): x is string => x !== null).join('\n')
      if (j) return j
      continue
    }
    if (isObj(v)) continue
    const c = content(v)
    if (c !== null) return c
  }
  return null
}

/**
 * 寬鬆的題庫 JSON 解析器（規則與 Android、iOS 版相同）
 */
export function parseBank(raw: string): ParseResult {
  let root: Json
  try {
    root = parseLenient(extractJson(raw))
  } catch (e) {
    const r = salvage(raw)
    if (r) return r
    if (e instanceof ParseError) throw e
    throw new ParseError(`無法解析 JSON：${(e as Error).message}`)
  }
  let meta: Obj | null = null
  let list: Json[]
  if (Array.isArray(root)) list = root
  else if (isObj(root)) {
    const a = LIST_KEYS.map(k => root[k as keyof typeof root]).find(Array.isArray) as Json[] | undefined ?? chaptersAsArray(root)
    if (!a) throw new ParseError('找不到題目陣列（請使用 "questions": [...]）')
    meta = root; list = a
  } else throw new ParseError('JSON 根節點必須是物件或陣列')

  const warnings: string[] = []
  const questions: ParsedQuestion[] = []
  list.forEach((el, i) => {
    if (!isObj(el)) { warnings.push(`第 ${i + 1} 題：不是物件，已略過`); return }
    try { questions.push(parseQuestion(el)) } catch (e) {
      if (e instanceof ParseError) warnings.push(`第 ${i + 1} 題：${e.message}，已略過`); else throw e
    }
  })
  if (questions.length === 0) throw new ParseError('沒有可匯入的題目' + (warnings.length ? '\n' + warnings.join('\n') : ''))
  const name = meta ? str(meta, BANK_KEYS) : null
  return {
    bankName: name && name.trim() ? name : null,
    description: (meta && str(meta, DESC_KEYS)) ?? '',
    questions, warnings, truncated: false,
  }
}

/** 截斷救援：逐一取出括號完整配對的題目物件，遇到不完整的最後一題就停止 */
export function salvage(raw: string): ParseResult | null {
  const s = raw.replace(/^\uFEFF/, '')
  const km = new RegExp(`"(?:${LIST_KEYS.join('|')})"\\s*:\\s*\\[`).exec(s)
  let arrStart = km ? km.index + km[0].length - 1 : s.indexOf('[')
  if (arrStart < 0) return null
  const objects: string[] = []
  let depth = 0, inStr = false, esc = false, objStart = -1, i = arrStart + 1
  for (; i < s.length; i++) {
    const c = s[i]
    if (inStr) {
      if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') { if (depth === 0) objStart = i; depth++ }
    else if (c === '}') { depth--; if (depth === 0 && objStart >= 0) { objects.push(s.slice(objStart, i + 1)); objStart = -1 } }
    else if (c === ']' && depth === 0) break
  }
  const truncated = i >= s.length
  const warnings: string[] = []
  const questions: ParsedQuestion[] = []
  objects.forEach((t, idx) => {
    let o: Json
    try { o = parseLenient(t) } catch { warnings.push(`第 ${idx + 1} 題：格式錯誤，已略過`); return }
    if (!isObj(o)) { warnings.push(`第 ${idx + 1} 題：格式錯誤，已略過`); return }
    try { questions.push(parseQuestion(o)) } catch (e) {
      if (e instanceof ParseError) warnings.push(`第 ${idx + 1} 題：${e.message}，已略過`)
    }
  })
  if (questions.length === 0) return null
  if (truncated) warnings.push(`內容在第 ${objects.length + 1} 題被截斷，已救回前 ${questions.length} 題`)
  const head = s.slice(0, arrStart)
  const header = (keys: string[]) => {
    for (const k of keys) {
      const m = new RegExp(`"${k}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`).exec(head)
      if (m) { try { return JSON.parse(`"${m[1]}"`) as string } catch { return m[1] } }
    }
    return null
  }
  const name = header(BANK_KEYS)
  return { bankName: name && name.trim() ? name : null, description: header(DESC_KEYS) ?? '', questions, warnings, truncated }
}

/** 合併多段匯入結果：題目文字相同的視為重複 */
export function mergeResults(a: ParseResult, b: ParseResult): [ParseResult, number] {
  const seen = new Set(a.questions.map(q => q.stem.trim()))
  const added = b.questions.filter(q => { const k = q.stem.trim(); if (seen.has(k)) return false; seen.add(k); return true })
  return [{
    bankName: a.bankName ?? b.bankName,
    description: a.description,
    questions: [...a.questions, ...added],
    warnings: [...a.warnings.filter(w => !w.includes('被截斷')), ...b.warnings],
    truncated: b.truncated,
  }, b.questions.length - added.length]
}

function chaptersAsArray(root: Obj): Json[] | undefined {
  const chapters = root['chapters'] ?? root['sections'] ?? root['章節']
  if (!Array.isArray(chapters)) return undefined
  return chapters.flatMap(c => {
    if (!isObj(c)) return []
    const name = str(c, ['name', 'title', 'chapter', '章節']) ?? DEFAULT_CHAPTER
    const qs = LIST_KEYS.map(k => c[k]).find(Array.isArray) as Json[] | undefined
    if (!qs) return []
    return qs.map(q => isObj(q) && !CHAPTER_KEYS.some(k => k in q) ? { ...q, chapter: name } : q)
  })
}

/** 從夾雜說明文字或 ```json 區塊的字串中取出 JSON */
export function extractJson(raw: string): string {
  let s = raw.trim().replace(/^\uFEFF/, '')
  const f = /```(?:json|JSON)?\s*([\s\S]*?)```/.exec(s)
  if (f) s = f[1].trim()
  const start = s.search(/[{[]/)
  if (start < 0) throw new ParseError('內容中找不到 JSON')
  const close = s[start] === '{' ? '}' : ']'
  const end = s.lastIndexOf(close)
  if (end <= start) throw new ParseError('JSON 不完整（可能被截斷）')
  return s.slice(start, end + 1)
}

function parseQuestion(o: Obj): ParsedQuestion {
  const stem = str(o, STEM_KEYS)?.trim()
  if (!stem) throw new ParseError('缺少題目文字')
  const options = stripOptionPrefixes(parseOptions(OPTION_KEYS.map(k => o[k]).find(v => v !== undefined)))
  const answerEl = ANSWER_KEYS.map(k => o[k]).find(v => v !== undefined && v !== null)
  const indexEl = INDEX_KEYS.map(k => o[k]).find(v => v !== undefined)
  const t = str(o, TYPE_KEYS)
  const explicit = t ? mapType(t) : null
  const type = explicit ?? inferType(options, answerEl)
  const chapter = str(o, CHAPTER_KEYS)?.trim() || DEFAULT_CHAPTER
  const explanation = str(o, EXPLAIN_KEYS)?.trim() ?? ''

  switch (type) {
    case 'TRUE_FALSE': {
      const v = answerEl === undefined ? null : toBool(answerEl)
      if (v === null) throw new ParseError('是非題答案無法判讀')
      return { chapter, type, stem, options: TRUE_FALSE_OPTIONS, answers: [v ? '0' : '1'], explanation }
    }
    case 'SINGLE': case 'MULTIPLE': {
      if (options.length < 2) throw new ParseError('選擇題至少需要 2 個選項')
      let idx: Set<number>
      if (indexEl !== undefined && indexEl !== null) idx = toIndices(indexEl, options, true)
      else if (answerEl !== undefined) idx = toIndices(answerEl, options, null)
      else throw new ParseError('缺少答案')
      if (idx.size === 0) throw new ParseError('答案無法對應到任何選項')
      const finalType: QuestionType = !explicit ? (idx.size > 1 ? 'MULTIPLE' : 'SINGLE') : (type === 'SINGLE' && idx.size > 1 ? 'MULTIPLE' : type)
      return { chapter, type: finalType, stem, options, answers: [...idx].sort((a, b) => a - b).map(String), explanation }
    }
    default: {
      let ans: string[] = []
      if (Array.isArray(answerEl)) ans = answerEl.map(content).filter((x): x is string => x !== null).map(x => x.trim())
      else if (answerEl !== undefined) { const c = content(answerEl); if (c !== null) ans = [c.trim()] }
      ans = ans.filter(Boolean)
      if (!ans.length) throw new ParseError('缺少答案')
      return { chapter, type, stem, options: [], answers: ans, explanation }
    }
  }
}

function parseOptions(el: Json | undefined): string[] {
  if (Array.isArray(el)) return el.map(e => isObj(e) ? str(e, ['text', 'content', 'label', 'value']) : content(e)).filter((x): x is string => x !== null)
  if (isObj(el)) return Object.keys(el).sort().map(k => content(el[k])).filter((x): x is string => x !== null)
  const c = el === undefined ? null : content(el)
  return c ? c.split('\n').map(x => x.trim()).filter(Boolean) : []
}

/** 若所有選項皆以 A. B. C. … 依序開頭，就把前綴拿掉 */
export function stripOptionPrefixes(options: string[]): string[] {
  if (!options.length) return options
  const all = options.every((s, i) => {
    const m = OPTION_PREFIX.exec(s)
    return m !== null && m[1].toUpperCase().charCodeAt(0) === 65 + i
  })
  return all ? options.map(s => s.replace(OPTION_PREFIX, '').trim()) : options.map(s => s.trim())
}

function mapType(t: string): QuestionType | null {
  const s = t.toLowerCase().replace(/[\s_-]/g, '')
  if (['single', 'singlechoice', 'mcq', 'choice', 'multiplechoice', 'radio', 'sc'].includes(s) || s.includes('單選')) return 'SINGLE'
  if (['multiple', 'multi', 'multiselect', 'multiplechoicemultiple', 'checkbox', 'multianswer', 'mc', 'multipleanswer', 'multipleselect'].includes(s) || s.includes('多選') || s.includes('複選')) return 'MULTIPLE'
  if (['truefalse', 'tf', 'boolean', 'bool', 'judge', 'yesno'].includes(s) || s.includes('是非') || s.includes('判斷')) return 'TRUE_FALSE'
  if (['fill', 'blank', 'fillin', 'fillintheblank', 'fillblank', 'cloze'].includes(s) || s.includes('填空')) return 'FILL'
  if (['short', 'shortanswer', 'essay', 'open', 'openended', 'text'].includes(s) || s.includes('簡答') || s.includes('問答') || s.includes('申論')) return 'SHORT'
  return null
}

function inferType(options: string[], answer: Json | undefined): QuestionType {
  if (typeof answer === 'boolean') return 'TRUE_FALSE'
  if (options.length >= 2) {
    let multi = false
    if (Array.isArray(answer)) multi = answer.length > 1
    else if (answer !== undefined) {
      const c = (content(answer) ?? '').trim()
      const letters = c.toUpperCase().replace(/[^A-Z]/g, '')
      multi = /^[A-Za-z](\s*[,，、/&]?\s*[A-Za-z])+$/.test(c)
        && [...letters].every(l => l.charCodeAt(0) - 65 < options.length)
        && !options.some(o => o.toLowerCase() === c.toLowerCase())
    }
    return multi ? 'MULTIPLE' : 'SINGLE'
  }
  if (typeof answer === 'string' && toBool(answer) !== null && answer.length <= 5) return 'TRUE_FALSE'
  const text = answer === undefined ? '' : content(answer) ?? ''
  return text.length > 40 ? 'SHORT' : 'FILL'
}

function toBool(el: Json): boolean | null {
  let p: Json = el
  if (Array.isArray(el)) { if (!el.length) return null; p = el[0] }
  if (typeof p === 'boolean') return p
  const c = content(p)
  if (c === null) return null
  const v = c.trim().toLowerCase()
  if (['true', 't', 'o', '○', 'yes', 'y', '對', '是', '正確', '√', '✓', '1'].includes(v)) return true
  if (['false', 'f', 'x', '×', 'no', 'n', '錯', '否', '錯誤', '✗', '0'].includes(v)) return false
  return null
}

/** zeroBased：true = 數字一律 0 起算；null = 自動判斷 */
function toIndices(el: Json, options: string[], zeroBased: boolean | null): Set<number> {
  const prims = (Array.isArray(el) ? el : [el]).filter(p => !isObj(p) && !Array.isArray(p))
  const n = options.length
  const numbers = prims.filter((p): p is number => typeof p === 'number' && Number.isInteger(p))
  const oneBased = zeroBased === true ? false : !numbers.includes(0) && numbers.includes(n)
  const r = new Set<number>()
  for (const p of prims) {
    if (typeof p === 'number') {
      if (Number.isInteger(p)) { const k = oneBased ? p - 1 : p; if (k >= 0 && k < n) r.add(k) }
      continue
    }
    if (typeof p === 'string') stringToIndices(p.trim(), options).forEach(x => r.add(x))
  }
  return r
}

function stringToIndices(s: string, options: string[]): number[] {
  const n = options.length
  if (!s) return []
  const exact = options.findIndex(o => o.toLowerCase() === s.toLowerCase())
  if (exact >= 0) return [exact]
  const m = OPTION_PREFIX.exec(s)
  if (m) {
    const rest = s.slice(m[0].length).trim()
    const i = m[1].toUpperCase().charCodeAt(0) - 65
    if (rest && i >= 0 && i < n) return [i]
  }
  const up = s.toUpperCase()
  const letters = up.replace(/[^A-Z]/g, '')
  const cleaned = up.replace(/[\s,，、/&()（）[\]和及與]|AND/g, '')
  if (letters && cleaned === letters && [...letters].every(l => l.charCodeAt(0) - 65 < n)) {
    return [...new Set([...letters].map(l => l.charCodeAt(0) - 65))]
  }
  if (/^\d+$/.test(s)) { const v = parseInt(s, 10); if (v >= 1 && v <= n) return [v - 1] }
  const c = options.findIndex(o => o.trim() && (s.includes(o) || o.includes(s)))
  return c >= 0 ? [c] : []
}
