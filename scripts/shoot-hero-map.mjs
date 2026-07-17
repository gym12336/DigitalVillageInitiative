import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = 'd:/UserFolders/Desktop/shuxiang/poster-assets/shots'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
page.on('console', m => console.log('  [page]', m.text()))

await page.goto('http://localhost:5174/hero-map.html', { waitUntil: 'load', timeout: 30000 })

// wait for map ready flag (satellite tiles + marks rendered)
try {
  await page.waitForFunction(() => window.__mapReady === true || window.__mapError, { timeout: 25000 })
} catch { console.log('  (timeout waiting for __mapReady)') }
const err = await page.evaluate(() => window.__mapError || null)
console.log('  mapError:', err, ' title:', await page.title())
await page.waitForTimeout(1200)

await page.screenshot({ path: `${OUT}/hero-map.png` })
console.log('OK -> hero-map.png')
await browser.close()
