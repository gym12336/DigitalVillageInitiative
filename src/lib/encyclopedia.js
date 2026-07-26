// 乡村百科检索纯函数：行政树、多条件筛选、排序、荣誉汇总。无副作用，可单测。

/** 构建行政级联树：{ 省: { 市: { 区县: [village...] } } }，供级联下拉。 */
export function buildRegionTree(list) {
  const tree = {}
  for (const v of list) {
    const p = v.province || '未知'
    const c = v.city || '未知'
    const d = v.district || '未知'
    tree[p] = tree[p] || {}
    tree[p][c] = tree[p][c] || {}
    tree[p][c][d] = tree[p][c][d] || []
    tree[p][c][d].push(v)
  }
  return tree
}

/** 展开一个村的全部标签为扁平数组（跨六大类）。 */
export function villageTagList(v) {
  return v.tags ? Object.values(v.tags).flat() : []
}

/** 多条件筛选：keyword、province/city/district、honor、tags(AND：需同时命中全部选中标签)。'全部'/空/[] 表示不限。 */
export function filterVillages(list, { keyword = '', province = '全部', city = '全部', district = '全部', honor = '全部', tags = [] } = {}) {
  const kw = String(keyword).trim().toLowerCase()
  const wantTags = Array.isArray(tags) ? tags : []
  return list.filter((v) => {
    if (province !== '全部' && v.province !== province) return false
    if (city !== '全部' && v.city !== city) return false
    if (district !== '全部' && v.district !== district) return false
    if (honor !== '全部' && !(v.honors || []).includes(honor)) return false
    if (wantTags.length) {
      const own = villageTagList(v)
      if (!wantTags.every((t) => own.includes(t))) return false
    }
    if (kw) {
      const hay = [v.name, v.fullName, v.summary, ...(v.honors || []), ...villageTagList(v)].join(' ').toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
}

/** 汇总去重标签，按六大类分组：[{ cat, tags: [{ name, count }] }]。供分类标签筛选。 */
export function allTagsByCategory(list) {
  const cats = {}
  for (const v of list) {
    if (!v.tags) continue
    for (const [cat, items] of Object.entries(v.tags)) {
      cats[cat] = cats[cat] || {}
      for (const t of items) cats[cat][t] = (cats[cat][t] || 0) + 1
    }
  }
  return Object.entries(cats).map(([cat, m]) => ({
    cat,
    tags: Object.entries(m).map(([name, count]) => ({ name, count })),
  }))
}

/** 排序，返回新数组：latest(保持原序) / views / favorites / practices（后三者按 stats 降序）。 */
export function sortVillages(list, sortBy = 'latest') {
  const arr = [...list]
  const byStat = (key) => (a, b) => ((b.stats && b.stats[key]) || 0) - ((a.stats && a.stats[key]) || 0)
  if (sortBy === 'views') return arr.sort(byStat('views'))
  if (sortBy === 'favorites') return arr.sort(byStat('favorites'))
  if (sortBy === 'practices') return arr.sort(byStat('practices'))
  return arr // latest：保持数据文件原有顺序（入驻序）
}

/** 汇总去重荣誉列表 + 计数，供荣誉标签墙。按计数降序。 */
export function allHonors(list) {
  const map = {}
  for (const v of list) {
    for (const h of v.honors || []) map[h] = (map[h] || 0) + 1
  }
  return Object.entries(map)
    .map(([honor, count]) => ({ honor, count }))
    .sort((a, b) => b.count - a.count)
}

// ========== 名村榜单：可排序维度 ==========

const NOW_YEAR = 2026

/** 从 facts 的自由文本海拔（如「约 800 米」「约 3000–3300 米」）抽出代表性米数。范围取均值。无则 null。 */
export function parseElevation(v) {
  const raw = v?.facts?.elevation
  if (!raw) return null
  const nums = String(raw).match(/\d+/g)
  if (!nums || !nums.length) return null
  const vals = nums.map(Number)
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
}

const DYNASTY_YEAR = [
  [/民国/, 1920],
  [/清/, 1750],
  [/明/, 1450],
  [/元/, 1300],
  [/南宋/, 1200],
  [/北宋|宋/, 1050],
  [/隋|唐/, 700],
  [/秦|汉/, 50],
]

/** 从 facts 的自由文本建村描述估算代表年份。识别顺序：距今 N 年 / N 年前 → 显式年份 → 世纪 → 朝代。无则 null。 */
export function parseFoundedYear(v) {
  const text = v?.facts?.founded
  if (!text) return null
  const s = String(text)
  let m = s.match(/距今[约近]?\s*(\d+)/) || s.match(/(\d+)\s*[余多]?\s*年前/)
  if (m) return NOW_YEAR - Number(m[1])
  m = s.match(/(\d{3,4})\s*年/)
  if (m) return Number(m[1])
  m = s.match(/(\d+)\s*世纪/)
  if (m) {
    const c = Number(m[1])
    const early = /初|前期/.test(s)
    return (c - 1) * 100 + (early ? 20 : 50)
  }
  for (const [re, year] of DYNASTY_YEAR) if (re.test(s)) return year
  return null
}

const CERT_RANK = { province: 3, county: 2, township: 1 }
const CERT_LABEL = { province: '省级', county: '县级', township: '乡镇级' }

/** 单个村在某维度的排序值与展示文本。value 越大排名越前；缺值返回 { value: null }。 */
export function dimensionValue(v, dimension) {
  if (dimension === 'honors') {
    const n = (v.honors || []).length
    return { value: n, text: `${n} 项荣誉` }
  }
  if (dimension === 'elevation') {
    const m = parseElevation(v)
    return m == null ? { value: null, text: '—' } : { value: m, text: `${m} 米` }
  }
  if (dimension === 'cert') {
    const r = CERT_RANK[v.certLevel] || 0
    return r === 0 ? { value: null, text: '—' } : { value: r, text: v.certLabel || CERT_LABEL[v.certLevel] }
  }
  if (dimension === 'era') {
    const year = parseFoundedYear(v)
    if (year == null) return { value: null, text: '—' }
    return { value: NOW_YEAR - year, text: `${foundedEra(v)} · 约 ${NOW_YEAR - year} 年` }
  }
  if (dimension === 'specialties') {
    const n = Array.isArray(v.specialties) ? v.specialties.length : 0
    return n === 0 ? { value: null, text: '—' } : { value: n, text: `${n} 种特产` }
  }
  if (dimension === 'festivals') {
    const n = Array.isArray(v.festivals) ? v.festivals.length : 0
    return n === 0 ? { value: null, text: '—' } : { value: n, text: `${n} 个节庆` }
  }
  if (dimension === 'timeline') {
    const n = Array.isArray(v.timeline) ? v.timeline.length : 0
    return n === 0 ? { value: null, text: '—' } : { value: n, text: `${n} 个大事记` }
  }
  return { value: null, text: '—' }
}

/** 按维度排名，返回 [{ village, value, text }]，value 大者在前，缺值排末尾。不改动入参。 */
export function rankByDimension(list, dimension) {
  const scored = list.map((v) => ({ village: v, ...dimensionValue(v, dimension) }))
  scored.sort((a, b) => {
    if (a.value == null && b.value == null) return 0
    if (a.value == null) return 1
    if (b.value == null) return -1
    return b.value - a.value
  })
  return scored
}

// ========== 数据图鉴：分布统计与分桶 ==========

/** 荣誉分布：复用 allHonors，返回 [{ honor, count }] 降序。供横向条形图。 */
export function honorDistribution(list) {
  return allHonors(list)
}

/** 认证级别分布：[{ level, label, count }]，按级别高低排序。供环形图。 */
export function certLevelDistribution(list) {
  const map = {}
  for (const v of list) {
    const lv = v.certLevel || 'township'
    map[lv] = (map[lv] || 0) + 1
  }
  return ['province', 'county', 'township']
    .filter((lv) => map[lv])
    .map((lv) => ({ level: lv, label: CERT_LABEL[lv], count: map[lv] }))
}

const ERA_RULES = [
  [/民国/, '民国'],
  [/明清|明末清初/, '明清'],
  [/清/, '清代'],
  [/明/, '明代'],
  [/元/, '元代'],
  [/南宋|北宋|宋/, '宋代'],
  [/隋|唐/, '隋唐'],
  [/秦|汉/, '秦汉'],
]
const ERA_ORDER = ['秦汉', '隋唐', '宋代', '元代', '明代', '明清', '清代', '民国', '近现代']

/** 单村所属年代桶（朝代关键词优先，其次按世纪粗分）。无法判断返回 null（不入桶，避免噪声）。 */
export function foundedEra(v) {
  const text = v?.facts?.founded
  if (!text) return null
  const s = String(text)
  for (const [re, era] of ERA_RULES) if (re.test(s)) return era
  const m = s.match(/(\d+)\s*世纪/)
  if (m) {
    const c = Number(m[1])
    if (c <= 9) return '隋唐'
    if (c <= 13) return '宋代'
    if (c === 14) return '明代'
    if (c <= 16) return '明代'
    if (c <= 19) return '清代'
    return '近现代'
  }
  return null
}

/** 建村年代分桶：[{ bucket, count }]，按历史顺序排列，跳过无法判断的村。供柱状图。 */
export function eraBuckets(list) {
  const map = {}
  for (const v of list) {
    const era = foundedEra(v)
    if (era) map[era] = (map[era] || 0) + 1
  }
  return ERA_ORDER.filter((e) => map[e]).map((bucket) => ({ bucket, count: map[bucket] }))
}

const ELEV_BUCKETS = [
  { range: '< 200 米', min: -Infinity, max: 200 },
  { range: '200–500 米', min: 200, max: 500 },
  { range: '500–1000 米', min: 500, max: 1000 },
  { range: '1000–2000 米', min: 1000, max: 2000 },
  { range: '2000 米以上', min: 2000, max: Infinity },
]

/** 海拔区间分桶：[{ range, count }]，按高度升序，跳过无海拔的村。供柱状图。 */
export function elevationBuckets(list) {
  const counts = ELEV_BUCKETS.map(() => 0)
  for (const v of list) {
    const m = parseElevation(v)
    if (m == null) continue
    const i = ELEV_BUCKETS.findIndex((b) => m >= b.min && m < b.max)
    if (i >= 0) counts[i]++
  }
  return ELEV_BUCKETS.map((b, i) => ({ range: b.range, count: counts[i] })).filter((b) => b.count > 0)
}

/** 将导览点位散射到村庄坐标周围，供地图多标注使用。
 *  若点位已有坐标则直接使用，否则以村庄为中心环形散射。
 * @param {{ coord: [number,number], guide: Array<{name:string,note:string,coord?:[number,number]}> }} village
 * @returns {Array<{ name:string, note:string, coord:[number,number], index:number }>}
 */
export function scatterGuidePoints(village) {
  const center = village.coord
  if (!center || !Array.isArray(center) || !village.guide || !village.guide.length) return []
  const RADIUS = 0.008 // 约 800m
  return village.guide.map((g, i) => {
    if (g.coord && Array.isArray(g.coord) && g.coord.length === 2) {
      return { name: g.name, note: g.note, coord: g.coord, index: i + 1 }
    }
    const angle = (i / village.guide.length) * 2 * Math.PI - Math.PI / 2
    return {
      name: g.name,
      note: g.note,
      coord: [center[0] + RADIUS * Math.cos(angle), center[1] + RADIUS * Math.sin(angle)],
      index: i + 1,
    }
  })
}

/** 分页：返回 { items, page, pageSize, total, totalPages }。page 越界自动夹到有效范围。 */
export function paginate(list, page = 1, pageSize = 20) {
  const total = list.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const p = Math.min(Math.max(1, page), totalPages)
  const start = (p - 1) * pageSize
  return { items: list.slice(start, start + pageSize), page: p, pageSize, total, totalPages }
}

/** Haversine 公式计算两经纬度间的球面距离（km）。 */
function haversineKm(a, b) {
  const R = 6371
  const dLat = ((b[1] - a[1]) * Math.PI) / 180
  const dLng = ((b[0] - a[0]) * Math.PI) / 180
  const lat1 = (a[1] * Math.PI) / 180
  const lat2 = (b[1] * Math.PI) / 180
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

/** 根据两点经纬度计算方位（8 方位）。 */
function bearing8(a, b) {
  const dLng = b[0] - a[0]
  const dLat = b[1] - a[1]
  const deg = ((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
  const idx = Math.round(deg / 45) % 8
  return dirs[idx]
}

/**
 * 附近村落：计算与 origin 村的 Haversine 距离，返回按距离排序的近邻。
 * @param origin 当前村（需含 coord）
 * @param list 全量村列表
 * @param limit 返回条数
 * @returns {Array<{ village, distanceKm:number, bearing:string }>}
 */
export function nearbyVillages(origin, list, limit = 4) {
  if (!origin?.coord || !Array.isArray(origin.coord)) return []
  return list
    .filter((v) => v.id !== origin.id && v.coord && Array.isArray(v.coord))
    .map((v) => ({
      village: v,
      distanceKm: haversineKm(origin.coord, v.coord),
      bearing: bearing8(origin.coord, v.coord),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit)
}

/**
 * 同类村落：按标签交集数排序，返回标签重叠最多的近邻。
 * @param origin 当前村（需含 tags）
 * @param list 全量村列表
 * @param limit 返回条数
 * @returns {Array<{ village, sharedTags:string[] }>}
 */
export function similarVillages(origin, list, limit = 4) {
  if (!origin?.tags) return []
  const originTags = new Set(Object.values(origin.tags).flat())
  return list
    .filter((v) => v.id !== origin.id)
    .map((v) => {
      const vTags = v.tags ? Object.values(v.tags).flat() : []
      const shared = vTags.filter((t) => originTags.has(t))
      return { village: v, sharedTags: shared.slice(0, 3) }
    })
    .filter((x) => x.sharedTags.length > 0)
    .sort((a, b) => b.sharedTags.length - a.sharedTags.length)
    .slice(0, limit)
}

/** 节庆时间轴：按时间排序并计算下一个节庆倒计时。
 * @param list 节庆数组 [{ time, name, description }]
 * @returns {{ items: Array, nextFestival: object|null }}
 */
export function festivalTimeline(list) {
  if (!list || !list.length) return { items: [], nextFestival: null }
  // 尝试按月份排序（匹配农历/公历月份数字）
  const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月',
    '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月']
  function monthOrdinal(t) {
    for (let i = 0; i < MONTHS.length; i++) {
      if (t && t.includes(MONTHS[i])) return (i % 12) + 1
    }
    // 数字月份
    const m = (t || '').match(/(\d+)\s*月/)
    return m ? parseInt(m[1]) : 99
  }
  const sorted = [...list].sort((a, b) => monthOrdinal(a.time) - monthOrdinal(b.time))
  const nowMonth = new Date().getMonth() + 1
  // 找下一个节庆
  let next = null
  for (const f of sorted) {
    const mo = monthOrdinal(f.time)
    if (mo >= nowMonth && mo < 99) { next = f; break }
  }
  if (!next && sorted.length) next = sorted[0] // 今年的都过了，取明年第一个
  return { items: sorted, nextFestival: next }
}

/** 按图鉴维度值筛选村庄。dimension: honor|cert|era|elevation。返回命中的村子集，供点击下钻。 */
export function filterByDimensionValue(list, dimension, value) {
  if (dimension === 'honor') return list.filter((v) => (v.honors || []).includes(value))
  if (dimension === 'cert') return list.filter((v) => (v.certLevel || 'township') === value)
  if (dimension === 'era') return list.filter((v) => foundedEra(v) === value)
  if (dimension === 'elevation') {
    const b = ELEV_BUCKETS.find((x) => x.range === value)
    if (!b) return []
    return list.filter((v) => {
      const m = parseElevation(v)
      return m != null && m >= b.min && m < b.max
    })
  }
  return []
}
