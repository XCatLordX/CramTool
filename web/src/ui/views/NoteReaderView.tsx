import { useEffect, useMemo, useRef, useState } from 'react'
import { Header, Empty, Modal, ActionMenu, useSwipe, Segmented, confirmDialog } from '../common'
import { go, lib, useLib, startQuiz, useWide, toast } from '../store'
import { parseMarkdown, outline } from '../../core/markdown'
import { paginate, type LessonPage } from '../../core/lesson'
import { Block } from '../markdown'
import { Icon } from '../icons'
import type { Note } from '../../core/models'

const FONT_STEPS = [0.85, 1, 1.15, 1.3, 1.5]

export function NoteReaderView({ id }: { id: number }) {
  const l = useLib()
  const note = l.note(id)
  if (!note) return <div className="page"><Header title="筆記" back="notes" /><Empty icon="🤔" title="找不到這篇筆記" /></div>
  return <Reader note={note} />
}

function Reader({ note }: { note: Note }) {
  const l = useLib()
  const wide = useWide()
  const blocks = useMemo(() => parseMarkdown(note.content), [note.content])
  const pages = useMemo(() => paginate(blocks), [blocks])
  const paged = note.viewMode === 2 || (note.viewMode === 0 && pages.length > 1)
  const page = Math.min(Math.max(0, note.lessonPage), pages.length - 1)
  const [toc, setToc] = useState(false)
  const [menu, setMenu] = useState(false)
  const [focus, setFocus] = useState(false)
  const [fontOpen, setFontOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const done = new Set(note.completed)
  const backTo = `notes/${note.folderId ?? ''}`
  const sideToc = wide && window.innerWidth >= 1000 && paged && !focus

  useEffect(() => { lib.updateReading(note.id, { lastOpenedAt: Date.now(), pageCount: pages.length }) }, [note.id, pages.length])
  useEffect(() => { window.scrollTo(0, 0); scrollRef.current?.scrollTo(0, 0) }, [page])

  const goPage = (i: number) => { if (i >= 0 && i < pages.length) lib.updateReading(note.id, { lessonPage: i }) }
  const nextPage = () => {
    lib.setSectionCompleted(note.id, pages[page].title, true)
    if (page < pages.length - 1) goPage(page + 1)
    else toast('🎉 整份筆記都讀完了！')
  }
  const swipe = useSwipe(() => paged && goPage(page + 1), () => paged && goPage(page - 1))

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || !paged) return
      if (e.key === 'ArrowRight') goPage(page + 1)
      else if (e.key === 'ArrowLeft') goPage(page - 1)
      else if (e.key === 'Escape' && focus) setFocus(false)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [page, paged, focus])

  const toggleFocus = async () => {
    const next = !focus
    setFocus(next)
    try {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
      if (next && !document.fullscreenElement) await (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.())
      else if (!next && document.fullscreenElement) await document.exitFullscreen()
    } catch { /* iPhone／部分 iPad 不支援，仍可用專注模式 */ }
  }

  const quizCard = (section: string) => (raw: string) => {
    void raw
    const ids = l.quizQuestionIds(note.id, section)
    if (!ids.length) return <div className="callout warn">這個小測驗的格式有誤，請到「編輯」檢查 ```quiz 區塊。</div>
    const qs = l.questions(ids)
    const answered = qs.filter(q => q.attempts > 0).length
    return (
      <div className="quiz-card">
        <div>
          <div className="quiz-card-title">✏️ 本節小測驗</div>
          <div className="muted">{ids.length} 題{answered > 0 && ` · 已作答 ${answered}`}</div>
        </div>
        <button className="btn primary" onClick={() => startQuiz({ title: section, questionIds: ids, lessonNoteId: note.id, lessonSection: section })}>開始測驗</button>
      </div>
    )
  }

  const tocList = (
    <nav className="toc" aria-label="目錄">
      {paged ? pages.map((p, i) => (
        <button key={i} className={`toc-item d${p.depth} ${i === page ? 'on' : ''}`} onClick={() => { goPage(i); setToc(false) }}>
          <span className="toc-check" aria-label={done.has(p.title) ? '已完成' : undefined}>{done.has(p.title) ? '✓' : ''}</span>
          <span>{p.title}</span>
        </button>
      )) : outline(blocks).map((o, i) => (
        <button key={i} className={`toc-item d${Math.min(o.level - 1, 2)}`} onClick={() => {
          setToc(false); document.getElementById(`b${o.blockIndex}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}><span className="toc-check" /><span>{o.title}</span></button>
      ))}
    </nav>
  )

  const cur: LessonPage = pages[page]
  const doneCount = pages.filter(p => done.has(p.title)).length

  return (
    <div className={`page reader ${focus ? 'focus' : ''}`} style={{ ['--reader-scale' as string]: String(l.settings.fontScale) }}>
      {!focus && (
        <Header title={note.title} back={backTo}
          sub={paged ? `${doneCount} / ${pages.length} 節完成` : undefined}
          actions={<>
            {!sideToc && <button className="icon-btn" aria-label="目錄" onClick={() => setToc(true)}><Icon.list /></button>}
            <button className="icon-btn" aria-label="字體大小" onClick={() => setFontOpen(true)}><Icon.textSize /></button>
            <button className="icon-btn" aria-label="專注模式" onClick={toggleFocus}><Icon.expand /></button>
            <button className="icon-btn" aria-label="更多" onClick={() => setMenu(true)}><Icon.more /></button>
          </>} />
      )}
      {focus && <button className="focus-exit" aria-label="離開專注模式" onClick={toggleFocus}><Icon.shrink /></button>}
      <div className={`reader-body ${sideToc ? 'with-toc' : ''}`}>
        {sideToc && <aside className="toc-side">{tocList}</aside>}
        <div className="reader-main" ref={scrollRef} {...swipe}>
          <article className="md">
            {paged ? (
              <>
                {cur.chapter && <div className="page-chapter">{cur.chapter}</div>}
                {cur.blocks.map((b, i) => <Block key={`${page}-${i}`} b={b} quiz={quizCard(cur.title)} />)}
              </>
            ) : (
              pages.map(p => p.blocks.map((b, i) => <Block key={`${p.title}-${i}`} b={b} id={`b${blocks.indexOf(b)}`} quiz={quizCard(p.title)} />))
            )}
          </article>
          {paged && (
            <div className="page-end">
              {page < pages.length - 1
                ? <button className="btn primary lg" onClick={nextPage}>{done.has(cur.title) ? '下一節' : '完成本節，下一節'} ›</button>
                : <button className="btn primary lg" onClick={nextPage} disabled={done.has(cur.title)}>{done.has(cur.title) ? '✓ 已讀完' : '完成最後一節'}</button>}
            </div>
          )}
        </div>
      </div>
      {paged && (
        <div className="pager">
          <button className="btn ghost" disabled={page === 0} onClick={() => goPage(page - 1)} aria-label="上一頁">‹ 上一節</button>
          <button className="pager-ind" onClick={() => setToc(true)} aria-label="開啟目錄">
            <span>{page + 1} / {pages.length}</span>
            <span className="dots" aria-hidden>{pages.length <= 16 && pages.map((p, i) => <i key={i} className={`${i === page ? 'on' : ''} ${done.has(p.title) ? 'done' : ''}`} />)}</span>
          </button>
          <button className="btn ghost" disabled={page === pages.length - 1} onClick={() => goPage(page + 1)} aria-label="下一頁">下一節 ›</button>
        </div>
      )}

      {toc && <Modal onClose={() => setToc(false)} label="目錄"><h2 className="dialog-title">目錄</h2><div className="scroll">{tocList}</div></Modal>}
      {fontOpen && (
        <Modal onClose={() => setFontOpen(false)} label="字體大小">
          <h2 className="dialog-title">閱讀設定</h2>
          <label className="label">字體大小</label>
          <Segmented label="字體大小" value={FONT_STEPS.reduce((a, b) => Math.abs(b - l.settings.fontScale) < Math.abs(a - l.settings.fontScale) ? b : a)}
            onChange={v => lib.setSettings({ fontScale: v })}
            options={FONT_STEPS.map((v, i) => ({ value: v, label: ['小', '標準', '大', '特大', '超大'][i] }))} />
          <label className="label">閱讀方式</label>
          <Segmented label="閱讀方式" value={note.viewMode} onChange={v => lib.updateReading(note.id, { viewMode: v })}
            options={[{ value: 0, label: '自動' }, { value: 2, label: '一節一頁' }, { value: 1, label: '整篇捲動' }]} />
          <button className="btn block" onClick={() => setFontOpen(false)}>完成</button>
        </Modal>
      )}
      {menu && <ActionMenu title={note.title} onClose={() => setMenu(false)} items={[
        { label: '編輯', onClick: () => go(`note/${note.id}/edit`) },
        ...(note.quizBankId !== null ? [{ label: '練習全部小測驗', onClick: () => startQuiz({ title: `📖 ${note.title}`, questionIds: lib.questionsOf(note.quizBankId!).map(q => q.id) }) }] : []),
        ...(paged ? [{ label: '重設閱讀進度', onClick: async () => {
          if (await confirmDialog('重設閱讀進度？', '所有小節會變回未完成。')) { lib.updateReading(note.id, { completed: [], lessonPage: 0 }) }
        } }] : []),
      ]} />}
    </div>
  )
}
