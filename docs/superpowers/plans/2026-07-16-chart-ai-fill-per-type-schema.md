# 图表 AI 填充 — 按类型输出对应数据格式 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 AI 填充对 8 种图表类型分别返回匹配的 dataOptions 字段，前端按类型拼 CSV，sankey 跳过勾选直接填入。

**Architecture:** Prompt → Service → 前端三处联动。Prompt 按图表类型给出对应 JSON 示例；Service 按 chartType 规范化不同字段（保留 values/start/end/change/source/target）；前端 toCsv() 统一按类型映射到 CSV 列，sankey 跳过 checkbox。

**Tech Stack:** Node.js/Express + Vue 3 (Composition API) + DeepSeek API

## Global Constraints

- 所有 AI 调用保持 `source: 'ai'|'empty'|'error'` 三级兜底，不抛异常
- text 组件 generate-text 流程不变
- 缓存策略不变（无 intent 时缓存，有 intent 不走缓存）
- 错误兜底不变

---

### Task 1: 更新 Prompt — 每种图表类型给出对应的 JSON 示例

**Files:**
- Modify: `server/services/prompts/builderAiPrompt.js:76-85`

- [ ] **Step 1: 替换 EXTRACT_SYSTEM 中统一的 JSON 示例为按类型分发**

将 [builderAiPrompt.js:76-85](server/services/prompts/builderAiPrompt.js#L76-L85) 的：

```js
每种图表只输出对应格式的数据：
{
  "extracted": {
    "suggestedTitle": "图表标题",
    "suggestedType": "用户指定的图表类型",
    "dataOptions": [
      { "label": "...", "value": "...", "_source": "来源文件名" }
    ]
  }
}
```

替换为：

```js
每种图表类型输出的 dataOptions 字段不同，必须严格按对应格式输出：

- bar / pie / line: { "label": "类别名", "value": "数值", "_source": "来源文件名" }
- stacked-bar: { "label": "类别名", "values": ["系列1值", "系列2值", "系列3值"], "_source": "来源文件名" }
- dumbbell: { "label": "指标名", "start": "起始值", "end": "结束值", "_source": "来源文件名" }
- trend-badge: { "label": "指标名", "value": "当前值", "change": "变化幅度", "_source": "来源文件名" }
- radar: { "label": "对象名", "values": ["维度1值", "维度2值", "维度3值", "维度4值", "维度5值"], "_source": "来源文件名" }
- sankey: { "source": "来源节点", "target": "去向节点", "value": "流量值", "_source": "来源文件名" }

完整输出格式：
{
  "extracted": {
    "suggestedTitle": "图表标题",
    "suggestedType": "bar",
    "dataOptions": [
      // 各图表类型对应的字段，见上方
    ]
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: per-chart-type JSON examples in EXTRACT_SYSTEM prompt

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: 更新 Service — 按 chartType 规范化不同字段

**Files:**
- Modify: `server/services/builderAiService.js:125-138`

- [ ] **Step 1: 替换 chart 分支的规范化逻辑**

将 [builderAiService.js:125-138](server/services/builderAiService.js#L125-L138) 的：

```js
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
```

替换为：

```js
  // 按组件类型规范化
  if (componentType === 'chart') {
    const VALID_TYPES = ['bar', 'pie', 'line', 'stacked-bar', 'dumbbell', 'trend-badge', 'radar', 'sankey']
    return {
      extracted: {
        suggestedTitle: String(extracted.suggestedTitle || ''),
        suggestedType: VALID_TYPES.includes(extracted.suggestedType) ? extracted.suggestedType : 'bar',
        dataOptions: Array.isArray(extracted.dataOptions)
          ? extracted.dataOptions.map(d => normalizeDataOption(chartType, d)).filter(Boolean)
          : [],
      },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }
```

- [ ] **Step 2: 在 extractForComponent 之前添加 normalizeDataOption 辅助函数**

在 `function emptyExtract(source)` 之后（约第 78 行），`export async function extractForComponent` 之前插入：

```js
/**
 * 按图表类型规范化 dataOption 字段，只保留该类型需要的字段。
 */
function normalizeDataOption(chartType, d) {
  const src = String(d._source || '')
  switch (chartType) {
    case 'bar':
    case 'pie':
    case 'line':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
    case 'stacked-bar':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) return null
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
    case 'dumbbell':
      if (!d.label && !d.start && !d.end) return null
      return { label: String(d.label || ''), start: String(d.start || ''), end: String(d.end || ''), _source: src }
    case 'trend-badge':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), change: String(d.change || ''), _source: src }
    case 'radar':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) return null
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
    case 'sankey':
      if (!d.source || !d.target || d.value === undefined) return null
      return { source: String(d.source || ''), target: String(d.target || ''), value: String(d.value || ''), _source: src }
    default:
      // fallback: bar-like
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: normalize dataOptions per chart type in extractForComponent

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: 更新前端 — toCsv() + sankey 跳过勾选

**Files:**
- Modify: `src/modules/builder/editor/AiFillSelector.vue`

- [ ] **Step 1: 在 `<script setup>` 顶部（import 之后）添加 toCsv 和 CSV_HEADERS**

在 `const CHART_TYPE_LABELS = {...}` 之后插入：

```js
// 每种图表类型的 CSV 表头（字符串数组），stacked-bar/radar 用函数动态生成
const CSV_HEADERS = {
  bar: ['label', 'value'],
  pie: ['label', 'value'],
  line: ['label', 'value'],
  'stacked-bar': null,  // 动态：从第一条数据的 values 长度推算
  dumbbell: ['label', 'start', 'end'],
  'trend-badge': ['label', 'value', 'change'],
  radar: null,           // 动态：从第一条数据的 values 长度推算
  sankey: ['source', 'target', 'value'],
}

// 跳过勾选的图表类型 — 生成后直接填入全部数据
const SKIP_CHECKBOX = new Set(['sankey'])

function toCsv(chartType, options) {
  if (!options || !options.length) return ''
  const headerDef = CSV_HEADERS[chartType]
  let headers
  if (headerDef) {
    headers = headerDef
  } else if (chartType === 'stacked-bar') {
    const n = options[0].values ? options[0].values.length : 2
    headers = ['label', ...Array.from({ length: n }, (_, i) => `系列${i + 1}`)]
  } else if (chartType === 'radar') {
    const n = options[0].values ? options[0].values.length : 5
    headers = ['label', ...Array.from({ length: n }, (_, i) => `维度${i + 1}`)]
  } else {
    headers = ['label', 'value']
  }
  function esc(v) { const s = String(v || ''); return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s }
  const rows = [headers.join(',')]
  for (const o of options) {
    if (chartType === 'sankey') {
      rows.push(`${esc(o.source)},${esc(o.target)},${esc(o.value)}`)
    } else if (chartType === 'stacked-bar' || chartType === 'radar') {
      rows.push([esc(o.label), ...(o.values || []).map(esc)].join(','))
    } else if (chartType === 'dumbbell') {
      rows.push(`${esc(o.label)},${esc(o.start)},${esc(o.end)}`)
    } else if (chartType === 'trend-badge') {
      rows.push(`${esc(o.label)},${esc(o.value)},${esc(o.change)}`)
    } else {
      rows.push(`${esc(o.label)},${esc(o.value)}`)
    }
  }
  return rows.join('\n')
}
```

- [ ] **Step 2: 添加 `isSankey` 计算属性**

在 `const checkedCount = computed(...)` 之后插入：

```js
const isSankey = computed(() => props.chartType === 'sankey')
```

- [ ] **Step 3: 修改 checkedCount 计算属性（sankey 不计勾选数）**

将：

```js
const checkedCount = computed(() => {
  if (props.componentType === 'text') {
    return selectedIndex.value >= 0 ? 1 : 0
  }
  return items.value.filter(item => item._checked).length
})
```

替换为：

```js
const checkedCount = computed(() => {
  if (props.componentType === 'text') {
    return selectedIndex.value >= 0 ? 1 : 0
  }
  if (isSankey.value) return items.value.length  // sankey 自动计为全选
  return items.value.filter(item => item._checked).length
})
```

- [ ] **Step 4: 修改 template — sankey 不显示 checkbox 列表，直接展示数据预览**

在 [AiFillSelector.vue:45-64](src/modules/builder/editor/AiFillSelector.vue#L45-L64) 的 chart 结果区域，将 checkbox 列表包裹在 `v-if="!isSankey"` 中，并添加 sankey 的只读预览：

```html
<!-- sankey：跳过勾选，显示数据预览 -->
<div v-if="isSankey" class="aif-sankey-preview">
  <div class="aif-field">
    <label>已提取 {{ items.length }} 条流向数据</label>
  </div>
  <div v-for="(item, i) in items.slice(0, 10)" :key="i" class="aif-sankey-row">
    <span class="aif-sankey-node aif-sankey-source">{{ item.source }}</span>
    <span class="aif-sankey-arrow">→</span>
    <span class="aif-sankey-node aif-sankey-target">{{ item.target }}</span>
    <span class="aif-sankey-value">{{ item.value }}</span>
  </div>
  <div v-if="items.length > 10" class="aif-hint">...还有 {{ items.length - 10 }} 条</div>
</div>

<!-- 其余图表：勾选列表 -->
<div v-else v-for="(item, i) in items" :key="i" class="aif-item">
  <!-- 原来 checkbox 列表的内容保持不变 -->
  <label class="aif-check">
    <input type="checkbox" v-model="item._checked" />
    <span class="aif-label">{{ item.label }}</span>
    <span class="aif-value">{{ item.value || item.start + ' → ' + item.end || (item.values || []).join(', ') }}</span>
    <span v-if="item._source" class="aif-source">{{ item._source }}</span>
  </label>
</div>
```

- [ ] **Step 5: 修改 template — footer 按钮文案 sankey 时显示"填入全部"**

将 footer 中的：

```html
<button class="aif-btn aif-btn--apply" :disabled="checkedCount === 0" @click="onApply">
  填入 {{ checkedCount }} 项
</button>
```

替换为：

```html
<button class="aif-btn aif-btn--apply" :disabled="checkedCount === 0" @click="onApply">
  {{ isSankey ? '填入全部 ' + checkedCount + ' 条' : '填入 ' + checkedCount + ' 项' }}
</button>
```

- [ ] **Step 6: 替换 onApply 中的硬编码 CSV 生成**

将 `onApply` 函数中的 chart 分支：

```js
function onApply() {
  if (props.componentType === 'chart') {
    const checked = items.value.filter(d => d._checked)
    if (!checked.length) return
    function csvEscape(v) {
      const s = String(v || '')
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`
      }
      return s
    }
    const csvRows = ['label,value']
    checked.forEach(d => {
      csvRows.push(`${csvEscape(d.label)},${csvEscape(d.value)}`)
    })
    emit('apply', {
      title: suggestedTitle.value,
      chartType: suggestedType.value,
      csvText: csvRows.join('\n'),
      dataOptions: checked,
    })
  } else {
```

替换为：

```js
function onApply() {
  if (props.componentType === 'chart') {
    const checked = isSankey.value ? items.value : items.value.filter(d => d._checked)
    if (!checked.length) return
    emit('apply', {
      title: suggestedTitle.value,
      chartType: suggestedType.value,
      csvText: toCsv(props.chartType, checked),
      dataOptions: checked,
    })
  } else {
```

- [ ] **Step 7: 添加 sankey 预览行的样式**

在 `<style scoped>` 末尾（`</style>` 之前）添加：

```css
.aif-sankey-preview { margin-bottom: 0.8rem; }
.aif-sankey-row {
  display: flex; align-items: center; gap: 0.4rem;
  padding: 0.35rem 0.5rem; margin-bottom: 0.25rem;
  border-radius: 6px; background: #f8fafb;
  font-size: 0.78rem;
}
.aif-sankey-node { font-weight: 500; }
.aif-sankey-source { color: #2c7da0; }
.aif-sankey-target { color: #16a34a; }
.aif-sankey-arrow { color: #8ea3b2; font-size: 0.7rem; }
.aif-sankey-value { margin-left: auto; color: #333; font-weight: 600; }
```

另外，将 `.aif-value` 的样式从只展示 value 改为也适配 dumbbell 的 start/end 和 radar 的 values：

将 `.aif-value { font-size: 0.82rem; color: #2c7da0; font-weight: 600; }` 改为：

```css
.aif-value { font-size: 0.82rem; color: #2c7da0; font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
```

- [ ] **Step 8: Commit**

```bash
git add src/modules/builder/editor/AiFillSelector.vue
git commit -m "feat: per-chart-type CSV generation + sankey skip checkbox

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: 验证

- [ ] **Step 1: 启动服务验证无 import 错误**

```bash
npm start &
sleep 3
curl -s http://localhost:3000/api/health
```

预期：`{"ok":true}`

- [ ] **Step 2: 烟雾测试 extract 端点**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"chart","chartType":"sankey"}'
```

预期：`dataOptions` 中每项含 `source/target/value` 字段（而非 `label/value`）。

- [ ] **Step 3: 浏览器验证完整交互**

1. 上传 `test-data/builder-ai/东沟村扶贫资金流向.txt` 到某个档案
2. 编辑台放置 sankey 图表 → 点击 AI 填充 → 描述意图 → 生成
3. 确认：不显示 checkbox 列表，显示"来源→去向 流量值"的预览行
4. 确认：footer 按钮为"填入全部 N 条"
5. 确认：填入后 CSV 为 `source,target,value` 三列格式
6. 对其他图表类型重复：上传匹配的数据文件 → 生成 → 确认 dataOptions/C SV 格式正确

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: verification of per-chart-type AI fill

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
