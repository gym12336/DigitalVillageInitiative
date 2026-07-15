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
