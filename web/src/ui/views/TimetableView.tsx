import { useEffect, useState, type CSSProperties } from 'react'
import { Header, Toggle, confirmDialog } from '../common'
import { Icon } from '../icons'
import { go, lib, toast, useLib } from '../store'
import { THEME_COLORS, type ThemeColor } from '../../core/models'
import {
  DEFAULT_PERIODS, NTU_FULL, MAX_PERIODS, WEEKDAY_LABELS, fmtMin, labelOf, layoutLanes, isoWeekday, lastPeriod, nextPeriod, nowMinutes, parseTime, periodRange,
  periodTimeRange, toInputTime, weekdayName, type PeriodTime, type TimetableEntry,
} from '../../core/timetable'

/** 目前分鐘數，每 30 秒更新（標示正在上的課） */
function useNow() {
  const [n, setN] = useState(() => ({ day: isoWeekday(), min: nowMinutes() }))
  useEffect(() => {
    const t = setInterval(() => setN({ day: isoWeekday(), min: nowMinutes() }), 30_000)
    return () => clearInterval(t)
  }, [])
  return n
}

const colorVars = (c: ThemeColor) => {
  const v = THEME_COLORS[c] ?? THEME_COLORS.BLUE
  return { '--c-l': v.light, '--c-d': v.dark } as CSSProperties
}

const isLive = (e: TimetableEntry, periods: PeriodTime[], now: { day: number; min: number }) => {
  const s = periods[e.period - 1]; const t = periods[lastPeriod(e) - 1] ?? s
  return !!s && e.day === now.day && now.min >= s.start && now.min < t.end
}

export function TimetableView() {
  const l = useLib()
  const { periods, timetableWeekend, timetableTeacher } = l.settings
  const now = useNow()
  const list = l.classes()
  const days = timetableWeekend || list.some(e => e.day > 5) ? 7 : 5
  const n = periods.length
  const todays = list.filter(e => e.day === now.day)
  const hidden = list.filter(e => e.period > n).length

  // 被連堂蓋住的格子不畫空堂
  const covered = new Set<string>()  // 被課佔用的格子
  for (const e of list) for (let p = e.period; p <= Math.min(lastPeriod(e), n); p++) covered.add(`${e.day}-${p}`)

  return (
    <div className="page">
      <Header title="課表" actions={<>
        <button className="icon-btn" aria-label="課表設定" onClick={() => go('timetable/settings')}><Icon.settings /></button>
        <button className="btn sm primary" onClick={() => go(`timetable/new/${now.day <= days ? now.day : 1}/1`)}><Icon.plus />新增課程</button>
      </>} />
      <div className="container">
        {list.length === 0 && <p className="muted">點格子就能加入課程；右上角可以設定每節上課時間、是否顯示週末。</p>}
        <div className="tt-grid" role="grid" aria-label="週課表"
          style={{ gridTemplateColumns: `52px repeat(${days}, minmax(0, 1fr))`, gridTemplateRows: `auto repeat(${n}, 64px)` }}>
          <div />
          {Array.from({ length: days }, (_, i) => i + 1).map(d => (
            <div key={d} className={`tt-day ${d === now.day ? 'today' : ''}`} style={{ gridColumn: d + 1, gridRow: 1 }}>
              <span>{WEEKDAY_LABELS[d - 1]}</span>
            </div>
          ))}
          {periods.map((p, i) => {
            const cur = now.min >= p.start && now.min < p.end
            return (
              <div key={'t' + i} className={`tt-time ${cur ? 'now' : ''}`} style={{ gridColumn: 1, gridRow: i + 2 }}>
                <strong>{labelOf(periods, i + 1)}</strong><span>{fmtMin(p.start)}</span><span className="end">{fmtMin(p.end)}</span>
              </div>
            )
          })}
          {Array.from({ length: days }, (_, i) => i + 1).flatMap(d => Array.from({ length: n }, (_, j) => j + 1)
            .filter(p => !covered.has(`${d}-${p}`))
            .map(p => (
              <button key={`e${d}-${p}`} className={`tt-empty ${d === now.day ? 'today' : ''}`} style={{ gridColumn: d + 1, gridRow: p + 1 }}
                aria-label={`${weekdayName(d)}第${labelOf(periods, p)}節：空堂，新增課程`} onClick={() => go(`timetable/new/${d}/${p}`)} />
            )))}
          {Array.from({ length: days }, (_, i) => i + 1).map(d => {
            const dayList = list.filter(e => e.day === d && e.period <= n)
            if (!dayList.length) return null
            const lanes = layoutLanes(dayList)
            return (
              <div key={'d' + d} className="tt-lanes" style={{ gridColumn: d + 1, gridRow: `2 / span ${n}` }}>
                {dayList.map(e => {
                  const span = Math.min(e.span, n - e.period + 1)
                  const [lane, count] = lanes.get(e.id) ?? [0, 1]
                  const live = isLive(e, periods, now)
                  return (
                    <button key={e.id} className={`tt-course ${live ? 'live' : ''} ${count > 1 ? 'narrow' : ''}`}
                      style={{
                        ...colorVars(e.color),
                        top: `calc(${e.period - 1} * (64px + var(--tt-gap)))`, height: `calc(${span} * 64px + ${span - 1} * var(--tt-gap))`,
                        left: `calc(${lane} * (100% + var(--tt-gap)) / ${count})`, width: `calc((100% - ${count - 1} * var(--tt-gap)) / ${count})`,
                      }}
                      aria-label={`${weekdayName(e.day)}${periodRange(e, periods).replace(/ /g, '')}：${e.title}${e.room ? '，' + e.room : ''}${timetableTeacher && e.teacher ? '，' + e.teacher : ''}${live ? '，上課中' : ''}`}
                      onClick={() => go(`timetable/edit/${e.id}`)}>
                      <span className="tt-title" style={{ WebkitLineClamp: span > 1 ? 4 : 2 }}>{e.title}</span>
                      {e.room && <span className="tt-room">{e.room}</span>}
                      {timetableTeacher && e.teacher && <span className="tt-room">{e.teacher}</span>}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
        {hidden > 0 && <p className="bad-text small">有 {hidden} 堂課排在第 {labelOf(periods, n)} 節之後，請到課表設定增加節數才會顯示。</p>}

        <h2 className="section-title">今天（{weekdayName(now.day)}）的課</h2>
        {todays.length === 0 ? <p className="muted">今天沒有課</p> : (
          <div className="card list">
            {todays.map(e => {
              const live = isLive(e, periods, now)
              return (
                <button key={e.id} className="row row-btn" onClick={() => go(`timetable/edit/${e.id}`)}>
                  <span className="tt-bar" style={colorVars(e.color)} />
                  <div className="row-main">
                    <div className="row-title">{e.title}</div>
                    <div className="row-sub">{[periodRange(e, periods), periodTimeRange(e, periods), e.room, timetableTeacher ? e.teacher : ''].filter(Boolean).join(' · ')}</div>
                  </div>
                  {live && <span className="chip">上課中</span>}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function Stepper({ label, value, minus, plus, canMinus, canPlus, onMinus, onPlus }: {
  label: string; value: string; minus: string; plus: string; canMinus: boolean; canPlus: boolean; onMinus: () => void; onPlus: () => void
}) {
  return (
    <div className="stepper tt-stepper">
      <span className="tt-step-label">{label}</span>
      <button className="btn" disabled={!canMinus} aria-label={minus} onClick={onMinus}>−</button>
      <div className="stepper-value" aria-live="polite">{value}</div>
      <button className="btn" disabled={!canPlus} aria-label={plus} onClick={onPlus}>＋</button>
    </div>
  )
}

/** 新增（id = null）或編輯課程 */
export function TimetableEditView({ id, day: initDay, period: initPeriod }: { id: number | null; day: number; period: number }) {
  const l = useLib()
  const periods = l.settings.periods
  const n = periods.length
  const orig = id != null ? l.classById(id) : undefined
  const [f, setF] = useState(() => ({
    title: orig?.title ?? '', room: orig?.room ?? '', teacher: orig?.teacher ?? '', note: orig?.note ?? '',
    day: orig?.day ?? Math.min(7, Math.max(1, initDay || 1)), period: orig?.period ?? Math.min(Math.max(1, initPeriod || 1), n),
    span: orig?.span ?? 1, color: (orig?.color ?? 'BLUE') as ThemeColor,
  }))
  const set = (p: Partial<typeof f>) => setF(v => ({ ...v, ...p }))
  if (id != null && !orig) return <div className="page"><Header title="找不到課程" back="timetable" /></div>

  const sameTime = l.sameTime({ id: id ?? 0, day: f.day, period: f.period, span: f.span })
  const time = periodTimeRange(f, periods)

  const save = () => {
    const title = f.title.trim()
    if (!title) { toast('請輸入課程名稱'); return }
    lib.saveClass({ ...f, title, room: f.room.trim(), teacher: f.teacher.trim(), note: f.note.trim(), id: id ?? 0 })
    toast('已儲存'); go('timetable')
  }
  const del = async () => {
    if (!orig || !await confirmDialog('刪除課程？', `「${orig.title}」（${weekdayName(orig.day)}第 ${labelOf(periods, orig.period)} 節）將從課表刪除。`, { confirm: '刪除', danger: true })) return
    lib.deleteClass(orig.id); go('timetable')
  }

  return (
    <div className="page">
      <Header title={id == null ? '新增課程' : '編輯課程'} back="timetable"
        actions={<button className="btn sm primary" onClick={save}>儲存</button>} />
      <div className="container narrow">
        <div className="card pad">
          <label className="label" htmlFor="tt-title">課程名稱</label>
          <input id="tt-title" className="field lg" value={f.title} onChange={e => set({ title: e.target.value })} placeholder="例如：生物、微積分" autoFocus={id == null} />
          <div className="tt-two">
            <div><label className="label" htmlFor="tt-room">教室</label>
              <input id="tt-room" className="field" value={f.room} onChange={e => set({ room: e.target.value })} /></div>
            <div><label className="label" htmlFor="tt-teacher">老師</label>
              <input id="tt-teacher" className="field" value={f.teacher} onChange={e => set({ teacher: e.target.value })} /></div>
          </div>
          <label className="label">星期</label>
          <div className="segmented" role="radiogroup" aria-label="星期">
            {WEEKDAY_LABELS.map((w, i) => (
              <button key={w} role="radio" aria-checked={f.day === i + 1} aria-label={weekdayName(i + 1)}
                className={f.day === i + 1 ? 'on' : ''} onClick={() => set({ day: i + 1 })}>{w}</button>
            ))}
          </div>
          <Stepper label="節次" value={`第 ${labelOf(periods, f.period)} 節`} minus="上一節" plus="下一節" canMinus={f.period > 1} canPlus={f.period < n}
            onMinus={() => set({ period: f.period - 1 })} onPlus={() => set({ period: f.period + 1, span: Math.min(f.span, n - f.period) })} />
          <Stepper label="連堂" value={`${f.span} 節`} minus="少一節" plus="多一節" canMinus={f.span > 1} canPlus={lastPeriod(f) < n}
            onMinus={() => set({ span: f.span - 1 })} onPlus={() => set({ span: f.span + 1 })} />
          {time && <p className="muted">{weekdayName(f.day)} {periodRange(f, periods)} · {time}</p>}
          {sameTime.length > 0 && <p className="info-text" role="status">和{sameTime.map(c => `「${c.title}」`).join('、')}同時段，課表上會並排顯示</p>}
          <label className="label">顏色</label>
          <div className="swatches" role="radiogroup" aria-label="課程顏色">
            {(Object.keys(THEME_COLORS) as ThemeColor[]).map(k => (
              <button key={k} className="swatch" role="radio" aria-checked={f.color === k} aria-label={`課程顏色：${THEME_COLORS[k].label}`}
                onClick={() => set({ color: k })}>
                <span className="dot-lg tt-dot" style={colorVars(k)}>{f.color === k && <Icon.check />}</span>
              </button>
            ))}
          </div>
          <label className="label" htmlFor="tt-note">備註（選填）</label>
          <textarea id="tt-note" className="field" rows={2} value={f.note} onChange={e => set({ note: e.target.value })} />
        </div>
        {orig && <div className="btn-col"><button className="btn ghost" style={{ color: 'var(--bad)' }} onClick={del}>刪除這堂課</button></div>}
      </div>
    </div>
  )
}

export function TimetableSettingsView() {
  const l = useLib()
  const { periods, timetableWeekend, timetableTeacher } = l.settings
  const setP = (p: PeriodTime[]) => lib.setSettings({ periods: p.slice(0, MAX_PERIODS) })
  const change = (i: number, start: boolean, v: string) => {
    if (!v) return
    const m = parseTime(v)
    const old = periods[i]
    const np = start ? { ...old, start: m, end: old.end > m ? old.end : Math.min(m + 50, 1439) } : { ...old, end: m }
    if (np.end <= np.start) { toast('結束時間要晚於開始時間'); return }
    setP(periods.map((p, j) => j === i ? np : p))
  }
  return (
    <div className="page">
      <Header title="課表設定" back="timetable" />
      <div className="container narrow">
        <div className="card pad">
          <Toggle label="顯示星期六、日" hint="週末有課時會自動顯示" checked={timetableWeekend} onChange={v => lib.setSettings({ timetableWeekend: v })} />
          <Toggle label="顯示老師名稱" hint="在課表格子和今天的課裡顯示老師" checked={timetableTeacher} onChange={v => lib.setSettings({ timetableTeacher: v })} />
        </div>
        <h2 className="section-title">每節上課時間（共 {periods.length} 節）</h2>
        <div className="card list">
          {periods.map((p, i) => (
            <div key={i} className="row">
              <div className="row-main row-title">第 {labelOf(periods, i + 1)} 節</div>
              <input type="time" className="field tt-time-input" aria-label={`第${labelOf(periods, i + 1)}節開始時間`} value={toInputTime(p.start)} onChange={e => change(i, true, e.target.value)} />
              <span>–</span>
              <input type="time" className="field tt-time-input" aria-label={`第${labelOf(periods, i + 1)}節結束時間`} value={toInputTime(p.end)} onChange={e => change(i, false, e.target.value)} />
            </div>
          ))}
        </div>
        <div className="btn-row">
          <button className="btn" disabled={periods.length >= MAX_PERIODS} onClick={() => setP([...periods, nextPeriod(periods)])}>新增一節</button>
          <button className="btn" disabled={periods.length <= 1} onClick={() => setP(periods.slice(0, -1))}>刪除最後一節</button>
        </div>
        <h2 className="section-title">套用預設節次</h2>
        <p className="muted small">換節次時，已排的課會依節次名稱（例如第 3 節、第 A 節）對到新的位置</p>
        <div className="btn-col">
          <button className="btn" onClick={() => lib.applyPeriods(DEFAULT_PERIODS.map(p => ({ ...p })))}>台大第 1–10 節（8:10–18:20，預設）</button>
          <button className="btn" onClick={() => lib.applyPeriods(NTU_FULL.map(p => ({ ...p })))}>台大完整節次（0–10、A–D 節，7:10–22:00）</button>
        </div>
      </div>
    </div>
  )
}
