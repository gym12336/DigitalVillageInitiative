// 详情页自然语言编辑：把一条 AI 提议的操作应用到 detailPage（原地修改）。
// 纯函数、不依赖 Vue，便于单测。用户确认后才调用。
// 操作白名单与后端 detail 编辑 prompt 契约保持一致：
//   - move   { op:'move', block, to }          移动某块到目标位置（0 基下标或 'top'/'bottom'）
//   - toggle { op:'toggle', block, visible }    显示/隐藏某块
//   - set_text { op:'set_text', target, value } 改文案：target ∈ cover.title/cover.subtitle/overview.headline/overview.summary/overview.background

const BLOCK_LABELS = {
  overview: '实践综述', dashboard: '数据看板', highlights: '成果亮点',
  people: '人物故事', gallery: '图片墙', timeline: '时间线/足迹', builder: '成果大屏',
}

const TEXT_TARGETS = {
  'cover.title': (dp) => dp.cover,
  'cover.subtitle': (dp) => dp.cover,
  'overview.headline': (dp) => overviewData(dp),
  'overview.summary': (dp) => overviewData(dp),
  'overview.background': (dp) => overviewData(dp),
}

function overviewData(dp) {
  const b = (dp.blocks || []).find((x) => x.type === 'overview')
  return b ? b.data : null
}

function findBlockIndex(dp, type) {
  return (dp.blocks || []).findIndex((b) => b.type === type)
}

/**
 * 应用一条编辑操作到 detailPage（原地修改）。
 * @returns {boolean} 是否成功应用。
 */
export function applyDetailOp(dp, op) {
  if (!dp || !op || typeof op !== 'object' || !Array.isArray(dp.blocks)) return false

  if (op.op === 'move') {
    const from = findBlockIndex(dp, op.block)
    if (from < 0) return false
    let to = op.to
    if (to === 'top') to = 0
    else if (to === 'bottom') to = dp.blocks.length - 1
    else to = Number(to)
    if (!Number.isInteger(to) || to < 0 || to >= dp.blocks.length) return false
    const [moved] = dp.blocks.splice(from, 1)
    dp.blocks.splice(to, 0, moved)
    return true
  }

  if (op.op === 'toggle') {
    const i = findBlockIndex(dp, op.block)
    if (i < 0) return false
    dp.blocks[i].visible = !!op.visible
    return true
  }

  if (op.op === 'set_text') {
    const getter = TEXT_TARGETS[op.target]
    if (!getter) return false
    const obj = getter(dp)
    if (!obj) return false
    const field = op.target.split('.')[1]
    obj[field] = String(op.value ?? '')
    return true
  }

  return false
}

/** 给一条 op 生成人类可读的确认文本。 */
export function describeDetailOp(dp, op) {
  if (!op || typeof op !== 'object') return '无效操作'
  if (op.op === 'move') {
    const name = BLOCK_LABELS[op.block] || op.block
    const where = op.to === 'top' ? '最前' : op.to === 'bottom' ? '最后' : `第 ${Number(op.to) + 1} 位`
    return `把「${name}」移动到${where}`
  }
  if (op.op === 'toggle') {
    const name = BLOCK_LABELS[op.block] || op.block
    return `${op.visible ? '显示' : '隐藏'}「${name}」`
  }
  if (op.op === 'set_text') {
    const label = {
      'cover.title': '封面标题', 'cover.subtitle': '封面副标题',
      'overview.headline': '综述标题', 'overview.summary': '综述正文', 'overview.background': '综述背景',
    }[op.target] || op.target
    const v = String(op.value ?? '')
    return `修改${label}为：${v.length > 24 ? v.slice(0, 24) + '…' : v}`
  }
  return op.reason || '未知操作'
}
