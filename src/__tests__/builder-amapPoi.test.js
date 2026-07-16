import { describe, it, expect, vi, beforeEach } from 'vitest'

// mock mapConfig
vi.mock('@/modules/builder/editor/map3d/mapConfig.js', () => ({
  getAmapWebKey: vi.fn(() => 'test-key'),
}))

import { PROVINCE_MAP, normalizeRegion } from '@/modules/builder/editor/map3d/amapPoi.js'

describe('PROVINCE_MAP', () => {
  it('has first entry as "不限" with empty adminCode', () => {
    expect(PROVINCE_MAP[0]).toEqual({ name: '不限', adminCode: '' })
  })

  it('has 35 entries (1 不限 + 34 省级行政区)', () => {
    expect(PROVINCE_MAP).toHaveLength(35)
  })

  it('all entries have name and adminCode', () => {
    for (const entry of PROVINCE_MAP) {
      expect(typeof entry.name).toBe('string')
      expect(typeof entry.adminCode).toBe('string')
    }
  })
})

describe('normalizeRegion', () => {
  it('returns empty string for empty input', () => {
    expect(normalizeRegion('')).toBe('')
  })

  it('formats "云南省普洱市澜沧拉祜族自治县竹塘乡"', () => {
    const result = normalizeRegion('云南省普洱市澜沧拉祜族自治县竹塘乡')
    expect(result).toContain('云南省')
    expect(result).toContain('普洱市')
    expect(result).toContain('澜沧拉祜族自治县')
    expect(result).toContain('竹塘乡')
  })

  it('returns original string when parsing fails', () => {
    expect(normalizeRegion('未知地址')).toBe('未知地址')
  })
})

describe('searchVillages', () => {
  it('throws when amapWebKey is empty', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('')
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    await expect(searchVillages({ name: '竹塘村' })).rejects.toThrow('高德密钥未配置')
  })

  it('returns empty array when API response status is not 1', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('test-key')
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ status: '0', pois: [] }) })
    )
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    const result = await searchVillages({ name: '竹塘村' })
    expect(result).toEqual([])
  })

  it('propagates network errors (matching old tianditu behavior)', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('test-key')
    global.fetch = vi.fn(() => Promise.reject(new Error('network')))
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    // Network errors propagate — VillageSearchField catch block handles them
    await expect(searchVillages({ name: '竹塘村' })).rejects.toThrow('network')
  })
})
