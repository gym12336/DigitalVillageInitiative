import { describe, it, expect, vi } from 'vitest'
import { summarize } from '../../server/services/practiceSummaryService.js'

// Mock rateLimiter
vi.mock('../../server/lib/rateLimiter.js', () => ({
  getDefaultBucket: () => ({ acquire: vi.fn().mockResolvedValue(undefined) }),
}))

describe('practiceSummaryService.summarize', () => {
  it('空数据 → 返回 source:empty 不调 LLM', async () => {
    const chatImpl = vi.fn()
    const r = await summarize({}, { chatImpl })
    expect(r.source).toBe('empty')
    expect(r.summary).toBe('')
    expect(chatImpl).not.toHaveBeenCalled()
  })

  it('有人物数据 → 调 LLM 并规范化', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: '本次实践成果显著。',
      highlights: ['亮点一', '亮点二', '', '亮点三'],
    })
    const r = await summarize({
      people: [{ name: '张三' }],
      metricValues: [],
      materials: [],
    }, { chatImpl })
    expect(r.source).toBe('ai')
    expect(r.summary).toBe('本次实践成果显著。')
    expect(r.highlights).toEqual(['亮点一', '亮点二', '亮点三'])
  })

  it('有指标数据 → 调 LLM', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: '指标完成良好。',
      highlights: [],
    })
    const r = await summarize({
      people: [],
      metricValues: [{ name: '销售额', before: '100', after: '500' }],
      materials: [],
    }, { chatImpl })
    expect(r.source).toBe('ai')
    expect(chatImpl).toHaveBeenCalled()
  })

  it('LLM 抛错 → 兜底 source:error', async () => {
    const chatImpl = vi.fn().mockRejectedValue(new Error('timeout'))
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.source).toBe('error')
  })

  it('LLM 返回非对象 → 兜底 source:error', async () => {
    const chatImpl = vi.fn().mockResolvedValue('not object')
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.source).toBe('error')
  })

  it('highlights 超 8 条 → 截断到 8', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: 'ok',
      highlights: Array.from({ length: 12 }, (_, i) => `亮点${i + 1}`),
    })
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.highlights).toHaveLength(8)
  })

  it('highlights 非数组 → 降级为空数组', async () => {
    const chatImpl = vi.fn().mockResolvedValue({ summary: 'ok', highlights: 'not array' })
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.highlights).toEqual([])
  })

  it('带 topic/village → 传入 prompt', async () => {
    const chatImpl = vi.fn().mockResolvedValue({ summary: 'ok', highlights: [] })
    await summarize({
      people: [{ name: 'x' }],
      topic: '非遗',
      village: '桃花村',
    }, { chatImpl })
    const call = chatImpl.mock.calls[0][0]
    expect(call.user).toContain('非遗')
    expect(call.user).toContain('桃花村')
  })

  it('null/undefined 输入 → source:empty', async () => {
    const r = await summarize(null)
    expect(r.source).toBe('empty')
  })
})
