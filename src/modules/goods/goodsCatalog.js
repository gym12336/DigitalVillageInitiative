// 乡村好物列表的筛选、排序和用户偏好纯逻辑。

export const ALL_OPTION = '全部'

const ACTIONS_BY_STATUS = {
  可购买: {
    label: '联系购买',
    feedback: '已记录购买意向，正式版将前往合作社购买渠道',
    tone: 'buy',
  },
  预售中: {
    label: '参与预售',
    feedback: '已记录预售意向，正式版将展示批次与预计发货时间',
    tone: 'preorder',
  },
  众筹中: {
    label: '支持众筹',
    feedback: '已记录众筹意向，正式版将展示目标进度与回报档位',
    tone: 'crowdfund',
  },
}

const DEFAULT_ACTION = {
  label: '咨询详情',
  feedback: '已记录咨询意向，正式版将提供合作社联系渠道',
  tone: 'inquiry',
}

/**
 * 将可能缺失的字段转换为可参与搜索的文本。
 * @param {unknown} value - 原始字段
 * @returns {string} 规范化后的文本
 */
function text(value) {
  return String(value ?? '').trim()
}

/**
 * 生成单件好物的全文搜索索引。
 * @param {object} goods - 好物数据
 * @returns {string} 小写搜索文本
 */
export function buildGoodsSearchText(goods) {
  const specs = Array.isArray(goods?.specs)
    ? goods.specs.flatMap((spec) => [spec?.label, spec?.value])
    : []
  const tags = Array.isArray(goods?.tags) ? goods.tags : []

  return [
    goods?.name,
    goods?.origin,
    goods?.village,
    goods?.category,
    goods?.guardian,
    goods?.shortDesc,
    goods?.story,
    goods?.impact?.metric,
    goods?.impact?.text,
    ...tags,
    ...specs,
  ]
    .map(text)
    .join(' ')
    .toLocaleLowerCase('zh-CN')
}

/**
 * 返回包含用户增量后的收藏数。
 * @param {object} goods - 好物数据
 * @param {Set<string>} favoriteIds - 用户收藏 ID
 * @returns {number} 展示用收藏数
 */
export function getFavoriteCount(goods, favoriteIds = new Set()) {
  return (Number(goods?.favorites) || 0) + (favoriteIds.has(goods?.id) ? 1 : 0)
}

/**
 * 根据筛选条件返回排序后的好物，不修改原数组。
 * @param {object[]} goods - 好物列表
 * @param {object} filters - 筛选和排序条件
 * @returns {object[]} 新的好物数组
 */
export function filterAndSortGoods(goods, filters = {}) {
  const {
    keyword = '',
    category = ALL_OPTION,
    status = ALL_OPTION,
    sortBy = 'newest',
    favoriteOnly = false,
    favoriteIds = new Set(),
  } = filters
  const normalizedKeyword = text(keyword).toLocaleLowerCase('zh-CN')

  const filtered = (Array.isArray(goods) ? goods : []).filter((item) => {
    if (category !== ALL_OPTION && item?.category !== category) return false
    if (status !== ALL_OPTION && item?.status !== status) return false
    if (favoriteOnly && !favoriteIds.has(item?.id)) return false
    return !normalizedKeyword || buildGoodsSearchText(item).includes(normalizedKeyword)
  })

  const result = [...filtered]
  const byName = (a, b) => text(a?.name).localeCompare(text(b?.name), 'zh-CN')
  const byFavorite = (a, b) =>
    getFavoriteCount(b, favoriteIds) - getFavoriteCount(a, favoriteIds) || byName(a, b)

  switch (sortBy) {
    case 'hot':
      result.sort((a, b) => (Number(b?.views) || 0) - (Number(a?.views) || 0) || byFavorite(a, b))
      break
    case 'fav':
      result.sort(byFavorite)
      break
    case 'priceAsc':
      result.sort((a, b) => (Number(a?.price) || 0) - (Number(b?.price) || 0) || byName(a, b))
      break
    case 'priceDesc':
      result.sort((a, b) => (Number(b?.price) || 0) - (Number(a?.price) || 0) || byName(a, b))
      break
    case 'newest':
    default:
      result.sort((a, b) => text(b?.createdAt).localeCompare(text(a?.createdAt)) || byName(a, b))
  }
  return result
}

/**
 * 切换集合中的一个 ID，返回新集合以便触发响应式更新。
 * @param {Set<string>} ids - 当前 ID 集合
 * @param {string} id - 待切换 ID
 * @returns {Set<string>} 新集合
 */
export function toggleGoodsId(ids, id) {
  const next = new Set(ids)
  if (!id) return next
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/**
 * 从本地存储内容中读取有效偏好，损坏内容返回空集合。
 * @param {string|null} raw - JSON 字符串
 * @param {Set<string>} validIds - 当前有效商品 ID
 * @returns {{ likedIds: Set<string>, favoriteIds: Set<string> }} 偏好集合
 */
export function parseGoodsPreferences(raw, validIds) {
  try {
    const value = JSON.parse(raw || '{}')
    const readIds = (ids) => new Set(
      (Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && validIds.has(id))
    )
    return {
      likedIds: readIds(value.likedIds),
      favoriteIds: readIds(value.favoriteIds),
    }
  } catch {
    return { likedIds: new Set(), favoriteIds: new Set() }
  }
}

/**
 * 返回销售状态对应的行动文案。
 * @param {string} status - 销售状态
 * @returns {{ label: string, feedback: string, tone: string }} 行动配置
 */
export function getGoodsAction(status) {
  return ACTIONS_BY_STATUS[status] ?? DEFAULT_ACTION
}
