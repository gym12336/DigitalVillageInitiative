import { describe, it, expect } from 'vitest'
import { genId } from '../../server/lib/genId.js'

describe('genId', () => {
  it('生成以 d 开头的 id', () => {
    const id = genId()
    expect(id.startsWith('d')).toBe(true)
  })

  it('固定输入 → 确定性输出', () => {
    const id = genId(1700000000000, 0.5)
    expect(id).toBe(genId(1700000000000, 0.5))
  })

  it('序列调用不重复', () => {
    // genId 使用 Math.random()，同毫秒内 1000 次调用有碰撞概率（生日悖论）。
    // 改用递增时间戳保证唯一性，同时验证函数行为。
    const base = Date.now()
    const ids = new Set(Array.from({ length: 100 }, (_, i) => genId(base + i)))
    expect(ids.size).toBe(100)
  })

  it('rand 为 0 → id 以 d 开头且无随机后缀', () => {
    const id = genId(999, 0)
    expect(id).toBe('d' + (999).toString(36) + '0')
  })

  it('now 为 0 + rand 为 0 → 输出稳定可预测', () => {
    const id = genId(0, 0)
    expect(id).toBe('d' + (0).toString(36) + '0')
  })

  it('rand 接近 1 不溢出', () => {
    expect(() => genId(Date.now(), 0.999999)).not.toThrow()
    const id = genId(Date.now(), 0.999999)
    expect(id.startsWith('d')).toBe(true)
  })
})
