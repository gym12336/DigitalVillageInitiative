import { describe, it, expect } from 'vitest'
import villages from '@/data/villages.json'
import { validateVillages, toScatterPoints, filterByRegion, aggregateByRegion } from '@/lib/villages.js'

const CORE = ['id', 'name', 'fullName', 'province', 'city', 'district', 'adcode', 'coord', 'type', 'summary', 'status']

describe('villages 数据与库函数', () => {
  it('示例数据每条含全部核心字段且 coord 为 [lng,lat]', () => {
    const errors = validateVillages(villages, CORE)
    expect(errors).toEqual([])
  })

  it('id 唯一', () => {
    const ids = villages.map((v) => v.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('toScatterPoints 生成 {name,value:[lng,lat],id} 数组，跳过缺 coord 的村', () => {
    const pts = toScatterPoints([
      { id: 'a', name: 'A', coord: [100, 30] },
      { id: 'b', name: 'B', coord: null },
    ])
    expect(pts).toEqual([{ name: 'A', value: [100, 30], id: 'a' }])
  })

  it('filterByRegion 按 province 过滤', () => {
    const out = filterByRegion(villages, { level: 'province', name: '湖北省' })
    expect(out.length).toBe(villages.length)
    expect(filterByRegion(villages, { level: 'province', name: '河南省' })).toEqual([])
  })

  it('filterByRegion level=country 返回全部', () => {
    expect(filterByRegion(villages, { level: 'country' }).length).toBe(villages.length)
  })

  // —— 覆盖 validateVillages 未测分支 ——
  it('validateVillages 空字符串报错', () => {
    const r = validateVillages([{ id: 'x', name: 'X' }], ['name', 'desc'])
    expect(r.length).toBeGreaterThan(0)
    expect(r[0]).toContain('desc')
  })

  it('validateVillages null 字段报错', () => {
    const r = validateVillages([{ id: 'x', name: null }], ['name'])
    expect(r.length).toBe(1)
  })

  it('validateVillages coord 非 [lng,lat] 报错（长度不为 2）', () => {
    const r = validateVillages([{ id: 'x', name: 'X', coord: [100, 30, 0] }], ['id'])
    expect(r.some((e) => e.includes('coord'))).toBe(true)
  })

  it('validateVillages coord 非数组时报错', () => {
    const r = validateVillages([{ id: 'x', name: 'X', coord: '100,30' }], ['id'])
    expect(r.some((e) => e.includes('coord'))).toBe(true)
  })

  it('validateVillages name 为空时用 id 兜底', () => {
    const r = validateVillages([{ id: 'abc' }], ['name'])
    expect(r.length).toBe(1)
    expect(r[0]).toContain('abc')
  })

  it('filterByRegion 未知 level 返回全部', () => {
    const r = filterByRegion(villages, { level: 'unknown', name: 'X' })
    expect(r.length).toBe(villages.length)
  })

  it('filterByRegion null region 返回全部', () => {
    expect(filterByRegion(villages, null).length).toBe(villages.length)
  })

  // —— aggregateByRegion：地图分级填色的区域计数 ——
  const SAMPLE = [
    { id: '1', name: 'a', province: '湖北省', city: '武汉市', district: '江夏区' },
    { id: '2', name: 'b', province: '湖北省', city: '武汉市', district: '黄陂区' },
    { id: '3', name: 'c', province: '湖北省', city: '咸宁市', district: '咸安区' },
    { id: '4', name: 'd', province: '河南省', city: '郑州市', district: '中原区' },
  ]

  it('全国层级按 province 聚合村庄数量', () => {
    const out = aggregateByRegion(SAMPLE, { level: 'country' })
    expect(out).toEqual([
      { name: '湖北省', value: 3 },
      { name: '河南省', value: 1 },
    ])
  })

  it('省层级按 city 聚合，且先按 province 过滤', () => {
    const out = aggregateByRegion(SAMPLE, { level: 'province', name: '湖北省' })
    expect(out).toEqual([
      { name: '武汉市', value: 2 },
      { name: '咸宁市', value: 1 },
    ])
  })

  it('市层级按 district 聚合', () => {
    const out = aggregateByRegion(SAMPLE, { level: 'city', name: '武汉市' })
    expect(out).toEqual([
      { name: '江夏区', value: 1 },
      { name: '黄陂区', value: 1 },
    ])
  })

  it('district（末级）无下级可聚合，返回空数组', () => {
    expect(aggregateByRegion(SAMPLE, { level: 'district', name: '江夏区' })).toEqual([])
  })

  it('缺失聚合字段的村庄被跳过', () => {
    const out = aggregateByRegion([{ id: 'x', name: 'x' }], { level: 'country' })
    expect(out).toEqual([])
  })
})
