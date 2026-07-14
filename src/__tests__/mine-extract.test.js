import { describe, it, expect } from 'vitest'
import { localExtract } from '../modules/practice/mine/extract.js'

describe('extract.localExtract（离线兜底）', () => {
  it('空文本 → source:empty', () => {
    const r = localExtract('   ')
    expect(r.source).toBe('empty')
    expect(r.people).toEqual([])
  })

  it('从「X说：…」抽人物与引语', () => {
    const r = localExtract('李伯说这门竹编手艺不能断，要传下去。')
    expect(r.source).toBe('template')
    expect(r.people.length).toBeGreaterThanOrEqual(1)
    expect(r.people[0].name).toBe('李伯')
    expect(r.people[0].quote).toContain('竹编')
    expect(r.people[0].source).toBe('auto')
  })

  it('从「指标 数值 单位」抽指标', () => {
    const r = localExtract('走访后月销售额5000元，合作农户12户。')
    const names = r.metrics.map((m) => m.name)
    expect(names.some((n) => n.includes('销售'))).toBe(true)
    const sale = r.metrics.find((m) => m.name.includes('销售'))
    expect(sale.value).toBe('5000')
    expect(sale.unit).toBe('元')
  })

  it('同名人物去重', () => {
    const r = localExtract('王姐说今年收成好。王姐提到明年想扩种。')
    const wang = r.people.filter((p) => p.name === '王姐')
    expect(wang.length).toBe(1)
  })

  it('识别「李伯说：xxx」→ 提取人物+引语', () => {
    const r = localExtract('李伯说：这门手艺不能断，得传下去。')
    expect(r.people).toHaveLength(1)
    expect(r.people[0].name).toBe('李伯')
    expect(r.people[0].quote).toContain('这门手艺')
  })

  it('识别「王姐提到：xxx」→ 提取人物+引语', () => {
    const r = localExtract('王姐提到：今年月销售额达到了5000元。')
    expect(r.people.some(p => p.name === '王姐')).toBe(true)
  })

  it('识别指标 → 「月销售额 5000 元」', () => {
    const r = localExtract('月销售额 5000 元，比去年翻了一番。')
    expect(r.metrics.some(m => m.name === '月销售额')).toBe(true)
  })

  it('识别指标 → 「受益学生 30 人」', () => {
    const r = localExtract('受益学生 30 人，开了 5 门课。')
    expect(r.metrics.some(m => m.name === '受益学生' && m.value === '30')).toBe(true)
  })

  it('同名人物去重（多种引述动词）', () => {
    const r = localExtract('李伯说：好。李伯表示：很好。李伯提到：非常好。')
    expect(r.people.filter(p => p.name === '李伯')).toHaveLength(1)
  })

  it('同指标名去重', () => {
    const r = localExtract('月销售额 5000 元，月销售额 6000 元')
    expect(r.metrics.filter(m => m.name === '月销售额')).toHaveLength(1)
  })

  it('null → source:empty 不抛', () => {
    expect(() => localExtract(null)).not.toThrow()
  })

  it('source 为 template（非 ai）', () => {
    const r = localExtract('李伯说：好。月销售额 5000 元。')
    expect(r.source).toBe('template')
  })

  it('超 10 人 → 截断', () => {
    const r = localExtract('赵伯说：好。钱伯说：好。孙伯说：好。李伯说：好。周伯说：好。吴伯说：好。郑伯说：好。王伯说：好。冯伯说：好。陈伯说：好。褚伯说：好。卫伯说：好。蒋伯说：好。沈伯说：好。韩伯说：好。')
    expect(r.people.length).toBeLessThanOrEqual(10)
  })
})
