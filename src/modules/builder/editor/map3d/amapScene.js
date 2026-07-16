// src/modules/builder/editor/map3d/amapScene.js
// AMap v2.1Beta 3D 地图场景封装。无 Vue 依赖，动态加载 AMap SDK。

import { renderChildHtml } from '../timelineRenderer.js'

const AMAP_SDK_URL = 'https://webapi.amap.com/maps?v=2.0'

const PITCH = 60
const MIN_ZOOM = 16
const MAX_ZOOM = 19
const FLY_DURATION = 2500

export async function createScene(container, opts) {
  // 0. 交互模式：'edit' | 'preview'，默认 'preview'（向后兼容）
  const interactionMode = opts.interactionMode || 'preview'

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
  let _clamping = false

  // -- 标记管理状态 --
  const _markers = new Map()          // markerId → { marker, overlay, hoverTimer }
  let _placementMode = false
  let _onMarkerPlaced = null
  let _onMarkerDragged = null
  let _mapClickListener = null

  // -- 编辑态放置：绕开 AMap 事件系统（3D 模式下 map.on('click') 不可靠），
  //    在容器 DOM 上装原生 mousedown/mouseup，用 containerToLngLat 做坐标转换 --
  let _domMouseDownHandler = null
  let _domMouseUpHandler = null
  let _domDownPixel = null            // { x, y, ts }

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
        // ⚠️ RoadNet 实质是路网图层，非地名注记。若预览态看不到地名，
        // 考虑改用高德注记瓦片或 baseMap 自带标签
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
      fillColor: 'transparent',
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

    // 7. 飞入动画：仅预览态有 2.5s 过渡；编辑态直接以最终位姿落位
    if (interactionMode !== 'edit') {
      map.setZoomAndCenter(zoom, [lng, lat], false, FLY_DURATION)
    }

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
        const duration = interactionMode === 'edit' ? 0 : FLY_DURATION
        map.setZoomAndCenter(map.getZoom(), [targetLng, targetLat], false, duration)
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

      // -- 标记管理 --
      addMarker(markerData) {
        if (_destroyed || !map) return markerData.id || ''
        const { id, lng, lat, child, popupWidth = 240, popupHeight = 180 } = markerData

        // Pin icon（内联 SVG data URI，避免外部图片加载）
        // AMap 2.0 Icon: `size` 决定 marker DOM 尺寸（不传 → 0×0 不可见）；
        // `imageOffset` 是图像上作为图标的起始像素（精灵图裁剪用），SVG 完整图像应为 [0, 0]
        const pinIcon = new window.AMap.Icon({
          image: 'data:image/svg+xml,' + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">' +
            '<path d="M16 0C7.164 0 0 7.164 0 16c0 12 16 24 16 24s16-12 16-24C32 7.164 24.836 0 16 0z" fill="#e74c3c" stroke="#c0392b" stroke-width="1.5"/>' +
            '<circle cx="16" cy="14" r="6" fill="#fff"/>' +
            '</svg>'
          ),
          size: new window.AMap.Size(32, 40),
          imageSize: new window.AMap.Size(32, 40),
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

        // 编辑态不创建 hover 弹窗、不绑 mouseover/mouseout
        // AMap 2.0 没有 CustomOverlay 类：用 AMap.Marker + content HTML 实现 DOM overlay
        if (interactionMode !== 'edit' && child && child.type) {
          overlay = new window.AMap.Marker({
            position: [lng, lat],
            content: `<div class="m3d-marker-popup" style="
              background:#fff;
              border-radius:12px;
              box-shadow:0 4px 24px rgba(0,0,0,0.18);
              padding:8px;
              box-sizing:border-box;
              overflow:hidden;
              width:${popupWidth}px;
              height:${popupHeight}px;
            ">${renderChildHtml(child, popupWidth - 16, popupHeight - 16)}</div>`,
            offset: new window.AMap.Pixel(-(popupWidth / 2), -(popupHeight + 48)),
            zIndex: 101,
            anchor: 'top-left',
          })
          overlay.hide()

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
        for (const id of [..._markers.keys()]) {
          this.removeMarker(id)
        }
      },

      setPlacementMode(enabled) {
        if (_destroyed || !map) return
        _placementMode = enabled
        // ===== TEMPORARY PROBE: 不再禁用 dragEnable，看 click 是否 fire =====
        // map.setStatus({
        //   dragEnable: !enabled,
        //   rotateEnable: !enabled,
        // })
        // ===== END PROBE =====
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
        if (!map) return

        if (interactionMode === 'edit') {
          // 编辑态：AMap 2.0 3D 模式下 map.on('click'/'mousedown'/'mouseup') 事件不可靠
          // （相机手势循环吞事件），改在容器 DOM 上装原生监听，用 containerToLngLat 转坐标
          const containerEl = map.getContainer()
          if (!containerEl) return

          // 清理旧监听器
          if (_domMouseDownHandler) {
            containerEl.removeEventListener('mousedown', _domMouseDownHandler)
            _domMouseDownHandler = null
          }
          if (_domMouseUpHandler) {
            containerEl.removeEventListener('mouseup', _domMouseUpHandler)
            _domMouseUpHandler = null
          }

          if (callback) {
            _domMouseDownHandler = (e) => {
              if (e.button !== 0) return
              const rect = containerEl.getBoundingClientRect()
              _domDownPixel = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
                ts: performance.now(),
              }
            }
            _domMouseUpHandler = (e) => {
              if (e.button !== 0) return
              if (!_placementMode) return
              if (!_domDownPixel) return
              const rect = containerEl.getBoundingClientRect()
              const upX = e.clientX - rect.left
              const upY = e.clientY - rect.top
              const dx = Math.abs(upX - _domDownPixel.x)
              const dy = Math.abs(upY - _domDownPixel.y)
              const dt = performance.now() - _domDownPixel.ts
              _domDownPixel = null
              // 点击判定：像素位移 ≤ 4px 且时长 < 300ms
              if (dx <= 4 && dy <= 4 && dt < 300) {
                const lnglat = map.containerToLngLat(new window.AMap.Pixel(upX, upY))
                if (lnglat) {
                  _onMarkerPlaced && _onMarkerPlaced({ lng: lnglat.lng, lat: lnglat.lat })
                }
              }
            }
            containerEl.addEventListener('mousedown', _domMouseDownHandler)
            containerEl.addEventListener('mouseup', _domMouseUpHandler)
          }
        } else {
          // 预览态：AMap click 事件在纯 2D/俯视角下工作正常
          if (_mapClickListener) {
            map.off('click', _mapClickListener)
            _mapClickListener = null
          }
          if (callback) {
            _mapClickListener = (e) => {
              if (_placementMode && _onMarkerPlaced) {
                _onMarkerPlaced({ lng: e.lnglat.lng, lat: e.lnglat.lat })
              }
            }
            map.on('click', _mapClickListener)
          }
        }
      },

      onMarkerDragged(callback) {
        _onMarkerDragged = callback
      },

      destroy() {
        if (_destroyed) return
        this.clearMarkers()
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

/** 动态加载 AMap SDK（script 标签注入）。缓存 loading promise，防多实例并发插入多个 script 标签。 */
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
    addMarker: (data) => data?.id || '',
    removeMarker: noop,
    updateMarker: noop,
    clearMarkers: noop,
    setPlacementMode: noop,
    onMarkerPlaced: noop,
    onMarkerDragged: noop,
  }
}
