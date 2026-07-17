import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://localhost:5174/#'
const OUT = 'd:/UserFolders/Desktop/shuxiang/poster-assets/shots'
mkdirSync(OUT, { recursive: true })

// 功能页截图。视口偏大以抓完整布局，字体等待就绪。
const shots = [
  { name: 'feat-home', path: '/', wait: 3800 },
  { name: 'feat-villages', path: '/villages', wait: 3500 },
  { name: 'feat-village-detail', path: '/villages/chenjiapu', wait: 3800 },
  { name: 'feat-practice', path: '/practice', wait: 3500 },
  { name: 'feat-voice', path: '/voice', wait: 3200 },
  { name: 'feat-gallery', path: '/villages/gallery', wait: 3200 },
  { name: 'feat-honors', path: '/villages/honors', wait: 3200 },
  { name: 'feat-goods', path: '/goods', wait: 3200 },
]

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()

for (const s of shots) {
  try {
    await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {})
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(()=>{})
    await page.waitForTimeout(s.wait)
    await page.screenshot({ path: `${OUT}/${s.name}.png` })
    console.log('OK  ', s.name)
  } catch (e) { console.log('FAIL', s.name, e.message) }
}
await browser.close()
console.log('DONE')
