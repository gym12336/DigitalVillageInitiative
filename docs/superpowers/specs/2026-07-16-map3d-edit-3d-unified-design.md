# Map3D 编辑态与预览态 3D 统一 — 设计文档

- 作者：gym
- 日期：2026-07-16
- 项目：数乡计划 · 乡村数字资源库（DigitalVillageInitiative）
- 分支：feat/builder-websearch-theme
- 阶段：Phase 1.5（在既有 amap 迁移基础上做编辑态统一）

---

## 1. 背景与目标

目前 3D 地图组件在编辑态和预览态使用两套完全不同的渲染方式：

| | 编辑态 | 预览态 |
|---|---|---|
| 渲染 | 高德静态图 API（2D 卫星图） | 高德 JS SDK v2.0（3D WebGL） |
| 交互 | CSS transform 拖拽平移 + 滚轮缩放 | 原生地图旋转/平移/缩放 |
| 标记 | 不可见 | 完整 pin 标记 + hover 弹窗 |
| 范围圈 | 不可见 | 可见 |
| 村名标签 | 不可见 | 可见 |
| 放置模式 | 不支持 | 支持（点击放置标记） |

用户在属性面板配置了标记、范围圈、子组件等内容后，编辑态完全看不到效果，必须切到预览才能验证。编辑和预览体验割裂。

**核心目标：编辑态统一呈现 3D 效果，和预览态共用同一套 AMap JS SDK 3D 渲染，实现所见即所得。**

---

## 2. 范围

### 做什么

**编辑态 3D 化：**
- 编辑态已定位的 map-3d 组件直接加载 AMap JS SDK 3D 场景（`viewMode: '3D'`, `pitch=60°`），删除静态图渲染路径
- 编辑态无 2.5s 飞入动画，直接以最终位姿落位
- 编辑态标记、范围圈、村名标签全部可见
- 放置模式在编辑态即可生效
- hover 弹窗仅在预览态显示，编辑态标记不绑 hover

**AMap 2.0 click 兑底：**
- 放置模式下用 mousedown+mouseup 手写组合替代 `map.on('click')`
- 阈值：`|dLng|+|dLat| < 0.00001` 且 `dt < 300ms`
- `dragend` 后 300ms 内的 mouseup 被丢弃（防误触发）

**单页 map-3d 限制：**
- 从 4 个降到 1 个（提前实施 Phase 2 上限变更）
- `EditorCanvas.addToCanvas('map-3d')` 拦截重复添加

**清理静态图基础设施：**
- 删除 `amapStatic.js`
- 删除 `panMath.js`
- 删除 `src/__tests__/builder-amapStatic.test.js`
- 删除 `Map3DComponent.vue` 里的静态图相关代码（拖动/滚轮/双图切换/imageFailed 分支）
- 从 `map-3d` prop 里删除 `thumbnailZoom` 字段（componentFactory 默认值 + 属性面板 UI，若存在）

### 不做什么

- 不改预览路由 `/builder/preview`
- 不改数据库 schema，不写迁移脚本（`thumbnailZoom` 属于"死字段"，下次保存自动清理）
- 不改属性面板中的标记列表 UI / 子组件编辑器
- 不改 `mapConfig.js` / `.env` / 后端 `/api/config`
- 不改 `VillageSearchField` / `amapPoi.js`
- 不动 controller 接口（`flyTo` / `setLabel` / `setRangeCircle` / `addMarker` 等），预览态代码零改动
- Phase 2 的嵌套编辑器 / popup.type 白名单等留给后续

---

## 3. 成功标准

1. 打开搭建器，拖入 map-3d 组件并用 `VillageSearchField` 定位后：
   - 编辑态立即显示 3D 卫星场景（60° 俯角、村名标签、范围圈可见）
   - 无 2.5s 飞入过渡
2. 属性面板中的 `showRangeCircle` / `rangeRadius` / `villageName` / `centerLng/Lat` 变化在编辑态实时同步
3. 属性面板开启放置模式后：
   - 光标变十字
   - 地图拖拽/旋转禁用
   - 单击地图 → 添加 pin 标记，`markers` 数组更新，`pushHistory`
   - 拖拽结束后立即点击 → 不误触发放置
4. 已添加的标记在编辑态：pin 可见、可拖拽调整位置、无 hover 弹窗
5. 拖入第二个 map-3d 组件被拦截，提示"每页仅可添加 1 个 3D 地图组件"
6. 预览态行为完全不变（回归验证）：飞入动画、hover 弹窗、click 事件保留
7. Console 无相关报错
8. `thumbnailZoom` / 静态图相关代码在仓库中不再存在

---

## 4. 架构总览

`Map3DComponent.vue` 保留为单个组件，`mode` prop 继续区分 `'edit'` / `'preview'`。两种模式共用同一个 `amapScene` 3D 场景后端。

```
Map3DComponent.vue
  ├─ mode='edit'    ──┐
  │                    ├─→ createScene(container, { ..., interactionMode })
  ├─ mode='preview' ──┘        ↓
                        amapScene.js（新增 interactionMode 参数）
                          ├─ 通用：3D 场景、村名标签、范围圈、pin 标记、放置模式、拖拽
                          └─ 按 interactionMode 分流：
                             ├─ 编辑：跳过 2.5s 飞入、不绑 hover 弹窗、mousedown+mouseup click 兑底
                             └─ 预览：2.5s 飞入、绑 hover 弹窗、原 click 事件
```

**目录变化：**

```
src/modules/builder/editor/map3d/
├─ Map3DComponent.vue      改：删除静态图分支，edit 也走 amapScene
├─ VillageSearchField.vue  不动
├─ amapScene.js            改：加 interactionMode 参数
├─ amapPoi.js              不动
├─ mapConfig.js            不动
├─ amapStatic.js           ⛔ 删除
└─ panMath.js              ⛔ 删除
```

**测试目录变化：**

```
src/__tests__/
├─ builder-amapScene.test.js          改：加编辑态用例
├─ builder-map3d-component.test.js    改：删静态图断言，加编辑态 3D 断言
├─ builder-componentFactory.test.js   改：删 thumbnailZoom 默认值断言
└─ builder-amapStatic.test.js         ⛔ 删除
```

---

## 5. 模块接口变化

### 5.1 `amapScene.js` — 加 `interactionMode`

Controller 接口对外**不变**：
- `flyTo(lng, lat)`
- `setLabel(text)`
- `setRangeCircle(show, radius)`
- `addMarker(markerData)`
- `removeMarker(id)`
- `updateMarker(id, newData)`
- `clearMarkers()`
- `setPlacementMode(enabled)`
- `onMarkerPlaced(callback)`
- `onMarkerDragged(callback)`
- `destroy()`

**新增 opts 字段：**
```js
{
  ...现有 opts,
  interactionMode: 'edit' | 'preview',  // 默认 'preview'（向后兼容）
}
```

**按 `interactionMode` 的三处内部差异：**

**A. 飞入动画**
- `preview`：`map.setZoomAndCenter(zoom, [lng, lat], false, 2500)`（现状）
- `edit`：初始 `new AMap.Map({ zoom, center })` 后**跳过** `setZoomAndCenter`；`flyTo` 传 `duration=0`

**B. Marker hover 弹窗**
- `addMarker` 内：`if (interactionMode === 'edit')` → 不创建 `CustomOverlay`，不绑 `mouseover/mouseout`；`_markers.set(id, { marker, overlay: null, hoverTimer: null })`
- 预览态逻辑不动
- `removeMarker` / `clearMarkers` 已能安全处理 `overlay === null`（现有 guard `if (entry.overlay) ...`），无需再改

**C. 放置模式 click 兑底**
- `preview`：保留 `map.on('click')`（现状）
- `edit`：改为 mousedown+mouseup 手写组合
  - `map.on('mousedown', e)` → 记录 `_downState = { lng: e.lnglat.lng, lat: e.lnglat.lat, ts: performance.now() }`
  - `map.on('mouseup', e)` → 判定：
    ```
    if (!_placementMode) return
    if (!_downState) return
    const dLng = Math.abs(e.lnglat.lng - _downState.lng)
    const dLat = Math.abs(e.lnglat.lat - _downState.lat)
    const dt = performance.now() - _downState.ts
    const sinceDragEnd = performance.now() - _lastDragEndTs
    if (dLng + dLat < 0.00001 && dt < 300 && sinceDragEnd > 300) {
      _onMarkerPlaced && _onMarkerPlaced({ lng: e.lnglat.lng, lat: e.lnglat.lat })
    }
    _downState = null
    ```
  - `map.on('dragend', () => { _lastDragEndTs = performance.now() })`
  - 时间用 `performance.now()`（避免 `Date.now` 时钟跳变）

**`onMarkerPlaced(callback)` 内部布线按 `interactionMode` 分流：**
- `preview` → `map.on('click', ...)`（现状）
- `edit` → 装配 mousedown/mouseup/dragend 监听器（如上）
- 装配时若已有旧监听器需先注销（`onMarkerPlaced` 可被多次调用，沿用现有清理逻辑思路）

### 5.2 `Map3DComponent.vue`

**模板：**
- 删除 `mode === 'edit' && isLocated && !imageFailed` 分支（静态图 wrapper + 双图 + 拖动事件）
- 删除 `mode === 'edit' && imageFailed` 分支
- 保留 `mode === 'edit' && !isLocated` 灰色占位分支
- 现容器 `<div v-else-if="mode === 'preview'" ref="cesiumContainer">` 改为 `<div v-else ref="cesiumContainer">`（编辑态已定位、预览态都走这个分支）

**脚本删除项：**
- import：`buildStaticMapUrl` / `clampZoom` / `computeDragTarget`
- 状态：`activeImgSrc` / `pendingImgSrc` / `staticMapUrlBase` / `imageFailed` / `activeImgRef` / `pendingImgRef` / `_currentTransformX/Y/Scale` / `zoomDebounceTimer` / `panState` / `isPanning`
- 函数：`onPanStart` / `onPanMove` / `onPanEnd` / `onPanCancel` / `cancelPan` / `onWheel` / `onPendingImgLoad` / `onPendingImgError` / `onActiveImgError` / `onWindowKeyDown`
- 计算属性：`thumbImgWidth` / `thumbImgHeight` / `activeImgStyle`
- watch：`staticMapUrlBase` 及其内部去抖
- onMounted 里的 `window.addEventListener('keydown', onWindowKeyDown)` 和对应 unmount 清理
- 样式：`.m3d-static-wrapper` / `.m3d-static-img` / `.m3d-static-img--pending`

**脚本改动项：**
- `onMounted`：改成
  ```js
  onMounted(() => {
    if (!isLocated.value) return
    initAmapScene()
  })
  ```
- `initAmapScene`：`createScene` 参数增加 `interactionMode: props.mode`
- 所有 watcher 的守卫从 `if (props.mode !== 'preview' || !sceneController) return` 改为 `if (!sceneController) return`
- `onUnmounted` 保留 `sceneController.destroy()`；删除 `clearTimeout(zoomDebounceTimer)` 和 `cancelPan()` 调用（对应变量已删）
- 加：当 `!isLocated → isLocated` 变化时，若之前无 scene 需初始化。做法：加一个 `watch(isLocated, (v) => { if (v && !sceneController) initAmapScene() })`
- 加：当 `isLocated → !isLocated` 时（用户清空村庄）销毁 scene。做法：同一个 watcher 里若 `!v && sceneController` → `sceneController.destroy(); sceneController = null`

### 5.3 `componentFactory.js` — 删 `thumbnailZoom`

`createMap3DComponent` 默认字段中删除 `thumbnailZoom`。已有画布数据中的 `thumbnailZoom` 自然被忽略（"死字段"）。

### 5.4 `EditorCanvas.vue` — 单页 1 个 map-3d 拦截

`addToCanvas('map-3d')` 入口加拦截：
```js
if (type === 'map-3d' && state.components.some(c => c.type === 'map-3d')) {
  alert('每页仅可添加 1 个 3D 地图组件')
  return
}
```

`alert` 与项目现有交互风格是否一致，实施时按仓库惯例决定用 `alert` 还是自定义提示（不改变行为决策）。

---

## 6. 数据流

### 6.1 定位到显示

```
用户在 VillageSearchField 搜到村庄
  → comp.props.centerLng / centerLat 更新
  → isLocated 变 true
  → watch(isLocated) 触发 initAmapScene（若之前未初始化）
  → createScene(container, { ..., interactionMode: 'edit' })
  → 场景直接以最终位姿落位（无飞入过渡）
```

### 6.2 放置模式

```
用户在属性面板点击放置模式按钮
  → comp._placementMode = !comp._placementMode → pushHistory
  → watch(_placementMode) 触发 sceneController.setPlacementMode(...)
  → amapScene 内部：
      map.setStatus({ dragEnable: false, rotateEnable: false })
      更新所有 marker.setDraggable(true)
      光标改为 crosshair

用户在地图上点击（编辑态）
  → mousedown 记录 _downState
  → mouseup 判定真实点击（阈值内 + 非 dragend 后 300ms 内）
  → _onMarkerPlaced({ lng, lat }) 回调 Map3DComponent
  → comp.props.markers.push({ id, lng, lat, child: null, popupWidth: 240, popupHeight: 180 })
  → pushHistory
  → watch(markers, deep) → clearMarkers + 重新 addMarker
    ↑ 编辑态 addMarker 不绑 hover / 不建 overlay
```

### 6.3 标记拖拽

```
用户拖拽标记 pin
  → marker.on('dragend') → _onMarkerDragged(id, newLng, newLat) 回调
  → Map3DComponent：marker.lng / lat 更新 + pushHistory
```

### 6.4 地图内部相机变化（编辑态）

```
用户在地图内旋转/平移/缩放（放置模式关时）
  → AMap 原生交互，不写回 props（编辑态相机状态是瞬态的）
  → 不 pushHistory
```

`centerLng/Lat` 仅在两种场景更新：
1. `VillageSearchField` 搜索定位
2. 属性面板手动输入坐标

用户在编辑态地图内拖拽/旋转仅改变相机视角，不改变 `centerLng/Lat`。这与预览态一致（预览态也不写回 props）。

---

## 7. 错误处理

错误处理沿用现有 `errorState` 覆盖层机制。编辑态和预览态**完全一致**，覆盖层组件（`m3d-error-overlay`）内的提示语和重试按钮都不变。

| 场景 | `err.type` | UI 表现 |
|------|-----------|---------|
| `amapJsKey` 未配置 | `no-amap-key` | 覆盖层 + 提示 + 重试 |
| `amapSecurityJsCode` 未配置 | `no-amap-security-code` | 覆盖层 + 提示 + 重试 |
| AMap SDK 加载失败 | `sdk-load-failed` | 覆盖层 + 提示 + 重试 |
| Key 无效 | `bad-amap-key` | 覆盖层 + 提示 |
| WebGL 不支持 | `no-webgl` | 覆盖层 + 提示 |
| 其他初始化异常 | `init-failed` | 覆盖层 + 提示 + 重试 |

**没有编辑态特有的降级路径**——3D 场景加载失败时，编辑态和预览态一样显示错误覆盖层（用户明确选择"全部删除静态图基础设施"）。

---

## 8. 边界情况

- **未定位（`isLocated=false`）**：编辑态显示"请在属性面板输入村庄名"灰色占位，不初始化 AMap 场景。用户输入坐标后 `watch(isLocated)` 触发初始化。
- **用户清空村庄**：`watch(isLocated)` 检测到 `true → false`，销毁 sceneController，回到灰色占位。
- **属性面板编辑 marker 的 `popupWidth/Height/child`**：编辑态不显示 hover 弹窗，这些字段的修改在编辑态视觉上不可见。用户切预览态验证效果（可接受的取舍）。
- **`_placementMode` 的持久化**：`_placementMode` 是下划线前缀的瞬态字段，表示当前会话是否在放置模式，不应跨会话保留。当前 `stageEditor.save` 用 `JSON.parse(JSON.stringify(state.components))` 序列化，未过滤下划线字段，`_placementMode` 会被持久化。本次实现在 `save` 层加下划线前缀过滤（`JSON.stringify` 的 replacer 参数或写一个 `sanitizeForSave` 辅助函数），凡是 `key.startsWith('_')` 的字段一律剔除。这样 `_placementMode` 和未来任何 `_foo` 瞬态字段都不会入库。
- **组件在画布上 resize / drag**：AMap 内部 `ResizeObserver` 自动 `map.resize`，无需额外处理。6px 覆盖层机制不变。
- **保存加载往返**：`markers` 数组字段已在预览态跑通，编辑态无新增字段。
- **切换 `mode='edit' ↔ 'preview'`**：Vue 组件卸载触发 `sceneController.destroy()`，重新挂载重建，切换干净。

---

## 9. 测试策略

### 9.1 单元测试变化

**删除文件：**
- `src/__tests__/builder-amapStatic.test.js`

**改 `builder-amapScene.test.js`（新增用例）：**
- `interactionMode='edit'` 下，mousedown+mouseup 阈值内 → 触发 `_onMarkerPlaced`
- mousedown+mouseup 位移超阈值 → 不触发
- mousedown+mouseup 时长超 300ms → 不触发
- `dragend` 后 300ms 内的 mouseup → 被丢弃
- `interactionMode='edit'` 下 `addMarker` 不创建 overlay、不绑 mouseover/mouseout（观察调用与内部状态）
- `interactionMode='edit'` 下 `flyTo` 的 duration 为 0
- `interactionMode='preview'` 下行为不变（回归验证：现有测试保留）

**改 `builder-map3d-component.test.js`：**
- 删除所有 `<img>` 静态图断言
- 删除拖动/滚轮相关断言
- 新增：`mode='edit'` + 有坐标 → 调 `createScene({ interactionMode: 'edit' })`（用 `vi.mock` 打桩）
- 新增：`mode='edit'` + `_placementMode=true` → 调 `setPlacementMode(true)`
- 新增：`mode='edit'` + 属性变化 → 触发对应 controller 方法
- 新增：`mode='edit'` + `isLocated` 从 `true → false` → 触发 `destroy`
- 保留：`mode='edit'` + 无坐标 → 显示占位

**改 `builder-componentFactory.test.js`：**
- 删除 `thumbnailZoom` 默认值断言

**改 `builder-editorCanvas`（若已有测试文件）：** 新增单页 1 个 map-3d 拦截的断言；无则不新增（手动 E2E 覆盖）。

**测试原则不变：** 不测 AMap SDK 实际渲染（jsdom 无 WebGL），仅测调用契约。用 `vi.mock('./amapScene.js')` 打桩，与现状一致。

### 9.2 手动 E2E 验证清单

1. `npm run dev`
2. 打开搭建器，拖入 map-3d 组件
3. 再拖第二个 map-3d → 提示"每页仅可添加 1 个"，不添加
4. `VillageSearchField` 搜到村庄 → **编辑态直接显示 3D 场景**（60° 俯角、卫星底图、村名标签、范围圈），无 2.5s 飞入过渡
5. 地图内旋转/平移/缩放正常
6. 属性面板改 `rangeRadius` / `villageName` / `centerLng/Lat` → 编辑态实时同步
7. 点"进入放置模式" → 光标变十字，地图拖拽/旋转禁用
8. 单击地图 → 出现 pin 标记，`markers` 数组更新
9. **拖动地图后立刻点击 → 不误触发放置**（dragend 兑底验证）
10. **短距离快速点击 → 触发放置**（阈值验证）
11. **长按后松开 → 不触发放置**（dt 阈值验证）
12. 已有标记的 hover → **编辑态无弹窗**（预览态有）
13. 拖动 pin → 位置更新，`pushHistory`
14. 撤销/重做 → 标记增删/位置变化正确回滚
15. 用户清空村庄名 → 编辑态回到灰色占位
16. 点"预览" → 预览态 3D 场景正常，飞入动画 + hover 弹窗 + 标记全部可见（回归验证）
17. Console 无相关报错

---

## 10. 分阶段实施建议

Phase 1.5 实施拆分为以下里程碑（后续 writing-plans 会展开为详细任务）：

1. **`amapScene.js` 扩展**：加 `interactionMode` 参数、mousedown+mouseup click 兑底、编辑态跳过 flyTo 过渡、编辑态 addMarker 不绑 hover
2. **`amapScene.test.js` 新增用例**
3. **`Map3DComponent.vue` 编辑态改造**：删除静态图分支 + 脚本清理 + 传 `interactionMode: 'edit'` + watch(isLocated) 生命周期
4. **`Map3DComponent.vue` 相关测试更新**
5. **`componentFactory.js` 删 `thumbnailZoom` 字段** + 测试更新
6. **`EditorCanvas.vue` 单页 1 个 map-3d 拦截**
7. **删除 `amapStatic.js` / `panMath.js` / `builder-amapStatic.test.js`**
8. **手动 E2E** 按 §9.2 清单验证

每个里程碑独立可提交、独立可回退。顺序：先扩展 `amapScene`（不改现有行为），再切换 `Map3DComponent`（触发编辑态 3D），最后清理死代码。

---

## 11. 目录索引

**前端**
- 组件：[Map3DComponent.vue](../../../src/modules/builder/editor/map3d/Map3DComponent.vue)（改）
- 场景封装：[amapScene.js](../../../src/modules/builder/editor/map3d/amapScene.js)（改）
- 组件工厂：[componentFactory.js](../../../src/modules/builder/editor/componentFactory.js)（改，删 `thumbnailZoom`）
- 编辑画布：[EditorCanvas.vue](../../../src/modules/builder/editor/EditorCanvas.vue)（改，加 1 个 map-3d 拦截）

**将被删除**
- ⛔ [amapStatic.js](../../../src/modules/builder/editor/map3d/amapStatic.js)
- ⛔ [panMath.js](../../../src/modules/builder/editor/map3d/panMath.js)
- ⛔ [builder-amapStatic.test.js](../../../src/__tests__/builder-amapStatic.test.js)

**测试**
- [builder-amapScene.test.js](../../../src/__tests__/builder-amapScene.test.js)（改）
- [builder-map3d-component.test.js](../../../src/__tests__/builder-map3d-component.test.js)（改）
- [builder-componentFactory.test.js](../../../src/__tests__/builder-componentFactory.test.js)（改）

**参考文档**
- [Map3D Amap 迁移设计（Phase 1）](./2026-07-14-map3d-amap-migration-design.md)
