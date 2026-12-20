import { useState } from 'react'
import { Header, Empty, ActionMenu, Modal, confirmDialog, promptDialog, relTime, Progress } from '../common'
import { go, lib, useLib, copyText, toast } from '../store'
import { lessonPrompt, samplePrompt } from '../../core/prompts'
import { completedCount, type Note, type Folder } from '../../core/models'
import { Icon } from '../icons'

type Sel = { notes: Set<number>; folders: Set<number> }

export function NotesView({ folderId }: { folderId: number | null }) {
  const l = useLib()
  const folder = folderId !== null ? l.folder(folderId) : undefined
  const cur = folder ? folderId : null
  const path = l.folderPath(cur)
  const folders = l.subfolders(cur)
  const notes = l.notesIn(cur)
  const [sel, setSel] = useState<Sel | null>(null)
  const [addMenu, setAddMenu] = useState(false)
  const [itemMenu, setItemMenu] = useState<{ note?: Note; folder?: Folder } | null>(null)
  const [moving, setMoving] = useState<Sel | null>(null)

  const parent = path.length > 1 ? `notes/${path[path.length - 2].id}` : 'notes'
  const count = (f: Folder) => l.subfolders(f.id).length + l.notesIn(f.id).length

  const newFolder = async () => {
    const n = await promptDialog('新增資料夾', '', { placeholder: '例如：期中考、Ch4' })
    if (n) lib.createFolder(n, cur)
  }
  const sample = () => {
    const id = lib.createNote('資料結構入門（範例課程）', samplePrompt, cur)
    go(`note/${id}`)
  }
  const toggleSel = (kind: 'notes' | 'folders', id: number) => {
    if (!sel) return
    const s = { notes: new Set(sel.notes), folders: new Set(sel.folders) }
    if (s[kind].has(id)) s[kind].delete(id); else s[kind].add(id)
    setSel(s)
  }
  const bulkDelete = async (s: Sel) => {
    const n = s.notes.size + s.folders.size
    if (!n) return
    if (await confirmDialog(`刪除 ${n} 個項目？`, s.folders.size ? '資料夾裡的筆記與子資料夾會一起刪除，無法復原。' : '無法復原。', { confirm: '刪除', danger: true })) {
      lib.deleteFolders(s.folders); lib.deleteNotes(s.notes); setSel(null); toast('已刪除')
    }
  }
  const selCount = sel ? sel.notes.size + sel.folders.size : 0

  return (
    <div className="page">
      <Header title={folder ? folder.name : '筆記'} back={folder ? parent : undefined}
        sub={path.length > 1 ? path.map(p => p.name).join(' / ') : undefined}
        actions={sel ? <button className="btn sm" onClick={() => setSel(null)}>完成</button> : <>
          {(folders.length + notes.length) > 0 && <button className="btn ghost sm" onClick={() => setSel({ notes: new Set(), folders: new Set() })}>選取</button>}
          <button className="btn primary sm" onClick={() => setAddMenu(true)}><Icon.plus />新增</button>
        </>} />
      <div className="container narrow">
        {folders.length + notes.length === 0 ? (
          folder ? <Empty icon="📂" title="這個資料夾是空的" /> : (
            <Empty icon="📖" title="把講義變成一節一節的課程">
              <p className="muted">複製「整理筆記」提示詞給 AI，連同講義送出，把產生的 Markdown 貼成新筆記。每個小節一頁，讀完可以直接做本節小測驗。</p>
              <div className="btn-col">
                <button className="btn primary" onClick={() => copyText(lessonPrompt, '已複製筆記提示詞')}>複製筆記提示詞</button>
                <button className="btn" onClick={() => go(`note-new/${cur ?? ''}`)}>貼上新筆記</button>
                <button className="btn ghost" onClick={sample}>打開範例課程</button>
              </div>
            </Empty>
          )
        ) : (
          <div className="card list">
            {folders.map(f => (
              <div key={`f${f.id}`} className={`row item-row ${sel?.folders.has(f.id) ? 'selected' : ''}`}>
                {sel && <input type="checkbox" aria-label={`選取 ${f.name}`} checked={sel.folders.has(f.id)} onChange={() => toggleSel('folders', f.id)} />}
                <button className="row-btn" onClick={() => sel ? toggleSel('folders', f.id) : go(`notes/${f.id}`)}>
                  <span className="row-icon folder"><Icon.folder /></span>
                  <div className="row-main"><div className="row-title">{f.name}</div><div className="row-sub">{count(f)} 個項目</div></div>
                </button>
                {!sel && <button className="icon-btn" aria-label={`${f.name} 的選單`} onClick={() => setItemMenu({ folder: f })}><Icon.more /></button>}
              </div>
            ))}
            {notes.map(n => {
              const done = completedCount(n)
              return (
                <div key={`n${n.id}`} className={`row item-row ${sel?.notes.has(n.id) ? 'selected' : ''}`}>
                  {sel && <input type="checkbox" aria-label={`選取 ${n.title}`} checked={sel.notes.has(n.id)} onChange={() => toggleSel('notes', n.id)} />}
                  <button className="row-btn" onClick={() => sel ? toggleSel('notes', n.id) : go(`note/${n.id}`)}>
                    <span className="row-icon"><Icon.doc /></span>
                    <div className="row-main">
                      <div className="row-title">{n.title}</div>
                      <div className="row-sub">
                        {n.pageCount > 1 && <>{done === n.pageCount ? '✓ 已讀完' : `${done} / ${n.pageCount} 節`} · </>}
                        {n.quizBankId !== null && '含小測驗 · '}
                        {relTime(n.updatedAt)}
                      </div>
                      {n.pageCount > 1 && <Progress value={done / n.pageCount} />}
                    </div>
                  </button>
                  {!sel && <button className="icon-btn" aria-label={`${n.title} 的選單`} onClick={() => setItemMenu({ note: n })}><Icon.more /></button>}
                </div>
              )
            })}
          </div>
        )}
        {!sel && (folders.length + notes.length) > 0 && (
          <div className="footer-actions"><button className="btn ghost" onClick={() => copyText(lessonPrompt, '已複製筆記提示詞')}>複製筆記提示詞</button></div>
        )}
      </div>

      {sel && (
        <div className="action-bar">
          <div className="action-inner two">
            <button className="btn lg" disabled={!selCount} onClick={() => setMoving(sel)}>移動 {selCount || ''}</button>
            <button className="btn danger lg" disabled={!selCount} onClick={() => bulkDelete(sel)}>刪除 {selCount || ''}</button>
          </div>
        </div>
      )}

      {addMenu && <ActionMenu title="新增" onClose={() => setAddMenu(false)} items={[
        { label: '新筆記（貼上 Markdown）', icon: '📝', onClick: () => go(`note-new/${cur ?? ''}`) },
        { label: '新資料夾', icon: '📁', onClick: newFolder },
        { label: '範例課程', icon: '✨', onClick: sample },
        { label: '複製筆記提示詞', icon: '📋', onClick: () => copyText(lessonPrompt, '已複製筆記提示詞') },
      ]} />}

      {itemMenu?.note && (() => { const n = itemMenu.note; return (
        <ActionMenu title={n.title} onClose={() => setItemMenu(null)} items={[
          { label: '編輯', onClick: () => go(`note/${n.id}/edit`) },
          { label: '重新命名', onClick: async () => { const t = await promptDialog('重新命名', n.title); if (t) lib.updateNote(n.id, t, n.content) } },
          { label: '移動到…', onClick: () => setMoving({ notes: new Set([n.id]), folders: new Set() }) },
          { label: '刪除', danger: true, onClick: () => bulkDelete({ notes: new Set([n.id]), folders: new Set() }) },
        ]} />) })()}
      {itemMenu?.folder && (() => { const f = itemMenu.folder; return (
        <ActionMenu title={f.name} onClose={() => setItemMenu(null)} items={[
          { label: '重新命名', onClick: async () => { const t = await promptDialog('重新命名', f.name); if (t) lib.renameFolder(f.id, t) } },
          { label: '移動到…', onClick: () => setMoving({ notes: new Set(), folders: new Set([f.id]) }) },
          { label: '刪除', danger: true, onClick: () => bulkDelete({ notes: new Set(), folders: new Set([f.id]) }) },
        ]} />) })()}

      {moving && <MoveSheet sel={moving} onClose={() => setMoving(null)} onDone={() => { setMoving(null); setSel(null) }} />}
    </div>
  )
}

function MoveSheet({ sel, onClose, onDone }: { sel: Sel; onClose: () => void; onDone: () => void }) {
  const l = useLib()
  // 不能移到自己或自己的子資料夾
  const blocked = (f: Folder) => l.folderPath(f.id).some(p => sel.folders.has(p.id))
  const tree = (parent: number | null, depth: number): React.ReactNode[] =>
    l.subfolders(parent).flatMap(f => [
      <button key={f.id} className="menu-item" disabled={blocked(f)} style={{ paddingLeft: `${1 + depth * 1.25}rem` }}
        onClick={() => { lib.move(sel.notes, sel.folders, f.id); toast(`已移到「${f.name}」`); onDone() }}>
        <span className="menu-icon"><Icon.folder /></span>{f.name}
      </button>,
      ...tree(f.id, depth + 1),
    ])
  return (
    <Modal onClose={onClose} label="移動到">
      <h2 className="dialog-title">移動到</h2>
      <div className="menu-list scroll">
        <button className="menu-item" onClick={() => { lib.move(sel.notes, sel.folders, null); toast('已移到最上層'); onDone() }}>
          <span className="menu-icon"><Icon.notes /></span>筆記（最上層）
        </button>
        {tree(null, 1)}
      </div>
      <div className="dialog-actions">
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn" onClick={async () => {
          const n = await promptDialog('新增資料夾', '')
          if (n) { const id = lib.createFolder(n, null); lib.move(sel.notes, sel.folders, id); toast(`已移到「${n}」`); onDone() }
        }}>新資料夾…</button>
      </div>
    </Modal>
  )
}
