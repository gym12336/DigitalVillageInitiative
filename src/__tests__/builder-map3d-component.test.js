import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'

// Stub amapScene — never load real AMap in jsdom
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

// Stub amapStatic
vi.mock('@/modules/builder/editor/map3d/amapStatic.js', () => ({
  buildStaticMapUrl: vi.fn(({ lng, lat, zoom, width, height, key }) =>
    key ? `https://restapi.amap.com/v3/staticmap?location=${lng},${lat}&zoom=${zoom}&size=${width}*${height}` : ''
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

beforeEach(() => {
  vi.clearAllMocks()
})

function makeComponent(overrides = {}) {
  return reactive({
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
  })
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
    // Container is rendered but createScene should NOT be called
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    expect(createScene).not.toHaveBeenCalled()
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

  it('updates marker position on marker drag', async () => {
    const markers = [
      { id: 'm1', lng: 100, lat: 23, child: null, popupWidth: 240, popupHeight: 180 },
    ]
    const comp = makeComponent({ centerLng: 100, centerLat: 23, markers })
    mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const result = await createScene.mock.results[createScene.mock.results.length - 1].value
    expect(result.onMarkerDragged).toHaveBeenCalled()
    const cb = result.onMarkerDragged.mock.calls[0][0]
    cb('m1', 103, 26)
    expect(comp.props.markers[0].lng).toBe(103)
    expect(comp.props.markers[0].lat).toBe(26)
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

  it('syncs markers array changes to scene controller', async () => {
    const comp = makeComponent({ centerLng: 100, centerLat: 23, markers: [] })
    mount(Map3DComponent, {
      props: { component: comp, mode: 'preview' },
    })
    await nextTick()
    await nextTick()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const result = await createScene.mock.results[createScene.mock.results.length - 1].value

    // Push a new marker directly to the array
    comp.props.markers.push({
      id: 'm_new', lng: 104, lat: 27, child: null, popupWidth: 240, popupHeight: 180,
    })
    await nextTick()
    await nextTick()

    // Should trigger clearMarkers + re-add
    expect(result.clearMarkers).toHaveBeenCalled()
    expect(result.addMarker).toHaveBeenCalled()
  })
})
