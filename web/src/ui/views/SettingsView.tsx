import { useEffect, useState } from 'react'
import { Header, Toggle, Segmented, confirmDialog, alertDialog } from '../common'
import { lib, useLib, downloadText, pickTextFile, toast, APP_VERSION, cue } from '../store'
import { exportBackup, decodeBackup, restoreBackup, backupSummary, BackupError } from '../../core/backup'
import { emptyData } from '../../core/library'
import { THEME_COLORS, type ThemeColor, type ThemeMode } from '../../core/models'

const BACKUP_KEY = 'last-backup-at'

export function SettingsView() {
  const l = useLib()
  const s = l.settings
  const [usage, setUsage] = useState<string | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [lastBackup, setLastBackup] = useState<number | null>(() => { try { return Number(localStorage.getItem(BACKUP_KEY)) || null } catch { return null } })

  useEffect(() => {
    navigator.storage?.estimate?.().then(e => { if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB`) }).catch(() => {})
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
  }, [])

  const doExport = () => {
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
    downloadText(`CramTool-備份-${stamp}.json`, JSON.stringify(exportBackup(lib.snapshot(), `web ${APP_VERSION}`)))
    try { localStorage.setItem(BACKUP_KEY, String(Date.now())) } catch { /* 私密瀏覽 */ }
    setLastBackup(Date.now())
    toast('已匯出備份檔（在「檔案」App 的下載項目）')
  }

  const doImport = async () => {
    const f = await pickTextFile('.json,application/json')
    if (!f) return
    try {
      const b = decodeBackup(f.text)
      const replace = await confirmDialog('還原備份', <>
        <p>{backupSummary(b)}</p>
        <p>要<strong>取代</strong>目前所有資料嗎？選「取消」會改問是否合併。</p>
      </>, { confirm: '取代目前資料', danger: true })
      if (replace) { restoreBackup(lib, b, true); toast('已還原備份'); return }
      if (await confirmDialog('合併到目前資料？', '備份中的題庫、筆記會加在現有資料旁邊（可能出現重複）。', { confirm: '合併' })) {
        restoreBackup(lib, b, false); toast('已合併備份')
      }
    } catch (e) { await alertDialog('無法還原', e instanceof BackupError ? e.message : String(e)) }
  }

  const resetAll = async () => {
    if (!await confirmDialog('清除所有資料？', '所有題庫、筆記、作答紀錄與設定都會刪除，無法復原。建議先匯出備份。', { confirm: '全部清除', danger: true })) return
    lib.apply(emptyData()); lib.changed(); toast('已清除所有資料')
  }

  const days = lastBackup ? Math.floor((Date.now() - lastBackup) / 86400_000) : null

  return (
    <div className="page">
      <Header title="設定" />
      <div className="container narrow">
        <h2 className="section-title">外觀</h2>
        <div className="card pad">
          <label className="label">主題</label>
          <Segmented<ThemeMode> label="主題" value={s.theme} onChange={v => lib.setSettings({ theme: v })}
            options={[{ value: 'SYSTEM', label: '跟隨系統' }, { value: 'LIGHT', label: '淺色' }, { value: 'DARK', label: '深色' }]} />
          <label className="label">主題色</label>
          <div className="swatches" role="radiogroup" aria-label="主題色">
            {(Object.keys(THEME_COLORS) as ThemeColor[]).map(k => {
              const c = THEME_COLORS[k]
              const dark = s.theme === 'DARK' || (s.theme === 'SYSTEM' && matchMedia('(prefers-color-scheme: dark)').matches)
              return (
                <button key={k} className="swatch" role="radio" aria-checked={s.themeColor === k} aria-label={`主題色：${c.label}`}
                  onClick={() => lib.setSettings({ themeColor: k })}>
                  <span className="dot-lg" style={{ background: dark ? c.dark : c.light }}>{s.themeColor === k ? '✓' : ''}</span>
                  {c.label}
                </button>
              )
            })}
          </div>
          <Toggle label="純黑深色模式" hint="深色模式時背景改成全黑，OLED 螢幕更省電" checked={s.pureBlack} onChange={v => lib.setSettings({ pureBlack: v })} />
          <label className="label" htmlFor="font">閱讀字體大小：{Math.round(s.fontScale * 100)}%</label>
          <input id="font" type="range" min={0.8} max={1.6} step={0.05} value={s.fontScale} onChange={e => lib.setSettings({ fontScale: Number(e.target.value) })} />
        </div>

        <h2 className="section-title">刷題</h2>
        <div className="card list">
          <Toggle label="打亂選項順序" hint="每次出題選項位置都不同，避免背位置；「以上皆是」這類題目會維持原順序" checked={s.shuffleOptions} onChange={v => lib.setSettings({ shuffleOptions: v })} />
          <Toggle label="音效" hint="答對、答錯、完成時播放提示音" checked={s.soundEnabled} onChange={v => { lib.setSettings({ soundEnabled: v }); if (v) cue('correct') }} />
          <Toggle label="震動" hint="iPad／iPhone 的瀏覽器不支援網頁震動，Android 才有效" checked={s.hapticsEnabled} onChange={v => lib.setSettings({ hapticsEnabled: v })} />
          <div className="row">
            <div className="row-main">
              <div className="row-title">移出錯題本的門檻</div>
              <div className="row-sub">錯題連續答對幾次後自動移出</div>
            </div>
            <Segmented label="移出錯題本的門檻" value={s.masteryThreshold} onChange={v => lib.setSettings({ masteryThreshold: v })}
              options={[1, 2, 3, 4, 5].map(n => ({ value: n, label: `${n}` }))} />
          </div>
        </div>

        <h2 className="section-title">資料與備份</h2>
        <div className={`callout ${days === null || days >= 7 ? 'warn' : 'info'}`}>
          <div>
            資料只存在這台裝置的瀏覽器裡。若長時間沒打開、或清除 Safari 網站資料，可能會被刪除——<strong>請定期匯出備份</strong>。
            <div className="muted small">{lastBackup ? `上次備份：${days === 0 ? '今天' : `${days} 天前`}` : '還沒備份過'}{usage && ` · 已使用 ${usage}`}{persisted === true && ' · 已啟用持續性儲存'}</div>
          </div>
        </div>
        <div className="card list">
          <button className="row row-btn" onClick={doExport}><div className="row-main"><div className="row-title">匯出備份</div><div className="row-sub">存成 .json 檔，可以傳到其他裝置、Android 或 iOS App 還原</div></div><span className="chev">›</span></button>
          <button className="row row-btn" onClick={doImport}><div className="row-main"><div className="row-title">從備份還原</div><div className="row-sub">支援 Android、iOS 與網頁版的備份檔</div></div><span className="chev">›</span></button>
          <button className="row row-btn" onClick={resetAll}><div className="row-main"><div className="row-title text-wrong">清除所有資料</div></div></button>
        </div>

        <h2 className="section-title">安裝到 iPad</h2>
        <div className="card pad small">
          <ol className="steps">
            <li>用 <strong>Safari</strong> 打開這個網頁。</li>
            <li>點網址列旁的「分享」按鈕 → 「加入主畫面」。</li>
            <li>之後從主畫面的 CramTool 圖示開啟，會全螢幕執行、離線也能用。</li>
          </ol>
          <p className="muted">注意：主畫面版和 Safari 分頁的資料是分開的，請固定從主畫面開啟。</p>
        </div>
        <p className="muted center small">CramTool 網頁版 {APP_VERSION}</p>
      </div>
    </div>
  )
}
