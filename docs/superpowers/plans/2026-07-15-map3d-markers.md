# Map3D 标记功能 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 3D 地形图预览态上支持用户添加/拖拽/删除标记，每个标记 hover 时弹出子组件静态渲染弹窗，属性面板提供标记列表和子组件编辑。

**Architecture:** 扩展 `amapScene.js` 的 SceneController，新增标记 CRUD + 放置模式 + hover 弹窗方法；`Map3DComponent.vue` 预览态通过 watcher 同步标记数据到 controller；`PropertyPanel.vue` 采用 timeline 同款 View A/B 双视图模式管理标记和编辑子组件。

**Tech Stack:** Vue 3 + Vite + vitest + jsdom + @vue/test-utils + AMap JS API v2 + 现有 timelineRenderer 渲染管道

---

## Global Constraints

- Phase 1 基础上增量开发，不动现有功能
- 标记 Pin 图标统一，不支持自定义
- 弹窗子组件白名单：`text` / `image` / `chart` / `agri-sensor` / `timeline` / `datatable`
- 排除 `layout-box` / `flow-box` / `map-3d`
- 编辑态不显示标记
- 不设标记数量上限
- `_placementMode`、`_selectedChildIndex` 为非持久化字段（`_` 前缀），不入 JSON 存储
- 不改数据库 schema、不写迁移脚本
- 编辑态 zoom 范围 `[15, 18]`，预览态 zoom 范围 `[16, 19]`

---

### Task 1: 导出 `renderChildHtml` 供 `amapScene.js` 使用

**Files:**
- Modify: `src/modules/builder/editor/timelineRenderer.js:17`

**Interfaces:**
- Produces: `export function renderChildHtml(child, w, h)` — 供 `amapScene.js` 生成弹窗 HTML

- [ ] **Step 1: 将 `renderChildHtml` 改为导出函数**

找到 `timelineRenderer.js` 第 17 行：

```js
function renderChildHtml(child, w, h) {
```

改为：

```js
export function renderChildHtml(child, w, h) {
```

其余行不变。

- [ ] **Step 2: 验证无回归**

```bash
npx vitest run src/__tests__/encyclopedia.test.js src/__tests__/villages.test.js
```

timelineRenderer 没有独立测试文件，通过 encyclopedia 和 villages 测试间接覆盖。

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/timelineRenderer.js
git commit -m "refactor(map3d): export renderChildHtml from timelineRenderer for marker popups

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: `amapScene.js` 新增标记管理方法

**Files:**
- Modify: `src/modules/builder/editor/map3d/amapScene.js`
- Modify: `src/__tests__/builder-amapScene.test.js`

**Interfaces:**
- Consumes: `renderChildHtml(child, w, h)` from `timelineRenderer.js`
- Produces: controller 新增 `addMarker` / `removeMarker` / `updateMarker` / `clearMarkers` / `setPlacementMode` / `onMarkerPlaced`

- [ ] **Step 1: 写测试（先红）**

修改 `src/__tests__/builder-amapScene.test.js`，在现有 noop controller 测试之后新增标记方法测试：

```js
// 在文件末尾 describe 块结束前，新增以下测试：

  describe('noop controller — marker methods', () => {
    it('noop controller has addMarker that returns a fake id', async () => {
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: '',
        amapSecurityJsCode: 's',
        onError: () => {},
      })
      expect(typeof ctrl.addMarker).toBe('function')
      expect(typeof ctrl.removeMarker).toBe('function')
      expect(typeof ctrl.updateMarker).toBe('function')
      expect(typeof ctrl.clearMarkers).toBe('function')
      expect(typeof ctrl.setPlacementMode).toBe('function')
      expect(typeof ctrl.onMarkerPlaced).toBe('function')
      // Noop methods should not throw
      const id = ctrl.addMarker({ id: 'm1', lng: 100, lat: 23, child: null, popupWidth: 240, popupHeight: 180 })
      expect(typeof id).toBe('string')
      expect(() => ctrl.removeMarker(id)).not.toThrow()
      expect(() => ctrl.updateMarker(id, { lng: 101, lat: 24, child: null, popupWidth: 240, popupHeight: 180 })).not.toThrow()
      expect(() => ctrl.clearMarkers()).not.toThrow()
      expect(() => ctrl.setPlacementMode(true)).not.toThrow()
      expect(() => ctrl.setPlacementMode(false)).not.toThrow()
      expect(() => ctrl.onMarkerPlaced(() => {})).not.toThrow()
    })

    it('onMarkerPlaced noop does nothing (callback never invoked)', async () => {
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: '',
        amapSecurityJsCode: 's',
        onError: () => {},
      })
      let called = false
      ctrl.onMarkerPlaced(() => { called = true })
      // Noop — callback should never be called since there's no map to click
      expect(called).toBe(false)
    })
  })
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-amapScene.test.js
```

预期：新增测试全部 FAIL（noop controller 缺少新方法）

- [ ] **Step 3: 实现标记管理方法**

修改 `src/modules/builder/editor/map3d/amapScene.js`。

**3a. 顶部新增 import：**

```js
import { renderChildHtml } from '../timelineRenderer.js'
```

**3b. 在 `createScene` 函数内部的 `let _clamping = false` 后面（约第 40 行），新增标记管理状态：**

```js
  // -- 标记管理状态 --
  const _markers = new Map()          // markerId → { marker, overlay, hoverTimer }
  let _placementMode = false
  let _onMarkerPlaced = null
  let _mapClickListener = null
```

**3c. 在 controller 对象的 `destroy()` 方法前面（约第 159 行前），新增标记管理方法：**

```js
      // -- 标记管理 --
      addMarker(markerData) {
        if (_destroyed || !map) return markerData.id || ''
        const { id, lng, lat, child, popupWidth = 240, popupHeight = 180 } = markerData

        // Pin icon（内联 SVG data URI，避免外部图片加载）
        const pinIcon = new window.AMap.Icon({
          image: 'data:image/svg+xml,' + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">' +
            '<path d="M16 0C7.164 0 0 7.164 0 16c0 12 16 24 16 24s16-12 16-24C32 7.164 24.836 0 16 0z" fill="#e74c3c" stroke="#c0392b" stroke-width="1.5"/>' +
            '<circle cx="16" cy="14" r="6" fill="#fff"/>' +
            '</svg>'
          ),
          imageSize: [32, 40],
          imageOffset: [-16, -40], // anchor at bottom center
        })

        const marker = new window.AMap.Marker({
          position: [lng, lat],
          icon: pinIcon,
          offset: [-16, -40],
          draggable: _placementMode,
          zIndex: 100,
        })

        let overlay = null
        let hoverTimer = null

        if (child && child.type) {
          overlay = new window.AMap.CustomOverlay(
            `<div class="m3d-marker-popup" style="
              background:#fff;
              border-radius:12px;
              box-shadow:0 4px 24px rgba(0,0,0,0.18);
              padding:8px;
              box-sizing:border-box;
              overflow:hidden;
              width:${popupWidth}px;
              height:${popupHeight}px;
            ">${renderChildHtml(child, popupWidth - 16, popupHeight - 16)}</div>`,
            {
              position: [lng, lat],
              offset: [-(popupWidth / 2), -48], // above marker
              visible: false,
            }
          )

          // Hover 事件（双向 200ms delay）
          marker.on('mouseover', () => {
            clearTimeout(hoverTimer)
            hoverTimer = setTimeout(() => {
              if (overlay) overlay.show()
            }, 200)
          })
          marker.on('mouseout', () => {
            clearTimeout(hoverTimer)
            hoverTimer = setTimeout(() => {
              if (overlay) overlay.hide()
            }, 200)
          })
        }

        // 拖拽结束 → 通知外部更新位置
        marker.on('dragend', () => {
          const pos = marker.getPosition()
          if (_onMarkerDragged) {
            _onMarkerDragged(id, pos.lng, pos.lat)
          }
        })

        map.add(marker)
        if (overlay) map.add(overlay)

        _markers.set(id, { marker, overlay, hoverTimer })
        return id
      },

      removeMarker(markerId) {
        const entry = _markers.get(markerId)
        if (!entry) return
        clearTimeout(entry.hoverTimer)
        if (entry.overlay) {
          entry.overlay.hide()
          map.remove(entry.overlay)
        }
        map.remove(entry.marker)
        _markers.delete(markerId)
      },

      updateMarker(markerId, newData) {
        this.removeMarker(markerId)
        this.addMarker(newData)
      },

      clearMarkers() {
        for (const [id] of _markers) {
          this.removeMarker(id)
        }
      },

      setPlacementMode(enabled) {
        if (_destroyed || !map) return
        _placementMode = enabled
        map.setStatus({
          dragEnable: !enabled,
          rotateEnable: !enabled,
        })
        // 更新所有标记的拖拽状态
        for (const [, entry] of _markers) {
          entry.marker.setDraggable(enabled)
        }
        // 更新光标
        const containerEl = map.getContainer()
        if (containerEl) {
          containerEl.style.cursor = enabled ? 'crosshair' : ''
        }
      },

      onMarkerPlaced(callback) {
        _onMarkerPlaced = callback
        // 注册/注销地图点击监听
        if (_mapClickListener) {
          map.off('click', _mapClickListener)
          _mapClickListener = null
        }
        if (callback && map) {
          _mapClickListener = (e) => {
            if (_placementMode && _onMarkerPlaced) {
              _onMarkerPlaced({ lng: e.lnglat.lng, lat: e.lnglat.lat })
            }
          }
          map.on('click', _mapClickListener)
        }
      },
```

**3d. 新增 `_onMarkerDragged` 状态变量**（在 `_onMarkerPlaced` 旁边）：

在步骤 3b 中添加的状态变量里，紧挨 `_onMarkerPlaced` 后加：

```js
  let _onMarkerDragged = null
```

**3e. controller 对象新增 `onMarkerDragged` 方法**（放在 `removeMarker` 后面）：

```js
      onMarkerDragged(callback) {
        _onMarkerDragged = callback
      },
```

**3f. 修改 `destroy()` 方法**，在现有销毁逻辑前加一行：

在 `destroy()` 方法体最开头（`if (_destroyed) return` 之后）添加：

```js
        this.clearMarkers()
```

完整 `destroy()` 变为：

```js
      destroy() {
        if (_destroyed) return
        this.clearMarkers()
        _destroyed = true
        // ... 后续原有逻辑不变 ...
```

**3g. 更新 `createNoopController`**，补齐新方法的 noop 实现：

```js
function createNoopController() {
  const noop = () => {}
  return {
    flyTo: noop,
    setLabel: noop,
    setRangeCircle: noop,
    destroy: noop,
    addMarker: (data) => data?.id || '',
    removeMarker: noop,
    updateMarker: noop,
    clearMarkers: noop,
    setPlacementMode: noop,
    onMarkerPlaced: noop,
    onMarkerDragged: noop,
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-amapScene.test.js
```

预期：全部 PASS（包括新增标记方法测试）

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/map3d/amapScene.js src/__tests__/builder-amapScene.test.js
git commit -m "feat(map3d): add marker management methods to amapScene controller

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: `componentFactory.js` 新增 `markers` 默认值

**Files:**
- Modify: `src/modules/builder/editor/componentFactory.js:177-195`
- Modify: `src/__tests__/builder-componentFactory.test.js`

**Interfaces:**
- Produces: `createMap3DComponent()` 返回的 props 含 `markers: []`

- [ ] **Step 1: 写测试（先红）**

读取 `src/__tests__/builder-componentFactory.test.js`，找到 map-3d 相关的断言区块，在 `expect(c.props.thumbnailZoom).toBe(17)` 之后添加：

```js
      // markers
      expect(c.props.markers).toEqual([])
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-componentFactory.test.js
```

预期：新断言 FAIL（`markers` 为 undefined）

- [ ] **Step 3: 实现**

修改 `src/modules/builder/editor/componentFactory.js` 的 `createMap3DComponent` 函数，在 props 对象末尾（`thumbnailZoom: 17,` 之后）添加：

```js
      // 标记
      markers: [],
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-componentFactory.test.js
```

预期：全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/componentFactory.js src/__tests__/builder-componentFactory.test.js
git commit -m "feat(map3d): add markers:[] default to createMap3DComponent

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: `Map3DComponent.vue` 集成标记渲染

**Files:**
- Modify: `src/modules/builder/editor/map3d/Map3DComponent.vue`
- Modify: `src/__tests__/builder-map3d-component.test.js`

**Interfaces:**
- Consumes: `amapScene.js` controller 的标记方法
- Produces: 预览态标记渲染 + 标记数组/放置模式 watcher + `onMarkerPlaced` 回调

- [ ] **Step 1: 更新 mock，写测试（先红）**

修改 `src/__tests__/builder-map3d-component.test.js`。

**1a. 更新 amapScene mock**，加入标记方法 stub：

找到文件顶部 `vi.mock('@/modules/builder/editor/map3d/amapScene.js', () => ({` 块，把返回的 controller 改为：

```js
vi.mock('@/modules/builder/editor/map3d/amapScene.js', () => ({
  createScene: vi.fn(() => {
    const markers = []
    let placedCb = null
    return Promise.resolve({
      flyTo: vi.fn(),
      setLabel: vi.fn(),
      setRangeCircle: vi.fn(),
      destroy: vi.fn(),
      addMarker: vi.fn((data) => { markers.push(data); return data.id }),
      removeMarker: vi.fn(),
      updateMarker: vi.fn(),
      clearMarkers: vi.fn(() => { markers.length = 0 }),
      setPlacementMode: vi.fn(),
      onMarkerPlaced: vi.fn((cb) => { placedCb = cb }),
      onMarkerDragged: vi.fn(),
      _placedCb: () => placedCb,
      _markers: markers,
    })
  }),
}))
```

**1b. 更新 `makeComponent`，props 中加 `markers: []`：**

```js
function makeComponent(overrides = {}) {
  return {
    type: 'map-3d',
    width: 640,
    height: 420,
    props: {
      villageName: '',
      centerLng: null,
      centerLat: null,
      region: '',
      filterProvince: '',
      filterCity: '',
      showRangeCircle: true,
      rangeRadius: 500,
      thumbnailZoom: 17,
      markers: [],
      ...overrides,
    },
  }
}
```

**1c. 在 `describe('Map3DComponent - preview mode')` 块末尾新增测试：**

```js
  it('adds existing markers on scene init', async () => {
    const markers = [
      { id: 'm1', lng: 100, lat: 23, child: null, popupWidth: 240, popupHeight: 180 },
      { id: 'm2', lng: 101, lat: 24, child: { type: 'text', props: { text: 'Hi' } }, popupWidth: 240, popupHeight: 180 },
    ]
    const comp = makeComponent({ centerLng: 100, centerLat: 23, markers })
    mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const result = await createScene.mock.results[createScene.mock.results.length - 1].value
    expect(result.addMarker).toHaveBeenCalledTimes(2)
    expect(result.addMarker).toHaveBeenCalledWith(markers[0])
    expect(result.addMarker).toHaveBeenCalledWith(markers[1])
  })

  it('registers onMarkerPlaced callback that pushes to markers', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23, markers: [] })
    mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const result = await createScene.mock.results[createScene.mock.results.length - 1].value
    expect(result.onMarkerPlaced).toHaveBeenCalled()
    // Invoke the callback directly to test it pushes a marker
    const cb = result.onMarkerPlaced.mock.calls[0][0]
    cb({ lng: 102, lat: 25 })
    expect(comp.props.markers.length).toBe(1)
    expect(comp.props.markers[0].lng).toBe(102)
    expect(comp.props.markers[0].lat).toBe(25)
    expect(comp.props.markers[0].child).toBeNull()
    expect(comp.props.markers[0].popupWidth).toBe(240)
    expect(comp.props.markers[0].popupHeight).toBe(180)
  })

  it('calls setPlacementMode when _placementMode changes', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23 })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const result = await createScene.mock.results[createScene.mock.results.length - 1].value

    comp._placementMode = true
    await nextTick()
    await nextTick()
    expect(result.setPlacementMode).toHaveBeenCalledWith(true)

    comp._placementMode = false
    await nextTick()
    await nextTick()
    expect(result.setPlacementMode).toHaveBeenCalledWith(false)
  })
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-map3d-component.test.js
```

预期：新增 3 个测试 FAIL（Map3DComponent 尚未实现标记逻辑）

- [ ] **Step 3: 实现 `Map3DComponent.vue`**

**3a. 新增 `generateMarkerId` 工具函数**（在 script setup 顶部、props 定义之前）：

```js
let _markerIdCounter = 0
function generateMarkerId() {
  return 'm_' + Date.now().toString(36) + '_' + (++_markerIdCounter)
}
```

**3b. 修改 `initAmapScene` 函数**，在 `sceneController = await createScene(...)` 之后（约第 327 行之后），新增：

```js
    // -- 注册标记放置回调 --
    sceneController.onMarkerPlaced(({ lng, lat }) => {
      const p = comp.value.props
      if (!p.markers) p.markers = []
      p.markers.push({
        id: generateMarkerId(),
        lng,
        lat,
        child: null,
        popupWidth: 240,
        popupHeight: 180,
      })
      pushHistory()
    })

    // -- 注册标记拖拽回调 --
    sceneController.onMarkerDragged((markerId, newLng, newLat) => {
      const p = comp.value.props
      const marker = (p.markers || []).find(m => m.id === markerId)
      if (marker) {
        marker.lng = newLng
        marker.lat = newLat
        pushHistory()
      }
    })

    // -- 渲染已有标记 --
    const existingMarkers = comp.value.props.markers || []
    existingMarkers.forEach(m => sceneController.addMarker(m))
```

**3c. 新增 watchers**（放在 `onUnmounted` 之后的现有 watchers 区域，约第 351 行之后）：

```js
// -- 标记 watchers --
watch(
  () => comp.value.props.markers,
  (newMarkers) => {
    if (props.mode !== 'preview' || !sceneController) return
    // 简单策略：全量同步（标记数量少，性能影响可忽略）
    sceneController.clearMarkers()
    ;(newMarkers || []).forEach(m => sceneController.addMarker(m))
  },
  { deep: true }
)

watch(
  () => comp.value._placementMode,
  (enabled) => {
    if (props.mode !== 'preview' || !sceneController) return
    sceneController.setPlacementMode(!!enabled)
  }
)
```

**注意：** PropertyPanel 通过 `comp._placementMode` 控制放置模式开关，Map3DComponent 的 watcher 将此状态同步到 sceneController。

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-map3d-component.test.js
```

预期：全部 PASS

- [ ] **Step 5: 确认现有 builder 测试无回归**

```bash
npx vitest run src/__tests__/builder-*.test.js
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/map3d/Map3DComponent.vue src/__tests__/builder-map3d-component.test.js
git commit -m "feat(map3d): integrate marker rendering into Map3DComponent preview mode

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: `PropertyPanel.vue` 新增标记管理 UI

**Files:**
- Modify: `src/modules/builder/editor/PropertyPanel.vue`

**Interfaces:**
- Consumes: `editingChild` computed（新增 map-3d 分支）
- Produces: 标记列表 View A + 子组件编辑 View B + `removeMarker` / `onMarkerChildTypeChange` 方法

- [ ] **Step 1: 扩展 `editingChild` computed**

找到 `editingChild` computed（约第 1050 行），在 `if (comp.value.type === 'document')` 分支之后、`if (comp.value.props.children)` 分支之前，新增 map-3d 分支：

```js
  // map-3d: marker child
  if (comp.value.type === 'map-3d') {
    const markers = comp.value.props.markers || []
    return markers[comp.value._selectedChildIndex]?.child || null
  }
```

- [ ] **Step 2: 在 Map3D props 区块末尾新增标记管理模板**

找到 Map3D props 的 `</div>` 结束标签（`thumbnailZoom` 滑块所在的 `pp-section` 结束处），在 `</div>` 之前添加标记管理区块。

**先定位**：搜索 `thumbnailZoom` 所在的区块结束位置。在现有 Map3D 属性区块的 `</div>` 之前插入：

```vue
        <!-- 区块 4: 地图标记 -->
        <h4 class="pp-subtitle" style="margin-top:1rem;">📌 地图标记</h4>

        <!-- View A: 标记列表 -->
        <template v-if="comp._selectedChildIndex == null">
          <div class="pp-field">
            <button
              class="pp-placement-btn"
              :class="{ 'pp-placement-btn--active': comp._placementMode }"
              @click="comp._placementMode = !comp._placementMode; pushHistory()"
            >
              {{ comp._placementMode ? '🔴 退出放置模式' : '📍 进入放置模式' }}
            </button>
          </div>
          <div v-if="(comp.props.markers || []).length === 0" class="pp-hint" style="margin-bottom:0.6rem;">
            暂无标记，开启放置模式后点击地图添加
          </div>
          <div v-for="(m, i) in (comp.props.markers || [])" :key="m.id" class="pp-timeline-row">
            <div class="pp-timeline-fields">
              <span class="pp-marker-index">● #{{ i + 1 }}</span>
              <span class="pp-marker-coords">{{ m.lng.toFixed(2) }}, {{ m.lat.toFixed(2) }}</span>
            </div>
            <div class="pp-tl-child-row">
              <select
                :value="m.child ? (m.child.type === 'chart' ? 'chart:' + (m.child.props.chartType || 'bar') : m.child.type) : ''"
                class="pp-tl-child-select"
                @change="onMarkerChildTypeChange(comp, i, $event.target.value)"
              >
                <option value="">空弹窗</option>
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
                <option value="timeline">时间轴</option>
                <option value="datatable">数据表</option>
              </select>
              <span class="pp-tl-size">
                <input type="number" v-model.number="m.popupWidth" min="100" max="600" class="pp-tl-size-input" title="弹窗宽度" @change="pushHistory()" />
                ×
                <input type="number" v-model.number="m.popupHeight" min="80" max="500" class="pp-tl-size-input" title="弹窗高度" @change="pushHistory()" />
              </span>
              <button
                v-if="m.child"
                class="pp-slot-edit-btn"
                @click="comp._selectedChildIndex = i"
              >编辑</button>
            </div>
            <button class="pp-sr-del" @click="removeMarker(comp, i)">×</button>
          </div>
        </template>

        <!-- View B: 子组件编辑 -->
        <template v-else>
          <button class="pp-back-btn" @click="comp._selectedChildIndex = null">← 返回标记列表</button>

          <div v-if="editingChild" class="pp-child-editor">
            <h4 class="pp-subtitle">{{ childTypeLabel(editingChild) }} - 标记 {{ comp._selectedChildIndex + 1 }}</h4>

            <!-- Child chart props -->
            <div v-if="editingChild.type === 'chart'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" @change="pushHistory()" />
              </div>
              <div class="pp-field">
                <label>图表类型</label>
                <select v-model="editingChild.props.chartType" @change="pushHistory()">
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
                <textarea v-model="editingChild.props.csvText" rows="6" style="font-family:monospace;font-size:12px;" @change="pushHistory()"></textarea>
              </div>
            </div>

            <!-- Child text props -->
            <div v-if="editingChild.type === 'text'">
              <div class="pp-field">
                <label>文本内容</label>
                <textarea v-model="editingChild.props.text" rows="3" @change="pushHistory()"></textarea>
              </div>
              <div class="pp-field">
                <label>字号</label>
                <input type="number" v-model.number="editingChild.props.fontSize" min="8" max="200" @change="pushHistory()" />
              </div>
              <div class="pp-field">
                <label>颜色</label>
                <input type="color" v-model="editingChild.props.color" @change="pushHistory()" />
              </div>
            </div>

            <!-- Child image props -->
            <div v-if="editingChild.type === 'image'">
              <div class="pp-field">
                <label>图片 URL</label>
                <input type="text" v-model="editingChild.props.src" placeholder="https://..." @change="pushHistory()" />
              </div>
              <div class="pp-field">
                <label>填充模式</label>
                <select v-model="editingChild.props.objectFit" @change="pushHistory()">
                  <option value="cover">Cover 裁剪</option>
                  <option value="contain">Contain 完整</option>
                  <option value="fill">Fill 拉伸</option>
                </select>
              </div>
            </div>

            <!-- Child sensor props -->
            <div v-if="editingChild.type === 'agri-sensor'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" @change="pushHistory()" />
              </div>
              <h4 class="pp-subtitle">
                传感器
                <button class="pp-add" @click="addSensor(editingChild); pushHistory()">+ 添加</button>
              </h4>
              <div v-for="(s, si) in editingChild.props.sensors" :key="si" class="pp-timeline-row">
                <div class="pp-timeline-fields">
                  <input type="text" v-model="s.name" placeholder="名称" class="pp-tl-date" @change="pushHistory()" />
                  <input type="number" v-model.number="s.value" placeholder="值" class="pp-tl-title" @change="pushHistory()" />
                  <input type="text" v-model="s.unit" placeholder="单位" style="width:50px;" @change="pushHistory()" />
                </div>
                <select v-model="s.status" style="width:100%;margin-top:4px;" @change="pushHistory()">
                  <option value="normal">正常</option>
                  <option value="warning">警告</option>
                  <option value="error">危险</option>
                </select>
                <button v-if="editingChild.props.sensors.length > 1" class="pp-sr-del" @click="removeSensor(editingChild, si); pushHistory()">×</button>
              </div>
            </div>

            <!-- Child timeline props -->
            <div v-if="editingChild.type === 'timeline'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" @change="pushHistory()" />
              </div>
              <h4 class="pp-subtitle">
                事件列表
                <button class="pp-add" @click="addTimelineEvent(editingChild); pushHistory()">+ 添加事件</button>
              </h4>
              <div v-for="(ev, i) in editingChild.props.events" :key="i" class="pp-timeline-row">
                <div class="pp-timeline-fields">
                  <input type="text" v-model="ev.date" placeholder="日期" class="pp-tl-date" @change="pushHistory()" />
                  <input type="text" v-model="ev.title" placeholder="标题" class="pp-tl-title" @change="pushHistory()" />
                </div>
                <textarea v-model="ev.description" placeholder="描述" rows="2" class="pp-tl-desc" @change="pushHistory()"></textarea>
                <button v-if="editingChild.props.events.length > 1" class="pp-sr-del" @click="removeTimelineEvent(editingChild, i); pushHistory()">×</button>
              </div>
            </div>

            <!-- Child datatable props -->
            <div v-if="editingChild.type === 'datatable'">
              <div class="pp-field">
                <label>标题</label>
                <input type="text" v-model="editingChild.props.title" @change="pushHistory()" />
              </div>
              <div class="pp-field">
                <label>列数：{{ editingChild.props.columns.length }}</label>
                <input type="range" v-model.number="colCount" min="1" max="6" step="1" @change="setColumns(editingChild, colCount); pushHistory()" />
              </div>
              <div v-for="(row, ri) in editingChild.props.rows" :key="'row'+ri" class="pp-timeline-row">
                <div class="pp-timeline-fields">
                  <input
                    v-for="(cell, ci) in editingChild.props.columns"
                    :key="ci"
                    type="text"
                    v-model="editingChild.props.rows[ri][ci]"
                    :placeholder="editingChild.props.columns[ci]"
                    class="pp-tl-date"
                    @change="pushHistory()"
                  />
                </div>
                <button v-if="editingChild.props.rows.length > 1" class="pp-sr-del" @click="removeRow(editingChild, ri); pushHistory()">×</button>
              </div>
              <button class="pp-add-row-btn" @click="addRow(editingChild); pushHistory()">+ 添加行</button>
            </div>
          </div>
        </template>
```

- [ ] **Step 3: 新增 JS 辅助方法**

在 `<script setup>` 区域找到合适位置（如其他 helper 函数附近），新增两个方法：

```js
function removeMarker(comp, index) {
  comp.props.markers.splice(index, 1)
  pushHistory()
}

function onMarkerChildTypeChange(comp, markerIndex, typeVal) {
  if (!typeVal) {
    comp.props.markers[markerIndex].child = null
    return
  }
  const [type, chartType] = typeVal.split(':')
  const child = createEmptyChildComponent(type)
  if (chartType) {
    child.props.chartType = chartType
    child.props.csvText = defaultCsvFor(chartType)
  }
  comp.props.markers[markerIndex].child = child
  pushHistory()
}
```

- [ ] **Step 4: 新增样式**

在 `<style scoped>` 区域末尾，新增标记相关样式：

```css
/* Marker placement button */
.pp-placement-btn {
  width: 100%;
  padding: 0.5rem 0.8rem;
  border: 1px solid #2c7da0;
  border-radius: 8px;
  background: transparent;
  color: #2c7da0;
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 500;
  transition: all 0.15s;
}
.pp-placement-btn:hover {
  background: rgba(44, 125, 160, 0.06);
}
.pp-placement-btn--active {
  background: #e74c3c;
  color: #fff;
  border-color: #e74c3c;
}
.pp-placement-btn--active:hover {
  background: #c0392b;
  border-color: #c0392b;
}

/* Marker index in list */
.pp-marker-index {
  font-size: 0.8rem;
  color: #2c7da0;
  font-weight: 600;
}
.pp-marker-coords {
  font-size: 0.72rem;
  color: #8ea3b2;
  font-family: monospace;
}

/* Back button (View B → View A) */
.pp-back-btn {
  border: none;
  background: none;
  color: #2c7da0;
  cursor: pointer;
  font-size: 0.82rem;
  padding: 0;
  margin-bottom: 0.6rem;
}
.pp-back-btn:hover {
  text-decoration: underline;
}
```

- [ ] **Step 5: 验证编译无错误**

```bash
npx vitest run src/__tests__/builder-componentFactory.test.js src/__tests__/builder-map3d-component.test.js
```

预期：全部 PASS

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/PropertyPanel.vue
git commit -m "feat(map3d): add marker list UI and child editor to PropertyPanel

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: 手动 E2E 验证

**Files:** 无

- [ ] **Step 1: 启动开发环境**

```bash
npm run dev
```

- [ ] **Step 2: 放置标记验证**

1. 打开搭建器
2. 拖入"3D 地形图"组件
3. 用 `VillageSearchField` 搜索村庄并定位
4. 属性面板 → 点击「📍 进入放置模式」
5. 点击"预览"按钮 → 新标签页预览

验证：
- 地图上光标变为十字准星
- 点击地图某处 → 一个红色 Pin 出现在点击位置
- 属性面板标记列表出现新条目（经纬度、空弹窗标签）
- 再次点击地图另一处 → 又一个 Pin 出现（可连续放置）
- 点击「🔴 退出放置模式」→ 光标恢复、地图可拖拽

- [ ] **Step 3: 弹窗验证**

1. 属性面板 → 在标记列表中选择组件类型（如"文本"）
2. 点击编辑按钮 → 输入一些文字
3. 返回标记列表

验证：
- 预览态鼠标移到标记上 → 200ms 后弹窗出现，显示编辑的文字内容
- 鼠标移走 → 200ms 后弹窗消失
- 鼠标快速划过多个标记 → 无闪烁

- [ ] **Step 4: 拖拽验证**

1. 属性面板 → 进入放置模式
2. 预览态拖拽标记到新位置

验证：
- 标记可拖拽移动
- 松开后属性面板经纬度更新

- [ ] **Step 5: 删除验证**

属性面板 → 点击标记的 × 删除按钮

验证：
- 标记从地图消失
- 标记从列表消失

- [ ] **Step 6: 属性面板完整流程验证**

1. 退出放置模式 → 地图正常拖拽/旋转
2. 切换不同子组件类型（chart / image / agri-sensor / timeline / datatable）
3. 每种类型编辑内容后在预览态验证弹窗显示
4. 退出预览 → 编辑态缩略图不显示标记（纯净）

- [ ] **Step 7: 运行全部测试确认无回归**

```bash
npx vitest run
```

预期：全部 PASS

- [ ] **Step 8: Commit（如有修复）**

仅当 E2E 发现需要修复的问题时：

```bash
git add <修复的文件>
git commit -m "fix(map3d): E2E corrections for marker functionality

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
