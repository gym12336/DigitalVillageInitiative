import { describe, it, expect, vi } from 'vitest'
import { createGeoLoader } from '@/lib/geoLoader.js'

describe('geoLoader', () => {
  it('成功拉取并按 adcode 缓存（第二次不再请求）', async () => {
    const fake = { type: 'FeatureCollection', features: [] }
    const fetcher = vi.fn().mockResolvedValue(fake)
    const loader = createGeoLoader({ fetcher })
    const a = await loader.load('420000')
    const b = await loader.load('420000')
    expect(a).toBe(fake)
    expect(b).toBe(fake)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('拉取失败返回 null 且不抛出，记录失败 adcode', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('network'))
    const errs = []
    const loader = createGeoLoader({ fetcher, onError: (adcode) => errs.push(adcode) })
    const r = await loader.load('999999')
    expect(r).toBe(null)
    expect(errs).toEqual(['999999'])
  })

  it('_full 失败时回退到自身边界（末级区县无下级数据）', async () => {
    const self = { type: 'FeatureCollection', features: [{ properties: { name: '朝阳区' } }] }
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new Error('404 no _full'))
      .mockResolvedValueOnce(self)
    const loader = createGeoLoader({ fetcher })
    const r = await loader.load('110105')
    expect(r).toBe(self)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('全国地图优先加载本地首屏兜底资源', async () => {
    const local = { type: 'FeatureCollection', features: [{ properties: { name: '北京', adcode: 110000 } }] }
    const fetcher = vi.fn().mockResolvedValue(local)
    const loader = createGeoLoader({ fetcher })
    const r = await loader.load('100000')
    expect(r).toBe(local)
    expect(fetcher).toHaveBeenCalledWith('/geo/100000_full.json')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('urlFor 生成 DataV 地址', () => {
    const loader = createGeoLoader({ fetcher: vi.fn() })
    expect(loader.urlFor('420000')).toContain('420000_full.json')
  })

  // —— 补充未覆盖的分支 ——

  it('本地资源失败 → 回退到在线数据源', async () => {
    const online = { type: 'FeatureCollection', features: [{ properties: { name: '在线' } }] }
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(new Error('本地文件不存在'))
      .mockResolvedValueOnce(online)
    const loader = createGeoLoader({ fetcher })
    const r = await loader.load('100000')
    expect(r).toBe(online)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls[0][0]).toBe('/geo/100000_full.json')
  })

  it('onError 未提供 → 用 console.error 兜底不抛', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetcher = vi.fn().mockRejectedValue(new Error('both fail'))
    const loader = createGeoLoader({ fetcher })
    const r = await loader.load('999999')
    expect(r).toBe(null)
    expect(consoleSpy).toHaveBeenCalled()
    consoleSpy.mockRestore()
  })

  it('defaultFetcher 通路 → 正常 fetch', async () => {
    // 不注入 fetcher，让 createGeoLoader 用内置 defaultFetcher
    // 但我们用 mock fetch 来控制行为
    const geo = { type: 'FeatureCollection', features: [] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => geo,
    }))
    const loader = createGeoLoader({ localFull: {} })
    const r = await loader.load('420000')
    expect(r).toBe(geo)
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('420000_full.json'))
  })
})
