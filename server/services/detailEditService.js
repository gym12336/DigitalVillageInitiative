// 详情页自然语言编辑：把「板块列表快照 + 用户指令」翻译成一组板块级操作(ops)。
// 仿 practiceEditService：chatJSON + 令牌桶限流，恒不抛(无 key/失败/残缺回落空 ops)。
// 只产出「提议」，不改数据；前端确认后才应用。操作契约与前端 detailEdit.js 一致。
import { chatJSON } from '../lib/deepseek.js'
import { getDefaultBucket } from '../lib/rateLimiter.js'
import { DETAIL_EDIT_SYSTEM, buildDetailEditUserPrompt } from './prompts/detailEditPrompt.js'

const EDIT_MAX_TOKENS = 1500

const BLOCK_TYPES = new Set(['overview', 'dashboard', 'highlights', 'people', 'gallery', 'timeline', 'builder'])
const TEXT_TARGETS = new Set(['cover.title', 'cover.subtitle', 'overview.headline', 'overview.summary', 'overview.background'])
const OPS = new Set(['move', 'toggle', 'set_text'])

let _bucket = null
function bucket() {
  if (!_bucket) _bucket = getDefaultBucket()
  return _bucket
}

function str(v) {
  return v === undefined || v === null ? '' : String(v)
}

/** 规范化+校验一条 op；非法返回 null 丢弃。 */
function normOp(o) {
  if (!o || typeof o !== 'object') return null
  const op = str(o.op).trim()
  if (!OPS.has(op)) return null

  if (op === 'move') {
    const block = str(o.block).trim()
    if (!BLOCK_TYPES.has(block)) return null
    let to = o.to
    if (to === 'top' || to === 'bottom') return { op, block, to }
    to = Number(to)
    if (!Number.isInteger(to) || to < 0) return null
    return { op, block, to }
  }

  if (op === 'toggle') {
    const block = str(o.block).trim()
    if (!BLOCK_TYPES.has(block)) return null
    return { op, block, visible: !!o.visible }
  }

  // set_text
  const target = str(o.target).trim()
  if (!TEXT_TARGETS.has(target)) return null
  return { op, target, value: str(o.value) }
}

function emptyResult(source) {
  return { ops: [], source }
}

/**
 * 把自然语言编辑指令翻译成板块级修改操作。
 * @param {object} args
 * @param {Array}  args.blocks - 板块列表快照 [{type, visible}]
 * @param {string} args.instruction - 用户指令
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入 chatJSON(测试用)
 * @returns {Promise<{ops, source}>} source: 'ai' | 'empty' | 'error'
 */
export async function editDetailPage({ blocks, instruction } = {}, opts = {}) {
  const clean = String(instruction || '').trim()
  if (!clean) return emptyResult('empty')

  const chatImpl = opts.chatImpl || chatJSON

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: DETAIL_EDIT_SYSTEM,
      user: buildDetailEditUserPrompt(Array.isArray(blocks) ? blocks : [], clean),
      maxTokens: EDIT_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[detailEdit] LLM 调用失败，返回空 ops：', e?.message || e)
    return emptyResult('error')
  }

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ops)) return emptyResult('error')

  const ops = raw.ops.map(normOp).filter(Boolean)
  return { ops, source: 'ai' }
}
