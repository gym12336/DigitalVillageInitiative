import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifestPath = join(root, 'docs', 'village-cover-production-manifest.json')
const dataPath = join(root, 'src', 'data', 'encyclopedia-villages.json')
const allowPartial = process.argv.includes('--allow-partial')

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const completed = manifest.villages.filter((item) => item.status === 'completed')

if (!allowPartial && completed.length !== manifest.villages.length) {
  throw new Error(`封面清单尚未完成：${completed.length}/${manifest.villages.length}，拒绝回写源数据`)
}

const missingAssets = completed.filter(
  (item) => !existsSync(join(root, 'public', item.output.replace(/^\//, ''))),
)
if (missingAssets.length) {
  throw new Error(`已完成记录缺少图片：${missingAssets.map((item) => item.id).join(', ')}`)
}

const completedById = new Map(completed.map((item) => [item.id, item]))
const originalText = readFileSync(dataPath, 'utf8')
const sourceText = originalText.replace(/^\uFEFF/, '')
const spans = []
let objectStart = -1
let objectDepth = 0
let inString = false
let escaped = false

for (let index = 0; index < sourceText.length; index++) {
  const char = sourceText[index]
  if (inString) {
    if (escaped) escaped = false
    else if (char === '\\') escaped = true
    else if (char === '"') inString = false
    continue
  }
  if (char === '"') inString = true
  else if (char === '{') {
    if (objectDepth === 0) objectStart = index
    objectDepth++
  } else if (char === '}') {
    objectDepth--
    if (objectDepth === 0 && objectStart !== -1) {
      spans.push([objectStart, index + 1])
      objectStart = -1
    }
  }
}

function replaceProperty(objectText, property, value) {
  const encoded = JSON.stringify(value)
  const stringPattern = new RegExp(`("${property}"\\s*:\\s*)"(?:\\\\.|[^"\\\\])*"`)
  const arrayPattern = new RegExp(`("${property}"\\s*:\\s*)\\[(?:\\s*"(?:\\\\.|[^"\\\\])*"\\s*,?)*\\s*\\]`)
  const pattern = Array.isArray(value) ? arrayPattern : stringPattern
  if (pattern.test(objectText)) return objectText.replace(pattern, `$1${encoded}`)
  if (property === 'coverSource') {
    return objectText.replace(/("cover"\s*:\s*"(?:\\.|[^"\\])*"\s*,?)/, `$1\n        "coverSource": ${encoded},`)
  }
  throw new Error(`村庄记录缺少字段 ${property}`)
}

let updated = 0
let nextText = sourceText
for (const [start, end] of spans.reverse()) {
  const objectText = sourceText.slice(start, end)
  const village = JSON.parse(objectText)
  const cover = completedById.get(village.id)
  if (!cover) continue
  const gallery = Array.isArray(village.gallery) ? village.gallery : []
  const nextGallery = [
    cover.output,
    ...gallery.filter((item) => item && item !== cover.output && item !== cover.replacedCover),
  ]
  if (
    village.cover === cover.output
    && village.coverSource === 'ai'
    && JSON.stringify(gallery) === JSON.stringify(nextGallery)
  ) continue

  let nextObject = replaceProperty(objectText, 'gallery', nextGallery)
  nextObject = replaceProperty(nextObject, 'cover', cover.output)
  nextObject = replaceProperty(nextObject, 'coverSource', 'ai')
  nextText = `${nextText.slice(0, start)}${nextObject}${nextText.slice(end)}`
  updated++
}

if (nextText !== sourceText) {
  writeFileSync(dataPath, `${originalText.startsWith('\uFEFF') ? '\uFEFF' : ''}${nextText}`, 'utf8')
}
console.log(JSON.stringify({ manifestCompleted: completed.length, updated, allowPartial }, null, 2))
