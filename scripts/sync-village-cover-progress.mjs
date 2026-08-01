import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifestFile = join(root, 'docs', 'village-cover-production-manifest.json')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
const failIndex = process.argv.indexOf('--fail')
const completeIndex = process.argv.indexOf('--complete')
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
if (completeIndex !== -1) {
  const id = process.argv[completeIndex + 1]
  const village = manifest.villages.find((item) => item.id === id)
  if (!village) throw new Error(`清单中不存在村庄：${id}`)
  village.status = 'completed'
  village.error = ''
  delete village.replacementRequired
}

for (const village of manifest.villages) {
  const asset = join(root, 'public', village.output.replace(/^\//, ''))
  if (existsSync(asset) && !village.replacementRequired) {
    village.status = 'completed'
    village.error = ''
    delete village.watermarkEmbeddedAt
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
manifest.watermarkPolicy = {
  text: 'AI 生成',
  placement: 'ui-overlay',
  embeddedInPixels: false,
  component: 'AiCoverBadge',
}
manifest.legacyAiCovers = (manifest.legacyAiCovers || []).map(({ watermarkEmbeddedAt, ...cover }) => cover)

writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
console.log(JSON.stringify(manifest.summary, null, 2))
