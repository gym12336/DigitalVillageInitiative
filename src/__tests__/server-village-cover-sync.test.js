import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { migrate } from '../../server/db/migrate.js'
import { syncGeneratedVillageCovers } from '../../server/db/village-cover-sync.js'

let db
afterEach(() => db?.close())

describe('乡村百科生成封面同步', () => {
  it('只补空封面、把封面放到图库首位并可重复执行', () => {
    db = new Database(':memory:')
    migrate(db, '2026-07-29T00:00:00.000Z')
    const insert = db.prepare(`
      INSERT INTO villages (id, name, cover, gallery, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const now = '2026-07-29T00:00:00.000Z'
    insert.run('hubei-152', '待补村', '', '["/old-gallery.webp"]', now, now)
    insert.run('hubei-091', '已有村', '/existing.webp', '[]', now, now)

    const first = syncGeneratedVillageCovers(db)
    expect(first.updated).toBe(1)
    expect(first.existingCoverSkipped).toBe(1)
    expect(first.villageMissing).toBe(168)
    expect(db.prepare('SELECT cover, cover_source, gallery FROM villages WHERE id = ?').get('hubei-152')).toEqual({
      cover: '/images/villages/hubei-152_cover.webp',
      cover_source: 'ai',
      gallery: '["/images/villages/hubei-152_cover.webp","/old-gallery.webp"]',
    })
    expect(db.prepare('SELECT cover FROM villages WHERE id = ?').get('hubei-091').cover).toBe('/existing.webp')

    const second = syncGeneratedVillageCovers(db)
    expect(second.updated).toBe(0)
    expect(second.existingCoverSkipped).toBe(2)
  })
})
