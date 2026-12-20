/** Markdown 解析後的區塊；閱讀器每個區塊是一列，方便用大綱跳轉（規則與 Android／iOS 版相同） */
export type MdBlock =
  | { k: 'heading'; level: number; text: string }
  | { k: 'paragraph'; text: string }
  /** marker：有序清單的「1.」，無序為 null；checked 為待辦清單狀態 */
  | { k: 'list'; depth: number; marker: string | null; text: string; checked: boolean | null }
  | { k: 'quote'; text: string }
  | { k: 'code'; language: string; code: string }
  | { k: 'math'; text: string }
  | { k: 'table'; header: string[]; rows: string[][] }
  | { k: 'rule' }
  | { k: 'image'; alt: string; src: string }
  /** 小節小測驗：```quiz 區塊，內容是題庫 JSON（題目陣列） */
  | { k: 'quiz'; raw: string }

export interface OutlineEntry { level: number; title: string; blockIndex: number }

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const SETEXT_H1 = /^=+\s*$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const BULLET = /^(\s*)[-*+]\s+(.*)$/
const ORDERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/
const TASK = /^\[([ xX])]\s+(.*)$/
const FENCE = /^\s*(```|~~~)\s*([\w+#.-]*).*$/
const IMAGE = /^!\[([^\]]*)]\(([^)\s]+)\)$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const blank = (s: string) => s.trim() === ''

export function parseMarkdown(src: string): MdBlock[] {
  const lines = src.replace(/\r\n/g, '\n').replace(/\t/g, ' ').split('\n')
  const out: MdBlock[] = []
  let para = ''
  const flush = () => { if (!blank(para)) out.push({ k: 'paragraph', text: para.trim() }); para = '' }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    const f = FENCE.exec(line)
    if (f) {
      flush()
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(f[1])) { body.push(lines[i]); i++ }
      i++
      const code = body.join('\n').replace(/\s+$/, '')
      out.push(f[2].toLowerCase() === 'quiz' ? { k: 'quiz', raw: code } : { k: 'code', language: f[2], code })
      continue
    }

    if (trimmed.startsWith('$$')) {
      flush()
      const first = trimmed.slice(2)
      if (first.endsWith('$$') && first.length >= 2) { out.push({ k: 'math', text: first.slice(0, -2).trim() }); i++; continue }
      const body = [first]
      i++
      while (i < lines.length && !lines[i].trim().endsWith('$$')) { body.push(lines[i]); i++ }
      if (i < lines.length) body.push(lines[i].trim().replace(/\$\$$/, ''))
      i++
      out.push({ k: 'math', text: body.join('\n').trim() })
      continue
    }

    if (!trimmed) { flush(); i++; continue }

    const h = HEADING.exec(trimmed)
    if (h) { flush(); out.push({ k: 'heading', level: h[1].length, text: h[2] }); i++; continue }

    if (!blank(para) && !para.includes('\n') && SETEXT_H1.test(trimmed)) {
      const text = para.trim(); para = ''
      out.push({ k: 'heading', level: 1, text }); i++; continue
    }

    if (RULE.test(line)) { flush(); out.push({ k: 'rule' }); i++; continue }

    const im = IMAGE.exec(trimmed)
    if (im) { flush(); out.push({ k: 'image', alt: im[1], src: im[2] }); i++; continue }

    if (trimmed.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flush()
      const header = splitRow(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().includes('|') && !blank(lines[i])) {
        const r = splitRow(lines[i].trim())
        rows.push(header.map((_, c) => r[c] ?? ''))
        i++
      }
      out.push({ k: 'table', header, rows })
      continue
    }

    if (trimmed.startsWith('>')) {
      flush()
      const body: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) { body.push(lines[i].trim().slice(1).replace(/^ /, '')); i++ }
      out.push({ k: 'quote', text: body.join('\n').trim() })
      continue
    }

    const b = BULLET.exec(line), o = ORDERED.exec(line)
    if (b || o) {
      flush()
      const indent = (b ?? o!)[1].length
      let text = b ? b[2] : o![3]
      const marker = o ? `${o[2]}.` : null
      let checked: boolean | null = null
      const t = TASK.exec(text)
      if (t) { checked = t[1] !== ' '; text = t[2] }
      i++
      while (i < lines.length && !blank(lines[i]) && !BULLET.test(lines[i]) && !ORDERED.test(lines[i])
        && lines[i].startsWith('  ') && !lines[i].trim().startsWith('```')) { text += ' ' + lines[i].trim(); i++ }
      out.push({ k: 'list', depth: Math.min(Math.floor(indent / 2), 5), marker, text, checked })
      continue
    }

    if (para) para += '\n'
    para += trimmed
    i++
  }
  flush()
  return out
}

function splitRow(row: string): string[] {
  let r = row.trim()
  if (r.startsWith('|')) r = r.slice(1)
  if (r.endsWith('|')) r = r.slice(0, -1)
  return r.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
}

export const outline = (blocks: MdBlock[]): OutlineEntry[] =>
  blocks.flatMap((b, i) => b.k === 'heading' ? [{ level: b.level, title: plainText(b.text), blockIndex: i }] : [])

/** 去掉行內標記，用於大綱與標題 */
export function plainText(s: string): string {
  return s.replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(?<![\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])/g, '$1')
    .trim()
}

/** 用第一個標題當筆記名稱，沒有就用第一行 */
export function guessTitle(src: string): string {
  const h = parseMarkdown(src).find(b => b.k === 'heading') as { text: string } | undefined
  const t = h?.text ?? src.split('\n').map(x => x.trim()).find(Boolean) ?? ''
  const p = [...plainText(t)].slice(0, 60).join('')
  return blank(p) ? '未命名筆記' : p
}

export type InlineStyle = 'bold' | 'italic' | 'strike' | 'code' | 'math' | { link: string }
export interface InlineSpan { text: string; styles: InlineStyle[] }

const sameStyles = (a: InlineStyle[], b: InlineStyle[]) => JSON.stringify(a) === JSON.stringify(b)
const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c)

/** 把一行 Markdown 拆成樣式片段 */
export function inlineSpans(s: string): InlineSpan[] {
  const out: InlineSpan[] = []
  parseInline([...s], [], out)
  const merged: InlineSpan[] = []
  for (const sp of out) {
    if (!sp.text) continue
    const last = merged[merged.length - 1]
    if (last && sameStyles(last.styles, sp.styles)) merged[merged.length - 1] = { text: last.text + sp.text, styles: sp.styles }
    else merged.push(sp)
  }
  return merged
}

function find(c: string[], tok: string[], from: number): number {
  for (let i = from; i + tok.length <= c.length; i++) if (tok.every((t, j) => c[i + j] === t)) return i
  return -1
}

function parseInline(c: string[], styles: InlineStyle[], out: InlineSpan[]) {
  let buf = ''
  let i = 0
  const flush = () => { if (buf) { out.push({ text: buf, styles }); buf = '' } }
  while (i < c.length) {
    const ch = c[i]
    if (ch === '\\' && i + 1 < c.length && '*_`$~[]\\'.includes(c[i + 1])) { buf += c[i + 1]; i += 2; continue }
    if (ch === '`') {
      const end = find(c, ['`'], i + 1)
      if (end >= 0) { flush(); out.push({ text: c.slice(i + 1, end).join(''), styles: [...styles, 'code'] }); i = end + 1; continue }
    }
    if (ch === '$' && i + 1 < c.length && c[i + 1] !== ' ') {
      const end = find(c, ['$'], i + 1)
      if (end > i + 1 && c[end - 1] !== ' ') { flush(); out.push({ text: c.slice(i + 1, end).join(''), styles: [...styles, 'math'] }); i = end + 1; continue }
    }
    let matched = false
    for (const [tok, st] of [[['*', '*'], 'bold'], [['_', '_'], 'bold'], [['~', '~'], 'strike']] as [string[], InlineStyle][]) {
      if (i + 1 < c.length && c[i] === tok[0] && c[i + 1] === tok[1]) {
        let end = find(c, tok, i + 2)
        if (end > i + 2) {
          while (end + 2 < c.length && c[end + 2] === tok[0]) end++
          flush(); parseInline(c.slice(i + 2, end), [...styles, st], out); i = end + 2
          matched = true; break
        }
      }
    }
    if (matched) continue
    if ((ch === '*' || ch === '_') && i + 1 < c.length && c[i + 1] !== ' ' && c[i + 1] !== ch
      && (ch === '*' || i === 0 || !isWordChar(c[i - 1]))) {
      const end = find(c, [ch], i + 1)
      if (end > i + 1 && c[end - 1] !== ' ') { flush(); parseInline(c.slice(i + 1, end), [...styles, 'italic'], out); i = end + 1; continue }
    }
    if (ch === '[') {
      const close = find(c, [']', '('], i + 1)
      const end = close >= 0 ? find(c, [')'], close + 2) : -1
      if (end >= 0) {
        flush()
        parseInline(c.slice(i + 1, close), [...styles, { link: c.slice(close + 2, end).join('') }], out)
        i = end + 1; continue
      }
    }
    buf += ch; i++
  }
  flush()
}
