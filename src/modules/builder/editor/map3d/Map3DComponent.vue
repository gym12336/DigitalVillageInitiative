<template>
  <div ref="rootRef" class="m3d-root" :style="rootStyle">
    <!-- 编辑态：未定位 → 灰色占位 -->
    <div v-if="mode === 'edit' && !isLocated" class="m3d-placeholder">
      <span class="m3d-placeholder-icon">&#x1F3D4;</span>
      <span class="m3d-placeholder-text">请在属性面板输入村庄名</span>
    </div>

    <!-- 已定位：编辑态 + 预览态共用 AMap 3D 场景容器 -->
    <div v-else ref="cesiumContainer" class="m3d-cesium-container"></div>

    <!-- 错误状态 -->
    <div v-if="errorState" class="m3d-error-overlay">
      <span>{{ errorMessage }}</span>
      <button v-if="errorState === 'no-amap-key' || errorState === 'bad-amap-key' || errorState === 'sdk-load-failed' || errorState === 'no-amap-security-code' || errorState === 'init-failed'" @click="retry">重试</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { getAmapJsKey, getAmapSecurityJsCode } from './mapConfig.js'
import { pushHistory } from '../stageEditor.js'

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

const errorState = ref(null)
const errorMessage = ref('')

let sceneController = null

// -- 生命周期：编辑态 + 预览态统一走 AMap 3D 场景 --
onMounted(() => {
  if (!isLocated.value) return
  initAmapScene()
})

onUnmounted(() => {
  if (sceneController) {
    sceneController.destroy()
    sceneController = null
  }
})

// isLocated 变化：定位 → 初始化场景；清空 → 销毁场景
// flush: 'post' 确保 v-else 分支已渲染、cesiumContainer ref 可用
watch(isLocated, (v) => {
  if (v && !sceneController) {
    initAmapScene()
  } else if (!v && sceneController) {
    sceneController.destroy()
    sceneController = null
  }
}, { flush: 'post' })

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
      interactionMode: props.mode,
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

// -- watchers（编辑态 + 预览态通用，去掉 mode === 'preview' 守卫）--

watch(
  () => [comp.value.props.centerLng, comp.value.props.centerLat],
  ([newLng, newLat]) => {
    if (sceneController && newLng != null && newLat != null) {
      sceneController.flyTo(newLng, newLat)
      sceneController.setLabel(comp.value.props.villageName || '')
    }
  }
)

watch(
  () => [comp.value.props.showRangeCircle, comp.value.props.rangeRadius],
  ([show, radius]) => {
    if (sceneController) {
      sceneController.setRangeCircle(show, radius)
    }
  }
)

watch(
  () => comp.value.props.villageName,
  (val) => {
    if (sceneController) {
      sceneController.setLabel(val)
    }
  }
)

// -- 标记 watchers --
watch(
  () => comp.value.props.markers,
  (newMarkers) => {
    if (!sceneController) return
    // 简单策略：全量同步（标记数量少，性能影响可忽略）
    sceneController.clearMarkers()
    ;(newMarkers || []).forEach(m => sceneController.addMarker(m))
  },
  { deep: true }
)

watch(
  () => comp.value._placementMode,
  (enabled) => {
    if (!sceneController) return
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
