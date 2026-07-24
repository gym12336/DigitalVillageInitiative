import { Router } from 'express'

// 地图 GeoJSON 代理：DataV 对浏览器直连有来源校验（部署到服务器 IP 后返回 403），
// 由后端带 Referer 代拉并内存缓存，前端改走本接口即可绕开 403。
const DATAV_BASE = 'https://geo.datav.aliyun.com/areas_v3/bound/'
// 仅放行 6 位行政区划码 + 可选 _full 的 .json，防止被当作任意 URL 代理（SSRF）。
const FILE_RE = /^\d{6}(_full)?\.json$/

export function makeGeoRouter() {
  const router = Router()
  const cache = new Map() // file -> geojson 对象

  router.get('/:file', async (req, res, next) => {
    const { file } = req.params
    if (!FILE_RE.test(file)) return res.status(400).json({ error: '非法的地图文件名' })

    if (cache.has(file)) {
      res.set('Cache-Control', 'public, max-age=86400')
      return res.json(cache.get(file))
    }

    try {
      const upstream = await fetch(DATAV_BASE + file, {
        headers: { Referer: 'https://datav.aliyun.com/' },
      })
      if (!upstream.ok) return res.status(upstream.status).json({ error: `上游 ${upstream.status}` })
      const geo = await upstream.json()
      cache.set(file, geo)
      res.set('Cache-Control', 'public, max-age=86400')
      res.json(geo)
    } catch (e) {
      next(e)
    }
  })

  return router
}
