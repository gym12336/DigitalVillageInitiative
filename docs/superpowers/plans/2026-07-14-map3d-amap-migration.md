# Map3D 从 Cesium+天地图 迁移到高德 API — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用高德地图 API 完全替换 Cesium + 天地图两套技术栈，使 3D 地形图组件的编辑态（静态图缩略图）和预览态（3D 卫星地形）稳定运行，并彻底弃用天地图。

**Architecture:** 新增 `amapStatic.js`（静态图 URL 构造）、`amapScene.js`（AMap 3D 场景封装）、`amapPoi.js`（高德 POI 搜索）三个模块；修改 `Map3DComponent.vue` 的 edit/preview 两分支；删除 `cesiumScene.js` + `tianditu.js` + `cesium` npm 包；后端 `/api/config` 从下发天地图 key 改为下发高德 key。

**Tech Stack:** Vue 3 + Vite + vitest + jsdom + @vue/test-utils + AMap JS API v2.1Beta + AMap 静态图 REST API + AMap POI 搜索 REST API

## Global Constraints

- 路由模式保持 `createWebHashHistory`，不改 router 模式
- 预览页隐藏 SiteHeader 和 SiteFooter（已由 `App.vue` 的 `isPreviewRoute` 处理）
- 单页 map-3d 上限保持 4 个（Phase 2 再改成 1 个）
- pitch 写死 60°，不暴露给属性面板
- 编辑态 zoom 范围 `[15, 18]`，默认 17
- 预览态 zoom 范围 `[16, 19]`，默认 17
- 中心点标注不要，只保留村名标签 + 范围圆
- 3D 建筑白模关闭
- 地名注记（RoadNet）开启
- 属性面板删除 `terrainExaggeration` / `defaultHeight` / `defaultPitch` / `minZoomHeight` / `maxZoomHeight`
- 旧 props 兼容：不改数据库 schema、不写迁移脚本；加载时静默忽略、保存时自然清理
- `VillageSearchField.vue` 只改 import 来源，UI 逻辑不动

---

### Task 1: 后端 `/api/config` 字段替换

**Files:**
- Modify: `server/routes/config.js`

**Interfaces:**
- Produces: `GET /api/config` 返回 `{ amapJsKey, amapWebKey, amapSecurityJsCode }`（替代旧 `tiandituKey` + `ionToken`）
- 环境变量：`AMAP_JS_KEY` / `AMAP_WEB_KEY` / `AMAP_SECURITY_JS_CODE`

- [ ] **Step 1: 修改 `server/routes/config.js`**

```js
import { Router } from 'express'

export function makeConfigRouter() {
  const router = Router()

  router.get('/', (_req, res) => {
    res.json({
      amapJsKey: process.env.AMAP_JS_KEY || '',
      amapWebKey: process.env.AMAP_WEB_KEY || '',
      amapSecurityJsCode: process.env.AMAP_SECURITY_JS_CODE || '',
    })
  })

  return router
}
```

- [ ] **Step 2: 验证后端**

启动 `npm run dev`，访问 `http://localhost:5173/api/config`。预期返回 JSON 含 `amapJsKey` / `amapWebKey` / `amapSecurityJsCode`，不含 `tiandituKey` / `ionToken`。

- [ ] **Step 3: Commit**

```bash
git add server/routes/config.js
git commit -m "feat(map3d): replace tianditu/ion config fields with AMap keys

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 2: 前端 `mapConfig.js` 字段替换

**Files:**
- Modify: `src/modules/builder/editor/map3d/mapConfig.js`

**Interfaces:**
- Consumes: 后端 `GET /api/config` 返回的 `amapJsKey` / `amapWebKey` / `amapSecurityJsCode`
- Produces: `getAmapJsKey()` / `getAmapWebKey()` / `getAmapSecurityJsCode()`
- 删除: `getTiandituKey()` / `getIonToken()`

- [ ] **Step 1: 改写 `mapConfig.js`**

```js
// src/modules/builder/editor/map3d/mapConfig.js

let _amapJsKey = ''
let _amapWebKey = ''
let _amapSecurityJsCode = ''
let _fetched = false

export async function fetchMapConfig() {
  if (_fetched) return
  try {
    const res = await fetch('/api/config')
    if (res.ok) {
      const data = await res.json()
      _amapJsKey = data.amapJsKey || ''
      _amapWebKey = data.amapWebKey || ''
      _amapSecurityJsCode = data.amapSecurityJsCode || ''
    }
  } catch (e) {
    console.warn('[map3d] 获取密钥配置失败，地图功能将受限:', e)
  }
  _fetched = true
}

export function getAmapJsKey() {
  return _amapJsKey
}

export function getAmapWebKey() {
  return _amapWebKey
}

export function getAmapSecurityJsCode() {
  return _amapSecurityJsCode
}
```

- [ ] **Step 2: Commit**

```bash
git add src/modules/builder/editor/map3d/mapConfig.js
git commit -m "feat(map3d): switch mapConfig to AMap keys

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 3: 新建 `amapStatic.js` 纯函数模块

**Files:**
- Create: `src/modules/builder/editor/map3d/amapStatic.js`
- Create: `src/__tests__/builder-amapStatic.test.js`

**Interfaces:**
- Produces: `buildStaticMapUrl(opts)` / `clampZoom(z)` / `computeDragTarget(startLng, startLat, startZoom, dxPx, dyPx)`
- Consumes: `panMath.js` 的 `pixelsToLngLat`

- [ ] **Step 1: 写测试（先红）**

新建 `src/__tests__/builder-amapStatic.test.js`：

```js
import { describe, it, expect } from 'vitest'
import { buildStaticMapUrl, clampZoom, computeDragTarget } from '@/modules/builder/editor/map3d/amapStatic.js'

describe('clampZoom', () => {
  it('clamps above 18 to 18', () => {
    expect(clampZoom(20)).toBe(18)
    expect(clampZoom(18.5)).toBe(18)
  })

  it('clamps below 15 to 15', () => {
    expect(clampZoom(10)).toBe(15)
    expect(clampZoom(14.9)).toBe(15)
  })

  it('passes through values in range', () => {
    expect(clampZoom(15)).toBe(15)
    expect(clampZoom(17)).toBe(17)
    expect(clampZoom(18)).toBe(18)
  })

  it('returns 17 for NaN', () => {
    expect(clampZoom(NaN)).toBe(17)
  })
})

describe('buildStaticMapUrl', () => {
  it('builds correct URL with all params', () => {
    const url = buildStaticMapUrl({
      lng: 100.123,
      lat: 23.456,
      zoom: 17,
      width: 640,
      height: 420,
      key: 'test-key',
    })
    expect(url).toContain('https://restapi.amap.com/v3/staticmap')
    expect(url).toContain('location=100.123,23.456')
    expect(url).toContain('zoom=17')
    expect(url).toContain('size=640*420')
    expect(url).toContain('maptype=satellite')
    expect(url).toContain('key=test-key')
  })

  it('returns empty string when key is empty', () => {
    const url = buildStaticMapUrl({
      lng: 100, lat: 23, zoom: 17, width: 640, height: 420, key: '',
    })
    expect(url).toBe('')
  })
})

describe('computeDragTarget', () => {
  it('returns same lng/lat for zero displacement', () => {
    const result = computeDragTarget(100, 23, 17, 0, 0)
    expect(result.lng).toBe(100)
    expect(result.lat).toBe(23)
  })

  it('returns shifted lng/lat for non-zero displacement', () => {
    const result = computeDragTarget(100, 23, 17, 10, -5)
    expect(typeof result.lng).toBe('number')
    expect(typeof result.lat).toBe('number')
    // Non-zero displacement should produce non-zero deltas
    expect(result.lng).not.toBe(100)
    expect(result.lat).not.toBe(23)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-amapStatic.test.js
```

预期：全部 FAIL（文件不存在）

- [ ] **Step 3: 实现 `amapStatic.js`**

新建 `src/modules/builder/editor/map3d/amapStatic.js`：

```js
// src/modules/builder/editor/map3d/amapStatic.js
import { pixelsToLngLat } from './panMath.js'

const STATIC_MAP_BASE = 'https://restapi.amap.com/v3/staticmap'

export function clampZoom(z) {
  if (typeof z !== 'number' || Number.isNaN(z)) return 17
  return Math.min(18, Math.max(15, Math.round(z)))
}

export function buildStaticMapUrl({ lng, lat, zoom, width, height, key }) {
  if (!key) return ''
  const z = clampZoom(zoom)
  const w = Math.min(Math.round(width), 1024)
  const h = Math.min(Math.round(height), 1024)
  return `${STATIC_MAP_BASE}?location=${lng},${lat}&zoom=${z}&size=${w}*${h}&maptype=satellite&key=${key}`
}

export function computeDragTarget(startLng, startLat, startZoom, dxPx, dyPx) {
  const { dLng, dLat } = pixelsToLngLat(dxPx, dyPx, startLat, startZoom)
  return { lng: startLng + dLng, lat: startLat + dLat }
}
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-amapStatic.test.js
```

预期：全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/map3d/amapStatic.js src/__tests__/builder-amapStatic.test.js
git commit -m "feat(map3d): add amapStatic.js with clampZoom, buildStaticMapUrl, computeDragTarget

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 4: 新建 `amapPoi.js` — 高德 POI 搜索

**Files:**
- Create: `src/modules/builder/editor/map3d/amapPoi.js`
- Create: `src/__tests__/builder-amapPoi.test.js`
- Modify: `src/modules/builder/editor/map3d/VillageSearchField.vue`（仅改 import）

**Interfaces:**
- Produces: `searchVillages({ name, provinceCode, cityKeyword })` → `Promise<Array<{ name, address, lng, lat }>>`
- Produces: `PROVINCE_MAP` — 34 省市 adcode 映射
- Produces: `normalizeRegion(address)` → string
- Consumes: `mapConfig.getAmapWebKey()`
- 修改: `VillageSearchField.vue` import 从 `'./tianditu.js'` 改为 `'./amapPoi.js'`

- [ ] **Step 1: 写测试**

新建 `src/__tests__/builder-amapPoi.test.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'

// mock mapConfig
vi.mock('@/modules/builder/editor/map3d/mapConfig.js', () => ({
  getAmapWebKey: vi.fn(() => 'test-key'),
}))

import { PROVINCE_MAP, normalizeRegion } from '@/modules/builder/editor/map3d/amapPoi.js'

describe('PROVINCE_MAP', () => {
  it('has first entry as "不限" with empty adminCode', () => {
    expect(PROVINCE_MAP[0]).toEqual({ name: '不限', adminCode: '' })
  })

  it('has 35 entries (1 不限 + 34 省级行政区)', () => {
    expect(PROVINCE_MAP).toHaveLength(35)
  })

  it('all entries have name and adminCode', () => {
    for (const entry of PROVINCE_MAP) {
      expect(typeof entry.name).toBe('string')
      expect(typeof entry.adminCode).toBe('string')
    }
  })
})

describe('normalizeRegion', () => {
  it('returns empty string for empty input', () => {
    expect(normalizeRegion('')).toBe('')
  })

  it('formats "云南省普洱市澜沧拉祜族自治县竹塘乡"', () => {
    const result = normalizeRegion('云南省普洱市澜沧拉祜族自治县竹塘乡')
    expect(result).toContain('云南省')
    expect(result).toContain('普洱市')
    expect(result).toContain('澜沧拉祜族自治县')
    expect(result).toContain('竹塘乡')
  })

  it('returns original string when parsing fails', () => {
    expect(normalizeRegion('未知地址')).toBe('未知地址')
  })
})

describe('searchVillages', () => {
  it('throws when amapWebKey is empty', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('')
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    await expect(searchVillages({ name: '竹塘村' })).rejects.toThrow('高德密钥未配置')
  })

  it('returns empty array when API response status is not 1', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('test-key')
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ status: '0', pois: [] }) })
    )
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    const result = await searchVillages({ name: '竹塘村' })
    expect(result).toEqual([])
  })

  it('returns empty array when API call fails', async () => {
    const { getAmapWebKey } = await import('@/modules/builder/editor/map3d/mapConfig.js')
    getAmapWebKey.mockReturnValue('test-key')
    global.fetch = vi.fn(() => Promise.reject(new Error('network')))
    const { searchVillages } = await import('@/modules/builder/editor/map3d/amapPoi.js')
    const result = await searchVillages({ name: '竹塘村' })
    expect(result).toEqual([])
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-amapPoi.test.js
```

预期：全部 FAIL（文件不存在）

- [ ] **Step 3: 实现 `amapPoi.js`**

新建 `src/modules/builder/editor/map3d/amapPoi.js`：

```js
// src/modules/builder/editor/map3d/amapPoi.js
import { getAmapWebKey } from './mapConfig.js'

export const PROVINCE_MAP = [
  { name: '不限', adminCode: '' },
  { name: '北京市', adminCode: '110000' },
  { name: '天津市', adminCode: '120000' },
  { name: '河北省', adminCode: '130000' },
  { name: '山西省', adminCode: '140000' },
  { name: '内蒙古自治区', adminCode: '150000' },
  { name: '辽宁省', adminCode: '210000' },
  { name: '吉林省', adminCode: '220000' },
  { name: '黑龙江省', adminCode: '230000' },
  { name: '上海市', adminCode: '310000' },
  { name: '江苏省', adminCode: '320000' },
  { name: '浙江省', adminCode: '330000' },
  { name: '安徽省', adminCode: '340000' },
  { name: '福建省', adminCode: '350000' },
  { name: '江西省', adminCode: '360000' },
  { name: '山东省', adminCode: '370000' },
  { name: '河南省', adminCode: '410000' },
  { name: '湖北省', adminCode: '420000' },
  { name: '湖南省', adminCode: '430000' },
  { name: '广东省', adminCode: '440000' },
  { name: '广西壮族自治区', adminCode: '450000' },
  { name: '海南省', adminCode: '460000' },
  { name: '重庆市', adminCode: '500000' },
  { name: '四川省', adminCode: '510000' },
  { name: '贵州省', adminCode: '520000' },
  { name: '云南省', adminCode: '530000' },
  { name: '西藏自治区', adminCode: '540000' },
  { name: '陕西省', adminCode: '610000' },
  { name: '甘肃省', adminCode: '620000' },
  { name: '青海省', adminCode: '630000' },
  { name: '宁夏回族自治区', adminCode: '640000' },
  { name: '新疆维吾尔自治区', adminCode: '650000' },
  { name: '香港特别行政区', adminCode: '810000' },
  { name: '澳门特别行政区', adminCode: '820000' },
  { name: '台湾省', adminCode: '710000' },
]

const SEARCH_TIMEOUT = 5000
const AMAP_POI_URL = 'https://restapi.amap.com/v3/place/text'

export async function searchVillages({ name, provinceCode = '', cityKeyword = '' }) {
  const key = getAmapWebKey()
  if (!key) {
    throw new Error('高德密钥未配置')
  }

  const params = new URLSearchParams({
    keywords: name,
    types: '190000',         // 地名地址 POI 大类
    offset: '20',
    extensions: 'all',
    key,
  })

  if (provinceCode) {
    // citylimit=true 时 city 字段限定 adcode 范围内搜索
    params.set('city', provinceCode)
    params.set('citylimit', 'true')
  } else {
    params.set('city', '全国')
  }

  const url = `${AMAP_POI_URL}?${params.toString()}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT)

  let data
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) {
      throw new Error(`高德 POI 搜索返回 ${res.status}`)
    }
    data = await res.json()
  } finally {
    clearTimeout(timer)
  }

  if (!data || data.status !== '1' || !Array.isArray(data.pois)) {
    return []
  }

  let results = data.pois
    .filter(poi => poi.location)
    .map(poi => {
      const [lng, lat] = poi.location.split(',').map(Number)
      return {
        name: poi.name || '',
        address: poi.address || '',
        lng,
        lat,
      }
    })

  if (cityKeyword && cityKeyword.trim()) {
    const kw = cityKeyword.trim()
    results = results.filter(r => r.address.includes(kw))
  }

  return results
}

export function normalizeRegion(address) {
  if (!address) return ''
  const parts = []
  const match = address.match(
    /^(.+?(?:省|自治区|特别行政区|市))?(.+?(?:市|自治州|地区|盟))?(.+?(?:县|区|自治县|县级市|旗))?(.+?(?:乡|镇|街道))?$/
  )
  if (match) {
    if (match[1]) parts.push(match[1])
    if (match[2]) parts.push(match[2])
    if (match[3]) parts.push(match[3])
    if (match[4]) parts.push(match[4])
  }
  return parts.length > 0 ? parts.join(' · ') : address
}
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-amapPoi.test.js
```

预期：全部 PASS

- [ ] **Step 5: 修改 `VillageSearchField.vue` 的 import**

找到第 68 行：
```js
import { searchVillages, normalizeRegion, PROVINCE_MAP } from './tianditu.js'
```

改为：
```js
import { searchVillages, normalizeRegion, PROVINCE_MAP } from './amapPoi.js'
```

其他行不动。

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/map3d/amapPoi.js src/__tests__/builder-amapPoi.test.js src/modules/builder/editor/map3d/VillageSearchField.vue
git commit -m "feat(map3d): add amapPoi.js, switch VillageSearchField to AMap POI search

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 5: 新建 `amapScene.js` — AMap 3D 场景封装

**Files:**
- Create: `src/modules/builder/editor/map3d/amapScene.js`
- Create: `src/__tests__/builder-amapScene.test.js`

**Interfaces:**
- Produces: `createScene(container, opts)` → `Promise<SceneController>`
- Produces: `SceneController` — 含 `flyTo(lng, lat)` / `setLabel(text)` / `setRangeCircle(show, radius)` / `destroy()`
- Consumes: `window._AMapSecurityConfig`（AMap v2 强制）
- Consumer: `Map3DComponent.vue`（Task 6）

- [ ] **Step 1: 写测试（出错分支 + noop controller）**

新建 `src/__tests__/builder-amapScene.test.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'

function fakeContainer() {
  return document.createElement('div')
}

describe('createScene', () => {
  let createScene

  beforeEach(async () => {
    vi.resetModules()
    // Stub global fetch for SDK script loading — never actually load
    const mod = await import('@/modules/builder/editor/map3d/amapScene.js')
    createScene = mod.createScene
  })

  it('returns noop controller when amapJsKey is empty', async () => {
    let err = null
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: '',
      amapSecurityJsCode: 's',
      onError: (e) => { err = e },
    })
    expect(err.type).toBe('no-amap-key')
    // noop controller should have all methods
    expect(typeof ctrl.flyTo).toBe('function')
    expect(typeof ctrl.setLabel).toBe('function')
    expect(typeof ctrl.setRangeCircle).toBe('function')
    expect(typeof ctrl.destroy).toBe('function')
    // noop methods should not throw
    expect(() => ctrl.flyTo(100, 23)).not.toThrow()
    expect(() => ctrl.setLabel('x')).not.toThrow()
    expect(() => ctrl.setRangeCircle(true, 500)).not.toThrow()
    expect(() => ctrl.destroy()).not.toThrow()
  })

  it('returns noop controller when amapSecurityJsCode is empty', async () => {
    let err = null
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k',
      amapSecurityJsCode: '',
      onError: (e) => { err = e },
    })
    expect(err.type).toBe('no-amap-security-code')
    expect(typeof ctrl.destroy).toBe('function')
  })

  it('returns noop controller and catches init exceptions', async () => {
    let err = null
    // destroy container before createScene to cause init failure
    const container = fakeContainer()
    const ctrl = await createScene(container, {
      lng: 100, lat: 23,
      amapJsKey: 'k',
      amapSecurityJsCode: 's',
      onError: (e) => { err = e },
    })
    // AMap SDK can't load in jsdom → should trigger onError via SDK load failure
    // or fall through to other error path; either way controller should be safe
    expect(typeof ctrl.flyTo).toBe('function')
    expect(typeof ctrl.destroy).toBe('function')
    expect(() => ctrl.destroy()).not.toThrow()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-amapScene.test.js
```

预期：全部 FAIL（文件不存在）

- [ ] **Step 3: 实现 `amapScene.js`**

新建 `src/modules/builder/editor/map3d/amapScene.js`：

```js
// src/modules/builder/editor/map3d/amapScene.js
// AMap v2.1Beta 3D 地图场景封装。无 Vue 依赖，动态加载 AMap SDK。

const AMAP_SDK_URL = 'https://webapi.amap.com/maps?v=2.0'

const PITCH = 60
const MIN_ZOOM = 16
const MAX_ZOOM = 19
const FLY_DURATION = 2500

export async function createScene(container, opts) {
  // 1. 密钥校验
  if (!opts.amapJsKey) {
    const err = { type: 'no-amap-key', reason: '高德 JS API Key 未配置' }
    opts.onError && opts.onError(err)
    return createNoopController()
  }

  if (!opts.amapSecurityJsCode) {
    const err = { type: 'no-amap-security-code', reason: '高德安全密钥未配置' }
    opts.onError && opts.onError(err)
    return createNoopController()
  }

  // 2. 加载 AMap SDK
  try {
    await loadAmapSDK(opts.amapJsKey, opts.amapSecurityJsCode)
  } catch (e) {
    const err = { type: 'sdk-load-failed', reason: e.message }
    opts.onError && opts.onError(err)
    return createNoopController()
  }

  let map = null
  let textMarker = null
  let circleObj = null
  let _circleAdded = false
  let resizeObserver = null
  let _destroyed = false

  try {
    const { lng, lat } = opts
    const zoom = opts.defaultZoom || 17

    // 3. 创建地图实例
    map = new window.AMap.Map(container, {
      zoom,
      center: [lng, lat],
      viewMode: '3D',
      pitch: PITCH,
      rotation: opts.defaultRotation || 0,
      mapStyle: 'amap://styles/dark',        // 暗底避免初始化闪白
      showBuildingBlock: false,              // 关闭 3D 建筑白模
      layers: [
        new window.AMap.TileLayer.Satellite(),
        // ⚠️ RoadNet 实质是路网图层，非地名注记。实施时验证——若不满足需求，
        // 改用高德注记瓦片（如 TileLayer 加载 http://wprd0{1-4}.is.autonavi.com/appmaptile?x=...&y=...&z=...&lang=zh_cn&size=1&scl=1&style=8）
        new window.AMap.TileLayer.RoadNet(),
      ],
      features: ['bg', 'road', 'building'],
      // 关闭 UI 控件
      zoomEnable: true,
      dragEnable: true,
      rotateEnable: true,
      pitchEnable: true,
    })

    // 4. 相机限制（guard 防 setZoom/setPitch 二次触发 moveend）
    let _clamping = false
    map.on('moveend', () => {
      if (_destroyed || _clamping) return
      const currentZoom = map.getZoom()
      const currentPitch = map.getPitch()
      if (currentZoom < MIN_ZOOM || currentZoom > MAX_ZOOM || currentPitch < 30 || currentPitch > 75) {
        _clamping = true
        if (currentZoom < MIN_ZOOM) map.setZoom(MIN_ZOOM)
        else if (currentZoom > MAX_ZOOM) map.setZoom(MAX_ZOOM)
        if (currentPitch < 30) map.setPitch(30)
        else if (currentPitch > 75) map.setPitch(75)
        _clamping = false
      }
    })

    // 5. 村名标签
    textMarker = new window.AMap.Text({
      text: opts.villageName || '',
      position: [lng, lat],
      offset: [0, -20],
      style: {
        'background-color': 'transparent',
        'border': 'none',
        'color': '#fff',
        'font-size': '16px',
        'font-weight': 'bold',
        'text-shadow': '0 0 3px #000, 0 0 3px #000',
      },
    })
    map.add(textMarker)

    // 6. 范围圆
    const circleStyle = {
      strokeColor: 'rgba(231, 76, 60, 0.5)',
      strokeWeight: 2,
      fillColor: 'rgba(231, 76, 60, 0.15)',
    }
    circleObj = new window.AMap.Circle({
      center: [lng, lat],
      radius: opts.rangeRadius || 500,
      ...circleStyle,
    })
    if (opts.showRangeCircle !== false) {
      map.add(circleObj)
      _circleAdded = true
    }

    // 7. 2.5s 飞入动画
    map.setZoomAndCenter(zoom, [lng, lat], false, FLY_DURATION)

    // 8. ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!_destroyed && map) map.resize()
      })
      resizeObserver.observe(container)
    }

    // -- 控制器 --
    const controller = {
      flyTo(targetLng, targetLat) {
        if (_destroyed || !map) return
        map.setZoomAndCenter(map.getZoom(), [targetLng, targetLat], false, FLY_DURATION)
        if (textMarker) textMarker.setPosition([targetLng, targetLat])
        if (circleObj) circleObj.setCenter([targetLng, targetLat])
      },

      setLabel(text) {
        if (_destroyed || !textMarker) return
        textMarker.setText(text)
      },

      setRangeCircle(show, radius) {
        if (_destroyed) return
        if (show) {
          if (circleObj) {
            circleObj.setRadius(radius)
            if (!_circleAdded) {
              map.add(circleObj)
              _circleAdded = true
            }
          }
        } else {
          if (circleObj && _circleAdded) {
            map.remove(circleObj)
            _circleAdded = false
          }
        }
      },

      destroy() {
        if (_destroyed) return
        _destroyed = true
        if (resizeObserver) {
          resizeObserver.disconnect()
          resizeObserver = null
        }
        if (map) {
          map.destroy()
          map = null
        }
        container.innerHTML = ''
      },
    }

    return controller

  } catch (e) {
    // 初始化过程中任意步骤出错 → 安全销毁
    try { if (map) map.destroy() } catch (_) { /* ignore */ }
    container.innerHTML = ''
    const err = { type: 'init-failed', reason: e.message }
    opts.onError && opts.onError(err)
    return createNoopController()
  }
}

/** 动态加载 AMap SDK（script 标签注入）。缓存 loading promise，防止多实例并发插入多个 script 标签。 */
let _amapLoadPromise = null
function loadAmapSDK(key, securityJsCode) {
  // 已加载
  if (window.AMap && window.AMap.Map) {
    return Promise.resolve()
  }
  // 正在加载中 → 复用已有 promise
  if (_amapLoadPromise) {
    return _amapLoadPromise
  }

  // 安全密钥（必须在 script 加载前设置；多实例时只设一次）
  if (!window._AMapSecurityConfig) {
    window._AMapSecurityConfig = { securityJsCode }
  }

  _amapLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${AMAP_SDK_URL}&key=${key}`
    script.async = true

    const timeout = setTimeout(() => {
      _amapLoadPromise = null
      reject(new Error('AMap SDK 加载超时（15s）'))
    }, 15000)

    script.onload = () => {
      clearTimeout(timeout)
      resolve()
    }
    script.onerror = () => {
      clearTimeout(timeout)
      _amapLoadPromise = null
      reject(new Error('AMap SDK 加载失败'))
    }
    document.head.appendChild(script)
  })

  return _amapLoadPromise
}

function createNoopController() {
  const noop = () => {}
  return {
    flyTo: noop,
    setLabel: noop,
    setRangeCircle: noop,
    destroy: noop,
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-amapScene.test.js
```

预期：全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/map3d/amapScene.js src/__tests__/builder-amapScene.test.js
git commit -m "feat(map3d): add amapScene.js — AMap 3D scene wrapper replacing cesiumScene

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 6: 改写 `Map3DComponent.vue` — 编辑态 + 预览态双分支

**Files:**
- Modify: `src/modules/builder/editor/map3d/Map3DComponent.vue`
- Modify/Create: `src/__tests__/builder-map3d-component.test.js`（如存在则改，否则新建）

**Interfaces:**
- Consumes: `amapStatic.js`（编辑态）、`amapScene.js`（预览态，动态 import）、`mapConfig.js`（拿高德 keys）
- 删除: 所有 `buildMosaicTiles` import、cesiumScene 相关 import
- 保留: `panMath.js` 的 `pixelsToLngLat`（仅编辑态拖动换算用到，由 `amapStatic.computeDragTarget` 封装）
- 注意: `Map3DComponent` 的 props 接口**不变** — 保留的 props 继续传递；删除的 props 在代码里不再 access

- [ ] **Step 1: 写/改测试**

若 `src/__tests__/builder-map3d-component.test.js` 已存在，先读取它了解结构。若不存在，新建。以下是完整的新测试内容：

新建 `src/__tests__/builder-map3d-component.test.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

// Stub amapScene — never load real AMap in jsdom
vi.mock('@/modules/builder/editor/map3d/amapScene.js', () => ({
  createScene: vi.fn(() => Promise.resolve({
    flyTo: vi.fn(),
    setLabel: vi.fn(),
    setRangeCircle: vi.fn(),
    destroy: vi.fn(),
  })),
}))

// Stub amapStatic
vi.mock('@/modules/builder/editor/map3d/amapStatic.js', () => ({
  buildStaticMapUrl: vi.fn(({ lng, lat, zoom, width, height, key }) =>
    key ? `https://restapi.amap.com/v3/staticmap?location=${lng},${lat}&zoom=${zoom}` : ''
  ),
  clampZoom: vi.fn((z) => Math.min(18, Math.max(15, z || 17))),
  computeDragTarget: vi.fn(() => ({ lng: 100, lat: 23 })),
}))

// Stub mapConfig
vi.mock('@/modules/builder/editor/map3d/mapConfig.js', () => ({
  getAmapJsKey: vi.fn(() => 'test-js-key'),
  getAmapWebKey: vi.fn(() => 'test-web-key'),
  getAmapSecurityJsCode: vi.fn(() => 'test-security-code'),
  fetchMapConfig: vi.fn(),
}))

// Stub stageEditor
vi.mock('@/modules/builder/editor/stageEditor.js', () => ({
  state: { zoom: 1 },
  pushHistory: vi.fn(),
}))

import Map3DComponent from '@/modules/builder/editor/map3d/Map3DComponent.vue'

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
      ...overrides,
    },
  }
}

describe('Map3DComponent - edit mode', () => {
  it('shows placeholder when not located', () => {
    const comp = makeComponent({ centerLng: null, centerLat: null })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'edit' },
    })
    expect(w.text()).toContain('请在属性面板输入村庄名')
  })

  it('renders <img> with static map URL when located', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23, villageName: '竹塘村' })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'edit' },
    })
    await nextTick()
    const img = w.find('img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toContain('restapi.amap.com')
  })

  it('shows placeholder when image fails', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23 })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'edit' },
    })
    await nextTick()
    const img = w.find('img')
    await img.trigger('error')
    await nextTick()
    expect(w.text()).toContain('缩略图暂不可用')
  })
})

describe('Map3DComponent - preview mode', () => {
  it('does not init scene when not located', async () => {
    const comp = makeComponent({ centerLng: null, centerLat: null })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    // Should still show placeholder-like behavior (mode=preview but not located)
    expect(w.find('.m3d-cesium-container').exists()).toBe(false)
  })

  it('inits scene when located', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23, villageName: '竹塘村' })
    const w = mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    expect(createScene).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

```bash
npx vitest run src/__tests__/builder-map3d-component.test.js
```

预期：全部 FAIL（当前 `Map3DComponent.vue` 还是用 cesiumScene + tianditu）

- [ ] **Step 3: 改写 `Map3DComponent.vue`**

完整替换 `Map3DComponent.vue` 的 `<script setup>` 部分和 `<template>` 部分。以下仅标注改动区域，实际执行时替换整个文件。

```vue
<template>
  <div ref="rootRef" class="m3d-root" :style="rootStyle">
    <!-- 编辑态：未定位 → 灰色占位 -->
    <div v-if="mode === 'edit' && !isLocated" class="m3d-placeholder">
      <span class="m3d-placeholder-icon">&#x1F3D4;</span>
      <span class="m3d-placeholder-text">请在属性面板输入村庄名</span>
    </div>

    <!-- 编辑态：已定位 → 高德静态图缩略图 -->
    <div
      v-else-if="mode === 'edit' && isLocated && !imageFailed"
      class="m3d-static-wrapper"
      @pointerdown="onPanStart"
      @pointermove="onPanMove"
      @pointerup="onPanEnd"
      @pointercancel="onPanCancel"
    >
      <img
        ref="activeImgRef"
        :src="activeImgSrc"
        :style="activeImgStyle"
        class="m3d-static-img"
        draggable="false"
        @error="onActiveImgError"
      />
      <img
        ref="pendingImgRef"
        :src="pendingImgSrc"
        class="m3d-static-img m3d-static-img--pending"
        @load="onPendingImgLoad"
        @error="onPendingImgError"
      />
    </div>

    <!-- 编辑态：图片加载失败 → 灰色占位 + 村名 -->
    <div v-else-if="mode === 'edit' && imageFailed" class="m3d-placeholder">
      <span class="m3d-placeholder-icon">&#x1F5BC;</span>
      <span class="m3d-placeholder-text">缩略图暂不可用{{ comp.props.villageName ? ' · ' + comp.props.villageName : '' }}</span>
    </div>

    <!-- 预览态：AMap 3D 场景容器 -->
    <div v-else-if="mode === 'preview'" ref="cesiumContainer" class="m3d-cesium-container"></div>

    <!-- 错误状态 -->
    <div v-if="errorState" class="m3d-error-overlay">
      <span>{{ errorMessage }}</span>
      <button v-if="errorState === 'no-amap-key' || errorState === 'bad-amap-key' || errorState === 'sdk-load-failed'" @click="retry">重试</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { buildStaticMapUrl, clampZoom, computeDragTarget } from './amapStatic.js'
import { getAmapJsKey, getAmapWebKey, getAmapSecurityJsCode } from './mapConfig.js'
import { pixelsToLngLat } from './panMath.js'
import { state as editorState, pushHistory } from '../stageEditor.js'

const props = defineProps({
  component: { type: Object, required: true },
  mode: { type: String, default: 'edit' },
})

const comp = computed(() => props.component)
const isLocated = computed(() => comp.value.props.centerLng != null && comp.value.props.centerLat != null)

const rootRef = ref(null)
const cesiumContainer = ref(null)
const activeImgRef = ref(null)
const pendingImgRef = ref(null)

const imageFailed = ref(false)
const errorState = ref(null)
const errorMessage = ref('')

let sceneController = null
let zoomDebounceTimer = null
let _currentTransformX = 0
let _currentTransformY = 0
let _currentTransformScale = 1
let _pendingLoadResolve = null

// -- 编辑态：静态图 URL（请求 2× CSS 尺寸，拖动时 CSS transform 偏移不露白边）--
const thumbImgWidth = computed(() => Math.min(Math.round((comp.value.width  || 640) * 2), 1024))
const thumbImgHeight = computed(() => Math.min(Math.round((comp.value.height || 420) * 2), 1024))

const staticMapUrlBase = computed(() => {
  const p = comp.value.props
  if (!isLocated.value) return ''
  return buildStaticMapUrl({
    lng: p.centerLng,
    lat: p.centerLat,
    zoom: clampZoom(p.thumbnailZoom),
    width: thumbImgWidth.value,
    height: thumbImgHeight.value,
    key: getAmapWebKey(),
  })
})

const activeImgSrc = ref('')
const pendingImgSrc = ref('')

// 当坐标/zoom 变化时，触发新请求
watch(staticMapUrlBase, (newUrl) => {
  if (!newUrl) {
    activeImgSrc.value = ''
    return
  }
  // 去抖：等待 300ms 确认不再变化
  clearTimeout(zoomDebounceTimer)
  zoomDebounceTimer = setTimeout(() => {
    if (activeImgSrc.value) {
      // 已有旧图 → 预加载新图
      pendingImgSrc.value = newUrl
    } else {
      // 首次加载 → 直接用 active 通道
      activeImgSrc.value = newUrl
    }
  }, 300)
}, { flush: 'post' })

// 缩略图初始加载
onMounted(() => {
  window.addEventListener('keydown', onWindowKeyDown)
  if (props.mode === 'edit') {
    if (isLocated.value) {
      const url = staticMapUrlBase.value
      if (url) {
        activeImgSrc.value = url
      }
    }
    return
  }
  if (props.mode !== 'preview') return
  if (!isLocated.value) return
  initAmapScene()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeyDown)
  clearTimeout(zoomDebounceTimer)
  cancelPan()
  if (sceneController) {
    sceneController.destroy()
    sceneController = null
  }
})

// -- 双图切换逻辑 --
function onPendingImgLoad() {
  activeImgSrc.value = pendingImgSrc.value
  pendingImgSrc.value = ''
  _currentTransformX = 0
  _currentTransformY = 0
  _currentTransformScale = 1
  imageFailed.value = false
  if (activeImgRef.value) {
    activeImgRef.value.style.transform = ''
  }
}

function onPendingImgError() {
  pendingImgSrc.value = ''
}

function onActiveImgError() {
  imageFailed.value = true
}

const activeImgStyle = computed(() => {
  if (_currentTransformX === 0 && _currentTransformY === 0 && _currentTransformScale === 1) return {}
  return {
    transform: `translate(${_currentTransformX}px, ${_currentTransformY}px) scale(${_currentTransformScale})`,
  }
})

// -- 拖动交互 --
const isPanning = ref(false)
let panState = null

function onPanStart(e) {
  if (e.button !== 0) return
  const p = comp.value.props
  if (p.centerLng == null || p.centerLat == null) return
  panState = {
    startClientX: e.clientX,
    startClientY: e.clientY,
    startLng: p.centerLng,
    startLat: p.centerLat,
    startZoom: p.thumbnailZoom ?? 17,
    pointerId: e.pointerId,
  }
  try { e.target.setPointerCapture(e.pointerId) } catch (_) {}
  isPanning.value = true
  e.stopPropagation()
}

function onPanMove(e) {
  if (!panState) return
  const stageZoom = editorState.zoom || 1
  const dxCanvas = (e.clientX - panState.startClientX) / stageZoom
  const dyCanvas = (e.clientY - panState.startClientY) / stageZoom
  _currentTransformX = dxCanvas
  _currentTransformY = dyCanvas
  if (activeImgRef.value) {
    activeImgRef.value.style.transform = `translate(${dxCanvas}px, ${dyCanvas}px)`
  }
}

function cancelPan() {
  _currentTransformX = 0
  _currentTransformY = 0
  if (activeImgRef.value) activeImgRef.value.style.transform = ''
  if (panState && activeImgRef.value) {
    try { activeImgRef.value.releasePointerCapture(panState.pointerId) } catch (_) {}
  }
  panState = null
  isPanning.value = false
}

function onPanEnd(e) {
  if (!panState) return
  const stageZoom = editorState.zoom || 1
  const dxCanvas = (e.clientX - panState.startClientX) / stageZoom
  const dyCanvas = (e.clientY - panState.startClientY) / stageZoom
  const dxScreen = e.clientX - panState.startClientX
  const dyScreen = e.clientY - panState.startClientY
  const distSq = dxScreen * dxScreen + dyScreen * dyScreen
  if (distSq < 9) {
    cancelPan()
    return
  }
  const { lng, lat } = computeDragTarget(panState.startLng, panState.startLat, panState.startZoom, dxCanvas, dyCanvas)
  comp.value.props.centerLng = lng
  comp.value.props.centerLat = lat
  cancelPan()
  pushHistory()
}

function onPanCancel() {
  cancelPan()
}

function onWindowKeyDown(e) {
  if (panState && e.key === 'Escape') {
    cancelPan()
  }
}

// -- 预览态：AMap 3D --
async function initAmapScene() {
  if (!cesiumContainer.value) return

  const jsKey = getAmapJsKey()
  const securityJsCode = getAmapSecurityJsCode()

  if (!jsKey) {
    errorState.value = 'no-amap-key'
    errorMessage.value = '地图密钥未配置，请联系管理员'
    return
  }

  try {
    const { createScene } = await import('./amapScene.js')
    const p = comp.value.props

    sceneController = await createScene(cesiumContainer.value, {
      lng: p.centerLng,
      lat: p.centerLat,
      defaultZoom: 17,
      defaultRotation: 0,
      showRangeCircle: p.showRangeCircle !== false,
      rangeRadius: p.rangeRadius || 500,
      villageName: p.villageName || '',
      amapJsKey: jsKey,
      amapSecurityJsCode: securityJsCode,
      onError: (err) => {
        if (err.type === 'no-amap-key') {
          errorState.value = 'no-amap-key'
          errorMessage.value = '地图密钥未配置，请联系管理员'
        } else if (err.type === 'bad-amap-key') {
          errorState.value = 'bad-amap-key'
          errorMessage.value = '地图密钥无效'
        } else if (err.type === 'no-webgl') {
          errorState.value = 'no-webgl'
          errorMessage.value = '浏览器不支持 3D 渲染'
        } else if (err.type === 'sdk-load-failed') {
          errorState.value = 'sdk-load-failed'
          errorMessage.value = '地图 SDK 加载失败'
        }
      },
    })
  } catch (e) {
    console.error('[Map3DComponent] AMap 初始化失败:', e)
    errorState.value = 'init-failed'
    errorMessage.value = '3D 渲染初始化失败'
  }
}

function retry() {
  errorState.value = null
  errorMessage.value = ''
  initAmapScene()
}

// -- 预览态 watchers --
watch(
  () => [comp.value.props.centerLng, comp.value.props.centerLat],
  ([newLng, newLat]) => {
    if (props.mode === 'preview' && sceneController && newLng != null && newLat != null) {
      sceneController.flyTo(newLng, newLat)
      sceneController.setLabel(comp.value.props.villageName || '')
    }
  }
)

watch(
  () => [comp.value.props.showRangeCircle, comp.value.props.rangeRadius],
  ([show, radius]) => {
    if (props.mode === 'preview' && sceneController) {
      sceneController.setRangeCircle(show, radius)
    }
  }
)

watch(
  () => comp.value.props.villageName,
  (val) => {
    if (props.mode === 'preview' && sceneController) {
      sceneController.setLabel(val)
    }
  }
)

const rootStyle = computed(() => ({
  width: '100%',
  height: '100%',
  position: 'relative',
  overflow: 'hidden',
  borderRadius: '12px',
  pointerEvents: 'auto',
}))
</script>

<style scoped>
.m3d-root {
  background: #f2f6f8;
  border: 1px solid rgba(44, 125, 160, 0.08);
}

.m3d-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  gap: 0.5rem;
  color: #8ea3b2;
}

.m3d-placeholder-icon {
  font-size: 2rem;
  opacity: 0.5;
}

.m3d-placeholder-text {
  font-size: 0.82rem;
}

.m3d-cesium-container {
  width: 100%;
  height: 100%;
}

.m3d-static-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  cursor: grab;
  touch-action: none;
}

.m3d-static-img {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  border-radius: 12px;
}

.m3d-static-img--pending {
  visibility: hidden;
  pointer-events: none;
}

.m3d-error-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  background: rgba(242, 246, 248, 0.95);
  color: #8ea3b2;
  font-size: 0.84rem;
  z-index: 10;
  border-radius: 12px;
}

.m3d-error-overlay button {
  padding: 0.35rem 0.9rem;
  border: 1px solid #2c7da0;
  border-radius: 999px;
  background: transparent;
  color: #2c7da0;
  cursor: pointer;
  font-size: 0.78rem;
}
</style>
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-map3d-component.test.js
```

预期：全部 PASS

- [ ] **Step 5: 确认现有 builder 测试集无回归**

```bash
npx vitest run src/__tests__/builder-*.test.js
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/map3d/Map3DComponent.vue src/__tests__/builder-map3d-component.test.js
git commit -m "feat(map3d): rewrite Map3DComponent — AMap static img (edit) + amapScene (preview)

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 7: 更新 `componentFactory.js` + `PropertyPanel.vue` + 测试

**Files:**
- Modify: `src/modules/builder/editor/componentFactory.js:186-194`
- Modify: `src/modules/builder/editor/PropertyPanel.vue:732-820`
- Modify: `src/__tests__/builder-componentFactory.test.js:88-97`

- [ ] **Step 1: 更新 `componentFactory.js`**

找到 `createMap3DComponent` 函数（约第 168-197 行），把返回的 props 改为：

```js
export function createMap3DComponent(x, y) {
  return {
    type: 'map-3d',
    x, y,
    width: 640,
    height: 420,
    props: {
      // 定位
      villageName: '',
      centerLng: null,
      centerLat: null,
      region: '',

      // 搜索筛选
      filterProvince: '',
      filterCity: '',

      // 视觉
      showRangeCircle: true,
      rangeRadius: 500,

      // 编辑态缩略图
      thumbnailZoom: 17,
    },
  }
}
```

- [ ] **Step 2: 更新 `PropertyPanel.vue`**

把 Map3D props 区块（约第 732-820 行）替换为：

```vue
      <!-- Map3D props -->
      <div v-if="comp.type === 'map-3d'" class="pp-section">
        <!-- 区块 1: 村庄定位 -->
        <h4 class="pp-subtitle">&#x1F4CD; 村庄定位</h4>
        <VillageSearchField v-model="comp.props" />

        <!-- 区块 2: 地形显示 -->
        <h4 class="pp-subtitle" style="margin-top:1rem;">&#x26F0; 地形显示</h4>
        <div class="pp-field">
          <label class="pp-check">
            <input type="checkbox" v-model="comp.props.showRangeCircle" />
            显示范围圆
          </label>
        </div>
        <div class="pp-field">
          <label>范围圆半径（米）：{{ comp.props.rangeRadius }}</label>
          <div style="display:flex;gap:0.5rem;align-items:center;">
            <input
              type="range"
              v-model.number="comp.props.rangeRadius"
              min="100"
              max="5000"
              step="100"
              style="flex:1;"
              :disabled="!comp.props.showRangeCircle"
            />
            <input
              type="number"
              v-model.number="comp.props.rangeRadius"
              min="100"
              max="5000"
              style="width:80px;"
              :disabled="!comp.props.showRangeCircle"
            />
          </div>
        </div>

        <!-- 区块 3: 缩略图 -->
        <h4 class="pp-subtitle" style="margin-top:1rem;">&#x1F5BC; 编辑态缩略图</h4>
        <div class="pp-field">
          <label>缩放级别：{{ comp.props.thumbnailZoom }}</label>
          <input
            type="range"
            v-model.number="comp.props.thumbnailZoom"
            min="15"
            max="18"
            step="1"
          />
        </div>
      </div>
```

- [ ] **Step 3: 更新测试 `builder-componentFactory.test.js`**

找到 map-3d 的测试断言（约第 88-97 行），替换为：

```js
      // 视觉默认值
      expect(c.props.showRangeCircle).toBe(true)
      expect(c.props.rangeRadius).toBe(500)

      // 编辑态缩略图
      expect(c.props.thumbnailZoom).toBe(17)

      // 确认废弃字段已删除
      expect(c.props.terrainExaggeration).toBeUndefined()
      expect(c.props.defaultHeight).toBeUndefined()
      expect(c.props.defaultPitch).toBeUndefined()
      expect(c.props.minZoomHeight).toBeUndefined()
      expect(c.props.maxZoomHeight).toBeUndefined()
```

- [ ] **Step 4: 运行测试确认通过**

```bash
npx vitest run src/__tests__/builder-componentFactory.test.js
```

预期：全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/builder/editor/componentFactory.js src/modules/builder/editor/PropertyPanel.vue src/__tests__/builder-componentFactory.test.js
git commit -m "feat(map3d): remove deprecated Cesium props from factory + property panel

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 8: 清理 — 删除旧文件 + npm 卸载 cesium

**Files:**
- Delete: `src/modules/builder/editor/map3d/cesiumScene.js`
- Delete: `src/modules/builder/editor/map3d/tianditu.js`
- Delete: `src/__tests__/builder-tianditu.test.js`（如有）
- Delete: `src/__tests__/builder-cesiumScene.test.js`（如有）

- [ ] **Step 1: 确认无其他引用**

```bash
grep -r "cesiumScene" src/ 2>&1 | grep -v node_modules | grep -v __tests__
grep -r "tianditu" src/ 2>&1 | grep -v node_modules | grep -v __tests__
```

预期：无匹配（`Map3DComponent.vue` 和 `VillageSearchField.vue` 已改完，不再引用这些文件）

- [ ] **Step 2: 删除文件**

```bash
rm src/modules/builder/editor/map3d/cesiumScene.js
rm src/modules/builder/editor/map3d/tianditu.js
```

若测试文件存在：
```bash
rm -f src/__tests__/builder-tianditu.test.js
rm -f src/__tests__/builder-cesiumScene.test.js
```

- [ ] **Step 3: 卸载 cesium npm 包**

```bash
npm uninstall cesium
```

- [ ] **Step 4: 运行全部测试确认无回归**

```bash
npx vitest run
```

- [ ] **Step 5: 清理 Vite config 中的 cesium 相关配置（如存在）**

检查 `vite.config.js` 中是否有 cesium plugin 或 alias，如有则删除。

- [ ] **Step 6: Commit**

```bash
git add -u src/modules/builder/editor/map3d/cesiumScene.js src/modules/builder/editor/map3d/tianditu.js
git add package.json package-lock.json  # cesium uninstall
git commit -m "chore(map3d): delete cesiumScene.js, tianditu.js, uninstall cesium npm

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

### Task 9: 手动 E2E 验证

**Files:** 无

- [ ] **Step 1: 启动开发环境**

```bash
npm run dev
```

- [ ] **Step 2: 编辑态验证**

1. 打开搭建器
2. 拖入一个"3D 地形图"组件
3. 用 `VillageSearchField` 搜索村庄（如"竹塘"选云南普洱）

验证：
- 缩略图显示高德卫星图（非天地图 WMTS 瓦片）
- Network 面板确认无 `tianditu.gov.cn` 请求
- 拖动流畅无白屏（松开瞬间新图顶替）
- 滚轮缩放范围 `[15, 18]`
- 滚到边界后无变化

- [ ] **Step 3: 预览态验证**

1. 点"预览"按钮 → 新标签页打开

验证：
- URL 是 `#/builder/preview?id=...`
- 页面无 SiteHeader / SiteFooter
- 卫星底图正常显示（**非黑屏**）
- 3D 地形起伏可见
- 相机 2.5s 平滑飞入到 60° 俯角
- 显示地名注记（村名 / 道路名）
- 显示村名标签 + 范围圆
- Console 无报错
- Network 面板确认无 `tianditu.gov.cn` / `assets.ion.cesium.com` 请求

- [ ] **Step 4: 交互验证**

- 拖动平底图
- 滚轮缩放（限制 `[16, 19]`）
- 右键拖动旋转（360°）+ 调俯角（限制 `[30°, 75°]`）

- [ ] **Step 5: 属性面板联动验证**

- 改 `rangeRadius` → 范围圆实时更新
- 改 `villageName` → 标签实时更新
- 改 `centerLng/Lat` → 相机飞到新位置

- [ ] **Step 6: 无残留验证**

- devtools Console 里 `window.Cesium` 应为 `undefined`
- `window.AMap` 存在（SDK 正常加载）

- [ ] **Step 7: 运行全部测试最终确认**

```bash
npx vitest run
```

预期：全部 PASS

- [ ] **Step 8: Commit（如有修复）**

仅当 E2E 发现需要修复的问题时：

```bash
git add <修复的文件>
git commit -m "fix(map3d): E2E corrections for AMap migration

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```
