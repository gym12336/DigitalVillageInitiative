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
      @wheel.prevent="onWheel"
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
      <button v-if="errorState === 'no-amap-key' || errorState === 'bad-amap-key' || errorState === 'sdk-load-failed' || errorState === 'no-amap-security-code' || errorState === 'init-failed'" @click="retry">重试</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { buildStaticMapUrl, clampZoom, computeDragTarget } from './amapStatic.js'
import { getAmapJsKey, getAmapWebKey, getAmapSecurityJsCode } from './mapConfig.js'
import { state as editorState, pushHistory } from '../stageEditor.js'

let _markerIdCounter = 0
function generateMarkerId() {
  return 'm_' + Date.now().toString(36) + '_' + (++_markerIdCounter)
}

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

// -- 编辑态：请求 2× CSS 尺寸（保持宽高比），拖动时 CSS transform 偏移不露白边 --
const thumbImgWidth = computed(() => {
  const cssW = comp.value.width || 640
  const cssH = comp.value.height || 420
  const ratio = cssW / cssH
  const rawW = Math.round(cssW * 2)
  const rawH = Math.round(cssH * 2)
  if (rawW > 1024 && rawW >= rawH) return 1024
  if (rawH > 1024) return Math.round(1024 * ratio)
  return rawW
})
const thumbImgHeight = computed(() => {
  const cssW = comp.value.width || 640
  const cssH = comp.value.height || 420
  const ratio = cssW / cssH
  const rawW = Math.round(cssW * 2)
  const rawH = Math.round(cssH * 2)
  if (rawW > 1024 && rawW >= rawH) return Math.round(1024 / ratio)
  if (rawH > 1024) return 1024
  return rawH
})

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
  // 首次加载（无旧图）→ 立即请求，不等去抖
  if (!activeImgSrc.value) {
    activeImgSrc.value = newUrl
    return
  }
  // 已有旧图 → 去抖后预加载新图
  clearTimeout(zoomDebounceTimer)
  zoomDebounceTimer = setTimeout(() => {
    pendingImgSrc.value = newUrl
  }, 300)
}, { immediate: true, flush: 'post' })

// 缩略图初始加载
onMounted(() => {
  window.addEventListener('keydown', onWindowKeyDown)
  if (props.mode === 'edit') return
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

// -- 缩放交互（滚轮）--
function onWheel(e) {
  const p = comp.value.props
  const currentZoom = p.thumbnailZoom ?? 17
  const delta = e.deltaY > 0 ? -1 : 1
  const newZoom = clampZoom(currentZoom + delta)

  // 即时 CSS scale 反馈
  if (newZoom !== currentZoom) {
    _currentTransformScale = Math.pow(2, newZoom - currentZoom)
    if (activeImgRef.value) {
      activeImgRef.value.style.transform =
        `translate(${_currentTransformX}px, ${_currentTransformY}px) scale(${_currentTransformScale})`
    }
  }

  // 300ms debounce → 落地到 props → 触发新请求
  clearTimeout(zoomDebounceTimer)
  zoomDebounceTimer = setTimeout(() => {
    if (p.thumbnailZoom !== newZoom) {
      p.thumbnailZoom = newZoom
      pushHistory()
    }
  }, 300)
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
        } else if (err.type === 'no-amap-security-code') {
          errorState.value = 'no-amap-security-code'
          errorMessage.value = '高德安全密钥未配置，请联系管理员'
        } else if (err.type === 'init-failed') {
          errorState.value = 'init-failed'
          errorMessage.value = '3D 渲染初始化失败'
        }
      },
    })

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

    // -- 同步初始放置模式状态 --
    if (comp.value._placementMode) {
      sceneController.setPlacementMode(true)
    }

    // -- 渲染已有标记 --
    const existingMarkers = comp.value.props.markers || []
    existingMarkers.forEach(m => sceneController.addMarker(m))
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
  },
  { immediate: true }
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
  width: 100%;
  height: 100%;
  display: block;
  object-fit: fill;
  border-radius: 0;
  pointer-events: none;
  user-select: none;
}

.m3d-static-img:first-child {
  pointer-events: auto;
}

.m3d-static-img--pending {
  position: absolute;
  left: 0;
  top: 0;
  visibility: hidden;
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
