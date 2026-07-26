// 封面服务：Prompt模板（供手动AI生成参考）+ 图片存储 + 投稿审核。
// AI 生图由管理员在外部（ChatGPT/DALL·E）手动完成，系统只做上传和管理。

import { writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs'
import { join, extname } from 'node:path'
import { Buffer } from 'node:buffer'

// ── Prompt 模板（给管理员在 ChatGPT / DALL·E 中使用）──

/** 村庄类型 → 推荐风格 + 英文Prompt */
export const PROMPT_TEMPLATES = {
  古村落: {
    style: '纪实摄影',
    prompt: (v) =>
      `documentary photography of ${v.fullName || v.name}, ancient traditional Chinese village, historic stone and brick architecture, narrow cobblestone paths, traditional courtyard houses, warm natural sunlight, rural Hubei Province China, photorealistic, 4K, no people, serene atmosphere`,
  },
  茶文化: {
    style: '航拍',
    prompt: (v) =>
      `aerial drone photography of ${v.fullName || v.name}, terraced tea plantations covering rolling hills, morning mist rising over tea fields, traditional tea processing village, golden hour warm light, Hubei Province China, 4K, no people, peaceful landscape`,
  },
  民族村寨: {
    style: '纪实摄影',
    prompt: (v) =>
      `documentary photography of ${v.fullName || v.name}, traditional Tujia ethnic minority village, iconic wooden stilt houses (diaojiaolou) on mountain slope, lush green mountain backdrop, rich cultural atmosphere, warm natural light, Hubei Province China, 4K, no people`,
  },
  农旅融合: {
    style: '航拍',
    prompt: (v) =>
      `aerial view of ${v.fullName || v.name}, beautiful rural tourism village surrounded by golden farmlands and fruit orchards, winding country roads, peaceful eco-countryside, golden hour sunset lighting, Hubei Province China, 4K, no people`,
  },
  文旅基础: {
    style: '新中式插画',
    prompt: (v) =>
      `Chinese ink wash painting style illustration of ${v.fullName || v.name}, elegant traditional village scenery, watercolor texture, artistic flowing composition, warm earthy tones, misty mountains in background, serene poetic atmosphere, clean minimalist`,
  },
  默认: {
    style: '新中式插画',
    prompt: (v) =>
      `Chinese ink wash painting style illustration of ${v.fullName || v.name}, beautiful village landscape, traditional Chinese countryside, watercolor texture, warm earthy colors, elegant artistic composition`,
  },
}

/**
 * 为村庄获取推荐的 Prompt。
 * @param {object} village - { name, fullName, type }
 * @returns {{ style: string, prompt: string }}
 */
export function getPromptForVillage(village) {
  const t = PROMPT_TEMPLATES[village.type] || PROMPT_TEMPLATES['默认']
  return { style: t.style, prompt: t.prompt(village) }
}

// ── 图片存储 ──

/**
 * 将 buffer 保存到 public/images/villages/ 目录。
 * @param {Buffer} buffer - 图片数据
 * @param {string} villageId - 村庄ID
 * @param {string} ext - 扩展名 (如 '.png', '.webp')
 * @param {string} projectRoot - 项目根目录
 * @returns {string} 本地相对路径
 */
export function saveCoverFile(buffer, villageId, ext, projectRoot) {
  const dir = join(projectRoot, 'public', 'images', 'villages')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const filename = `${villageId}_cover${ext}`
  const filePath = join(dir, filename)

  // 删除旧封面文件（如有）
  try {
    const oldFiles = ['.png', '.jpg', '.webp', '.jpeg']
    for (const e of oldFiles) {
      if (e === ext) continue
      try { unlinkSync(join(dir, `${villageId}_cover${e}`)) } catch { /* ignore */ }
    }
  } catch { /* ignore */ }

  writeFileSync(filePath, buffer)
  return `/images/villages/${filename}`
}

/**
 * 管理员直接上传封面：设村庄 cover。
 * @param {object} db
 * @param {string} villageId
 * @param {Buffer} buffer - 图片数据
 * @param {string} originalName - 原始文件名（取扩展名）
 * @param {string} projectRoot
 * @returns {string} 存储后的路径
 */
export function adminUploadCover(db, villageId, buffer, originalName, projectRoot) {
  const now = new Date().toISOString()
  const ext = extname(originalName).toLowerCase() || '.png'

  const path = saveCoverFile(buffer, villageId, ext, projectRoot)

  db.prepare(
    `UPDATE villages SET cover = ?, cover_source = 'ai', cover_updated_at = ? WHERE id = ?`,
  ).run(path, now, villageId)

  return path
}

// ── 投稿审核 ──

/**
 * 提交封面候选（队员上传）。
 */
export function submitCover(db, { villageId, url, submitter, teamName, teamId }) {
  const now = new Date().toISOString()
  const stmt = db.prepare(
    `INSERT INTO cover_submissions (village_id, url, submitter, team_name, team_id, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
  )
  const info = stmt.run(villageId, url, submitter, teamName, teamId || null, now)
  return { id: info.lastInsertRowid, villageId, url, submitter, teamName, status: 'pending', createdAt: now }
}

/**
 * 审核通过投稿 → 更新村庄封面。
 */
export function approveSubmission(db, submissionId, reviewedBy) {
  const now = new Date().toISOString()
  const sub = db.prepare('SELECT * FROM cover_submissions WHERE id = ?').get(submissionId)
  if (!sub) throw new Error('投稿不存在')
  if (sub.status !== 'pending') throw new Error(`投稿状态为 ${sub.status}，不可审核`)

  const run = db.transaction(() => {
    db.prepare(
      `UPDATE cover_submissions SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
    ).run(reviewedBy, now, submissionId)

    db.prepare(
      `UPDATE villages SET cover = ?, cover_source = 'upload', cover_updated_at = ? WHERE id = ?`,
    ).run(sub.url, now, sub.village_id)
  })
  run()

  return { villageId: sub.village_id, newCover: sub.url }
}

/**
 * 驳回投稿。
 */
export function rejectSubmission(db, submissionId, note, reviewedBy) {
  const now = new Date().toISOString()
  const sub = db.prepare('SELECT * FROM cover_submissions WHERE id = ?').get(submissionId)
  if (!sub) throw new Error('投稿不存在')
  if (sub.status !== 'pending') throw new Error(`投稿状态为 ${sub.status}，不可审核`)

  db.prepare(
    `UPDATE cover_submissions SET status = 'rejected', review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
  ).run(note, reviewedBy, now, submissionId)

  return { villageId: sub.village_id, status: 'rejected' }
}

/**
 * 查询投稿列表。
 */
export function listSubmissions(db, filters = {}) {
  let sql = 'SELECT * FROM cover_submissions WHERE 1=1'
  const params = []
  if (filters.status) { sql += ' AND status = ?'; params.push(filters.status) }
  if (filters.village_id) { sql += ' AND village_id = ?'; params.push(filters.village_id) }
  sql += ' ORDER BY created_at DESC'
  return db.prepare(sql).all(...params)
}

/**
 * 查询某用户的投稿记录。
 */
export function listMySubmissions(db, submitter) {
  return db
    .prepare('SELECT * FROM cover_submissions WHERE submitter = ? ORDER BY created_at DESC')
    .all(submitter)
}
