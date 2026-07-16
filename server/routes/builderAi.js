// 编辑台 AI 路由：材料索引 + 组件深度提取。全部需登录。
import { Router } from 'express'
import { makeAuth } from '../middleware/auth.js'
import { indexMaterial, extractForComponent, generateText } from '../services/builderAiService.js'
import * as dossierSvc from '../services/dossierService.js'
import { httpError } from '../lib/validate.js'

export function makeBuilderAiRouter(db, secret) {
  const router = Router()
  router.use(makeAuth(secret, db))

  // 对单份材料做 AI 索引。body: { rawText, fileName }
  router.post('/index-material', async (req, res, next) => {
    try {
      const { rawText, fileName } = req.body || {}
      if (!String(rawText || '').trim()) throw httpError(400, '缺少待索引文本')
      const result = await indexMaterial(String(rawText), String(fileName || ''))
      res.json(result)
    } catch (e) {
      next(e)
    }
  })

  // 从档案材料中为指定组件类型做深度提取。body: { dossierId, componentType, chartType?, intent? }
  router.post('/extract', async (req, res, next) => {
    try {
      const { dossierId, componentType, chartType, intent } = req.body || {}
      if (!dossierId) throw httpError(400, '缺少 dossierId')
      if (!componentType) throw httpError(400, '缺少 componentType')

      // 查档，取 materials。getForUser 返回 JSON.parse(row.payload)，
      // payload 列存储的是完整 dossier JSON，collected 在顶层。
      const dossier = dossierSvc.getForUser(db, req.user, String(dossierId))
      const materials = dossier?.collected?.materials || []

      const result = await extractForComponent(String(componentType), materials, {
        chartType: chartType || undefined,
        intent: intent || undefined,
        columns: req.body.columns || undefined,
        rows: req.body.rows || undefined,
      })
      res.json(result)
    } catch (e) {
      next(e)
    }
  })

  // 根据用户意图 + 档案材料生成 3 个文本方案。body: { dossierId, intent }
  router.post('/generate-text', async (req, res, next) => {
    try {
      const { dossierId, intent } = req.body || {}
      if (!dossierId) throw httpError(400, '缺少 dossierId')
      if (!intent || !String(intent).trim()) throw httpError(400, '缺少 intent')

      const dossier = dossierSvc.getForUser(db, req.user, String(dossierId))
      const materials = dossier?.collected?.materials || []

      const result = await generateText(String(intent).trim(), materials)
      res.json(result)
    } catch (e) {
      next(e)
    }
  })

  return router
}
