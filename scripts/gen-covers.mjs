// 临时脚本：用 Pollinations.ai 免费生成 6 个村庄封面
// 用法: node scripts/gen-covers.mjs
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

// 6 个村庄数据
const villages = [
  { id: 'xiaozhuwan', name: '小朱湾村', fullName: '武汉市江夏区小朱湾村', type: '文旅基础' },
  { id: 'dayuwan', name: '大余湾村', fullName: '武汉市黄陂区大余湾村', type: '古村落' },
  { id: 'liujiaqiao', name: '刘家桥村', fullName: '咸宁市咸安区刘家桥村', type: '古村落' },
  { id: 'yangloudong', name: '羊楼洞村', fullName: '咸宁市赤壁市羊楼洞村', type: '茶文化' },
  { id: 'pengjiazhai', name: '彭家寨', fullName: '恩施州宣恩县彭家寨', type: '民族村寨' },
  { id: 'xinghua', name: '杏花村', fullName: '十堰市郧西县杏花村', type: '农旅融合' },
]

// Prompt 模板（中英混合，更适合 Pollinations.ai）
const PROMPTS = {
  古村落: (v) => `beautiful ancient traditional Chinese village ${v.name}, historic stone architecture, narrow pathways, warm sunlight, lush green mountains background, Hubei China countryside, photorealistic, high quality`,
  茶文化: (v) => `stunning aerial view of tea plantations on rolling hills, ${v.name} tea village, morning mist, green terraced fields, Hubei China, golden hour, high quality`,
  民族村寨: (v) => `beautiful Tujia ethnic minority village ${v.name}, traditional wooden stilt houses on mountain slope, green forest backdrop, Hubei China, photorealistic, high quality`,
  农旅融合: (v) => `beautiful rural tourism village ${v.name}, golden farmlands and orchards, peaceful countryside scenery, Hubei China, sunset lighting, high quality`,
  文旅基础: (v) => `beautiful Chinese village ${v.name}, traditional architecture, peaceful rural scenery, warm colors, Hubei China, high quality`,
}

const dir = join(ROOT, 'public', 'images', 'villages')
if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

async function generateOne(v) {
  const fn = PROMPTS[v.type] || PROMPTS['文旅基础']
  const prompt = fn(v)
  const encoded = encodeURIComponent(prompt)
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=1024&height=1024&model=flux&nologo=true`

  console.log(`  [${v.id}] 生成中... prompt: ${prompt.slice(0, 80)}...`)
  console.log(`         URL: ${url.slice(0, 100)}...`)

  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  const buffer = Buffer.from(await resp.arrayBuffer())

  const outPath = join(dir, `${v.id}_cover.png`)
  writeFileSync(outPath, buffer)
  console.log(`  [${v.id}] ✓ 保存到 public/images/villages/${v.id}_cover.png (${(buffer.length / 1024).toFixed(0)}KB)`)
  return `/images/villages/${v.id}_cover.png`
}

async function main() {
  console.log('=== 批量生成 6 个村庄封面 (Pollinations.ai 免费) ===\n')

  for (const v of villages) {
    try {
      const coverPath = await generateOne(v)

      // 同时更新 SQLite（如果存在）
      try {
        const db = new Database(join(ROOT, 'server', 'db', 'shuxiang.db'))
        const now = new Date().toISOString()
        db.prepare(`UPDATE villages SET cover = ?, cover_source = 'ai', cover_updated_at = ? WHERE id = ?`)
          .run(coverPath, now, v.id)
        console.log(`  [${v.id}] ✓ 数据库已更新`)
        db.close()
      } catch { /* DB可能不存在 */ }

      // 也更新前端 JSON
      try {
        const jsonPath = join(ROOT, 'src', 'data', 'villages.json')
        const raw = readFileSync(jsonPath, 'utf8')
        const data = JSON.parse(raw)
        const item = data.find(x => x.id === v.id)
        if (item) item.cover = coverPath
        writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n', 'utf8')
        console.log(`  [${v.id}] ✓ villagers.json 已更新`)
      } catch { /* ignore */ }

    } catch (err) {
      console.error(`  [${v.id}] ✗ 失败: ${err.message}`)
    }
    console.log()
  }

  console.log('=== 完成！刷新页面查看效果 ===')
}

import { readFileSync } from 'node:fs'
main()
