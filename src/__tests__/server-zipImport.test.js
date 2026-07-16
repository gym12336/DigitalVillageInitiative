import { describe, it, expect, vi } from 'vitest'
import { importZip, ZIP_LIMITS } from '../../server/services/zipImportService.js'

// 构造一个假 jszip：forEach 遍历给定条目，async 返回 buffer。
function fakeZip(files) {
  // files: [{ path, dir?, content(string) }]
  return {
    loadAsync: vi.fn(async () => ({
      forEach(cb) {
        for (const f of files) cb(f.path, { dir: !!f.dir, async: async () => Buffer.from(f.content || '') })
      },
    })),
  }
}

const baseArgs = (jszip, over = {}) => ({
  dossierId: 'd1',
  baseDir: '/tmp/up',
  deps: {
    jszip,
    storeFileImpl: async ({ file }) => ({
      url: `/uploads/practice/d1/x-${file.originalname}`,
      name: file.originalname,
      size: file.size,
      ext: file.originalname.split('.').pop(),
      kind: file.originalname.endsWith('.txt') ? 'doc' : 'image',
    }),
    extractTextImpl: async () => ({ text: '访谈全文……', truncated: false }),
    extractImpl: async () => ({ people: [{ name: '王建国', quote: '好' }], metrics: [], materialHints: [], source: 'ai' }),
    ...over,
  },
})

describe('zipImportService.importZip', () => {
  it('解压多文件：图片存盘、文本档触发抽取', async () => {
    const jszip = fakeZip([
      { path: 'photo.jpg', content: 'img' },
      { path: 'note.txt', content: '一段访谈' },
    ])
    const r = await importZip(Buffer.from('zip'), baseArgs(jszip))
    expect(r.imported).toBe(2)
    expect(r.materials).toHaveLength(2)
    // 文本档抽取的草稿并入
    expect(r.drafts.people).toHaveLength(1)
    expect(r.drafts.people[0].sourceFile).toBe('note.txt')
  })

  it('抽取结果含 places → 并入 drafts.places（回归：曾漏处理导致足迹为空）', async () => {
    const jszip = fakeZip([{ path: 'note.txt', content: '一段访谈' }])
    const r = await importZip(Buffer.from('zip'), baseArgs(jszip, {
      extractImpl: async () => ({
        people: [], metrics: [], materialHints: [],
        places: [{ name: '上屋祠堂', date: '7/5', event: '测绘' }],
        source: 'ai',
      }),
    }))
    expect(r.drafts.places).toHaveLength(1)
    expect(r.drafts.places[0].name).toBe('上屋祠堂')
    expect(r.drafts.places[0].sourceFile).toBe('note.txt')
  })

  it('跳过目录 / __MACOSX / 隐藏文件', async () => {
    const jszip = fakeZip([
      { path: 'sub/', dir: true },
      { path: '__MACOSX/x', content: 'meta' },
      { path: '.DS_Store', content: 'ds' },
      { path: 'ok.jpg', content: 'img' },
    ])
    const r = await importZip(Buffer.from('zip'), baseArgs(jszip))
    expect(r.imported).toBe(1)
    expect(r.materials[0].name).toBe('ok.jpg')
  })

  it('文件数超限 → 抛 413', async () => {
    const files = Array.from({ length: ZIP_LIMITS.maxFiles + 1 }, (_, i) => ({ path: `f${i}.jpg`, content: 'x' }))
    const jszip = fakeZip(files)
    await expect(importZip(Buffer.from('zip'), baseArgs(jszip))).rejects.toMatchObject({ status: 413 })
  })

  it('单文件存盘失败 → 记 skipped 继续，不中断整包', async () => {
    const jszip = fakeZip([
      { path: 'bad.jpg', content: 'x' },
      { path: 'good.jpg', content: 'y' },
    ])
    let n = 0
    const args = baseArgs(jszip, {
      storeFileImpl: async ({ file }) => {
        if (n++ === 0) throw new Error('太大')
        return { url: '/u/good', name: file.originalname, size: 1, ext: 'jpg', kind: 'image' }
      },
    })
    const r = await importZip(Buffer.from('zip'), args)
    expect(r.imported).toBe(1)
    expect(r.skipped).toHaveLength(1)
    expect(r.skipped[0].reason).toBe('太大')
  })

  it('空包 → 抛 400', async () => {
    const jszip = fakeZip([{ path: 'sub/', dir: true }])
    await expect(importZip(Buffer.from('zip'), baseArgs(jszip))).rejects.toMatchObject({ status: 400 })
  })

  it('损坏 zip（loadAsync 抛）→ 400', async () => {
    const jszip = { loadAsync: vi.fn(async () => { throw new Error('bad') }) }
    await expect(importZip(Buffer.from('zip'), baseArgs(jszip))).rejects.toMatchObject({ status: 400 })
  })

  it('解压总大小超限 → 抛 413', async () => {
    const orig = ZIP_LIMITS.maxTotalUncompressed
    ZIP_LIMITS.maxTotalUncompressed = 10 // 极低限额，容易触发
    try {
      // 两个 100 字节的文件 → 200 字节 > 10
      const jszip = fakeZip([
        { path: 'a.txt', content: 'a'.repeat(100) },
        { path: 'b.txt', content: 'b'.repeat(100) },
      ])
      await expect(importZip(Buffer.from('zip'), baseArgs(jszip))).rejects.toMatchObject({ status: 413 })
    } finally {
      ZIP_LIMITS.maxTotalUncompressed = orig
    }
  })

  it('文本抽取失败 → 材料仍入清单，不抛', async () => {
    const jszip = fakeZip([{ path: 'note.txt', content: 'text' }])
    const args = baseArgs(jszip, {
      extractTextImpl: async () => { throw new Error('parse fail') },
    })
    const r = await importZip(Buffer.from('zip'), args)
    expect(r.imported).toBe(1)
    expect(r.materials).toHaveLength(1)
    // 抽取失败，草稿为空
    expect(r.drafts.people).toHaveLength(0)
  })
})
