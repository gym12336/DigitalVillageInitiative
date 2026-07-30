import { readFileSync } from 'node:fs'

const input = process.argv[2]
if (!input) throw new Error('用法：node scripts/audit-existing-village-covers.mjs <线上 API JSON>')
const payload = JSON.parse(readFileSync(input, 'utf8'))
const villages = payload.villages || payload.data || payload
const targets = villages.filter((village) => String(village.cover || '').trim())
const byUrl = new Map()
for (const village of targets) {
  const url = String(village.cover).trim()
  if (!byUrl.has(url)) byUrl.set(url, [])
  byUrl.get(url).push(village.id)
}

async function check(url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Range: 'bytes=0-1023',
        'User-Agent': 'Mozilla/5.0 DigitalVillage cover audit',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
      signal: controller.signal,
    })
    const type = response.headers.get('content-type') || ''
    const ok = response.ok && (type.startsWith('image/') || response.status === 206)
    return { url, ok, status: response.status, type, ids: byUrl.get(url) }
  } catch (error) {
    return { url, ok: false, status: 0, type: '', error: String(error), ids: byUrl.get(url) }
  } finally {
    clearTimeout(timeout)
  }
}

const urls = [...byUrl.keys()]
const results = []
const concurrency = 12
let cursor = 0
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (cursor < urls.length) {
    const index = cursor++
    results[index] = await check(urls[index])
  }
}))

const failed = results.filter((item) => !item.ok)
console.log(JSON.stringify({
  villages: targets.length,
  uniqueUrls: urls.length,
  reachableUrls: results.length - failed.length,
  failedUrls: failed.length,
  failed,
}, null, 2))
process.exitCode = failed.length ? 2 : 0
