/**
 * 選項洗牌：order[顯示位置] = 原始索引。作答、批改一律使用原始索引，只有字母跟著顯示位置走。
 */
const REFERS_TO_OTHERS = /以上\s*(皆|都|均|全|所述|選項|各項|說法)|上述\s*(皆|都|均|全|選項|各項|說法)|皆是|皆非|皆正確|皆錯誤|全部正確|全部錯誤|all of the above|none of the above|both of the above|neither of the above/i
const NAMES_LETTER = /(?<![A-Za-z])[A-H]\s*[和與及、,，&]\s*[A-H](?![A-Za-z])|選項\s*[A-H](?![A-Za-z])|both [A-H] and [A-H]/

export const canShuffle = (options: string[]) =>
  options.length >= 2 && !options.some(o => REFERS_TO_OTHERS.test(o) || NAMES_LETTER.test(o))

const identity = (n: number) => Array.from({ length: n }, (_, i) => i)
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function shuffled<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 新的顯示順序，保證與 avoid（預設原始順序）不同 */
export function optionOrder(options: string[], avoid?: number[] | null, rand: () => number = Math.random): number[] {
  const id = identity(options.length)
  if (!canShuffle(options)) return id
  const bad = avoid ?? id
  for (let k = 0; k < 20; k++) {
    const o = shuffled(id, rand)
    if (!same(o, bad)) return o
  }
  return [...id.slice(1), id[0]]
}

/** 原始索引 → 顯示字母 */
export function displayLetter(original: number, order?: number[] | null): string {
  const d = order ? order.indexOf(original) : -1
  return String.fromCharCode(65 + (d >= 0 ? d : original))
}

/** 解析中的「(B)」「選項 C」「答案是 A」字母跟著換 */
export function remapLetters(text: string, order: number[] | null | undefined, optionCount: number): string {
  if (!order || same(order, identity(order.length))) return text
  const map = (c: string) => {
    const v = c.toUpperCase().charCodeAt(0) - 65
    return v >= 0 && v < optionCount ? displayLetter(v, order) : c
  }
  let out = text.replace(/([(（])([A-Ha-h])([)）])/g, (_, a, l, b) => a + map(l) + b)
  out = out.replace(/((?:選項|選|答案(?:是|為|應為|應該是)?)[:：]?\s*)([A-H](?:\s*[、,，和與及/]\s*[A-H])*)(?![A-Za-z])/g,
    (_, p, ls: string) => p + ls.replace(/[A-H]/g, map))
  out = out.replace(/(?<![A-Za-z])([A-H])(\s*選項)/g, (_, l, s) => map(l) + s)
  return out
}
