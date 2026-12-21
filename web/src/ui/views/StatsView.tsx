import { useMemo, useState } from 'react'
import { Header, Empty, pct, formatDate } from '../common'
import { go, useLib } from '../store'
import { lastDays, streak, weakChapters, niceMax, accuracy, formatClock, dayKey, type DayBar } from '../../core/stats'
import { examScore } from '../../core/models'

export function StatsView() {
  const l = useLib()
  const today = new Date()
  const bars = useMemo(() => lastDays(l.logs, today, 14), [l.version])
  const st = useMemo(() => streak(l.activeDays, today), [l.version])
  const weak = useMemo(() => weakChapters(l.chapterStats), [l.version])
  const todayBar = bars[bars.length - 1]
  const totalAttempts = l.logs.length
  const totalCorrect = l.logs.filter(x => x.correct).length
  const lp = l.lessonProgress
  const exams = [...l.exams].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 10)

  if (totalAttempts === 0 && l.exams.length === 0 && lp.total === 0) {
    return (
      <div className="page"><Header title="統計" />
        <div className="container narrow"><Empty icon="📈" title="還沒有學習紀錄"><p className="muted">開始刷題或閱讀筆記後，這裡會顯示每日作答量、連續學習天數和需要加強的章節。</p><button className="btn" onClick={() => go('')}>去刷題</button></Empty></div>
      </div>
    )
  }

  return (
    <div className="page">
      <Header title="統計" />
      <div className="container">
        <div className="tiles">
          <Tile label="今天作答" value={String(todayBar.total)} sub={todayBar.total ? `正確率 ${pct(todayBar.correct / todayBar.total)}` : '今天還沒刷題'} />
          <Tile label="連續學習" value={`${st.current} 天`} sub={`最長 ${st.best} 天`} />
          <Tile label="總作答" value={String(totalAttempts)} sub={totalAttempts ? `正確率 ${pct(totalCorrect / totalAttempts)}` : '—'} />
          <Tile label="錯題本" value={String(l.wrongCount)} sub="待複習" />
          {lp.total > 0 && <Tile label="筆記進度" value={`${lp.done} / ${lp.total}`} sub="小節完成" />}
        </div>

        <section className="card pad">
          <h2 className="card-title">最近 14 天</h2>
          <BarChart bars={bars} />
        </section>

        <div className="two-col even">
          {weak.length > 0 && (
            <section>
              <h2 className="section-title">需要加強的章節</h2>
              <div className="card list">
                {weak.map(w => (
                  <button key={`${w.bankId}-${w.chapter}`} className="row row-btn" onClick={() => go(`bank/${w.bankId}`)}>
                    <div className="row-main">
                      <div className="row-title">{w.chapter}</div>
                      <div className="row-sub">{w.bankName} · 作答 {w.attempts} 次</div>
                    </div>
                    <span className="stat-num text-wrong">{pct(accuracy(w))}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="section-title">各題庫</h2>
            <div className="card list">
              {l.bankStats.map(b => (
                <button key={b.bankId} className="row row-btn" onClick={() => go(`bank/${b.bankId}`)}>
                  <div className="row-main">
                    <div className="row-title">{b.name}</div>
                    <div className="row-sub">已作答 {b.answered}/{b.total} 題 · 錯題 {b.wrong}</div>
                  </div>
                  <span className="stat-num">{b.attempts ? pct(accuracy(b)) : '—'}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        {exams.length > 0 && (
          <section>
            <h2 className="section-title">模擬考紀錄</h2>
            <div className="card list">
              {exams.map(e => (
                <div key={e.id} className="row">
                  <div className="row-main">
                    <div className="row-title">{e.bankName}</div>
                    <div className="row-sub">{formatDate(e.finishedAt)} · {e.correct}/{e.total} 題 · 用時 {formatClock(e.durationSec)}</div>
                  </div>
                  <span className="stat-num">{examScore(e)} 分</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return <div className="tile"><div className="tile-label">{label}</div><div className="tile-value">{value}</div><div className="tile-sub">{sub}</div></div>
}

/** 每日作答量長條圖：答對（實心）＋答錯（淺色）堆疊 */
function BarChart({ bars }: { bars: DayBar[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(...bars.map(b => b.total)))
  const W = 640, H = 200, padL = 32, padB = 26, padT = 10
  const cw = (W - padL) / bars.length
  const bw = Math.min(28, cw * 0.62)
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max)
  const todayKey = dayKey(new Date())
  const h = hover !== null ? bars[hover] : null
  return (
    <div className="chart">
      <div className="chart-legend"><span className="sw solid" />答對 <span className="sw light" />答錯
        <span className="chart-readout" aria-live="polite">{h ? `${h.day.slice(5).replace('-', '/')}：${h.total} 題，答對 ${h.correct}` : ''}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="最近 14 天每日作答題數" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map(t => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(max * t)} y2={y(max * t)} className="grid" />
            <text x={padL - 6} y={y(max * t) + 4} className="axis" textAnchor="end">{Math.round(max * t)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = padL + i * cw + (cw - bw) / 2
          const wrong = b.total - b.correct
          const [, m, d] = b.day.split('-').map(Number)
          return (
            <g key={b.day} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={padL + i * cw} y={padT} width={cw} height={H - padT - padB} fill="transparent" />
              {b.correct > 0 && <rect x={x} y={y(b.correct)} width={bw} height={y(0) - y(b.correct)} rx={3} className="bar" />}
              {wrong > 0 && <rect x={x} y={y(b.total)} width={bw} height={y(b.correct) - y(b.total) - (b.correct ? 2 : 0)} rx={3} className="bar light" />}
              {(i % 2 === bars.length % 2 || b.day === todayKey) && (
                <text x={x + bw / 2} y={H - 8} className={`axis ${b.day === todayKey ? 'today' : ''}`} textAnchor="middle">{b.day === todayKey ? '今天' : `${m}/${d}`}</text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
