import { useMemo, useState } from 'react'
import { Header, Segmented } from '../common'
import { go, lib, useLib, copyText, pickTextFile, toast } from '../store'
import { parseBank, mergeResults, ParseError, type ParseResult } from '../../core/parser'
import { questionBankPrompt } from '../../core/prompts'
import { typeLabel } from '../../core/models'

export function ImportView({ target }: { target: number | null }) {
  const l = useLib()
  const [text, setText] = useState('')
  const [acc, setAcc] = useState<ParseResult | null>(null)
  const [name, setName] = useState('')
  const [into, setInto] = useState<number | 'new'>(target !== null && l.bank(target) ? target : 'new')

  type Preview = { r: ParseResult; dup: number; error?: undefined } | { error: string; r?: undefined; dup?: undefined }
  const preview = useMemo((): Preview | null => {
    if (!text.trim()) return null
    try {
      const r = parseBank(text)
      if (!acc) return { r, dup: 0 }
      const [m, dup] = mergeResults(acc, r)
      return { r: m, dup }
    } catch (e) { return { error: e instanceof ParseError ? e.message : String(e) } }
  }, [text, acc])

  const result = preview?.r ?? acc
  const counts = useMemo(() => {
    const c = new Map<string, number>()
    result?.questions.forEach(q => c.set(q.chapter, (c.get(q.chapter) ?? 0) + 1))
    return [...c]
  }, [result])

  /** 截斷：先收下救回的題目，再貼下一段 */
  const keepAndContinue = () => {
    if (!preview?.r) return
    setAcc(preview.r); setText('')
    toast(`已暫存 ${preview.r.questions.length} 題，請請 AI「繼續」並貼上下一段`)
  }

  const doImport = () => {
    if (!result) return
    const bankName = name.trim() || result.bankName || '未命名題庫'
    const id = lib.importQuestions(bankName, result.description, result.questions, into === 'new' ? null : into)
    toast(`已匯入 ${result.questions.length} 題`)
    go(`bank/${id}`)
  }

  const loadFile = async () => {
    const f = await pickTextFile('.json,.txt,.md,application/json,text/plain')
    if (f) { setText(f.text); if (!name) setName(f.name.replace(/\.[^.]+$/, '')) }
  }

  return (
    <div className="page">
      <Header title="匯入題庫" back="" />
      <div className="container narrow">
        <ol className="steps">
          <li>複製出題提示詞，貼到 ChatGPT／Claude／Gemini，附上講義內容。<button className="link-btn" onClick={() => copyText(questionBankPrompt, '已複製出題提示詞')}>複製提示詞</button></li>
          <li>把 AI 回覆的 JSON 整段貼到下面（前後有說明文字也沒關係）。</li>
        </ol>
        {acc && (
          <div className="callout info">
            <div>已暫存 <strong>{acc.questions.length}</strong> 題。貼上 AI 接著輸出的下一段，會自動合併並略過重複題目。</div>
            <button className="btn ghost sm" onClick={() => setAcc(null)}>清除暫存</button>
          </div>
        )}
        <textarea className="field mono" rows={10} value={text} onChange={e => setText(e.target.value)} aria-label="題庫 JSON"
          placeholder={'{\n  "bank": "資料結構 期中考",\n  "questions": [ … ]\n}'} />
        <div className="btn-row">
          <button className="btn" onClick={async () => { try { setText(await navigator.clipboard.readText()) } catch { toast('無法讀取剪貼簿，請長按輸入框貼上') } }}>從剪貼簿貼上</button>
          <button className="btn" onClick={loadFile}>選擇檔案…</button>
        </div>

        {preview?.error && <div className="callout error" role="alert">{preview.error}</div>}

        {result && (
          <div className="card pad">
            <h2 className="card-title">預覽：{result.questions.length} 題{!!preview?.dup && <span className="muted">（略過重複 {preview.dup} 題）</span>}</h2>
            {result.truncated && (
              <div className="callout warn">
                <div>內容在中途被截斷了（AI 輸出太長）。已救回前 {result.questions.length} 題。</div>
                <button className="btn sm" onClick={keepAndContinue}>先收下，再貼下一段</button>
              </div>
            )}
            <div className="chips">
              {counts.map(([c, n]) => <span key={c} className="chip">{c} · {n}</span>)}
            </div>
            <div className="chips">
              {Object.entries(result.questions.reduce<Record<string, number>>((a, q) => { a[typeLabel[q.type]] = (a[typeLabel[q.type]] ?? 0) + 1; return a }, {}))
                .map(([t, n]) => <span key={t} className="chip subtle">{t} {n}</span>)}
            </div>
            {result.warnings.length > 0 && (
              <details className="warnings"><summary>{result.warnings.length} 則提醒</summary><ul>{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>
            )}
            <label className="label">匯入到</label>
            <Segmented label="匯入到" value={into === 'new' ? 'new' : 'old'} onChange={v => setInto(v === 'new' ? 'new' : (target ?? l.banks[0]?.id ?? 'new'))}
              options={[{ value: 'new', label: '新題庫' }, ...(l.banks.length ? [{ value: 'old', label: '附加到既有題庫' }] : [])]} />
            {into === 'new' ? (
              <input className="field" value={name} onChange={e => setName(e.target.value)} placeholder={result.bankName ?? '題庫名稱'} aria-label="題庫名稱" />
            ) : (
              <select className="field" value={into} onChange={e => setInto(Number(e.target.value))} aria-label="選擇題庫">
                {l.bankSummaries.map(b => <option key={b.bank.id} value={b.bank.id}>{b.bank.name}（{b.total} 題）</option>)}
              </select>
            )}
            <button className="btn primary block" onClick={doImport}>匯入 {result.questions.length} 題</button>
          </div>
        )}
      </div>
    </div>
  )
}
