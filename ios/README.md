# CramTool iOS 版

SwiftUI 寫的 iPhone／iPad 版本，功能與 Android 版的核心相同，備份檔兩邊通用。

## 目前功能（1.0.0）

- 題庫：貼上或選檔匯入 AI 產生的題目 JSON（寬鬆解析、截斷救援、分段接續貼上）、內建範例題庫
- 刷題：依章節範圍、題目來源（未作答／錯題本／曾答錯／收藏）、題數、順序出題；選項每次隨機排列；立即對錯與解析
- 模擬考：限時、題號總覽、標記、交卷後成績與解析、簡答自評、練習錯題
- 錯題本：答錯自動收錄，連續答對達門檻自動移出
- 筆記：資料夾、Markdown 閱讀、課程式分頁（每個 ### 一頁、左右滑換頁）、大綱跳轉、全螢幕、每節小測驗與「繼續下一節」
- 統計：連續學習天數、14 天作答量、需要加強的章節、題庫進度、模擬考紀錄
- 設定：深色模式、音效與震動、打亂選項、錯題熟練門檻、字體大小、備份與還原（與 Android 版通用）

尚未支援（之後補上）：PDF／Word／PPT 閱讀、學習計畫與行事曆同步、自訂音效檔。
從 Android 備份還原時，計畫會被保留在資料裡（再備份回 Android 不會遺失），PDF／Word／PPT 筆記只保留轉出的文字。

## 專案結構

```
ios/
  CramCore/        資料模型與所有邏輯（Swift Package，可在 Linux 上測試）
  CramTool/        SwiftUI 畫面
  CramToolUITests/ iPhone 模擬器上的 UI 測試
  project.yml      XcodeGen 專案設定（.xcodeproj 由它產生，不進版控）
```

## 在 Mac 上編譯

需要 Xcode 16 以上。

```sh
brew install xcodegen
cd ios
xcodegen generate
open CramTool.xcodeproj
```

- 只跑邏輯測試：`cd ios/CramCore && swift test`
- GitHub Actions 的「iOS」工作流程會在每次推送時編譯、在 iPhone 模擬器跑 UI 測試並留下截圖。

## 安裝到自己的 iPhone（不上架）

1. 用 Mac 上的 Xcode 開啟專案，在 Signing & Capabilities 選自己的 Apple ID（免費帳號即可）。
2. iPhone 用線接上 Mac，選擇它當執行目標，按 Run。
3. 第一次要到 iPhone 的「設定 → 一般 → VPN 與裝置管理」信任開發者。

免費帳號簽的 App 每 7 天要重新安裝一次；加入 Apple Developer Program（每年 99 美元）後可以用 TestFlight 安裝，也才能上架 App Store。
