import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dataFile = join(root, 'src', 'data', 'encyclopedia-villages.json')
const manifestFile = join(root, 'docs', 'village-cover-manifest.json')
const apply = process.argv.includes('--apply')

const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
let source = readFileSync(dataFile, 'utf8')
const villages = JSON.parse(source.replace(/^\uFEFF/, ''))
const villageById = new Map(villages.map((village) => [village.id, village]))
const result = { completed: 0, skipped: 0, failed: [] }

for (const item of manifest.villages) {
  const village = villageById.get(item.id)
  if (!village) {
    result.failed.push({ id: item.id, reason: '主数据中不存在该村庄' })
    continue
  }

  if (item.status === 'skipped') {
    result.skipped++
    continue
  }

  const assetFile = join(root, 'public', item.newCover.replace(/^\//, ''))
  if (!existsSync(assetFile)) {
    result.failed.push({ id: item.id, reason: `图片文件不存在：${item.newCover}` })
    continue
  }

  if (village.cover === item.newCover && village.gallery?.[0] === item.newCover) {
    result.completed++
    continue
  }

  if (village.cover !== item.oldCover) {
    result.failed.push({ id: item.id, reason: '当前封面与清单旧值不一致，已停止以避免覆盖新修改' })
    continue
  }

  if (apply) {
    const oldJson = JSON.stringify(item.oldCover)
    const newJson = JSON.stringify(item.newCover)
    // PowerShell 导出的历史 JSON 会把 & 写成字面量 \\u0026，两种格式都兼容。
    const oldVariants = [oldJson, oldJson.replaceAll('&', '\\u0026')]
    const before = source
    for (const oldValue of oldVariants) source = source.split(oldValue).join(newJson)
    if (source === before) {
      result.failed.push({ id: item.id, reason: '未在源文件中找到待替换的封面路径' })
      continue
    }
  }
  result.completed++
}

if (apply && result.failed.length === 0) {
  writeFileSync(dataFile, source, 'utf8')
}

console.log(JSON.stringify({
  mode: apply ? 'apply' : 'audit',
  affected: manifest.summary.affected,
  completed: result.completed,
  skipped: result.skipped,
  failed: result.failed.length,
  failures: result.failed,
}, null, 2))

if (result.failed.length) process.exitCode = 1
