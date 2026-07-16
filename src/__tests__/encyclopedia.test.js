import { describe, it, expect } from 'vitest'
import { buildRegionTree, filterVillages, sortVillages, allHonors, villageTagList, allTagsByCategory } from '@/lib/encyclopedia.js'

const sample = [
  { id: 'a', name: '陈家铺村', fullName: '浙江省丽水市松阳县四都乡陈家铺村', province: '浙江省', city: '丽水市', district: '松阳县', summary: '竹编之乡', honors: ['中国传统村落'], tags: { 文化类: ['非遗文化'] }, stats: { views: 100, favorites: 10, practices: 6 } },
  { id: 'b', name: '西递村', fullName: '安徽省黄山市黟县西递镇西递村', province: '安徽省', city: '黄山市', district: '黟县', summary: '徽派典范', honors: ['中国历史文化名村', '世界文化遗产'], tags: { 文化类: ['古建筑群'] }, stats: { views: 300, favorites: 5, practices: 5 } },
  { id: 'c', name: '宏村', fullName: '安徽省黄山市黟县宏村镇宏村', province: '安徽省', city: '黄山市', district: '黟县', summary: '画里乡村', honors: ['中国历史文化名村', '世界文化遗产'], tags: { 自然类: ['山水画卷'] }, stats: { views: 200, favorites: 30, practices: 7 } },
]

describe('buildRegionTree', () => {
  it('构建 省>市>区县>村 三级树', () => {
    const tree = buildRegionTree(sample)
    expect(Object.keys(tree)).toEqual(['浙江省', '安徽省'])
    expect(Object.keys(tree['安徽省']['黄山市'])).toEqual(['黟县'])
    expect(tree['安徽省']['黄山市']['黟县'].map((v) => v.id)).toEqual(['b', 'c'])
  })
})

describe('filterVillages', () => {
  it('无条件返回全部', () => expect(filterVillages(sample, {})).toHaveLength(3))
  it('按省过滤', () => expect(filterVillages(sample, { province: '安徽省' }).map((v) => v.id)).toEqual(['b', 'c']))
  it('按省+市+区县逐级过滤', () => expect(filterVillages(sample, { province: '安徽省', city: '黄山市', district: '黟县' })).toHaveLength(2))
  it('按荣誉过滤', () => expect(filterVillages(sample, { honor: '世界文化遗产' }).map((v) => v.id)).toEqual(['b', 'c']))
  it('关键词匹配村名/简介/标签，大小写不敏感', () => {
    expect(filterVillages(sample, { keyword: '竹编' }).map((v) => v.id)).toEqual(['a'])
    expect(filterVillages(sample, { keyword: '古建筑群' }).map((v) => v.id)).toEqual(['b'])
  })
  it('多条件叠加', () => expect(filterVillages(sample, { province: '安徽省', keyword: '画里' }).map((v) => v.id)).toEqual(['c']))
  it('不改入参', () => { const c = [...sample]; filterVillages(sample, { province: '安徽省' }); expect(sample).toEqual(c) })
})

describe('sortVillages', () => {
  it('latest 保持原序', () => expect(sortVillages(sample, 'latest').map((v) => v.id)).toEqual(['a', 'b', 'c']))
  it('views 降序', () => expect(sortVillages(sample, 'views').map((v) => v.id)).toEqual(['b', 'c', 'a']))
  it('favorites 降序', () => expect(sortVillages(sample, 'favorites').map((v) => v.id)).toEqual(['c', 'a', 'b']))
  it('practices 降序', () => expect(sortVillages(sample, 'practices').map((v) => v.id)).toEqual(['c', 'a', 'b']))
  it('不改入参', () => { const c = [...sample]; sortVillages(sample, 'views'); expect(sample).toEqual(c) })
})

describe('allHonors', () => {
  it('去重并计数，按计数降序', () => {
    expect(allHonors(sample)).toEqual([
      { honor: '中国历史文化名村', count: 2 },
      { honor: '世界文化遗产', count: 2 },
      { honor: '中国传统村落', count: 1 },
    ])
  })
})

describe('villageTagList', () => {
  it('跨类别展开为扁平标签数组', () => {
    const v = { tags: { 文化类: ['非遗文化', '古建筑群'], 自然类: ['山水画卷'] } }
    expect(villageTagList(v)).toEqual(['非遗文化', '古建筑群', '山水画卷'])
  })
  it('无 tags 返回空数组', () => expect(villageTagList({})).toEqual([]))
})

describe('filterVillages tags（AND）', () => {
  const s = [
    { id: 'x', name: 'X', tags: { 文化类: ['非遗文化', '古建筑群'] } },
    { id: 'y', name: 'Y', tags: { 文化类: ['非遗文化'], 自然类: ['山水画卷'] } },
  ]
  it('单标签命中', () => expect(filterVillages(s, { tags: ['非遗文化'] }).map((v) => v.id)).toEqual(['x', 'y']))
  it('多标签需同时命中（AND）', () => expect(filterVillages(s, { tags: ['非遗文化', '古建筑群'] }).map((v) => v.id)).toEqual(['x']))
  it('空标签数组不过滤', () => expect(filterVillages(s, { tags: [] })).toHaveLength(2))
})

describe('allTagsByCategory', () => {
  it('按六大类分组并计数', () => {
    const result = allTagsByCategory(sample)
    const wenhua = result.find((r) => r.cat === '文化类')
    expect(wenhua.tags).toEqual(expect.arrayContaining([
      { name: '非遗文化', count: 1 },
      { name: '古建筑群', count: 1 },
    ]))
    expect(result.find((r) => r.cat === '自然类').tags).toEqual([{ name: '山水画卷', count: 1 }])
  })

  it('空列表返回空数组', () => {
    expect(allTagsByCategory([])).toEqual([])
  })

  it('村庄无 tags 字段 → 跳过不抛', () => {
    const r = allTagsByCategory([{ id: 'x', name: 'X' }])
    expect(r).toEqual([])
  })
})

// —— 补充未覆盖的边缘分支 ——
describe('buildRegionTree 边界', () => {
  it('空列表返回空对象', () => {
    expect(buildRegionTree([])).toEqual({})
  })

  it('村庄缺 province/city/district → 归入「未知」', () => {
    const r = buildRegionTree([{ id: 'x', name: 'X' }])
    expect(r['未知']['未知']['未知']).toBeDefined()
  })
})

describe('sortVillages 边界', () => {
  it('未知排序键 → 保持原序（latest 兜底）', () => {
    const r = sortVillages(sample, 'unknownSort')
    expect(r.map((v) => v.id)).toEqual(['a', 'b', 'c'])
  })

  it('村无 stats 对象 → 排序不抛', () => {
    const data = [
      { id: 'x', name: 'X', stats: { views: 10 } },
      { id: 'y', name: 'Y' },
    ]
    expect(() => sortVillages(data, 'views')).not.toThrow()
  })
})

describe('filterVillages 边界', () => {
  it('honor「全部」不过滤', () => {
    expect(filterVillages(sample, { honor: '全部' })).toHaveLength(3)
  })

  it('province/city/district 全部设置不过滤', () => {
    expect(filterVillages(sample, { province: '全部', city: '全部', district: '全部' })).toHaveLength(3)
  })

  it('tags 非数组时不过滤', () => {
    const r = filterVillages(sample, { tags: 'not-an-array' })
    expect(r).toHaveLength(3)
  })

  it('keyword 大小写不敏感', () => {
    const r = filterVillages(sample, { keyword: 'ZHU' })
    expect(r).toHaveLength(0)
  })
})

describe('allHonors 边界', () => {
  it('空列表返回空数组', () => {
    expect(allHonors([])).toEqual([])
  })

  it('无 honors 字段不抛', () => {
    expect(allHonors([{ id: 'x', name: 'X' }])).toEqual([])
  })
})
