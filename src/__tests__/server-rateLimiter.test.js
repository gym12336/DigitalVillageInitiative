import { describe, it, expect, vi } from 'vitest'
import { TokenBucket, rateLimitedFetch } from '../../server/lib/rateLimiter.js'

describe('TokenBucket', () => {
  it('初始有 tokens=maxTokens', () => {
    const b = new TokenBucket(10, 10)
    expect(b.available).toBeCloseTo(10, 1)
  })

  it('acquire 消耗一个 token', async () => {
    const b = new TokenBucket(10, 10)
    await b.acquire()
    expect(b.available).toBeLessThan(10)
  })

  it('tryAcquire 无令牌时返回 false', () => {
    const b = new TokenBucket(0.1, 1)
    b.tokens = 0
    expect(b.tryAcquire()).toBe(false)
  })

  it('tryAcquire 有令牌时返回 true 并消耗', () => {
    const b = new TokenBucket(10, 10)
    expect(b.tryAcquire()).toBe(true)
    expect(b.available).toBeCloseTo(9, 0)
  })

  it('并发 acquire —— 50 个请求不会超发', async () => {
    const b = new TokenBucket(5, 5)
    b._refill = () => { b.lastRefill = Date.now() } // 不补充，模拟瞬时高并发

    let acquired = 0
    Array.from({ length: 50 }, async () => {
      await b.acquire()
      acquired++
    })
    // 让前 5 个同步 acquire 的微任务执行完
    await new Promise(r => setTimeout(r, 10))
    expect(acquired).toBeLessThanOrEqual(5)
  })

  it('_refill 按速率恢复令牌', async () => {
    const b = new TokenBucket(100, 10) // 100/秒
    b.tokens = 0
    b.lastRefill = Date.now() - 100 // 过去了 100ms
    b._refill()
    expect(b.tokens).toBeCloseTo(10, 0) // 100/秒 * 0.1秒 = 10
  })

  it('tokens 不超过 maxTokens', () => {
    const b = new TokenBucket(100, 5)
    b.lastRefill = Date.now() - 10000 // 10 秒前
    b._refill()
    expect(b.tokens).toBe(5) // capped at maxTokens
  })
})

describe('rateLimitedFetch', () => {
  it('正常响应 → 直接返回', async () => {
    const bucket = new TokenBucket(10, 10)
    const res = { status: 200, ok: true }
    const fn = vi.fn().mockResolvedValue(res)
    const r = await rateLimitedFetch(bucket, fn)
    expect(r).toBe(res)
  })

  it('429 → 等待后重试', async () => {
    const bucket = new TokenBucket(10, 10)
    const okRes = { status: 200, ok: true }
    const fn = vi.fn()
      .mockResolvedValueOnce({ status: 429, headers: { get: () => '0' } })
      .mockResolvedValueOnce(okRes)
    const r = await rateLimitedFetch(bucket, fn, { baseDelayMs: 10 })
    expect(r).toBe(okRes)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('网络错误 → 退避重试', async () => {
    const bucket = new TokenBucket(10, 10)
    const okRes = { status: 200, ok: true }
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(okRes)
    const r = await rateLimitedFetch(bucket, fn, { baseDelayMs: 1 })
    expect(r).toBe(okRes)
  })

  it('全部重试失败 → 抛错', async () => {
    const bucket = new TokenBucket(10, 10)
    const fn = vi.fn().mockRejectedValue(new Error('always fail'))
    await expect(rateLimitedFetch(bucket, fn, { maxRetries: 2, baseDelayMs: 1 })).rejects.toThrow(/超过最大重试/)
  })
})
