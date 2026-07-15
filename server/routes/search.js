// server/routes/search.js
// 联网搜索路由：POST /api/search/web，需登录。
import { Router } from 'express'
import { makeAuth } from '../middleware/auth.js'
import { chatJSON } from '../lib/deepseek.js'
import { httpError, validateKeywordsRequest } from '../lib/validate.js'
import { searchVillage } from '../services/searchService.js'

/**
 * @param {object} deps - { db, secret, searchServiceImpl? }
 */
export function makeSearchRouter(db, secret, searchServiceImpl) {
  const router = Router()
  router.use(makeAuth(secret, db))

  const search = searchServiceImpl || searchVillage

  router.post('/web', async (req, res, next) => {
    try {
      const { village, idea } = req.body || {}
      if (!village || typeof village !== 'string' || !village.trim()) {
        throw httpError(400, '缺少目标村名称')
      }
      const { results, overview } = await search({
        village: village.trim(),
        idea: typeof idea === 'string' ? idea : '',
      })
      res.json({ results, overview: overview || null })
    } catch (e) {
      next(e)
    }
  })

  const KEYWORDS_SYSTEM = [
    '你是搜索关键词提取助手。用户用一句话描述乡村实践 idea，你提取用于搜索匹配的关键词。',
    '要求：',
    '- 识别村名（保留全称，如"陈家铺村"）、产品/手艺、活动类型、产业方向',
    '- 同义/近义表述也要给出（如 idea 说"卖出去"，补充"电商""品牌""销售"）',
    '- 每个关键词 2~8 个字，共 5~15 个',
    '- 严格返回 JSON：{ "keywords": ["词1", "词2", ...] }',
    '- 不要输出任何 JSON 以外的内容',
  ].join('\n')

  router.post('/keywords', async (req, res, next) => {
    try {
      const { idea } = validateKeywordsRequest(req.body || {})
      let keywords = []
      try {
        const result = await chatJSON({
          system: KEYWORDS_SYSTEM,
          user: `idea：${idea}`,
          maxTokens: 300,
          temperature: 0.2,
        })
        if (Array.isArray(result?.keywords)) {
          keywords = result.keywords
            .filter((w) => typeof w === 'string' && w.trim().length >= 2)
            .map((w) => w.trim())
            .slice(0, 15)
        }
      } catch {
        // 无 key / 超时 / 坏输出 → keywords 保持空数组，前端走 n-gram 兜底
      }
      res.json({ keywords })
    } catch (e) {
      next(e)
    }
  })

  return router
}
