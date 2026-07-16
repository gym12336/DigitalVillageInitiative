import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock getToken from api.js BEFORE importing the module under test
vi.mock('../modules/practice/mine/api.js', () => ({
  getToken: vi.fn(() => ''),
}))

import { getToken } from '../modules/practice/mine/api.js'
import {
  uploadMedia,
  extractUploadedDoc,
  extractAndStoreDoc,
  describeImage,
  importZip,
} from '../modules/practice/mine/mediaApi.js'

describe('mediaApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    getToken.mockReturnValue('')
  })

  describe('uploadMedia', () => {
    it('sends multipart POST and returns media object', async () => {
      const mockMedia = { url: '/files/1.png', name: 'photo.png', size: 1024, ext: '.png', kind: 'image' }
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ media: mockMedia })),
      })

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      const result = await uploadMedia('dossier-1', file)

      expect(result).toEqual(mockMedia)
      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      )
    })
  })

  describe('extractUploadedDoc', () => {
    it('sends multipart POST and returns text extraction result', async () => {
      const mockResult = { text: 'Hello world', truncated: false }
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockResult)),
      })

      const file = new File(['data'], 'doc.txt', { type: 'text/plain' })
      const result = await extractUploadedDoc('dossier-1', file)

      expect(result).toEqual(mockResult)
      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media/extract-text',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      )
    })
  })

  describe('extractAndStoreDoc', () => {
    it('sends multipart POST and returns media + text', async () => {
      const mockResult = {
        media: { url: '/files/1.txt', name: 'doc.txt', size: 512, ext: '.txt', kind: 'document' },
        text: 'Hello world',
        truncated: false,
      }
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockResult)),
      })

      const file = new File(['data'], 'doc.txt', { type: 'text/plain' })
      const result = await extractAndStoreDoc('dossier-1', file)

      expect(result).toEqual(mockResult)
      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media/extract-and-store',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      )
    })
  })

  describe('describeImage', () => {
    it('sends multipart POST and returns AI description result', async () => {
      const mockResult = { available: true, description: 'A beautiful landscape' }
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockResult)),
      })

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      const result = await describeImage('dossier-1', file)

      expect(result).toEqual(mockResult)
      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media/describe-image',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      )
    })
  })

  describe('importZip', () => {
    it('sends multipart POST and returns import result', async () => {
      const mockResult = {
        materials: [],
        drafts: { people: [], metrics: [], materialHints: [] },
        skipped: 0,
        imported: 5,
        total: 5,
      }
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockResult)),
      })

      const file = new File(['data'], 'archive.zip', { type: 'application/zip' })
      const result = await importZip('dossier-1', file)

      expect(result).toEqual(mockResult)
      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media/import-zip',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      )
    })
  })

  describe('postForm error handling', () => {
    it('throws network error on fetch rejection', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      await expect(uploadMedia('dossier-1', file)).rejects.toThrow('无法连接服务器，请检查网络或后端是否启动')
    })

    it('throws with status on non-ok response with JSON error', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        text: () => Promise.resolve(JSON.stringify({ error: '不支持的文件类型' })),
      })

      const file = new File(['data'], 'bad.bin', { type: 'application/octet-stream' })
      await expect(uploadMedia('dossier-1', file)).rejects.toThrow('不支持的文件类型')
    })

    it('throws generic error on non-ok response without JSON error', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('Internal Server Error'),
      })

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      await expect(uploadMedia('dossier-1', file)).rejects.toThrow('请求失败（500）')
    })

    it('includes Authorization header when token is set', async () => {
      getToken.mockReturnValue('test-token-123')
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ media: { url: '/f/1.png' } })),
      })

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      await uploadMedia('dossier-1', file)

      expect(fetch).toHaveBeenCalledWith(
        '/api/practice/media',
        expect.objectContaining({
          headers: { Authorization: 'Bearer test-token-123' },
        }),
      )
    })

    it('handles empty response body gracefully', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(''),
      })

      const file = new File(['data'], 'photo.png', { type: 'image/png' })
      const result = await uploadMedia('dossier-1', file)

      // Returns null because data is null -> data && data.media is null
      expect(result).toBeNull()
    })
  })
})
