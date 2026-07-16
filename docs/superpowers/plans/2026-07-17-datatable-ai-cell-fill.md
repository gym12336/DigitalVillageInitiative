# 数据表 AI 智能单元格填充 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为数据表组件接入 AI 填充——用户建好列名和行标识后，AI 从档案材料中搜索对应数据填入空白单元格。

**Architecture:** 属性面板按钮 → aiDataPipeline → builderAi 路由 → builderAiService → DeepSeek API → 直接写回 rows。无弹窗、无 CSV、无选择器。

**Tech Stack:** Node.js/Express + Vue 3 (Composition API) + DeepSeek API

## Global Constraints

- 所有 AI 调用保持 `source: 'ai'|'empty'|'error'` 三级兜底，不抛异常
- chart / text 的 AI 填充流程不变
- aiPolish 流程不变
- 缓存策略不变
- 第一列为空的行被跳过，不参与匹配
- 搜不到的单元格保留空字符串
- 用户已手动填入的非第一列单元格不被覆盖（前端 `||` 兜底）

---

### Task 1: 更新 Prompt — 新增 datatable 提取指引

**Files:**
- Modify: `server/services/prompts/builderAiPrompt.js`

**Interfaces:**
- Produces: 新的 `DATATABLE_EXTRACT_SYSTEM` 常量；新的 `buildExtractDatatableUserPrompt(columns, rows, materials)` 函数

- [ ] **Step 1: 在 EXTRACT_SYSTEM 末尾的「text」段之后插入 datatable 提取段**

在 [builderAiPrompt.js:104](server/services/prompts/builderAiPrompt.js#L104) 的 `### text（文本）` 段之后（`## 规则` 之前）插入：

```js

### datatable（数据表）
用户已经手动定义了列名和每行第一列的标识值。你需要根据这些信息，从材料中查找对应数据并填入每行的空白单元格。

输入格式：
- columns: ["列名1", "列名2", ...]
- rows: [["行标识", "已有值或空", ...], ...]

任务：
1. 用每行第一列的值作为匹配键，在材料中搜索对应的数据
2. 按列名语义匹配：理解每一列需要什么类型的数据（如"产量"→找产量数字，"收入"→找收入金额）
3. 找到的数据填入对应行对应列的单元格
4. 找不到的保留空字符串 ""
5. 第一列为空的行不处理，返回原样

只在材料中搜索实际存在的数据，不要编造。

输出格式：
{
  "extracted": {
    "rows": [
      ["行标识", "列2的值", "列3的值", ...],
      ...
    ]
  }
}

行数和顺序必须与输入完全一致。`;
```

- [ ] **Step 2: 在 EXTRACT_SYSTEM 的 `## 规则` 段追加 datatable 规则**

在 `- 如果材料中没有对应类型的数据，返回空数组` 之后追加：

```js
- 对于 datatable：必须先理解列名语义再按行标识匹配，搜不到的数据填空串
```

- [ ] **Step 3: 在 buildExtractUserPrompt 之后新增 buildExtractDatatableUserPrompt**

在 `buildExtractUserPrompt` 函数之后（文件末尾）插入：

```js
/**
 * @param {string[]} columns - 列名数组
 * @param {string[][]} rows - 已有数据行
 * @param {Array<{name:string, rawText:string}>} materials
 */
export function buildExtractDatatableUserPrompt(columns, rows, materials) {
  const materialTexts = materials
    .filter(m => m.rawText || m.text)
    .map(m => `### 文件：${m.name}\n${(m.rawText || m.text || '').slice(0, 6000)}`)
    .join('\n\n');

  const header = `组件类型：datatable\n列名：${columns.join(', ')}`;

  const activeRows = rows.filter(r => {
    const key = (r[0] || '').trim()
    return key.length > 0
  })

  if (!activeRows.length) {
    return `${header}\n当前数据：所有行第一列均为空，无需填充\n\n材料内容：\n\n${materialTexts}`;
  }

  const rowsText = activeRows.map(r =>
    `[${r.map(c => `"${c || ''}"`).join(', ')}]`
  ).join('\n');

  return `${header}\n当前数据（第一列为行标识，其余列为待填充或已有值）：\n${rowsText}\n\n材料内容：\n\n${materialTexts}`;
}
```

- [ ] **Step 4: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: add datatable extract prompt — column-aware cell fill from materials

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: 更新 Service — extractForComponent 支持 datatable

**Files:**
- Modify: `server/services/builderAiService.js`

**Interfaces:**
- Consumes: `DATATABLE_EXTRACT_SYSTEM` + `buildExtractDatatableUserPrompt`（Task 1）
- Produces: `extractForComponent` 接受 `componentType: 'datatable'`，返回 `{ extracted: { rows } }`

- [ ] **Step 1: 更新 import — 引入新的 prompt 函数**

将 [builderAiService.js:6-10](server/services/builderAiService.js#L6-L10) 的 import 更新：

```js
import {
  INDEX_SYSTEM, buildIndexUserPrompt,
  EXTRACT_SYSTEM, buildExtractUserPrompt,
  GENERATE_TEXT_SYSTEM, buildGenerateTextUserPrompt,
  buildExtractDatatableUserPrompt,
} from './prompts/builderAiPrompt.js'
```

- [ ] **Step 2: 更新 extractForComponent 的 componentType 白名单**

将 [builderAiService.js:125](server/services/builderAiService.js#L125) 的：

```js
  if (!['chart', 'text'].includes(componentType)) return emptyExtract('empty')
```

替换为：

```js
  if (!['chart', 'text', 'datatable'].includes(componentType)) return emptyExtract('empty')
```

- [ ] **Step 3: 在 extractForComponent 中新增 datatable 处理分支**

在 `const chatImpl = opts.chatImpl || chatJSON` 之后、`const chartType = opts.chartType || 'bar'` 之前，即 [builderAiService.js:135-136](server/services/builderAiService.js#L135-L136) 之间插入 datatable 的处理逻辑。

具体：将 `let raw` 到 return 之前的整个 try-catch 块，用 componentType 条件分支包装。在现有 `chatImpl` 调用之前，对 datatable 使用不同的 system/user prompt：

在 `const intent = opts.intent || ''` 之后插入：

```js
  // datatable 使用独立的 prompt 和提取逻辑
  if (componentType === 'datatable') {
    const columns = Array.isArray(opts.columns) ? opts.columns.map(String) : []
    const rows = Array.isArray(opts.rows) ? opts.rows.map(r => Array.isArray(r) ? r.map(String) : []) : []
    if (!columns.length || !rows.length) return emptyExtract('empty')

    let raw
    try {
      await bucket().acquire()
      raw = await chatImpl({
        system: EXTRACT_SYSTEM,
        user: buildExtractDatatableUserPrompt(columns, rows, withText),
        maxTokens: EXTRACT_MAX_TOKENS,
      })
    } catch (e) {
      console.warn('[builderAi] 数据表提取失败：', e?.message || e)
      return emptyExtract('error')
    }

    if (!raw || typeof raw !== 'object' || !raw.extracted) return emptyExtract('error')

    const extracted = raw.extracted
    // 合并 AI 返回的行：保留用户第一列原值，单元格优先用 AI 结果
    const mergedRows = rows.map((origRow, i) => {
      const aiRow = (Array.isArray(extracted.rows) && extracted.rows[i]) ? extracted.rows[i] : []
      return origRow.map((cell, ci) => {
        if (ci === 0) return origRow[0]  // 第一列永远保留用户原值
        const aiVal = (aiRow[ci] !== undefined && aiRow[ci] !== null) ? String(aiRow[ci]).trim() : ''
        return aiVal || cell  // AI 有值用 AI，没值保留原值
      })
    })

    return {
      extracted: { rows: mergedRows },
      _meta: { extractedAt: new Date().toISOString(), model: 'deepseek-chat', sourcesUsed: withText.length },
      source: 'ai',
    }
  }
```

- [ ] **Step 4: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: datatable cell fill — column-aware extraction from materials

- extractForComponent accepts componentType: 'datatable'
- Sends columns + rows with first-column keys to AI
- Merges AI-filled cells into original rows, preserving user values

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: 更新路由 — extract 端点传递 datatable 参数

**Files:**
- Modify: `server/routes/builderAi.js`

**Interfaces:**
- Consumes: `extractForComponent` 的新签名（Task 2）
- Produces: `/api/builder-ai/extract` 接受 `componentType: 'datatable'` + `columns` + `rows`

- [ ] **Step 1: 更新 extract 路由 — 传递 columns / rows**

将 [builderAi.js:36-39](server/routes/builderAi.js#L36-L39) 的：

```js
      const result = await extractForComponent(String(componentType), materials, {
        chartType: chartType || undefined,
        intent: intent || undefined,
      })
```

替换为：

```js
      const result = await extractForComponent(String(componentType), materials, {
        chartType: chartType || undefined,
        intent: intent || undefined,
        columns: req.body.columns || undefined,
        rows: req.body.rows || undefined,
      })

- [ ] **Step 2: Commit**

```bash
git add server/routes/builderAi.js
git commit -m "feat: pass datatable columns/rows through extract route

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: 更新前端管道 + 属性面板

**Files:**
- Modify: `src/modules/builder/services/aiDataPipeline.js`
- Modify: `src/modules/builder/editor/PropertyPanel.vue`

**Interfaces:**
- Consumes: Service 返回 `{ extracted: { rows } }`（Task 2）
- Produces: 属性面板 AI 填充按钮可见 + `onAiFill` 直接写回 rows

- [ ] **Step 1: 更新 aiDataPipeline — extractForComponent 支持 datatable**

在 `aiDataPipeline.js` 的 `extractForComponent` 函数中：

1. 类型注释从 `'chart'|'text'` 扩展为 `'chart'|'text'|'datatable'`
2. 请求 body 条件添加 `columns` 和 `rows`：

在请求 body 构建处（`componentType === 'chart'` 的条件附近），添加：

```js
  if (componentType === 'datatable') {
    body.columns = opts.columns
    body.rows = opts.rows
  }
```

- [ ] **Step 2: 更新 PropertyPanel — AI 填充按钮对 datatable 可见**

将 [PropertyPanel.vue](src/modules/builder/editor/PropertyPanel.vue) 中 AI 填充按钮的可见性条件：

```html
v-if="['chart', 'text'].includes(comp.type)"
```

替换为：

```html
v-if="['chart', 'text', 'datatable'].includes(comp.type)"
```

注：PropertyPanel 中可能存在多处重复（root 组件 + child 组件编辑区），全部替换。

- [ ] **Step 3: 更新 PropertyPanel — onAiFillApply 支持 datatable 直接写入**

找到 `onAiFillApply` 函数中处理 chart / text 的分支逻辑（约第 1541 行），在合适位置添加 datatable 分支：

在 emit 之前或函数体的条件判断中，添加：

```js
  } else if (comp.type === 'datatable') {
    // 直接写回 AI 填充的 rows
    comp.props.rows = data.rows
```

注：`data` 来自 AI 填充面板的 apply 事件。由于 datatable 不走弹窗选择器，`onAiFillApply` 的调用方式可能需要调整——当前 `AiFillSelector` 只处理 chart/text，datatable 不经过它。

- [ ] **Step 4: 处理 datatable 不走 AiFillSelector 的问题**

当前 `onAiFill` 打开 `AiFillSelector` 弹窗，但 datatable 不需要弹窗——直接调管道、loading 后写回。

在 PropertyPanel 中针对 datatable 的 AI 填充逻辑：

```js
async function onAiFillDatatable(comp) {
  if (aiFilling.value) return
  aiFilling.value = true
  try {
    const result = await extractForComponent(
      dossierId.value, 'datatable',
      { columns: comp.props.columns, rows: comp.props.rows }
    )
    if (result.source === 'ai' && result.extracted && Array.isArray(result.extracted.rows)) {
      // 合并：保留用户非空值，AI 值只填空白单元格
      result.extracted.rows.forEach((aiRow, i) => {
        if (i >= comp.props.rows.length) return
        aiRow.forEach((cell, ci) => {
          if (ci === 0) return  // 不覆盖第一列
          const current = (comp.props.rows[i][ci] || '').trim()
          if (!current && cell && String(cell).trim()) {
            comp.props.rows[i][ci] = String(cell).trim()
          }
        })
      })
    }
  } catch (e) {
    console.warn('[datatable AI fill]', e?.message || e)
  } finally {
    aiFilling.value = false
  }
}
```

注：此处 `aiFilling` 需要是 PropertyPanel 中的响应式状态，如果不存在则新增 `const aiFilling = ref(false)`。

- [ ] **Step 5: 模板中 datatable 的 AI 填充按钮绑定 onAiFillDatatable**

在 datatable 属性编辑区（标题字段附近），添加：

```html
<button v-if="comp.type === 'datatable'" class="pp-ai-fill-btn" :disabled="aiFilling" @click="onAiFillDatatable(comp)">
  {{ aiFilling ? '⏳ 填充中...' : '✨ AI 填充' }}
</button>
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/services/aiDataPipeline.js src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: datatable AI cell fill — direct write from material search

- aiDataPipeline supports datatable componentType
- PropertyPanel shows AI fill button for datatable
- Direct write to rows without selector popup
- Preserves user-filled cells, only fills blanks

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

- [ ] **Step 2: 烟雾测试 datatable extract 端点**

```bash
curl -s -X POST http://localhost:3000/api/builder-ai/extract \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dossierId":"<id>","componentType":"datatable","columns":["村名","茶叶产量","旅游收入"],"rows":[["王家村","",""],["李家村","",""]]}'
```

预期：`extracted.rows` 返回相应数据，第一列值不变。

- [ ] **Step 3: 浏览器验证完整交互**

1. 上传含各村数据的材料到某个档案
2. 编辑台放置数据表 → 属性面板建列（村名、茶叶产量、旅游收入）
3. 填入第一列标识（王家村、李家村）
4. 点击「AI 填充」按钮
5. 确认：其余列被 AI 从材料中搜到的数据填入
6. 确认：用户已手动填的非第一列内容不被覆盖

- [ ] **Step 4: 边界验证**

1. 第一列为空的行 → 确认跳过不做任何填充
2. 材料中没有匹配数据的行 → 确认保留空字符串
3. 空表格（无列或无行）→ 确认不报错，返回 empty

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: verification of datatable AI cell fill

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
