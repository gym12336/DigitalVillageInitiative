import { describe, it, expect, vi } from 'vitest'
import { chatJSON, chatVision, NoKeyError, DeepseekError } from '../../server/lib/deepseek.js'

describe('deepseek.chatJSON', () => {
  it('正常返回 JSON → 解析为对象', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"name":"张三","age":30}' } }] }),
    })
    const result = await chatJSON({
      system: '你是助手',
      user: '我叫什么',
      apiKey: 'sk-test',
      fetch: fetchImpl,
    })
    expect(result).toEqual({ name: '张三', age: 30 })
  })

  it('无 apiKey → 抛 NoKeyError（不重试）', async () => {
    const fetchImpl = vi.fn()
    await expect(chatJSON({ apiKey: '', fetch: fetchImpl })).rejects.toThrow(NoKeyError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('fetch 不可用 → 抛 DeepseekError', async () => {
    await expect(chatJSON({ apiKey: 'sk-test', fetch: null })).rejects.toThrow(DeepseekError)
  })

  it('HTTP 非 ok → 抛 DeepseekError + 重试一次', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Internal Error' })
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Internal Error' })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl, user: 'hi' })).rejects.toThrow(DeepseekError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('返回缺少 message.content → 抛 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: {} }] }),
    })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl })).rejects.toThrow(DeepseekError)
  })

  it('content 非合法 JSON → 抛 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'not json' } }] }),
    })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl })).rejects.toThrow(DeepseekError)
  })

  it('第一次失败、第二次成功 → 返回结果', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('network reset'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
      })
    const result = await chatJSON({ apiKey: 'sk-test', fetch: fetchImpl, user: 'ping' })
    expect(result).toEqual({ ok: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

describe('deepseek.chatVision', () => {
  it('正常返回描述文本', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '一张竹编工艺照片' } }] }),
    })
    const result = await chatVision({
      prompt: '描述图片',
      imageDataUrl: 'data:image/png;base64,abc',
      apiKey: 'sk-test',
      fetch: fetchImpl,
    })
    expect(result).toBe('一张竹编工艺照片')
  })

  it('无 apiKey → 抛 NoKeyError', async () => {
    await expect(chatVision({ apiKey: '', imageDataUrl: 'data:image/png;base64,x' })).rejects.toThrow(NoKeyError)
  })

  it('缺少 imageDataUrl → 抛 DeepseekError', async () => {
    await expect(chatVision({ apiKey: 'sk-test' })).rejects.toThrow(DeepseekError)
  })

  it('fetch 不可用 → 抛 DeepseekError', async () => {
    await expect(chatVision({ apiKey: 'sk-test', imageDataUrl: 'data:image/png;base64,x', fetch: null })).rejects.toThrow(DeepseekError)
  })

  it('HTTP 非 ok → 抛 DeepseekError（不重试）', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Server Error' })
    await expect(chatVision({ apiKey: 'sk-test', fetch: fetchImpl, imageDataUrl: 'data:image/png;base64,x' })).rejects.toThrow(DeepseekError)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('网络错误 → 包装为 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new Error('network down'))
    await expect(chatVision({ apiKey: 'sk-test', fetch: fetchImpl, imageDataUrl: 'data:image/png;base64,x' })).rejects.toThrow(DeepseekError)
  })

  it('返回缺少 content → 抛 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: {} }] }),
    })
    await expect(chatVision({ apiKey: 'sk-test', fetch: fetchImpl, imageDataUrl: 'data:image/png;base64,x' })).rejects.toThrow(DeepseekError)
  })

  it('DeepseekError 支持 cause 参数', () => {
    const cause = new Error('root')
    const err = new DeepseekError('包装错误', cause)
    expect(err.cause).toBe(cause)
    expect(err.name).toBe('DeepseekError')
  })

  it('DeepseekError 无 cause 时正常构造', () => {
    const err = new DeepseekError('简单错误')
    expect(err.message).toBe('简单错误')
    expect(err.name).toBe('DeepseekError')
    expect(err.cause).toBeUndefined()
  })
})
