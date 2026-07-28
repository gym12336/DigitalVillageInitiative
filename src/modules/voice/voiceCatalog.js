// 乡村之声列表筛选、状态展示和本地偏好的纯逻辑。

export const ALL_OPTION = '全部'

const STATUS_META = {
  待响应: { className: 'st-pending', label: '待响应', action: '申请响应', actionTone: 'respond' },
  响应中: { className: 'st-doing', label: '响应中', action: '联系协作', actionTone: 'collaborate' },
  已完成: { className: 'st-done', label: '已完成', action: '需求已完成', actionTone: 'complete' },
}

const UNKNOWN_STATUS_META = {
  className: 'st-unknown',
  label: '进展待确认',
  action: '咨询进展',
  actionTone: 'inquiry',
}

/**
 * 将可能缺失的字段转换为安全文本。
 * @param {unknown} value - 原始字段
 * @returns {string} 去除首尾空白的文本
 */
function text(value) {
  return String(value ?? '').trim()
}

/**
 * 生成需求的全文搜索索引。
 * @param {object} demand - 需求数据
 * @returns {string} 小写搜索文本
 */
export function buildDemandSearchText(demand) {
  const majors = Array.isArray(demand?.majors) ? demand.majors : []
  return [
    demand?.title,
    demand?.town,
    demand?.village,
    demand?.type,
    demand?.desc,
    demand?.expected,
    ...majors,
  ]
    .map(text)
    .join(' ')
    .toLocaleLowerCase('zh-CN')
}

/**
 * 根据筛选条件返回排序后的需求，不修改原数组。
 * @param {object[]} demands - 需求列表
 * @param {object} filters - 筛选和排序条件
 * @returns {object[]} 新的需求数组
 */
export function filterAndSortDemands(demands, filters = {}) {
  const {
    keyword = '',
    type = ALL_OPTION,
    status = ALL_OPTION,
    sortBy = 'latest',
    favoriteOnly = false,
    favoriteIds = new Set(),
  } = filters
  const normalizedKeyword = text(keyword).toLocaleLowerCase('zh-CN')

  const result = (Array.isArray(demands) ? demands : []).filter((demand) => {
    if (type !== ALL_OPTION && demand?.type !== type) return false
    if (status !== ALL_OPTION && demand?.status !== status) return false
    if (favoriteOnly && !favoriteIds.has(demand?.id)) return false
    return !normalizedKeyword || buildDemandSearchText(demand).includes(normalizedKeyword)
  })

  const sorted = [...result]
  const byTitle = (a, b) => text(a?.title).localeCompare(text(b?.title), 'zh-CN')
  const number = (value) => Number(value) || 0
  const deadlineValue = (value) => {
    const timestamp = Date.parse(text(value))
    return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY
  }

  switch (sortBy) {
    case 'views':
      sorted.sort((a, b) => number(b?.views) - number(a?.views) || byTitle(a, b))
      break
    case 'favorites':
      sorted.sort((a, b) => number(b?.favorites) - number(a?.favorites) || byTitle(a, b))
      break
    case 'deadline':
      sorted.sort((a, b) => deadlineValue(a?.deadline) - deadlineValue(b?.deadline) || byTitle(a, b))
      break
    case 'latest':
    default:
      sorted.sort((a, b) => text(b?.publishTime).localeCompare(text(a?.publishTime)) || byTitle(a, b))
  }
  return sorted
}

/**
 * 返回需求状态对应的展示和行动信息。
 * @param {string} status - 原始状态
 * @returns {{className: string, label: string, action: string, actionTone: string}} 状态信息
 */
export function getVoiceStatusMeta(status) {
  return STATUS_META[status] ?? UNKNOWN_STATUS_META
}

/**
 * 计算截止日期的简短展示信息。
 * @param {string} deadline - YYYY-MM-DD 日期
 * @param {Date|string|number} [now] - 当前时间，测试时可注入
 * @returns {{label: string, tone: string}} 截止信息
 */
export function getDeadlineMeta(deadline, now = new Date()) {
  const match = text(deadline).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const currentDate = new Date(now)
  if (!match || !Number.isFinite(currentDate.getTime())) return { label: '截止日期待确认', tone: 'neutral' }

  const [, year, month, day] = match
  const endDate = Date.UTC(Number(year), Number(month) - 1, Number(day))
  const currentDay = Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate())
  const days = Math.round((endDate - currentDay) / 86400000)
  if (days < 0) return { label: '已截止', tone: 'overdue' }
  if (days === 0) return { label: '今天截止', tone: 'urgent' }
  if (days <= 7) return { label: `${days} 天后截止`, tone: 'urgent' }
  return { label: `${text(deadline)} 截止`, tone: 'normal' }
}

/**
 * 从本地存储 JSON 中解析字符串 ID 集合。
 * @param {string|null} raw - JSON 数组字符串
 * @returns {Set<string>} 清理后的 ID 集合
 */
export function parseStoredIds(raw) {
  try {
    const value = JSON.parse(raw || '[]')
    if (!Array.isArray(value)) return new Set()
    return new Set(value.filter((id) => typeof id === 'string' && id.trim()))
  } catch {
    return new Set()
  }
}

/**
 * 切换集合中的 ID 并返回新集合。
 * @param {Set<string>} ids - 当前集合
 * @param {string} id - 待切换 ID
 * @returns {Set<string>} 新集合
 */
export function toggleVoiceId(ids, id) {
  const next = new Set(ids)
  if (!id) return next
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}
