# Map3D 标记功能 — 设计文档

- 作者：gym + Claude
- 日期：2026-07-15
- 项目：数乡计划 · 乡村数字资源库（DigitalVillageInitiative）
- 阶段：**Phase 2** — 在 Phase 1（高德 API 迁移）基础上增加地理标记能力
- 前置依赖：[Map3D 高德 API 迁移设计](./2026-07-14-map3d-amap-migration-design.md)（需已完成）

---

## 1. 背景与动机

Phase 1 完成了 Cesium+天地图 → 高德 API 的迁移，3D 地形图组件（`map-3d`）可以在预览态稳定呈现 3D 卫星地形。但它目前只能展示一个村庄的中心点——缺少「在地图上标注兴趣点」的能力。

Phase 2 目标：**让用户在地图上自由添加标记，每个标记关联一个搭建器子组件作为 hover 弹窗内容**。用户在地图上看到标记 Pin，鼠标移上去弹出详细信息（文字、图表、传感器数据、时间轴等）。

---

## 2. 范围

### 做什么

- **预览态标记渲染**：在 3D 地图上用 Pin 图标显示标记点
- **放置模式**：属性面板切换开关 → 进入放置模式 → 点击地图放标记 → 可连续放置 → 再次点击开关退出
- **标记拖拽**：放置模式下标记可拖拽移动位置
- **hover 弹窗**：鼠标移入标记 → 显示自定义覆盖物，内容为搭建器子组件的静态 HTML 渲染
- **属性面板标记列表**：紧凑列表管理（增删改）+ 子组件编辑器（复用 timeline 双视图模式）
- **amapScene.js 扩展**：SceneController 新增标记管理方法

### 不做什么

- 不支持自定义标记图标（统一 Pin）
- 标记不显示标签文字
- 弹窗不可交互（静态 HTML，hover 触发，移走即消失）
- 弹窗子组件不支持 `layout-box` / `flow-box` / `map-3d`（仅支持 6 种简单组件）
- 编辑态缩略图上不显示标记
- 不设标记数量上限（后续可加）
- 不改数据库 schema、不写迁移脚本

---

## 3. 数据模型

扩展 `map-3d.props`，新增 `markers` 数组：

```js
props: {
  // -- 现有字段不变 --
  villageName: '',
  centerLng: null,
  centerLat: null,
  region: '',
  filterProvince: '',
  filterCity: '',
  showRangeCircle: true,
  rangeRadius: 500,
  thumbnailZoom: 17,

  // -- 新增 --
  markers: [
    {
      id: 'm_abc123',          // string — 唯一标识（生成用 nanoid 或 Date.now+随机）
      lng: 100.123,            // number — 经度
      lat: 23.456,             // number — 纬度
      child: {                 // object|null — 弹窗子组件（精简引用，只有 type+props）
        type: 'text',
        props: { text: '介绍文字', fontSize: 14, ... }
      },
      popupWidth: 240,         // number — 弹窗宽度 px，默认 240
      popupHeight: 180,        // number — 弹窗高度 px，默认 180
    },
  ],
}
```

**字段说明：**

- `id` — 唯一标识，用于列表 key、删除/更新定位。新建时生成，保存后持久化。
- `lng` / `lat` — 标记地理坐标。放置模式点击地图时获取。
- `child` — 子组件对象（同 timeline `event.child` 模式）。`null` 表示「空弹窗」，标记刚放置时为 `null`，用户通过属性面板选择组件类型后填充。
  - 组件类型白名单：`text` / `image` / `chart` / `agri-sensor` / `timeline` / `datatable`
  - 排除 `layout-box` / `flow-box` / `map-3d`：容器组件在静态 HTML 弹窗中无意义；`map-3d` 防递归
- `popupWidth` / `popupHeight` — 弹窗尺寸。默认 240×180。

**旧数据兼容：**
- 现有 `map-3d` 数据无 `markers` 字段 → 加载时 `markers || []` 兜底
- 同 Phase 1：不改数据库 schema，不写迁移脚本

---

## 4. 交互设计

### 4.1 放置模式

```
属性面板 [放置模式] 按钮  ─toggle→  3D 地图进入放置模式
                                      ├─ 光标变成十字准星 (crosshair)
                                      ├─ 地图拖拽禁用 (dragEnable: false)
                                      ├─ 地图旋转禁用 (rotateEnable: false)
                                      ├─ 现有标记可拖拽 (marker.setDraggable(true))
                                      └─ 点击地图 → 在点击位置放新标记
                                        └─ markers.push({ id, lng, lat, child: null, popupWidth: 240, popupHeight: 180 })
                                          
再次点击 [放置模式] 按钮  ─toggle→  退出放置模式
                                      ├─ 光标恢复默认
                                      ├─ 地图拖拽/旋转恢复
                                      └─ 标记拖拽禁用
```

- 放置模式是持久切换，不自动退出，可连续放置多个标记
- 按钮在属性面板标记列表顶部，高亮态指示当前状态

### 4.2 标记拖拽

- 仅在放置模式下，标记可拖拽（`marker.setDraggable(true)`）
- 拖拽结束时更新标记的 `lng` / `lat`，触发 `pushHistory()`

### 4.3 hover 弹窗

```
鼠标移入标记  ─200ms delay→  显示弹窗 (CustomOverlay)
                              内容 = renderChildHtml(marker.child, popupWidth, popupHeight)
                              
鼠标移出标记  ─200ms delay→  隐藏弹窗
```

- 使用 AMap `CustomOverlay`（非 InfoWindow），支持 hover 触发
- 弹窗内容为静态 HTML 字符串，复用 `timelineRenderer.renderChildHtml` 及其渲染管道
- 双向 200ms 延迟：防抖，避免快速划过时闪烁

### 4.4 属性面板 — 标记列表

```
📌 地图标记                              [🔴 放置模式]
┌─────────────────────────────────────────┐
│ ● #1  100.12, 23.45  [text]     ✏️ 🗑  │
│ ● #2  100.34, 23.56  [chart]    ✏️ 🗑  │
│ ● #3  100.56, 23.67  [空弹窗]    ✏️ 🗑  │
└─────────────────────────────────────────┘
```

- **顶栏**：标题 + 放置模式切换按钮（高亮态 = 放置模式激活）
- **每条标记**：序号圆点 + 经纬度（保留 2 位小数）+ 子组件类型标签 + 编辑按钮 + 删除按钮
- **空弹窗**：`child` 为 `null` 时标签显示"空弹窗"，编辑按钮引导用户选择组件类型
- **编辑按钮**：切换到子组件编辑视图（View B）

### 4.5 属性面板 — 子组件编辑（View B）

与 timeline 完全一致的双视图模式：

```
View A (标记列表)  ──点击编辑按钮→  View B (子组件编辑器)
                                   comp._selectedChildIndex = markerIndex
                                   
View B                              ← 返回 按钮
                                   comp._selectedChildIndex = null
```

- View B 复用现有 `pp-child-editor` 模板（chart / agri-sensor / timeline / datatable / text / image 属性表单已存在）
- `editingChild` computed 新增 map-3d 分支：
  ```js
  if (comp.value.type === 'map-3d') {
    const markers = comp.value.props.markers || []
    return markers[comp.value._selectedChildIndex]?.child || null
  }
  ```

---

## 5. 模块变更

### 5.1 `amapScene.js`（改）

SceneController 新增方法：

```js
/**
 * 添加标记到地图
 * @param {Object} markerData - { id, lng, lat, child, popupWidth, popupHeight }
 * @returns {string} markerId
 * 
 * 内部：创建 AMap.Marker（Pin 图标）+ 绑定 mouseover/mouseout → CustomOverlay 显隐
 *       若 child 为 null，跳过弹窗绑定
 */
addMarker(markerData) → markerId

/**
 * 删除标记
 */
removeMarker(markerId)

/**
 * 更新标记（位置/弹窗内容变更时调用，内部先删后建）
 */
updateMarker(markerId, newData)

/**
 * 清空全部标记（destroy 时调用）
 */
clearMarkers()

/**
 * 切换放置模式
 * @param {boolean} enabled
 * 
 * 内部：设置 cursor、map.setStatus({ dragEnable, rotateEnable })
 *       遍历所有 marker 设置 draggable
 */
setPlacementMode(enabled)

/**
 * 注册放置回调
 * @param {(pos: { lng: number, lat: number }) => void} callback
 * 
 * 放置模式下，地图 click 事件触发此回调（含经纬度）
 */
onMarkerPlaced(callback)
```

**内部实现要点：**

- 标记 → `AMap.Marker`，icon 使用 AMap 默认 Pin 图标（或内联 SVG data URI）
- 弹窗 → `AMap.CustomOverlay`（或直接操作 DOM），内容用 `innerHTML` 注入静态 HTML
- 弹窗 show/hide 带 200ms delay（`setTimeout` + clearTimeout 防抖）
- `renderChildHtml` 从 `timelineRenderer.js` import（或抽取为共享模块）
- 放置模式下地图 click 事件回调 `onMarkerPlaced` 的注册函数
- `destroy()` 中自动调用 `clearMarkers()`

### 5.2 `Map3DComponent.vue`（改）

**预览态新增逻辑：**

```
onMounted (mode='preview' & isLocated)
  ↓
initAmapScene()  // 现有
  ↓
markers.forEach(m => controller.addMarker(m))  // 批量渲染已有标记
  ↓
controller.onMarkerPlaced(({ lng, lat }) => {   // 注册放置回调
  comp.props.markers.push({
    id: generateId(),
    lng, lat,
    child: null,
    popupWidth: 240,
    popupHeight: 180,
  })
  pushHistory()
})
```

**新增 watchers：**

```js
// 标记数组变化 → 全量同步（简单可靠）
watch(
  () => comp.value.props.markers,
  (newMarkers) => {
    if (props.mode !== 'preview' || !sceneController) return
    controller.clearMarkers()
    ;(newMarkers || []).forEach(m => controller.addMarker(m))
  },
  { deep: true }
)

// 放置模式变化
watch(
  () => comp.value._placementMode,
  (enabled) => {
    if (props.mode !== 'preview' || !sceneController) return
    controller.setPlacementMode(enabled)
  }
)
```

**componentFactory 默认值：**
- `createMap3DComponent()` 的 props 初始值新增 `markers: []`

### 5.3 `PropertyPanel.vue`（改）

在现有 Map3D props 区块下方（`thumbnailZoom` 滑块之后），新增标记管理区块：

```vue
<!-- 区块 4: 地图标记 -->
<h4 class="pp-subtitle" style="margin-top:1rem;">📌 地图标记</h4>

<!-- View A: 标记列表 -->
<template v-if="comp._selectedChildIndex == null">
  <div class="pp-field">
    <button
      class="pp-placement-btn"
      :class="{ 'pp-placement-btn--active': comp._placementMode }"
      @click="comp._placementMode = !comp._placementMode"
    >
      {{ comp._placementMode ? '🔴 退出放置模式' : '📍 进入放置模式' }}
    </button>
  </div>
  <div v-if="(comp.props.markers || []).length === 0" class="pp-hint">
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
        <input type="number" v-model.number="m.popupWidth" min="100" max="600" class="pp-tl-size-input" title="弹窗宽度" />
        ×
        <input type="number" v-model.number="m.popupHeight" min="80" max="500" class="pp-tl-size-input" title="弹窗高度" />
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
    <!-- 复用现有的 child editor 模板（chart / agri-sensor / timeline / datatable / text / image） -->
    <!-- 注意：需要确保现有模板的 v-if 条件链能匹配到 map-3d 的 editingChild -->
  </div>
</template>
```

**新增 JS 方法：**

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

**`editingChild` computed 补充：**

```js
// 现有：timeline / document / layout-box / flow-box 分支
// 新增：
if (comp.value.type === 'map-3d') {
  const markers = comp.value.props.markers || []
  return markers[comp.value._selectedChildIndex]?.child || null
}
```

### 5.4 `componentFactory.js`（改）

`createMap3DComponent()` 返回的 props 新增 `markers: []`。

### 5.5 `timelineRenderer.js`（语义不变，仅注记）

`renderChildHtml` 函数当前已支持 `text` / `image` / `chart` / `agri-sensor` / `timeline` / `datatable` 六种类型，与标记弹窗白名单一致。无需修改。

但需确认 `renderChildHtml` 导出可供 `amapScene.js` import。当前它仅在 `renderTimelineMarkup` 内部使用（非 export），需改为 `export function renderChildHtml`。

---

### 5.6 实现注意事项

**`pp-child-editor` 模板复用：** 当前 PropertyPanel 的子组件编辑器模板（chart / agri-sensor / timeline / datatable / text / image 属性表单）分布在 timeline、document、layout-box、flow-box 各自的 View B 区块中，代码存在重复。map-3d 接入时有两种处理方式：

1. **最小改动**：在 map-3d 的 View B 区块中复制一份 child editor 模板（只包含白名单中的 6 种组件类型），与现有模式一致但增加重复
2. **轻度重构**：将 child editor 模板抽取为一个独立的 `<template>` 片段或小组件，所有容器组件（timeline / document / layout-box / flow-box / map-3d）共用

实现阶段根据 child editor 模板的实际重复量决定。优先方案 1（最小改动），如果现有代码重复已经严重则顺带做方案 2 的轻度重构。

**`renderChildHtml` 导出：** 当前为 `timelineRenderer.js` 内部函数，需改为 `export function renderChildHtml`，供 `amapScene.js` import。

---

## 6. Props 映射

| prop | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `markers` | `Array` | `[]` | 标记数组，每项见 §3 数据模型 |
| `_placementMode` | `boolean` | `false` | 非持久化：运行时放置模式开关（保存在组件实例上，不进入 JSON） |
| `_selectedChildIndex` | `number\|null` | `null` | 非持久化：当前编辑的子组件索引（View A/B 切换，同 timeline 模式） |

**注意：** `_placementMode` 和 `_selectedChildIndex` 以 `_` 前缀标记为非持久化字段，保存在 component 实例上，不会序列化到 JSON 存储中。加载时自然不存在，无需兼容处理。

---

## 7. 测试策略

### 7.1 单元测试

**`builder-amapScene.test.js`（改）**
- `addMarker` 无 child → 创建 Marker，不创建 overlay 弹窗
- `addMarker` 有 child → 创建 Marker + 绑定 mouseover/mouseout → overlay 显隐
- `removeMarker` → Marker 从地图移除
- `clearMarkers` → 全部移除
- `setPlacementMode(true)` → 设置 cursor + 禁用 dragEnable/rotateEnable
- `onMarkerPlaced` → 放置模式下地图 click 触发回调，含正确经纬度

**`builder-map3d-component.test.js`（改）**
- `mode='preview'` + 有 markers → 调 `addMarker` 渲染每个标记
- markers 数组变化 → 调 `clearMarkers` + 重新 `addMarker`
- `_placementMode` 变化 → 调 `setPlacementMode`
- `onMarkerPlaced` 回调 → 往 `markers` push 新标记

**`builder-componentFactory.test.js`（改）**
- `createMap3DComponent()` 返回的 props 含 `markers: []`

### 7.2 手动 E2E 验证

1. `npm run dev` 启动
2. 搭建器 → 拖入 3D 地形图组件 → 用 VillageSearchField 定位村庄
3. 属性面板 → 地图标记区块 → 点击「进入放置模式」
4. 预览态地图上点击 → 标记出现在点击位置
5. 属性面板标记列表 → 选择组件类型、编辑子组件内容
6. 预览态 hover 标记 → 弹窗出现，显示子组件内容；移走鼠标 → 弹窗消失
7. 放置模式下拖拽标记 → 标记移动，坐标更新
8. 删除标记 → 标记从地图和列表移除
9. 退出放置模式 → 地图正常拖拽/旋转恢复

---

## 8. 文件变更清单

```
修改:
  src/modules/builder/editor/map3d/amapScene.js           — 新增标记管理方法
  src/modules/builder/editor/map3d/Map3DComponent.vue      — 预览态标记渲染 + watchers
  src/modules/builder/editor/PropertyPanel.vue             — 标记列表 UI + 子组件编辑器
  src/modules/builder/editor/componentFactory.js           — 默认 markers: []
  src/modules/builder/editor/timelineRenderer.js           — export renderChildHtml

测试:
  src/__tests__/builder-amapScene.test.js                  — 新增标记相关测试
  src/__tests__/builder-map3d-component.test.js            — 新增标记集成测试
  src/__tests__/builder-componentFactory.test.js           — markers 默认值断言
```

---

## 9. 依赖与参考

- [Map3D 高德 API 迁移设计](./2026-07-14-map3d-amap-migration-design.md)（Phase 1，前置）
- [Map3D 拖动平移设计](./2026-07-13-map3d-drag-pan-design.md)（编辑态拖动逻辑）
- 时间轴子组件编辑模式（`timelineRenderer.js` + `PropertyPanel.vue` timeline 区块）
