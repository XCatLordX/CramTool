import { useState } from 'react'
import { Header, Empty, Progress, ActionMenu, confirmDialog, promptDialog } from '../common'
import { go, lib, useLib, loadSampleBank, copyText, startQuiz, toast } from '../store'
import { questionBankPrompt } from '../../core/prompts'
import { Icon } from '../icons'
import type { BankSummary } from '../../core/library'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

function InstallHint() {
  const key = 'install-hint-dismissed'
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  if (hidden || isStandalone() || !isIos()) return null
  return (
    <div className="callout">
      <div>
        <strong>把 CramTool 加到主畫面</strong>
        <div className="muted">點 Safari 的「分享」<span aria-hidden> ⬆︎ </span>→「加入主畫面」，之後就像 App 一樣全螢幕開啟，離線也能用。</div>
      </div>
      <button className="icon-btn" aria-label="不再顯示" onClick={() => { setHidden(true); try { localStorage.setItem(key, '1') } catch { /* 私密瀏覽 */ } }}>✕</button>
    </div>
  )
}

export function HomeView() {
  const l = useLib()
  const banks = l.bankSummaries
  const [menu, setMenu] = useState<BankSummary | null>(null)
  const wrong = l.wrongCount

  return (
    <div className="page">
      <Header title="刷題" actions={<button className="btn primary sm" onClick={() => go('import')}><Icon.plus />匯入題庫</button>} />
      <div className="container">
        <InstallHint />
        {wrong > 0 && (
          <button className="card review-card" onClick={() => startQuiz({ title: '錯題複習', questionIds: l.wrongQuestions.map(q => q.id), isReview: true })}>
            <div className="review-num">{wrong}</div>
            <div className="row-main">
              <div className="row-title">錯題複習</div>
              <div className="row-sub">連續答對 {l.settings.masteryThreshold} 次就會自動移出錯題本</div>
            </div>
            <span className="chev" aria-hidden>›</span>
          </button>
        )}
        {banks.length === 0 ? (
          <Empty icon="📚" title="還沒有題庫">
            <p className="muted">複製出題提示詞給 ChatGPT、Claude 或 Gemini，連同講義一起送出，再把產生的 JSON 貼回來就能開始刷題。</p>
            <div className="btn-col">
              <button className="btn primary" onClick={() => copyText(questionBankPrompt, '已複製出題提示詞')}>複製出題提示詞</button>
              <button className="btn" onClick={() => go('import')}>貼上題庫 JSON</button>
              <button className="btn ghost" onClick={() => { const id = loadSampleBank(); go(`bank/${id}`) }}>先用範例題庫試試</button>
            </div>
          </Empty>
        ) : (
          <>
            <h2 className="section-title">我的題庫</h2>
            <div className="grid-cards">
              {banks.map(b => (
                <div key={b.bank.id} className="card bank-card">
                  <button className="bank-main" onClick={() => go(`bank/${b.bank.id}`)}>
                    <div className="bank-name">{b.bank.name}</div>
                    <div className="row-sub">{b.total} 題 · 已作答 {b.answered}{b.wrong > 0 && <> · <span className="text-wrong">錯題 {b.wrong}</span></>}</div>
                    <Progress value={b.total ? b.answered / b.total : 0} label="作答進度" />
                  </button>
                  <button className="icon-btn" aria-label={`${b.bank.name} 的選單`} onClick={() => setMenu(b)}><Icon.more /></button>
                </div>
              ))}
            </div>
            <div className="footer-actions">
              <button className="btn ghost" onClick={() => copyText(questionBankPrompt, '已複製出題提示詞')}>複製出題提示詞</button>
            </div>
          </>
        )}
      </div>
      {menu && (
        <ActionMenu title={menu.bank.name} onClose={() => setMenu(null)} items={[
          { label: '開始刷題', onClick: () => go(`bank/${menu.bank.id}`) },
          { label: '附加題目到這個題庫', onClick: () => go(`import/${menu.bank.id}`) },
          { label: '重新命名', onClick: async () => { const n = await promptDialog('重新命名題庫', menu.bank.name); if (n) lib.renameBank(menu.bank.id, n) } },
          { label: '清除作答紀錄', onClick: async () => {
            if (await confirmDialog('清除作答紀錄？', '這個題庫的作答次數、錯題本與統計都會歸零，題目本身會保留。', { confirm: '清除', danger: true })) {
              lib.resetStats(new Set([menu.bank.id])); toast('已清除作答紀錄')
            } } },
          { label: '刪除題庫', danger: true, onClick: async () => {
            if (await confirmDialog(`刪除「${menu.bank.name}」？`, `${menu.total} 題與作答紀錄會一起刪除，無法復原。`, { confirm: '刪除', danger: true })) {
              lib.deleteBanks(new Set([menu.bank.id])); toast('已刪除')
            } } },
        ]} />
      )}
    </div>
  )
}
