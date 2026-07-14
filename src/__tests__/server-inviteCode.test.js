import { describe, it, expect } from 'vitest'
import { makeInviteCode, makeUniqueInviteCode, CODE_LEN, ALPHABET } from '../../server/lib/inviteCode.js'

describe('inviteCode.makeInviteCode', () => {
  it('生成 8 位码，仅含合法字符', () => {
    const code = makeInviteCode()
    expect(code).toHaveLength(CODE_LEN)
    for (const c of code) expect(ALPHABET.includes(c)).toBe(true)
  })

  it('惰性随机源 → 确定性输出', () => {
    // 注入一个总是返回 0 的 rand，得到全 A
    const code = makeInviteCode(() => 0)
    expect(code).toBe('AAAAAAAA')
  })

  it('注入 rand 返回最大值 → 取字母表最后一个字符', () => {
    const code = makeInviteCode(() => 0.99999)
    expect(code).toHaveLength(CODE_LEN)
    // 每个字符都是最后一个字母表中的字符 '9'
    for (const c of code) expect(c).toBe('9')
  })

  it('连续调用不重复（统计意义上）', () => {
    const codes = new Set(Array.from({ length: 100 }, () => makeInviteCode()))
    expect(codes.size).toBe(100)
  })
})

describe('inviteCode.makeUniqueInviteCode', () => {
  it('无碰撞 → 首次即返回', () => {
    const exists = (c) => false
    const code = makeUniqueInviteCode(exists, () => 0)
    expect(code).toBe('AAAAAAAA')
  })

  it('前 3 次碰撞、第 4 次不撞 → 返回第 4 个', () => {
    let calls = 0
    const exists = (c) => ++calls <= 3
    const rand = () => 0.1
    const code = makeUniqueInviteCode(exists, rand, 10)
    expect(code).toBeTruthy()
    expect(calls).toBeGreaterThanOrEqual(3)
  })

  it('全部碰撞 → 抛错', () => {
    const exists = () => true
    expect(() => makeUniqueInviteCode(exists, () => 0, 5)).toThrow(/唯一邀请码/)
  })
})
