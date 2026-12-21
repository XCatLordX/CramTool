import { useEffect, useRef } from 'react'
import { Header, Empty, Progress, confirmDialog, pct } from '../common'
import { go, lib, sessions, startQuiz, useObs, useLib } from '../store'
import { displayLetter, remapLetters } from '../../core/shuffle'
import { typeLabel, correctIndices, type Question } from '../../core/models'
import { paginate } from '../../core/lesson'
import { parseMarkdown } from '../../core/markdown'
import type { QuizSession } from '../../core/sessions'
import { RichText } from '../markdown'
import { Icon } from '../icons'

export function QuizView() {
  const ss = useObs(sessions)
  const s = ss.quiz
  if (!s) return <div className="page"><Header title="刷題" back="" /><Empty icon="📝" title="沒有進行中的練習"><button className="btn primary" onClick={() => go('')}>回到題庫</button></Empty></div>
  return <QuizRunner s={s} />
}

function exitTarget(s: QuizSession) {
  return s.request.lessonNoteId ? `note/${s.request.lessonNoteId}` : s.request.isReview ? 'wrong' : (s.questions[0] ? `bank/${s.questions[0].bankId}` : '')
}

function QuizRunner({ s }: { s: QuizSession }) {
  useObs(s)
  useLib()
  const q = s.current
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null)

  useEffect(() => { if (!s.revealed && q && (q.type === 'FILL' || q.type === 'SHORT')) inputRef.current?.focus() }, [s.index])
  useEffect(() => () => s.abandon(), [s])

  // 鍵盤：1–9 / A–H 選選項、Enter 送出／下一題（接外接鍵盤的 iPad 很好用）
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (s.finished || !q) return
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'
      if (e.key === 'Enter' && !e.shiftKey && !(typing && t.tagName === 'TEXTAREA')) {
        e.preventDefault()
        if (s.revealed) s.next(); else if (s.canSubmit) s.submit()
        return
      }
      if (typing || s.revealed || q.options.length === 0) return
      const k = e.key.toUpperCase()
      let pos = -1
      if (/^[1-9]$/.test(k)) pos = Number(k) - 1
      else if (/^[A-H]$/.test(k)) pos = k.charCodeAt(0) - 65
      const order = s.order(q)
      if (pos >= 0 && pos < order.length) s.toggleOption(order[pos])
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [s, q, s.revealed])

  if (s.finished || !q) return <QuizResult s={s} />

  const leave = async () => {
    if (s.records.length === 0 && !s.revealed) { s.abandon(); go(exitTarget(s)); return }
    if (await confirmDialog('結束這次練習？', '已作答的題目會記錄下來。', { confirm: '結束並看結果' })) s.finishEarly()
  }

  return (
    <div className="page quiz">
      <Header title={s.request.title} back={undefined}
        actions={<button className="btn ghost sm" onClick={leave}>結束</button>}
        sub={`${s.index + 1} / ${s.questions.length}`} />
      <Progress value={(s.index + (s.revealed ? 1 : 0)) / s.questions.length} label="練習進度" />
      <div className="container narrow">
        <QuestionCard q={q} s={s} inputRef={inputRef} />
      </div>
      <div className="action-bar">
        <div className="action-inner">
          {!s.revealed ? (
            <button className="btn primary block lg" disabled={!s.canSubmit} onClick={() => s.submit()}>
              {q.type === 'SHORT' ? '看參考答案' : '送出答案'}
            </button>
          ) : (
            <button className="btn primary block lg" onClick={() => s.next()} autoFocus>{s.isLast ? '看結果' : '下一題'}</button>
          )}
        </div>
      </div>
    </div>
  )
}

function QuestionCard({ q, s, inputRef }: { q: Question; s: QuizSession; inputRef: React.RefObject<HTMLInputElement & HTMLTextAreaElement | null> }) {
  const order = s.order(q)
  const correct = correctIndices(q)
  const cur = lib.question(q.id) ?? q
  return (
    <article className="question" aria-live="polite">
      <div className="q-meta">
        <span className="chip">{q.chapter}</span>
        <span className="chip subtle">{typeLabel[q.type]}{q.type === 'MULTIPLE' && '（可複選）'}</span>
        {cur.inWrongBook && <span className="chip wrong">錯題</span>}
        <button className={`icon-btn star ${cur.starred ? 'on' : ''}`} aria-label={cur.starred ? '取消收藏' : '收藏'} aria-pressed={cur.starred}
          onClick={() => lib.setStarred(q.id, !cur.starred)}><Icon.star on={cur.starred} /></button>
      </div>
      <RichText className="q-stem" text={q.stem} />

      {q.options.length > 0 && (
        <div className="options" role={q.type === 'MULTIPLE' ? 'group' : 'radiogroup'}>
          {order.map((orig, pos) => {
            const picked = s.selected.has(orig)
            let state = picked ? 'picked' : ''
            if (s.revealed) state = correct.has(orig) ? 'correct' : picked ? 'wrong' : 'dim'
            return (
              <button key={orig} id={`option-${pos}`} className={`option ${state}`} disabled={s.revealed}
                role={q.type === 'MULTIPLE' ? 'checkbox' : 'radio'} aria-checked={picked} aria-label={q.options[orig]}
                onClick={() => s.toggleOption(orig)}>
                <span className="letter">{String.fromCharCode(65 + pos)}</span>
                <RichText className="option-text" text={q.options[orig]} />
                {s.revealed && correct.has(orig) && <span className="mark" aria-hidden>✓</span>}
                {s.revealed && picked && !correct.has(orig) && <span className="mark" aria-hidden>✗</span>}
              </button>
            )
          })}
        </div>
      )}

      {q.type === 'FILL' && (
        <input ref={inputRef} className="field lg" value={s.input} disabled={s.revealed} placeholder="輸入答案"
          aria-label="答案" onChange={e => s.setInput(e.target.value)} />
      )}
      {q.type === 'SHORT' && !s.revealed && (
        <textarea ref={inputRef} className="field" rows={4} value={s.input} placeholder="先在心裡（或這裡）作答，再看參考答案"
          aria-label="作答" onChange={e => s.setInput(e.target.value)} />
      )}

      {s.revealed && <Reveal q={q} s={s} order={order} />}
    </article>
  )
}

function Reveal({ q, s, order }: { q: Question; s: QuizSession; order: number[] }) {
  const letters = [...correctIndices(q)].map(i => displayLetter(i, order)).sort().join('、')
  return (
    <div className="reveal">
      {s.correct === true && <div className="verdict ok">答對了！</div>}
      {s.correct === false && <div className="verdict bad">答錯了{q.options.length > 0 && <>，正確答案是 <strong>{letters}</strong></>}</div>}
      {s.correct === null && <div className="verdict neutral">對照參考答案，自己評分</div>}
      {q.type === 'FILL' && <div className="answer-box"><strong>可接受的答案：</strong>{q.answers.join(' / ')}</div>}
      {q.type === 'SHORT' && (
        <>
          {s.input.trim() && <div className="answer-box mine"><strong>你的作答：</strong><RichText text={s.input} /></div>}
          <div className="answer-box"><strong>參考答案：</strong><RichText text={q.answers.join('\n')} /></div>
        </>
      )}
      {q.explanation && <RichText className="explanation" text={remapLetters(q.explanation, order, q.options.length)} />}
      {(q.type === 'SHORT' || q.type === 'FILL') && (
        <div className="judge">
          <span className="muted">{q.type === 'FILL' ? '批改太嚴格？' : '我的答案：'}</span>
          <button className={`btn sm ${s.correct === true ? 'ok' : ''}`} aria-pressed={s.correct === true} onClick={() => s.judge(true)}>算我對</button>
          <button className={`btn sm ${s.correct === false ? 'bad' : ''}`} aria-pressed={s.correct === false} onClick={() => s.judge(false)}>算我錯</button>
        </div>
      )}
    </div>
  )
}

function QuizResult({ s }: { s: QuizSession }) {
  const l = useLib()
  const total = s.records.length
  const right = s.rightCount
  const wrong = s.wrongRecords
  const noteId = s.request.lessonNoteId
  const note = noteId ? l.note(noteId) : undefined

  const nextSection = () => {
    if (!note) return
    const pages = paginate(parseMarkdown(note.content))
    const idx = pages.findIndex(p => p.title === s.request.lessonSection)
    if (idx >= 0) {
      lib.setSectionCompleted(note.id, pages[idx].title, true)
      lib.updateReading(note.id, { lessonPage: Math.min(idx + 1, pages.length - 1) })
    }
    go(`note/${note.id}`)
  }
  const hasNext = (() => {
    if (!note) return false
    const pages = paginate(parseMarkdown(note.content))
    const idx = pages.findIndex(p => p.title === s.request.lessonSection)
    return idx >= 0 && idx < pages.length - 1
  })()

  return (
    <div className="page">
      <Header title="練習結果" />
      <div className="container narrow">
        {total === 0 ? <Empty icon="🙈" title="這次沒有作答任何題目" /> : (
          <div className="card pad result-hero">
            <div className="score" aria-label={`正確率 ${pct(right / total)}`}>{pct(right / total)}</div>
            <div className="muted">答對 {right} / {total} 題</div>
            {s.masteredCount > 0 && <div className="callout ok">🎉 有 {s.masteredCount} 題已熟練，移出錯題本</div>}
          </div>
        )}
        <div className="btn-col">
          {note && hasNext && <button className="btn primary lg" onClick={nextSection}>繼續下一節 ›</button>}
          {wrong.length > 0 && (
            <button className={`btn ${note && hasNext ? '' : 'primary'} lg`}
              onClick={() => startQuiz({ ...s.request, title: `${s.request.title}（錯題）`, questionIds: wrong.map(r => r.question.id) })}>
              重做錯的 {wrong.length} 題
            </button>
          )}
          {note ? <button className="btn" onClick={() => go(`note/${note.id}`)}>回到筆記</button>
            : <button className="btn" onClick={() => go(exitTarget(s))}>完成</button>}
        </div>
        {wrong.length > 0 && (
          <>
            <h2 className="section-title">答錯的題目</h2>
            <div className="stack">
              {wrong.map(r => (
                <div key={r.question.id} className="card pad">
                  <RichText className="q-stem sm" text={r.question.stem} />
                  {r.question.options.length > 0 && (
                    <div className="answer-box">正確答案：{[...correctIndices(r.question)].map(i => displayLetter(i, s.order(r.question))).sort().join('、')}
                      {' '}<span className="muted">{[...correctIndices(r.question)].map(i => r.question.options[i]).join('；')}</span></div>
                  )}
                  {r.question.type === 'FILL' && <div className="answer-box">答案：{r.question.answers.join(' / ')}</div>}
                  {r.question.explanation && <RichText className="explanation" text={remapLetters(r.question.explanation, s.order(r.question), r.question.options.length)} />}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
