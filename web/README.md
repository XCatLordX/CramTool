# CramTool 網頁版（PWA）

不需要 Apple 開發者帳號，用 Safari 打開就能用，也能「加入主畫面」變成像 App 一樣全螢幕、離線執行。
功能與 Android／iOS 版相同：AI 題庫匯入（含截斷救援、分段合併）、範圍刷題、選項洗牌、錯題本、模擬考、
課程式筆記（一節一頁＋本節小測驗）、學習統計、備份還原（三個平台的備份檔互通）。

網址：https://xcatlordx.github.io/CramTool/

## 安裝到 iPad／iPhone
1. 用 **Safari** 打開上面的網址。
2. 點「分享」→「加入主畫面」。
3. 之後從主畫面圖示開啟（主畫面版與 Safari 分頁的資料是分開的）。

資料存在裝置的瀏覽器儲存空間（IndexedDB），請定期到「設定 → 匯出備份」。

## 開發
```bash
npm install
npm run dev        # 開發伺服器
npm test           # 核心邏輯單元測試（vitest）
npm run build      # 輸出到 dist/，含離線用的 sw.js
npx vite preview --port 4173 & node e2e/run.mjs   # iPad 尺寸端對端測試＋截圖
```

- `src/core/`：純邏輯（題庫解析、批改、洗牌、Markdown、課程分頁、統計、資料庫、備份），規則與 Android／iOS 版一致。
- `src/ui/`：React 畫面。寬螢幕（iPad）用側邊欄，窄螢幕用底部分頁列；iPad 橫向閱讀筆記時目錄常駐左側。
- 推到 `main` 會由 `.github/workflows/pages.yml` 自動測試、打包並部署到 GitHub Pages。
