import { describe, it, expect } from 'vitest'
import {
  MERGE_FIELDS,
  mergeEntity,
  dedupeByName,
  isNumStr,
  toComparison,
  toKpi,
  groupMetricsByCategory,
} from '@/modules/practice/mine/collected.js'

describe('mergeEntity —— 保留非空字段合并', () => {
  it('keep 已有字段不被 dup 覆盖', () => {
    const keep = { name: '张三', role: '书记', quote: '' }
    mergeEntity(keep, { name: '张三', role: '村长', quote: '你好' }, MERGE_FIELDS.people)
    expect(keep.role).toBe('书记') // 不覆盖
    expect(keep.quote).toBe('你好') // 空的补上
  })

  it('keep 空字段用 dup 非空值补齐', () => {
    const keep = { name: '李四', role: '', story: '' }
    mergeEntity(keep, { name: '李四', role: '匠人', story: '竹编传承' }, MERGE_FIELDS.people)
    expect(keep.role).toBe('匠人')
    expect(keep.story).toBe('竹编传承')
  })

  it('dup 字段也为空时保持 keep 不变', () => {
    const keep = { name: '王五', role: '' }
    mergeEntity(keep, { name: '王五', role: '' }, MERGE_FIELDS.people)
    expect(keep.role).toBe('')
  })

  it('metrics 的 isHighlight 布尔字段：dup 为真则置真', () => {
    const keep = { name: '收入', after: '100', isHighlight: false }
    mergeEntity(keep, { name: '收入', after: '200', isHighlight: true }, MERGE_FIELDS.metrics)
    expect(keep.after).toBe('100') // 非空不覆盖
    expect(keep.isHighlight).toBe(true) // 布尔补真
  })

  it('不在字段表内的字段不参与合并', () => {
    const keep = { name: '甲', role: '', extra: 'X' }
    mergeEntity(keep, { name: '甲', role: '乙', extra: 'Y' }, MERGE_FIELDS.people)
    expect(keep.extra).toBe('X') // extra 不在白名单，不动
  })
})

describe('dedupeByName —— 同名去重合并', () => {
  it('同名项合并为一条，保留末条并被前者非空字段补齐（与原 dedupeBy 一致）', () => {
    const list = [
      { name: '张三', role: '书记', quote: '' },
      { name: '张三', role: '村长', quote: '你好' },
      { name: '李四', role: '会计', quote: '' },
    ]
    const removed = dedupeByName(list, MERGE_FIELDS.people)
    expect(removed).toBe(1)
    expect(list).toHaveLength(2)
    // 保留末条同名项（村长），其空字段不被前者已有值覆盖
    const zhang = list.find(x => x.name === '张三')
    expect(zhang.role).toBe('村长') // 末条优先，不被"书记"覆盖
    expect(zhang.quote).toBe('你好') // 末条自身已有
  })

  it('无重复时返回 0 且列表不变', () => {
    const list = [{ name: 'A' }, { name: 'B' }]
    expect(dedupeByName(list, MERGE_FIELDS.people)).toBe(0)
    expect(list).toHaveLength(2)
  })

  it('三条同名合并成一条', () => {
    const list = [
      { name: '产量', after: '', unit: '', category: '' },
      { name: '产量', after: '50', unit: '', category: '' },
      { name: '产量', after: '', unit: '吨', category: '农业' },
    ]
    const removed = dedupeByName(list, MERGE_FIELDS.metrics)
    expect(removed).toBe(2)
    expect(list).toHaveLength(1)
    expect(list[0].after).toBe('50')
    expect(list[0].unit).toBe('吨')
    expect(list[0].category).toBe('农业')
  })
})

describe('isNumStr', () => {
  it('识别数字字符串', () => {
    expect(isNumStr('100')).toBe(true)
    expect(isNumStr('3.14')).toBe(true)
    expect(isNumStr('0')).toBe(true)
  })
  it('空值/非数字为 false', () => {
    expect(isNumStr('')).toBe(false)
    expect(isNumStr('  ')).toBe(false)
    expect(isNumStr('abc')).toBe(false)
    expect(isNumStr(null)).toBe(false)
    expect(isNumStr(undefined)).toBe(false)
  })
})

describe('toComparison —— 前后对比条目', () => {
  it('计算百分比与增量标签（上升）', () => {
    const c = toComparison({ name: '收入', unit: '万', before: '50', after: '100' })
    expect(c.beforePct).toBe(50)
    expect(c.afterPct).toBe(100)
    expect(c.up).toBe(true)
    expect(c.down).toBe(false)
    expect(c.deltaLabel).toBe('▲ +50万')
  })
  it('下降与持平', () => {
    expect(toComparison({ name: 'x', before: '100', after: '60' }).deltaLabel).toBe('▼ 40')
    expect(toComparison({ name: 'x', before: '30', after: '30' }).deltaLabel).toBe('持平')
  })
})

describe('toKpi —— KPI 条目', () => {
  it('after 优先取值', () => {
    expect(toKpi({ name: 'x', after: '80', before: '10' }).value).toBe(80)
  })
  it('无 after 时取 before', () => {
    expect(toKpi({ name: 'x', after: '', before: '10' }).value).toBe(10)
  })
})

describe('groupMetricsByCategory —— 按分类分组', () => {
  it('分组、未分类置底、只纳入有数字的指标', () => {
    const groups = groupMetricsByCategory([
      { name: '产量', before: '10', after: '20', category: '农业' },
      { name: '游客', before: '', after: '500', category: '旅游' },
      { name: '无数据', before: '', after: '', category: '农业' }, // 排除
      { name: '杂项', before: '1', after: '2', category: '' }, // → 未分类
    ])
    const cats = groups.map(g => g.cat)
    expect(cats).toEqual(['农业', '旅游', '未分类']) // 未分类置底
    const nong = groups.find(g => g.cat === '农业')
    expect(nong.cmpItems).toHaveLength(1) // 产量有前后对比
    expect(nong.kpiItems).toHaveLength(1) // 无数据被排除
    const lvyou = groups.find(g => g.cat === '旅游')
    expect(lvyou.cmpItems).toHaveLength(0) // 游客只有 after，无对比
    expect(lvyou.kpiItems).toHaveLength(1)
  })
})

