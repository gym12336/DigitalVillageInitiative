# 编辑台数据管线 + 内联 AI 按钮 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现编辑台 AI 的数据管线（Layer 1 上传索引 + Layer 2 深度提取）和内联 AI 按钮（AI 填充 + AI 润色）。

**Architecture:** 复用 DeepSeek + TokenBucket 基础设施，遵循 practicePostService 的限流→chatJSON→校验→source 标记范式。服务端新增 `builderAiService.js` + `builderAiPrompt.js` + `builderAi.js` 路由；前端新增 `aiDataPipeline.js` 服务 + `AiFillSelector.vue` + `AiPolishPopover.vue`，修改 PropertyPanel 接入。

**Tech Stack:** Node.js/Express + Vue 3 (Composition API) + DeepSeek API (chatJSON) + SQLite (better-sqlite3)

## Global Constraints

- 所有 AI 调用永不抛异常，返回 `source: 'ai'|'empty'|'error'` 三级兜底
- AI 不可用时功能按钮置灰 + tooltip 提示，不阻断手动编辑
- 所有画布写入通过 stageEditor API，进入 undo 栈
- 复用 `server/lib/deepseek.js` 的 `chatJSON()`，不重复造轮子
- 复用 `server/lib/rateLimiter.js` 的 `getDefaultBucket()` 全局限流
- 一期组件覆盖：chart + text

---

## 文件结构总览

```
新增 (server):
  server/services/prompts/builderAiPrompt.js   — INDEX + EXTRACT 两套 Prompt
  server/services/builderAiService.js           — indexMaterial() + extractForComponent()
  server/routes/builderAi.js                    — POST /index-material, POST /extract

修改 (server):
  server/app.js                                 — 挂载 /api/builder-ai 路由
  server/routes/media.js                        — 上传后附加 rawText + _index

新增 (frontend):
  src/modules/builder/services/aiDataPipeline.js — 前端数据管线（调 API + 缓存）
  src/modules/builder/editor/AiFillSelector.vue  — AI 填充数据选择器 overlay
  src/modules/builder/editor/AiPolishPopover.vue — AI 润色选项 popover

修改 (frontend):
  src/modules/builder/editor/PropertyPanel.vue   — 接入 AI 填充 + AI 润色按钮
```

---

### Task 1: Builder AI Prompt 模板

**Files:**
- Create: `server/services/prompts/builderAiPrompt.js`

**Interfaces:**
- Produces: `INDEX_SYSTEM`, `buildIndexUserPrompt(rawText, fileName)`, `EXTRACT_SYSTEM`, `buildExtractUserPrompt(componentType, materials)`

- [ ] **Step 1: 创建 Prompt 模板文件**

```js
// server/services/prompts/builderAiPrompt.js

// —— 材料索引 Prompt ——

export const INDEX_SYSTEM = `你是一个档案材料分析助手。你的任务是对给定的文档/表格内容生成结构化索引标签，用于后续快速检索。

输出严格的 JSON 格式，不要输出任何其他内容。

索引字段说明：
- topics: 材料涉及的主题列表（如 ["产业发展", "访谈记录", "基础设施"]），最多 5 个
- dataTypes: 数据形态列表，可选值 "narrative"（叙述性文字）、"tabular"（表格/数值数据），可同时包含两者
- summary: 一句话概括材料内容（30 字以内）
- hasMetrics: 是否包含可量化的数值数据（产量、收入、面积、人数等）
- hasPeople: 是否涉及具体人物（姓名、身份、故事）
- hasEvents: 是否包含时间节点/事件
- hasLocations: 是否包含地名/位置信息
- suggestedUse: 该材料适合用于哪些组件类型，可选值 "chart"、"text"、"timeline"、"sensor"、"datatable"、"image"
- confidence: 索引置信度 0-1（0.5 以下表示内容模糊难以判定）`;

export function buildIndexUserPrompt(rawText, fileName) {
  return `请分析以下文件的内容并生成索引：

文件名：${fileName}

内容：
${rawText.slice(0, 8000)}`;
}

// —— 深度提取 Prompt ——

export const EXTRACT_SYSTEM = `你是一个结构化数据提取助手。根据用户提供的材料内容和目标组件类型，从材料中提取可用于填充该组件的结构化数据。

输出严格的 JSON 格式，不要输出任何其他内容。

## 组件类型与提取目标

### chart（图表）
提取可用于图表展示的数值数据：
{
  "extracted": {
    "suggestedTitle": "图表标题",
    "suggestedType": "bar|pie|line|dumbbell",
    "dataOptions": [
      { "label": "数据项名称", "value": "数值或文本", "_source": "来源文件名" }
    ]
  }
}

### text（文本）
根据材料内容生成可用的文本段落：
{
  "extracted": {
    "rewrittenOptions": ["选项1的完整文本", "选项2的完整文本", "选项3的完整文本"]
  }
}

## 规则
- 只提取材料中实际存在的数据，不编造
- 数值保留原始精度
- _source 字段记录数据来源文件名
- 如果材料中没有对应类型的数据，返回空数组`;

export function buildExtractUserPrompt(componentType, materials) {
  const materialTexts = materials
    .filter(m => m.rawText)
    .map(m => `### 文件：${m.name}\n${m.rawText.slice(0, 6000)}`)
    .join('\n\n');

  if (!materialTexts.trim()) {
    return `组件类型：${componentType}\n材料：无可用文本内容`;
  }

  return `组件类型：${componentType}\n\n材料内容：\n\n${materialTexts}`;
}
```

- [ ] **Step 2: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: add builder AI prompt templates (index + extract)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Builder AI Service

**Files:**
- Create: `server/services/builderAiService.js`

**Interfaces:**
- Produces: `indexMaterial(rawText, fileName, opts)` → `{ _index: object|null, source }`, `extractForComponent(componentType, materials, opts)` → `{ extracted: object, _meta: object, source }`

- [ ] **Step 1: 创建 builderAiService.js**

```js
// server/services/builderAiService.js
// 编辑台 AI 服务：材料索引 + 深度提取。
// 复用 deepseek.js chatJSON + rateLimiter 令牌桶，遵循 source 三级兜底范式。

import { chatJSON } from '../lib/deepseek.js'
import { getDefaultBucket } from '../lib/rateLimiter.js'
import {
  INDEX_SYSTEM, buildIndexUserPrompt,
  EXTRACT_SYSTEM, buildExtractUserPrompt,
} from './prompts/builderAiPrompt.js'

const INDEX_MAX_TOKENS = 600
const EXTRACT_MAX_TOKENS = 2000

let _bucket = null
function bucket() {
  if (!_bucket) _bucket = getDefaultBucket()
  return _bucket
}

// ==================== 材料索引 ====================

function emptyIndex(source) {
  return { _index: null, source }
}

/**
 * 对上传的材料文本生成 AI 索引标签。
 * @param {string} rawText - 材料纯文本
 * @param {string} fileName - 文件名
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{_index: object|null, source: string}>}
 */
export async function indexMaterial(rawText, fileName, opts = {}) {
  const clean = String(rawText || '').trim()
  if (!clean) return emptyIndex('empty')

  const chatImpl = opts.chatImpl || chatJSON

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: INDEX_SYSTEM,
      user: buildIndexUserPrompt(clean, String(fileName || '')),
      maxTokens: INDEX_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[builderAi] 材料索引失败：', e?.message || e)
    return emptyIndex('error')
  }

  if (!raw || typeof raw !== 'object') return emptyIndex('error')

  return {
    _index: {
      topics: Array.isArray(raw.topics) ? raw.topics.map(String).slice(0, 5) : [],
      dataTypes: Array.isArray(raw.dataTypes) ? raw.dataTypes.filter(d => ['narrative', 'tabular'].includes(d)) : [],
      summary: String(raw.summary || '').slice(0, 100),
      hasMetrics: Boolean(raw.hasMetrics),
      hasPeople: Boolean(raw.hasPeople),
      hasEvents: Boolean(raw.hasEvents),
      hasLocations: Boolean(raw.hasLocations),
      suggestedUse: Array.isArray(raw.suggestedUse)
        ? raw.suggestedUse.filter(u => ['chart', 'text', 'timeline', 'sensor', 'datatable', 'image'].includes(u))
        : [],
      confidence: typeof raw.confidence === 'number' ? Math.max(0, Math.min(1, raw.confidence)) : 0.5,
      indexedAt: new Date().toISOString(),
    },
    source: 'ai',
  }
}

// ==================== 深度提取 ====================

function emptyExtract(source) {
  return { extracted: {}, _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: 0 }, source }
}

/**
 * 从档案材料中为指定组件类型提取结构化数据。
 * @param {'chart'|'text'} componentType
 * @param {Array<{name:string, rawText:string, _index:object|null}>} materials
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{extracted: object, _meta: object, source: string}>}
 */
export async function extractForComponent(componentType, materials = [], opts = {}) {
  if (!['chart', 'text'].includes(componentType)) return emptyExtract('empty')

  const list = Array.isArray(materials) ? materials : []
  const withText = list.filter(m => m.rawText && String(m.rawText).trim())
  if (!withText.length) return emptyExtract('empty')

  const chatImpl = opts.chatImpl || chatJSON

  let raw
  try {
    await bucket().acquire()
    raw = await chatImpl({
      system: EXTRACT_SYSTEM,
      user: buildExtractUserPrompt(componentType, withText),
      maxTokens: EXTRACT_MAX_TOKENS,
    })
  } catch (e) {
    console.warn('[builderAi] 深度提取失败：', e?.message || e)
    return emptyExtract('error')
  }

  if (!raw || typeof raw !== 'object' || !raw.extracted) return emptyExtract('error')

  const extracted = raw.extracted

  // 按组件类型规范化
  if (componentType === 'chart') {
    return {
      extracted: {
        suggestedTitle: String(extracted.suggestedTitle || ''),
        suggestedType: ['bar', 'pie', 'line', 'dumbbell', 'stacked-bar', 'radar'].includes(extracted.suggestedType)
          ? extracted.suggestedType : 'bar',
        dataOptions: Array.isArray(extracted.dataOptions)
          ? extracted.dataOptions.map(d => ({ label: String(d.label || ''), value: String(d.value || ''), _source: String(d._source || '') }))
          : [],
      },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }

  // componentType === 'text'
  return {
    extracted: {
      rewrittenOptions: Array.isArray(extracted.rewrittenOptions)
        ? extracted.rewrittenOptions.map(String).filter(s => s.trim()).slice(0, 5)
        : [],
    },
    _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
    source: 'ai',
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: add builderAiService (index + extract)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Builder AI Routes + 挂载

**Files:**
- Create: `server/routes/builderAi.js`
- Modify: `server/app.js`

**Interfaces:**
- Produces: `POST /api/builder-ai/index-material`, `POST /api/builder-ai/extract`

- [ ] **Step 1: 创建路由文件**

```js
// server/routes/builderAi.js
// 编辑台 AI 路由：材料索引 + 组件深度提取。全部需登录。
import { Router } from 'express'
import { makeAuth } from '../middleware/auth.js'
import { indexMaterial, extractForComponent } from '../services/builderAiService.js'
import * as dossierSvc from '../services/dossierService.js'
import { httpError } from '../lib/validate.js'

export function makeBuilderAiRouter(db, secret) {
  const router = Router()
  router.use(makeAuth(secret, db))

  // 对单份材料做 AI 索引。body: { rawText, fileName }
  router.post('/index-material', async (req, res, next) => {
    try {
      const { rawText, fileName } = req.body || {}
      if (!rawText || !String(rawText).trim()) throw httpError(400, '缺少待索引文本')
      const result = await indexMaterial(String(rawText), String(fileName || ''))
      res.json(result)
    } catch (e) {
      next(e)
    }
  })

  // 从档案材料中为指定组件类型做深度提取。body: { dossierId, componentType }
  router.post('/extract', async (req, res, next) => {
    try {
      const { dossierId, componentType } = req.body || {}
      if (!dossierId) throw httpError(400, '缺少 dossierId')
      if (!componentType) throw httpError(400, '缺少 componentType')

      // 查档，取 materials
      const dossier = dossierSvc.getForUser(db, req.user, String(dossierId))
      const materials = dossier?.payload?.collected?.materials || []

      const result = await extractForComponent(String(componentType), materials)
      res.json(result)
    } catch (e) {
      next(e)
    }
  })

  return router
}
```

- [ ] **Step 2: 在 app.js 中挂载路由**

在 [server/app.js:15](server/app.js#L15) 添加 import，在现有路由行后添加 mount。

```js
// 在 import 区添加（约第 15 行，makeMediaRouter 下方）：
import { makeBuilderAiRouter } from './routes/builderAi.js'

// 在路由挂载区添加（约第 37 行，builder 路由下方）：
app.use('/api/builder-ai', makeBuilderAiRouter(db, secret))
```

- [ ] **Step 3: Commit**

```bash
git add server/routes/builderAi.js server/app.js
git commit -m "feat: add builder AI routes (index-material + extract)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Data Pipeline Layer 1 — 上传时附加 rawText + _index

**Files:**
- Modify: `server/routes/media.js`

**Interfaces:**
- Consumes: `indexMaterial` from `builderAiService.js`, `extractText`/`isParsable` from `fileText.js`
- Produces: media 对象新增 `rawText` 和 `_index` 字段

- [ ] **Step 1: 修改 upload 路由，上传后提取文本并索引**

在 [server/routes/media.js](server/routes/media.js) 头部添加 import，修改已有 `POST /` 路由。

```js
// 在文件头部 import 区添加（约第 15 行，现有 import 下方）：
import { indexMaterial } from '../services/builderAiService.js'
import { extractText, isParsable } from '../lib/fileText.js'

// 修改已有 upload 路由 POST /（约第 65-78 行）：
// 将原有的：
//   const media = await storeFile({ baseDir: uploadDir, dossierId, file: req.file })
//   res.status(201).json({ media })
// 替换为：

router.post('/', upload.single('file'), async (req, res, next) => {
  try {
    const dossierId = req.body?.dossierId
    if (!dossierId) throw httpError(400, '缺少 dossierId')
    if (!req.file) throw httpError(400, '缺少上传文件')
    req.file.originalname = fixName(req.file.originalname)
    assertDossierMember(db, req.user, dossierId)

    const media = await storeFile({ baseDir: uploadDir, dossierId, file: req.file })

    // —— Layer 1: 附加 rawText + AI 索引（可解析文件） ——
    if (isParsable(req.file.originalname)) {
      try {
        const { text, truncated } = await extractText(req.file.buffer, req.file.originalname)
        media.rawText = text.slice(0, 8000)  // 截断至 8000 字，对齐设计文档
        // AI 索引（失败不阻塞上传）
        const { _index, source } = await indexMaterial(media.rawText, req.file.originalname)
        media._index = _index
        media._indexSource = source
      } catch (e) {
        // 文本提取或索引失败：上传仍成功，rawText / _index 留空
        console.warn('[media] 上传后索引失败：', e?.message || e)
        media._index = null
        media._indexSource = 'error'
      }
    }

    res.status(201).json({ media })
  } catch (e) {
    next(e)
  }
})
```

- [ ] **Step 2: 同步修改 `extract-and-store` 路由**

`POST /extract-and-store` 也已做文本提取 + 存储，需要同样加上索引逻辑。

```js
// 修改 POST /extract-and-store 路由（约第 102-119 行）：
// 在 res.status(201).json({ media, text, truncated }) 之前，
// 调用 indexMaterial 并将 _index 附加到 media：

router.post('/extract-and-store', upload.single('file'), async (req, res, next) => {
  try {
    const dossierId = req.body?.dossierId
    if (!dossierId) throw httpError(400, '缺少 dossierId')
    if (!req.file) throw httpError(400, '缺少上传文件')
    req.file.originalname = fixName(req.file.originalname)
    assertDossierMember(db, req.user, dossierId)

    if (!isParsable(req.file.originalname)) {
      throw httpError(422, '该文件类型无法自动解析文本')
    }
    const media = await storeFile({ baseDir: uploadDir, dossierId, file: req.file })
    const { text, truncated } = await extractText(req.file.buffer, req.file.originalname)
    media.rawText = text.slice(0, 8000)

    // AI 索引（失败不阻塞）
    try {
      const { _index, source } = await indexMaterial(media.rawText, req.file.originalname)
      media._index = _index
      media._indexSource = source
    } catch (e) {
      console.warn('[media] extract-and-store 索引失败：', e?.message || e)
      media._index = null
      media._indexSource = 'error'
    }

    res.status(201).json({ media, text, truncated })
  } catch (e) {
    next(e)
  }
})
```

- [ ] **Step 3: Commit**

```bash
git add server/routes/media.js
git commit -m "feat: add Layer 1 indexing to file upload routes

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: 前端数据管线服务

**Files:**
- Create: `src/modules/builder/services/aiDataPipeline.js`

**Interfaces:**
- Produces: `extractForComponent(dossierId, componentType)` → `Promise<{extracted, _meta, source}>`, `clearCache()`
- Consumes: `request` from `src/modules/practice/mine/api.js`

- [ ] **Step 1: 创建前端数据管线服务**

```js
// src/modules/builder/services/aiDataPipeline.js
// 前端数据管线：调后端 builder-ai API，管理会话级缓存。

import { request } from '../../practice/mine/api.js'

// 会话级缓存：同 dossierId + componentType 只调一次
const _cache = new Map()

function cacheKey(dossierId, componentType) {
  return `${dossierId}::${componentType}`
}

/**
 * 从档案材料中为指定组件类型提取结构化数据。
 * 结果缓存至会话，同一场编辑只跑一次。
 * @param {string} dossierId
 * @param {'chart'|'text'} componentType
 * @returns {Promise<{extracted: object, _meta: object, source: string, error?: string}>}
 */
export async function extractForComponent(dossierId, componentType) {
  const key = cacheKey(dossierId, componentType)
  if (_cache.has(key)) return _cache.get(key)

  try {
    const result = await request('/api/builder-ai/extract', {
      method: 'POST',
      body: JSON.stringify({ dossierId, componentType }),
    })
    _cache.set(key, result)
    return result
  } catch (e) {
    const fallback = {
      extracted: {},
      _meta: { extractedAt: new Date().toISOString(), model: '', sourcesUsed: 0 },
      source: 'error',
      error: e?.message || '网络错误',
    }
    return fallback
  }
}

/** 清除所有缓存（切换档案时调用）。 */
export function clearCache() {
  _cache.clear()
}

/** 检查缓存中是否有结果。 */
export function hasCache(dossierId, componentType) {
  return _cache.has(cacheKey(dossierId, componentType))
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/builder/services/aiDataPipeline.js
git commit -m "feat: add frontend AI data pipeline service

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: AI 填充数据选择器组件

**Files:**
- Create: `src/modules/builder/editor/AiFillSelector.vue`

**Interfaces:**
- Props: `dossierId: string`, `componentType: 'chart'|'text'`, `visible: boolean`
- Emits: `close`, `apply(data)` — apply 传出用户勾选的数据

- [ ] **Step 1: 创建 AiFillSelector.vue**

```vue
<!-- src/modules/builder/editor/AiFillSelector.vue -->
<template>
  <div v-if="visible" class="aif-overlay" @click.self="$emit('close')">
    <div class="aif-panel">
      <div class="aif-header">
        <span>✨ AI 数据选择器</span>
        <button class="aif-close" @click="$emit('close')">✕</button>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="aif-body aif-loading">
        ⏳ 正在从档案材料中提取数据...
      </div>

      <!-- Error / empty -->
      <div v-else-if="error" class="aif-body aif-empty">
        <p>{{ error }}</p>
      </div>
      <div v-else-if="!items.length" class="aif-body aif-empty">
        <p>暂无可提取的数据</p>
      </div>

      <!-- Data items -->
      <div v-else class="aif-body">
        <template v-if="componentType === 'chart'">
          <div class="aif-field">
            <label>图表标题</label>
            <input type="text" v-model="suggestedTitle" />
          </div>
          <div class="aif-field">
            <label>图表类型</label>
            <select v-model="suggestedType">
              <option value="bar">柱状图</option>
              <option value="pie">饼图</option>
              <option value="line">折线图</option>
              <option value="dumbbell">哑铃图</option>
            </select>
          </div>
          <div class="aif-field">
            <label>选择数据项</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item">
            <label class="aif-check">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-label">{{ item.label }}</span>
              <span class="aif-value">{{ item.value }}</span>
              <span v-if="item._source" class="aif-source">{{ item._source }}</span>
            </label>
          </div>
        </template>

        <template v-else-if="componentType === 'text'">
          <div class="aif-field">
            <label>选择文本内容</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item aif-item--text">
            <label class="aif-check aif-check--text">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-text-preview">{{ item }}</span>
            </label>
          </div>
        </template>
      </div>

      <!-- Footer -->
      <div v-if="!loading" class="aif-footer">
        <button class="aif-btn aif-btn--cancel" @click="$emit('close')">取消</button>
        <button class="aif-btn aif-btn--apply" :disabled="checkedCount === 0" @click="onApply">
          填入 {{ checkedCount }} 项
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import { extractForComponent } from '../services/aiDataPipeline.js'

const props = defineProps({
  dossierId: { type: String, required: true },
  componentType: { type: String, required: true },
  visible: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'apply'])

const loading = ref(false)
const error = ref('')
const suggestedTitle = ref('')
const suggestedType = ref('bar')
const items = ref([])

const checkedCount = computed(() => {
  if (props.componentType === 'chart') {
    return items.value.filter(d => d._checked).length
  }
  return items.value.filter(t => t._checked).length
})

watch(() => props.visible, async (v) => {
  if (!v) return
  loading.value = true
  error.value = ''
  items.value = []
  suggestedTitle.value = ''
  suggestedType.value = 'bar'

  try {
    const result = await extractForComponent(props.dossierId, props.componentType)
    if (result.source === 'error') {
      error.value = result.error || 'AI 提取失败，请稍后重试'
      return
    }
    if (result.source === 'empty') {
      error.value = '暂无可提取的数据。请先在实践阶段上传文档或表格材料。'
      return
    }

    const ex = result.extracted
    if (props.componentType === 'chart') {
      suggestedTitle.value = ex.suggestedTitle || ''
      suggestedType.value = ex.suggestedType || 'bar'
      items.value = (ex.dataOptions || []).map(d => ({ ...d, _checked: true }))
    } else {
      items.value = (ex.rewrittenOptions || []).map(t => ({ ...t, _checked: false }))
    }
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    loading.value = false
  }
})

function onApply() {
  if (props.componentType === 'chart') {
    const checked = items.value.filter(d => d._checked)
    if (!checked.length) return
    // 生成 CSV 文本
    const csvRows = ['label,value']
    checked.forEach(d => {
      csvRows.push(`${d.label},${d.value}`)
    })
    emit('apply', {
      title: suggestedTitle.value,
      chartType: suggestedType.value,
      csvText: csvRows.join('\n'),
      dataOptions: checked,
    })
  } else {
    const checked = items.value.filter(t => t._checked)
    if (!checked.length) return
    emit('apply', { text: checked[0] })
  }
}
</script>

<style scoped>
.aif-overlay {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(0,0,0,0.3);
  display: flex; align-items: center; justify-content: center;
}
.aif-panel {
  width: 480px; max-height: 70vh;
  background: #fff; border-radius: 16px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.15);
  display: flex; flex-direction: column; overflow: hidden;
}
.aif-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 1rem 1.2rem; border-bottom: 1px solid #eef2f6;
  font-size: 1rem; font-weight: 700;
}
.aif-close { border: none; background: transparent; cursor: pointer; font-size: 1.1rem; color: #8ea3b2; }
.aif-close:hover { color: #c0392b; }
.aif-body { padding: 1rem 1.2rem; overflow-y: auto; flex: 1; }
.aif-loading, .aif-empty { text-align: center; color: #687b8b; padding: 2rem 0; }
.aif-field { margin-bottom: 0.8rem; }
.aif-field label { font-size: 0.78rem; color: #687b8b; font-weight: 500; display: block; margin-bottom: 0.25rem; }
.aif-field input, .aif-field select {
  width: 100%; padding: 0.45rem 0.6rem;
  border: 1px solid #dde4ea; border-radius: 10px;
  font-size: 0.82rem; outline: none;
}
.aif-field input:focus, .aif-field select:focus { border-color: #2c7da0; }
.aif-item { margin-bottom: 0.5rem; }
.aif-check {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 0.5rem 0.6rem; border-radius: 8px;
  background: #f8fafb; cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.aif-check:hover { border-color: #dde4ea; }
.aif-check input[type="checkbox"] { width: auto; accent-color: #2c7da0; }
.aif-label { font-weight: 500; font-size: 0.82rem; min-width: 60px; }
.aif-value { font-size: 0.82rem; color: #2c7da0; font-weight: 600; }
.aif-source { font-size: 0.68rem; color: #a0b4c4; margin-left: auto; }
.aif-text-preview { font-size: 0.8rem; color: #333; line-height: 1.5; }
.aif-footer {
  display: flex; gap: 0.6rem; justify-content: flex-end;
  padding: 1rem 1.2rem; border-top: 1px solid #eef2f6;
}
.aif-btn {
  padding: 0.5rem 1.2rem; border-radius: 999px;
  font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.aif-btn--cancel {
  border: 1px solid #dde4ea; background: #fff; color: #687b8b;
}
.aif-btn--cancel:hover { border-color: #a0b4c4; }
.aif-btn--apply {
  border: none; background: #2c7da0; color: #fff;
}
.aif-btn--apply:hover { background: #245a73; }
.aif-btn--apply:disabled { background: #a0b4c4; cursor: not-allowed; }
</style>
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/builder/editor/AiFillSelector.vue
git commit -m "feat: add AI fill data selector overlay component

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: AI 润色 Popover 组件

**Files:**
- Create: `src/modules/builder/editor/AiPolishPopover.vue`

**Interfaces:**
- Props: `text: string`, `context: string`, `visible: boolean`
- Emits: `close`, `select(polishedText)`

- [ ] **Step 1: 创建 AiPolishPopover.vue**

```vue
<!-- src/modules/builder/editor/AiPolishPopover.vue -->
<template>
  <div v-if="visible" class="aip-popover">
    <!-- Loading -->
    <div v-if="loading" class="aip-loading">⏳ 润色中...</div>

    <!-- Error -->
    <div v-else-if="error" class="aip-error">{{ error }}</div>

    <!-- Options -->
    <div v-else class="aip-options">
      <div class="aip-title">✨ AI 润色建议（选一个替换）</div>
      <div
        v-for="(opt, i) in options"
        :key="i"
        class="aip-option"
        @click="$emit('select', opt)"
      >
        <span class="aip-opt-num">{{ i + 1 }}</span>
        <span class="aip-opt-text">{{ opt }}</span>
      </div>
      <button class="aip-cancel" @click="$emit('close')">保持原文</button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { apiPolish } from '../../practice/mine/postApi.js'

const props = defineProps({
  text: { type: String, default: '' },
  context: { type: String, default: '' },
  visible: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'select'])

const loading = ref(false)
const error = ref('')
const options = ref([])

watch(() => props.visible, async (v) => {
  if (!v) return
  if (!props.text.trim()) {
    error.value = '文本为空'
    return
  }
  loading.value = true
  error.value = ''
  options.value = []

  try {
    const result = await apiPolish(props.text, props.context)
    if (result.source === 'error') {
      // 失败时返回原文 + changes 为空
      error.value = 'AI 润色暂不可用'
      return
    }
    // apiPolish 返回 { polished, changes, source }
    // 我们需要多个选项；当前 api 只返回一个 polished 版本
    // 一期：展示 polished 版本作为唯一选项
    if (result.polished && result.polished !== props.text) {
      options.value = [result.polished]
    } else {
      error.value = '未生成润色建议'
    }
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.aip-popover {
  position: absolute; top: 100%; right: 0; z-index: 1500;
  width: 360px; max-height: 320px;
  background: #fff; border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.12);
  border: 1px solid #eef2f6;
  overflow-y: auto; margin-top: 4px;
}
.aip-loading, .aip-error, .aip-title {
  padding: 0.75rem 1rem; font-size: 0.78rem;
}
.aip-loading { color: #687b8b; }
.aip-error { color: #c0392b; }
.aip-title { font-weight: 600; color: #245a73; border-bottom: 1px solid #eef2f6; }
.aip-option {
  display: flex; align-items: flex-start; gap: 0.5rem;
  padding: 0.65rem 1rem; cursor: pointer;
  border-bottom: 1px solid #f5f7f9; transition: background 0.15s;
}
.aip-option:hover { background: #f0f6f9; }
.aip-opt-num {
  width: 20px; height: 20px; border-radius: 50%;
  background: #2c7da0; color: #fff; font-size: 0.7rem;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-top: 2px;
}
.aip-opt-text { font-size: 0.82rem; color: #333; line-height: 1.5; }
.aip-cancel {
  display: block; width: 100%; padding: 0.6rem; border: none; background: transparent;
  color: #687b8b; font-size: 0.78rem; cursor: pointer; text-align: center;
}
.aip-cancel:hover { color: #c0392b; }
</style>
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/builder/editor/AiPolishPopover.vue
git commit -m "feat: add AI polish popover component

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: PropertyPanel 接入 AI 按钮

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue`

**Interfaces:**
- Consumes: `AiFillSelector`, `AiPolishPopover`, `extractForComponent` (via AiFillSelector), `pushHistory` from stageEditor

- [ ] **Step 1: 在 PropertyPanel 组件标题旁添加「AI 填充」按钮**

在 PropertyPanel.vue 的 `<script setup>` 中添加 import 和状态，在 template 中组件标题行添加按钮。

**修改 1：script 区顶部**（约第 1155-1161 行，现有 import 下方添加）：

```js
import AiFillSelector from './AiFillSelector.vue'
import AiPolishPopover from './AiPolishPopover.vue'
// pushHistory 已在上方从 stageEditor 导入，无需重复 import
// ref 已在上方从 vue 导入（补充 ref），无需重复 import

// AI 填充状态
const showAiFill = ref(false)
// AI 润色状态
const showPolish = ref(false)
const polishTarget = ref({ text: '', context: '' })
```

**修改 2：template 区组件标题行**（约第 30-33 行），在标题和删除按钮之间加「AI 填充」按钮：

```html
<h3 class="pp-title">
  <span>{{ typeLabel(comp.type) }}</span>
  <div class="pp-title-actions">
    <button
      v-if="['chart', 'text'].includes(comp.type)"
      class="pp-ai-btn"
      @click="showAiFill = true"
      title="AI 从档案材料中提取数据填充"
    >✨ AI 填充</button>
    <button class="pp-del" @click="deleteComponent(comp.id)" title="删除组件">🗑</button>
  </div>
</h3>
```

**修改 3：template 区文本字段旁添加「AI 润色」按钮**

在 text 组件的 textarea 区域（约第 61-63 行）：

```html
<div class="pp-field">
  <label>
    文本内容
    <button
      class="pp-polish-btn"
      @click="polishTarget = { text: comp.props.text, context: 'text组件正文' }; showPolish = true"
      title="AI 润色"
    >✨</button>
  </label>
  <textarea v-model="comp.props.text" rows="3"></textarea>
  <AiPolishPopover
    :text="polishTarget.text"
    :context="polishTarget.context"
    :visible="showPolish && polishTarget.context === 'text组件正文'"
    @close="showPolish = false"
    @select="onPolishSelect"
  />
</div>
```

在 chart 组件的标题字段旁（约第 143-144 行）：

```html
<div class="pp-field">
  <label>
    标题
    <button
      class="pp-polish-btn"
      @click="polishTarget = { text: comp.props.title, context: '图表标题' }; showPolish = true"
      title="AI 润色"
    >✨</button>
  </label>
  <input type="text" v-model="comp.props.title" />
  <AiPolishPopover
    :text="polishTarget.text"
    :context="polishTarget.context"
    :visible="showPolish && polishTarget.context === '图表标题'"
    @close="showPolish = false"
    @select="onPolishSelect"
  />
</div>
```

**修改 4：template 区底部（`</div>` 根元素闭合前）添加 AiFillSelector**：

```html
<!-- 在 pp-root 的最后一个 </div> 之前 -->
<AiFillSelector
  :dossier-id="dossierId"
  :component-type="comp?.type || ''"
  :visible="showAiFill"
  @close="showAiFill = false"
  @apply="onAiFillApply"
/>
```

**修改 5：script 区底部添加事件处理函数**（约第 1485 行 `</script>` 之前）：

```js
function onAiFillApply(data) {
  if (!comp.value) return

  if (comp.value.type === 'chart') {
    comp.value.props.title = data.title || comp.value.props.title
    comp.value.props.chartType = data.chartType || comp.value.props.chartType
    comp.value.props.csvText = data.csvText || comp.value.props.csvText
  } else if (comp.value.type === 'text') {
    comp.value.props.text = data.text || comp.value.props.text
  }
  pushHistory()
  showAiFill.value = false
}

function onPolishSelect(polished) {
  if (!comp.value) return
  // 判断当前润色的是哪个字段
  if (polishTarget.value.context === 'text组件正文') {
    comp.value.props.text = polished
  } else if (polishTarget.value.context === '图表标题') {
    comp.value.props.title = polished
  }
  pushHistory()
  showPolish.value = false
}
```

**修改 6：style 区底部添加新样式**（约第 1781 行 `</style>` 之前）：

```css
.pp-title-actions { display: flex; align-items: center; gap: 0.4rem; }
.pp-ai-btn {
  border: 1px solid #2c7da0; border-radius: 999px;
  padding: 0.2rem 0.65rem;
  background: transparent; color: #2c7da0;
  font-size: 0.72rem; cursor: pointer; font-weight: 600;
  transition: all 0.15s;
  white-space: nowrap;
}
.pp-ai-btn:hover {
  background: #2c7da0; color: #fff;
}
.pp-polish-btn {
  border: none; background: transparent; cursor: pointer;
  font-size: 0.75rem; padding: 0 0.2rem; opacity: 0.6;
  transition: opacity 0.15s;
}
.pp-polish-btn:hover { opacity: 1; }
```

- [ ] **Step 2: 修改 BigComponentEditor.vue 确保 dossierId 传递**

PropertyPanel 已经通过 `useRoute()` 自己取 `dossierId`，无需额外修改。验证 PropertyPanel.vue 中已有：

```js
const route = useRoute()
const dossierId = computed(() => route.params.dossierId || '')
```

确认无误。

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: wire AI fill and polish buttons into PropertyPanel

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 9: 集成验证

**Files:**
- 验证所有新增文件可正常 import
- 验证上传流程含 rawText + _index
- 验证 AI 填充端到端流程

- [ ] **Step 1: 启动服务验证无 import 错误**

```bash
npm start &
sleep 3
curl -s http://localhost:3000/api/health
```

预期：`{"ok":true}`

- [ ] **Step 2: 验证上传返回含 rawText**

```bash
# 用一份测试 txt 文件上传
echo "王家村2025年茶叶产量：春茶1200斤，夏茶800斤，秋茶600斤。合作社年产值48万元。" > /tmp/test-village.txt
curl -s -X POST http://localhost:3000/api/practice/media/ \
  -H "Authorization: Bearer <token>" \
  -F "file=@/tmp/test-village.txt" \
  -F "dossierId=<test-dossier-id>"
```

预期：返回的 media 对象包含 `rawText` 和 `_index`（或 `_index: null` 如果无 API key）

- [ ] **Step 3: 验证 extract 端点**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<test-dossier-id>","componentType":"chart"}'
```

预期：返回 `{ extracted: {...}, _meta: {...}, source: "ai"|"empty"|"error" }`

- [ ] **Step 4: 在浏览器中验证完整交互**

1. 打开编辑台 `/builder/editor/:dossierId`
2. 画布上选中一个 chart 组件
3. 属性面板顶部出现「✨ AI 填充」按钮
4. 点击 → 弹出数据选择器 → 勾选数据 → 填入 → 画布更新
5. 选中 text 组件 → 文本字段旁出现 ✨ 按钮 → 点击 → 弹出润色建议
6. Ctrl+Z 可撤销 AI 操作

- [ ] **Step 5: 验证失败兜底**

- 删除或置空 API key → AI 填充按钮不崩溃，展示"AI 提取失败"提示
- 无档案材料时 → 展示"暂无可提取的数据"
- AI 润色无结果时 → 展示"未生成润色建议"

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: integration verification for builder AI pipeline

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## 验证清单

实施完成后逐项确认：

- [ ] `npm test` 全绿，无回归
- [ ] 上传文本文件后 media 对象含 `rawText` + `_index`
- [ ] 选中 chart 组件点击「AI 填充」，弹出数据选择器
- [ ] 勾选候选项点「填入」，chart props 更新、画布重绘
- [ ] 选中 text 组件点击 ✨ 润色，弹出润色建议
- [ ] Ctrl+Z 可撤销 AI 填充和润色操作
- [ ] AI 不可用（无 key）时按钮不崩溃，展示友好提示
- [ ] 上传图片/视频不触发索引（跳过 isParsable 检查）
