import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://localhost:5174/#'
const OUT = 'd:/UserFolders/Desktop/shuxiang/poster-assets/shots'
mkdirSync(OUT, { recursive: true })

const shots = [
  { name: 'home', path: '/', wait: 3500 },
  { name: 'builder-hub', path: '/builder', wait: 3500 },
  { name: 'builder-editor', path: '/builder/editor', wait: 6000 },
  { name: 'builder-display', path: '/builder/display', wait: 6000 },
  { name: 'practice', path: '/practice', wait: 3500 },
  { name: 'villages', path: '/villages', wait: 3500 },
]

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
})
const page = await ctx.newPage()

for (const s of shots) {
  try {
    await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(s.wait)
    await page.screenshot({ path: `${OUT}/${s.name}.png`, fullPage: false })
    console.log('OK  ', s.name)
  } catch (e) {
    console.log('FAIL', s.name, e.message)
  }
}

await browser.close()
console.log('DONE ->', OUT)
