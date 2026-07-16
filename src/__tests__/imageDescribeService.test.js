import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockChatVision = vi.hoisted(() => vi.fn())
const mockNoKeyError = vi.hoisted(() => {
  return class NoKeyError extends Error {
    constructor() {
      super('DEEPSEEK_API_KEY 未配置')
      this.name = 'NoKeyError'
    }
  }
})

vi.mock('../../server/lib/deepseek.js', () => ({
  chatVision: mockChatVision,
  NoKeyError: mockNoKeyError,
}))

import { describeImage } from '../../server/services/imageDescribeService.js'

describe('describeImage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('不支持的文件格式 → available:false', async () => {
    const r = await describeImage(Buffer.from('fake'), 'photo.psd')
    expect(r.available).toBe(false)
    expect(r.reason).toBe('不支持的图片格式')
  })

  it('空 buffer → available:false', async () => {
    const r = await describeImage(Buffer.alloc(0), 'photo.jpg')
    expect(r.available).toBe(false)
    expect(r.reason).toBe('空文件')
  })

  it('null buffer → available:false', async () => {
    const r = await describeImage(null, 'photo.png')
    expect(r.available).toBe(false)
    expect(r.reason).toBe('空文件')
  })

  it('正常调用 chatVision 成功 → available:true', async () => {
    mockChatVision.mockResolvedValueOnce('这是一张乡村实践活动的照片')
    const r = await describeImage(Buffer.from('fake-img'), 'photo.jpg')
    expect(r.available).toBe(true)
    expect(r.description).toBe('这是一张乡村实践活动的照片')
  })

  it('chatVision 返回空串 → available:false', async () => {
    mockChatVision.mockResolvedValueOnce('   ')
    const r = await describeImage(Buffer.from('fake-img'), 'photo.png')
    expect(r.available).toBe(false)
    expect(r.reason).toBe('模型未返回描述')
  })

  it('NoKeyError → available:false + AI密钥未配置', async () => {
    mockChatVision.mockRejectedValueOnce(new mockNoKeyError())
    const r = await describeImage(Buffer.from('fake-img'), 'photo.webp')
    expect(r.available).toBe(false)
    expect(r.reason).toBe('AI 未配置密钥')
  })

  it('其他异常 → available:false + 模型不支持', async () => {
    mockChatVision.mockRejectedValueOnce(new Error('Some API error'))
    const r = await describeImage(Buffer.from('fake-img'), 'photo.jpg')
    expect(r.available).toBe(false)
    expect(r.reason).toContain('模型暂不支持')
  })

  it('支持 webp/gif/bmp 格式', async () => {
    mockChatVision.mockResolvedValueOnce('webp 描述')
    const r = await describeImage(Buffer.from('img'), 'test.WEBP', { chatImpl: mockChatVision })
    expect(r.available).toBe(true)
  })

  it('注入 chatImpl → 用注入的实现', async () => {
    const injected = vi.fn().mockResolvedValueOnce('来自注入')
    const r = await describeImage(Buffer.from('img'), 'photo.jpg', { chatImpl: injected })
    expect(r.available).toBe(true)
    expect(r.description).toBe('来自注入')
    expect(injected).toHaveBeenCalledTimes(1)
    expect(mockChatVision).not.toHaveBeenCalled()
  })
})
