import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '../../server/db/migrate.js'
import { list, getById, incrementViews, adjustFavorites, listQa } from '../../server/services/voiceService.js'

const NOW = '2026-07-14T00:00:00.000Z'

let db
beforeEach(() => {
  db = new Database(':memory:')
  migrate(db)
  // Seed a demand
  db.prepare(`INSERT INTO demands (id, title, village, town, type, status, publish_time, views, favorites, descr, majors, created_at, updated_at)
    VALUES ('d1','修路需求','桃花村','青山镇','基建','open','2026-07-01',10,3,'需要修一条水泥路','["土木","交通"]',?,?)`).run(NOW, NOW)
  db.prepare(`INSERT INTO qa (id, question, asker, ask_time, answers, created_at, updated_at)
    VALUES ('q1','村里有民宿吗？','游客','2026-07-01','[{"text":"有的","by":"村委"}]',?,?)`).run(NOW, NOW)
})

describe('voiceService.list', () => {
  it('默认分页 → 返回 demand 数组 + 分页信息', () => {
    const r = list(db)
    expect(r.demands).toHaveLength(1)
    expect(r.total).toBe(1)
    expect(r.page).toBe(1)
  })

  it('搜索 → 模糊匹配 title/village/town/descr', () => {
    const r = list(db, { q: '桃花' })
    expect(r.demands).toHaveLength(1)
    const empty = list(db, { q: '不存在' })
    expect(empty.demands).toHaveLength(0)
  })

  it('类型筛选', () => {
    const r = list(db, { type: '基建' })
    expect(r.demands).toHaveLength(1)
    const empty = list(db, { type: '教育' })
    expect(empty.demands).toHaveLength(0)
  })

  it('page=0 → 自动修正为 1', () => {
    const r = list(db, { page: 0 })
    expect(r.page).toBe(1)
  })

  it('pageSize=0 → 自动修正为 1', () => {
    const r = list(db, { pageSize: 0 })
    expect(r.pageSize).toBe(1)
  })

  it('空表不抛', () => {
    db.prepare('DELETE FROM demands').run()
    const r = list(db)
    expect(r.demands).toEqual([])
    expect(r.total).toBe(0)
  })
})

describe('voiceService.getById', () => {
  it('存在 → 返回需求对象（majors 已解析）', () => {
    const d = getById(db, 'd1')
    expect(d.title).toBe('修路需求')
    expect(d.majors).toEqual(['土木', '交通'])
  })

  it('不存在 → null', () => {
    expect(getById(db, 'nonexistent')).toBeNull()
  })
})

describe('voiceService.incrementViews', () => {
  it('views +1 并返回新对象', () => {
    const d = incrementViews(db, 'd1')
    expect(d.views).toBe(11)
  })

  it('不存在 → null', () => {
    expect(incrementViews(db, 'nonexistent')).toBeNull()
  })
})

describe('voiceService.adjustFavorites', () => {
  it('delta>0 → +1', () => {
    const d = adjustFavorites(db, 'd1', 1)
    expect(d.favorites).toBe(4)
  })

  it('delta<0 → -1，不跌破 0', () => {
    adjustFavorites(db, 'd1', -1)
    adjustFavorites(db, 'd1', -1)
    adjustFavorites(db, 'd1', -1)
    const d = adjustFavorites(db, 'd1', -1)
    expect(d.favorites).toBe(0)
  })

  it('不存在 → null', () => {
    expect(adjustFavorites(db, 'nonexistent', 1)).toBeNull()
  })
})

describe('voiceService.listQa', () => {
  it('返回问答数组，answers 已解析', () => {
    const qas = listQa(db)
    expect(qas).toHaveLength(1)
    expect(qas[0].answers[0].text).toBe('有的')
  })
})
