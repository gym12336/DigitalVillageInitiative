import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

function fakeContainer() {
  return document.createElement('div')
}

describe('createScene', () => {
  let createScene
  let origCreateElement

  beforeEach(async () => {
    vi.resetModules()

    // Stub document.createElement for 'script' to fail immediately in jsdom
    // (script tags never fire onload/onerror in jsdom). Save & restore.
    origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag, ...args) => {
      if (tag === 'script') {
        const el = origCreateElement(tag, ...args)
        // Trigger onerror on next microtask so the promise rejects immediately
        Object.defineProperty(el, 'src', {
          set(_val) {
            Promise.resolve().then(() => {
              if (el.onerror) el.onerror(new ErrorEvent('error'))
            })
          },
          configurable: true,
        })
        return el
      }
      return origCreateElement(tag, ...args)
    })

    const mod = await import('@/modules/builder/editor/map3d/amapScene.js')
    createScene = mod.createScene
  })

  afterEach(() => {
    vi.restoreAllMocks()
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

  it('triggers sdk-load-failed error when script fails to load', async () => {
    let err = null
    const container = fakeContainer()
    const ctrl = await createScene(container, {
      lng: 100, lat: 23,
      amapJsKey: 'k',
      amapSecurityJsCode: 's',
      onError: (e) => { err = e },
    })
    // Script tag triggers onerror → sdk-load-failed
    expect(err).not.toBeNull()
    expect(err.type).toBe('sdk-load-failed')
    // Controller should still be safe noop
    expect(typeof ctrl.flyTo).toBe('function')
    expect(typeof ctrl.destroy).toBe('function')
    expect(() => ctrl.destroy()).not.toThrow()
  })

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
})

describe('createScene — overlay bubble propagation (regression: click swallowed by Text/Circle)', () => {
  let TextCtor
  let CircleCtor
  let origCreateElement

  beforeEach(async () => {
    vi.resetModules()

    // Stub script injection so loadAmapSDK resolves synchronously (we pre-install window.AMap)
    origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag, ...args) => {
      if (tag === 'script') {
        const el = origCreateElement(tag, ...args)
        Object.defineProperty(el, 'src', {
          set(_val) { Promise.resolve().then(() => { if (el.onload) el.onload() }) },
          configurable: true,
        })
        return el
      }
      return origCreateElement(tag, ...args)
    })

    // Track ctor calls
    TextCtor = vi.fn()
    CircleCtor = vi.fn()

    const noopEntity = () => ({
      setText: () => {}, setPosition: () => {}, setCenter: () => {}, setRadius: () => {},
      setDraggable: () => {}, on: () => {}, getPosition: () => ({ lng: 0, lat: 0 }),
      show: () => {}, hide: () => {},
    })

    window.AMap = {
      Map: vi.fn(function () {
        return {
          on: () => {}, off: () => {}, add: () => {}, remove: () => {},
          setZoom: () => {}, setPitch: () => {}, setStatus: () => {},
          setZoomAndCenter: () => {}, getZoom: () => 17, getPitch: () => 60,
          getContainer: () => document.createElement('div'), destroy: () => {}, resize: () => {},
        }
      }),
      TileLayer: Object.assign(vi.fn(), {
        Satellite: vi.fn(function () { return {} }),
        RoadNet: vi.fn(function () { return {} }),
      }),
      Text: vi.fn(function (opts) { TextCtor(opts); return noopEntity() }),
      Circle: vi.fn(function (opts) { CircleCtor(opts); return noopEntity() }),
      Icon: vi.fn(function () { return {} }),
      Marker: vi.fn(function () { return noopEntity() }),
      CustomOverlay: vi.fn(function () { return noopEntity() }),
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.AMap
    delete window._AMapSecurityConfig
  })

  it('constructs AMap.Text with village name', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k',
      amapSecurityJsCode: 's',
      villageName: '竹塘村',
      showRangeCircle: true,
      rangeRadius: 500,
      onError: () => {},
    })
    expect(TextCtor).toHaveBeenCalledTimes(1)
    expect(TextCtor.mock.calls[0][0]).toMatchObject({ text: '竹塘村' })
  })

  it('constructs AMap.Circle with default radius', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k',
      amapSecurityJsCode: 's',
      villageName: '',
      showRangeCircle: true,
      rangeRadius: 500,
      onError: () => {},
    })
    expect(CircleCtor).toHaveBeenCalledTimes(1)
    expect(CircleCtor.mock.calls[0][0]).toMatchObject({ radius: 500 })
  })
})

describe('createScene — marker popup uses AMap.CustomOverlay', () => {
  let CustomOverlayCtor
  let overlayInstance
  let markerInstance
  let mapInstance
  let origCreateElement

  beforeEach(async () => {
    vi.resetModules()

    origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag, ...args) => {
      if (tag === 'script') {
        const el = origCreateElement(tag, ...args)
        Object.defineProperty(el, 'src', {
          set(_val) { Promise.resolve().then(() => { if (el.onload) el.onload() }) },
          configurable: true,
        })
        return el
      }
      return origCreateElement(tag, ...args)
    })

    CustomOverlayCtor = vi.fn()
    overlayInstance = {
      show: vi.fn(),
      hide: vi.fn(),
    }
    const markerHandlers = {}
    markerInstance = {
      on: vi.fn((event, cb) => { markerHandlers[event] = cb }),
      _fire: (event, ...args) => markerHandlers[event] && markerHandlers[event](...args),
      getPosition: () => ({ lng: 100, lat: 23 }),
      setDraggable: () => {},
    }
    mapInstance = {
      on: () => {}, off: () => {}, add: vi.fn(), remove: vi.fn(),
      setZoom: () => {}, setPitch: () => {}, setStatus: () => {},
      setZoomAndCenter: () => {}, getZoom: () => 17, getPitch: () => 60,
      getContainer: () => document.createElement('div'), destroy: () => {}, resize: () => {},
    }

    const noopEntity = () => ({
      setText: () => {}, setPosition: () => {}, setCenter: () => {}, setRadius: () => {},
      on: () => {},
    })

    window.AMap = {
      Map: vi.fn(() => mapInstance),
      TileLayer: Object.assign(vi.fn(), {
        Satellite: vi.fn(() => ({})),
        RoadNet: vi.fn(() => ({})),
      }),
      Text: vi.fn(() => noopEntity()),
      Circle: vi.fn(() => noopEntity()),
      Icon: vi.fn(() => ({})),
      Marker: vi.fn(() => markerInstance),
      CustomOverlay: vi.fn(function (html, opts) {
        CustomOverlayCtor(html, opts)
        return overlayInstance
      }),
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.AMap
    delete window._AMapSecurityConfig
  })

  it('addMarker with child creates AMap.CustomOverlay', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    ctrl.addMarker({
      id: 'm1', lng: 100, lat: 23,
      child: { type: 'text', props: { text: 'hi' } },
      popupWidth: 240, popupHeight: 180,
    })
    expect(CustomOverlayCtor).toHaveBeenCalledTimes(1)
    const html = CustomOverlayCtor.mock.calls[0][0]
    expect(typeof html).toBe('string')
    expect(html).toContain('m3d-marker-popup')
    // offset is an array
    const overlayOpts = CustomOverlayCtor.mock.calls[0][1]
    expect(Array.isArray(overlayOpts.offset)).toBe(true)
  })

  it('marker mouseover shows overlay after 200ms, mouseout hides after 200ms', async () => {
    vi.useFakeTimers()
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    ctrl.addMarker({
      id: 'm1', lng: 100, lat: 23,
      child: { type: 'text', props: { text: 'hi' } },
      popupWidth: 240, popupHeight: 180,
    })
    markerInstance._fire('mouseover')
    vi.advanceTimersByTime(250)
    expect(overlayInstance.show).toHaveBeenCalledTimes(1)
    markerInstance._fire('mouseout')
    vi.advanceTimersByTime(250)
    expect(overlayInstance.hide).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('addMarker adds overlay to map', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    mapInstance.add.mockClear()
    ctrl.addMarker({
      id: 'm1', lng: 100, lat: 23,
      child: { type: 'text', props: { text: 'hi' } },
      popupWidth: 240, popupHeight: 180,
    })
    // map.add should be called for both marker and overlay
    const args = mapInstance.add.mock.calls.map(c => c[0])
    expect(args).toContain(markerInstance)
    expect(args).toContain(overlayInstance)
  })

  it('removeMarker hides and removes overlay from map', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    ctrl.addMarker({
      id: 'm1', lng: 100, lat: 23,
      child: { type: 'text', props: { text: 'hi' } },
      popupWidth: 240, popupHeight: 180,
    })
    mapInstance.remove.mockClear()
    ctrl.removeMarker('m1')
    expect(overlayInstance.hide).toHaveBeenCalled()
    const removeArgs = mapInstance.remove.mock.calls.map(c => c[0])
    expect(removeArgs).toContain(overlayInstance)
  })
})

describe('createScene — marker pin uses AMap.Icon with SVG data URI', () => {
  let MarkerCtor
  let IconCtor
  let origCreateElement

  beforeEach(async () => {
    vi.resetModules()

    origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag, ...args) => {
      if (tag === 'script') {
        const el = origCreateElement(tag, ...args)
        Object.defineProperty(el, 'src', {
          set(_val) { Promise.resolve().then(() => { if (el.onload) el.onload() }) },
          configurable: true,
        })
        return el
      }
      return origCreateElement(tag, ...args)
    })

    MarkerCtor = vi.fn()
    IconCtor = vi.fn()

    const noopEntity = () => ({
      setText: () => {}, setPosition: () => {}, setCenter: () => {}, setRadius: () => {},
      on: () => {}, setDraggable: () => {}, getPosition: () => ({ lng: 0, lat: 0 }),
      show: () => {}, hide: () => {},
    })

    window.AMap = {
      Map: vi.fn(() => ({
        on: () => {}, off: () => {}, add: () => {}, remove: () => {},
        setZoom: () => {}, setPitch: () => {}, setStatus: () => {},
        setZoomAndCenter: () => {}, getZoom: () => 17, getPitch: () => 60,
        getContainer: () => document.createElement('div'), destroy: () => {}, resize: () => {},
      })),
      TileLayer: Object.assign(vi.fn(), {
        Satellite: vi.fn(() => ({})),
        RoadNet: vi.fn(() => ({})),
      }),
      Text: vi.fn(() => noopEntity()),
      Circle: vi.fn(() => noopEntity()),
      Icon: vi.fn(function (opts) { IconCtor(opts); return {} }),
      Marker: vi.fn(function (opts) { MarkerCtor(opts); return noopEntity() }),
      CustomOverlay: vi.fn(() => ({ show: () => {}, hide: () => {} })),
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.AMap
    delete window._AMapSecurityConfig
  })

  it('constructs AMap.Icon with SVG data URI for pin marker', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    ctrl.addMarker({ id: 'm1', lng: 100, lat: 23, child: null, popupWidth: 240, popupHeight: 180 })
    expect(IconCtor).toHaveBeenCalledTimes(1)
    const iconOpts = IconCtor.mock.calls[0][0]
    expect(typeof iconOpts.image).toBe('string')
    expect(iconOpts.image).toContain('data:image/svg+xml')
    expect(iconOpts.imageSize).toEqual([32, 40])
    expect(iconOpts.imageOffset).toEqual([-16, -40])
  })

  it('constructs AMap.Marker with icon (not content HTML)', async () => {
    const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
    const ctrl = await createScene(fakeContainer(), {
      lng: 100, lat: 23,
      amapJsKey: 'k', amapSecurityJsCode: 's',
      onError: () => {},
    })
    ctrl.addMarker({ id: 'm1', lng: 100, lat: 23, child: null, popupWidth: 240, popupHeight: 180 })
    expect(MarkerCtor).toHaveBeenCalledTimes(1)
    const opts = MarkerCtor.mock.calls[0][0]
    expect(opts.icon).toBeDefined()
    expect(opts.content).toBeUndefined()
    // offset is an array
    expect(Array.isArray(opts.offset)).toBe(true)
  })
})

// -- interactionMode 测试（编辑态/预览态差异）--
describe('createScene — interactionMode', () => {
  let origCreateElement
  let mapInstance
  let mapEventHandlers
  let CustomOverlayCtor
  let overlayInstance

  function setupAMap(overrides = {}) {
    mapEventHandlers = {}
    mapInstance = {
      on: vi.fn((event, cb) => { mapEventHandlers[event] = cb }),
      off: vi.fn((event, cb) => { delete mapEventHandlers[event] }),
      add: vi.fn(), remove: vi.fn(),
      setZoom: vi.fn(), setPitch: vi.fn(), setStatus: vi.fn(),
      setZoomAndCenter: vi.fn(), getZoom: () => 17, getPitch: () => 60,
      getContainer: () => document.createElement('div'), destroy: () => {}, resize: () => {},
      ...overrides,
    }
    CustomOverlayCtor = vi.fn()
    overlayInstance = { show: vi.fn(), hide: vi.fn() }

    const noopEntity = () => ({
      setText: () => {}, setPosition: () => {}, setCenter: () => {}, setRadius: () => {},
      on: () => {}, setDraggable: () => {}, getPosition: () => ({ lng: 0, lat: 0 }),
      show: () => {}, hide: () => {},
    })

    window.AMap = {
      Map: vi.fn(() => mapInstance),
      TileLayer: Object.assign(vi.fn(), {
        Satellite: vi.fn(() => ({})),
        RoadNet: vi.fn(() => ({})),
      }),
      Text: vi.fn(() => noopEntity()),
      Circle: vi.fn(() => noopEntity()),
      Icon: vi.fn(() => ({})),
      Marker: vi.fn(() => noopEntity()),
      CustomOverlay: vi.fn((html, opts) => {
        CustomOverlayCtor(html, opts)
        return overlayInstance
      }),
    }
  }

  beforeEach(async () => {
    vi.resetModules()

    origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag, ...args) => {
      if (tag === 'script') {
        const el = origCreateElement(tag, ...args)
        Object.defineProperty(el, 'src', {
          set(_val) { Promise.resolve().then(() => { if (el.onload) el.onload() }) },
          configurable: true,
        })
        return el
      }
      return origCreateElement(tag, ...args)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.AMap
    delete window._AMapSecurityConfig
  })

  describe('edit mode', () => {
    it('does NOT call setZoomAndCenter on initial load (no fly-in)', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        villageName: '',
        onError: () => {},
      })
      expect(mapInstance.setZoomAndCenter).not.toHaveBeenCalled()
    })

    it('flyTo uses duration=0', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        villageName: '',
        onError: () => {},
      })
      ctrl.flyTo(101, 24)
      expect(mapInstance.setZoomAndCenter).toHaveBeenCalledWith(17, [101, 24], false, 0)
    })

    it('addMarker does NOT create CustomOverlay and does NOT bind mouseover/mouseout', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      ctrl.addMarker({
        id: 'm1', lng: 100, lat: 23,
        child: { type: 'text', props: { text: 'hi' } },
        popupWidth: 240, popupHeight: 180,
      })
      // No CustomOverlay should be created in edit mode
      expect(CustomOverlayCtor).not.toHaveBeenCalled()
    })

    it('onMarkerPlaced uses mousedown+mouseup (not click)', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })

      // Should register mousedown/mouseup/dragend, not click
      expect(mapInstance.on).toHaveBeenCalledWith('mousedown', expect.any(Function))
      expect(mapInstance.on).toHaveBeenCalledWith('mouseup', expect.any(Function))
      expect(mapInstance.on).toHaveBeenCalledWith('dragend', expect.any(Function))
      expect(mapInstance.on).not.toHaveBeenCalledWith('click', expect.any(Function))
    })

    it('mousedown+mouseup within threshold triggers onMarkerPlaced when placement mode is on', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })
      ctrl.setPlacementMode(true)

      // Simulate mousedown
      mapEventHandlers['mousedown']({ lnglat: { lng: 100.5, lat: 23.5 } })
      // Simulate mouseup at same position (within threshold)
      mapEventHandlers['mouseup']({ lnglat: { lng: 100.5, lat: 23.5 } })

      expect(placed).not.toBeNull()
      expect(placed.lng).toBe(100.5)
      expect(placed.lat).toBe(23.5)
    })

    it('mousedown+mouseup with displacement exceeding threshold does NOT trigger', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })
      ctrl.setPlacementMode(true)

      // Simulate mousedown
      mapEventHandlers['mousedown']({ lnglat: { lng: 100, lat: 23 } })
      // Simulate mouseup with significant displacement (> 0.00001 degrees)
      mapEventHandlers['mouseup']({ lnglat: { lng: 100.001, lat: 23.001 } })

      expect(placed).toBeNull()
    })

    it('mousedown+mouseup exceeding 300ms does NOT trigger', async () => {
      let fakeNow = 0
      const origNow = performance.now.bind(performance)
      performance.now = vi.fn(() => fakeNow)

      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })
      ctrl.setPlacementMode(true)

      // Simulate mousedown at t=0
      mapEventHandlers['mousedown']({ lnglat: { lng: 100, lat: 23 } })
      // Advance fake time past 300ms
      fakeNow = 400
      // Simulate mouseup at same position but too late
      mapEventHandlers['mouseup']({ lnglat: { lng: 100, lat: 23 } })

      expect(placed).toBeNull()
      performance.now = origNow
    })

    it('dragend within 300ms of mouseup → mouseup is discarded', async () => {
      let fakeNow = 0
      const origNow = performance.now.bind(performance)
      performance.now = vi.fn(() => fakeNow)

      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })
      ctrl.setPlacementMode(true)

      // Simulate mousedown at t=0
      mapEventHandlers['mousedown']({ lnglat: { lng: 100, lat: 23 } })
      // Simulate dragend at t=50 (drag just ended)
      fakeNow = 50
      mapEventHandlers['dragend']()
      // Advance to t=100
      fakeNow = 100
      // Simulate mouseup at same position — but dragend was just 50ms ago
      mapEventHandlers['mouseup']({ lnglat: { lng: 100, lat: 23 } })

      expect(placed).toBeNull()
      performance.now = origNow
    })

    it('onMarkerPlaced unbinds old handlers when called again', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      ctrl.onMarkerPlaced(() => {})
      expect(mapInstance.off).not.toHaveBeenCalled()  // first call: no prior handlers

      ctrl.onMarkerPlaced(() => {})
      expect(mapInstance.off).toHaveBeenCalledWith('mousedown', expect.any(Function))
      expect(mapInstance.off).toHaveBeenCalledWith('mouseup', expect.any(Function))
      expect(mapInstance.off).toHaveBeenCalledWith('dragend', expect.any(Function))
    })
  })

  describe('preview mode (regression)', () => {
    it('calls setZoomAndCenter on initial load (fly-in present)', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'preview',
        villageName: '',
        onError: () => {},
      })
      expect(mapInstance.setZoomAndCenter).toHaveBeenCalled()
    })

    it('flyTo uses default FLY_DURATION (2500ms)', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'preview',
        villageName: '',
        onError: () => {},
      })
      ctrl.flyTo(101, 24)
      expect(mapInstance.setZoomAndCenter).toHaveBeenCalledWith(17, [101, 24], false, 2500)
    })

    it('addMarker creates CustomOverlay for child markers', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'preview',
        onError: () => {},
      })
      ctrl.addMarker({
        id: 'm1', lng: 100, lat: 23,
        child: { type: 'text', props: { text: 'hi' } },
        popupWidth: 240, popupHeight: 180,
      })
      expect(CustomOverlayCtor).toHaveBeenCalledTimes(1)
    })

    it('onMarkerPlaced uses click event', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'preview',
        onError: () => {},
      })
      ctrl.onMarkerPlaced(() => {})
      expect(mapInstance.on).toHaveBeenCalledWith('click', expect.any(Function))
    })

    it('defaults to preview mode when interactionMode is omitted', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        villageName: '',
        onError: () => {},
      })
      // With default preview mode, fly-in should be triggered
      expect(mapInstance.setZoomAndCenter).toHaveBeenCalled()
    })
  })
})
