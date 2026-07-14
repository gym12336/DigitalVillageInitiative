# Map3D 预览页从 blob URL 迁移到 SPA 路由 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把预览页从 `blob:` URL 换成同源 SPA 路由 `#/builder/preview`，用 Vue 组件渲染替代字符串 HTML 拼接，消除 `buildPreview.js` 和 `Map3DComponent.vue` 的双份预览实现。

**Architecture:** 编辑页 `buildAndOpen()` 把 state 挂到 `window.__previewState[id]` 后 `window.open('#/builder/preview?id=' + id)`。预览页 `PreviewStage.vue` 从 `route.query.id` 取 id，`window.opener.__previewState[id]` 拿 state，`delete` 清理后 `v-for` 遍历 `state.components`，委托 `PreviewComponent` dispatch 各类型。

**Tech Stack:** Vue 3 + Vue Router 4 (hash 模式) + Vite + Cesium 1.143 + vitest + jsdom + @vue/test-utils

## Global Constraints

- 路由模式保持 `createWebHashHistory`，不改 router 模式
- 预览页隐藏 SiteHeader 和 SiteFooter
- 单页 map-3d 上限 4 个，外层 `PreviewStage` 计数控制
- 密钥传递：`Map3DComponent` 自行 `import { getTiandituKey, getIonToken } from './mapConfig.js'`，main.js 已在 boot 时 `await fetchMapConfig()`
- `chart` / `agri-sensor` / `timeline` / `datatable` 沿用现有 renderer 纯函数 + `v-html`，不做彻底 Vue 化
- 不换 3D 地图 SDK，不改 `cesiumScene.js` 天地图 WMTS 路径
- 不动编辑态 `EditorCanvas.vue:270-292` 的字符串渲染管道

---

### Task 1: 路由注册 + PreviewStage 骨架

**Files:**
- Modify: `src/modules/builder/routes.js`
- Create: `src/modules/builder/editor/preview/PreviewStage.vue`

**Interfaces:**
- Produces: `PreviewStage.vue` 组件（初版只验证路由能命中，后续任务填充逻辑）

- [ ] **Step 1: 添加 `/builder/preview` 路由**

在 `src/modules/builder/routes.js` 的导出数组末尾加一条：

```js
// src/modules/builder/routes.js
import BuilderHub from './BuilderHub.vue'
import BigComponentEditor from './editor/BigComponentEditor.vue'
import DisplayWorkbench from './display/DisplayWorkbench.vue'

export default [
  { path: '/builder', name: 'builder', component: BuilderHub },
  { path: '/builder/editor', name: 'builder-editor', component: BigComponentEditor },
  { path: '/builder/display', name: 'builder-display', component: DisplayWorkbench },
  // 带实践档案上下文的别名路由
  { path: '/builder/editor/:dossierId', name: 'builder-editor-dossier', component: BigComponentEditor },
  { path: '/builder/display/:dossierId', name: 'builder-display-dossier', component: DisplayWorkbench },
  { path: '/builder/preview', name: 'builder-preview', component: () => import('./editor/preview/PreviewStage.vue') },
]
```

- [ ] **Step 2: 创建 PreviewStage.vue 最小骨架**

新建 `src/modules/builder/editor/preview/PreviewStage.vue`：

```vue
<template>
  <div class="preview-stage-wrapper">
    <div v-if="errorMsg" class="preview-error">{{ errorMsg }}</div>
    <div v-else class="stage" :style="stageStyle">
      <!-- Task 4 填充 v-for -->
      <span style="color:#8ea3b2;">PreviewStage OK</span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const state = ref(null)
const errorMsg = ref('')

const stageStyle = computed(() => {
  if (!state.value) return {}
  return {
    width: state.value.pageWidth + 'px',
    height: state.value.pageHeight + 'px',
    background: state.value.pageBackground,
  }
})

onMounted(() => {
  const id = route.query.id
  const opener = window.opener
  if (!id || !opener || !opener.__previewState || !opener.__previewState[id]) {
    errorMsg.value = '预览已失效，请回到编辑器重新预览'
    return
  }
  const raw = opener.__previewState[id]
  delete opener.__previewState[id]
  if (!raw || !Array.isArray(raw.components)) {
    errorMsg.value = '预览数据异常'
    return
  }
  state.value = raw
})
</script>

<style scoped>
.preview-stage-wrapper {
  min-height: 100vh;
  background: #edf3f7;
  display: flex;
  justify-content: center;
  padding: 40px;
}
.stage {
  position: relative;
  box-shadow: 0 12px 48px rgba(36, 90, 115, 0.18);
  overflow: hidden;
}
.preview-error {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 60vh;
  color: #8ea3b2;
  font-size: 0.95rem;
  font-family: "LXGW WenKai", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", sans-serif;
}
</style>
```

- [ ] **Step 3: 手测路由命中**

启动 `npm run dev`，浏览器访问 `http://localhost:5173/#/builder/preview?id=test`。预期看到"预览已失效，请回到编辑器重新预览"（因为没有 opener）。

- [ ] **Step 4: Commit**

```bash
git add src/modules/builder/routes.js src/modules/builder/editor/preview/PreviewStage.vue
git commit -m "feat(map3d): add /builder/preview route with PreviewStage skeleton

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2: App.vue 隐藏 header/footer

**Files:**
- Modify: `src/App.vue:1-16`

**Interfaces:**
- Consumes: `/builder/preview` 路由已注册（Task 1）
- Produces: `isPreviewRoute` computed 属性，预览页不渲染 SiteHeader 和 SiteFooter

- [ ] **Step 1: 修改 App.vue**

```vue
<template>
  <SiteHeader v-if="!isPreviewRoute" />
  <main><router-view /></main>
  <SiteFooter v-if="!isEditorRoute && !isPreviewRoute" />
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import SiteHeader from '@/components/SiteHeader.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import '@/assets/theme/theme.css'

const route = useRoute()
const isEditorRoute = computed(() => route.path.startsWith('/builder/editor') || route.path.startsWith('/builder/display'))
const isPreviewRoute = computed(() => route.path.startsWith('/builder/preview'))
</script>
```

- [ ] **Step 2: 手测**

启动 `npm run dev`，访问 `http://localhost:5173/#/builder/preview?id=test`。预期：页面无 header、无 footer，只有纯白背景上的错误提示文案。

- [ ] **Step 3: Commit**

```bash
git add src/App.vue
git commit -m "feat(map3d): hide SiteHeader and SiteFooter on /builder/preview

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3: PreviewComponent.vue — 组件 dispatch

**Files:**
- Create: `src/modules/builder/editor/preview/PreviewComponent.vue`
- Create: `src/__tests__/builder-preview-component.test.js`

**Interfaces:**
- Consumes: `renderChartSvg` from `../chartRenderer.js`, `renderSensorMarkup` from `../sensorRenderer.js`, `renderTimelineMarkup` from `../timelineRenderer.js`, `renderDatatableMarkup` from `../datatableRenderer.js`, `calcLayoutSlots` from `../layoutBoxEngine.js`
- Produces: `PreviewComponent` — props: `component` (Object, required), `allowMap3d` (Boolean, default true)

- [ ] **Step 1: 写测试（先写，确保红）**

新建 `src/__tests__/builder-preview-component.test.js`：

```js
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PreviewComponent from '@/modules/builder/editor/preview/PreviewComponent.vue'

// Stub Map3DComponent — 它在 jsdom 里无法初始化 Cesium
const Map3DStub = { props: ['component', 'mode'], template: '<div class="m3d-stub">Map3D</div>' }

// Stub renderer functions
vi.mock('@/modules/builder/editor/chartRenderer.js', () => ({
  renderChartSvg: vi.fn(() => '<svg class="chart-svg"></svg>'),
}))
vi.mock('@/modules/builder/editor/sensorRenderer.js', () => ({
  renderSensorMarkup: vi.fn(() => '<div class="sensor-markup">sensor</div>'),
}))
vi.mock('@/modules/builder/editor/timelineRenderer.js', () => ({
  renderTimelineMarkup: vi.fn(() => '<div class="timeline-markup">timeline</div>'),
}))
vi.mock('@/modules/builder/editor/datatableRenderer.js', () => ({
  renderDatatableMarkup: vi.fn(() => '<table class="datatable-markup"></table>'),
}))
vi.mock('@/modules/builder/editor/layoutBoxEngine.js', () => ({
  calcLayoutSlots: vi.fn(() => []),
}))

function makeComponent(type, overrides = {}) {
  return {
    type,
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    props: {},
    ...overrides,
  }
}

describe('PreviewComponent', () => {
  it('text 类型渲染文本 div', () => {
    const comp = makeComponent('text', { props: { text: 'Hello', fontSize: 16, color: '#333', fontWeight: 'bold', textAlign: 'left', backgroundColor: '#fff' } })
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.text()).toContain('Hello')
    const div = w.find('.preview-text')
    expect(div.exists()).toBe(true)
    expect(div.attributes('style')).toContain('font-size:16px')
  })

  it('image 有 src 时渲染 img', () => {
    const comp = makeComponent('image', { props: { src: 'http://example.com/a.jpg', alt: 'pic', objectFit: 'cover', borderRadius: 8 } })
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    const img = w.find('img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('http://example.com/a.jpg')
  })

  it('image 无 src 时显示占位', () => {
    const comp = makeComponent('image', { props: {} })
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.text()).toContain('图片占位')
  })

  it('chart 类型通过 v-html 渲染 chart SVG', () => {
    const comp = makeComponent('chart')
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.html()).toContain('chart-svg')
  })

  it('agri-sensor 类型通过 v-html 渲染 sensor markup', () => {
    const comp = makeComponent('agri-sensor')
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.html()).toContain('sensor-markup')
  })

  it('timeline 类型通过 v-html 渲染 timeline markup', () => {
    const comp = makeComponent('timeline')
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.html()).toContain('timeline-markup')
  })

  it('datatable 类型通过 v-html 渲染 datatable markup', () => {
    const comp = makeComponent('datatable')
    const w = mount(PreviewComponent, { props: { component: comp }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.html()).toContain('datatable-markup')
  })

  it('map-3d 类型渲染 Map3DComponent mode=preview', () => {
    const comp = makeComponent('map-3d', { props: { centerLng: 100, centerLat: 23 } })
    const w = mount(PreviewComponent, { props: { component: comp, allowMap3d: true }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.find('.m3d-stub').exists()).toBe(true)
  })

  it('map-3d 类型 allowMap3d=false 时显示实例超限占位', () => {
    const comp = makeComponent('map-3d', { props: { centerLng: 100, centerLat: 23 } })
    const w = mount(PreviewComponent, { props: { component: comp, allowMap3d: false }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.text()).toContain('实例超限，单页最多 4 个 3D 地图')
    expect(w.find('.m3d-stub').exists()).toBe(false)
  })

  it('flow-box 渲染 slides 和 dots', () => {
    const comp = makeComponent('flow-box', {
      width: 400,
      height: 300,
      props: {
        children: [
          { type: 'text', props: { text: 'Slide 1', fontSize: 14, color: '#333', fontWeight: 'normal', textAlign: 'left', backgroundColor: 'transparent' } },
          { type: 'text', props: { text: 'Slide 2', fontSize: 14, color: '#333', fontWeight: 'normal', textAlign: 'left', backgroundColor: 'transparent' } },
        ],
        activeIndex: 0,
        autoPlay: false,
        interval: 5,
        animationDuration: 400,
      },
    })
    const w = mount(PreviewComponent, { props: { component: comp, allowMap3d: true }, global: { stubs: { Map3DComponent: Map3DStub } } })
    expect(w.text()).toContain('Slide 1')
    expect(w.text()).toContain('Slide 2')
    // 两个 dot
    const dots = w.findAll('.fb-dot')
    expect(dots).toHaveLength(2)
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npx vitest run src/__tests__/builder-preview-component.test.js
```

预期：全部 FAIL（文件不存在）

- [ ] **Step 3: 实现 PreviewComponent.vue**

新建 `src/modules/builder/editor/preview/PreviewComponent.vue`：

```vue
<template>
  <div class="preview-comp" :style="compStyle" :class="{ 'preview-comp--timeline': component.type === 'timeline' }">
    <!-- text -->
    <div
      v-if="component.type === 'text'"
      class="preview-text"
      :style="textStyle"
    >{{ component.props.text }}</div>

    <!-- image -->
    <img
      v-else-if="component.type === 'image' && component.props.src"
      :src="component.props.src"
      :alt="component.props.alt"
      draggable="false"
      :style="imageStyle"
    />
    <div v-else-if="component.type === 'image' && !component.props.src" class="preview-image-placeholder" :style="{ borderRadius: (component.props.borderRadius || 0) + 'px' }">
      图片占位
    </div>

    <!-- chart / agri-sensor / timeline / datatable → v-html -->
    <div v-else-if="component.type === 'chart'" v-html="chartSvg" />
    <div v-else-if="component.type === 'agri-sensor'" v-html="sensorHtml" />
    <div v-else-if="component.type === 'timeline'" v-html="timelineHtml" class="preview-timeline-body" />
    <div v-else-if="component.type === 'datatable'" v-html="datatableHtml" />

    <!-- layout-box -->
    <div v-else-if="component.type === 'layout-box'" class="preview-layout-box">
      <div
        v-for="(slot, i) in layoutSlots"
        :key="i"
        :style="layoutSlotStyle(slot)"
      >
        <PreviewComponent
          v-if="slot.child"
          :component="slot.child"
          :allowMap3d="allowMap3d"
        />
        <div v-else class="preview-layout-empty-slot" />
      </div>
    </div>

    <!-- flow-box -->
    <div v-else-if="component.type === 'flow-box'" class="preview-flow-box" @wheel.prevent="onFlowWheel">
      <template v-if="flowSlides.length === 0">
        <div class="preview-flow-empty">无子组件</div>
      </template>
      <template v-else>
        <div
          v-for="(slide, i) in flowSlides"
          :key="i"
          class="fb-slide"
          :style="{ transform: `translateX(${(i - flowActive) * 100}%)`, transition: `transform ${flowDuration}ms ease` }"
        >
          <PreviewComponent :component="slide" :allowMap3d="allowMap3d" />
        </div>
        <div v-if="flowSlides.length > 1" class="fb-dots">
          <span
            v-for="(_, i) in flowSlides"
            :key="i"
            class="fb-dot"
            :class="{ 'fb-dot--active': i === flowActive }"
            @click="goToSlide(i)"
          />
        </div>
      </template>
    </div>

    <!-- map-3d -->
    <Map3DComponent
      v-else-if="component.type === 'map-3d' && allowMap3d"
      :component="component"
      mode="preview"
    />
    <div v-else-if="component.type === 'map-3d' && !allowMap3d" class="preview-map3d-limit">
      实例超限，单页最多 4 个 3D 地图
    </div>

    <!-- 未知类型 -->
    <div v-else class="preview-unknown">未知组件类型: {{ component.type }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useFlowBox } from './useFlowBox.js'
import { renderChartSvg } from '../chartRenderer.js'
import { renderSensorMarkup } from '../sensorRenderer.js'
import { renderTimelineMarkup } from '../timelineRenderer.js'
import { renderDatatableMarkup } from '../datatableRenderer.js'
import { calcLayoutSlots } from '../layoutBoxEngine.js'
import Map3DComponent from '../map3d/Map3DComponent.vue'

const props = defineProps({
  component: { type: Object, required: true },
  allowMap3d: { type: Boolean, default: true },
})

const comp = computed(() => props.component)
const p = computed(() => comp.value.props)

// ---- text ----
const textStyle = computed(() => {
  const pr = p.value
  return {
    fontSize: (pr.fontSize || 14) + 'px',
    color: pr.color || '#333',
    fontWeight: pr.fontWeight || 'normal',
    textAlign: pr.textAlign || 'left',
    background: pr.backgroundColor || 'transparent',
  }
})

// ---- image ----
const imageStyle = computed(() => ({
  objectFit: p.value.objectFit || 'cover',
  borderRadius: (p.value.borderRadius || 0) + 'px',
}))

// ---- chart / sensor / timeline / datatable — compute once (no reactivity needed, props don't change) ----
const chartSvg = computed(() => renderChartSvg(comp.value))
const sensorHtml = computed(() => renderSensorMarkup(comp.value))
const timelineHtml = computed(() => renderTimelineMarkup(comp.value))
const datatableHtml = computed(() => renderDatatableMarkup(comp.value))

// ---- layout-box ----
const layoutSlots = computed(() => {
  const c = comp.value
  const children = p.value.children || []
  const { slots } = calcLayoutSlots(c.width, c.height, p.value.layout, p.value.splitRatios, p.value.slotCount)
  return slots.map((s, i) => {
    const raw = children[i] || null
    const child = raw ? {
      type: raw.type,
      x: 4,
      y: 4,
      width: s.w - 8,
      height: s.h - 8,
      props: raw.props,
    } : null
    return { ...s, child }
  })
})

function layoutSlotStyle(s) {
  return {
    position: 'absolute',
    left: Math.round(s.x) + 'px',
    top: Math.round(s.y) + 'px',
    width: Math.round(s.w) + 'px',
    height: Math.round(s.h) + 'px',
    background: s.child ? '#fff' : 'rgba(0,0,0,0.02)',
    borderRadius: '12px',
    overflow: 'hidden',
    boxShadow: s.child ? '0 2px 12px rgba(0,0,0,0.06)' : 'none',
  }
}

// ---- flow-box ----
const {
  flowActive,
  flowSlides,
  flowDuration,
  goToSlide,
  onFlowWheel,
} = useFlowBox(comp, p)

// ---- outer positioning ----
const compStyle = computed(() => {
  const c = comp.value
  return {
    position: 'absolute',
    left: c.x + 'px',
    top: c.y + 'px',
    width: c.width + 'px',
    height: c.height + 'px',
  }
})
</script>

<style scoped>
.preview-comp {
  box-sizing: border-box;
}
.preview-comp--timeline {
  overflow: visible;
}
.preview-text {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 12px;
  box-sizing: border-box;
  border-radius: 4px;
  overflow: hidden;
  word-wrap: break-word;
}
.preview-image-placeholder {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  background: #f2f6f8;
  color: #687b8b;
  font-size: 13px;
}
.preview-timeline-body {
  height: 100%;
}
.preview-layout-box {
  position: relative;
  width: 100%;
  height: 100%;
  border: 1px solid #e8edf2;
  border-radius: 16px;
  background: #fafdfe;
  overflow: hidden;
}
.preview-layout-empty-slot {
  width: 100%;
  height: 100%;
  border-radius: 12px;
}
.preview-flow-box {
  position: relative;
  width: 100%;
  height: 100%;
  border: 1px solid #e8edf2;
  border-radius: 16px;
  background: #fafdfe;
  overflow: hidden;
}
.preview-flow-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #8ea3b2;
  font-size: 14px;
}
.fb-slide {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.fb-dots {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  padding: 4px 12px;
  background: rgba(0, 0, 0, 0.25);
  border-radius: 999px;
  z-index: 5;
}
.fb-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin: 0 4px;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.5);
  border: 1.5px solid rgba(255, 255, 255, 0.5);
  transition: all 0.2s;
}
.fb-dot--active {
  background: #2c7da0;
  border-color: #2c7da0;
}
.preview-map3d-limit {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #8ea3b2;
  font-size: 13px;
  background: #f2f6f8;
  border-radius: 12px;
}
.preview-unknown {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: #8ea3b2;
  font-size: 13px;
  background: #f2f6f8;
  border-radius: 12px;
}
</style>
```

- [ ] **Step 4: 实现 useFlowBox.js composable**

新建 `src/modules/builder/editor/preview/useFlowBox.js`：

```js
import { ref, computed, onMounted, onUnmounted } from 'vue'

export function useFlowBox(comp, p) {
  const flowActive = ref(p.value.activeIndex || 0)
  const flowDuration = computed(() => p.value.animationDuration || 400)

  const flowSlides = computed(() => {
    const children = p.value.children || []
    const c = comp.value
    return children.map(child => ({
      type: child.type,
      x: 0,
      y: 0,
      width: c.width,
      height: c.height,
      props: child.props,
    }))
  })

  let timer = null

  function goToSlide(idx) {
    const len = flowSlides.value.length
    if (len === 0) return
    flowActive.value = ((idx % len) + len) % len
    if (p.value.autoPlay !== false) {
      resetTimer()
    }
  }

  function next() {
    goToSlide(flowActive.value + 1)
  }

  function prev() {
    goToSlide(flowActive.value - 1)
  }

  function resetTimer() {
    if (timer) clearTimeout(timer)
    const interval = (p.value.interval || 5) * 1000
    timer = setTimeout(() => {
      next()
      resetTimer()
    }, interval)
  }

  function onFlowWheel(e) {
    if (e.deltaY > 0) {
      next()
    } else {
      prev()
    }
  }

  onMounted(() => {
    if (p.value.autoPlay !== false && flowSlides.value.length > 1) {
      resetTimer()
    }
  })

  onUnmounted(() => {
    if (timer) clearTimeout(timer)
  })

  return {
    flowActive,
    flowSlides,
    flowDuration,
    goToSlide,
    onFlowWheel,
  }
}
```

- [ ] **Step 5: 运行测试，确认通过**

```bash
npx vitest run src/__tests__/builder-preview-component.test.js
```

预期：全部 PASS

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/preview/PreviewComponent.vue src/modules/builder/editor/preview/useFlowBox.js src/__tests__/builder-preview-component.test.js
git commit -m "feat(map3d): add PreviewComponent with type dispatch and tests

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4: PreviewStage.vue 完整实现 + 测试

**Files:**
- Modify: `src/modules/builder/editor/preview/PreviewStage.vue`
- Create: `src/__tests__/builder-preview-stage.test.js`

**Interfaces:**
- Consumes: `PreviewComponent`（Task 3）
- Produces: 完整的 PreviewStage，包含 v-for 渲染、map-3d 计数、错误状态

- [ ] **Step 1: 写测试**

新建 `src/__tests__/builder-preview-stage.test.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PreviewStage from '@/modules/builder/editor/preview/PreviewStage.vue'

// Stub PreviewComponent so we don't pull in map3d / renderer deps
const PcStub = { props: ['component', 'allowMap3d'], template: '<div class="pc-stub">{{ component.type }}</div>' }

// Mock vue-router
vi.mock('vue-router', () => ({
  useRoute: vi.fn(() => ({ query: {} })),
}))

import { useRoute } from 'vue-router'

function setRouteQuery(query) {
  useRoute.mockReturnValue({ query })
}

function setOpener(state) {
  Object.defineProperty(window, 'opener', {
    value: { __previewState: state },
    writable: true,
    configurable: true,
  })
}

function clearOpener() {
  Object.defineProperty(window, 'opener', {
    value: null,
    writable: true,
    configurable: true,
  })
}

function makeState(components) {
  return { pageWidth: 1200, pageHeight: 800, pageBackground: '#fff', components }
}

describe('PreviewStage', () => {
  beforeEach(() => {
    clearOpener()
    setRouteQuery({})
  })

  it('opener 为 null 时显示失效文案', () => {
    setRouteQuery({ id: 'test-id' })
    clearOpener()
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    expect(w.text()).toContain('预览已失效，请回到编辑器重新预览')
  })

  it('route.query.id 缺失时显示失效文案', () => {
    setRouteQuery({})
    setOpener({ 'test-id': makeState([]) })
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    expect(w.text()).toContain('预览已失效')
  })

  it('__previewState[id] 不存在时显示失效文案', () => {
    setRouteQuery({ id: 'missing' })
    setOpener({ 'other-id': makeState([]) })
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    expect(w.text()).toContain('预览已失效')
  })

  it('state.components 非数组时显示数据异常', () => {
    setRouteQuery({ id: 't1' })
    setOpener({ t1: { pageWidth: 1200, pageHeight: 800, pageBackground: '#fff', components: 'bad' } })
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    expect(w.text()).toContain('预览数据异常')
  })

  it('正常路径 state 正确读取后 __previewState[id] 被 delete', () => {
    const s = makeState([{ type: 'text', x: 0, y: 0, width: 100, height: 50, props: { text: 'A' } }])
    const store = { t1: s }
    setRouteQuery({ id: 't1' })
    setOpener(store)
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    expect(w.find('.stage').exists()).toBe(true)
    expect(w.text()).toContain('text')
    expect(store.t1).toBeUndefined()
  })

  it('5 个 map-3d → 前 4 个 allowMap3d=true, 第 5 个 allowMap3d=false', () => {
    const maps = Array.from({ length: 5 }, (_, i) => ({
      type: 'map-3d',
      x: 0, y: i * 100,
      width: 400, height: 80,
      props: { centerLng: 100, centerLat: 23 },
    }))
    setRouteQuery({ id: 't2' })
    setOpener({ t2: makeState(maps) })
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    const stubs = w.findAllComponents(PcStub)
    expect(stubs).toHaveLength(5)
    expect(stubs[0].props('allowMap3d')).toBe(true)
    expect(stubs[1].props('allowMap3d')).toBe(true)
    expect(stubs[2].props('allowMap3d')).toBe(true)
    expect(stubs[3].props('allowMap3d')).toBe(true)
    expect(stubs[4].props('allowMap3d')).toBe(false)
  })

  it('pageWidth/pageHeight/pageBackground 正确应用到 stage style', () => {
    const s = makeState([{ type: 'text', x: 0, y: 0, width: 100, height: 50, props: { text: 'A' } }])
    s.pageWidth = 800
    s.pageHeight = 600
    s.pageBackground = '#f0f0f0'
    setRouteQuery({ id: 't3' })
    setOpener({ t3: s })
    const w = mount(PreviewStage, { global: { stubs: { PreviewComponent: PcStub } } })
    const stage = w.find('.stage')
    expect(stage.attributes('style')).toContain('width:800px')
    expect(stage.attributes('style')).toContain('height:600px')
    expect(stage.attributes('style')).toContain('background:#f0f0f0')
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npx vitest run src/__tests__/builder-preview-stage.test.js
```

预期：前 4 个 FAIL（Task 1 的骨架没有 v-for 渲染）；剩余 FAIL（没有 map-3d 计数逻辑）

- [ ] **Step 3: 替换 PreviewStage.vue 为完整版**

改写 `src/modules/builder/editor/preview/PreviewStage.vue`：

```vue
<template>
  <div class="preview-stage-wrapper">
    <div v-if="errorMsg" class="preview-error">{{ errorMsg }}</div>
    <div v-else class="stage" :style="stageStyle">
      <PreviewComponent
        v-for="comp in stageComponents"
        :key="comp._index"
        :component="comp"
        :allowMap3d="comp._allowMap3d"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import PreviewComponent from './PreviewComponent.vue'

const MAX_MAP3D = 4

const route = useRoute()
const state = ref(null)
const errorMsg = ref('')

const stageStyle = computed(() => {
  if (!state.value) return {}
  return {
    width: state.value.pageWidth + 'px',
    height: state.value.pageHeight + 'px',
    background: state.value.pageBackground,
  }
})

const stageComponents = computed(() => {
  if (!state.value) return []
  let map3dCount = 0
  return state.value.components.map((c, i) => {
    const isMap3d = c.type === 'map-3d'
    const allow = !isMap3d || map3dCount < MAX_MAP3D
    if (isMap3d) map3dCount++
    return { ...c, _index: i, _allowMap3d: allow }
  })
})

onMounted(() => {
  const id = route.query.id
  const opener = window.opener
  if (!id || !opener || !opener.__previewState || !opener.__previewState[id]) {
    errorMsg.value = '预览已失效，请回到编辑器重新预览'
    return
  }
  const raw = opener.__previewState[id]
  delete opener.__previewState[id]
  if (!raw || !Array.isArray(raw.components)) {
    errorMsg.value = '预览数据异常'
    return
  }
  state.value = raw
})
</script>

<style scoped>
.preview-stage-wrapper {
  min-height: 100vh;
  background: #edf3f7;
  display: flex;
  justify-content: center;
  padding: 40px;
}
.stage {
  position: relative;
  box-shadow: 0 12px 48px rgba(36, 90, 115, 0.18);
  overflow: hidden;
}
.preview-error {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 60vh;
  color: #8ea3b2;
  font-size: 0.95rem;
  font-family: "LXGW WenKai", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", sans-serif;
}
</style>
```

- [ ] **Step 4: 运行测试，确认通过**

```bash
npx vitest run src/__tests__/builder-preview-stage.test.js
```

预期：全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/preview/PreviewStage.vue src/__tests__/builder-preview-stage.test.js
git commit -m "feat(map3d): full PreviewStage with opener state reading and map-3d limit

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5: 重写 buildAndOpen + 清理 buildPreview.js

**Files:**
- Modify: `src/modules/builder/editor/buildPreview.js`
- Create: `src/__tests__/builder-buildPreview.test.js`

**Interfaces:**
- Produces: `buildAndOpen(state)` — 新签名，不再接受 baseUrl；移除 `buildPreviewHtml`
- Consumes: `EditorCanvas.vue:342` 调用 `import('./buildPreview.js').then(m => m.buildAndOpen(state))` 不变

- [ ] **Step 1: 写测试**

新建 `src/__tests__/builder-buildPreview.test.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'

describe('buildAndOpen', () => {
  let buildAndOpen

  beforeEach(async () => {
    vi.resetModules()
    // Stub Date.now and Math.random for deterministic id
    vi.spyOn(Date, 'now').mockReturnValue(1712345678000)
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789)
    window.open = vi.fn()
    delete window.__previewState
    const mod = await import('@/modules/builder/editor/buildPreview.js')
    buildAndOpen = mod.buildAndOpen
  })

  it('连续调用两次 __previewState 含两个不同 id', () => {
    const s1 = { pageWidth: 800, pageHeight: 600, pageBackground: '#fff', components: [] }
    buildAndOpen(s1)
    // Second call: random mock always returns 0.123..., need a different id
    // Override random for second call
    Math.random.mockReturnValue(0.987654321)
    buildAndOpen(s1)

    const keys = Object.keys(window.__previewState)
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
    expect(keys[0]).toMatch(/^p1712345678000/)
  })

  it('state 引用正确挂到 __previewState[id]', () => {
    const s = { pageWidth: 1200, pageHeight: 800, pageBackground: '#f0f0f0', components: [{ type: 'text' }] }
    buildAndOpen(s)
    const key = Object.keys(window.__previewState)[0]
    expect(window.__previewState[key]).toBe(s)
  })

  it('调用 window.open 传 hash 路由', () => {
    const s = { pageWidth: 800, pageHeight: 600, pageBackground: '#fff', components: [] }
    buildAndOpen(s)
    expect(window.open).toHaveBeenCalledTimes(1)
    const [url, target] = window.open.mock.calls[0]
    expect(target).toBe('_blank')
    expect(url).toMatch(/^#\/builder\/preview\?id=p/)
  })
})
```

- [ ] **Step 2: 运行测试，确认失败**

```bash
npx vitest run src/__tests__/builder-buildPreview.test.js
```

预期：FAIL — 现有 buildAndOpen 用的是 Blob URL，不会调 `window.open('#/builder/preview?...')`

- [ ] **Step 3: 重写 buildPreview.js**

完全替换 `src/modules/builder/editor/buildPreview.js`：

```js
// src/modules/builder/editor/buildPreview.js
export function buildAndOpen(state) {
  const id = 'p' + Date.now() + Math.random().toString(36).slice(2, 8)
  window.__previewState = window.__previewState || {}
  window.__previewState[id] = state
  window.open('#' + '/builder/preview?id=' + id, '_blank')
}
```

- [ ] **Step 4: 运行测试，确认通过**

```bash
npx vitest run src/__tests__/builder-buildPreview.test.js
```

预期：全部 PASS

- [ ] **Step 5: 确认 EditorCanvas.vue 调用不变**

`EditorCanvas.vue:342` 已经是：
```js
import('./buildPreview.js').then(m => m.buildAndOpen(state))
```

无需改动。

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/buildPreview.js src/__tests__/builder-buildPreview.test.js
git commit -m "feat(map3d): rewrite buildAndOpen to use hash route instead of blob URL

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6: 删除离线底图 plan 文件

**Files:**
- Delete: `docs/superpowers/plans/2026-07-14-map3d-offline-basemap.md`

- [ ] **Step 1: 删除文件**

```bash
rm docs/superpowers/plans/2026-07-14-map3d-offline-basemap.md
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/plans/2026-07-14-map3d-offline-basemap.md
git commit -m "chore(map3d): remove obsolete offline-basemap plan (superseded by route migration)

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 7: 全量测试 + 手动 E2E 验证

**Files:**
- 无新增文件

- [ ] **Step 1: 运行全部测试**

```bash
npx vitest run
```

确认无回归。

- [ ] **Step 2: 运行与 builder 相关的测试子集**

```bash
npx vitest run src/__tests__/builder-*.test.js
```

- [ ] **Step 3: 手动 E2E 清单**

1. `npm run dev` 启动
2. 打开搭建器，拖入"3D 地形图"组件，搜索村庄定位（如"竹塘"选云南普洱）
3. 点"预览" → 新标签页打开
4. **验证以下各项：**
   - URL 是 `http://localhost:5173/#/builder/preview?id=...`，**不是** `blob:` 前缀
   - 页面无 SiteHeader / SiteFooter，纯白 stage
   - Network 面板：天地图 WMTS 请求返回 200（不再 403）
   - Request Header 里 Referer 是 `http://localhost:5173/`
   - 3D 地图正常渲染：底图 + 地形起伏 + 相机飞入 + 范围圆 + 村名标签
   - 鼠标可以旋转/缩放
   - Console 无 `[cesiumScene] init failed` 或 403 报错
5. 关闭预览页 → 编辑页 `window.__previewState` 里对应 id 应已被清理（F12 console 手动查）
6. 手改 URL 里 id 参数为随机字符串 → 显示"预览已失效"
7. 单页放 5 个 map-3d → 第 5 个显示"实例超限，单页最多 4 个 3D 地图"
8. 测试其他组件类型预览正常（text / image / chart / layout-box / flow-box）

- [ ] **Step 4: Commit（如有修复）**

仅当 E2E 发现需要修复的问题时：

```bash
git add <修复的文件>
git commit -m "fix(map3d): E2E corrections for preview route migration

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```
