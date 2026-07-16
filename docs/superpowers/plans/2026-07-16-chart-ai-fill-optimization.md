# 图表 AI 填充专项优化 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 对雷达图、饼图、叠柱图、折线图四种图表类型的 AI 填充进行专项优化 — 维度/系列命名化、饼图语义约束、折线图多系列升级。

**Architecture:** Prompt → Service → 前端三处联动。Prompt 新增 `dimensions`（雷达图）和 `seriesNames`（叠柱图/折线图）字段；Service 保留新字段并规范化；前端用新字段生成命名 CSV 表头并改进预览；渲染层新增多线图。

**Tech Stack:** Node.js/Express + Vue 3 (Composition API) + DeepSeek API

## Global Constraints

- 所有 AI 调用保持 `source: 'ai'|'empty'|'error'` 三级兜底，不抛异常
- bar / dumbbell / trend-badge / sankey 的 AI 填充流程不变
- text 组件 generate-text 流程不变
- 缓存策略不变
- 错误兜底不变
- 向后兼容：旧 `label,value` 格式的折线图 CSV 仍能正确渲染

---

### Task 1: 更新 Prompt — 四种图表的 JSON 示例 + 语义引导

**Files:**
- Modify: `server/services/prompts/builderAiPrompt.js:66-83`

**Interfaces:**
- Produces: 新的 `EXTRACT_SYSTEM` 常量，其中 radar/stacked-bar JSON 含 `dimensions`/`seriesNames`，line 独立条目含多系列 + 时序引导，pie 含语义约束

- [ ] **Step 1: 替换 EXTRACT_SYSTEM 中图表类型的描述块**

将 [builderAiPrompt.js:66-83](server/services/prompts/builderAiPrompt.js#L66-L83) 的：

```js
- **bar**（柱状图）: "label,value" — 类别名,数值
- **pie**（饼图）: "label,value" — 类别名,数值
- **line**（折线图）: "label,value" — 类别名,数值
- **stacked-bar**（堆叠柱状图）: "label,系列1,系列2,系列3" — 类别名,多个系列的数值
- **dumbbell**（哑铃图）: "label,start,end" — 对比项,起始值,结束值（用于前后对比）
- **trend-badge**（涨跌徽标）: "label,value,change" — 指标名,当前值,变化幅度（如 +12.5%）
- **radar**（雷达图）: "label,维度1,维度2,维度3,维度4,维度5" — 对比对象,5个维度的得分或数值（0-100）
- **sankey**（桑基图）: "source,target,value" — 来源,去向,流量值（资金/资源流向）

每种图表类型输出的 dataOptions 字段不同，必须严格按对应格式输出：

- bar / pie / line: { "label": "类别名", "value": "数值", "_source": "来源文件名" }
- stacked-bar: { "label": "类别名", "values": ["系列1值", "系列2值", "系列3值"], "_source": "来源文件名" }
- dumbbell: { "label": "指标名", "start": "起始值", "end": "结束值", "_source": "来源文件名" }
- trend-badge: { "label": "指标名", "value": "当前值", "change": "变化幅度", "_source": "来源文件名" }
- radar: { "label": "对象名", "values": ["维度1值", "维度2值", "维度3值", "维度4值", "维度5值"], "_source": "来源文件名" }
- sankey: { "source": "来源节点", "target": "去向节点", "value": "流量值", "_source": "来源文件名" }
```

替换为：

```js
- **bar**（柱状图）: "label,value" — 类别名,数值。适合各值独立对比的场景。
- **pie**（饼图）: "label,value" — 类别名,数值。适用于"部分占整体"的场景，数值应有总和构成整体的语义。建议 3-8 个类别，过少（1-2）不适合饼图；过多碎项应合并：对材料中占比 < 5% 的小项，自动归入 "其他" 类别。数值应为同单位、可比较的同类数据。
- **line**（折线图）: 多系列格式 "label,系列1,系列2,系列3" — 时间点或有序标签,多个系列的数值。折线图适合展示趋势变化和时序对比，label 应按时间顺序排列，数值应有连续性。可以有多条线对比不同指标（如 "茶叶产量 vs 水稻产量"）。
- **stacked-bar**（堆叠柱状图）: "label,系列1,系列2,系列3" — 类别名,多个系列的数值。各系列的数值应在同一类别内具有叠加语义（如各部分构成一个总量）。
- **dumbbell**（哑铃图）: "label,start,end" — 对比项,起始值,结束值（用于前后对比）
- **trend-badge**（涨跌徽标）: "label,value,change" — 指标名,当前值,变化幅度（如 +12.5%）
- **radar**（雷达图）: "label,维度1,维度2,维度3,维度4,维度5" — 对比对象,多个维度的得分或数值。维度名应从材料中提取有意义的名称（如 "产业兴旺""生态宜居"），而非匿名编号。维度数 3-8 个，得分建议 0-100。
- **sankey**（桑基图）: "source,target,value" — 来源,去向,流量值（资金/资源流向）

每种图表类型输出的 dataOptions 字段不同，必须严格按对应格式输出：

- bar: { "label": "类别名", "value": "数值", "_source": "来源文件名" }
- pie: { "label": "类别名", "value": "数值", "_source": "来源文件名" }
- line: 见下方独立示例
- stacked-bar: 见下方独立示例
- dumbbell: { "label": "指标名", "start": "起始值", "end": "结束值", "_source": "来源文件名" }
- trend-badge: { "label": "指标名", "value": "当前值", "change": "变化幅度", "_source": "来源文件名" }
- radar: 见下方独立示例
- sankey: { "source": "来源节点", "target": "去向节点", "value": "流量值", "_source": "来源文件名" }
```

- [ ] **Step 2: 在 dataOptions 格式列表之后、完整输出格式之前，插入多系列图表的独立示例**

在 `- sankey: { "source": ... }` 行之后，`完整输出格式：` 行之前插入：

```js

多系列图表示例（含 seriesNames / dimensions 顶层字段）：

radar 完整输出：
{
  "extracted": {
    "suggestedTitle": "各村乡村振兴指标对比",
    "suggestedType": "radar",
    "dimensions": ["产业兴旺", "生态宜居", "乡风文明", "治理有效", "生活富裕"],
    "dataOptions": [
      { "label": "李家村", "values": ["80","65","72","88","70"], "_source": "来源文件名" },
      { "label": "全县平均", "values": ["60","55","58","62","50"], "_source": "来源文件名" }
    ]
  }
}

stacked-bar 完整输出：
{
  "extracted": {
    "suggestedTitle": "各村产业收入构成",
    "suggestedType": "stacked-bar",
    "seriesNames": ["茶叶收入", "旅游收入", "种植收入"],
    "dataOptions": [
      { "label": "王家村", "values": ["120","80","45"], "_source": "来源文件名" },
      { "label": "李家村", "values": ["95","120","60"], "_source": "来源文件名" }
    ]
  }
}

line 完整输出：
{
  "extracted": {
    "suggestedTitle": "茶叶 vs 水稻产量趋势",
    "suggestedType": "line",
    "seriesNames": ["茶叶产量", "水稻产量"],
    "dataOptions": [
      { "label": "2020", "values": ["1200","800"], "_source": "来源文件名" },
      { "label": "2021", "values": ["1350","750"], "_source": "来源文件名" },
      { "label": "2022", "values": ["1500","680"], "_source": "来源文件名" }
    ]
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: optimize AI prompts for radar/pie/stacked-bar/line charts

- radar: add dimensions field with meaningful axis names
- pie: add part-whole semantic constraints (3-8 categories, merge <5% items)
- stacked-bar: add seriesNames field with meaningful series names
- line: upgrade to multi-series with seriesNames + time-series guidance

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: 更新 Service — normalizeDataOption + 保留新字段

**Files:**
- Modify: `server/services/builderAiService.js:85-112` (normalizeDataOption)
- Modify: `server/services/builderAiService.js:157-169` (extractForComponent chart 分支)

**Interfaces:**
- Consumes: 新的 `EXTRACT_SYSTEM` prompt（Task 1），AI 可能返回 `dimensions` / `seriesNames`
- Produces: `normalizeDataOption` 中 line 移入多系列分支；`extractForComponent` 返回对象含 `dimensions` / `seriesNames`

- [ ] **Step 1: 更新 normalizeDataOption — line 移出 bar/pie 组**

将 [builderAiService.js:88-92](server/services/builderAiService.js#L88-L92) 的：

```js
    case 'bar':
    case 'pie':
    case 'line':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
```

替换为：

```js
    case 'bar':
    case 'pie':
      if (!d.label && !d.value) return null
      return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
    case 'line':
      if (!d.label || !Array.isArray(d.values) || !d.values.length) {
        // 向后兼容旧格式 {label, value}
        if (d.label || d.value) return { label: String(d.label || ''), value: String(d.value || ''), _source: src }
        return null
      }
      return { label: String(d.label || ''), values: d.values.map(String), _source: src }
```

- [ ] **Step 2: 更新 extractForComponent chart 分支 — 保留 dimensions / seriesNames**

将 [builderAiService.js:157-169](server/services/builderAiService.js#L157-L169) 的：

```js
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

替换为：

```js
  if (componentType === 'chart') {
    const VALID_TYPES = ['bar', 'pie', 'line', 'stacked-bar', 'dumbbell', 'trend-badge', 'radar', 'sankey']
    const extractedData = {
      suggestedTitle: String(extracted.suggestedTitle || ''),
      suggestedType: VALID_TYPES.includes(extracted.suggestedType) ? extracted.suggestedType : 'bar',
      dataOptions: Array.isArray(extracted.dataOptions)
        ? extracted.dataOptions.map(d => normalizeDataOption(chartType, d)).filter(Boolean)
        : [],
    }
    // 保留雷达图的 dimensions 字段
    if (chartType === 'radar' && Array.isArray(extracted.dimensions) && extracted.dimensions.length) {
      extractedData.dimensions = extracted.dimensions.map(String)
    }
    // 保留叠柱图/折线图的 seriesNames 字段
    if ((chartType === 'stacked-bar' || chartType === 'line') && Array.isArray(extracted.seriesNames) && extracted.seriesNames.length) {
      extractedData.seriesNames = extracted.seriesNames.map(String)
    }
    return {
      extracted: extractedData,
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: normalize line as multi-series + preserve dimensions/seriesNames

- normalizeDataOption: move line from bar/pie to multi-series branch
- extractForComponent: retain dimensions (radar) and seriesNames (stacked-bar/line)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: 更新前端 — 存储新字段 + toCsv() + 预览改进

**Files:**
- Modify: `src/modules/builder/editor/AiFillSelector.vue`

**Interfaces:**
- Consumes: `dimensions` / `seriesNames` 来自 Service 返回的 `extracted` 对象（Task 2）
- Produces: `toCsv()` 用命名表头；`onGenerateChart` 存储新字段；checkbox 预览行显示维度名/系列名

- [ ] **Step 1: 在 CSV_HEADERS 之后、toCsv 之前，新增顶层字段的 ref**

在 `const SKIP_CHECKBOX = new Set(['sankey'])` 之后插入：

```js
// 雷达图的维度名、叠柱图/折线图的系列名（来自 AI 提取，所有行共享）
const dimensions = ref([])
const seriesNames = ref([])
```

- [ ] **Step 2: 更新 CSV_HEADERS — line 改为动态生成**

将 [AiFillSelector.vue:149](src/modules/builder/editor/AiFillSelector.vue#L149) 的：

```js
  line: ['label', 'value'],
```

替换为：

```js
  line: null,           // 动态：从第一条数据的 values 长度推算
```

- [ ] **Step 3: 更新 toCsv() — 用 seriesNames / dimensions 生成命名表头**

将 `toCsv` 函数中 [line 166-171](src/modules/builder/editor/AiFillSelector.vue#L166-L171) 的：

```js
  } else if (chartType === 'stacked-bar') {
    const n = options[0].values ? options[0].values.length : 2
    headers = ['label', ...Array.from({ length: n }, (_, i) => `系列${i + 1}`)]
  } else if (chartType === 'radar') {
    const n = options[0].values ? options[0].values.length : 5
    headers = ['label', ...Array.from({ length: n }, (_, i) => `维度${i + 1}`)]
  } else {
```

替换为：

```js
  } else if (chartType === 'stacked-bar' || chartType === 'line') {
    const n = options[0].values ? options[0].values.length : 2
    if (seriesNames.value && seriesNames.value.length) {
      headers = ['label', ...seriesNames.value.slice(0, n)]
      // 补齐（AI 可能返回的系列名数量不匹配 values 长度）
      while (headers.length <= n) headers.push(`系列${headers.length}`)
    } else {
      headers = ['label', ...Array.from({ length: n }, (_, i) => `系列${i + 1}`)]
    }
  } else if (chartType === 'radar') {
    const n = options[0].values ? options[0].values.length : 5
    if (dimensions.value && dimensions.value.length) {
      headers = ['label', ...dimensions.value.slice(0, n)]
      while (headers.length <= n) headers.push(`维度${headers.length}`)
    } else {
      headers = ['label', ...Array.from({ length: n }, (_, i) => `维度${i + 1}`)]
    }
  } else {
```

- [ ] **Step 4: 更新 toCsv() — line 加入 values 拼接分支**

将 toCsv 中 row 构建的 if-else 链 [line 178-187](src/modules/builder/editor/AiFillSelector.vue#L178-L187)：

```js
    if (chartType === 'sankey') {
      rows.push(`${esc(o.source)},${esc(o.target)},${esc(o.value)}`)
    } else if (chartType === 'stacked-bar' || chartType === 'radar') {
      rows.push([esc(o.label), ...(o.values || []).map(esc)].join(','))
    } else if (chartType === 'dumbbell') {
```

替换为：

```js
    if (chartType === 'sankey') {
      rows.push(`${esc(o.source)},${esc(o.target)},${esc(o.value)}`)
    } else if (chartType === 'stacked-bar' || chartType === 'radar' || chartType === 'line') {
      rows.push([esc(o.label), ...(o.values || []).map(esc)].join(','))
    } else if (chartType === 'dumbbell') {
```

- [ ] **Step 5: 更新 onGenerateChart — 存储返回的 dimensions / seriesNames**

在 [AiFillSelector.vue:257](src/modules/builder/editor/AiFillSelector.vue#L257) `items.value = ...` 之后插入：

```js
    dimensions.value = ex.dimensions || []
    seriesNames.value = ex.seriesNames || []
```

即：

```js
    suggestedType.value = props.chartType || ex.suggestedType || 'bar'
    items.value = (ex.dataOptions || []).map(d => ({ ...d, _checked: true }))
    dimensions.value = ex.dimensions || []
    seriesNames.value = ex.seriesNames || []
```

- [ ] **Step 6: 更新 watch visible — 重置新 ref**

在 [AiFillSelector.vue:233](src/modules/builder/editor/AiFillSelector.vue#L233) `items.value = []` 之后插入：

```js
  dimensions.value = []
  seriesNames.value = []
```

即：

```js
  items.value = []
  dimensions.value = []
  seriesNames.value = []
  suggestedTitle.value = ''
```

- [ ] **Step 7: 更新 checkbox 预览行 — radar 维度名:值 逐个展示**

将 [AiFillSelector.vue:76](src/modules/builder/editor/AiFillSelector.vue#L76) 的：

```html
              <span class="aif-value">{{ item.value || item.start + ' → ' + item.end || (item.values || []).join(', ') }}</span>
```

替换为：

```html
              <span class="aif-value">
                <template v-if="props.chartType === 'radar' && dimensions.length">
                  <span v-for="(dim, di) in dimensions" :key="di" class="aif-dim-tag">{{ dim }}:{{ (item.values || [])[di] }}</span>
                </template>
                <template v-else-if="(props.chartType === 'stacked-bar' || props.chartType === 'line') && seriesNames.length">
                  <span v-for="(sn, si) in seriesNames" :key="si" class="aif-dim-tag">{{ sn }}:{{ (item.values || [])[si] }}</span>
                </template>
                <template v-else>
                  {{ item.value || item.start + ' → ' + item.end || (item.values || []).join(', ') }}
                </template>
              </span>
```

- [ ] **Step 8: 新增 .aif-dim-tag 样式**

在 `<style scoped>` 中 `.aif-value` 样式之后添加：

```css
.aif-dim-tag {
  display: inline-block;
  padding: 1px 5px; margin-right: 3px;
  border-radius: 4px; background: rgba(44,125,160,0.08);
  font-size: 0.7rem; color: #2c7da0; white-space: nowrap;
}
```

- [ ] **Step 9: Commit**

```bash
git add src/modules/builder/editor/AiFillSelector.vue
git commit -m "feat: named dimensions/seriesNames in CSV headers + improved preview

- Store dimensions (radar) and seriesNames (stacked-bar/line) from AI extract
- toCsv() uses actual names instead of 维度1~N / 系列1~N
- Radar/stacked-bar/line preview shows dim:value tags

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: 更新渲染 — renderMultiLineChart

**Files:**
- Modify: `src/modules/builder/editor/chartRenderer.js:210-258`（保留 renderLineChart）
- Modify: `src/modules/builder/editor/chartRenderer.js:714-717`（renderChartSvg line 分支）

**Interfaces:**
- Consumes: `parseCSVMultiSeries` 解析 CSV → `{ labels, series, totals }`（已存在）
- Produces: `renderMultiLineChart(data, w, h, opts)` 新增导出；`renderChartSvg` line 分支改用多系列解析

- [ ] **Step 1: 在 renderLineChart 之后插入 renderMultiLineChart**

在 [chartRenderer.js:258](src/modules/builder/editor/chartRenderer.js#L258) `renderLineChart` 的 `\`\` 之后空一行，插入：

```js
export function renderMultiLineChart(data, w, h, { title = '' } = {}) {
  const { labels, series, totals } = data
  const nPoints = labels.length
  if (nPoints === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <rect width="${w}" height="${h}" fill="#f8fbfd"/>
      <text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-size="14" fill="#687b8b">无数据</text>
    </svg>`
  }

  // 单系列时复用旧渲染（效果一致）
  if (series.length <= 1) {
    const simpleData = labels.map((label, i) => ({
      label,
      value: series[0] ? series[0].values[i] : 0,
    }))
    return renderLineChart(simpleData, w, h, { title })
  }

  const pad = { top: 44, right: 28, bottom: 54, left: 60 }
  const chartW = w - pad.left - pad.right
  const chartH = h - pad.top - pad.bottom

  // 全局最大值
  const allVals = series.flatMap(s => s.values)
  const maxVal = Math.max(...allVals, 1)

  // Grid + Y axis
  const yTicks = 4
  let grid = ''
  for (let i = 0; i <= yTicks; i++) {
    const val = Math.round((maxVal / yTicks) * i)
    const yy = pad.top + chartH - (i / yTicks) * chartH
    grid += `<text x="${pad.left - 8}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#687b8b">${val}</text>`
    grid += `<line x1="${pad.left}" y1="${yy}" x2="${w - pad.right}" y2="${yy}" stroke="rgba(101,126,152,0.12)" stroke-dasharray="3,3"/>`
  }

  // X labels
  let xLabels = ''
  labels.forEach((label, i) => {
    const px = pad.left + (i / Math.max(nPoints - 1, 1)) * chartW
    xLabels += `<text x="${px}" y="${pad.top + chartH + 18}" text-anchor="middle" font-size="10" fill="#687b8b">${label}</text>`
  })

  // Lines + dots per series
  let linesSvg = ''
  series.forEach((s, si) => {
    const color = COLORS[si % COLORS.length]
    const pts = s.values.map((v, i) => {
      const px = pad.left + (i / Math.max(nPoints - 1, 1)) * chartW
      const py = pad.top + chartH - (v / maxVal) * chartH
      return `${px},${py}`
    }).join(' ')

    linesSvg += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`

    // Dots + value labels
    s.values.forEach((v, i) => {
      const px = pad.left + (i / Math.max(nPoints - 1, 1)) * chartW
      const py = pad.top + chartH - (v / maxVal) * chartH
      linesSvg += `<circle cx="${px}" cy="${py}" r="4" fill="${color}" stroke="#fff" stroke-width="1.5"/>`
      linesSvg += `<text x="${px}" y="${py - 10}" text-anchor="middle" font-size="10" fill="#627586">${v}</text>`
    })
  })

  // Legend — centered below chart
  let legend = ''
  const legendY = h - 10
  const totalLegendW = series.length * 110 - 10
  const legendStartX = w / 2 - totalLegendW / 2
  series.forEach((s, i) => {
    const lx = legendStartX + i * 110
    legend += `<rect x="${lx}" y="${legendY - 8}" width="12" height="3" rx="1.5" fill="${COLORS[i % COLORS.length]}"/>`
    legend += `<text x="${lx + 16}" y="${legendY - 1}" font-size="10" fill="#627586">${s.name}</text>`
  })

  let titleSvg = ''
  if (title) {
    titleSvg = `<text x="${w / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600" fill="#1c2834">${title}</text>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="#fafdfe"/>
    ${titleSvg}
    ${grid}
    ${linesSvg}
    ${xLabels}
    ${legend}
  </svg>`
}
```

- [ ] **Step 2: 更新 renderChartSvg — line 分支使用 parseCSVMultiSeries + renderMultiLineChart**

将 [chartRenderer.js:714-717](src/modules/builder/editor/chartRenderer.js#L714-L717) 的：

```js
    case 'line': {
      const data = parseCSV(props.csvText)
      return data.length ? renderLineChart(data, width, height, opts) : emptySvg
    }
```

替换为：

```js
    case 'line': {
      const data = parseCSVMultiSeries(props.csvText)
      return data.labels.length ? renderMultiLineChart(data, width, height, opts) : emptySvg
    }
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/chartRenderer.js
git commit -m "feat: add multi-line chart renderer with legend

- New renderMultiLineChart with per-series colors + dots + legend
- Single-series fallback to original renderLineChart behavior
- renderChartSvg line branch uses parseCSVMultiSeries

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: 验证

- [ ] **Step 1: 启动服务验证无 import 错误**

```bash
npm start &
sleep 3
curl -s http://localhost:3000/api/health
```

预期：`{"ok":true}`

- [ ] **Step 2: 烟雾测试 extract 端点（radar）**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"chart","chartType":"radar"}'
```

预期：`extracted` 含 `dimensions` 数组；`dataOptions` 每项含 `label` + `values`。

- [ ] **Step 3: 烟雾测试 extract 端点（line）**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"chart","chartType":"line"}'
```

预期：`extracted` 含 `seriesNames` 数组；`dataOptions` 每项含 `label` + `values`（而非 `value`）。

- [ ] **Step 4: 浏览器验证完整交互**

1. 上传含多维对比数据的材料（如各村指标评估）到某个档案
2. 编辑台放置雷达图 → AI 填充 → 描述意图 → 生成
3. 确认：checkbox 预览行显示 `产业兴旺:80 生态宜居:65 ...` 而非 `80, 65, 72, 88, 70`
4. 确认：填入后 CSV 表头为命名维度（如 `label,产业兴旺,生态宜居,...`）
5. 对叠柱图重复 → 确认预览含系列名标签、CSV 表头为命名系列
6. 对折线图重复 → 确认支持多系列提取、CSV 为多列格式、渲染显示多条彩色折线 + 图例

- [ ] **Step 5: 向后兼容验证**

1. 编辑台放置折线图 → 手动填入旧格式 CSV `label,value\n2020,100\n2021,150`
2. 确认：仍能正确渲染单线（向后兼容）

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: verification of chart AI fill optimization

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
