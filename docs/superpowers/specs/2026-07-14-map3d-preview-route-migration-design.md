# Map3D 预览页从 blob URL 迁移到 SPA 路由

**Status:** Design approved, awaiting user spec review before writing-plans

**Goal:** 把预览页从 `blob:` URL 换成同源 SPA 路由 `#/builder/preview`,让天地图 WMTS 请求携带合法 Referer,彻底不再需要 mosaicBaker 预烘焙那一层。顺带把预览页从"字符串 HTML 拼接"改成"Vue 组件渲染",消除 `Map3DComponent.vue` 已有预览分支和 `buildPreview.js` 内联脚本的双份预览实现。

**替代方案:** 本设计**取消** [`docs/superpowers/plans/2026-07-14-map3d-offline-basemap.md`](../plans/2026-07-14-map3d-offline-basemap.md) 中提出的"编辑窗口预烘焙静态底图 + `SingleTileImageryProvider`"方案。那份 plan 未实施,故直接作废该文件。

**Tech Stack:** Vue 3 + Vue Router 4(hash 模式) + Vite + Cesium 1.143 + vitest + jsdom

---

## 背景

现状:
- 编辑页点"预览" → `buildAndOpen(state)` 用 `Blob` 拼一整段 HTML,`URL.createObjectURL` 后 `window.open`
- 预览页是 `blob:http://localhost:5173/xxxxxx` 形式,浏览器对该页发出的所有子请求 **Referer 为空**
- 天地图 WMTS 服务按 Referer 白名单校验 Key,空 Referer → **403**
- 预览页 3D 地图无法加载底图

已有但**未实施**的绕开方案([2026-07-14-map3d-offline-basemap.md](../plans/2026-07-14-map3d-offline-basemap.md)):在**编辑窗口**(Referer 合法)预先把 WMTS 瓦片拼成一张 JPEG dataURL + 覆盖矩形,写进 `props._previewMosaicDataUrl` / `props._previewMosaicRect`,预览页 Cesium 用 `SingleTileImageryProvider.fromUrl(...)` 加载离线底图。缺点:多一层烘焙代码、一次性字段污染 props、预览失去 WMTS 缩放能力。

本设计:换掉根因(blob URL 空 Referer),而不是绕开表象。

---

## 架构

```
┌──────────────────────────┐         ┌──────────────────────────┐
│  编辑窗口 (opener)        │         │  预览窗口 (openee)        │
│  EditorCanvas            │         │  #/builder/preview       │
│                          │         │                          │
│  onPreview()             │         │  PreviewStage.vue        │
│    ①生成 id               │         │    ①读 route.query.id     │
│    ②存 __previewState[id]│─────────│    ②从 opener 拿 state    │
│    ③window.open          │  opener  │    ③delete 清理 (一次性)  │
│                          │         │    ④v-for → PreviewComp   │
└──────────────────────────┘         └──────────────────────────┘
                             window.__previewState = { [id]: state }
```

**Referer 变化**:

| | 旧(blob URL) | 新(hash 路由) |
|---|---|---|
| 页面 URL | `blob:http://localhost:5173/xxx` | `http://localhost:5173/#/builder/preview?id=xxx` |
| WMTS 请求 Referer | 空 → **403** | `http://localhost:5173/` → 合法 |

天地图看到的 Referer 只取 origin,hash 部分不发送,与编辑窗口能拿到瓦片的场景完全一致。

---

## 组件拆分

**新增**:

- `src/modules/builder/editor/preview/PreviewStage.vue`  预览页顶层组件
  - 从 `window.opener.__previewState[id]` 拉 state,一次性 `delete`
  - 渲染 `.stage` 容器(样式等价现有 [`buildPreview.js:265-269`](../../../src/modules/builder/editor/buildPreview.js#L265-L269))
  - `v-for` 遍历 `state.components`,委托给 `PreviewComponent`;渲染时维护 `map3dSeenCount` 计数,把 `:allowMap3d="map3dSeenCount < 4"` 传给 `PreviewComponent`,遇到 `type === 'map-3d'` 后 `map3dSeenCount++`
  - 超过 4 个的 map-3d 实例由 `PreviewComponent` 渲染"实例超限"占位(**外层控制上限,组件负责占位**)
  - opener 缺失 / id 缺失 / state 缺失 → 显示"预览已失效,请回到编辑器重新预览"
  - `state.components` 不是数组 → 显示"预览数据异常"

- `src/modules/builder/editor/preview/PreviewComponent.vue`  单组件 dispatch
  - `text` / `image` → 直接 Vue 输出 `<div>` / `<img>`
  - `chart` / `agri-sensor` / `timeline` / `datatable` → 沿用现有纯函数 `renderChartSvg` / `renderSensorMarkup` / `renderTimelineMarkup` / `renderDatatableMarkup`,通过 `v-html` 塞入容器(零风险,短期沿用;将来彻底 Vue 化是另一议题)
  - `layout-box` / `flow-box` → 递归调用 `PreviewComponent`(容器套容器)
  - `map-3d` → `<Map3DComponent :component="component" mode="preview" />` 直接复用现有组件(mode 为静态字符串 prop,不加冒号)
  - 收 `:allowMap3d` prop:当组件类型为 `map-3d` 且 `allowMap3d === false` 时,渲染"实例超限"占位而非 `<Map3DComponent>`;其他类型忽略此 prop

- `src/__tests__/builder-preview-stage.test.js`  单测(见"测试"节)

**修改**:

- `src/modules/builder/routes.js`  加一条 `{ path: '/builder/preview', component: () => import('./editor/preview/PreviewStage.vue') }`
- `src/App.vue`  改造 header/footer 显示逻辑,让 `/builder/preview` 同时隐藏 SiteHeader **和** SiteFooter(现有 `isEditorRoute` 只控制 SiteFooter;需要新增 `isPreviewRoute` 计算属性并给 `<SiteHeader v-if="!isPreviewRoute">` 加条件),预览页是纯白舞台
- `src/modules/builder/editor/buildPreview.js`  `buildAndOpen` 简化到十几行(见"数据流"节代码);`buildPreviewHtml` / `renderComponentHtml` / 所有 map-3d 内联脚本 / dev/prod URL 分叉 / `window.__map3dKeys` 转手全部**删除**

**保留原地不动**:
- `src/modules/builder/editor/chartRenderer.js` / `sensorRenderer.js` / `timelineRenderer.js` / `datatableRenderer.js`  被 `PreviewComponent` 通过 `v-html` 沿用
- `src/modules/builder/editor/map3d/Map3DComponent.vue`  预览分支已经写好,直接复用
- `src/modules/builder/editor/map3d/cesiumScene.js`  离线底图分支不再需要,保持天地图 WMTS 路径不变
- `src/modules/builder/editor/EditorCanvas.vue` `renderComponentMarkup`  编辑态字符串输出,与预览页完全独立,不动

**作废**:
- `docs/superpowers/plans/2026-07-14-map3d-offline-basemap.md`  实施前作废(未实施 mosaicBaker 相关代码)。此设计文档合入后,该 plan 文档由本设计的实施 plan 一并删除。

---

## 数据流

**编辑页(opener)侧** — 新的 `buildAndOpen`:

```js
// src/modules/builder/editor/buildPreview.js — 新版
export function buildAndOpen(state) {
  const id = `p${Date.now()}${Math.random().toString(36).slice(2, 8)}`
  window.__previewState = window.__previewState || {}
  window.__previewState[id] = state
  window.open(`#/builder/preview?id=${id}`, '_blank')
}
```

- 生成一次性 id → 挂到 `window.__previewState[id]`
- 打开同源新标签页,hash 路由带 id
- **不再** stringify state、**不再** 拼 HTML、**不再** 用 Blob
- 现调用点 [`EditorCanvas.vue:342`](../../../src/modules/builder/editor/EditorCanvas.vue#L342) `import('./buildPreview.js').then(m => m.buildAndOpen(state))` **不变**

**预览页(openee)侧** — `PreviewStage.vue` 的 setup 骨架:

```js
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import PreviewComponent from './PreviewComponent.vue'

const route = useRoute()
const state = ref(null)
const errorMsg = ref('')

onMounted(() => {
  const id = route.query.id
  const opener = window.opener
  if (!id || !opener || !opener.__previewState || !opener.__previewState[id]) {
    errorMsg.value = '预览已失效,请回到编辑器重新预览'
    return
  }
  const raw = opener.__previewState[id]
  delete opener.__previewState[id]   // 一次性,读完即清
  if (!raw || !Array.isArray(raw.components)) {
    errorMsg.value = '预览数据异常'
    return
  }
  state.value = raw
})
```

**密钥传递**:
`Map3DComponent.vue` 已经通过 `import { getTiandituKey, getIonToken } from './mapConfig.js'` 直接读取。由于预览页是同源 SPA,`mapConfig` 模块被再次导入时会重新执行(或者复用 sessionStorage 缓存,取决于 `mapConfig.js` 现有实现,不在本设计变更范围内)。**移除** `window.opener.__map3dKeys` 转手逻辑([`buildPreview.js:242-245`](../../../src/modules/builder/editor/buildPreview.js#L242-L245))。多一次 `/api/map-config` 请求(如果 mapConfig 没缓存)可接受。

**map-3d 单页 4 个上限**:
`PreviewStage.vue` 在 v-for 时对 `type === 'map-3d'` 计数,`index < 4` 的正常渲染 `PreviewComponent`,超出的渲染占位 `<div>` "实例超限,单页最多 4 个 3D 地图"。**外层控制**——`Map3DComponent` 不知道有这个限制。

---

## 错误处理

**E1 — opener 缺失**:用户复制预览 URL 到新窗口 / opener 刷新过。`window.opener === null`。→ 显示"预览已失效,请回到编辑器重新预览"静态页,不 crash。

**E2 — id 缺失 / `__previewState[id]` 不存在**:URL 手改 / id 过期。→ 同 E1(用户视角"预览不见了"就是同一件事)。

**E3 — state 格式异常**:`state.components` 不是数组。→ 显示"预览数据异常"。不做深度校验(YAGNI)。

**E4 — mapConfig fetch 失败(预览页那次)**:`getTiandituKey()` 返回空字符串。**已有处理**:[`Map3DComponent.vue:236-240`](../../../src/modules/builder/editor/map3d/Map3DComponent.vue#L236-L240) `errorState = 'no-tianditu-key'`,不需要新增。

**E5 — 单个 map-3d 实例 Cesium 初始化失败**:WebGL 不可用 / Cesium 加载失败 / Ion Token 无效。**已有处理**:[`Map3DComponent.vue`](../../../src/modules/builder/editor/map3d/Map3DComponent.vue) 的 onError 分支覆盖 no-webgl / no-tianditu-key / bad-tianditu-key / terrain-failed。走 Vue 组件后自动继承。

**E6 — 单页 map-3d 超过 4 个**:见"数据流"节末尾(外层控制)。

**关键消失场景**:blob URL 空 Referer → 403。换成 hash 路由后**根本不存在**,连"降级 fallback"都不再需要。这是本次改动的核心收益。

---

## 测试

**可自动化**(vitest + jsdom):

1. **`buildAndOpen` 新版**(`src/__tests__/builder-buildPreview.test.js` 新增或追加)
   - 连续调用两次,`window.__previewState` 里得到两个不同 id
   - state 引用被正确挂到 `window.__previewState[id]`
   - 调用 `window.open('#/builder/preview?id=<id>', '_blank')`(stub `window.open`)

2. **`PreviewStage.vue`**(`src/__tests__/builder-preview-stage.test.js` 新建,`@vue/test-utils`)
   - opener 为 null → 显示"预览已失效"文案
   - `route.query.id` 缺失 → 同上
   - `__previewState[id]` 不存在 → 同上
   - `state.components` 不是数组 → 显示"预览数据异常"
   - 正常路径:state 正确读取,读取后 `opener.__previewState[id]` 被 `delete`
   - map-3d 超限:传入 5 个 map-3d 组件,前 4 个渲染 `<Map3DComponent>`,第 5 个渲染"实例超限"占位

3. **`PreviewComponent.vue`**(同上测试文件,或独立文件)
   - mock 掉 `Map3DComponent` / `renderChartSvg` / `renderSensorMarkup` / `renderTimelineMarkup` / `renderDatatableMarkup`
   - 各 `type` 走对分支(text / image / chart / agri-sensor / timeline / datatable / layout-box / flow-box / map-3d)

**不写的测试**(YAGNI):
- Cesium 内部行为(Cesium 1.143 API mock 成本高、收益低)
- 各 renderer 纯函数(它们没改)
- vue-router 集成(hash 模式 jsdom 下能跑但手动 E2E 已覆盖)

**手动 E2E 清单**(实施完成后):
1. 启动 `npm run dev`
2. 打开搭建器,拖入"3D 地形图"组件,搜索村庄定位(如"竹塘"选云南普洱)
3. 点"预览" → 新标签页打开
4. **验证**:
   - URL 是 `http://localhost:5173/#/builder/preview?id=...`,**不是** `blob:` 前缀
   - 页面无 SiteHeader / SiteFooter,纯白 stage
   - Network 面板:天地图 WMTS 请求返回 200(不再 403)
   - Request Header 里 Referer 是 `http://localhost:5173/`
   - 3D 地图正常渲染:底图 + 地形起伏 + 相机飞入 + 范围圆 + 村名标签
   - 鼠标可以旋转/缩放
   - Console 无 `[cesiumScene] init failed` 或 403 报错
5. 关闭预览页 → 编辑页 `window.__previewState` 里对应 id 应已被清理(F12 console 手动查)
6. 手改 URL 里 id 参数为随机字符串 → 显示"预览已失效"
7. 单页放 5 个 map-3d → 第 5 个显示"实例超限,单页最多 4 个 3D 地图"

---

## 关键设计决策(为什么这么选)

- **A. 换根因,不绕表象**:blob URL 是问题源头,mosaicBaker plan 是绕表象。前者少一层永久代码;后者留一层永久代码。
- **B. hash 路由而非 history 路由**:项目现有 [`router/index.js:16`](../../../src/router/index.js#L16) 就是 `createWebHashHistory`,不改路由模式。hash 部分不影响 Referer,天地图看到的仍是 `http://localhost:5173/`。
- **C. `window.opener` 内存传递而非 sessionStorage/localStorage**:同源新标签页可以直接读 `window.opener` 上挂的对象,零磁盘残留,关闭即销毁。项目已经在用相同模式传密钥([`buildPreview.js:242`](../../../src/modules/builder/editor/buildPreview.js#L242))。
- **D. Vue 组件重渲染 vs 保留字符串输出**:`Map3DComponent.vue` 已经有预览分支,和 `buildPreview.js` 的 map-3d 内联脚本是**双份维护**。走 Vue 后消灭 buildPreview 里 map-3d 那段 50+ 行内联脚本、`__CESIUM_SCENE_URL__` 占位符、dev/prod URL 分叉、`__map3dKeys` 转手。
- **E. 沿用现有 renderer 纯函数 + v-html**:`chart` / `agri-sensor` / `timeline` / `datatable` 已经是"输出 HTML 字符串"的纯函数,`v-html` 一行接入。彻底 Vue 化四类组件是另一个议题,不在本次范围。
- **F. 单页 map-3d 4 个上限用外层控制**:上限是"预览页级别的资源限制",不是 map3d 组件的固有语义。放在 `PreviewStage` 里 count,`Map3DComponent` 不知道有这个限制。
- **G. 预览页不显示 SiteHeader**:预览就是给用户看成品的,编辑器/网站导航都是噪音。

---

## 非目标(明确不做)

- 不换 3D 地图 SDK(高德/MapLibre 等)——那是独立议题
- 不改 `cesiumScene.js` 的天地图 WMTS 路径
- 不彻底 Vue 化 chart / sensor / timeline / datatable 四类 renderer
- 不改 mapConfig 缓存行为(即使多一次 fetch)
- 不做"预览链接分享"功能(YAGNI,没有此需求)
- 不动编辑态 `EditorCanvas.vue:270-292` 的字符串渲染管道(它与预览页完全独立)
