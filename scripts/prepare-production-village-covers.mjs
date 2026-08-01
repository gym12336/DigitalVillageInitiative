import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const input = process.argv[2]
const allVillages = process.argv.includes('--all-villages')
if (!input) {
  console.error('用法：node scripts/prepare-production-village-covers.mjs <线上 API JSON>')
  process.exit(1)
}

const payload = JSON.parse(readFileSync(input, 'utf8'))
const villages = payload.villages || payload.data || payload
if (!Array.isArray(villages)) throw new Error('输入文件不包含村庄数组')

function collectFeatures(village) {
  const tags = Object.values(village.tags || {}).flat().filter(Boolean)
  const guide = (village.guide || []).slice(0, 3).map((item) => item.name).filter(Boolean)
  const sections = Object.entries(village.sections || {})
    .slice(0, 2)
    .map(([title, text]) => `${title}：${String(text).slice(0, 80)}`)
  return [...new Set([...tags, ...guide, ...sections])].slice(0, 8)
}

function hashId(id) {
  return [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
}

function buildPrompt(village, features) {
  const seed = hashId(village.id)
  const framings = [
    '沿村中道路的平视纪录视角，让空间层次自然展开',
    '从略高处俯看村落肌理，但保持亲近的人眼尺度',
    '以溪流、古桥或田埂作前景引导线的广角视角',
    '从院落或古建筑边缘向村庄腹地观察的框景视角',
    '以产业景观或代表性遗迹为近景、聚落为中景的环境肖像视角',
  ]
  const atmospheres = [
    '薄云下的清晨漫射光',
    '雨后空气通透、石板略湿的午后',
    '初秋晴日的自然侧光',
    '春季阴晴之间的柔和天光',
    '冬末低角度日光与克制的暖灰色调',
  ]
  const region = village.province || '中国'
  const anchors = features.slice(0, 4).join('、') || village.summary || `${region}传统村落景观`
  return [
    'Use case: photorealistic-natural',
    'Asset type: 中国乡村数字资源库网页横版封面',
    `Primary request: 根据真实资料为“${village.fullName || village.name}”创作一张具有地域辨识度的 AI 乡村纪实封面。`,
    `Village evidence: ${village.summary || village.intro || `${region}传统村落`}。`,
    `Distinctive features: ${features.join('；') || `${region}乡村自然风貌与传统民居`}。`,
    `Unique visual anchor: 必须把“${anchors}”中的至少一项作为清晰可辨的画面主体，不能只生成泛化村庄远景。`,
    'Style/medium: 写实或半写实的纪实摄影质感，明确是原创 AI 场景而非复制现有照片。',
    `Composition/framing: 3:2 横版广角，${framings[seed % framings.length]}，适合网页裁切。`,
    `Lighting/mood: ${atmospheres[(seed >>> 3) % atmospheres.length]}，色彩克制，真实乡土感与人文感。`,
    `Constraints: 建筑、植被、地貌符合${region}当地实际；画面不出现可识别人物；不虚构地标；无文字、水印、logo、边框或商业海报元素。`,
    'Avoid: 糖水风、过度饱和、卡通、梦幻仙境、欧美建筑、日式建筑、现代豪宅、宏大空泛航拍；不要套用与资料和地域不符的建筑样式。',
  ].join('\n')
}

const missing = villages.filter((village) => !String(village.cover || '').trim())
const existing = villages.filter((village) => String(village.cover || '').trim())
let previous = null
try {
  previous = JSON.parse(readFileSync(join(root, 'docs', 'village-cover-production-manifest.json'), 'utf8'))
} catch { /* 首次生成没有旧清单 */ }
const previousById = new Map((previous?.villages || []).map((item) => [item.id, item]))
const legacyAiIds = new Set((previous?.legacyAiCovers || []).map((item) => item.id))

const targets = allVillages ? villages : missing
const records = targets.map((village) => {
  const features = collectFeatures(village)
  const old = previousById.get(village.id)
  const externalCover = /^https?:\/\//.test(String(village.cover || ''))
  const replacementRequired = allVillages && externalCover && !legacyAiIds.has(village.id)
  return {
    id: village.id,
    name: village.name,
    fullName: village.fullName || '',
    province: village.province || '',
    city: village.city || '',
    district: village.district || '',
    town: village.town || '',
    summary: village.summary || '',
    features,
    prompt: old?.status === 'completed' ? old.prompt : buildPrompt(village, features),
    coverSource: 'ai',
    output: `/images/villages/${village.id}_cover.webp`,
    status: replacementRequired ? 'pending' : (old?.status === 'completed' || legacyAiIds.has(village.id) ? 'completed' : 'pending'),
    error: old?.error || '',
    ...(replacementRequired ? { replacementRequired: true, replacedCover: village.cover } : {}),
  }
})

const completed = records.filter((item) => item.status === 'completed').length
const failed = records.filter((item) => item.status === 'failed').length
const manifest = {
  generatedAt: new Date().toISOString(),
  source: 'http://8.148.30.180:3001/api/villages?page=1&pageSize=1000',
  summary: {
    total: villages.length,
    missing: missing.length,
    existing: existing.length,
    replacingExternal: allVillages ? existing.filter((village) => /^https?:\/\//.test(String(village.cover || ''))).length : 0,
    pending: records.length - completed - failed,
    completed,
    failed,
  },
  stylePolicy: '内容驱动、统一纪实风格、禁止新增真实照片、网页通过 coverSource=ai 显示来源角标',
  watermarkPolicy: {
    text: 'AI 生成',
    placement: 'ui-overlay',
    embeddedInPixels: false,
    component: 'AiCoverBadge',
  },
  legacyAiCovers: previous?.legacyAiCovers || [],
  villages: records,
}

const output = join(root, 'docs', 'village-cover-production-manifest.json')
writeFileSync(output, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
console.log(`已生成清单：${output}`)
console.log(JSON.stringify(manifest.summary, null, 2))
