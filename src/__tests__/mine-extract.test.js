import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockRequest = vi.hoisted(() => vi.fn())
vi.mock('../modules/practice/mine/api.js', () => ({
  request: mockRequest,
}))

import { localExtract, extractFromText, summarizeCollected } from '../modules/practice/mine/extract.js'

beforeEach(() => {
  vi.clearAllMocks()
})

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

describe('extractFromText（HTTP 路径）', () => {
  it('后端正常返回 → 透传结果', async () => {
    mockRequest.mockResolvedValueOnce({ people: [{ name: '李伯' }], metrics: [], materialHints: [], source: 'ai' })
    const r = await extractFromText('李伯是竹编手艺人')
    expect(r.source).toBe('ai')
    expect(r.people[0].name).toBe('李伯')
  })

  it('后端返回非预期格式 → fallback localExtract', async () => {
    mockRequest.mockResolvedValueOnce({ bad: 'shape' })
    const r = await extractFromText('李伯说：竹编很好。')
    expect(r.source).toBe('template')
  })

  it('网络失败 → fallback localExtract', async () => {
    mockRequest.mockRejectedValueOnce(new Error('fetch failed'))
    const r = await extractFromText('李伯说：好。')
    expect(r.source).toBe('template')
  })

  it('空文本 → 直接返回 empty 不走网络', async () => {
    const r = await extractFromText('   ')
    expect(r.source).toBe('empty')
    expect(mockRequest).not.toHaveBeenCalled()
  })
})

describe('summarizeCollected（HTTP 路径）', () => {
  it('后端正常返回 → 透传', async () => {
    mockRequest.mockResolvedValueOnce({ summary: '成果显著', highlights: ['a'], source: 'ai' })
    const r = await summarizeCollected({ people: [{ name: 'x' }] })
    expect(r.summary).toBe('成果显著')
  })

  it('后端返回非预期格式 → 兜底', async () => {
    mockRequest.mockResolvedValueOnce({ no: 'summary' })
    const r = await summarizeCollected({ people: [{ name: 'x' }] })
    expect(r.source).toBe('error')
  })

  it('网络失败 → 兜底', async () => {
    mockRequest.mockRejectedValueOnce(new Error('offline'))
    const r = await summarizeCollected({ people: [{ name: 'x' }] })
    expect(r.source).toBe('error')
  })
})
