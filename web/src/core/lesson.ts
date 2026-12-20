import { parseMarkdown, plainText, type MdBlock } from './markdown'
import { parseBank, ParseError, type ParsedQuestion } from './parser'

/** 課程式分頁的一頁（一個小節） */
export interface LessonPage {
  /** 頁面標題（小節名稱），也是完成紀錄的 key */
  title: string
  /** 所屬章名（章節導讀頁本身為 null） */
  chapter: string | null
  /** 0 = 導讀、1 = 章、2 = 節 */
  depth: number
  blocks: MdBlock[]
}

export const INTRO_TITLE = '導讀'

const isHeading = (b: MdBlock) => b.k === 'heading'
const isRule = (b: MdBlock) => b.k === 'rule'

/**
 * 課程式分頁（規則與 Android／iOS 版相同）：
 *  - 有「###」就以 ### 為一節；否則以「##」為一節；都沒有就整篇一頁。
 *  - 章標題底下有導覽文字就自成「章節導讀」頁；沒有內容則併到下一頁最上方。
 */
export function paginate(blocks: MdBlock[]): LessonPage[] {
  const levels = new Set(blocks.flatMap(b => b.k === 'heading' ? [b.level] : []))
  let split: number
  if (levels.has(3)) split = 3
  else if (levels.has(2)) split = 2
  else {
    const h = blocks.find(b => b.k === 'heading') as { text: string } | undefined
    return [{ title: h ? plainText(h.text) : INTRO_TITLE, chapter: null, depth: 0, blocks: trimRules(blocks) }]
  }
  const chapterLevel = split - 1
  const pages: LessonPage[] = []
  let cur: MdBlock[] = []
  let curTitle = INTRO_TITLE, curChapter: string | null = null, curDepth = 0
  let chapter: string | null = null
  const hasContent = (bs: MdBlock[]) => bs.some(b => !isHeading(b) && !isRule(b))
  const flush = (force = false): MdBlock[] => {
    if (!force && !hasContent(cur)) return cur.filter(isHeading)
    pages.push({ title: curTitle, chapter: curChapter, depth: curDepth, blocks: trimRules(cur) })
    return []
  }
  for (const b of blocks) {
    if (b.k === 'heading' && b.level >= 2 && b.level <= split) {
      const carry = flush()
      const title = plainText(b.text)
      if (b.level < split && chapterLevel >= 2) {
        chapter = title; curTitle = title; curChapter = null; curDepth = 1
      } else {
        curTitle = title; curChapter = chapter; curDepth = chapterLevel >= 2 ? 2 : 1
      }
      cur = [...carry, b]
    } else cur.push(b)
  }
  if (cur.length) flush(pages.length === 0 || hasContent(cur))
  return pages.length ? pages : [{ title: INTRO_TITLE, chapter: null, depth: 0, blocks: [] }]
}

function trimRules(bs: MdBlock[]): MdBlock[] {
  let s = 0, e = bs.length
  while (s < e && isRule(bs[s])) s++
  while (e > s && isRule(bs[e - 1])) e--
  return bs.slice(s, e)
}

/** LLM 常把整篇包在 ```markdown … ``` 裡，去掉外層 fence */
export function stripOuterFence(text: string): string {
  const m = /^```(?:markdown|md|Markdown)?[ \t]*\n([\s\S]*?)\n?```$/.exec(text.trim())
  return m ? m[1] : text
}

/** 「繼續」接續貼上：去掉原文結尾的「（未完…）」提示，再接上新內容 */
export function appendContinuation(existing: string, addition: string): string {
  const lines = existing.replace(/\s+$/, '').split('\n')
  while (lines.length && (lines[lines.length - 1].trim() === '' || lines[lines.length - 1].includes('未完'))) lines.pop()
  const kept = lines.join('\n')
  const add = stripOuterFence(addition).trim()
  return kept.trim() === '' ? add : `${kept}\n\n${add}`
}

export interface SectionQuiz { section: string; questions: ParsedQuestion[]; warnings: string[] }

/** 從筆記內容找出各小節的小測驗（章節 = 小節標題） */
export function extractQuizzes(content: string): SectionQuiz[] {
  return paginate(parseMarkdown(content)).flatMap(p => {
    const raws = p.blocks.flatMap(b => b.k === 'quiz' ? [b.raw] : [])
    if (!raws.length) return []
    const qs: ParsedQuestion[] = [], warn: string[] = []
    for (const raw of raws) {
      try { const r = parseBank(raw); qs.push(...r.questions); warn.push(...r.warnings) } catch (e) {
        warn.push(`「${p.title}」的小測驗格式錯誤：${e instanceof ParseError ? e.message : String(e)}`)
      }
    }
    return [{ section: p.title, questions: qs.map(q => ({ ...q, chapter: p.title })), warnings: warn }]
  })
}
