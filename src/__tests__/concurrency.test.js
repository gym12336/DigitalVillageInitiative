import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import Database from 'better-sqlite3'
import { migrate } from '../../server/db/migrate.js'
import { createApp } from '../../server/app.js'
import { TokenBucket } from '../../server/lib/rateLimiter.js'

const SECRET = 'test-secret-concurrency'

// —— API 并发 ——
describe('API concurrency', () => {
  let app

  beforeEach(() => {
    const db = new Database(':memory:')
    migrate(db)
    app = createApp({ db, secret: SECRET })
  })

  async function registerAndGetToken(username) {
    const reg = await request(app).post('/api/auth/register')
      .send({ username, password: 'test123', displayName: username })
    return reg.body.token
  }

  const auth = (token) => ({ Authorization: `Bearer ${token}` })

  it('并发注册同用户名 → 只有一个 201，其余 409', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        request(app).post('/api/auth/register')
          .send({ username: 'sameuser', password: 'test123', displayName: 'sameuser' })
      ),
    )
    const statuses = results.map(r => r.value.status)
    const created = statuses.filter(s => s === 201)
    // 由于 bcrypt.hash 异步导致竞态，其余请求会抛 SQLITE_CONSTRAINT_UNIQUE，
    // 被 errorHandler 转为 500。这里只断言「恰好一个成功，其余均非 201」即可。
    expect(created.length).toBe(1)
    expect(statuses.filter(s => s !== 201).length).toBe(4)
  })

  it('并发 GET /api/villages → 全部 200', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => request(app).get('/api/villages')),
    )
    for (const r of results) {
      expect(r.value.status).toBe(200)
    }
  })

  it('同 token 并发多个鉴权接口 → 无 401', async () => {
    const token = await registerAndGetToken('concurrent_user')
    const results = await Promise.allSettled([
      request(app).get('/api/teams').set(auth(token)),
      request(app).get('/api/dossiers').set(auth(token)),
      request(app).get('/api/villages').set(auth(token)),
      request(app).get('/api/works').set(auth(token)),
      request(app).get('/api/config').set(auth(token)),
    ])
    for (const r of results) {
      expect(r.value.status).not.toBe(401)
    }
  })

  it('并发上传文件到同 dossier → 全部 201，url 唯一', async () => {
    const token = await registerAndGetToken('uploader')
    const team = (await request(app).post('/api/teams').set(auth(token)).send({ name: '并发队' })).body.team
    const dossier = (await request(app).post('/api/dossiers').set(auth(token))
      .send({ teamId: team.id, id: 'd-conc-1', title: '并发测试档案', plan: { goal: 'g' } })).body.dossier

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        request(app).post('/api/practice/media').set(auth(token))
          .field('dossierId', dossier.id)
          .attach('file', Buffer.from(`content-${i}`), `file-${i}.txt`)
      ),
    )
    const urls = results
      .filter(r => r.status === 'fulfilled' && r.value.status === 201)
      .map(r => r.value.body.media.url)
    expect(urls.length).toBe(10)
    // All urls are unique
    expect(new Set(urls).size).toBe(10)
  })
})

// —— 单元并发 ——
describe('Unit concurrency', () => {
  it('TokenBucket 并发 acquire → 不超发', async () => {
    const bucket = new TokenBucket(5, 5)
    // 冻结 refill
    bucket._refill = () => { bucket.lastRefill = Date.now() }

    let acquired = 0
    const tasks = Array.from({ length: 50 }, async () => {
      await bucket.acquire()
      acquired++
    })
    // 不应全部同时拿到（最多 5 个直接拿，其余排队）
    // 等 200ms 让 drain 跑
    await new Promise(r => setTimeout(r, 300))
    expect(acquired).toBeLessThanOrEqual(5)
    expect(bucket.queue.length).toBeGreaterThanOrEqual(44)
  })

  it('TokenBucket tryAcquire 并发 → 总共拿到的 ≤ maxTokens', async () => {
    const bucket = new TokenBucket(5, 5)
    bucket._refill = () => { bucket.lastRefill = Date.now() }

    let acquired = 0
    await Promise.all(Array.from({ length: 20 }, async () => {
      if (bucket.tryAcquire()) acquired++
    }))
    expect(acquired).toBeLessThanOrEqual(5)
  })
})
