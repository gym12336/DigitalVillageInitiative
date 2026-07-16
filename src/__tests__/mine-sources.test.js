import { describe, it, expect, vi } from 'vitest'

// Mock the data imports and API
vi.mock('@/api/villages.js', () => ({ fetchAllVillages: vi.fn() }))
vi.mock('@/modules/practice/practice-data.json', () => ({ default: { results: [{ id: 'r1' }] } }))
vi.mock('@/modules/voice/voice-data.json', () => ({ default: { demands: [{ id: 'd1' }] } }))
vi.mock('@/modules/guide/guide-data.json', () => ({ default: { chapters: [] } }))

import { getRetrievalSources } from '@/modules/practice/mine/sources.js'
import { fetchAllVillages } from '@/api/villages.js'

describe('sources.getRetrievalSources', () => {
  it('首次调用 fetch，二次走缓存', async () => {
    fetchAllVillages.mockResolvedValueOnce([{ id: 'v1', name: '桃花村' }])
    const sources = await getRetrievalSources()
    expect(fetchAllVillages).toHaveBeenCalledTimes(1)
    expect(sources.villages).toEqual([{ id: 'v1', name: '桃花村' }])
    expect(sources.results).toBeDefined()
    expect(sources.demands).toBeDefined()
    expect(sources.guide).toBeDefined()

    // 二次调用 → 走缓存，不调 fetchAllVillages
    const sources2 = await getRetrievalSources()
    expect(fetchAllVillages).toHaveBeenCalledTimes(1)
    expect(sources2.villages).toEqual([{ id: 'v1', name: '桃花村' }])
  })
})
