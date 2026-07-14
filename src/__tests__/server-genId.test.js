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
    const ids = new Set(Array.from({ length: 1000 }, () => genId()))
    expect(ids.size).toBe(1000)
  })

  it('rand 为 0 → id 以 d 开头且无随机后缀', () => {
    const id = genId(999, 0)
    expect(id).toBe('d' + (999).toString(36) + '0')
  })
})
