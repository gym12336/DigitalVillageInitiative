// 封面路由：队员投稿 + 管理员上传/审核。
import { Router } from 'express'
import { makeAuth } from '../middleware/auth.js'
import {
  getPromptForVillage,
  adminUploadCover,
  submitCover,
  approveSubmission,
  rejectSubmission,
  listSubmissions,
  listMySubmissions,
} from '../services/coverService.js'

/** 获取用户显示名（优先 display_name，否则 username）。 */
function getDisplayName(db, userId) {
  const row = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(userId)
  return row ? (row.display_name || row.username) : ''
}

/** 简易管理员检查。 */
const ADMIN_USERS = ['admin', 'gym']

function adminRequired(req, res, next) {
  const user = req.user
  if (!user || !ADMIN_USERS.includes(user.username)) {
    return res.status(403).json({ error: '需要管理员权限' })
  }
  next()
}

/**
 * 创建封面路由。
 */
export function makeCoverRouter(db, secret) {
  const router = Router()
  const auth = makeAuth(secret, db)

  // ── 队员端 ──

  // POST /api/covers/submit — 队员上传实拍封面候选
  router.post('/submit', auth, (req, res) => {
    try {
      const { villageId, url, teamName, teamId } = req.body
      if (!villageId || !url) {
        return res.status(400).json({ error: 'villageId 和 url 必填' })
      }
      const displayName = getDisplayName(db, req.user.id)
      const sub = submitCover(db, {
        villageId,
        url,
        submitter: displayName,
        teamName: teamName || '',
        teamId: teamId || null,
      })
      res.json({ ok: true, submission: sub })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // GET /api/covers/my-submissions — 我的投稿记录
  router.get('/my-submissions', auth, (req, res) => {
    try {
      const name = getDisplayName(db, req.user.id)
      const submissions = listMySubmissions(db, name)
      res.json({ submissions })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // ── 管理端 ──

  // GET /api/covers/admin/villages — 村庄封面总览列表（含推荐prompt）
  router.get('/admin/villages', auth, adminRequired, (req, res) => {
    try {
      const list = db
        .prepare('SELECT id, name, full_name, type, cover, cover_source, cover_updated_at FROM villages ORDER BY name')
        .all()
      res.json({
        villages: list.map((v) => ({
          id: v.id,
          name: v.name,
          fullName: v.full_name,
          type: v.type || '',
          cover: v.cover,
          coverSource: v.cover_source,
          coverUpdatedAt: v.cover_updated_at,
          prompt: getPromptForVillage({ name: v.name, fullName: v.full_name, type: v.type }),
        })),
      })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // POST /api/covers/admin/upload — 管理员上传封面（multipart）
  router.post('/admin/upload', auth, adminRequired, async (req, res) => {
    try {
      // 用 multer 或手动解析 multipart
      const contentType = req.headers['content-type'] || ''
      if (!contentType.includes('multipart/form-data')) {
        return res.status(400).json({ error: '需要 multipart/form-data' })
      }

      // 手动解析简单 multipart（单文件 + villageId 字段）
      const boundary = contentType.split('boundary=')[1]
      if (!boundary) return res.status(400).json({ error: '缺少 boundary' })

      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = Buffer.concat(chunks).toString('binary')
      const parts = body.split('--' + boundary)

      let villageId = ''
      let fileBuffer = null
      let fileName = 'cover.png'

      for (const part of parts) {
        if (part.includes('Content-Disposition')) {
          const nameMatch = part.match(/name="([^"]+)"/)
          const key = nameMatch ? nameMatch[1] : ''
          const dataStart = part.indexOf('\r\n\r\n')
          if (dataStart === -1) continue
          const rawData = part.slice(dataStart + 4)
          const cleanData = rawData.endsWith('\r\n') ? rawData.slice(0, -2) : rawData

          if (key === 'villageId') {
            villageId = cleanData.trim()
          } else if (key === 'file') {
            const filenameMatch = part.match(/filename="([^"]+)"/)
            fileName = filenameMatch ? filenameMatch[1] : 'cover.png'
            fileBuffer = Buffer.from(cleanData, 'binary')
          }
        }
      }

      if (!villageId) return res.status(400).json({ error: 'villageId 必填' })
      if (!fileBuffer || fileBuffer.length === 0) return res.status(400).json({ error: '请选择图片文件' })

      // 检查村庄存在
      const village = db.prepare('SELECT id FROM villages WHERE id = ?').get(villageId)
      if (!village) return res.status(404).json({ error: '村庄不存在' })

      const projectRoot = process.cwd()
      const path = adminUploadCover(db, villageId, fileBuffer, fileName, projectRoot)

      res.json({ ok: true, villageId, cover: path })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // GET /api/covers/admin/submissions — 投稿列表
  router.get('/admin/submissions', auth, adminRequired, (req, res) => {
    try {
      const { status, village_id } = req.query
      const submissions = listSubmissions(db, { status, village_id })
      res.json({ submissions })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // POST /api/covers/admin/approve — 审核通过
  router.post('/admin/approve', auth, adminRequired, (req, res) => {
    try {
      const { submissionId } = req.body
      if (!submissionId) return res.status(400).json({ error: 'submissionId 必填' })
      const reviewer = getDisplayName(db, req.user.id)
      const result = approveSubmission(db, submissionId, reviewer)
      res.json({ ok: true, ...result })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // POST /api/covers/admin/reject — 驳回投稿
  router.post('/admin/reject', auth, adminRequired, (req, res) => {
    try {
      const { submissionId, note } = req.body
      if (!submissionId) return res.status(400).json({ error: 'submissionId 必填' })
      const reviewer = getDisplayName(db, req.user.id)
      const result = rejectSubmission(db, submissionId, note || '', reviewer)
      res.json({ ok: true, ...result })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  return router
}
