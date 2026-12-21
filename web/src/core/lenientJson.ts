/**
 * 容忍 LLM 常見錯誤的 JSON 讀取器：多餘的結尾逗號、// 與 /* *\/ 註解、單引號字串、
 * 沒有引號的鍵、字串內直接換行。物件保留鍵的順序（JS 物件本來就保留字串鍵的插入順序）。
 */
export class JsonSyntaxError extends Error {}

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

/** 數字保留原始文字（判斷 "2" 與 2 的差別用不到，但判斷整數要用） */
export function parseLenient(text: string): Json {
  let i = 0
  const s = text
  const err = (m: string) => new JsonSyntaxError(`${m}（位置 ${i}）`)
  const isIdent = (c: string) => /[\w$]/.test(c) || c.charCodeAt(0) > 0x7f

  function ws() {
    while (i < s.length) {
      const c = s[i]
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\uFEFF' || c === '\u00A0') { i++; continue }
      if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue }
      if (c === '/' && s[i + 1] === '*') {
        i += 2
        while (i + 1 < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++
        i = Math.min(i + 2, s.length); continue
      }
      break
    }
  }

  function str(): string {
    const q = s[i++]
    let out = ''
    while (i < s.length) {
      const c = s[i]
      if (c === q) { i++; return out }
      if (c === '\\') {
        const e = s[++i]
        switch (e) {
          case 'n': out += '\n'; break
          case 't': out += '\t'; break
          case 'r': out += '\r'; break
          case 'b': out += '\b'; break
          case 'f': out += '\f'; break
          case 'u': {
            const h = s.slice(i + 1, i + 5)
            if (!/^[0-9a-fA-F]{4}$/.test(h)) throw err('\\u 跳脫格式錯誤')
            out += String.fromCharCode(parseInt(h, 16)); i += 4; break
          }
          case undefined: throw err('字串沒有結尾引號')
          default: out += e
        }
        i++; continue
      }
      out += c; i++
    }
    throw err('字串沒有結尾引號')
  }

  function word(w: string): boolean {
    if (s.startsWith(w, i) && !(i + w.length < s.length && isIdent(s[i + w.length]))) { i += w.length; return true }
    return false
  }

  function value(): Json {
    const c = s[i]
    if (c === undefined) throw err('內容意外結束')
    if (c === '{') return obj()
    if (c === '[') return arr()
    if (c === '"' || c === "'") return str()
    if (word('true')) return true
    if (word('false')) return false
    if (word('null')) return null
    if (/[-+0-9.]/.test(c)) {
      const st = i
      while (i < s.length && /[-+0-9.eE]/.test(s[i])) i++
      const n = Number(s.slice(st, i).replace(/^\+/, ''))
      if (Number.isNaN(n)) throw err('數字格式錯誤')
      return n
    }
    throw err(`無法辨識的字元「${c}」`)
  }

  function key(): string {
    if (s[i] === '"' || s[i] === "'") return str()
    const st = i
    while (i < s.length && isIdent(s[i])) i++
    if (st === i) throw err('物件的鍵格式錯誤')
    return s.slice(st, i)
  }

  function obj(): Json {
    i++
    const o: { [k: string]: Json } = {}
    for (;;) {
      ws()
      if (i >= s.length) throw err('物件沒有結尾')
      if (s[i] === '}') { i++; return o }
      const k = key()
      ws()
      if (s[i] !== ':') throw err(`鍵「${k}」後面缺少冒號`)
      i++; ws()
      if (!(k in o)) o[k] = value(); else value()
      ws()
      if (s[i] === ',') { i++; continue }
      if (s[i] === '}') { i++; return o }
      throw err('物件中缺少逗號')
    }
  }

  function arr(): Json {
    i++
    const a: Json[] = []
    for (;;) {
      ws()
      if (i >= s.length) throw err('陣列沒有結尾')
      if (s[i] === ']') { i++; return a }
      a.push(value())
      ws()
      if (s[i] === ',') { i++; continue }
      if (s[i] === ']') { i++; return a }
      throw err('陣列中缺少逗號')
    }
  }

  ws()
  const v = value()
  ws()
  if (i < s.length) throw err('後面還有多餘內容')
  return v
}

export const isObj = (v: Json | undefined): v is { [k: string]: Json } => typeof v === 'object' && v !== null && !Array.isArray(v)
