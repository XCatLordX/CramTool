import { useState } from 'react'
import { Header, Modal, confirmDialog } from '../common'
import { go, lib, copyText, toast } from '../store'
import { guessTitle } from '../../core/markdown'
import { appendContinuation, stripOuterFence, extractQuizzes } from '../../core/lesson'
import { lessonPrompt, samplePrompt } from '../../core/prompts'

export function NoteEditView({ id, folderId }: { id: number | null; folderId: number | null }) {
  const note = id !== null ? lib.note(id) : undefined
  const [title, setTitle] = useState(note?.title ?? '')
  const [content, setContent] = useState(note?.content ?? '')
  const [cont, setCont] = useState<string | null>(null)
  const dirty = title !== (note?.title ?? '') || content !== (note?.content ?? '')
  const backTo = note ? `note/${note.id}` : `notes/${folderId ?? ''}`

  const save = () => {
    const body = stripOuterFence(content).trim()
    if (!body) { toast('內容是空的'); return }
    const t = title.trim() || guessTitle(body)
    const nid = note ? (lib.updateNote(note.id, t, body), note.id) : lib.createNote(t, body, folderId)
    const quiz = extractQuizzes(body)
    const qn = quiz.reduce((a, q) => a + q.questions.length, 0)
    const warn = quiz.flatMap(q => q.warnings)
    toast(qn ? `已儲存，含 ${qn} 題小測驗${warn.length ? `（${warn.length} 則格式提醒）` : ''}` : '已儲存')
    go(`note/${nid}`)
  }
  const cancel = async () => {
    if (!dirty || await confirmDialog('放棄修改？', undefined, { confirm: '放棄', danger: true })) go(backTo)
  }

  return (
    <div className="page editor">
      <Header title={note ? '編輯筆記' : '新筆記'} back={undefined}
        actions={<>
          <button className="btn ghost sm" onClick={cancel}>取消</button>
          <button className="btn primary sm" onClick={save} disabled={!content.trim()}>儲存</button>
        </>} />
      <div className="container narrow">
        <input className="field lg" value={title} onChange={e => setTitle(e.target.value)} placeholder={content ? guessTitle(content) : '標題（留空會用第一個標題）'} aria-label="標題" />
        <div className="btn-row">
          <button className="btn sm" onClick={async () => { try { const t = await navigator.clipboard.readText(); setContent(c => c ? appendContinuation(c, t) : stripOuterFence(t)) } catch { setCont('') } }}>{content ? '接續貼上（AI 的下一段）' : '從剪貼簿貼上'}</button>
          {content && <button className="btn sm" onClick={() => setCont('')}>手動貼上下一段…</button>}
          <button className="btn ghost sm" onClick={() => copyText(lessonPrompt, '已複製筆記提示詞')}>複製筆記提示詞</button>
          {!content && <button className="btn ghost sm" onClick={() => setContent(samplePrompt)}>填入範例內容</button>}
        </div>
        <textarea className="field mono editor-area" value={content} onChange={e => setContent(e.target.value)} aria-label="Markdown 內容"
          placeholder={'# 課程標題\n\n## 1 第一章\n### 1.1 第一節\n內容…\n\n```quiz\n[ {"question": "…", "options": […], "answer": "A"} ]\n```'} />
        <p className="muted small">支援 Markdown：# 標題、清單、表格、程式碼、$$公式$$。用 ``` quiz 區塊放小測驗題目（題庫 JSON 格式），會自動建立「📖 筆記名稱」題庫。</p>
      </div>
      {cont !== null && (
        <Modal onClose={() => setCont(null)} label="貼上下一段">
          <h2 className="dialog-title">貼上 AI 接著輸出的內容</h2>
          <p className="muted">會接在目前內容後面，並自動拿掉「（未完…）」提示。</p>
          <textarea className="field mono" rows={8} autoFocus value={cont} onChange={e => setCont(e.target.value)} aria-label="下一段內容" />
          <div className="dialog-actions">
            <button className="btn ghost" onClick={() => setCont(null)}>取消</button>
            <button className="btn primary" disabled={!cont.trim()} onClick={() => { setContent(c => appendContinuation(c, cont)); setCont(null); toast('已接上') }}>接上</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
