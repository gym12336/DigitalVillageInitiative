import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const manifestPath = join(root, 'docs', 'village-cover-production-manifest.json')

export function syncGeneratedVillageCovers(db, { dryRun = false, allowPartial = false } = {}) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const completed = manifest.villages.filter((item) => item.status === 'completed')
  if (!allowPartial && completed.length !== manifest.villages.length) {
    throw new Error(`封面清单尚未完成：${completed.length}/${manifest.villages.length}，拒绝写库`)
  }
  const missingAssets = completed.filter(
    (item) => !existsSync(join(root, 'public', item.output.replace(/^\//, ''))),
  )
  if (missingAssets.length) {
    throw new Error(`清单中的图片文件不存在：${missingAssets.map((item) => item.id).join(', ')}`)
  }

  const select = db.prepare('SELECT id, cover, gallery FROM villages WHERE id = ?')
  const update = db.prepare(`
    UPDATE villages
    SET cover = ?, cover_source = 'ai', cover_updated_at = ?, gallery = ?, updated_at = ?
    WHERE id = ? AND TRIM(COALESCE(cover, '')) = ''
  `)
  const now = new Date().toISOString()
  const result = { manifestCompleted: completed.length, updated: 0, existingCoverSkipped: 0, villageMissing: 0 }
  const apply = db.transaction(() => {
    for (const item of completed) {
      const row = select.get(item.id)
      if (!row) {
        result.villageMissing++
        continue
      }
      if (String(row.cover || '').trim()) {
        result.existingCoverSkipped++
        continue
      }
      let gallery = []
      try { gallery = JSON.parse(row.gallery || '[]') } catch { gallery = [] }
      if (!Array.isArray(gallery)) gallery = []
      gallery = [item.output, ...gallery.filter((url) => url && url !== item.output)]
      if (!dryRun) update.run(item.output, now, JSON.stringify(gallery), now, item.id)
      result.updated++
    }
  })
  apply()
  return result
}
