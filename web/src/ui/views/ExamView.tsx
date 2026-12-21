import { useEffect, useState } from 'react'
import { Header, Empty, Modal, confirmDialog, formatDate } from '../common'
import { go, sessions, startQuiz, useObs } from '../store'
import { correctIndices, typeLabel, type Question } from '../../core/models'
import { displayLetter, remapLetters } from '../../core/shuffle'
import { formatClock } from '../../core/stats'
import type { ExamSession, ExamItem } from '../../core/sessions'
import { RichText } from '../markdown'
import { Icon } from '../icons'

export function ExamView() {
  const ss = useObs(sessions)
  const e = ss.exam
  if (!e) return <div className="page"><Header title="模擬考" back="" /><Empty icon="📝" title="沒有進行中的模擬考"><button className="btn primary" onClick={() => go('')}>回到題庫</button></Empty></div>
  return e.finished ? <ExamResultView e={e} /> : <ExamRunner e={e} />
}

function ExamRunner({ e }: { e: ExamSession }) {
  useObs(e)
  const [overview, setOverview] = useState(false)
  useEffect(() => {
    const t = window.setInterval(() => e.tick(), 1000)
    return () => window.clearInterval(t)
  }, [e])
  const q = e.current!
  const order = e.order(q)
  const remaining = e.remainingSec
  const unanswered = e.questions.length - e.answeredCount

  const submit = async () => {
    const msg = unanswered > 0 ? `還有 ${unanswered} 題沒作答，未作答算答錯。` : '交卷後就不能再修改答案。'
    if (await confirmDialog('確定交卷？', msg, { confirm: '交卷' })) e.submit()
  }
  const leave = async () => {
    if (await confirmDialog('放棄這次模擬考？', '作答內容不會記錄。', { confirm: '放棄', danger: true })) { sessions.set(sessions.quiz, null); go(`bank/${e.request.bankId}`) }
  }

  return (
    <div className="page quiz">
      <Header title={e.request.bankName} sub={`第 ${e.index + 1} / ${e.questions.length} 題 · 已答 ${e.answeredCount}`}
        actions={<>
          <span className={`timer ${remaining !== null && remaining <= 60 ? 'urgent' : ''}`} aria-label="剩餘時間" role="timer">
            {remaining !== null ? formatClock(remaining) : formatClock(e.elapsedSec)}
          </span>
          <button className="icon-btn" aria-label="題目總覽" onClick={() => setOverview(true)}><Icon.grid /></button>
          <button className="btn primary sm" onClick={submit}>交卷</button>
        </>} />
      <div className="container narrow">
        <article className="question">
          <div className="q-meta">
            <span className="chip">{q.chapter}</span>
            <span className="chip subtle">{typeLabel[q.type]}{q.type === 'MULTIPLE' && '（可複選）'}</span>
            <button className={`icon-btn flag ${e.flagged.has(q.id) ? 'on' : ''}`} aria-pressed={e.flagged.has(q.id)} aria-label="標記這題"
              onClick={() => e.toggleFlag(q)}><Icon.flag on={e.flagged.has(q.id)} /></button>
          </div>
          <RichText className="q-stem" text={q.stem} />
          {q.options.length > 0 && (
            <div className="options">
              {order.map((orig, pos) => {
                const picked = e.selected.get(q.id)?.has(orig) ?? false
                return (
                  <button key={orig} id={`option-${pos}`} className={`option ${picked ? 'picked' : ''}`}
                    role={q.type === 'MULTIPLE' ? 'checkbox' : 'radio'} aria-checked={picked} aria-label={q.options[orig]}
                    onClick={() => e.toggleOption(q, orig)}>
                    <span className="letter">{String.fromCharCode(65 + pos)}</span>
                    <RichText className="option-text" text={q.options[orig]} />
                  </button>
                )
              })}
            </div>
          )}
          {q.type === 'FILL' && <input className="field lg" value={e.text(q)} placeholder="輸入答案" aria-label="答案" onChange={ev => e.setText(q, ev.target.value)} />}
          {q.type === 'SHORT' && <textarea className="field" rows={5} value={e.text(q)} placeholder="作答（交卷後對照參考答案自評）" aria-label="作答" onChange={ev => e.setText(q, ev.target.value)} />}
        </article>
        <div className="link-row"><button className="link-btn danger" onClick={leave}>放棄考試</button></div>
      </div>
      <div className="action-bar">
        <div className="action-inner two">
          <button className="btn lg" disabled={e.index === 0} onClick={() => e.goTo(e.index - 1)}>‹ 上一題</button>
          {e.index < e.questions.length - 1
            ? <button className="btn primary lg" onClick={() => e.goTo(e.index + 1)}>下一題 ›</button>
            : <button className="btn primary lg" onClick={submit}>交卷</button>}
        </div>
      </div>
      {overview && (
        <Modal onClose={() => setOverview(false)} label="題目總覽">
          <h2 className="dialog-title">題目總覽</h2>
          <div className="legend muted"><span className="dot answered" />已作答　<span className="dot flagged" />已標記　<span className="dot" />未作答</div>
          <div className="num-grid">
            {e.questions.map((x, i) => (
              <button key={x.id} className={`num ${e.isAnswered(x) ? 'answered' : ''} ${e.flagged.has(x.id) ? 'flagged' : ''} ${i === e.index ? 'current' : ''}`}
                aria-label={`第 ${i + 1} 題`} onClick={() => { e.goTo(i); setOverview(false) }}>{i + 1}</button>
            ))}
          </div>
          <button className="btn primary block" onClick={() => { setOverview(false); void submit() }}>交卷</button>
        </Modal>
      )}
    </div>
  )
}

function ExamResultView({ e }: { e: ExamSession }) {
  useObs(e)
  const [filter, setFilter] = useState<'all' | 'wrong'>('all')
  const items = e.items.filter(it => filter === 'all' || e.correctOf(it) !== true)
  return (
    <div className="page">
      <Header title="考試結果" back={`bank/${e.request.bankId}`} />
      <div className="container narrow">
        <div className="card pad result-hero">
          <div className="score">{e.score}<small> 分</small></div>
          <div className="muted">答對 {e.correctCount} / {e.items.length} 題 · 用時 {formatClock(e.elapsedSec)}{e.request.timeLimitSec > 0 && ` / ${formatClock(e.request.timeLimitSec)}`}</div>
          <div className="muted">{formatDate(e.startedAt)}{e.autoSubmitted && ' · 時間到自動交卷'}</div>
          {e.pendingShort.length > 0 && <div className="callout warn">有 {e.pendingShort.length} 題簡答題等你對照參考答案自評，分數會跟著更新。</div>}
        </div>
        <div className="btn-col">
          {e.wrongIds.length > 0 && <button className="btn primary lg" onClick={() => startQuiz({ title: `${e.request.bankName}（考試錯題）`, questionIds: e.wrongIds })}>練習錯的 {e.wrongIds.length} 題</button>}
          <button className="btn" onClick={() => { sessions.set(sessions.quiz, null); go(`bank/${e.request.bankId}`) }}>完成</button>
        </div>
        <div className="section-head">
          <h2 className="section-title">逐題檢討</h2>
          <div className="btn-row tight">
            <button className={`link-btn ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>全部</button>
            <button className={`link-btn ${filter === 'wrong' ? 'on' : ''}`} onClick={() => setFilter('wrong')}>只看錯的</button>
          </div>
        </div>
        <div className="stack">
          {items.map(it => <ReviewItem key={it.question.id} e={e} it={it} n={e.items.indexOf(it) + 1} />)}
        </div>
      </div>
    </div>
  )
}

function ReviewItem({ e, it, n }: { e: ExamSession; it: ExamItem; n: number }) {
  const q: Question = it.question
  const order = e.order(q)
  const c = e.correctOf(it)
  const correct = correctIndices(q)
  const mine = e.selected.get(q.id) ?? new Set<number>()
  return (
    <div className={`card pad review ${c === true ? 'ok' : c === false ? 'bad' : 'pending'}`}>
      <div className="q-meta">
        <span className={`chip ${c === true ? 'ok' : c === false ? 'wrong' : ''}`}>{n}. {c === true ? '答對' : c === false ? (it.answered ? '答錯' : '未作答') : '待自評'}</span>
        <span className="chip subtle">{typeLabel[q.type]}</span>
        {it.flagged && <span className="chip subtle">已標記</span>}
      </div>
      <RichText className="q-stem sm" text={q.stem} />
      {q.options.length > 0 && (
        <ol className="qd-options">
          {order.map((orig, pos) => (
            <li key={orig} className={`${correct.has(orig) ? 'is-correct' : ''} ${mine.has(orig) && !correct.has(orig) ? 'is-wrong' : ''}`}>
              <span className="letter">{String.fromCharCode(65 + pos)}</span><RichText text={q.options[orig]} />
              {mine.has(orig) && <span className="muted">（你的選擇）</span>}
            </li>
          ))}
        </ol>
      )}
      {(q.type === 'FILL' || q.type === 'SHORT') && (
        <>
          <div className="answer-box mine"><strong>你的作答：</strong>{e.text(q).trim() ? <RichText text={e.text(q)} /> : <span className="muted">（未作答）</span>}</div>
          <div className="answer-box"><strong>{q.type === 'FILL' ? '答案：' : '參考答案：'}</strong><RichText text={q.answers.join(q.type === 'FILL' ? ' / ' : '\n')} /></div>
        </>
      )}
      {q.options.length > 0 && c !== true && <div className="muted">正確答案：{[...correct].map(i => displayLetter(i, order)).sort().join('、')}</div>}
      {q.explanation && <RichText className="explanation" text={remapLetters(q.explanation, order, q.options.length)} />}
      {q.type === 'SHORT' && it.answered && (
        <div className="judge">
          <span className="muted">自評：</span>
          <button className={`btn sm ${e.selfGrades.get(q.id) === true ? 'ok' : ''}`} onClick={() => e.gradeShort(q, true)}>算我對</button>
          <button className={`btn sm ${e.selfGrades.get(q.id) === false ? 'bad' : ''}`} onClick={() => e.gradeShort(q, false)}>算我錯</button>
        </div>
      )}
    </div>
  )
}
