import { describe, it, expect, vi } from 'vitest'
import { getElevation, getElevationBatch, ElevationError } from '../../server/lib/elevation.js'

describe('elevation.getElevation', () => {
  it('坐标缺失 → 返回 null source:none', async () => {
    const r = await getElevation(null, null, { fetch: vi.fn() })
    expect(r.altitude).toBeNull()
    expect(r.source).toBe('none')
  })

  it('无任何 API key → 返回 error 信息', async () => {
    const r = await getElevation(120.1, 30.2, { amapKey: '', tencentKey: '', fetch: vi.fn() })
    expect(r.source).toBe('none')
    expect(r.error).toContain('未配置')
  })

  it('高德 API 正常返回（regeo）→ 含 address 字段', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: '1',
        regeocode: { formatted_address: '浙江省杭州市西湖区' },
      }),
    })
    const r = await getElevation(120.1, 30.2, { amapKey: 'amap-key', tencentKey: '', fetch: fetchImpl })
    expect(r.source).toBe('amap_regeo')
    expect(r.address).toBe('浙江省杭州市西湖区')
  })

  it('高德 API HTTP 错误 → 尝试腾讯 fallback', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 0, results: [{ elevation: 150 }] }),
      })
    const r = await getElevation(120.1, 30.2, { amapKey: 'a', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('tencent_map')
    expect(r.altitude).toBe(150)
  })

  it('两个 API 都失败 → 返回 error 合并信息', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce(new Error('refused'))
    const r = await getElevation(120.1, 30.2, { amapKey: 'a', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('none')
    expect(r.error).toContain('高德')
    expect(r.error).toContain('腾讯')
  })

  it('腾讯返回 elevation=-9999 → altitude 为 null', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0, results: [{ elevation: -9999 }] }),
    })
    const r = await getElevation(120.1, 30.2, { amapKey: '', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('tencent_map')
    expect(r.altitude).toBeNull()
  })
})

describe('elevation.getElevationBatch', () => {
  it('批量 5 点、并发 2 → 分 3 批', async () => {
    const points = [{ lng: 120, lat: 30 }, { lng: 121, lat: 31 }, { lng: 122, lat: 32 }, { lng: 123, lat: 33 }, { lng: 124, lat: 34 }]
    let callCount = 0
    const fetchImpl = vi.fn().mockImplementation(() => {
      callCount++
      return Promise.resolve({
        ok: true,
        json: async () => ({
          status: '1',
          regeocode: { formatted_address: 'addr' },
        }),
      })
    })
    const results = await getElevationBatch(points, { amapKey: 'a', tencentKey: '', fetch: fetchImpl, concurrency: 2 })
    expect(results).toHaveLength(5)
    expect(callCount).toBe(5)
  })

  it('某点失败 → 标记 source:error，不中断批次', async () => {
    const points = [{ lng: 120, lat: 30 }, { lng: 121, lat: 31 }]
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: '1', regeocode: { formatted_address: 'addr' } }),
      })
    const results = await getElevationBatch(points, { amapKey: 'a', tencentKey: '', fetch: fetchImpl, concurrency: 2 })
    expect(results[0].source).toBe('error')
    expect(results[1].source).toBe('amap_regeo')
  })

  it('空数组 → 返回空数组', async () => {
    const results = await getElevationBatch([], { fetch: vi.fn() })
    expect(results).toEqual([])
  })
})
