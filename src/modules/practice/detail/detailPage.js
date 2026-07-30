// 实践详情页的纯函数：AI 结果组装、规则兜底、引用解析、悬空过滤。
// 与视图解耦便于单测。不在此发起网络请求（AI 调用由调用方完成后把结果传进来）。
// 数据结构见 spec §2；块引用用 collected 各桶的数组下标（V1）。
import { emptyDetailPage } from '../mine/dossier.js'

// —— 引用解析：把块 data 里的下标引用解析成 collected 实际条目，过滤悬空 ——

/** 解析下标数组 → 对应桶里存在的条目（悬空下标自动跳过，保持原顺序）。 */
export function resolveRefs(ids, bucket) {
  if (!Array.isArray(ids) || !Array.isArray(bucket)) return []
  return ids
    .filter((i) => Number.isInteger(i) && i >= 0 && i < bucket.length)
    .map((i) => bucket[i])
}

/** 图片类材料的下标列表（gallery 默认全选用）。 */
function imageMaterialIndexes(materials) {
  if (!Array.isArray(materials)) return []
  const out = []
  materials.forEach((m, i) => {
    const t = String(m?.type || '')
    if (t === '照片' || t === '图片' || /image|photo/i.test(t)) out.push(i)
  })
  return out
}

/** 全下标 [0..n-1]。 */
function allIndexes(arr) {
  return Array.isArray(arr) ? arr.map((_, i) => i) : []
}

// —— 组装：把 collected + AI 叙事 组装成 detailPage（纯函数） ——

/**
 * 由采集数据与 AI 叙事结果组装 detailPage。
 * @param {object} dossier - 需要 title/cover/collected
 * @param {object} narrative - apiNarrate 返回 { headline, summary, highlights, sections, source }
 * @param {string} now - ISO 时间戳（可注入以便测试可复现）
 */
export function assembleDetailPage(dossier, narrative = {}, now = new Date().toISOString()) {
  const c = dossier?.collected || {}
  const metrics = Array.isArray(c.metricValues) ? c.metricValues : []
  const people = Array.isArray(c.people) ? c.people : []
  const materials = Array.isArray(c.materials) ? c.materials : []
  const places = Array.isArray(c.places) ? c.places : []

  const headline = narrative.headline || ''
  const summary = narrative.summary || c.summary || ''
  // sections 可能是数组或对象；取 background 段落文本，尽力兼容。
  const background = extractBackground(narrative.sections)
  const hlSource = Array.isArray(narrative.highlights) && narrative.highlights.length
    ? narrative.highlights
    : (Array.isArray(c.highlights) ? c.highlights : [])
  const highlightItems = hlSource.map((h) => ({ text: String(h || ''), metricRef: null })).filter((it) => it.text.trim())

  const galleryIdx = imageMaterialIndexes(materials)

  const dp = emptyDetailPage()
  dp.cover = {
    image: dossier?.cover || '',
    title: dossier?.title || '',
    subtitle: headline,
  }
  dp.blocks = [
    { type: 'overview', visible: !!(headline || summary || background), data: { headline, summary, background } },
    { type: 'dashboard', visible: metrics.length > 0, data: { metricIds: allIndexes(metrics) } },
    { type: 'highlights', visible: highlightItems.length > 0, data: { items: highlightItems } },
    { type: 'people', visible: people.length > 0, data: { personIds: allIndexes(people) } },
    { type: 'gallery', visible: galleryIdx.length > 0, data: { materialIds: galleryIdx } },
    { type: 'timeline', visible: places.length > 0, data: { placeIds: allIndexes(places) } },
    { type: 'builder', visible: false, data: { documentId: '' } },
  ]
  // AI 成功 → 'ai'；AI 失败但用了 collected 兜底 → 'auto'；全空 → 'empty'。
  const aiOk = narrative.source && narrative.source !== 'error'
  const hasAny = dp.blocks.some((b) => b.visible)
  dp.source = aiOk ? 'ai' : hasAny ? 'auto' : 'empty'
  dp.generatedAt = now
  dp.updatedAt = now
  return dp
}

/** 从 narrative.sections 尽力抽出「背景」文本。sections 形状不定，做宽松兼容。 */
function extractBackground(sections) {
  if (!sections) return ''
  if (typeof sections === 'string') return sections
  if (Array.isArray(sections)) {
    const hit = sections.find((s) => /背景|概况|introduction|background/i.test(String(s?.title || s?.heading || '')))
    if (hit) return String(hit.body || hit.content || hit.text || '')
    return ''
  }
  if (typeof sections === 'object') {
    return String(sections.background || sections.intro || '')
  }
  return ''
}

// —— 视图消费：把一份 detailPage 解析成「可渲染的块列表」 ——

/**
 * 把 detailPage.blocks 解析成渲染就绪的数据（只出 visible 且有内容的块，保持顺序）。
 * @returns Array<{ type, data, resolved }> resolved 为该块解析后的 collected 条目
 */
export function resolveBlocks(detailPage, collected = {}) {
  if (!detailPage || !Array.isArray(detailPage.blocks)) return []
  const metrics = collected.metricValues || []
  const people = collected.people || []
  const materials = collected.materials || []
  const places = collected.places || []

  const out = []
  for (const b of detailPage.blocks) {
    if (!b || !b.visible) continue
    const entry = { type: b.type, data: b.data || {}, resolved: null }
    if (b.type === 'dashboard') {
      entry.resolved = resolveRefs(b.data?.metricIds, metrics)
      if (!entry.resolved.length) continue
    } else if (b.type === 'people') {
      entry.resolved = resolveRefs(b.data?.personIds, people)
      if (!entry.resolved.length) continue
    } else if (b.type === 'gallery') {
      entry.resolved = resolveRefs(b.data?.materialIds, materials)
      if (!entry.resolved.length) continue
    } else if (b.type === 'timeline') {
      entry.resolved = resolveRefs(b.data?.placeIds, places)
      if (!entry.resolved.length) continue
    } else if (b.type === 'overview') {
      const d = b.data || {}
      if (!(d.headline || d.summary || d.background)) continue
    } else if (b.type === 'highlights') {
      const items = Array.isArray(b.data?.items) ? b.data.items.filter((it) => String(it?.text || '').trim()) : []
      if (!items.length) continue
      entry.resolved = items
    } else if (b.type === 'builder') {
      if (!b.data?.documentId) continue
    }
    out.push(entry)
  }
  return out
}

/** 是否已生成过详情页（有任意可见且有内容的块）。用于入口区判断"已生成/未生成"。 */
export function hasDetailPage(detailPage, collected = {}) {
  return resolveBlocks(detailPage, collected).length > 0
}
