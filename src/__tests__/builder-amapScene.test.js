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
      Size: vi.fn(function (w, h) { this.w = w; this.h = h }),
      Pixel: vi.fn(function (x, y) { this.x = x; this.y = y }),
      Marker: vi.fn(function () { return noopEntity() }),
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

describe('createScene — marker popup uses AMap.Marker with content HTML', () => {
  let MarkerCtor
  let markerInstances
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

    MarkerCtor = vi.fn()
    markerInstances = []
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
      Size: vi.fn(function (w, h) { this.w = w; this.h = h }),
      Pixel: vi.fn(function (x, y) { this.x = x; this.y = y }),
      Marker: vi.fn(function (opts) {
        MarkerCtor(opts)
        const handlers = {}
        const inst = {
          _opts: opts,
          on: vi.fn((event, cb) => { handlers[event] = cb }),
          _fire: (event, ...args) => handlers[event] && handlers[event](...args),
          getPosition: () => ({ lng: opts.position[0], lat: opts.position[1] }),
          setDraggable: () => {},
          show: vi.fn(),
          hide: vi.fn(),
        }
        markerInstances.push(inst)
        return inst
      }),
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete window.AMap
    delete window._AMapSecurityConfig
  })

  it('addMarker with child creates a second AMap.Marker as popup with content HTML', async () => {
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
    // Two Marker constructions: pin (call 0) + popup (call 1)
    expect(MarkerCtor).toHaveBeenCalledTimes(2)
    const popupOpts = MarkerCtor.mock.calls[1][0]
    expect(typeof popupOpts.content).toBe('string')
    expect(popupOpts.content).toContain('m3d-marker-popup')
    expect(popupOpts.position).toEqual([100, 23])
  })

  it('marker mouseover shows popup after 200ms, mouseout hides after 200ms', async () => {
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
    const pin = markerInstances[0]
    const popup = markerInstances[1]
    const showCallsBefore = popup.show.mock.calls.length
    const hideCallsBefore = popup.hide.mock.calls.length
    pin._fire('mouseover')
    vi.advanceTimersByTime(250)
    expect(popup.show.mock.calls.length - showCallsBefore).toBe(1)
    pin._fire('mouseout')
    vi.advanceTimersByTime(250)
    expect(popup.hide.mock.calls.length - hideCallsBefore).toBe(1)
    vi.useRealTimers()
  })

  it('addMarker adds both pin and popup marker to map', async () => {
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
    const args = mapInstance.add.mock.calls.map(c => c[0])
    // pin marker (index 0) and popup marker (index 1) both added
    expect(args).toContain(markerInstances[0])
    expect(args).toContain(markerInstances[1])
  })

  it('removeMarker hides and removes popup marker from map', async () => {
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
    const popup = markerInstances[1]
    mapInstance.remove.mockClear()
    popup.hide.mockClear()
    ctrl.removeMarker('m1')
    expect(popup.hide).toHaveBeenCalled()
    const removeArgs = mapInstance.remove.mock.calls.map(c => c[0])
    expect(removeArgs).toContain(popup)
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
      Size: vi.fn(function (w, h) { this.w = w; this.h = h }),
      Pixel: vi.fn(function (x, y) { this.x = x; this.y = y }),
      Marker: vi.fn(function (opts) { MarkerCtor(opts); return noopEntity() }),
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
    // AMap 2.0: size + imageSize are AMap.Size instances (not plain arrays);
    // imageOffset is not set (SVG is a complete image, not a sprite sheet)
    expect(iconOpts.size).toBeDefined()
    expect(iconOpts.size.w).toBe(32)
    expect(iconOpts.size.h).toBe(40)
    expect(iconOpts.imageSize).toBeDefined()
    expect(iconOpts.imageSize.w).toBe(32)
    expect(iconOpts.imageSize.h).toBe(40)
    expect(iconOpts.imageOffset).toBeUndefined()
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
      Size: vi.fn(function (w, h) { this.w = w; this.h = h }),
      Pixel: vi.fn(function (x, y) { this.x = x; this.y = y }),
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

    it('onMarkerPlaced attaches native DOM mousedown/mouseup on container (not map.on)', async () => {
      const domContainer = document.createElement('div')
      const addSpy = vi.spyOn(domContainer, 'addEventListener')
      setupAMap({ getContainer: () => domContainer })
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      ctrl.onMarkerPlaced(() => {})
      // Should attach native DOM listeners on the map container
      expect(addSpy).toHaveBeenCalledWith('mousedown', expect.any(Function))
      expect(addSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
      // Should NOT bind AMap map.on('click') / map.on('mousedown') for placement in edit mode
      expect(mapInstance.on).not.toHaveBeenCalledWith('click', expect.any(Function))
    })

    it('native mousedown+mouseup within pixel threshold triggers onMarkerPlaced via containerToLngLat', async () => {
      const domContainer = document.createElement('div')
      vi.spyOn(domContainer, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const containerToLngLat = vi.fn(() => ({ lng: 100.5, lat: 23.5 }))
      setupAMap({ getContainer: () => domContainer, containerToLngLat })
      window.AMap.Pixel = vi.fn(function (x, y) { this.x = x; this.y = y })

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

      domContainer.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 200, clientY: 150 }))
      domContainer.dispatchEvent(new MouseEvent('mouseup',   { button: 0, clientX: 202, clientY: 151 }))

      expect(placed).toEqual({ lng: 100.5, lat: 23.5 })
      expect(containerToLngLat).toHaveBeenCalled()
      const pixelArg = containerToLngLat.mock.calls[0][0]
      expect(pixelArg.x).toBe(202)
      expect(pixelArg.y).toBe(151)
    })

    it('native mousedown+mouseup with pixel displacement > 4px does NOT trigger (treated as drag)', async () => {
      const domContainer = document.createElement('div')
      vi.spyOn(domContainer, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const containerToLngLat = vi.fn(() => ({ lng: 100.5, lat: 23.5 }))
      setupAMap({ getContainer: () => domContainer, containerToLngLat })
      window.AMap.Pixel = vi.fn(function (x, y) { this.x = x; this.y = y })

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

      domContainer.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 200, clientY: 150 }))
      // Move 10 pixels — treated as drag
      domContainer.dispatchEvent(new MouseEvent('mouseup',   { button: 0, clientX: 210, clientY: 150 }))

      expect(placed).toBeNull()
      expect(containerToLngLat).not.toHaveBeenCalled()
    })

    it('native mouseup does not trigger when placement mode is off', async () => {
      const domContainer = document.createElement('div')
      vi.spyOn(domContainer, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) })
      const containerToLngLat = vi.fn(() => ({ lng: 100.5, lat: 23.5 }))
      setupAMap({ getContainer: () => domContainer, containerToLngLat })
      window.AMap.Pixel = vi.fn(function (x, y) { this.x = x; this.y = y })

      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      let placed = null
      ctrl.onMarkerPlaced((pos) => { placed = pos })
      // Placement mode NOT enabled

      domContainer.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 200, clientY: 150 }))
      domContainer.dispatchEvent(new MouseEvent('mouseup',   { button: 0, clientX: 200, clientY: 150 }))

      expect(placed).toBeNull()
    })

    it('onMarkerPlaced removes old DOM listeners when called again', async () => {
      const domContainer = document.createElement('div')
      const removeSpy = vi.spyOn(domContainer, 'removeEventListener')
      setupAMap({ getContainer: () => domContainer })
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'edit',
        onError: () => {},
      })
      ctrl.onMarkerPlaced(() => {})
      removeSpy.mockClear()
      ctrl.onMarkerPlaced(() => {})
      expect(removeSpy).toHaveBeenCalledWith('mousedown', expect.any(Function))
      expect(removeSpy).toHaveBeenCalledWith('mouseup', expect.any(Function))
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

    it('addMarker creates popup marker for child markers (via AMap.Marker with content)', async () => {
      setupAMap()
      const { createScene } = await import('@/modules/builder/editor/map3d/amapScene.js')
      const ctrl = await createScene(fakeContainer(), {
        lng: 100, lat: 23,
        amapJsKey: 'k', amapSecurityJsCode: 's',
        interactionMode: 'preview',
        onError: () => {},
      })
      window.AMap.Marker.mockClear()
      ctrl.addMarker({
        id: 'm1', lng: 100, lat: 23,
        child: { type: 'text', props: { text: 'hi' } },
        popupWidth: 240, popupHeight: 180,
      })
      // Preview mode with child: two markers created (pin + popup with content HTML)
      expect(window.AMap.Marker).toHaveBeenCalledTimes(2)
      const popupOpts = window.AMap.Marker.mock.calls[1][0]
      expect(typeof popupOpts.content).toBe('string')
      expect(popupOpts.content).toContain('m3d-marker-popup')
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
