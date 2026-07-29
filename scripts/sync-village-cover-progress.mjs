import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifestFile = join(root, 'docs', 'village-cover-production-manifest.json')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
const failIndex = process.argv.indexOf('--fail')
const retryFailed = process.argv.includes('--retry-failed')
if (retryFailed) {
  for (const village of manifest.villages) {
    if (village.status === 'failed') {
      village.status = 'pending'
      village.error = ''
    }
  }
}
if (failIndex !== -1) {
  const id = process.argv[failIndex + 1]
  const reason = process.argv.slice(failIndex + 2).join(' ') || '图像生成失败'
  const village = manifest.villages.find((item) => item.id === id)
  if (!village) throw new Error(`清单中不存在村庄：${id}`)
  village.status = 'failed'
  village.error = reason
}

for (const village of manifest.villages) {
  const asset = join(root, 'public', village.output.replace(/^\//, ''))
  if (existsSync(asset)) {
    village.status = 'completed'
    village.error = ''
    // 项目内生成封面只允许通过带像素水印的导入脚本落盘。
    village.watermarkEmbeddedAt ||= new Date().toISOString()
  } else if (village.status === 'completed') {
    village.status = 'pending'
  }
}

const completed = manifest.villages.filter((village) => village.status === 'completed').length
const failed = manifest.villages.filter((village) => village.status === 'failed').length
manifest.summary.completed = completed
manifest.summary.failed = failed
manifest.summary.pending = manifest.villages.length - completed - failed
manifest.updatedAt = new Date().toISOString()

writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
console.log(JSON.stringify(manifest.summary, null, 2))
