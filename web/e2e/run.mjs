// 端對端測試：在 iPad Air 尺寸（820×1180）實際操作網頁版，並輸出截圖到 e2e/out/
// 用法：先 npm run build && npx vite preview --port 4173，再 node e2e/run.mjs
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

// 用環境預先安裝的 Playwright（不放進 package.json，避免下載瀏覽器）
const { chromium } = createRequire(import.meta.url)('playwright')

const BASE = process.env.BASE ?? 'http://localhost:4173/'
const OUT = new URL('./out/', import.meta.url).pathname
const SCALE = Number(process.env.SCALE ?? 1)
mkdirSync(OUT, { recursive: true })

const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'
const browser = await chromium.launch()
const errors = []
let step = ''
process.on('uncaughtException', async e => { console.error(step, e.message.split('\n')[0]); try { await page.screenshot({ path: OUT + 'FAIL.png' }) } catch {} process.exit(1) })
const ok = (cond, msg) => { if (!cond) throw new Error(`[${step}] ${msg}`) }

async function newPage(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SCALE, hasTouch: true, userAgent: IPAD_UA, acceptDownloads: true, ...opts })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(`${step}: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error') errors.push(`${step}: ${m.text()}`) })
  return { ctx, page }
}
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` })
const text = (page, t) => page.getByText(t, { exact: false }).first()

const portrait = { width: 820, height: 1180 }
const { ctx, page } = await newPage(portrait)

step = '首頁'
await page.goto(BASE)
await text(page, '還沒有題庫').waitFor()
await shot(page, '01-home-empty')
await page.getByRole('button', { name: '先用範例題庫試試' }).click()
await text(page, '選擇範圍').waitFor()
await shot(page, '02-bank')

step = '自訂題數'
await page.getByRole('radio', { name: '自訂' }).click()
await page.getByRole('button', { name: '−5' }).click()
await text(page, '將出 3 題').waitFor()
await page.getByRole('button', { name: '多一題' }).click()
await text(page, '將出 4 題').waitFor()
await shot(page, '02b-bank-custom-count')
await page.getByRole('radiogroup', { name: '題數' }).getByRole('radio', { name: '全部' }).click()
await text(page, '將出 8 題').waitFor()

step = '刷題'
await page.getByRole('button', { name: '開始刷題' }).click()
await page.locator('.q-stem').waitFor()
ok(await page.getByText('1 / 8').isVisible(), '題號')
let answered = 0, wrongSeen = false
for (let i = 0; i < 8; i++) {
  await page.locator('.q-stem').waitFor()
  const opt = page.locator('#option-0')
  if (await opt.count()) await opt.click()
  else if (await page.locator('input.field').count()) await page.locator('input.field').fill('O(n log n)')
  const submit = page.getByRole('button', { name: /送出答案|看參考答案/ })
  await submit.click()
  answered++
  if (i === 0) await shot(page, '03-quiz-reveal')
  if (await page.locator('.verdict.bad').count()) wrongSeen = true
  if (await page.getByRole('button', { name: '算我對' }).count() && await page.locator('.verdict.neutral').count()) await page.getByRole('button', { name: '算我對' }).click()
  await page.getByRole('button', { name: /下一題|看結果/ }).click()
}
await text(page, '練習結果').waitFor()
await shot(page, '04-quiz-result')
ok(wrongSeen === (await page.locator('.section-title', { hasText: '答錯的題目' }).count() > 0), '答錯清單')

step = '洗牌字母'
// 檢查：顯示的正確字母要對應到正確選項文字
await page.goto(BASE + '#/bank/1')
await page.getByRole('button', { name: '開始刷題' }).click()
let checked = 0
for (let i = 0; i < 8; i++) {
  await page.locator('.q-stem').waitFor()
  if (!(await page.locator('#option-0').count())) {
    await page.locator('.question .field').fill('x')
    await page.getByRole('button', { name: /送出答案|看參考答案/ }).click()
    await page.getByRole('button', { name: /下一題|看結果/ }).click()
    if (await page.locator('.result-hero').count()) break
    continue
  }
  await page.locator('#option-0').click()
  await page.getByRole('button', { name: '送出答案' }).click()
  const correctBtns = page.locator('.option.correct')
  ok(await correctBtns.count() >= 1, '有正確選項')
  const bad = page.locator('.verdict.bad strong')
  if (await bad.count()) {
    const letters = (await bad.textContent()).split('、')
    const shown = await correctBtns.locator('.letter').allTextContents()
    ok(JSON.stringify(letters.sort()) === JSON.stringify(shown.sort()), `字母 ${letters} vs ${shown}`)
    checked++
  }
  await page.getByRole('button', { name: /下一題|看結果/ }).click()
  if (await page.locator('.result-hero').count()) break
}
ok(checked > 0, '至少檢查一題字母')
if (!(await page.locator('.result-hero').count())) {
  await page.getByRole('button', { name: '結束' }).click()
  await page.getByRole('button', { name: '結束並看結果' }).click()
}

step = '錯題本'
await page.goto(BASE + '#/wrong')
const wrongCount = await page.locator('.qd').count()
ok(wrongCount > 0, '錯題本有題目')
await shot(page, '05-wrongbook')

step = '模擬考'
await page.goto(BASE + '#/bank/1')
await page.getByRole('button', { name: '模擬考…' }).click()
await page.getByRole('button', { name: '開始考試' }).click()
await page.locator('.timer').waitFor()
for (let i = 0; i < 3; i++) {
  if (await page.locator('#option-1').count()) await page.locator('#option-1').click()
  await page.getByRole('button', { name: '下一題 ›' }).click()
}
await page.getByRole('button', { name: '題目總覽' }).click()
await shot(page, '06-exam-overview')
await page.getByRole('dialog').getByRole('button', { name: '交卷' }).click()
await page.getByRole('dialog').getByRole('button', { name: '交卷' }).click()
await text(page, '考試結果').waitFor()
await shot(page, '07-exam-result')

step = '筆記'
await page.goto(BASE + '#/notes')
await page.getByRole('button', { name: '打開範例課程' }).click()
await page.locator('.md').waitFor()
await shot(page, '08-reader-intro')
await page.getByRole('button', { name: /完成本節，下一節/ }).click()
await page.getByRole('button', { name: /完成本節，下一節/ }).click()
await text(page, '本節小測驗').waitFor()
await page.locator('.quiz-card').scrollIntoViewIfNeeded()
await shot(page, '09-reader-quizcard')
await page.getByRole('button', { name: '開始測驗' }).click()
for (let i = 0; i < 3; i++) {
  await page.locator('.q-stem').waitFor()
  if (await page.locator('#option-0').count()) await page.locator('#option-0').click()
  else await page.locator('.question .field').fill('x')
  await page.getByRole('button', { name: /送出答案|看參考答案/ }).click()
  if (await page.locator('.verdict.neutral').count()) await page.getByRole('button', { name: '算我對' }).click()
  await page.getByRole('button', { name: /下一題|看結果/ }).click()
}
await page.getByRole('button', { name: '繼續下一節 ›' }).click()
await page.locator('.md').waitFor()
const h = await page.locator('.md .md-h').first().textContent()
ok(h.includes('4.2'), `下一節應為 4.2，實際：${h}`)
await shot(page, '10-reader-next')

step = '統計設定'
await page.goto(BASE + '#/stats')
await page.locator('.chart').waitFor()
await shot(page, '11-stats')
await page.goto(BASE + '#/settings')
await page.getByRole('radio', { name: '主題色：櫻花粉' }).click()
const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-light').trim())
ok(accent.toUpperCase() === '#C2185B', `主題色 ${accent}`)
await shot(page, '12-settings')
await page.goto(BASE + '#/bank/1')
await shot(page, '12b-pink-bank')
await page.goto(BASE + '#/settings')
await page.getByRole('radio', { name: '主題色：靛藍' }).click()

step = '重新整理後保留資料'
await page.waitForTimeout(700)
await page.reload()
await page.goto(BASE + '#/')
await text(page, '範例題庫').waitFor().catch(async () => { await page.locator('.bank-card').first().waitFor() })
ok(await page.locator('.bank-card').count() >= 2, '題庫還在（範例＋筆記小測驗）')

step = '離線'
await page.waitForTimeout(800)
await page.evaluate(() => navigator.serviceWorker.ready)
await ctx.setOffline(true)
await page.reload()
await page.locator('.bank-card').first().waitFor({ timeout: 5000 })
await ctx.setOffline(false)

step = '備份'
await page.goto(BASE + '#/settings')
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /匯出備份/ }).click()])
const backupPath = OUT + 'backup.json'
await dl.saveAs(backupPath)
const backup = JSON.parse(readFileSync(backupPath, 'utf8'))
ok(backup.app === 'CramTool' && backup.questions.length >= 17, '備份內容')

step = '還原到新裝置'
const other = await newPage(portrait)
await other.page.goto(BASE + '#/settings')
const chooser = other.page.waitForEvent('filechooser')
await other.page.getByRole('button', { name: /從備份還原/ }).click()
await (await chooser).setFiles(backupPath)
await other.page.getByRole('button', { name: '取代目前資料' }).click()
await other.page.goto(BASE + '#/')
ok(await other.page.locator('.bank-card').count() === 2, '還原後題庫數')
await other.ctx.close()

step = '橫向'
const land = await newPage({ width: 1180, height: 820 })
await land.page.goto(BASE + '#/settings')
const chooser2 = land.page.waitForEvent('filechooser')
await land.page.getByRole('button', { name: /從備份還原/ }).click()
await (await chooser2).setFiles(backupPath)
await land.page.getByRole('button', { name: '取代目前資料' }).click()
await land.page.goto(BASE + '#/bank/1')
await shot(land.page, '13-landscape-bank')
const noteId = await land.page.evaluate(() => 0)
void noteId
await land.page.goto(BASE + '#/notes')
await land.page.locator('.item-row .row-btn').first().click()
await land.page.locator('.toc-side').waitFor()
await shot(land.page, '14-landscape-reader')
await land.ctx.close()

step = '手機'
const phone = await newPage({ width: 390, height: 844 })
await phone.page.goto(BASE + '#/')
await phone.page.getByRole('button', { name: '先用範例題庫試試' }).click()
await phone.page.getByRole('button', { name: '開始刷題' }).click()
await phone.page.locator('.q-stem').waitFor()
if (await phone.page.locator('#option-0').count()) await phone.page.locator('#option-0').click()
else await phone.page.locator('.question .field').fill('O(n log n)')
await shot(phone.page, '15-phone-quiz')
await phone.ctx.close()

step = '深色'
const dark = await newPage(portrait, { colorScheme: 'dark' })
await dark.page.goto(BASE + '#/notes')
await dark.page.getByRole('button', { name: '打開範例課程' }).click()
await dark.page.getByRole('button', { name: /完成本節，下一節/ }).click()
await dark.page.getByRole('button', { name: /完成本節，下一節/ }).click()
await shot(dark.page, '16-dark-reader')
await dark.ctx.close()

await browser.close()
if (errors.length) { console.error('瀏覽器錯誤：\n' + errors.join('\n')); process.exit(1) }
console.log('全部通過，截圖在 e2e/out/')
