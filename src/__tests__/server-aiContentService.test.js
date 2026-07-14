import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock deepseek before importing the service
vi.mock('../../server/lib/deepseek.js', () => ({
  chatJSON: vi.fn(),
  NoKeyError: class NoKeyError extends Error { constructor() { super('DEEPSEEK_API_KEY 未配置'); this.name = 'NoKeyError' } },
  DeepseekError: class DeepseekError extends Error { constructor(m) { super(m); this.name = 'DeepseekError' } },
}))

vi.mock('../../server/lib/rateLimiter.js', () => ({
  getDefaultBucket: () => ({ acquire: vi.fn().mockResolvedValue(undefined), _refill: vi.fn(), _drain: vi.fn() }),
  TokenBucket: vi.fn(),
}))

vi.mock('../../server/lib/elevation.js', () => ({
  getElevation: vi.fn().mockResolvedValue({ altitude: 200, source: 'tencent_map' }),
}))

import { chatJSON } from '../../server/lib/deepseek.js'
import { generateIntro, generateFacts, generateTags, shouldSkipForManual, enrichAll } from '../../server/services/aiContentService.js'
import { getElevation } from '../../server/lib/elevation.js'

beforeEach(() => { vi.clearAllMocks() })

describe('aiContentService.generateIntro', () => {
  it('正常返回 → 含 intro/highlights/confidence/_meta', async () => {
    chatJSON.mockResolvedValueOnce({ intro: '美丽村庄介绍', highlights: ['古树', '宗祠'], confidence: 0.85 })
    const r = await generateIntro({ name: '桃花村', province: '浙江' })
    expect(r.intro).toBe('美丽村庄介绍')
    expect(r.highlights).toEqual(['古树', '宗祠'])
    expect(r.confidence).toBe(0.85)
    expect(r._meta.source).toBe('auto')
    expect(r._meta.generator).toBe('generateIntro')
  })

  it('LLM 返回缺字段 → 降级为空串/空数组', async () => {
    chatJSON.mockResolvedValueOnce({})
    const r = await generateIntro({ name: 'x' })
    expect(r.intro).toBe('')
    expect(r.highlights).toEqual([])
    expect(r.confidence).toBe(0.7) // default
  })
})

describe('aiContentService.generateFacts', () => {
  it('有 coord → 先调 elevation 再调 LLM', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: 180, source: 'ai_guess', confidence: 0.5 },
      foundedYear: { value: 1368, display: '明洪武元年', confidence: 0.7 },
      foundedDynasty: { value: '明', confidence: 0.7 },
      mainSurnames: { value: ['张', '李'], confidence: 0.6 },
      households: { value: 200, confidence: 0.4 },
      population: { value: 800, confidence: 0.4 },
      areaKm2: { value: 3.5, confidence: 0.5 },
    })
    const r = await generateFacts({ name: 'x', coord: [120.1, 30.2] })
    expect(getElevation).toHaveBeenCalledWith(120.1, 30.2, expect.any(Object))
    expect(r.altitude).toBeDefined()
    expect(r.foundedYear.value).toBe(1368)
    expect(r._meta.source).toBe('auto')
  })

  it('无 coord → 不调 elevation', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 },
      foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 },
      mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 },
      population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    const r = await generateFacts({ name: 'x' })
    expect(getElevation).not.toHaveBeenCalled()
    expect(r.overallConfidence).toBeGreaterThan(0)
  })

  it('elevation 失败 → 不阻塞，LLM 仍执行', async () => {
    getElevation.mockRejectedValueOnce(new Error('timeout'))
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 },
      foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 },
      mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 },
      population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    const r = await generateFacts({ name: 'x', coord: [120, 30] })
    expect(r._meta.source).toBe('auto')
  })
})

describe('aiContentService.shouldSkipForManual', () => {
  it('source=manual → true', () => {
    expect(shouldSkipForManual({ source: 'manual' })).toBe(true)
  })

  it('source=auto → false', () => {
    expect(shouldSkipForManual({ source: 'auto' })).toBe(false)
  })

  it('null/undefined → false', () => {
    expect(shouldSkipForManual(null)).toBe(false)
    expect(shouldSkipForManual(undefined)).toBe(false)
  })
})

describe('aiContentService.generateTags', () => {
  it('正常返回 → 六大类齐全', async () => {
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 0.9, tags: ['竹编', '剪纸'], confidence: 0.85 },
      '生态类': { score: 0.5, tags: [], confidence: 0.3 },
      '产业类': { score: 0.4, tags: [], confidence: 0.3 },
      '历史类': { score: 0.3, tags: [], confidence: 0.3 },
      '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
      '美食类': { score: 0.3, tags: [], confidence: 0.3 },
      overallConfidence: 0.6,
    })
    const r = await generateTags({ name: 'x' })
    expect(r['文化类'].score).toBe(0.9)
    expect(r['文化类'].tags[0].name).toBe('竹编')
    expect(r.overallConfidence).toBe(0.6)
  })

  it('缺某类 → 补默认值', async () => {
    chatJSON.mockResolvedValueOnce({ '文化类': { score: 0.8, tags: ['a'], confidence: 0.8 } })
    const r = await generateTags({ name: 'x' })
    expect(r['生态类'].score).toBe(0.3)
    expect(r['美食类'].tags).toEqual([])
  })

  it('tags 中字符串自动转 {name, reason:""}', async () => {
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 0.8, tags: ['竹编', { name: '剪纸', reason: '非遗' }], confidence: 0.8 },
      '生态类': { score: 0.5, tags: [], confidence: 0.3 },
      '产业类': { score: 0.4, tags: [], confidence: 0.3 },
      '历史类': { score: 0.3, tags: [], confidence: 0.3 },
      '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
      '美食类': { score: 0.3, tags: [], confidence: 0.3 },
    })
    const r = await generateTags({ name: 'x' })
    expect(r['文化类'].tags[0]).toEqual({ name: '竹编', reason: '' })
    expect(r['文化类'].tags[1].reason).toBe('非遗')
  })
})

describe('aiContentService.enrichAll', () => {
  it('全部字段生成成功', async () => {
    chatJSON
      .mockResolvedValueOnce({ intro: 'intro text', highlights: [], confidence: 0.8 })
      .mockResolvedValueOnce({
        altitude: { value: null, confidence: 0.3 },
        foundedYear: { value: null, confidence: 0.3 },
        foundedDynasty: { value: null, confidence: 0.3 },
        mainSurnames: { value: [], confidence: 0.3 },
        households: { value: null, confidence: 0.2 },
        population: { value: null, confidence: 0.2 },
        areaKm2: { value: null, confidence: 0.2 },
      })
      .mockResolvedValueOnce({
        '文化类': { score: 0.8, tags: [], confidence: 0.8 },
        '生态类': { score: 0.5, tags: [], confidence: 0.3 },
        '产业类': { score: 0.4, tags: [], confidence: 0.3 },
        '历史类': { score: 0.3, tags: [], confidence: 0.3 },
        '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
        '美食类': { score: 0.3, tags: [], confidence: 0.3 },
      })
    const r = await enrichAll({ name: 'x' })
    expect(r.intro).not.toBeNull()
    expect(r.facts).not.toBeNull()
    expect(r.tags).not.toBeNull()
    expect(r.skipped.length).toBe(0)
  })

  it('intro 已有人工编辑（>100 字且非 auto）→ 跳过', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 }, foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 }, mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 }, population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 1, tags: [], confidence: 1 }, '生态类': { score: 1, tags: [], confidence: 1 },
      '产业类': { score: 1, tags: [], confidence: 1 }, '历史类': { score: 1, tags: [], confidence: 1 },
      '民俗类': { score: 1, tags: [], confidence: 1 }, '美食类': { score: 1, tags: [], confidence: 1 },
    })
    const r = await enrichAll({ name: 'x', intro: 'A'.repeat(200) })
    expect(r.intro).toBeNull()
    expect(r.skipped).toContain('intro')
  })

  it('某字段生成失败 → 记 error 不抛', async () => {
    chatJSON.mockRejectedValueOnce(new Error('timeout')) // intro fails
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 }, foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 }, mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 }, population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 1, tags: [], confidence: 1 }, '生态类': { score: 1, tags: [], confidence: 1 },
      '产业类': { score: 1, tags: [], confidence: 1 }, '历史类': { score: 1, tags: [], confidence: 1 },
      '民俗类': { score: 1, tags: [], confidence: 1 }, '美食类': { score: 1, tags: [], confidence: 1 },
    })
    const r = await enrichAll({ name: 'x' })
    expect(r.intro.error).toBe('timeout')
    expect(r.facts).not.toBeNull()
  })
})
