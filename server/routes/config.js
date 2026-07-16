import { Router } from 'express'

export function makeConfigRouter() {
  const router = Router()

  router.get('/', (_req, res) => {
    res.json({
      amapJsKey: process.env.AMAP_JS_KEY || '',
      amapWebKey: process.env.AMAP_WEB_KEY || '',
      amapSecurityJsCode: process.env.AMAP_SECURITY_JS_CODE || '',
    })
  })

  return router
}
