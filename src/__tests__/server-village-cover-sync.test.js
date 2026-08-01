import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { migrate } from '../../server/db/migrate.js'
import { syncGeneratedVillageCovers } from '../../server/db/village-cover-sync.js'

let db
afterEach(() => db?.close())

describe('乡村百科生成封面同步', () => {
  it('把清单中的封面统一更新为 AI 资源并放到图库首位', () => {
    db = new Database(':memory:')
    migrate(db, '2026-07-29T00:00:00.000Z')
    const insert = db.prepare(`
      INSERT INTO villages (id, name, cover, gallery, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const now = '2026-07-29T00:00:00.000Z'
    insert.run('hubei-152', '待补村', '', '["/old-gallery.webp"]', now, now)
    const oldXidiCover = 'https://commons.wikimedia.org/wiki/Special:FilePath/Xidi_-_05.JPG?width=800'
    insert.run('xidi', '西递村', oldXidiCover, JSON.stringify([oldXidiCover, '/other.webp']), now, now)

    const first = syncGeneratedVillageCovers(db)
    expect(first.updated).toBe(2)
    expect(first.villageMissing).toBe(325)
    expect(db.prepare('SELECT cover, cover_source, gallery FROM villages WHERE id = ?').get('hubei-152')).toEqual({
      cover: '/images/villages/hubei-152_cover.webp',
      cover_source: 'ai',
      gallery: '["/images/villages/hubei-152_cover.webp","/old-gallery.webp"]',
    })
    expect(db.prepare('SELECT cover, cover_source, gallery FROM villages WHERE id = ?').get('xidi')).toEqual({
      cover: '/images/villages/xidi_cover.webp',
      cover_source: 'ai',
      gallery: '["/images/villages/xidi_cover.webp","/other.webp"]',
    })

    const second = syncGeneratedVillageCovers(db)
    expect(second.updated).toBe(2)
  })
})
