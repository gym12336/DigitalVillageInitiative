// 批量生成 327 村乡村人物。一次执行，填满空白。
// 用法：node server/scripts/batch-people.js [--dry-run] [--limit N]

import Database from 'better-sqlite3'
import { generatePeople } from '../services/aiContentService.js'
import { getDefaultBucket } from '../lib/rateLimiter.js'

const DRY_RUN = process.argv.includes('--dry-run')
const LIMIT = parseInt(process.argv.find((a, i) => a === '--limit' && process.argv[i + 1]) || '0', 10) || 0

const DB_PATH = 'server/data/app.db'
const db = new Database(DB_PATH)

// 限制并发，避免打爆限流桶
const CONCURRENCY = 1
const DELAY_MS = 300 // 每次请求间额外延迟

async function main() {
  const rows = db.prepare(`
    SELECT id, name, province, city, district, town, summary,
           honors, tags, timeline, intro
    FROM villages
    ORDER BY id
    ${LIMIT > 0 ? 'LIMIT ' + LIMIT : ''}
  `).all()

  console.log(`共 ${rows.length} 个村庄待生成人物${DRY_RUN ? '（dry-run，不写库）' : ''}`)

  const updateStmt = db.prepare('UPDATE villages SET people = ?, updated_at = ? WHERE id = ?')
  let done = 0
  let skipped = 0
  let failed = 0

  const bucket = getDefaultBucket()

  for (const row of rows) {
    // 跳过已有手动编辑数据的村
    const existing = db.prepare('SELECT people FROM villages WHERE id = ?').get(row.id)
    if (existing?.people) {
      try {
        const p = JSON.parse(existing.people)
        if (Array.isArray(p) && p.length > 0 && p[0]._source !== 'auto') {
          // 已有非 auto 数据，跳过
          skipped++
          console.log(`[${done + skipped + failed}/${rows.length}] ⏭️  ${row.name} (已有手动数据，跳过)`)
          continue
        }
      } catch {}
    }

    try {
      // 构造 AI 输入
      const villageInput = {
        name: row.name,
        province: row.province,
        city: row.city,
        district: row.district,
        town: row.town,
        summary: row.summary,
        honors: safeJson(row.honors),
        tags: safeJson(row.tags),
        timeline: safeJson(row.timeline),
        intro: row.intro,
        fullName: [row.province, row.city, row.district, row.town].filter(Boolean).join(''),
      }

      const result = await generatePeople(villageInput)
      const people = (result.people || []).map((p) => ({
        name: p.name,
        role: p.role,
        story: p.story || '',
        quote: p.quote || '',
        _source: 'auto',
        _confidence: result.confidence ?? 0.5,
      }))

      if (!DRY_RUN && people.length > 0) {
        updateStmt.run(JSON.stringify(people), new Date().toISOString(), row.id)
      }

      done++
      const label = people.length === 0 ? '(空)' : `${people.length}人`
      console.log(`[${done + skipped + failed}/${rows.length}] ✅ ${row.name} → ${label}`)
    } catch (e) {
      failed++
      console.error(`[${done + skipped + failed}/${rows.length}] ❌ ${row.name}: ${e.message}`)
    }

    // 限流延迟
    await sleep(DELAY_MS)
  }

  console.log(`\n完成：✅ ${done} 人  ⏭️ ${skipped} 跳过  ❌ ${failed} 失败`)

  if (DRY_RUN) {
    console.log('（dry-run，未写入数据库）')
  }

  db.close()
}

function safeJson(raw) {
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
