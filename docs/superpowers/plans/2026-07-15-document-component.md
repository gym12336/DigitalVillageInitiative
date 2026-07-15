# 资料组件（document）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new `document` component type — a single-slot container that associates with a file from practice dossier materials, with a title-bar button that opens the file in a new tab in preview mode.

**Architecture:** Follow the existing `layout-box` pattern (single-slot variant) — factory function in `componentFactory.js`, rendering in `EditorCanvas.vue` via innerHTML, property editing in `PropertyPanel.vue` with container/child two-level editing, preview in `PreviewComponent.vue` with a title bar + file button + slot, and a new `DocumentFilePicker.vue` dropdown to select files of all kinds from dossier materials.

**Tech Stack:** Vue 3 (Composition API), vanilla JS innerHTML rendering (no Vue components for canvas elements)

## Global Constraints

- Component type string: `'document'`
- Default size: 800×500 (same as layout-box)
- Single child stored in `props.child` (null or object `{ type, props }`)
- File data stored in `props.fileUrl`, `props.fileName`, `props.fileKind`
- Title bar shows file icon + fileName/title, with 📂 button only when fileUrl is set
- Category: new "资料" category with single item "资料卡"
- Allowed child types: `text`, `image`, `chart`, `agri-sensor`, `datatable` (no containers/map/timeline/document)
- Preview: clicking title bar button calls `window.open(fileUrl, '_blank')`

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/modules/builder/editor/componentFactory.js` | Modify | Add `createDocumentComponent()` and register in `createComponent()` |
| `src/modules/builder/editor/DocumentFilePicker.vue` | Create | Dropdown to pick any file from dossier materials (all kinds) |
| `src/modules/builder/editor/ComponentLibrary.vue` | Modify | Add "资料" category with "资料卡" item |
| `src/modules/builder/display/DisplayComponentLibrary.vue` | Modify | Same — add "资料" category with "资料卡" item |
| `src/modules/builder/editor/PropertyPanel.vue` | Modify | Add document property editor (title, file picker, child config) |
| `src/modules/builder/editor/EditorCanvas.vue` | Modify | Add `renderDocumentMarkup()`, toolbar button, drop-into-slot |
| `src/modules/builder/editor/preview/PreviewComponent.vue` | Modify | Add document preview with title bar + file button + slot |
| `src/__tests__/builder-componentFactory.test.js` | Modify | Add test for `createDocumentComponent` and `createComponent('document')` |

---

### Task 1: Add document component factory function and tests

**Files:**
- Modify: `src/modules/builder/editor/componentFactory.js`
- Modify: `src/__tests__/builder-componentFactory.test.js`

**Interfaces:**
- Produces: `createDocumentComponent(x, y)` — returns `{ type: 'document', x, y, width: 800, height: 500, props: { title: '', fileUrl: '', fileName: '', fileKind: '', child: null } }`
- Produces: `createComponent('document', x, y)` now works (register in switch)

- [ ] **Step 1: Add `createDocumentComponent` factory**

In `src/modules/builder/editor/componentFactory.js`, add after `createMap3DComponent` (before `createEmptyChildComponent`):

```js
export function createDocumentComponent(x, y) {
  return {
    type: 'document',
    x, y,
    width: 800,
    height: 500,
    props: {
      title: '',
      fileUrl: '',
      fileName: '',
      fileKind: '',
      child: null,
    },
  }
}
```

- [ ] **Step 2: Register in `createComponent` switch**

In `src/modules/builder/editor/componentFactory.js`, add case before `default`:

```js
    case 'document':  return createDocumentComponent(x, y)
```

- [ ] **Step 3: Add tests**

In `src/__tests__/builder-componentFactory.test.js`, first update the import statement to include `createDocumentComponent`:

```js
import {
  createComponent,
  createTextComponent,
  createImageComponent,
  createChartComponent,
  createTimelineComponent,
  createDatatableComponent,
  createSensorComponent,
  createLayoutBoxComponent,
  createFlowBoxComponent,
  createMap3DComponent,
  createDocumentComponent,
  defaultCsvFor,
  createEmptyChildComponent,
} from '../modules/builder/editor/componentFactory.js'
```

Then add this test block before the `createEmptyChildComponent` describe:

```js
  describe('createDocumentComponent', () => {
    it('returns a document component with defaults', () => {
      const c = createDocumentComponent(100, 200)
      expect(c.type).toBe('document')
      expect(c.x).toBe(100)
      expect(c.y).toBe(200)
      expect(c.width).toBe(800)
      expect(c.height).toBe(500)
      expect(c.props.title).toBe('')
      expect(c.props.fileUrl).toBe('')
      expect(c.props.fileName).toBe('')
      expect(c.props.fileKind).toBe('')
      expect(c.props.child).toBeNull()
    })
  })
```

And add to the `createComponent` dispatch test:

In the `'dispatches to correct factory by type'` test, add:

```js
      expect(createComponent('document', 10, 20).type).toBe('document')
```

- [ ] **Step 4: Run tests to verify**

```bash
npx vitest run src/__tests__/builder-componentFactory.test.js
```

Expected: All tests PASS, including the new document tests.

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/componentFactory.js src/__tests__/builder-componentFactory.test.js
git commit -m "feat: add createDocumentComponent factory and tests

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Create DocumentFilePicker.vue

**Files:**
- Create: `src/modules/builder/editor/DocumentFilePicker.vue`

**Interfaces:**
- Props: `dossierId: String (required)`, `modelValue: String (default '')`
- Emits: `update:modelValue`, `select` — select emits `{ url, name, kind }`
- Consumes: `apiGetDossier` from `../../practice/mine/api.js` — fetches dossier with `collected.materials[]`

- [ ] **Step 1: Create DocumentFilePicker.vue**

Write `src/modules/builder/editor/DocumentFilePicker.vue`:

```vue
<!-- src/modules/builder/editor/DocumentFilePicker.vue -->
<template>
  <div class="dfp-root" ref="rootRef">
    <button class="dfp-trigger" type="button" @click="toggle">
      📁 从实践选取文件
    </button>

    <div v-if="open" class="dfp-dropdown">
      <div class="dfp-header">
        <span class="dfp-header-title">📁 选择文件</span>
        <button class="dfp-close" type="button" @click="open = false">✕</button>
      </div>

      <div v-if="loading" class="dfp-status">
        <span class="dfp-spinner"></span> 加载中...
      </div>

      <div v-else-if="error" class="dfp-status dfp-status--error">
        <span>加载失败</span>
        <button class="dfp-retry" type="button" @click="fetchFiles">重试</button>
      </div>

      <div v-else-if="files.length === 0" class="dfp-status">
        <div class="dfp-empty-icon">📂</div>
        <div>当前档案暂无文件</div>
      </div>

      <div v-else class="dfp-list">
        <div
          v-for="f in files"
          :key="f.url"
          class="dfp-item"
          :class="{ 'dfp-item--selected': modelValue === f.url }"
          @click="select(f)"
        >
          <span class="dfp-item-icon">{{ kindIcon(f.kind) }}</span>
          <span class="dfp-item-name">{{ f.name }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onBeforeUnmount } from 'vue'
import { apiGetDossier } from '../../practice/mine/api.js'

const props = defineProps({
  dossierId: { type: String, required: true },
  modelValue: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue', 'select'])

const KIND_ICON = {
  image: '🖼',
  av: '🎬',
  doc: '📄',
  table: '📊',
  other: '📎',
}

function kindIcon(kind) {
  return KIND_ICON[kind] || '📎'
}

const rootRef = ref(null)
const open = ref(false)
const loading = ref(false)
const error = ref(false)
const files = ref([])

async function fetchFiles() {
  if (!props.dossierId) {
    files.value = []
    return
  }
  loading.value = true
  error.value = false
  files.value = []
  try {
    const dossier = await apiGetDossier(props.dossierId)
    const materials = dossier?.collected?.materials || []
    files.value = materials
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function toggle() {
  open.value = !open.value
  if (open.value) fetchFiles()
}

function select(f) {
  emit('update:modelValue', f.url)
  emit('select', { url: f.url, name: f.name, kind: f.kind })
  open.value = false
}

function onDocClick(e) {
  if (rootRef.value && !rootRef.value.contains(e.target)) {
    open.value = false
  }
}

watch(open, (val) => {
  if (val) {
    document.addEventListener('click', onDocClick, true)
  } else {
    document.removeEventListener('click', onDocClick, true)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick, true)
})
</script>

<style scoped>
.dfp-root {
  position: relative;
}

.dfp-trigger {
  width: 100%;
  padding: 0.45rem 0.6rem;
  border: 1px dashed var(--color-border);
  border-radius: 12px;
  background: rgba(44,125,160,0.03);
  color: #2c7da0;
  font-size: 0.82rem;
  cursor: pointer;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}
.dfp-trigger:hover {
  border-color: #2c7da0;
  background: rgba(44,125,160,0.08);
}

.dfp-dropdown {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  margin-top: 4px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 14px;
  box-shadow: 0 8px 28px rgba(0,0,0,0.12);
  z-index: 100;
  padding: 0.75rem;
  max-height: 300px;
  overflow-y: auto;
}

.dfp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.5rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--color-border-light);
}
.dfp-header-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text);
}
.dfp-close {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 0.85rem;
  color: var(--color-text-light);
  padding: 0.15rem 0.3rem;
  border-radius: 6px;
  line-height: 1;
  transition: all var(--transition-fast);
}
.dfp-close:hover {
  color: #c0392b;
  background: rgba(192,57,43,0.06);
}

.dfp-status {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 0.5rem;
  font-size: 0.8rem;
  color: var(--color-text-light);
  gap: 0.4rem;
}
.dfp-status--error {
  color: #c0392b;
}
.dfp-retry {
  margin-top: 0.3rem;
  padding: 0.25rem 0.75rem;
  border: 1px solid #c0392b;
  border-radius: 8px;
  background: transparent;
  color: #c0392b;
  font-size: 0.76rem;
  cursor: pointer;
  transition: all var(--transition-fast);
}
.dfp-retry:hover {
  background: #c0392b;
  color: #fff;
}
.dfp-empty-icon {
  font-size: 2rem;
  opacity: 0.5;
}
.dfp-spinner {
  display: inline-block;
  width: 18px;
  height: 18px;
  border: 2px solid var(--color-border);
  border-top-color: #2c7da0;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

.dfp-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dfp-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  border-radius: 10px;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}
.dfp-item:hover {
  border-color: rgba(44,125,160,0.3);
  background: rgba(44,125,160,0.03);
}
.dfp-item--selected {
  border-color: #2c7da0;
  background: #e8f4fd;
}
.dfp-item-icon {
  font-size: 1.1rem;
  flex-shrink: 0;
}
.dfp-item-name {
  font-size: 0.82rem;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/builder/editor/DocumentFilePicker.vue
git commit -m "feat: add DocumentFilePicker for selecting any material file

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Add document entry to component libraries

**Files:**
- Modify: `src/modules/builder/editor/ComponentLibrary.vue`
- Modify: `src/modules/builder/display/DisplayComponentLibrary.vue`

**Interfaces:**
- Neither file exports anything consumed by later tasks — purely UI registration

- [ ] **Step 1: Add to ComponentLibrary.vue (editor)**

In `src/modules/builder/editor/ComponentLibrary.vue`, add a new category to the `COMPONENT_CATEGORIES` array. Insert it before the "组合" (group) category so the library ordering is logical:

```js
  {
    id: 'document', icon: '📄', name: '资料',
    items: [
      { label: '资料卡', icon: '📄', type: 'document' },
    ],
  },
```

- [ ] **Step 2: Add to DisplayComponentLibrary.vue**

In `src/modules/builder/display/DisplayComponentLibrary.vue`, add the same category to the `NATIVE_CATEGORIES` array in the same position (before "组合"):

```js
  {
    id: 'document', icon: '📄', name: '资料',
    items: [
      { label: '资料卡', icon: '📄', type: 'document' },
    ],
  },
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/ComponentLibrary.vue src/modules/builder/display/DisplayComponentLibrary.vue
git commit -m "feat: add document component entry to component libraries

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Add document property editing to PropertyPanel.vue

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue`

**Interfaces:**
- Consumes: `createComponent(type, 0, 0, chartType)` from `componentFactory.js`
- Consumes: `DocumentFilePicker.vue` (created in Task 2)
- Produces: document component's `props.child` is set when user picks a child type from dropdown

- [ ] **Step 1: Add import for DocumentFilePicker**

At the top of the `<script setup>` in `src/modules/builder/editor/PropertyPanel.vue`, add the import after the existing `PracticeImagePicker` import:

```js
import DocumentFilePicker from './DocumentFilePicker.vue'
```

- [ ] **Step 2: Add typeLabel entry for document**

In the `typeLabel` function, add to the `labels` object:

```js
'document': '📄 资料卡',
```

- [ ] **Step 3: Add document property panel markup**

After the `<!-- Map3D props -->` block (before the closing `</template>` tag of the selected-component template), add the document props section. This is the largest single block of the template additions:

```html
      <!-- Document props -->
      <div v-if="comp.type === 'document'" class="pp-section">

        <!-- View A: Container-level settings -->
        <template v-if="comp._selectedChildIndex == null">
          <div class="pp-field">
            <label>标题</label>
            <input type="text" v-model="comp.props.title" placeholder="资料标题（可选）" />
          </div>

          <div class="pp-field">
            <label>关联文件</label>
            <DocumentFilePicker
              v-if="dossierId"
              :dossier-id="dossierId"
              :model-value="comp.props.fileUrl"
              @select="onDocumentFilePicked(comp, $event)"
            />
            <span v-else class="pp-hint">请先选择实践档案</span>
          </div>
          <div v-if="comp.props.fileUrl" class="pp-field">
            <div class="pp-file-info">
              <span>{{ fileKindIcon(comp.props.fileKind) }}</span>
              <span class="pp-file-name">{{ comp.props.fileName || '已选文件' }}</span>
            </div>
          </div>

          <div class="pp-field">
            <label>子组件</label>
            <div class="pp-slot-item">
              <select
                :value="comp.props.child ? (comp.props.child.type === 'chart' ? 'chart:' + (comp.props.child.props.chartType || 'bar') : comp.props.child.type) : ''"
                @change="onDocumentChildTypeChange(comp, $event.target.value)"
              >
                <option value="">空（占位）</option>
                <option value="text">文本</option>
                <option value="image">图片</option>
                <option value="chart:bar">图表-柱状图</option>
                <option value="chart:pie">图表-饼图</option>
                <option value="chart:line">图表-折线图</option>
                <option value="chart:dumbbell">图表-哑铃图</option>
                <option value="chart:trend-badge">图表-涨跌徽标</option>
                <option value="chart:radar">图表-雷达图</option>
                <option value="chart:sankey">图表-桑基图</option>
                <option value="agri-sensor">传感器</option>
                <option value="datatable">数据表</option>
              </select>
              <span v-if="comp.props.child" class="pp-slot-type">{{ childTypeLabel(comp.props.child) }}</span>
              <button
                v-if="comp.props.child"
                class="pp-slot-edit-btn"
                @click="comp._selectedChildIndex = 0"
              >编辑</button>
            </div>
          </div>
        </template>

        <!-- View B: Child component editor -->
        <template v-else>
          <button class="pp-back-btn" @click="comp._selectedChildIndex = null">← 返回资料设置</button>

          <div v-if="editingChild" class="pp-child-editor">
            <h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }}</h4>

            <!-- Child chart props -->
            <div v-if="editingChild.type === 'chart'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" />
              </div>
              <div class="pp-field">
                <label>图表类型</label>
                <select v-model="editingChild.props.chartType">
                  <option value="bar">柱状图</option>
                  <option value="pie">饼图</option>
                  <option value="line">折线图</option>
                  <option value="stacked-bar">堆叠柱状图</option>
                  <option value="dumbbell">哑铃图</option>
                  <option value="trend-badge">涨跌徽标</option>
                  <option value="radar">雷达图</option>
                  <option value="sankey">桑基图</option>
                </select>
              </div>
              <div class="pp-field">
                <label>CSV 数据</label>
                <textarea v-model="editingChild.props.csvText" rows="6" style="font-family:monospace;font-size:12px;"></textarea>
              </div>
            </div>

            <!-- Child text props -->
            <div v-if="editingChild.type === 'text'">
              <div class="pp-field">
                <label>文本内容</label>
                <textarea v-model="editingChild.props.text" rows="3"></textarea>
              </div>
              <div class="pp-field">
                <label>字号</label>
                <input type="number" v-model.number="editingChild.props.fontSize" min="8" max="200" />
              </div>
              <div class="pp-field">
                <label>颜色</label>
                <input type="color" v-model="editingChild.props.color" />
              </div>
            </div>

            <!-- Child image props -->
            <div v-if="editingChild.type === 'image'">
              <div class="pp-field">
                <label>图片 URL</label>
                <input type="text" v-model="editingChild.props.src" placeholder="https://..." />
              </div>
              <div class="pp-field">
                <label>或从实践选取</label>
                <PracticeImagePicker
                  v-if="dossierId"
                  :dossier-id="dossierId"
                  v-model="editingChild.props.src"
                  @select="(m) => { if (!editingChild.props.alt) editingChild.props.alt = m.name.replace(/\.[^.]+$/, '') }"
                />
              </div>
              <div class="pp-field">
                <label>填充模式</label>
                <select v-model="editingChild.props.objectFit">
                  <option value="cover">Cover 裁剪</option>
                  <option value="contain">Contain 完整</option>
                  <option value="fill">Fill 拉伸</option>
                </select>
              </div>
            </div>

            <!-- Child agri-sensor props -->
            <div v-if="editingChild.type === 'agri-sensor'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" />
              </div>
              <h4 class="pp-subtitle">
                传感器
                <button class="pp-add" @click="addSensor(editingChild)">+ 添加</button>
              </h4>
              <div v-for="(s, si) in editingChild.props.sensors" :key="si" class="pp-timeline-row">
                <div class="pp-timeline-fields">
                  <input type="text" v-model="s.name" placeholder="名称" class="pp-tl-date" />
                  <input type="number" v-model.number="s.value" placeholder="值" class="pp-tl-title" />
                  <input type="text" v-model="s.unit" placeholder="单位" style="width:50px;" />
                </div>
                <select v-model="s.status" style="width:100%;margin-top:4px;">
                  <option value="normal">正常</option>
                  <option value="warning">警告</option>
                  <option value="error">危险</option>
                </select>
                <button v-if="editingChild.props.sensors.length > 1" class="pp-sr-del" @click="removeSensor(editingChild, si)">×</button>
              </div>
            </div>

            <!-- Child datatable props -->
            <div v-if="editingChild.type === 'datatable'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" />
              </div>
              <h4 class="pp-subtitle">
                列定义
                <button class="pp-add" @click="addDatatableColumn(editingChild)">+ 添加列</button>
              </h4>
              <div class="pp-dt-columns">
                <div v-for="(col, ci) in editingChild.props.columns" :key="'col'+ci" class="pp-dt-col-item">
                  <input type="text" v-model="editingChild.props.columns[ci]" placeholder="列名" class="pp-dt-col-input" />
                  <button v-if="editingChild.props.columns.length > 1" class="pp-sr-del" @click="removeDatatableColumn(editingChild, ci)">×</button>
                </div>
              </div>
              <h4 class="pp-subtitle">
                数据行
                <button class="pp-add" @click="addDatatableRow(editingChild)">+ 添加行</button>
              </h4>
              <div v-for="(row, ri) in editingChild.props.rows" :key="'row'+ri" class="pp-dt-row">
                <div class="pp-dt-row-inputs">
                  <input v-for="(col, ci) in editingChild.props.columns" :key="ci" type="text" v-model="editingChild.props.rows[ri][ci]" :placeholder="col" class="pp-dt-cell" />
                </div>
                <button v-if="editingChild.props.rows.length > 1" class="pp-sr-del" @click="removeDatatableRow(editingChild, ri)">×</button>
              </div>
            </div>
          </div>
        </template>
      </div>
```

- [ ] **Step 4: Update `editingChild` computed to include document**

In the `editingChild` computed, the current logic already handles `comp.value.props.children` for layout-box and flow-box. Add a branch for document's `child` prop. Change the `editingChild` computed to:

```js
const editingChild = computed(() => {
  if (!comp.value || !comp.value.props || comp.value._selectedChildIndex == null) return null
  if (comp.value.type === 'timeline') {
    const ev = comp.value.props.events[comp.value._selectedChildIndex]
    return ev ? ev.child : null
  }
  // document: single child in props.child
  if (comp.value.type === 'document') {
    return comp.value.props.child
  }
  // layout-box and flow-box: child is in props.children array
  if (comp.value.props.children) {
    return comp.value.props.children[comp.value._selectedChildIndex] || null
  }
  return null
})
```

- [ ] **Step 5: Add helper functions for document**

Add after the existing `childTypeLabel` function:

```js
const FILE_KIND_ICONS = {
  image: '🖼',
  av: '🎬',
  doc: '📄',
  table: '📊',
  other: '📎',
}

function fileKindIcon(kind) {
  return FILE_KIND_ICONS[kind] || '📎'
}

let _nextDocumentChildId = Date.now() + 200000
function onDocumentChildTypeChange(comp, typeVal) {
  if (!typeVal) {
    comp.props.child = null
    return
  }
  let type = typeVal
  let chartType = 'bar'
  if (typeVal.startsWith('chart:')) {
    type = 'chart'
    chartType = typeVal.slice(6)
  }
  const child = createComponent(type, 0, 0, chartType)
  child.id = _nextDocumentChildId++
  comp.props.child = child
}

function onDocumentFilePicked(comp, { url, name, kind }) {
  comp.props.fileUrl = url
  comp.props.fileName = name
  comp.props.fileKind = kind
}
```

- [ ] **Step 6: Add CSS for file info display**

At the end of the `<style scoped>` block, add:

```css
.pp-file-info {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.6rem;
  background: rgba(44,125,160,0.04);
  border-radius: 8px;
  font-size: 0.8rem;
}
.pp-file-name {
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

- [ ] **Step 7: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat: add document component property editing panel

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Add document rendering in EditorCanvas.vue

**Files:**
- Modify: `src/modules/builder/editor/EditorCanvas.vue`

**Interfaces:**
- Consumes: `createComponent(type, 0, 0, chartType)` from `componentFactory.js`
- Produces: `renderDocumentMarkup(comp)` returns HTML string for the document component

- [ ] **Step 1: Add toolbar button for document**

In the toolbar section of the template, add after the datatable button (before layout-box):

```html
        <button class="tb-btn" @click="addToCanvas('document')">📄 资料</button>
```

- [ ] **Step 2: Add `renderDocumentMarkup` function**

Add after the `renderFlowBoxMarkup` function (before `renderComponentMarkup`):

```js
function renderDocumentMarkup(comp) {
  const p = comp.props
  const title = p.title || p.fileName || ''

  // Title bar
  const titleHtml = title
    ? `<span style="font-size:13px;font-weight:600;color:#1c2834;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(title)}</span>`
    : ''

  const fileIcon = p.fileKind
    ? ({ image: '🖼', av: '🎬', doc: '📄', table: '📊' }[p.fileKind] || '📎')
    : ''

  const headerHtml = `<div style="display:flex;align-items:center;gap:6px;padding:8px 12px;background:rgba(44,125,160,0.05);border-bottom:1px solid #e8edf2;min-height:32px;">
    <span style="font-size:16px;">📄</span>
    ${titleHtml}
    <div style="flex:1;"></div>
    ${fileIcon ? `<span style="font-size:14px;opacity:0.5;">${fileIcon}</span>` : ''}
  </div>`

  const innerH = comp.height - 32 // subtract header height
  const innerW = comp.width - 16

  // Slot area
  let slotHtml = ''
  const child = p.child
  if (child) {
    const childComp = {
      id: child.id,
      type: child.type,
      x: 4,
      y: 4,
      width: innerW - 8,
      height: innerH - 8,
      props: child.props,
    }
    const innerMarkup = renderComponentMarkup(childComp)
    slotHtml = `<div style="position:absolute;left:8px;top:32px;width:${innerW}px;height:${innerH}px;background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,0.06);overflow:hidden;">${innerMarkup}</div>`
  } else {
    slotHtml = `<div style="position:absolute;left:8px;top:32px;width:${innerW}px;height:${innerH}px;background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,0.06);overflow:hidden;border:2px dashed #d0dbe3;display:flex;align-items:center;justify-content:center;color:#8ea3b2;font-size:14px;">拖入组件</div>`
  }

  return `<div style="position:relative;width:100%;height:100%;border:1px solid #e8edf2;border-radius:16px;background:#fafdfe;overflow:hidden;" data-document>${headerHtml}${slotHtml}</div>`
}
```

- [ ] **Step 3: Add document case in `renderComponentMarkup`**

In the `renderComponentMarkup` function, add a case for document before the final closing brace of the switch:

```js
    case 'document':
      inner = renderDocumentMarkup(c)
      break
```

- [ ] **Step 4: Add drop-into-document-slot logic**

In the `onDrop` function, after the existing flow-box drop logic, add document slot handling. After the flow-box block (before the final `addComponentAt` fallback), add:

```js
    // Check if dropping into a document component slot
    const docEl = dropEl ? dropEl.closest('[data-document]') : null
    if (docEl) {
      const compEl = docEl.closest('[data-component-id]')
      if (compEl) {
        const containerId = Number(compEl.dataset.componentId)
        const container = state.components.find(c => c.id === containerId)
        if (container && container.type === 'document') {
          // Only allow leaf components (no containers, no map3d, no timeline)
          const ALLOWED_IN_DOCUMENT = ['text', 'image', 'chart', 'agri-sensor', 'datatable']
          if (!ALLOWED_IN_DOCUMENT.includes(info.type)) return
          const child = createComponent(info.type, 0, 0, info.chartType)
          child.id = state.nextId++
          child.x = 0
          child.y = 0
          child.width = 0
          child.height = 0
          container.props.child = child
          pushHistory()
          return
        }
      }
    }
```

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/EditorCanvas.vue
git commit -m "feat: add document component rendering and drop support in editor canvas

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Add document preview in PreviewComponent.vue

**Files:**
- Modify: `src/modules/builder/editor/preview/PreviewComponent.vue`

**Interfaces:**
- Consumes: `PreviewComponent.vue` (recursive self-reference)
- Consumes: `component.props` shape `{ title, fileUrl, fileName, fileKind, child }`

- [ ] **Step 1: Add document template block**

In `src/modules/builder/editor/preview/PreviewComponent.vue`, add after the layout-box block and before the flow-box block (or before the map-3d / unknown blocks):

```html
    <!-- document -->
    <div v-else-if="component.type === 'document'" class="preview-document">
      <div class="preview-doc-header">
        <span class="preview-doc-icon">📄</span>
        <span class="preview-doc-title">{{ component.props.title || component.props.fileName || '资料' }}</span>
        <div class="preview-doc-spacer"></div>
        <button
          v-if="component.props.fileUrl"
          class="preview-doc-open-btn"
          @click="openDocumentFile(component.props.fileUrl)"
          title="打开文件"
        >
          📂 打开
        </button>
      </div>
      <div class="preview-doc-slot">
        <PreviewComponent
          v-if="documentChild"
          :component="documentChild"
          :allowMap3d="allowMap3d"
        />
        <div v-else class="preview-doc-empty-slot">无子组件</div>
      </div>
    </div>
```

- [ ] **Step 2: Add computed and method in script**

In the `<script setup>`, add a computed for the document child component (converting from flat `{ type, props }` to full component shape) and a method for opening files:

```js
const documentChild = computed(() => {
  if (comp.value.type !== 'document') return null
  const child = p.value.child
  if (!child) return null
  return {
    type: child.type,
    x: 8,
    y: 8,
    width: comp.value.width - 32,
    height: comp.value.height - 48, // minus header height
    props: child.props,
  }
})

function openDocumentFile(url) {
  if (url) window.open(url, '_blank')
}
```

- [ ] **Step 3: Add CSS styles**

At the end of the `<style scoped>` block, add:

```css
.preview-document {
  position: relative;
  width: 100%;
  height: 100%;
  border: 1px solid #e8edf2;
  border-radius: 16px;
  background: #fafdfe;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.preview-doc-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: rgba(44,125,160,0.05);
  border-bottom: 1px solid #e8edf2;
  flex-shrink: 0;
}
.preview-doc-icon {
  font-size: 18px;
}
.preview-doc-title {
  font-size: 14px;
  font-weight: 600;
  color: #1c2834;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.preview-doc-spacer {
  flex: 1;
}
.preview-doc-open-btn {
  border: 1px solid #2c7da0;
  border-radius: 8px;
  padding: 4px 12px;
  background: #2c7da0;
  color: #fff;
  font-size: 13px;
  cursor: pointer;
  font-weight: 500;
  transition: all 0.15s;
  flex-shrink: 0;
}
.preview-doc-open-btn:hover {
  background: #245a73;
  border-color: #245a73;
}
.preview-doc-slot {
  flex: 1;
  position: relative;
  overflow: hidden;
}
.preview-doc-empty-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #8ea3b2;
  font-size: 14px;
}
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/builder/editor/preview/PreviewComponent.vue
git commit -m "feat: add document component preview with file-open button

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: Integration verification

**Files:**
- No new files — verification only

- [ ] **Step 1: Run all builder tests**

```bash
npx vitest run src/__tests__/builder-*.test.js
```

Expected: All existing tests still PASS, new document test passes.

- [ ] **Step 2: Manual smoke test checklist**

1. Start the dev server and navigate to the builder editor with a dossier
2. Drag "资料卡" from the library onto the canvas → component appears with title bar + empty slot
3. Drag a text/chart/image component into the slot → child renders inside
4. Try dragging a layout-box into the slot → should be rejected
5. Open PropertyPanel, enter a title, use file picker to select a file → file name shown
6. Configure a child component from the dropdown → child updates
7. Click "预览" → new window opens, document component renders with title bar and "📂 打开" button
8. Click "📂 打开" → file opens in new browser tab
9. Save and reload → component state persists correctly
10. Undo/redo → works correctly

- [ ] **Step 3: Commit (if any fixes were needed)**

```bash
git add -A
git commit -m "chore: integration verification for document component

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
