import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  state,
  resetState,
  addComponentAt,
  deleteComponent,
  selectComponent,
  moveComponent,
  bringToFront,
  cloneComponent,
  copySelected,
  pasteClipboard,
  undo,
  redo,
  setZoom,
  selectByRect,
  getSelected,
  save,
  load,
  saveToDB,
  loadFromDB,
} from '../modules/builder/editor/stageEditor.js'

// Mock the builder API functions
vi.mock('../modules/builder/builderApi.js', () => ({
  apiLoadDocuments: vi.fn(),
  apiSaveDocument: vi.fn(),
}))

import { apiLoadDocuments, apiSaveDocument } from '../modules/builder/builderApi.js'

beforeEach(() => {
  resetState()
  vi.clearAllMocks()
})

describe('stageEditor', () => {
  describe('addComponentAt', () => {
    it('adds a text component and returns its id', () => {
      const id = addComponentAt('text', 100, 200)
      expect(id).toBe(1)
      expect(state.components).toHaveLength(1)
      expect(state.components[0].type).toBe('text')
      expect(state.components[0].x).toBe(100)
      expect(state.components[0].y).toBe(200)
    })

    it('auto-selects the new component', () => {
      addComponentAt('text', 0, 0)
      expect(state.selectedId).toBe(1)
    })
  })

  describe('deleteComponent', () => {
    it('removes component and clears selection', () => {
      addComponentAt('text', 0, 0)
      deleteComponent(1)
      expect(state.components).toHaveLength(0)
      expect(state.selectedId).toBeNull()
    })
  })

  describe('selectComponent', () => {
    it('sets selectedId', () => {
      addComponentAt('text', 0, 0)
      selectComponent(1)
      expect(state.selectedId).toBe(1)
    })
  })

  describe('moveComponent', () => {
    it('moves component by delta within bounds', () => {
      addComponentAt('text', 100, 100)
      moveComponent(1, 20, -10)
      expect(state.components[0].x).toBe(120)
      expect(state.components[0].y).toBe(90)
    })
  })

  describe('bringToFront', () => {
    it('moves component to end of array', () => {
      addComponentAt('text', 0, 0)
      addComponentAt('image', 10, 10)
      bringToFront(1)
      expect(state.components[state.components.length - 1].id).toBe(1)
    })
  })

  describe('cloneComponent', () => {
    it('creates a copy with offset position', () => {
      const id = addComponentAt('text', 100, 100)
      const newId = cloneComponent(id)
      expect(newId).toBe(2)
      expect(state.components).toHaveLength(2)
      expect(state.components[1].x).toBe(120)
      expect(state.components[1].y).toBe(120)
    })
  })

  describe('copy/paste', () => {
    it('copies selected then pastes at given position', () => {
      addComponentAt('text', 50, 50)
      copySelected()
      pasteClipboard(200, 300)
      expect(state.components).toHaveLength(2)
      expect(state.components[1].x).toBe(200)
      expect(state.components[1].y).toBe(300)
    })
  })

  describe('undo/redo', () => {
    it('undo reverts the last operation', () => {
      addComponentAt('text', 0, 0)
      addComponentAt('image', 10, 10)
      expect(state.components).toHaveLength(2)
      undo()
      expect(state.components).toHaveLength(1)
      expect(state.components[0].type).toBe('text')
    })

    it('redo restores the undone operation', () => {
      addComponentAt('text', 0, 0)
      addComponentAt('image', 10, 10)
      undo()
      redo()
      expect(state.components).toHaveLength(2)
    })

    it('caps history at 50 entries', () => {
      for (let i = 0; i < 60; i++) {
        addComponentAt('text', i * 10, 0)
      }
      expect(state.history.length).toBeLessThanOrEqual(50)
    })
  })

  describe('getSelected', () => {
    it('returns the selected component or null', () => {
      expect(getSelected()).toBeNull()
      addComponentAt('text', 0, 0)
      expect(getSelected().type).toBe('text')
    })
  })

  describe('save/load with custom key', () => {
    beforeEach(() => {
      localStorage.clear()
    })

    it('save uses default key "builder-save"', () => {
      addComponentAt('text', 10, 20)
      save()
      expect(localStorage.getItem('builder-save')).toBeTruthy()
    })

    it('save uses custom key when provided', () => {
      addComponentAt('text', 10, 20)
      save('builder-display-save')
      expect(localStorage.getItem('builder-display-save')).toBeTruthy()
      expect(localStorage.getItem('builder-save')).toBeFalsy()
    })

    it('load uses default key "builder-save"', () => {
      addComponentAt('text', 10, 20)
      save()
      resetState()
      const ok = load()
      expect(ok).toBe(true)
      expect(state.components).toHaveLength(1)
    })

    it('load uses custom key when provided', () => {
      addComponentAt('image', 30, 40)
      save('builder-display-save')
      resetState()
      const ok = load('builder-display-save')
      expect(ok).toBe(true)
      expect(state.components).toHaveLength(1)
      expect(state.components[0].type).toBe('image')
    })

    it('load returns false when custom key has no data', () => {
      localStorage.removeItem('builder-display-save')
      expect(load('builder-display-save')).toBe(false)
    })

    it('load returns false for invalid JSON', () => {
      localStorage.setItem('builder-save', 'not-valid-json{{{')
      expect(load()).toBe(false)
    })
  })

  describe('edge cases', () => {
    it('moveComponent does nothing for non-existent id', () => {
      addComponentAt('text', 100, 100)
      moveComponent(999, 20, 20)
      expect(state.components[0].x).toBe(100)
    })

    it('moveComponent clamps x/y to 0 on negative result', () => {
      addComponentAt('text', 5, 5)
      moveComponent(1, -20, -20)
      expect(state.components[0].x).toBe(0)
      expect(state.components[0].y).toBe(0)
    })

    it('bringToFront does nothing for non-existent id', () => {
      addComponentAt('text', 0, 0)
      bringToFront(999)
      expect(state.components).toHaveLength(1)
    })

    it('cloneComponent returns null for non-existent id', () => {
      expect(cloneComponent(999)).toBeNull()
    })

    it('copySelected does nothing when nothing selected', () => {
      copySelected()
      expect(state.clipboard).toEqual([])
    })

    it('pasteClipboard does nothing when clipboard is empty', () => {
      pasteClipboard(0, 0)
      expect(state.components).toHaveLength(0)
    })

    it('pasteClipboard offsets by 20 when x/y not provided', () => {
      addComponentAt('text', 50, 50)
      copySelected()
      pasteClipboard()
      expect(state.components).toHaveLength(2)
      expect(state.components[1].x).toBe(70)
      expect(state.components[1].y).toBe(70)
    })

    it('undo does nothing at history start', () => {
      addComponentAt('text', 0, 0)
      // After addComponentAt, historyIndex=1, history=[empty, [comp1]]
      undo()
      // undo goes to index 0 -> empty array
      expect(state.components).toHaveLength(0)
      // Second undo at index 0 should do nothing
      undo()
      expect(state.components).toHaveLength(0)
    })

    it('redo does nothing at history end', () => {
      addComponentAt('text', 0, 0)
      redo()
      expect(state.components).toHaveLength(1)
    })
  })

  describe('selectByRect', () => {
    it('selects component within rectangle', () => {
      addComponentAt('text', 100, 100)
      selectByRect(50, 50, 200, 200)
      expect(state.selectedId).toBe(1)
    })

    it('selects topmost component when overlapping', () => {
      addComponentAt('text', 100, 100)
      addComponentAt('image', 120, 120)
      selectByRect(50, 50, 500, 500)
      expect(state.selectedId).toBe(2)
    })

    it('sets selectedId to null when no component intersects', () => {
      addComponentAt('text', 100, 100)
      selectByRect(0, 0, 10, 10)
      expect(state.selectedId).toBeNull()
    })

    it('handles inverted rectangle coordinates', () => {
      addComponentAt('text', 100, 100)
      selectByRect(200, 200, 50, 50)
      expect(state.selectedId).toBe(1)
    })
  })

  describe('setZoom', () => {
    it('sets zoom within bounds', () => {
      setZoom(1.5)
      expect(state.zoom).toBe(1.5)
    })

    it('clamps zoom to minimum 0.25', () => {
      setZoom(0.1)
      expect(state.zoom).toBe(0.25)
    })

    it('clamps zoom to maximum 2', () => {
      setZoom(3)
      expect(state.zoom).toBe(2)
    })
  })

  describe('load with empty localStorage', () => {
    it('load returns false when key not found', () => {
      expect(load('non-existent-key')).toBe(false)
    })
  })

  describe('saveToDB / loadFromDB', () => {
    it('saveToDB calls apiSaveDocument with serialized state', async () => {
      addComponentAt('text', 10, 20)
      apiSaveDocument.mockResolvedValue(undefined)

      await saveToDB('dossier-1', 'editor')

      expect(apiSaveDocument).toHaveBeenCalledWith('dossier-1', {
        type: 'editor',
        payload: expect.any(String),
      })
      const payload = JSON.parse(apiSaveDocument.mock.calls[0][1].payload)
      expect(payload.components).toHaveLength(1)
      expect(payload.pageWidth).toBe(1920)
    })

    it('loadFromDB loads state from database', async () => {
      const mockPayload = JSON.stringify({
        components: [{ id: 1, type: 'text', x: 42, y: 99, width: 300, height: 96, props: {} }],
        pageWidth: 1366,
        pageHeight: 768,
        pageBackground: '#f0f0f0',
        nextId: 5,
      })
      apiLoadDocuments.mockResolvedValue([{ payload: mockPayload }])

      const ok = await loadFromDB('dossier-1', 'editor')

      expect(ok).toBe(true)
      expect(state.components).toHaveLength(1)
      expect(state.components[0].x).toBe(42)
      expect(state.pageWidth).toBe(1366)
      expect(state.pageHeight).toBe(768)
      expect(state.pageBackground).toBe('#f0f0f0')
      expect(state.nextId).toBe(5)
    })

    it('loadFromDB returns false when no documents found', async () => {
      apiLoadDocuments.mockResolvedValue([])
      const ok = await loadFromDB('dossier-1', 'editor')
      expect(ok).toBe(false)
    })

    it('loadFromDB returns false on error', async () => {
      apiLoadDocuments.mockRejectedValue(new Error('Network error'))
      const ok = await loadFromDB('dossier-1', 'editor')
      expect(ok).toBe(false)
    })
  })
})
