// 前端 AI 数据管线：调后端 builder-ai API，管理会话级缓存。
// 同一 dossierId + componentType 的结果在会话内只调一次后端。

import { request } from '../../practice/mine/api.js'

// 会话级缓存
const _cache = new Map()

function cacheKey(dossierId, componentType) {
  return `${dossierId}::${componentType}`
}

/**
 * 从档案材料中为指定组件类型提取结构化数据。
 * 结果缓存至会话，同一场编辑只跑一次（仅无 intent 时缓存）。
 * @param {string} dossierId
 * @param {'chart'|'text'|'datatable'} componentType
 * @param {object} [opts]
 * @param {string} [opts.chartType] - 图表子类型
 * @param {string} [opts.intent] - 用户意图
 * @returns {Promise<{extracted: object, _meta: object, source: string, error?: string}>}
 */
export async function extractForComponent(dossierId, componentType, opts = {}) {
  const key = cacheKey(dossierId, componentType)
  // 有 intent 时不走缓存（每次意图不同）
  if (!opts.intent && _cache.has(key)) return _cache.get(key)

  try {
    const result = await request('/api/builder-ai/extract', {
      method: 'POST',
      body: {
        dossierId,
        componentType,
        chartType: opts.chartType || undefined,
        intent: opts.intent || undefined,
        columns: opts.columns || undefined,
        rows: opts.rows || undefined,
      },
    })
    // 只缓存无 intent 的成功结果
    if (!opts.intent && result.source === 'ai') {
      _cache.set(key, result)
    }
    return result
  } catch (e) {
    return {
      extracted: {},
      _meta: { extractedAt: new Date().toISOString(), model: '', sourcesUsed: 0 },
      source: 'error',
      error: e?.message || '网络错误',
    }
  }
}

/** 清除所有缓存（切换档案时调用）。 */
export function clearCache() {
  _cache.clear()
}

/** 检查缓存中是否有结果。 */
export function hasCache(dossierId, componentType) {
  return _cache.has(cacheKey(dossierId, componentType))
}

/**
 * 根据用户意图 + 档案材料生成 3 个文本方案（不缓存，每次都是新的意图）。
 * @param {string} dossierId
 * @param {string} intent
 * @returns {Promise<{options: string[], _meta: object, source: string, error?: string}>}
 */
export async function generateText(dossierId, intent) {
  try {
    const result = await request('/api/builder-ai/generate-text', {
      method: 'POST',
      body: { dossierId, intent },
    })
    return result
  } catch (e) {
    return {
      options: [],
      _meta: { generatedAt: new Date().toISOString(), model: '', sourcesUsed: 0 },
      source: 'error',
      error: e?.message || '网络错误',
    }
  }
}
