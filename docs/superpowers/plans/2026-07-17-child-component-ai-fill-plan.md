# 复杂组件子组件 AI 填充 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 layout-box / flow-box / timeline / map-3d / document 的子组件编辑视图支持 AI 填充功能

**Architecture:** 在 PropertyPanel.vue 中新增三个计算属性（aiFillComponentType / aiFillChartType / aiFillTarget），让现有的 AiFillSelector 弹窗和 onAiFillApply / onAiFillDatatable 处理函数感知编辑上下文（View A 顶层组件 vs View B 子组件）。在 5 个子编辑 View B 模板的标题行添加 AI 填充按钮，在 datatable 子编辑区域添加独立的 datatable AI 填充按钮。

**Tech Stack:** Vue 3 Composition API (computed, ref)，无需新增依赖

## Global Constraints

- 仅修改 `src/modules/builder/editor/PropertyPanel.vue`，不改动其他文件
- 顶层组件的 AI 填充行为不受影响
- 子组件无 AI 支持（image / agri-sensor）时按钮不出现
- AI 填充写入进 undo 栈（调用 pushHistory）
- 所有现有测试继续通过

---

## File Structure

| 文件 | 职责 | 改动类型 |
|------|------|---------|
| `src/modules/builder/editor/PropertyPanel.vue` | 属性面板：AI 填充按钮、弹窗绑定、数据回写 | 修改 ~8 处 |

---

### Task 1: 新增上下文感知的计算属性

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue` (script setup 区域，`editingChild` 计算属性之后)

**Interfaces:**
- Produces:
  - `aiFillComponentType: ComputedRef<string>` — 当前编辑中组件的类型（子组件优先）
  - `aiFillChartType: ComputedRef<string>` — 当前编辑中组件的图表子类型
  - `aiFillTarget: ComputedRef<object|null>` — AI 填充数据应写入的目标组件对象

- [ ] **Step 1: 在 editingChild 计算属性之后添加三个新计算属性**

在 `editingChild` computed（约 L1327）之后、`availableLayouts` computed 之前，插入：

```js
// AI fill context-aware computed properties
// Resolve to the child being edited (View B) or fall back to the top-level component (View A)
const aiFillComponentType = computed(() => {
  const child = editingChild.value
  if (child) return child.type
  return comp.value?.type || ''
})

const aiFillChartType = computed(() => {
  const child = editingChild.value
  if (child && child.type === 'chart') return child.props?.chartType || 'bar'
  return comp.value?.props?.chartType || 'bar'
})

const aiFillTarget = computed(() => {
  return editingChild.value || comp.value
})
```

- [ ] **Step 2: 确认文件语法正确**

Run: `npx eslint src/modules/builder/editor/PropertyPanel.vue --quiet 2>&1 || true`
Expected: No new errors introduced.

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: add AI fill context-aware computed properties for child component editing"
```

---

### Task 2: 将现有 AI 填充基础设施改为上下文感知

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue` (三处：header 按钮 v-if、AiFillSelector 绑定、onAiFillApply)

**Interfaces:**
- Consumes: `aiFillComponentType`, `aiFillChartType`, `aiFillTarget` (from Task 1)
- Modifies: header AI 按钮的 v-if 条件、AiFillSelector 的 props 绑定、onAiFillApply 的写入目标

- [ ] **Step 1: 修改 header AI 填充按钮的 v-if**

找到 L33-38：
```html
            <button
              v-if="['chart', 'text', 'timeline', 'map-3d'].includes(comp.type)"
              class="pp-ai-btn"
              @click="showAiFill = true"
              :title="comp.type === 'map-3d' ? 'AI 从档案材料中搜索地点事件' : 'AI 从档案材料中提取数据填充'"
            >{{ comp.type === 'map-3d' ? '🔍 AI 搜索' : '✨ AI 填充' }}</button>
```

替换为（仅在 View A 时显示 header 按钮）：
```html
            <button
              v-if="!editingChild && ['chart', 'text', 'timeline', 'map-3d'].includes(comp.type)"
              class="pp-ai-btn"
              @click="showAiFill = true"
              :title="comp.type === 'map-3d' ? 'AI 从档案材料中搜索地点事件' : 'AI 从档案材料中提取数据填充'"
            >{{ comp.type === 'map-3d' ? '🔍 AI 搜索' : '✨ AI 填充' }}</button>
```

- [ ] **Step 2: 修改 AiFillSelector 的 props 绑定**

找到 L1192-1200：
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

替换为（使用计算属性）：
```html
    <AiFillSelector
      :dossier-id="dossierId"
      :component-type="aiFillComponentType"
      :chart-type="aiFillChartType"
      :materials="materials"
      :visible="showAiFill"
      @close="showAiFill = false"
      @apply="onAiFillApply"
    />
```

- [ ] **Step 3: 修改 onAiFillApply 的写入目标**

找到 L1563-1583 的 `onAiFillApply` 函数，将所有 `comp.value` 替换为 `aiFillTarget.value`：

```js
function onAiFillApply(data) {
  const target = aiFillTarget.value
  if (!target) return

  if (target.type === 'chart') {
    target.props.title = data.title || target.props.title
    target.props.chartType = data.chartType || target.props.chartType
    target.props.csvText = data.csvText || target.props.csvText
  } else if (target.type === 'text') {
    target.props.text = data.text || target.props.text
  } else if (target.type === 'timeline') {
    if (Array.isArray(data.events) && data.events.length) {
      if (!Array.isArray(target.props.events)) {
        target.props.events = []
      }
      const sanitized = data.events.map(ev => ({ ...ev, child: null, popupWidth: ev.popupWidth || 280, popupHeight: ev.popupHeight || 200 }))
      target.props.events.push(...sanitized)
    }
  }
  pushHistory()
  showAiFill.value = false
}
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: make AI fill infrastructure context-aware for child components"
```

---

### Task 3: 在 5 个子编辑 View B 模板中添加 AI 填充按钮

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue` (5 个 View B 模板的标题行 + 5 个 datatable 子编辑区域)

**Interfaces:**
- Consumes: `editingChild`, `showAiFill`, `aiFilling`, `onAiFillDatatable` (已有)

**说明：** 图表/文本/时间轴子组件使用标题行的「✨ AI 填充」按钮（走 AiFillSelector 弹窗）；datatable 子组件使用独立的「✨ AI 填充」按钮（走 onAiFillDatatable 直接填充）。

- [ ] **Step 1: layout-box View B — 在子编辑标题行添加按钮**

L515-516，将 `<h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }} - 槽位 {{ comp._selectedChildIndex + 1 }}</h4>` 替换为：

```html
            <h4 class="pp-subtitle">
              {{ childTypeLabel(editingChild) }} - 槽位 {{ comp._selectedChildIndex + 1 }}
              <button
                v-if="['chart', 'text', 'timeline'].includes(editingChild.type)"
                class="pp-ai-btn"
                @click="showAiFill = true"
              >✨ AI 填充</button>
            </h4>
```

- [ ] **Step 2: flow-box View B — 在子编辑标题行添加按钮**

L653-654，将 `<h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }} - 第 {{ comp._selectedChildIndex + 1 }} 项</h4>` 替换为：

```html
            <h4 class="pp-subtitle">
              {{ childTypeLabel(editingChild) }} - 第 {{ comp._selectedChildIndex + 1 }} 项
              <button
                v-if="['chart', 'text', 'timeline'].includes(editingChild.type)"
                class="pp-ai-btn"
                @click="showAiFill = true"
              >✨ AI 填充</button>
            </h4>
```

- [ ] **Step 3: timeline View B — 在子编辑标题行添加按钮**

L284-285，将 `<h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }} - 事件 {{ comp._selectedChildIndex + 1 }}</h4>` 替换为：

```html
            <h4 class="pp-subtitle">
              {{ childTypeLabel(editingChild) }} - 事件 {{ comp._selectedChildIndex + 1 }}
              <button
                v-if="['chart', 'text', 'timeline'].includes(editingChild.type)"
                class="pp-ai-btn"
                @click="showAiFill = true"
              >✨ AI 填充</button>
            </h4>
```

- [ ] **Step 4: map-3d View B — 在子编辑标题行添加按钮**

L870-871，将 `<h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }} - 标记 {{ comp._selectedChildIndex + 1 }}</h4>` 替换为：

```html
            <h4 class="pp-subtitle">
              {{ childTypeLabel(editingChild) }} - 标记 {{ comp._selectedChildIndex + 1 }}
              <button
                v-if="['chart', 'text', 'timeline'].includes(editingChild.type)"
                class="pp-ai-btn"
                @click="showAiFill = true"
              >✨ AI 填充</button>
            </h4>
```

- [ ] **Step 5: document View B — 在子编辑标题行添加按钮**

L1066-1067，将 `<h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }}</h4>` 替换为：

```html
            <h4 class="pp-subtitle">
              {{ childTypeLabel(editingChild) }}
              <button
                v-if="['chart', 'text', 'timeline'].includes(editingChild.type)"
                class="pp-ai-btn"
                @click="showAiFill = true"
              >✨ AI 填充</button>
            </h4>
```

- [ ] **Step 6: 在 5 个容器的 datatable 子编辑区域各添加 AI 填充按钮**

每个容器 View B 中的 `<div v-if="editingChild.type === 'datatable'">` 区域内，在标题 `<input>` 之后、`<h4>列定义</h4>` 之前，插入：

```html
              <button
                class="pp-ai-fill-btn"
                :disabled="aiFilling"
                @click="onAiFillDatatable(editingChild)"
              >{{ aiFilling ? '⏳ 填充中...' : '✨ AI 填充' }}</button>
```

涉及的 5 个位置（通过搜索 `<div v-if="editingChild.type === 'datatable'">` 定位）：
- layout-box View B datatable 区域
- flow-box View B datatable 区域
- timeline View B datatable 区域（在标题 `<input>` 之后，约 L393 之后）
- map-3d View B datatable 区域（在标题 `<input>` 之后，约 L979 之后）
- document View B datatable 区域（在标题 `<input>` 之后，约 L1164 之后）

以 timeline 为例，改后效果：
```html
            <!-- Child datatable props -->
            <div v-if="editingChild.type === 'datatable'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" />
              </div>
              <button
                class="pp-ai-fill-btn"
                :disabled="aiFilling"
                @click="onAiFillDatatable(editingChild)"
              >{{ aiFilling ? '⏳ 填充中...' : '✨ AI 填充' }}</button>
              <h4 class="pp-subtitle">
                列定义
```

- [ ] **Step 7: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: add AI fill buttons in child editor views for container components"
```

---

### Task 4: 验证与收尾

**Files:**
- Verify: `src/modules/builder/editor/PropertyPanel.vue` (完整文件检查)

- [ ] **Step 1: ESLint 检查**

```bash
npx eslint src/modules/builder/editor/PropertyPanel.vue --quiet 2>&1 || true
```
Expected: No new errors beyond pre-existing.

- [ ] **Step 2: 运行测试套件**

```bash
npm test 2>&1
```
Expected: 全绿，无回归。

- [ ] **Step 3: 手动验证清单**

在浏览器中逐项验证：

1. **layout-box 子 chart**：创建 layout-box → 槽位选 chart → 点编辑 → 标题行出现「✨ AI 填充」→ 点击弹窗 → 勾选填入 → 子 chart CSV 数据更新 → Ctrl+Z 可撤销
2. **flow-box 子 text**：创建 flow-box → 添加 text 子组件 → 点编辑 → 标题行出现「✨ AI 填充」→ 输入意图 → 生成 → 选方案填入 → 文本更新
3. **timeline 子 timeline**：创建 timeline → 事件关联子 timeline → 点编辑 → AI 填充子 timeline 的事件
4. **map-3d 子 chart**：创建 map-3d → 标记关联 chart → 点编辑 → AI 填充子 chart
5. **document 子 text**：创建 document → 关联 text 子组件 → 点编辑 → AI 填充
6. **顶层组件不受影响**：选中顶层 chart → AI 填充仍然正常工作
7. **子 image / agri-sensor**：编辑时不出现 AI 填充按钮
8. **datatable 子组件**：编辑 datatable 子组件 → 出现独立的「✨ AI 填充」按钮 → 点击填充数据单元格

- [ ] **Step 4: 修复发现的问题（如有）并最终提交**

```bash
git add -A
git commit -m "chore: final verification and fixes for child component AI fill"
```
