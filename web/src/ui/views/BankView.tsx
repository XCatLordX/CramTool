import { useMemo, useState } from 'react'
import { Header, Empty, Segmented, Modal, Toggle, Progress, pct } from '../common'
import { go, lib, useLib, startQuiz, startExam } from '../store'
import { sourceLabel, sourceMatches, type QuestionSource } from '../../core/library'
import { shuffled } from '../../core/shuffle'
import { typeLabel, correctIndices, type Question } from '../../core/models'
import { RichText } from '../markdown'
import { Icon } from '../icons'

const PRESETS = [0, 10, 20, 50]

/** 自訂題數：−／＋ 微調、滑桿快速調整 */
function CountStepper({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const upper = Math.max(1, max)
  const v = Math.min(Math.max(1, value), upper)
  return (
    <div>
      <div className="stepper">
        <button className="btn" disabled={v <= 1} onClick={() => onChange(Math.max(1, v - 5))}>−5</button>
        <button className="btn" disabled={v <= 1} aria-label="少一題" onClick={() => onChange(v - 1)}>−</button>
        <div className="stepper-value" aria-live="polite">{v} 題</div>
        <button className="btn" disabled={v >= upper} aria-label="多一題" onClick={() => onChange(v + 1)}>＋</button>
        <button className="btn" disabled={v >= upper} onClick={() => onChange(Math.min(upper, v + 5))}>+5</button>
      </div>
      {upper > 1 && <input type="range" min={1} max={upper} value={v} aria-label="題數" onChange={e => onChange(Number(e.target.value))} />}
      <div className="muted small">目前條件共有 {max} 題；下次開題庫會沿用這個題數</div>
    </div>
  )
}

const SOURCES: QuestionSource[] = ['all', 'unanswered', 'wrongBook', 'everWrong', 'starred']

export function BankView({ id }: { id: number }) {
  const l = useLib()
  const bank = l.bank(id)
  const chapters = useMemo(() => bank ? l.chapters(id) : [], [l.version, id])
  const [picked, setPicked] = useState<Set<string> | null>(null) // null = 全部
  const [source, setSource] = useState<QuestionSource>('all')
  const [count, setCountState] = useState(lib.settings.quizCount) // 0 = 全部，沿用上次
  const [customOpen, setCustomOpen] = useState(false)
  const setCount = (n: number) => { setCountState(n); lib.setSettings({ quizCount: n }) }
  const [random, setRandom] = useState(true)
  const [examOpen, setExamOpen] = useState(false)

  if (!bank) return <div className="page"><Header title="題庫" back="" /><Empty icon="🤔" title="找不到這個題庫" /></div>

  const custom = customOpen || !PRESETS.includes(count)
  const sel = picked ?? new Set(chapters.map(c => c.chapter))
  const pool = l.questionsOf(id).filter(q => sel.has(q.chapter) && sourceMatches(source, q))
  const ordered = random ? shuffled(pool) : pool
  const chosen = count > 0 ? ordered.slice(0, count) : ordered
  const total = chapters.reduce((a, c) => a + c.total, 0)
  const answered = chapters.reduce((a, c) => a + c.answered, 0)

  const toggle = (c: string) => {
    const s = new Set(sel)
    if (s.has(c)) s.delete(c); else s.add(c)
    setPicked(s)
  }

  return (
    <div className="page">
      <Header title={bank.name} back="" sub={`${total} 題 · 已作答 ${pct(total ? answered / total : 0)}`}
        actions={<button className="btn ghost sm" onClick={() => go(`bank/${id}/browse`)}>瀏覽題目</button>} />
      <div className="container two-col">
        <section>
          <div className="section-head">
            <h2 className="section-title">選擇範圍</h2>
            <div className="btn-row tight">
              <button className="link-btn" onClick={() => setPicked(null)}>全選</button>
              <button className="link-btn" onClick={() => setPicked(new Set())}>全不選</button>
            </div>
          </div>
          <div className="card list">
            {chapters.map(c => (
              <label key={c.chapter} className="row check-row">
                <input type="checkbox" checked={sel.has(c.chapter)} onChange={() => toggle(c.chapter)} />
                <div className="row-main">
                  <div className="row-title">{c.chapter}</div>
                  <div className="row-sub">{c.total} 題 · 已作答 {c.answered}{c.wrong > 0 && <> · <span className="text-wrong">錯 {c.wrong}</span></>}</div>
                  <Progress value={c.total ? c.answered / c.total : 0} />
                </div>
              </label>
            ))}
          </div>
        </section>
        <section className="sticky-col">
          <h2 className="section-title">出題設定</h2>
          <div className="card pad">
            <label className="label">題目來源</label>
            <Segmented label="題目來源" value={source} onChange={setSource} options={SOURCES.map(s => ({ value: s, label: sourceLabel[s] }))} />
            <label className="label">題數</label>
            <Segmented label="題數" value={custom ? -1 : count}
              onChange={v => { if (v === -1) { setCustomOpen(true); if (PRESETS.includes(count)) setCount(Math.max(1, Math.min(pool.length, count || pool.length))) } else { setCustomOpen(false); setCount(v) } }}
              options={[{ value: 0, label: '全部' }, { value: 10, label: '10' }, { value: 20, label: '20' }, { value: 50, label: '50' }, { value: -1, label: '自訂' }]} />
            {custom && <CountStepper value={count} max={pool.length} onChange={setCount} />}
            <Toggle label="隨機順序" checked={random} onChange={setRandom} />
            <div className="summary-line">將出 <strong>{chosen.length}</strong> 題{pool.length > chosen.length && <span className="muted">（共 {pool.length} 題符合）</span>}</div>
            <button className="btn primary block lg" disabled={!chosen.length}
              onClick={() => startQuiz({ title: bank.name, questionIds: chosen.map(q => q.id), isReview: source === 'wrongBook' })}>開始刷題</button>
            <button className="btn block" disabled={!pool.length} onClick={() => setExamOpen(true)}>模擬考…</button>
          </div>
        </section>
      </div>
      {examOpen && <ExamSetup bankId={id} bankName={bank.name} pool={pool} onClose={() => setExamOpen(false)} />}
    </div>
  )
}

function ExamSetup({ bankId, bankName, pool, onClose }: { bankId: number; bankName: string; pool: Question[]; onClose: () => void }) {
  const [count, setCount] = useState(Math.min(20, pool.length))
  const [minutes, setMinutes] = useState(Math.max(5, Math.round(Math.min(20, pool.length) * 1.5)))
  const [timed, setTimed] = useState(true)
  const [shuffle, setShuffle] = useState(lib.settings.shuffleOptions)
  return (
    <Modal onClose={onClose} label="模擬考設定">
      <h2 className="dialog-title">模擬考</h2>
      <p className="muted">全部作答完才交卷，交卷後才看到成績與解析。未作答的題目算答錯，會收進錯題本。</p>
      <label className="label" htmlFor="exam-count">題數：{count}</label>
      <input id="exam-count" type="range" min={1} max={pool.length} value={count} onChange={e => setCount(Number(e.target.value))} />
      <Toggle label="限時" checked={timed} onChange={setTimed} />
      {timed && <>
        <label className="label" htmlFor="exam-min">時間：{minutes} 分鐘</label>
        <input id="exam-min" type="range" min={1} max={180} value={minutes} onChange={e => setMinutes(Number(e.target.value))} />
      </>}
      <Toggle label="打亂選項順序" checked={shuffle} onChange={setShuffle} />
      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn primary" onClick={() => {
          onClose()
          startExam({ bankId, bankName, questionIds: shuffled(pool).slice(0, count).map(q => q.id), timeLimitSec: timed ? minutes * 60 : 0, shuffleOptions: shuffle })
        }}>開始考試</button>
      </div>
    </Modal>
  )
}

export function BrowseView({ id }: { id: number }) {
  const l = useLib()
  const bank = l.bank(id)
  const [query, setQuery] = useState('')
  if (!bank) return <div className="page"><Header title="題目" back="" /><Empty icon="🤔" title="找不到這個題庫" /></div>
  const q = query.trim().toLowerCase()
  const qs = l.questionsOf(id).filter(x => !q || x.stem.toLowerCase().includes(q) || x.chapter.toLowerCase().includes(q) || x.options.some(o => o.toLowerCase().includes(q)))
  return (
    <div className="page">
      <Header title={bank.name} back={`bank/${id}`} sub={`${qs.length} 題`} />
      <div className="container narrow">
        <input className="field" type="search" placeholder="搜尋題目、選項或章節" value={query} onChange={e => setQuery(e.target.value)} aria-label="搜尋" />
        <div className="stack">
          {qs.map((x, i) => <QuestionDisclosure key={x.id} q={x} n={i + 1} />)}
        </div>
      </div>
    </div>
  )
}

export function QuestionDisclosure({ q, n, extra }: { q: Question; n?: number; extra?: React.ReactNode }) {
  const correct = correctIndices(q)
  return (
    <details className="card qd">
      <summary>
        <div className="row-main">
          <div className="row-sub">{n !== undefined && `#${n} · `}{q.chapter} · {typeLabel[q.type]}{q.attempts > 0 && ` · 答對 ${q.correctCount}/${q.attempts}`}</div>
          <RichText className="qd-stem" text={q.stem} />
        </div>
        <button className={`icon-btn star ${q.starred ? 'on' : ''}`} aria-label={q.starred ? '取消收藏' : '收藏'} aria-pressed={q.starred}
          onClick={e => { e.preventDefault(); lib.setStarred(q.id, !q.starred) }}><Icon.star on={q.starred} /></button>
      </summary>
      <div className="qd-body">
        {q.options.length > 0 && (
          <ol className="qd-options">
            {q.options.map((o, i) => <li key={i} className={correct.has(i) ? 'is-correct' : ''}><span className="letter">{String.fromCharCode(65 + i)}</span><RichText text={o} /></li>)}
          </ol>
        )}
        {(q.type === 'FILL' || q.type === 'SHORT') && <div className="answer-box"><strong>答案：</strong><RichText text={q.answers.join(q.type === 'FILL' ? ' / ' : '\n')} /></div>}
        {q.explanation && <RichText className="explanation" text={q.explanation} />}
        {extra}
      </div>
    </details>
  )
}
