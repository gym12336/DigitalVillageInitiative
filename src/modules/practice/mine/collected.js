// 采集数据（collected）的领域纯函数：同名合并、去重、材料分类。
// 从 StageTrack.vue 的 adoptDraft / dedupeState / fileMaterials 等处抽取，
// 消除同一套规则被复制三四遍的问题。纯函数、不依赖 Vue，便于单测。
//
// collected 四桶：people / metricValues / materials / places
// （注意指标桶数组字段名是 metricValues，桶概念名是 metrics，见 editApply.js）

// —— 各桶「合并时保留非空字段」的字段配置 ——
// 与 editApply.js 的 FIELD_WHITELIST 精神一致（去掉 name，name 是合并键不参与补齐）。
// bool 字段单列：合并规则是「dup 为真则置真」，而非「空则补」。
export const MERGE_FIELDS = {
  people: { fields: ['role', 'quote', 'story', 'highlight', 'category'], bools: [] },
  metrics: { fields: ['before', 'after', 'unit', 'insight', 'category'], bools: ['isHighlight'] },
  materials: { fields: ['note', 'summary', 'theme'], bools: [] },
  places: { fields: ['date', 'event', 'note', 'category'], bools: [] },
}

/**
 * 把 dup 的非空字段补进 keep（原地修改 keep）。keep 已有的非空值不被覆盖。
 * @param {object} keep - 保留项（被修改）
 * @param {object} dup  - 重复项（提供补充值）
 * @param {{fields:string[], bools:string[]}} spec - 字段配置，取自 MERGE_FIELDS
 * @returns {object} keep
 */
export function mergeEntity(keep, dup, spec) {
  if (!keep || !dup || !spec) return keep
  for (const f of spec.fields) {
    if (!keep[f] && dup[f]) keep[f] = dup[f]
  }
  for (const b of spec.bools) {
    if (!keep[b] && dup[b]) keep[b] = true
  }
  return keep
}

/**
 * 按 name 去重合并（原地修改 list）。与原 StageTrack.dedupeBy 一致：
 * 从后往前遍历，保留最后出现的一条，先出现的同名项的非空字段补进保留项。
 * @param {object[]} list - 采集数组（被修改）
 * @param {{fields:string[], bools:string[]}} spec - 字段配置
 * @returns {number} 移除的重复条数
 */
export function dedupeByName(list, spec) {
  if (!Array.isArray(list)) return 0
  const seen = new Map()
  let removed = 0
  for (let i = list.length - 1; i >= 0; i--) {
    const key = list[i]?.name
    if (seen.has(key)) {
      mergeEntity(seen.get(key), list[i], spec)
      list.splice(i, 1)
      removed++
    } else {
      seen.set(key, list[i])
    }
  }
  return removed
}

// 注：材料「是否 AI 发现 / 文件 / 图片」的判定原本散在 StageTrack/MaterialGroups/
// TrackMedia 三处，但各有 m.text / m.kind / m.url 的前置差异（有意的业务区分，
// 非单纯重复），强抽成单一函数需塞多个开关反而更绕，故此处不统一。

// —— 指标数值：对比图 / KPI 计算 ——
// 原在 StageTrack 的 dataPreviewGroups 内联，且曾被死代码 comparableMetrics/
// kpiMetrics 各抄一遍。抽为纯函数，单一来源。

/** 是否为可解析的数字字符串（空串/非数字为 false）。 */
export function isNumStr(v) {
  return v !== undefined && v !== null && String(v).trim() !== '' && !Number.isNaN(Number(v))
}

/**
 * 把一条「前后对比」指标算成对比图条目（before/after 均为数字时才有意义）。
 * @param {object} m - { name, unit?, before, after, insight? }
 * @returns {object} 对比条目，含 beforePct/afterPct/deltaLabel/up/down
 */
export function toComparison(m) {
  const before = Number(m.before)
  const after = Number(m.after)
  const max = Math.max(before, after, 1)
  const delta = after - before
  return {
    name: m.name, unit: m.unit || '', before, after,
    beforePct: Math.round((before / max) * 100),
    afterPct: Math.round((after / max) * 100),
    up: delta > 0, down: delta < 0,
    deltaLabel: delta === 0 ? '持平' : (delta > 0 ? '▲ +' : '▼ ') + Math.abs(delta) + (m.unit || ''),
    insight: m.insight || '',
  }
}

/**
 * 把一条指标算成 KPI 条目（after 优先，否则 before）。
 * @param {object} m - { name, unit?, before?, after?, isHighlight?, insight? }
 * @returns {object} KPI 条目
 */
export function toKpi(m) {
  return {
    name: m.name, unit: m.unit || '',
    value: isNumStr(m.after) ? Number(m.after) : Number(m.before),
    isHighlight: !!m.isHighlight,
    insight: m.insight || '',
  }
}

/**
 * 把指标列表按分类分组，每组算出对比条目与 KPI 条目。
 * 「未分类」恒排在末尾。只纳入 before/after 至少一个为数字的指标。
 * @param {object[]} metricValues
 * @returns {{cat:string, cmpItems:object[], kpiItems:object[]}[]}
 */
export function groupMetricsByCategory(metricValues) {
  const list = Array.isArray(metricValues) ? metricValues : []
  const hasNum = (m) => isNumStr(m.before) || isNumStr(m.after)
  const catOf = (m) => (m.category || '').trim() || '未分类'

  const allCats = new Set()
  for (const m of list) if (hasNum(m)) allCats.add(catOf(m))
  const cats = [...allCats]
  const fbIdx = cats.indexOf('未分类')
  if (fbIdx > -1) { cats.splice(fbIdx, 1); cats.push('未分类') }

  return cats.map((cat) => {
    const items = list.filter((m) => hasNum(m) && catOf(m) === cat)
    const cmpItems = items.filter((m) => isNumStr(m.before) && isNumStr(m.after)).map(toComparison)
    const kpiItems = items.map(toKpi)
    return { cat, cmpItems, kpiItems }
  })
}
