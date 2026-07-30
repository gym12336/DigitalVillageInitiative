// 档案读写 + 权限判定。纯逻辑，db 显式传入，可用内存库单测。
// 多队后授权改用 memberships（assertMember），teamId 由调用方显式传入：
//   - 列表/建档/导入：显式 teamId，assertMember(用户, teamId)
//   - 读/改：由档案自身的 team_id 反查，assertMember(用户, 档案.team_id)
//   - 删除额外要求：created_by === 用户 id（只能删自己创建的），与 role 无关
import { httpError, validateDossier, validateTeamId } from '../lib/validate.js'
import { assertMember } from './teamService.js'

// —— 读 ——

function rowById(db, id) {
  return db.prepare('SELECT * FROM dossiers WHERE id = ?').get(id)
}

/**
 * 列出指定队全部档案，updated_at 倒序（校验我是该队成员）。方案 A：
 * 不返回完整 payload，用 json_extract 在 SQL 里抽出几个标量预览字段
 * （idea/village/topic/targetVillage），供列表卡片展示，避免在 JS 里全量解析 JSON。
 */
export function listForTeam(db, user, teamId) {
  const tid = validateTeamId(teamId)
  assertMember(db, user.id, tid)
  return db
    .prepare(
      `SELECT id, title, stage, created_by, updated_at,
              json_extract(payload, '$.idea')               AS idea,
              json_extract(payload, '$.village')            AS village,
              json_extract(payload, '$.villageId')          AS villageId,
              json_extract(payload, '$.published')          AS published,
              json_extract(payload, '$.plan.topic')         AS topic,
              json_extract(payload, '$.plan.targetVillage') AS targetVillage
       FROM dossiers WHERE team_id = ? ORDER BY updated_at DESC`,
    )
    .all(tid)
}

/**
 * 公开成果长廊：跨队列出所有「已发布」档案的预览（无需登录也可读，故不校验成员）。
 * 用 json_extract 在 SQL 内抽标量预览字段，避免全量解析 payload。
 * 只出 published=true 的档案；按发布时间倒序，可选按 villageId 过滤。
 * 数据量：几百份档案全表扫描足够（SQLite JSON 无索引，规模够小）。
 */
export function listPublished(db, { villageId = '', limit = 60 } = {}) {
  const where = [`json_extract(payload, '$.published') = 1`]
  const params = []
  if (villageId) {
    where.push(`json_extract(payload, '$.villageId') = ?`)
    params.push(villageId)
  }
  const n = Math.min(Math.max(Number(limit) || 60, 1), 200)
  return db
    .prepare(
      `SELECT id, title, team_id,
              json_extract(payload, '$.idea')          AS idea,
              json_extract(payload, '$.village')       AS village,
              json_extract(payload, '$.villageId')     AS villageId,
              json_extract(payload, '$.province')      AS province,
              json_extract(payload, '$.cover')         AS cover,
              json_extract(payload, '$.publishedAt')   AS publishedAt,
              json_extract(payload, '$.plan.topic')    AS topic
       FROM dossiers
       WHERE ${where.join(' AND ')}
       ORDER BY json_extract(payload, '$.publishedAt') DESC
       LIMIT ?`,
    )
    .all(...params, n)
}

/** 取单份档案完整数据（校验我是该档案所属队成员）。返回解析后的 dossier 对象。 */
export function getForUser(db, user, id) {
  const row = rowById(db, id)
  if (!row) throw httpError(404, '档案不存在')
  assertMember(db, user.id, row.team_id)
  return JSON.parse(row.payload)
}

/**
 * 公开读取单份「已发布」档案（无需登录，供成果长廊详情页）。
 * 未发布或不存在一律 404（不泄露未公开档案的存在与内容）。
 */
export function getPublished(db, id) {
  const row = rowById(db, id)
  if (!row) throw httpError(404, '成果不存在')
  const dossier = JSON.parse(row.payload)
  if (!dossier.published) throw httpError(404, '成果不存在')
  return dossier
}

// —— 写 ——

/** 新建（显式 teamId，校验我是该队成员）。id 冲突抛 409。记建档人。返回落库的 dossier。 */
export function create(db, user, teamId, dossier, now = new Date().toISOString()) {
  const tid = validateTeamId(teamId)
  assertMember(db, user.id, tid)
  const { id, title, stage, payload } = validateDossier(dossier)
  if (rowById(db, id)) throw httpError(409, '档案 id 已存在')
  db.prepare(
    `INSERT INTO dossiers (id, team_id, created_by, title, stage, payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, tid, user.id, title, stage, payload, now, now)
  return getForUser(db, user, id)
}

/**
 * 全量更新（校验我是该档案所属队成员）。title/stage 从 payload 抽取（单一数据源）。
 *
 * 可选乐观锁：传 opts.expectedUpdatedAt（客户端读取档案时拿到的 updated_at）时，
 * 若与库中当前值不一致，说明期间已被他人保存过 → 抛 409，避免"后写静默覆盖先写"。
 * 不传则保持原有全量覆盖语义（向后兼容，现有调用不受影响）。
 */
export function update(db, user, id, dossier, now = new Date().toISOString(), opts = {}) {
  const row = rowById(db, id)
  if (!row) throw httpError(404, '档案不存在')
  assertMember(db, user.id, row.team_id)
  if (opts.expectedUpdatedAt != null && row.updated_at !== opts.expectedUpdatedAt) {
    throw httpError(409, '档案已被他人修改，请刷新后重试')
  }
  const { title, stage, payload } = validateDossier({ ...dossier, id })
  db.prepare(
    'UPDATE dossiers SET title = ?, stage = ?, payload = ?, updated_at = ? WHERE id = ?',
  ).run(title, stage, payload, now, id)
  return getForUser(db, user, id)
}

/**
 * 发布 / 取消发布一份档案（校验我是该档案所属队成员）。
 * - 把 payload 里的 published/publishedAt/cover 写实，title/stage 保持不变。
 * - 若档案关联了百科村庄（villageId 非空），联动该村 practices 计数：
 *   发布 +1、取消 -1（下限 0）。手填目标地（无 villageId）不计数。
 * - 幂等：状态未变则不重复调整计数。
 * 单事务保证「档案状态」与「村庄计数」一致。返回更新后的 dossier。
 */
export function setPublished(db, user, id, publish, now = new Date().toISOString()) {
  const row = rowById(db, id)
  if (!row) throw httpError(404, '档案不存在')
  assertMember(db, user.id, row.team_id)

  const dossier = JSON.parse(row.payload)
  const was = !!dossier.published
  const want = !!publish
  if (was === want) return dossier // 幂等：无变化直接返回

  dossier.published = want
  dossier.publishedAt = want ? now : ''
  const { title, stage, payload } = validateDossier({ ...dossier, id })

  const villageId = dossier.villageId || ''
  const run = db.transaction(() => {
    db.prepare(
      'UPDATE dossiers SET title = ?, stage = ?, payload = ?, updated_at = ? WHERE id = ?',
    ).run(title, stage, payload, now, id)
    if (villageId) {
      // 计数下限 0，避免历史脏数据把计数刷成负。
      const delta = want ? 1 : -1
      db.prepare(
        'UPDATE villages SET practices = MAX(0, practices + ?) WHERE id = ?',
      ).run(delta, villageId)
    }
  })
  run()
  return dossier
}

/** 删除（校验我是该队成员且本人建档）。返回 true。 */
export function remove(db, user, id) {
  const row = rowById(db, id)
  if (!row) throw httpError(404, '档案不存在')
  assertMember(db, user.id, row.team_id)
  if (row.created_by !== user.id) throw httpError(403, '只能删除自己创建的档案')
  db.prepare('DELETE FROM dossiers WHERE id = ?').run(id)
  return true
}

/**
 * 一次性迁移导入到指定队（校验我是该队成员）：单事务全或无。每条重铸 id
 * （不复用旧 id），原 id 记入 payload.migratedFrom。任一条失败整批回滚。
 * @param genId - (index) => string，注入以便测试可复现
 * 返回 { imported, ids }。
 */
export function importBatch(db, user, teamId, dossiers, genId, now = new Date().toISOString()) {
  const tid = validateTeamId(teamId)
  assertMember(db, user.id, tid)
  if (!Array.isArray(dossiers)) throw httpError(400, 'dossiers 必须是数组')

  const insert = db.prepare(
    `INSERT INTO dossiers (id, team_id, created_by, title, stage, payload, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const run = db.transaction(() => {
    const ids = []
    dossiers.forEach((d, i) => {
      const newId = genId(i)
      // 重铸 id，原 id 留痕；title/stage 经 validate 从 payload 抽取。
      const reforged = { ...d, id: newId, migratedFrom: d && d.id }
      const { title, stage, payload } = validateDossier(reforged)
      const createdAt = (d && d.createdAt) || now
      insert.run(newId, tid, user.id, title, stage, payload, createdAt, now)
      ids.push(newId)
    })
    return ids
  })
  const ids = run() // 抛错则整批回滚
  return { imported: ids.length, ids }
}
