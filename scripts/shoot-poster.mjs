import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = 'd:/UserFolders/Desktop/shuxiang/poster-assets'
mkdirSync(OUT, { recursive: true })

// A2 横版 594×420mm。CSS 基准 2245×1587 (96dpi)。
// 300DPI 目标 7016×4961 → scale = 7016/2245 ≈ 3.125
const SCALE = 3.125
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 2245, height: 1587 }, deviceScaleFactor: SCALE })
const page = await ctx.newPage()
page.on('console', m => console.log('  [page]', m.text()))

await page.goto('http://localhost:5174/poster.html', { waitUntil: 'load', timeout: 30000 })
await page.evaluate(() => document.fonts.ready)
// ensure hero + qr images decoded
await page.evaluate(async () => {
  await Promise.all([...document.images].map(img => img.complete ? 1 : img.decode().catch(()=>{})))
})
await page.waitForTimeout(1500)

await page.screenshot({ path: `${OUT}/实践引擎-海报-A2.png`, clip: { x: 0, y: 0, width: 2245, height: 1587 } })
console.log('PNG done')

const dims = await page.evaluate(() => ({ w: document.body.scrollWidth, h: document.body.scrollHeight }))
console.log('  CSS size', dims, '-> px', Math.round(dims.w*SCALE), 'x', Math.round(dims.h*SCALE))
await browser.close()
