// 编辑台 AI 服务：材料索引 + 深度提取。
// 复用 deepseek.js chatJSON + rateLimiter 令牌桶，遵循 source 三级兜底范式。

import { chatJSON } from '../lib/deepseek.js'
import { getDefaultBucket } from '../lib/rateLimiter.js'
import {
  INDEX_SYSTEM, buildIndexUserPrompt,
  EXTRACT_SYSTEM, buildExtractUserPrompt,
  GENERATE_TEXT_SYSTEM, buildGenerateTextUserPrompt,
  buildExtractDatatableUserPrompt,
} from './prompts/builderAiPrompt.js'

const INDEX_MAX_TOKENS = 600
const EXTRACT_MAX_TOKENS = 2000
const GENERATE_TEXT_MAX_TOKENS = 2000

let _bucket = null
function bucket() {
  if (!_bucket) _bucket = getDefaultBucket()
  return _bucket
}

// ==================== 材料索引 ====================

function emptyIndex(source) {
  return { _index: null, source }
}

/**
 * 对上传的材料文本生成 AI 索引标签。
 * @param {string} rawText - 材料纯文本
 * @param {string} fileName - 文件名
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{_index: object|null, source: string}>}
 */
export async function indexMaterial(rawText, fileName, opts = {}) {
  const clean = String(rawText || '').trim()
  if (!clean) return emptyIndex('empty')

  const chatImpl = opts.chatImpl || chatJSON

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: INDEX_SYSTEM,
      user: buildIndexUserPrompt(clean, String(fileName || '')),
      maxTokens: INDEX_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[builderAi] 材料索引失败：', e?.message || e)
    return emptyIndex('error')
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyIndex('error')

  return {
    _index: {
      topics: Array.isArray(raw.topics) ? raw.topics.map(String).slice(0, 5) : [],
      dataTypes: Array.isArray(raw.dataTypes) ? raw.dataTypes.filter(d => ['narrative', 'tabular'].includes(d)) : [],
      summary: String(raw.summary || '').slice(0, 100),
      hasMetrics: Boolean(raw.hasMetrics),
      hasPeople: Boolean(raw.hasPeople),
      hasEvents: Boolean(raw.hasEvents),
      hasLocations: Boolean(raw.hasLocations),
      suggestedUse: Array.isArray(raw.suggestedUse)
        ? raw.suggestedUse.filter(u => ['chart', 'text', 'timeline', 'sensor', 'datatable', 'image'].includes(u))
        : [],
      confidence: typeof raw.confidence === 'number' ? Math.max(0, Math.min(1, raw.confidence)) : 0.5,
      indexedAt: new Date().toISOString(),
    },
    source: 'ai',
  }
}

// ==================== 深度提取 ====================

function emptyExtract(source) {
  return { extracted: {}, _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: 0 }, source }
}

/**
 * 按图表类型规范化 dataOption 字段，只保留该类型需要的字段。
 */
function normalizeDataOption(chartType, d) {
  const src = String(d._source || '')
  switch (chartType) {
    case 'bar':
    case 'pie':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
    case 'line':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) {
        // 向后兼容旧格式 {label,value}
        if (d.label || d.value) return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
        return null
      }
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
    case 'stacked-bar':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) return null
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
    case 'dumbbell':
      if (!d.label && !d.start && !d.end) return null
      return { label: String(d.label || ''), start: String(d.start || ''), end: String(d.end || ''), _source: src }
    case 'trend-badge':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), change: String(d.change || ''), _source: src }
    case 'radar':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) return null
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
    case 'sankey':
      if (!d.source || !d.target || d.value === undefined) return null
      return { source: String(d.source || ''), target: String(d.target || ''), value: String(d.value || ''), _source: src }
    default:
      // fallback: bar-like
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
  }
}

function normalizeTimelineEvent(d) {
  if (!d.date && !d.title) return null
  return {
    date: String(d.date || ''),
    title: String(d.title || ''),
    description: String(d.description || ''),
    _source: String(d._source || ''),
  }
}

function normalizeLocationEvent(d) {
  if (!d.locationName && !d.eventTitle) return null
  return {
    locationName: String(d.locationName || ''),
    eventTitle: String(d.eventTitle || ''),
    description: String(d.description || ''),
    _source: String(d._source || ''),
  }
}

/**
 * 从档案材料中为指定组件类型提取结构化数据。
 * @param {'chart'|'text'|'timeline'|'map-3d'} componentType
 * @param {Array<{name:string, rawText:string, _index:object|null}>} materials
 * @param {object} [opts]
 * @param {string} [opts.chartType] - 图表子类型（如 dumbbell / stacked-bar），text 忽略
 * @param {string} [opts.intent] - 用户意图描述（优先于全量提取）
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{extracted: object, _meta: object, source: string}>}
 */
export async function extractForComponent(componentType, materials = [], opts = {}) {
  if (!['chart', 'text', 'datatable', 'timeline', 'map-3d'].includes(componentType)) return emptyExtract('empty')

  const list = Array.isArray(materials) ? materials : []
  // rawText 优先，fallback 到 text（兼容旧上传的材料）
  const withText = list.filter(m => {
    const t = (m.rawText || m.text || '')
    return String(t).trim()
  }).map(m => ({ ...m, rawText: m.rawText || m.text || '' }))
  if (!withText.length) return emptyExtract('empty')

  const chatImpl = opts.chatImpl || chatJSON
  const chartType = opts.chartType || 'bar'
  const intent = opts.intent || ''

  // datatable 使用独立的 prompt 和提取逻辑
  if (componentType === 'datatable') {
    const columns = Array.isArray(opts.columns) ? opts.columns.map(String) : []
    const rows = Array.isArray(opts.rows) ? opts.rows.map(r => Array.isArray(r) ? r.map(String) : []) : []
    if (!columns.length || !rows.length) return emptyExtract('empty')

    let raw
    try {
      await bucket().acquire()
      raw = await chatImpl({
        system: EXTRACT_SYSTEM,
        user: buildExtractDatatableUserPrompt(columns, rows, withText),
        maxTokens: EXTRACT_MAX_TOKENS,
      })
    } catch (e) {
      console.warn('[builderAi] 数据表提取失败：', e?.message || e)
      return emptyExtract('error')
    }

    if (!raw || typeof raw !== 'object' || !raw.extracted) return emptyExtract('error')

    const extracted = raw.extracted
    // 合并 AI 返回的行：保留用户第一列原值，单元格优先用 AI 结果
    const mergedRows = rows.map((origRow, i) => {
      const aiRow = (Array.isArray(extracted.rows) && extracted.rows[i]) ? extracted.rows[i] : []
      return origRow.map((cell, ci) => {
        if (ci === 0) return origRow[0]  // 第一列永远保留用户原值
        const aiVal = (aiRow[ci] !== undefined && aiRow[ci] !== null) ? String(aiRow[ci]).trim() : ''
        return aiVal || cell  // AI 有值用 AI，没值保留原值
      })
    })

    return {
      extracted: { rows: mergedRows },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: EXTRACT_SYSTEM,
      user: buildExtractUserPrompt(componentType, withText, chartType, intent),
      maxTokens: EXTRACT_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[builderAi] 深度提取失败：', e?.message || e)
    return emptyExtract('error')
  }

  if (!raw || typeof raw !== 'object' || !raw.extracted) return emptyExtract('error')

  const extracted = raw.extracted

  // 按组件类型规范化
  if (componentType === 'chart') {
    const VALID_TYPES = ['bar', 'pie', 'line', 'stacked-bar', 'dumbbell', 'trend-badge', 'radar', 'sankey']
    const extractedData = {
      suggestedTitle: String(extracted.suggestedTitle || ''),
      suggestedType: VALID_TYPES.includes(extracted.suggestedType) ? extracted.suggestedType : 'bar',
      dataOptions: Array.isArray(extracted.dataOptions)
        ? extracted.dataOptions.map(d => normalizeDataOption(chartType, d)).filter(Boolean)
        : [],
    }
    // 保留雷达图的 dimensions 字段
    if (chartType === 'radar' && Array.isArray(extracted.dimensions) && extracted.dimensions.length) {
      extractedData.dimensions = extracted.dimensions.map(String)
    }
    // 保留叠柱图/折线图的 seriesNames 字段
    if ((chartType === 'stacked-bar' || chartType === 'line') && Array.isArray(extracted.seriesNames) && extracted.seriesNames.length) {
      extractedData.seriesNames = extracted.seriesNames.map(String)
    }
    return {
      extracted: extractedData,
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }

  // componentType === 'timeline'
  if (componentType === 'timeline') {
    const events = Array.isArray(extracted.events)
      ? extracted.events.map(normalizeTimelineEvent).filter(Boolean)
      : []
    return {
      extracted: { events },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: events.length ? 'ai' : 'empty',
    }
  }

  // componentType === 'map-3d'
  if (componentType === 'map-3d') {
    const locationEvents = Array.isArray(extracted.locationEvents)
      ? extracted.locationEvents.map(normalizeLocationEvent).filter(Boolean)
      : []
    return {
      extracted: { locationEvents },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: locationEvents.length ? 'ai' : 'empty',
    }
  }

  // componentType === 'text'
  return {
    extracted: {
      rewrittenOptions: Array.isArray(extracted.rewrittenOptions)
        ? extracted.rewrittenOptions.map(String).filter(s => s.trim()).slice(0, 5)
        : [],
    },
    _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
    source: 'ai',
  }
}

// ==================== 意图驱动文本生成 ====================

function emptyGenerateText(source) {
  return { options: [], _meta: { generatedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: 0 }, source }
}

/**
 * 根据用户意图 + 档案材料生成 3 个文本方案。
 * @param {string} intent - 用户意图描述
 * @param {Array<{name:string, rawText:string}>} materials
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{options: string[], _meta: object, source: string}>}
 */
export async function generateText(intent, materials = [], opts = {}) {
  const clean = String(intent || '').trim()
  if (!clean) return emptyGenerateText('empty')

  const list = Array.isArray(materials) ? materials : []
  const withText = list.filter(m => {
    const t = (m.rawText || m.text || '')
    return String(t).trim()
  })

  const chatImpl = opts.chatImpl || chatJSON

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: GENERATE_TEXT_SYSTEM,
      user: buildGenerateTextUserPrompt(clean, withText),
      maxTokens: GENERATE_TEXT_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[builderAi] 文本生成失败：', e?.message || e)
    return emptyGenerateText('error')
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyGenerateText('error')

  const options = Array.isArray(raw.options)
    ? raw.options.map(s => String(s || '').trim()).filter(Boolean).slice(0, 3)
    : []

  return {
    options,
    _meta: { generatedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
    source: options.length ? 'ai' : 'empty',
  }
}
