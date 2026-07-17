# 时间轴 & 3D 地图 AI 填充 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为时间轴和3D地图组件接入 AI 填充——时间轴从材料中搜索时间事件供用户勾选填入，3D 地图从材料中搜索地点事件作为标记参考。

**Architecture:** 扩展现有 `EXTRACT_SYSTEM` prompt + `builderAiService.extractForComponent` + `AiFillSelector` 体系，新增 `timeline` 和 `map-3d` 两种 componentType。时间轴走弹窗选择器模式（同 chart），3D 地图走数据搜索工具模式（纯列表 + 缓存 + 无 footer）。

**Tech Stack:** Node.js/Express + Vue 3 (Composition API) + DeepSeek API

## Global Constraints

- 所有 AI 调用保持 `source: 'ai'|'empty'|'error'` 三级兜底，不抛异常
- chart / text / datatable 的 AI 填充流程不变
- aiPolish 流程不变
- 现有 `timelinePrompt.js`（村庄历史沿革生成）不变
- timeline 填入方式为**追加**到现有事件列表末尾，不替换已有事件
- timeline AI 填入的事件 `child` 为 null
- map-3d 结果做会话级缓存，同一 dossierId 不重复请求
- map-3d 无勾选框、无 footer 填入按钮
- 两个组件的结果都包含 `_source` 字段 + 「📄 查看」按钮，新标签页打开材料

---

### Task 1: 更新 Prompt — 新增 timeline / map-3d 提取指引

**Files:**
- Modify: `server/services/prompts/builderAiPrompt.js`

**Interfaces:**
- Produces: `EXTRACT_SYSTEM` 新增 `### timeline` 和 `### map-3d` 段

- [ ] **Step 1: 在 EXTRACT_SYSTEM 的 datatable 段之后、`## 规则` 之前插入 timeline 和 map-3d 段**

在 [builderAiPrompt.js](server/services/prompts/builderAiPrompt.js) 的 `行数和顺序必须与输入完全一致。`（datatable 段末尾，约第 176 行）之后、`## 规则`（约第 178 行）之前插入：

```js

### timeline（时间轴）
从材料中搜索带有时间节点的事件。每个事件必须包含时间标识、标题和简要描述。

输出格式：
{
  "extracted": {
    "events": [
      {
        "date": "时间标识",
        "title": "事件标题（4-12字）",
        "description": "简要描述（20-60字）",
        "_source": "来源文件名"
      }
    ]
  }
}

规则：
- date 可以是具体年份（"2020年"）、年月（"2020年3月"）、季节（"2020年春"）或时期（"脱贫攻坚期间"）
- 只提取材料中明确提及的时间事件，不编造
- 事件按时间从早到晚排列
- 没有时间信息的事件不提取

### map-3d（3D 地图）
从材料中搜索与具体地点相关的事件，用于在地图上标注。

输出格式：
{
  "extracted": {
    "locationEvents": [
      {
        "locationName": "地点名称",
        "eventTitle": "事件标题（4-12字）",
        "description": "简要描述（20-60字）",
        "_source": "来源文件名"
      }
    ]
  }
}

规则：
- locationName 是事件发生的地点，尽可能精确（如"王家村茶叶加工厂"而不只是"王家村"）
- 只提取材料中明确提及地点的事件
- 同一地点多个事件分别列出
```

- [ ] **Step 2: 在 `## 规则` 段末尾追加两条规则**

将 [builderAiPrompt.js](server/services/prompts/builderAiPrompt.js) 的 `## 规则` 段末尾（`- 对于 datatable：必须先理解列名语义再按行标识匹配，搜不到的数据填空串` 之后）追加：

```js
- 对于 timeline：只提取材料中明确提及时间的事件，按时间排序
- 对于 map-3d：只提取材料中明确提及地点的事件，包含尽可能精确的地点名称
```

- [ ] **Step 3: 更新 buildExtractUserPrompt 的 JSDoc 类型注释**

将 `buildExtractUserPrompt` 的 JSDoc `@param {'chart'|'text'} componentType` 更新为 `@param {'chart'|'text'|'timeline'|'map-3d'} componentType`。

- [ ] **Step 4: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: add timeline & map-3d extract prompts to EXTRACT_SYSTEM

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: 更新 Service — extractForComponent 支持 timeline / map-3d

**Files:**
- Modify: `server/services/builderAiService.js`

**Interfaces:**
- Consumes: `EXTRACT_SYSTEM` 新增的 timeline / map-3d 段（Task 1）
- Produces: `extractForComponent` 接受 `componentType: 'timeline'|'map-3d'`，返回 `{ extracted: { events } }` 或 `{ extracted: { locationEvents } }`

- [ ] **Step 1: 新增 normalize 辅助函数**

在 `normalizeDataOption` 函数之后、`extractForComponent` 之前插入两个 normalize 函数：

```js
function normalizeTimelineEvent(d) {
  if (!d.date && !d.title) return null
  return {
    date: String(d.date || ''),
    title: String(d.title || ''),
    description: String(d.description || ''),
    _source: String(d._source || ''),
  }
}

function normalizeLocationEvent(d) {
  if (!d.locationName && !d.eventTitle) return null
  return {
    locationName: String(d.locationName || ''),
    eventTitle: String(d.eventTitle || ''),
    description: String(d.description || ''),
    _source: String(d._source || ''),
  }
}
```

- [ ] **Step 2: 扩展 componentType 白名单**

将 [builderAiService.js](server/services/builderAiService.js) 第 131 行的：

```js
  if (!['chart', 'text'].includes(componentType)) return emptyExtract('empty')
```

替换为（如 datatable 已合并则追加 `'timeline'`, `'map-3d'` 到已有列表）：

```js
  if (!['chart', 'text', 'timeline', 'map-3d'].includes(componentType)) return emptyExtract('empty')
```

- [ ] **Step 3: 在 extractForComponent 末尾新增 timeline / map-3d 处理分支**

在函数末尾 `// componentType === 'text'` 的 return 块之前，插入：

```js
  // componentType === 'timeline'
  if (componentType === 'timeline') {
    const events = Array.isArray(extracted.events)
      ? extracted.events.map(normalizeTimelineEvent).filter(Boolean)
      : []
    return {
      extracted: { events },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: events.length ? 'ai' : 'empty',
    }
  }

  // componentType === 'map-3d'
  if (componentType === 'map-3d') {
    const locationEvents = Array.isArray(extracted.locationEvents)
      ? extracted.locationEvents.map(normalizeLocationEvent).filter(Boolean)
      : []
    return {
      extracted: { locationEvents },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: locationEvents.length ? 'ai' : 'empty',
    }
  }
```

- [ ] **Step 4: 更新 JSDoc**

将 `extractForComponent` 的 JSDoc `@param {'chart'|'text'} componentType` 更新为 `@param {'chart'|'text'|'timeline'|'map-3d'} componentType`。

- [ ] **Step 5: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: extractForComponent supports timeline & map-3d

- normalizeTimelineEvent: filters empty date+title, returns {date,title,description,_source}
- normalizeLocationEvent: filters empty locationName+eventTitle
- timeline returns {extracted:{events[]}}, map-3d returns {extracted:{locationEvents[]}}

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: 更新前端管道 — aiDataPipeline 扩展类型 + map-3d 缓存

**Files:**
- Modify: `src/modules/builder/services/aiDataPipeline.js`

**Interfaces:**
- Consumes: Service 返回 `{ extracted: { events } }` 或 `{ extracted: { locationEvents } }`（Task 2）
- Produces: `extractForComponent` 接受 `'timeline'|'map-3d'`；`clearMap3dCache(dossierId)` 清除 3D 地图缓存

- [ ] **Step 1: 扩展类型注释和白名单**

将 `aiDataPipeline.js` 中 `extractForComponent` 的 JSDoc `@param {'chart'|'text'} componentType` 更新为 `@param {'chart'|'text'|'timeline'|'map-3d'} componentType`。

- [ ] **Step 2: 调整缓存逻辑以支持 map-3d 始终缓存**

将 [aiDataPipeline.js](src/modules/builder/services/aiDataPipeline.js) 第 23-26 行的：

```js
export async function extractForComponent(dossierId, componentType, opts = {}) {
  const key = cacheKey(dossierId, componentType)
  // 有 intent 时不走缓存（每次意图不同）
  if (!opts.intent && _cache.has(key)) return _cache.get(key)
```

替换为：

```js
export async function extractForComponent(dossierId, componentType, opts = {}) {
  const key = cacheKey(dossierId, componentType)
  // map-3d 始终走缓存；其他组件有 intent 时不走缓存（每次意图不同）
  if (componentType === 'map-3d') {
    if (_cache.has(key)) return _cache.get(key)
  } else if (!opts.intent && _cache.has(key)) {
    return _cache.get(key)
  }
```

- [ ] **Step 3: 调整缓存写入逻辑**

将 [aiDataPipeline.js](src/modules/builder/services/aiDataPipeline.js) 第 38-40 行的：

```js
    // 只缓存无 intent 的成功结果
    if (!opts.intent && result.source === 'ai') {
      _cache.set(key, result)
    }
```

替换为：

```js
    // map-3d 始终缓存；其他组件只缓存无 intent 的成功结果
    if (result.source === 'ai') {
      if (componentType === 'map-3d' || !opts.intent) {
        _cache.set(key, result)
      }
    }
```

- [ ] **Step 4: 新增 clearMap3dCache 导出函数**

在文件末尾 `clearCache` 函数之后添加：

```js
/** 清除 3D 地图 AI 搜索缓存（重新搜索时调用）。 */
export function clearMap3dCache(dossierId) {
  _cache.delete(cacheKey(dossierId, 'map-3d'))
}
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/services/aiDataPipeline.js
git commit -m "feat: aiDataPipeline supports timeline & map-3d with map-3d always-cache

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: 更新 AiFillSelector — 新增 timeline 和 map-3d 模式

**Files:**
- Modify: `src/modules/builder/editor/AiFillSelector.vue`

**Interfaces:**
- Consumes: `extractForComponent`（Task 3）、`clearMap3dCache`（Task 3）
- Produces: timeline 模式 emit `apply({ events })`；map-3d 模式无 emit，纯展示

- [ ] **Step 1: 新增 props — materials**

在 `AiFillSelector.vue` 的 `<script setup>` 中，`props` 定义处新增 `materials`：

```js
const props = defineProps({
  dossierId: { type: String, required: true },
  componentType: { type: String, required: true },
  visible: { type: Boolean, default: false },
  chartType: { type: String, default: 'bar' },
  materials: { type: Array, default: () => [] },  // 新增：用于解析 _source → URL
})
```

- [ ] **Step 2: 新增辅助函数 — resolveMaterialUrl**

在 `<script setup>` 中添加根据 `_source`（文件名）查找材料 URL 的工具函数：

```js
function resolveMaterialUrl(sourceName) {
  if (!sourceName) return null
  const materials = props.materials || []
  const found = materials.find(m => m.name === sourceName)
  return found?.url || null
}

function openMaterial(sourceName) {
  const url = resolveMaterialUrl(sourceName)
  if (url) window.open(url, '_blank')
}
```

- [ ] **Step 3: 更新 watch — 打开弹窗时按 componentType 初始化**

将 `watch(() => props.visible, (v) => { ... })` 中的重置逻辑更新，区分 timeline 和 map-3d：

当前 watch 中的重置逻辑（约第 248-261 行）替换为：

```js
watch(() => props.visible, (v) => {
  if (!v) return
  intent.value = ''
  selectedIndex.value = -1
  loading.value = false
  generating.value = false
  error.value = ''
  items.value = []
  dimensions.value = []
  seriesNames.value = []
  suggestedTitle.value = ''
  suggestedType.value = props.chartType || 'bar'

  // map-3d：打开时尝试从缓存恢复
  if (props.componentType === 'map-3d') {
    loadCachedMap3dResults()
  }
})
```

- [ ] **Step 4: 新增 map-3d 缓存恢复和搜索函数**

在 `<script setup>` 中添加 map-3d 专用的缓存逻辑：

```js
// map-3d 缓存：打开弹窗时从缓存加载
async function loadCachedMap3dResults() {
  try {
    const cached = await extractForComponent(props.dossierId, 'map-3d')
    if (cached && cached.source === 'ai' && cached.extracted?.locationEvents?.length) {
      items.value = cached.extracted.locationEvents.map(d => ({ ...d }))
    }
  } catch (e) {
    // 缓存未命中，不做任何事，用户需手动搜索
  }
}

async function onSearchMap3d() {
  generating.value = true
  error.value = ''
  items.value = []

  // 清除旧缓存后重新请求
  const { clearMap3dCache } = await import('../services/aiDataPipeline.js')
  clearMap3dCache(props.dossierId)

  try {
    const result = await extractForComponent(props.dossierId, 'map-3d', {
      intent: intent.value.trim() || undefined,
    })
    if (result.source === 'error') {
      error.value = result.error || 'AI 搜索失败，请稍后重试'
      return
    }
    if (result.source === 'empty' || !result.extracted?.locationEvents?.length) {
      error.value = '未找到匹配的地点事件，请检查材料或调整搜索描述'
      return
    }
    items.value = result.extracted.locationEvents.map(d => ({ ...d }))
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}
```

注意：由于 `clearMap3dCache` 已经在 Task 3 中从 `aiDataPipeline.js` 导出，这里直接从同一模块 import。需更新文件顶部的 import 语句：

```js
import { extractForComponent, generateText, clearMap3dCache } from '../services/aiDataPipeline.js'
```

- [ ] **Step 5: 新增 timeline 搜索函数**

在 `<script setup>` 中添加 timeline 专用的搜索（`onSearchTimeline`），复用 chart 的 `onGenerateChart` 模式：

```js
async function onSearchTimeline() {
  generating.value = true
  error.value = ''
  items.value = []

  try {
    const result = await extractForComponent(props.dossierId, 'timeline', {
      intent: intent.value.trim() || undefined,
    })
    if (result.source === 'error') {
      error.value = result.error || 'AI 提取失败，请稍后重试'
      return
    }
    if (result.source === 'empty' || !result.extracted?.events?.length) {
      error.value = '未找到匹配的时间事件，请检查材料或调整搜索描述'
      return
    }
    items.value = result.extracted.events.map(d => ({ ...d, _checked: true }))
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}
```

- [ ] **Step 6: 更新模板 — 新增 Loading / Empty 状态对 timeline 和 map-3d 的适配**

在 Loading 状态（约第 11-13 行）中，更新文案以覆盖新类型。将：

```html
<div v-if="loading || generating" class="aif-body aif-loading">
  {{ componentType === 'text' ? '正在生成文本方案...' : '正在从档案材料中提取数据...' }}
</div>
```

替换为：

```html
<div v-if="loading || generating" class="aif-body aif-loading">
  {{ componentType === 'text' ? '正在生成文本方案...' : componentType === 'map-3d' ? '正在搜索地点事件...' : '正在从档案材料中提取数据...' }}
</div>
```

- [ ] **Step 7: 更新模板 — 在 chart 分支之后新增 timeline 和 map-3d 模板分支**

在 chart 模板分支（`<template v-if="componentType === 'chart'">` 及其内容）之后、text 模板分支之前，插入：

**timeline 模式（空结果 — 搜索前）:**

```html
<!-- Timeline: empty (no data yet — show search UI) -->
<div v-else-if="componentType === 'timeline' && !items.length && !generating" class="aif-body">
  <div class="aif-field">
    <label>描述你想要搜索的时间范围或事件类型（可选）</label>
    <textarea
      v-model="intent"
      class="aif-intent-input"
      rows="3"
      placeholder="例如：近三年产业发展事件、基础设施建设节点"
    ></textarea>
  </div>
  <button class="aif-generate-btn" @click="onSearchTimeline">
    ✨ 搜索
  </button>
</div>
```

**timeline 模式（有结果）:**

```html
<!-- Timeline: has results -->
<div v-else-if="componentType === 'timeline'" class="aif-body">
  <div class="aif-field">
    <label>选择要填入的事件</label>
  </div>
  <div v-for="(item, i) in items" :key="i" class="aif-item">
    <label class="aif-check">
      <input type="checkbox" v-model="item._checked" />
      <span class="aif-label">{{ item.date }}</span>
      <span class="aif-value">{{ item.title }}</span>
    </label>
    <div class="aif-item-desc">{{ item.description }}</div>
    <button
      v-if="resolveMaterialUrl(item._source)"
      class="aif-view-source-btn"
      @click="openMaterial(item._source)"
    >📄 查看</button>
  </div>
  <button
    class="aif-generate-btn aif-generate-btn--outline"
    @click="onSearchTimeline"
    :disabled="generating"
  >
    {{ generating ? '⏳ 重新搜索...' : '🔄 重新搜索' }}
  </button>
</div>
```

**map-3d 模式（空结果 — 搜索前）:**

```html
<!-- Map-3D: empty (no data yet — show search UI) -->
<div v-else-if="componentType === 'map-3d' && !items.length && !generating" class="aif-body">
  <div class="aif-field">
    <label>描述你想要搜索的地点或事件类型（可选）</label>
    <textarea
      v-model="intent"
      class="aif-intent-input"
      rows="3"
      placeholder="例如：各村产业项目、基础设施建设地点"
    ></textarea>
  </div>
  <button class="aif-generate-btn" @click="onSearchMap3d">
    🔍 搜索
  </button>
</div>
```

**map-3d 模式（有结果）:**

```html
<!-- Map-3D: has results -->
<div v-else-if="componentType === 'map-3d'" class="aif-body">
  <div class="aif-field">
    <label>📍 搜到 {{ items.length }} 个地点事件</label>
  </div>
  <div v-for="(item, i) in items" :key="i" class="aif-item aif-item--map3d">
    <div class="aif-map3d-location">📍 {{ item.locationName }}</div>
    <div class="aif-map3d-title">{{ item.eventTitle }}</div>
    <div class="aif-item-desc">{{ item.description }}</div>
    <button
      v-if="resolveMaterialUrl(item._source)"
      class="aif-view-source-btn"
      @click="openMaterial(item._source)"
    >📄 查看</button>
  </div>
  <button
    class="aif-generate-btn aif-generate-btn--outline"
    @click="onSearchMap3d"
    :disabled="generating"
  >
    {{ generating ? '⏳ 重新搜索...' : '🔄 重新搜索' }}
  </button>
</div>
```

- [ ] **Step 8: 更新 Footer — timeline 显示填入按钮，map-3d 隐藏 footer**

当前 footer（约第 136-141 行）对 chart/text 显示。需要调整为：timeline 显示类似 chart 的 footer，map-3d 完全隐藏 footer。

将 footer 的条件更新为：

```html
<!-- Footer -->
<div v-if="!loading && componentType !== 'map-3d'" class="aif-footer">
  <button class="aif-btn aif-btn--cancel" @click="$emit('close')">取消</button>
  <button
    v-if="componentType === 'timeline'"
    class="aif-btn aif-btn--apply"
    :disabled="checkedCount === 0"
    @click="onApplyTimeline"
  >
    填入 {{ checkedCount }} 项
  </button>
  <button
    v-else-if="componentType !== 'map-3d'"
    class="aif-btn aif-btn--apply"
    :disabled="checkedCount === 0"
    @click="onApply"
  >
    {{ isSankey ? '填入全部 ' + checkedCount + ' 条' : '填入 ' + checkedCount + ' 项' }}
  </button>
</div>
```

- [ ] **Step 9: 新增 onApplyTimeline 函数**

在 `<script setup>` 中的 `onApply` 函数之后添加：

```js
function onApplyTimeline() {
  const checked = items.value.filter(d => d._checked)
  if (!checked.length) return
  emit('apply', {
    events: checked.map(d => ({
      date: d.date,
      title: d.title,
      description: d.description,
      child: null,
      popupWidth: 280,
      popupHeight: 200,
    })),
  })
}
```

- [ ] **Step 10: 更新 checkedCount — 兼容 timeline 模式**

当前 `checkedCount`（约第 238-244 行）仅处理 chart/text/sankey。添加 timeline 分支：

```js
const checkedCount = computed(() => {
  if (props.componentType === 'text') {
    return selectedIndex.value >= 0 ? 1 : 0
  }
  if (props.componentType === 'map-3d') return 0  // map-3d 无勾选
  if (isSankey.value) return items.value.length
  // chart / timeline：勾选的项数
  return items.value.filter(item => item._checked).length
})
```

- [ ] **Step 11: 新增 map-3d 和 timeline 结果项的样式**

在 `<style scoped>` 末尾添加新样式：

```css
.aif-item-desc {
  font-size: 0.75rem; color: #687b8b; margin-top: 0.2rem; margin-left: 1.6rem;
  line-height: 1.4;
}
.aif-view-source-btn {
  border: none; background: transparent; color: #2c7da0;
  font-size: 0.72rem; cursor: pointer; margin-left: 1.6rem; margin-top: 0.15rem;
  padding: 0; text-decoration: underline;
}
.aif-view-source-btn:hover { color: #245a73; }
.aif-item--map3d {
  padding: 0.6rem; border-radius: 8px; background: #f8fafb;
  margin-bottom: 0.5rem; border: 1px solid #eef2f6;
}
.aif-map3d-location {
  font-size: 0.78rem; font-weight: 600; color: #333;
}
.aif-map3d-title {
  font-size: 0.82rem; font-weight: 500; color: #2c7da0; margin-top: 0.15rem;
}
```

- [ ] **Step 12: Commit**

```bash
git add src/modules/builder/editor/AiFillSelector.vue
git commit -m "feat: AiFillSelector adds timeline & map-3d modes

- timeline: checkbox list + apply footer, emits {events[]}
- map-3d: list-only, no footer, session cache with reload on open
- both modes: view source button opens material URL in new tab

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: 更新 PropertyPanel — AI 按钮可见 + apply 分支

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue`

**Interfaces:**
- Consumes: `AiFillSelector` 新增的 `materials` prop + timeline emit（Task 4）
- Produces: AI 按钮对 timeline / map-3d 可见；`onAiFillApply` 处理 timeline 事件写入

- [ ] **Step 1: 扩展 AI 填充按钮的可见性条件**

将 [PropertyPanel.vue](src/modules/builder/editor/PropertyPanel.vue) 第 34 行的：

```html
              v-if="['chart', 'text'].includes(comp.type)"
```

替换为：

```html
              v-if="['chart', 'text', 'timeline', 'map-3d'].includes(comp.type)"
```

（如 datatable 已合并则追加 `'timeline'`, `'map-3d'` 到已有列表。）

- [ ] **Step 2: 更新 AI 按钮文案 — map-3d 显示"AI 搜索"**

将 AI 按钮行改为按类型区分文案。将第 36-38 行的：

```html
              class="pp-ai-btn"
              @click="showAiFill = true"
              title="AI 从档案材料中提取数据填充"
            >✨ AI 填充</button>
```

替换为：

```html
              class="pp-ai-btn"
              @click="showAiFill = true"
              :title="comp.type === 'map-3d' ? 'AI 从档案材料中搜索地点事件' : 'AI 从档案材料中提取数据填充'"
            >{{ comp.type === 'map-3d' ? '🔍 AI 搜索' : '✨ AI 填充' }}</button>
```

- [ ] **Step 3: 传递 materials prop 给 AiFillSelector**

需要在 PropertyPanel 中获取 materials 列表。检查当前是否已有 materials 数据源。在 `<script setup>` 中确认能否访问 dossier 数据。

如果当前 state 中不直接暴露 materials，需要从 builder store 或 dossier API 获取。先检查 `stageEditor.js` 导出的 `state` 对象：

在 `<script setup>` 中添加 materials 的获取逻辑（具体路径取决于项目当前的数据结构）：

```js
// 从 builder state 获取 materials（路径根据实际 store 结构调整）
const materials = computed(() => {
  // 如果 state 中有 dossier，从 dossier.collected.materials 取
  // 否则从路由参数拉取 dossier 数据
  return state.dossier?.collected?.materials || []
})
```

然后将 `AiFillSelector` 组件（约第 1189-1196 行）更新为：

```html
    <AiFillSelector
      :dossier-id="dossierId"
      :component-type="comp?.type || ''"
      :chart-type="comp?.props?.chartType || 'bar'"
      :materials="materials"
      :visible="showAiFill"
      @close="showAiFill = false"
      @apply="onAiFillApply"
    />
```

如果 state 中当前没有 `dossier` 字段，需要在 Task 中新增从 API 获取 materials 的步骤。先确认：检查 `stageEditor.js` 中 `state` 的结构，以及 builder 页面加载时是否已拉取 dossier。

- [ ] **Step 4: 更新 onAiFillApply — 新增 timeline 分支**

将 [PropertyPanel.vue](src/modules/builder/editor/PropertyPanel.vue) 的 `onAiFillApply` 函数（约第 1541-1553 行）更新，添加 timeline 处理：

当前：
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
```

替换为：

```js
function onAiFillApply(data) {
  if (!comp.value) return

  if (comp.value.type === 'chart') {
    comp.value.props.title = data.title || comp.value.props.title
    comp.value.props.chartType = data.chartType || comp.value.props.chartType
    comp.value.props.csvText = data.csvText || comp.value.props.csvText
  } else if (comp.value.type === 'text') {
    comp.value.props.text = data.text || comp.value.props.text
  } else if (comp.value.type === 'timeline') {
    // 追加 AI 选中的事件到现有事件列表末尾
    if (Array.isArray(data.events) && data.events.length) {
      if (!Array.isArray(comp.value.props.events)) {
        comp.value.props.events = []
      }
      comp.value.props.events.push(...data.events)
    }
  }
  pushHistory()
  showAiFill.value = false
}
```

注意：map-3d 不经过 `onAiFillApply`（用户在弹窗内查看结果后手动操作地图），因此无需添加 map-3d 分支。

- [ ] **Step 5: 确认 stageEditor 是否暴露 materials 数据**

在 `src/modules/builder/editor/stageEditor.js` 中搜索是否有 dossier 或 materials 相关导出。如果没有，需要确认 builder 页面如何获取 dossier 数据并决定 materials 的传递方式。

如果当前 state 不包含 materials，替代方案：PropertyPanel 通过 `fetch` 从 `/api/dossiers/:id` 获取 dossier 数据，提取 `collected.materials` 作为 computed。

添加获取逻辑（仅在需要时）：

```js
import { ref, onMounted } from 'vue'
// ... 在 setup 中
const dossierMaterials = ref([])

async function fetchDossierMaterials() {
  if (!dossierId.value) return
  try {
    const { request } = await import('../../practice/mine/api.js')  // 或项目实际 api 路径
    const dossier = await request(`/api/dossiers/${dossierId.value}`)
    dossierMaterials.value = dossier?.collected?.materials || []
  } catch (e) {
    console.warn('[PropertyPanel] 获取档案材料失败', e?.message)
  }
}

onMounted(() => { fetchDossierMaterials() })

const materials = computed(() => dossierMaterials.value)
```

（注：具体 API 路径和 import 路径需根据项目实际结构确认。如果 stageEditor.js 通过其他方式已持有 dossier 数据，优先从那里取。）

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: PropertyPanel AI buttons for timeline & map-3d

- Show AI button for timeline (AI 填充) and map-3d (AI 搜索)
- Pass materials to AiFillSelector for source URL resolution
- onAiFillApply appends checked events to timeline.events

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: 验证

- [ ] **Step 1: 启动服务验证无 import 错误**

```bash
npm start &
sleep 3
curl -s http://localhost:3000/api/health
```

预期：`{"ok":true}`

- [ ] **Step 2: 烟雾测试 timeline extract 端点**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"timeline"}'
```

预期：`extracted.events` 返回时间事件数组，每个含 date/title/description/_source。

- [ ] **Step 3: 烟雾测试 map-3d extract 端点**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"map-3d"}'
```

预期：`extracted.locationEvents` 返回地点事件数组。

- [ ] **Step 4: 浏览器验证 — Timeline 完整交互**

1. 上传含时间事件的材料到档案
2. 编辑台放置时间轴组件
3. 属性面板点击「✨ AI 填充」→ 弹窗打开
4. 输入意图（可选）→ 点击「✨ 搜索」
5. 确认：候选事件列表展示，每条有 date · title · description + 「📄 查看」
6. 取消勾选 1-2 条 → 点击「填入 N 项」
7. 确认：选中事件追加到 timeline.events，child 为 null
8. 确认：「📄 查看」→ 新标签页打开对应材料

- [ ] **Step 5: 浏览器验证 — Map-3D 完整交互**

1. 上传含地点事件的材料到档案
2. 编辑台放置 3D 地图组件
3. 属性面板点击「🔍 AI 搜索」→ 弹窗打开
4. 输入意图（可选）→ 点击「🔍 搜索」
5. 确认：结果列表展示，每条有 locationName · eventTitle · description + 「📄 查看」
6. 确认：无勾选框、无 footer 填入按钮
7. 关闭弹窗 → 再次打开 → 确认缓存命中，直接展示上次结果
8. 点击「🔄 重新搜索」→ 确认清除缓存并重新请求
9. 确认：「📄 查看」→ 新标签页打开对应材料

- [ ] **Step 6: 边界验证 — Timeline**

1. 材料中无时间事件 → 展示「未找到匹配的时间事件」
2. AI 调用失败（断网）→ 展示错误信息
3. 用户已有时 3 个事件 + AI 新增 2 个 → 共 5 个事件，原有 3 个不变
4. AI 返回的 date 和 title 均为空的事件 → 不出现

- [ ] **Step 7: 边界验证 — Map-3D**

1. 材料中无地点事件 → 展示「未找到匹配的地点事件」
2. 切换档案 → 缓存清除
3. AI 调用失败 → 展示错误信息 + 可重试

- [ ] **Step 8: 回归验证**

1. Chart AI 填充：选择图表 → AI 填充 → 勾选 → 填入 → 确认正常
2. Text AI 填充：选择文本 → 生成方案 → 选择 → 确认正常
3. 图表标题润色：确认正常
4. undo / redo：timeline 的 AI 填入支持撤销

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "chore: verification of timeline & map-3d AI fill

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
