# Map3D 从 Cesium+天地图 迁移到 高德 API — 设计文档

- 作者：gym
- 日期：2026-07-14
- 项目：数乡计划 · 乡村数字资源库（DigitalVillageInitiative）
- 阶段：**Phase 1（本 spec）** — API 技术栈替换，实现基本的 3D 地形图组件功能
- 后续：**Phase 2** — 容器化，支持地理点标注 + 弹窗嵌套搭建器组件（单独 spec）

---

## 1. 背景与动机

现有「3D 地形图」组件基于 **Cesium 1.143 + 天地图 WMTS 影像 + Cesium Ion 全球地形**，在预览页 `#/builder/preview` 上频繁出现「预览页面一片漆黑」的问题。核心症结：

- Cesium Ion 依赖境外服务，国内访问不稳定
- 天地图 WMTS Referer / 密钥白名单配置复杂，历史上多次触发 403
- Cesium 引擎 gzipped 后 3-5MB，首屏加载慢
- 引擎与国内地形数据源解耦困难（无官方 TerrainProvider）

Phase 1 目标：**用高德地图（AMap）API 完全替换 Cesium + 天地图两套技术栈**，让 3D 地形图组件在预览态稳定呈现 3D 卫星地形，同时简化编辑态实现。

---

## 2. 范围

### 做什么

**编辑态（`Map3DComponent.vue` 的 `mode='edit'` 分支）：**
- 用高德「静态地图 API」（`https://restapi.amap.com/v3/staticmap`）替换现有的 canvas 瓦片拼贴
- 从 `<canvas>` + `buildMosaicTiles` 简化为 `<img>` + URL 拼接
- 拖动交互保留（CSS transform 位移 + 松开后新请求 + 双图 `onload` 切换）
- 缩放交互新增（滚轮 / 属性面板输入 + 300ms 去抖 + 双图 `onload` 切换）
- 缩放范围硬性限定 `[15, 18]`，默认 `17`

**村庄搜索（`VillageSearchField.vue`）：**
- 用高德「POI 搜索 API」（`https://restapi.amap.com/v3/place/text`）替换现有的天地图 v2 搜索
- 新建 `amapPoi.js` 承载 `searchVillages / normalizeRegion / PROVINCE_MAP`
- `searchVillages` 保持原函数签名 `{ name, provinceCode, cityKeyword }` → `[{ name, address, lng, lat }]`
- `VillageSearchField.vue` 只改 import 来源，UI 逻辑不动

**预览态（`Map3DComponent.vue` 的 `mode='preview'` 分支）：**
- 用 高德 JS API v2.1Beta + 3D 卫星 + 地形起伏 替换 Cesium
- 中心点村名标签 + 范围圆 + 2.5s 平滑飞入
- 显示地名注记（`AMap.TileLayer.RoadNet`）
- 关闭 3D 建筑白模、关闭默认工具条
- 相机限制：`zoom ∈ [16, 19]`、`pitch ∈ [30°, 75°]`、`rotation` 360° 自由

**配置与清理：**
- 后端 `/api/config` 下发字段调整：新增 `amapJsKey` / `amapWebKey` / `amapSecurityJsCode`；删除 `tiandituKey` / `ionToken`
- 卸载 `cesium` npm 包
- 删除 `cesiumScene.js` + `tianditu.js`
- 属性面板删除废弃字段（`terrainExaggeration` / `defaultHeight` / `defaultPitch` / `minZoomHeight` / `maxZoomHeight`）

### 不做什么（明确留给 Phase 2）

- 不加地理点 marker、不加点击弹窗、不改 map-3d 数据模型（`markers` 数组是 Phase 2）
- 不动预览路由（`/builder/preview`）
- 单页 map-3d 上限保持现状 4 个（Phase 2 改成 1 个）
- 不改 `PreviewStage.vue` / `PreviewComponent.vue`
- 不改数据库 schema、不写迁移脚本

---

## 3. 成功标准

1. 预览页 `#/builder/preview?id=xxx` 打开后正常显示：高德卫星底图 + 3D 地形起伏 + 相机以 60° 俯角 2.5s 飞入到指定村庄 + 村名标签 + 范围圆 + 地名注记
2. 编辑态显示高德静态卫星缩略图，拖动流畅无白屏，缩放范围 `[15, 18]`
3. 首屏 gzipped bundle 明显小于当前 Cesium 版本（预期节省 2-4 MB）
4. Console 无 Cesium / 天地图相关报错、无残留全局变量
5. 现有 `Map3DComponent` 保留的 props 都能映射到高德等价能力；被删除的 props 有明确的兼容策略

---

## 4. 模块分层与目录结构

```
src/modules/builder/editor/map3d/
├─ Map3DComponent.vue      改：edit 分支 <img>；preview 分支 amapScene
├─ VillageSearchField.vue  改：仅替换 import 来源（tianditu.js → amapPoi.js），UI 不动
├─ amapStatic.js           新：静态图 URL 构造 + zoom clamp + 拖动像素换算封装
├─ amapScene.js            新：AMap JS API 3D 场景封装（对应旧 cesiumScene.js）
├─ amapPoi.js              新：高德 POI 搜索封装（承载 searchVillages / normalizeRegion / PROVINCE_MAP）
├─ mapConfig.js            改：删除 tiandituKey/ionToken；加高德三件套
├─ panMath.js              保留：拖动像素 → 经纬度换算（amapStatic 会用到，逻辑不变）
├─ tianditu.js             ⛔ 删除
└─ cesiumScene.js          ⛔ 删除
```

**测试文件（新增/替换）：**

```
src/__tests__/
├─ builder-amapStatic.test.js         新：amapStatic 纯函数
├─ builder-amapScene.test.js          新：amapScene 出错分支（不测实际渲染）
├─ builder-map3d-component.test.js    改：Map3DComponent 组件级测试（覆盖 edit/preview 分支）
├─ builder-cesiumScene.test.js        ⛔ 删除（如有）
└─ builder-tianditu.test.js           ⛔ 删除（如有）
```

**依赖方向（自上而下）：**

```
Map3DComponent.vue（Vue 组件）
  ├─ 依赖 amapStatic.js（编辑态）
  ├─ 依赖 amapScene.js（预览态，动态 import）
  └─ 依赖 mapConfig.js（拿 keys）

amapStatic.js（纯函数模块）
  └─ 依赖 panMath.js

amapScene.js（无 Vue 依赖，动态加载 AMap SDK）
  └─ 依赖 window._AMapSecurityConfig（AMap SDK 全局要求）

mapConfig.js（配置 fetch，模块级单例）
  └─ 依赖后端 /api/map/config
```

---

## 5. 模块接口

### 5.1 `amapStatic.js`（新）

纯函数模块，无副作用，无外部依赖（除 `panMath`）。

```js
/**
 * 构造高德静态地图 URL
 * @param {Object} opts
 * @param {number} opts.lng - 经度
 * @param {number} opts.lat - 纬度
 * @param {number} opts.zoom - 缩放级别（应已 clamp 到 [15, 18]）
 * @param {number} opts.width - 图片宽度（像素）
 * @param {number} opts.height - 图片高度（像素）
 * @param {string} opts.key - 高德 web 服务 key
 * @returns {string} - 完整 URL，含 maptype=satellite
 */
export function buildStaticMapUrl(opts) { ... }

/**
 * 缩放级别 clamp 到 [15, 18]
 */
export function clampZoom(z) { ... }

/**
 * 拖动像素偏移 → 新经纬度
 * 内部委托 panMath.pixelsToLngLat
 * @returns {{ lng: number, lat: number }}
 */
export function computeDragTarget(startLng, startLat, startZoom, dxPx, dyPx) { ... }
```

**边界规则：**
- `zoom` 超出 `[15, 18]` → clamp
- `width` / `height` 上限 1024（高德静态图 API 硬限制），超出时调用方需自行处理（例如 CSS 缩放）
- `key` 为空 → 返回空字符串，让调用方走 `imageFailed` 分支

### 5.2 `amapScene.js`（新）

无 Vue 依赖，动态 script 标签加载 AMap SDK。仅在预览态被 `import()`。

```js
/**
 * 创建 3D 地图场景
 * @param {HTMLElement} container - 挂载容器
 * @param {SceneOpts} opts
 * @returns {Promise<SceneController>}
 *
 * @typedef {Object} SceneOpts
 * @property {number} lng, lat
 * @property {number} defaultZoom          默认 17
 * @property {number} defaultRotation      默认 0°
 * @property {boolean} showRangeCircle     默认 true
 * @property {number} rangeRadius          默认 500 (米)
 * @property {string} villageName          村名标签（可空）
 * @property {string} amapJsKey
 * @property {string} amapSecurityJsCode
 * @property {(err: { type: string, reason?: string }) => void} onError
 *
 * 注：pitch 写死 60°；zoom 限制 [16, 19]；这些常量在 amapScene 内部定义，不通过 opts 暴露。
 *
 * @typedef {Object} SceneController
 * @property {(lng: number, lat: number) => void} flyTo         2.5s 平滑飞入
 * @property {(text: string) => void} setLabel                  更新村名标签文字
 * @property {(show: boolean, radius: number) => void} setRangeCircle
 * @property {() => void} destroy
 */
export async function createScene(container, opts) { ... }
```

**关键实现约束：**
- **`pitch` 固定 60°**：controller **不暴露** `setPitch`（YAGNI）
- **地形起伏**：AMap 内置，`viewMode: '3D'` 打开自动生效，无需额外配置数据源
- **多实例并发安全**：单页最多 4 个 map-3d 组件。`loadAmapSDK` 内部需缓存 loading promise，防止多个 `<script>` 标签同时注入；`window._AMapSecurityConfig` 全局唯一，首次设置后后续实例不再覆写
- **3D 建筑白模**：显式关闭
- **地名注记**：`AMap.TileLayer.RoadNet()` 开启（⚠️ 实施前验证：RoadNet 实质是路网图层，高德 JS API v2 的地名注记可能需通过其他方式叠加，如 `AMap.TileLayer` 的自定义图层或卫星图自带标签；若 RoadNet 不满足需求，改用 `AMap.TileLayer` 加载高德注记瓦片）
- **UI 元素**：不加任何默认插件（无工具条 / 无缩放条 / 无比例尺 / 无切换控件）
- **性能生命周期**：`ResizeObserver` 触发 `map.resize()`；`IntersectionObserver` 不必要（AMap 内部自管渲染循环）；`destroy` 时 `map.destroy()` + `container.innerHTML = ''`

### 5.3 `amapPoi.js`（新）

承载村庄搜索能力，替换 `tianditu.js` 的搜索部分。函数签名与原 `tianditu.js` 保持一致，让 `VillageSearchField.vue` 只需改 import 来源。

```js
export const PROVINCE_MAP = [
  { name: '不限', adcode: '' },
  { name: '北京市', adcode: '110000' },
  // ... 共 35 条（含"不限"+ 34 个省级行政区），adcode 与旧 adminCode 一致（高德也用国标 6 位 adcode）
]

/**
 * 搜索村庄
 * @param {Object} opts
 * @param {string} opts.name - 村名关键字
 * @param {string} [opts.provinceCode] - 省份 adcode，空字符串 = 全国
 * @param {string} [opts.cityKeyword] - 市/区县二次过滤关键字（前端）
 * @returns {Promise<Array<{ name: string, address: string, lng: number, lat: number }>>}
 *
 * 底层：GET https://restapi.amap.com/v3/place/text
 * 参数：keywords=村名 & city=省adcode & citylimit=true & offset=20 & extensions=all
 */
export async function searchVillages({ name, provinceCode = '', cityKeyword = '' }) { ... }

/**
 * 规范化地址字符串为 "省 · 市 · 区/县 · 乡镇"
 * 逻辑与旧 tianditu.normalizeRegion 完全一致（纯字符串处理）
 */
export function normalizeRegion(address) { ... }
```

**边界规则：**
- key 未配置 → 抛错 `Error('高德密钥未配置')`（同旧 tianditu 行为）
- 高德 API 返回 `status !== '1'` → 返回空数组
- 5s 超时（`AbortController`），沿用旧行为

### 5.4 `mapConfig.js`（改）

现有 `fetchMapConfig()` 流程不变（main.js boot 时 await），仅字段替换。

```js
// 现有导出（删除）：
// export function getTiandituKey()
// export function getIonToken()

// 新导出：
export function getAmapJsKey()             // JS API 使用
export function getAmapWebKey()            // 静态图 REST API 使用
export function getAmapSecurityJsCode()    // JS API 安全密钥（AMap v2 强制要求）
```

**推荐实践：** 编辑态和预览态的 key **可以是同一个**（简化配置）。后端 `/api/map/config` 允许 `amapJsKey === amapWebKey`，前端 mapConfig 不做区分。

---

## 6. Map3DComponent.vue 内部数据流

### 6.1 编辑态数据流

**属性变化触发的重新加载：**

```
用户改属性面板（centerLng / centerLat / thumbnailZoom）
  ↓ Vue reactive
computed staticMapUrl = buildStaticMapUrl({ lng, lat, zoom: clampZoom(thumbnailZoom), width, height, key })
  ↓
<img :src="staticMapUrl"> 触发 HTTP GET
  ↓
浏览器请求 https://restapi.amap.com/v3/staticmap?...
  ↓
onload → 双图切换：pendingImg 顶替 activeImg + 重置 CSS transform
```

**拖动交互（策略 3：请求 2× 大图 + CSS transform）：**

```
pointerdown
  → 记录 startClientX/Y + startLng/Lat + startZoom
  → thumbCanvas.setPointerCapture()

pointermove
  → dxCanvas = (clientX - startClientX) / editorState.zoom
  → dyCanvas = (clientY - startClientY) / editorState.zoom
  → <img> style.transform = translate(dx, dy)   // 无请求

pointerup
  → 判断位移 < 3px → cancelPan()
  → 否则：{ lng, lat } = amapStatic.computeDragTarget(...)
  → comp.props.centerLng/Lat = 新值 + pushHistory()
  → 触发 staticMapUrl 重算 → 新请求（后台加载）
  → 新图 onload → 切换到 activeImg + 重置 transform
```

**注意：** "请求 2× 大图" 意味着 `buildStaticMapUrl` 传入的 `width/height` 是 CSS 尺寸的 2 倍（上限 1024×1024），显示时 `<img>` 用 `object-fit: cover` 覆盖容器，拖动时不会露白边。

**注意：** 高德静态图 API 的 `maptype=satellite` 仅返回纯卫星影像，不含地名/道路注记。如需注记叠加，可考虑请求两张静态图（卫星 + 注记）并用 CSS 叠加，或接受当前纯卫星图的体验（Phase 1 不做额外处理，记作已知限制）。

**缩放交互（滚轮 / 属性输入 + 300ms 去抖）：**

```
wheel 事件
  → 累计 delta，映射到 zoom 增量
  → 更新 comp.props.thumbnailZoom = clampZoom(newZoom)
  → 小幅（±1 内）：<img> style.transform = scale(2^Δzoom) 即时反馈
  → 300ms debounce 后 → thumbnailZoom 落地到整数 → 触发新请求
  → 新图 onload → 切换 + 重置 transform 到 1

属性面板输入 zoom 数字
  → clampZoom
  → 300ms debounce → 触发新请求
```

**边界反馈：** 滚到 `zoom = 15` 或 `zoom = 18` 时，视觉无变化（clamp 后 zoom 不变，staticMapUrl 不变，`<img>` 不请求）。用户很快感知到到达边界。

### 6.2 预览态数据流

```
onMounted (mode === 'preview' && isLocated)
  ↓
拿 keys：getAmapJsKey() + getAmapSecurityJsCode()
  ↓ 缺失 → onError('no-amap-key' / 'no-amap-security-code') + 错误覆盖层，退出
  ↓
await import('./amapScene.js')  // 动态 import，避免主 bundle 打包
  ↓
sceneController = await createScene(container, {
  lng, lat,
  defaultZoom, defaultRotation,
  showRangeCircle, rangeRadius, villageName,
  amapJsKey, amapSecurityJsCode,
  onError: (err) => { errorState = err.type; ... }
})
  ↓ 内部：
  ├─ 注入 window._AMapSecurityConfig = { securityJsCode }
  ├─ 动态 script 加载 https://webapi.amap.com/maps?v=2.0&key=...&plugin=AMap.Text,AMap.Circle
  ├─ new AMap.Map(container, { viewMode: '3D', zoom, pitch: 60, rotation: 0, center, ... })
  ├─ addLayer(new AMap.TileLayer.Satellite())
  ├─ addLayer(new AMap.TileLayer.RoadNet())
  ├─ new AMap.Text(...)  村名标签
  ├─ new AMap.Circle(...) 范围圆
  ├─ map.setZoomAndCenter(zoom, [lng, lat], false, 2500)  // 2.5s 飞入
  ├─ ResizeObserver → map.resize()
  └─ 返回 controller
  ↓
watchers 监听 comp.props 变化：
  ├─ centerLng/Lat 变 → sceneController.flyTo()
  ├─ villageName 变 → sceneController.setLabel()
  └─ showRangeCircle / rangeRadius 变 → sceneController.setRangeCircle()

onUnmounted
  ↓
sceneController.destroy()
  ├─ map.destroy()
  ├─ resizeObserver.disconnect()
  └─ container.innerHTML = ''
```

---

## 7. Props 映射（旧 Cesium → 新 AMap）

| 旧 prop | 旧含义 | Phase 1 处理 |
|---------|-------|-------------|
| `centerLng`, `centerLat` | 中心点经纬度 | ✅ 保留，语义不变 |
| `villageName` | 村名标签文字 | ✅ 保留，语义不变 |
| `thumbnailZoom` | 编辑态缩略图 zoom | ✅ 保留，clamp 到 `[15, 18]`；默认 17 |
| `showRangeCircle`, `rangeRadius` | 范围圆显示 / 半径 | ✅ 保留，语义不变 |
| `terrainExaggeration` | Cesium 地形夸张 1-3 | ❌ **删除**——AMap 3D 无等价能力 |
| `defaultHeight` | Cesium 相机高度（米） | ❌ **删除**——AMap 用 `zoom` 而非 height |
| `defaultPitch` | 相机俯角 | ❌ **删除**——写死 60° |
| `minZoomHeight`, `maxZoomHeight` | Cesium 相机高度限制 | ❌ **删除**——改为内部 `minZoom=16, maxZoom=19` |

**属性面板 UI 调整：**
- 删除 `terrainExaggeration` 滑块
- 删除 `defaultHeight` 输入
- 删除 `defaultPitch` 滑块
- 删除 `minZoomHeight` / `maxZoomHeight` 输入
- 保留 `villageName` / `centerLng/Lat`（VillageSearchField 联动）/ `thumbnailZoom` / `showRangeCircle` / `rangeRadius`

**旧数据兼容：**
- 数据库存储：搭建器页面 state 存在 `dossiers.payload` 这一列的 JSON 里，被删除的 props 是 JSON 里的键，不是 SQL 列
- **不改数据库 schema，不写迁移脚本**
- 加载时：新代码只 access 保留字段，废弃字段自然被忽略（"死字段"）
- 保存时：新代码的 `component.props` 不再包含废弃字段，下次保存自动清理
- 结果：旧记录首次编辑保存后自动清理，无需迁移

---

## 8. 错误处理

### 8.1 编辑态

沿用现有 `imageFailed` 机制（`Map3DComponent.vue` 已有 `imageFailed` ref 和错误占位卡）。

| 场景 | 处理 |
|------|------|
| 高德静态图 API 429（配额超限） | `<img> onerror` → `imageFailed = true` → 显示"缩略图暂不可用 · 村名"占位 |
| 400（参数错误 / key 无效） | 同上 |
| 网络断 | 同上 |
| `amapWebKey` 为空 | `buildStaticMapUrl` 返回空字符串 → `<img src="">` 触发 `onerror` → 同上 |

### 8.2 预览态

沿用现有 `errorState` 覆盖层机制（`Map3DComponent.vue` 已有 `errorState` / `errorMessage` / 重试按钮）。

| 场景 | `err.type` | UI 表现 |
|------|-----------|---------|
| `amapJsKey` 未配置 | `no-amap-key` | 覆盖层 + "地图密钥未配置，请联系管理员" + 重试按钮 |
| `amapSecurityJsCode` 未配置 | `no-amap-security-code` | 覆盖层 + "地图安全密钥未配置" |
| AMap SDK script 加载失败（网络 / CDN 挂了） | `sdk-load-failed` | 覆盖层 + "地图 SDK 加载失败" + 重试按钮 |
| AMap 返回 `INVALID_USER_KEY` / `USER_KEY_PLAT_NOMATCH` 等 | `bad-amap-key` | 覆盖层 + "地图密钥无效" |
| WebGL 不支持 | `no-webgl` | 覆盖层 + "浏览器不支持 3D 渲染" |
| 其它初始化异常 | `init-failed` | 覆盖层 + "3D 渲染初始化失败" |

**关键健壮性原则：**
- `amapScene.createScene` 内部 try/catch 兜底，出错时**返回 noop controller**（不抛异常），沿用 `cesiumScene.js` 的模式
- 错误只通过 `onError({ type, reason })` 回调传给 Vue 组件——工具层不直接改 Vue 状态

---

## 9. 测试策略

### 9.1 单元测试（vitest）

**`amapStatic.test.js`（新）**
- `clampZoom(20)` → 18；`clampZoom(10)` → 15；`clampZoom(17)` → 17；`clampZoom(NaN)` → 17（默认）
- `buildStaticMapUrl({ lng: 100, lat: 23, zoom: 17, width: 640, height: 420, key: 'K' })`
  - 返回 URL 含 `location=100,23` / `zoom=17` / `size=640*420` / `maptype=satellite` / `key=K`
- `buildStaticMapUrl` 缺 key → 返回空字符串
- `computeDragTarget` 委托 `panMath.pixelsToLngLat` 正确

**`amapScene.test.js`（新）**
- 无 `amapJsKey` → `onError({ type: 'no-amap-key' })` + 返回 noop controller
- 无 `amapSecurityJsCode` → `onError({ type: 'no-amap-security-code' })`
- SDK script `onerror` 触发 → `onError({ type: 'sdk-load-failed' })`
- **不测试 AMap SDK 实际渲染**（jsdom 无 WebGL；SDK 无法在 jsdom 里初始化）——同现有 `cesiumScene.js` 不测渲染的做法

**`builder-map3d-component.test.js`（改）**
- `mode='edit'` + 无坐标 → 显示"请在属性面板输入村庄名"占位
- `mode='edit'` + 有坐标 → 渲染 `<img>` 且 `src` 包含高德静态图 URL 特征字符串（`restapi.amap.com/v3/staticmap`）
- `mode='edit'` + `<img> onerror` → 显示"缩略图暂不可用"占位
- `mode='preview'` + 无坐标 → 不调 `createScene`
- `mode='preview'` + 有坐标 → 调 `createScene`（用 `vi.mock` 打桩 `amapScene.js`）
- 属性变化 → 触发对应 controller 方法（`flyTo` / `setLabel` / `setRangeCircle` / `setZoomLimits`）

### 9.2 手动 E2E 验证清单

1. `npm run dev` 启动
2. 打开搭建器，拖入"3D 地形图"组件，用 `VillageSearchField` 搜索村庄定位（如"竹塘"选云南普洱）
3. **编辑态验证：**
   - 显示高德静态图缩略图
   - 拖动流畅无白屏（松开瞬间新图无缝顶替）
   - 滚轮缩放范围硬性限定 `[15, 18]`
   - 滚到边界后无变化（clamp 生效）
4. 点"预览" → 新标签页打开
5. **预览态验证：**
   - URL 是 `#/builder/preview?id=...`
   - 页面无 SiteHeader / SiteFooter
   - 卫星底图正常显示（**非黑屏**）
   - 3D 地形起伏可见（山地村庄能看出高程差）
   - 相机 2.5s 平滑飞入到 60° 俯角
   - 显示地名注记（村名 / 道路名 / 乡镇名）
   - 显示中心点村名标签 + 范围圆
   - Console 无报错
6. 鼠标交互：
   - 拖动可平移
   - 滚轮可缩放（限制 `[16, 19]`）
   - 右键拖动可旋转（rotation 360°）+ 调俯角（限制 `[30°, 75°]`）
7. 属性面板 → 预览页联动（预览页保持打开）：
   - 改 `rangeRadius` → 范围圆实时更新
   - 改 `villageName` → 标签实时更新
   - 改 `centerLng/Lat` → 相机飞到新位置
8. 无残留验证：
   - devtools Console 里 `window.Cesium` 应为 `undefined`
   - Network 面板无天地图 `tianditu.gov.cn` 请求、无 `assets.ion.cesium.com` 请求

---

## 10. 依赖与配置变更

### 10.1 npm 依赖

```
移除：
  cesium  (~3-5MB gzipped)

新增：
  无（AMap SDK 通过动态 <script> 标签加载，不进 npm 依赖）
```

### 10.2 后端配置

`server/routes/config.js`（现有路由）需支持从 `process.env` 读取：
- `AMAP_JS_KEY` — 高德 JS API key（预览态用）
- `AMAP_WEB_KEY` — 高德 Web 服务 key（静态图用；允许与 JS Key 相同）
- `AMAP_SECURITY_JS_CODE` — 高德 JS API 安全密钥

`GET /api/config` 响应：

```json
{
  "amapJsKey": "...",
  "amapWebKey": "...",
  "amapSecurityJsCode": "..."
}
```

**移除字段：** `tiandituKey`、`ionToken`

### 10.3 高德控制台配置

- **JS API key**：Web 端服务，配置项目域名白名单（`localhost:5173` 开发 + 生产域名）
- **Web 服务 key**：REST API，无 Referer 限制（服务器可直接使用）
- **安全密钥**：与 JS API key 绑定，AMap v2 强制要求

---

## 11. 分阶段实施建议

Phase 1 实施拆分为以下里程碑（后续 writing-plans 会展开为详细任务）：

1. **后端配置层**：`mapConfig` 路由字段替换 + `.env` 变量
2. **前端 mapConfig.js**：字段替换 + 单元测试
3. **`amapStatic.js`**：新建 + 单元测试
4. **编辑态**：`Map3DComponent.vue` edit 分支重写（`<canvas>` → `<img>` + 拖动策略 3 + 缩放去抖）
5. **`amapScene.js`**：新建 + 单元测试（出错分支）
6. **预览态**：`Map3DComponent.vue` preview 分支切换到 `amapScene`
7. **属性面板**：删除废弃字段 UI
8. **清理**：删除 `cesiumScene.js` + `tianditu.js` + npm 卸载 `cesium`
9. **手动 E2E**：按 §9.2 清单验证

每个里程碑独立可提交、独立可回退。

---

## 12. Phase 2 承接点（本 spec 不实现，仅为衔接）

Phase 2 会在 Phase 1 基础上增加：

- **数据模型变更**：`map-3d.props` 新增 `markers: []`，每个 marker 含 `{ id, lng, lat, icon, label, popup: <搭建器组件> }`
- **单页 map-3d 上限**：从 4 改成 1
- **弹窗渲染**：`AMap.InfoWindow` + Vue Teleport，把 `PreviewComponent` 递归渲染进 InfoWindow 的 DOM 容器
- **`popup.type` 白名单**：允许 `text` / `image` / `chart` / `agri-sensor` / `timeline` / `datatable` / `layout-box` / `flow-box`；禁止递归 `map-3d`
- **嵌套编辑器**：属性面板"编辑弹窗内容"按钮打开小型编辑 Modal（复用 `EditorCanvas` 组件，画布尺寸限定为 popup 宽高）

Phase 1 的接口设计（尤其是 `amapScene.js` 的 controller）应为 Phase 2 预留空间：
- Controller 后续会新增 `addMarker` / `removeMarker` / `openInfoWindow(markerId, domEl)` 等方法
- 现有 controller 方法（`flyTo` / `setLabel` / `setRangeCircle` 等）保持稳定不动

---

## 13. 目录索引（本 spec 相关文件）

**前端**
- 组件：[Map3DComponent.vue](../../src/modules/builder/editor/map3d/Map3DComponent.vue)（改）
- 场景封装：[amapScene.js](../../src/modules/builder/editor/map3d/amapScene.js)（新）
- 静态图工具：[amapStatic.js](../../src/modules/builder/editor/map3d/amapStatic.js)（新）
- 配置：[mapConfig.js](../../src/modules/builder/editor/map3d/mapConfig.js)（改）
- 拖动数学：[panMath.js](../../src/modules/builder/editor/map3d/panMath.js)（不动）
- 属性面板：需定位属性面板文件，删除废弃字段的 UI 输入项（由 writing-plans 阶段展开）

**将被删除**
- ⛔ src/modules/builder/editor/map3d/cesiumScene.js
- ⛔ src/modules/builder/editor/map3d/tianditu.js

**后端**
- 配置路由：`server/routes/mapConfig.js`（或等价路径，由 writing-plans 阶段定位）

**测试**
- src/__tests__/builder-amapStatic.test.js（新）
- src/__tests__/builder-amapScene.test.js（新）
- src/__tests__/builder-map3d-component.test.js（改）

**参考文档**
- [Map3D 预览路由迁移设计](./2026-07-14-map3d-preview-route-migration-design.md)（已完成，本 spec 不改预览路由）
- [村庄 3D 地图组件设计](./2026-07-13-village-3d-map-component-design.md)（原始设计，Cesium 版本）
- [Map3D 拖动平移设计](./2026-07-13-map3d-drag-pan-design.md)（编辑态拖动逻辑参考）
