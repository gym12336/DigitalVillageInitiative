import { describe, it, expect } from 'vitest'
import {
  createComponent,
  createTextComponent,
  createImageComponent,
  createChartComponent,
  createTimelineComponent,
  createDatatableComponent,
  createSensorComponent,
  createLayoutBoxComponent,
  createFlowBoxComponent,
  createMap3DComponent,
  createDocumentComponent,
  defaultCsvFor,
  createEmptyChildComponent,
} from '../modules/builder/editor/componentFactory.js'

describe('componentFactory', () => {
  describe('createTextComponent', () => {
    it('returns a text component with defaults', () => {
      const c = createTextComponent(100, 200)
      expect(c.type).toBe('text')
      expect(c.x).toBe(100)
      expect(c.y).toBe(200)
      expect(c.width).toBe(300)
      expect(c.height).toBe(96)
      expect(c.props.text).toBe('新建文本')
      expect(c.props.fontSize).toBe(34)
      expect(c.props.color).toBe('#1f2937')
      expect(c.props.fontWeight).toBe(700)
      expect(c.props.textAlign).toBe('left')
      expect(c.props.backgroundColor).toBe('transparent')
    })
  })

  describe('createImageComponent', () => {
    it('returns an image component with defaults', () => {
      const c = createImageComponent(0, 0)
      expect(c.type).toBe('image')
      expect(c.width).toBe(320)
      expect(c.height).toBe(220)
      expect(c.props.objectFit).toBe('cover')
      expect(c.props.borderRadius).toBe(0)
      expect(c.props.autoRefresh).toBe(false)
      expect(c.props.refreshInterval).toBe(60)
    })
  })

  describe('createChartComponent', () => {
    it('returns a chart component with defaults and sample CSV', () => {
      const c = createChartComponent(0, 0)
      expect(c.type).toBe('chart')
      expect(c.width).toBe(520)
      expect(c.height).toBe(320)
      expect(c.props.chartType).toBe('bar')
      expect(c.props.title).toBe('图表标题')
      expect(c.props.labelColumn).toBe('label')
      expect(c.props.valueColumn).toBe('value')
      expect(c.props.csvText).toContain('label,value')
    })
  })

  describe('createSensorComponent', () => {
    it('returns a sensor component with defaults and 4 sensors', () => {
      const c = createSensorComponent(0, 0)
      expect(c.type).toBe('agri-sensor')
      expect(c.width).toBe(430)
      expect(c.height).toBe(400)
      expect(c.props.sensors).toHaveLength(4)
      expect(c.props.sensors[0]).toEqual({
        name: '温度', value: 26.5, unit: '°C', status: 'normal',
      })
    })
  })

  describe('createMap3DComponent', () => {
    it('returns a map-3d component with all default props', () => {
      const c = createMap3DComponent(100, 200)
      expect(c.type).toBe('map-3d')
      expect(c.x).toBe(100)
      expect(c.y).toBe(200)
      expect(c.width).toBe(640)
      expect(c.height).toBe(420)

      // 定位默认值
      expect(c.props.villageName).toBe('')
      expect(c.props.centerLng).toBeNull()
      expect(c.props.centerLat).toBeNull()
      expect(c.props.region).toBe('')

      // 搜索筛选默认值
      expect(c.props.filterProvince).toBe('')
      expect(c.props.filterCity).toBe('')

      // 视觉默认值
      expect(c.props.showRangeCircle).toBe(true)
      expect(c.props.rangeRadius).toBe(500)

      // 编辑态缩略图默认值
      expect(c.props.thumbnailZoom).toBe(17)

      // markers
      expect(c.props.markers).toEqual([])

      // 确认废弃字段已删除
      expect(c.props.terrainExaggeration).toBeUndefined()
      expect(c.props.defaultHeight).toBeUndefined()
      expect(c.props.defaultPitch).toBeUndefined()
      expect(c.props.minZoomHeight).toBeUndefined()
      expect(c.props.maxZoomHeight).toBeUndefined()
    })
  })

  describe('createComponent', () => {
    it('dispatches to correct factory by type', () => {
      expect(createComponent('text', 10, 20).type).toBe('text')
      expect(createComponent('image', 10, 20).type).toBe('image')
      expect(createComponent('chart', 10, 20).type).toBe('chart')
      expect(createComponent('agri-sensor', 10, 20).type).toBe('agri-sensor')
      expect(createComponent('map-3d', 10, 20).type).toBe('map-3d')
      expect(createComponent('document', 10, 20).type).toBe('document')
    })

    it('throws on unknown component type', () => {
      expect(() => createComponent('unknown-type', 0, 0)).toThrow('Unknown component type: unknown-type')
    })
  })

  describe('createTimelineComponent', () => {
    it('returns a timeline component with defaults', () => {
      const c = createTimelineComponent(50, 60)
      expect(c.type).toBe('timeline')
      expect(c.x).toBe(50)
      expect(c.y).toBe(60)
      expect(c.width).toBe(600)
      expect(c.height).toBe(360)
      expect(c.props.title).toBe('发展历程')
      expect(c.props.events).toHaveLength(3)
      expect(c.props.events[0].date).toBe('2020-03')
      expect(c.props.events[0].popupWidth).toBe(280)
    })
  })

  describe('createDatatableComponent', () => {
    it('returns a datatable component with defaults', () => {
      const c = createDatatableComponent(0, 0)
      expect(c.type).toBe('datatable')
      expect(c.width).toBe(560)
      expect(c.height).toBe(340)
      expect(c.props.title).toBe('荣誉资质')
      expect(c.props.columns).toEqual(['荣誉名称', '颁发单位', '时间'])
      expect(c.props.rows).toHaveLength(2)
    })
  })

  describe('createLayoutBoxComponent', () => {
    it('returns a layout-box component with defaults', () => {
      const c = createLayoutBoxComponent(0, 0)
      expect(c.type).toBe('layout-box')
      expect(c.width).toBe(800)
      expect(c.height).toBe(500)
      expect(c.props.slotCount).toBe(2)
      expect(c.props.layout).toBe('horizontal')
      expect(c.props.splitRatios).toEqual([50, 50])
      expect(c.props.children).toEqual([null, null])
    })
  })

  describe('createFlowBoxComponent', () => {
    it('returns a flow-box component with defaults', () => {
      const c = createFlowBoxComponent(10, 20)
      expect(c.type).toBe('flow-box')
      expect(c.x).toBe(10)
      expect(c.y).toBe(20)
      expect(c.width).toBe(900)
      expect(c.height).toBe(500)
      expect(c.props.children).toEqual([])
      expect(c.props.activeIndex).toBe(0)
      expect(c.props.autoPlay).toBe(true)
      expect(c.props.interval).toBe(5)
      expect(c.props.animation).toBe('slide')
      expect(c.props.animationDuration).toBe(400)
    })
  })

  describe('defaultCsvFor', () => {
    it('returns pie chart CSV', () => {
      expect(defaultCsvFor('pie')).toContain('label,value')
    })

    it('returns stacked-bar CSV with 3 series', () => {
      const csv = defaultCsvFor('stacked-bar')
      expect(csv).toContain('系列1,系列2,系列3')
    })

    it('returns dumbbell CSV', () => {
      const csv = defaultCsvFor('dumbbell')
      expect(csv).toContain('start,end')
    })

    it('returns trend-badge CSV', () => {
      const csv = defaultCsvFor('trend-badge')
      expect(csv).toContain('change')
    })

    it('returns radar CSV', () => {
      const csv = defaultCsvFor('radar')
      expect(csv).toContain('产业兴旺,生态宜居')
    })

    it('returns sankey CSV', () => {
      const csv = defaultCsvFor('sankey')
      expect(csv).toContain('source,target,value')
    })

    it('returns default CSV for unknown type', () => {
      const csv = defaultCsvFor('unknown')
      expect(csv).toContain('label,value')
      expect(csv).toContain('类别A,35')
    })
  })

  describe('createDocumentComponent', () => {
    it('returns a document component with defaults', () => {
      const c = createDocumentComponent(100, 200)
      expect(c.type).toBe('document')
      expect(c.x).toBe(100)
      expect(c.y).toBe(200)
      expect(c.width).toBe(800)
      expect(c.height).toBe(500)
      expect(c.props.title).toBe('')
      expect(c.props.fileUrl).toBe('')
      expect(c.props.fileName).toBe('')
      expect(c.props.fileKind).toBe('')
      expect(c.props.child).toBeNull()
    })
  })

  describe('createEmptyChildComponent', () => {
    it('creates a child text component with minimal defaults', () => {
      const c = createEmptyChildComponent('text')
      expect(c.type).toBe('text')
      expect(c.width).toBe(200)
      expect(c.height).toBe(60)
      expect(c.props.text).toBe('文本内容')
      expect(c.props.fontSize).toBe(16)
      expect(c.props.fontWeight).toBe(400)
      expect(c.props.textAlign).toBe('center')
    })

    it('creates a child image component', () => {
      const c = createEmptyChildComponent('image')
      expect(c.type).toBe('image')
      expect(c.width).toBe(240)
      expect(c.height).toBe(160)
      expect(c.props.objectFit).toBe('cover')
    })

    it('creates a child chart component', () => {
      const c = createEmptyChildComponent('chart')
      expect(c.type).toBe('chart')
      expect(c.width).toBe(260)
      expect(c.height).toBe(180)
      expect(c.props.chartType).toBe('bar')
    })

    it('creates a child agri-sensor component', () => {
      const c = createEmptyChildComponent('agri-sensor')
      expect(c.type).toBe('agri-sensor')
      expect(c.width).toBe(240)
      expect(c.props.sensors).toHaveLength(1)
    })

    it('creates a child timeline component', () => {
      const c = createEmptyChildComponent('timeline')
      expect(c.type).toBe('timeline')
      expect(c.width).toBe(300)
      expect(c.props.events).toHaveLength(1)
    })

    it('creates a child datatable component', () => {
      const c = createEmptyChildComponent('datatable')
      expect(c.type).toBe('datatable')
      expect(c.width).toBe(280)
      expect(c.props.columns).toEqual(['列1'])
    })

    it('throws on unknown child component type', () => {
      expect(() => createEmptyChildComponent('unknown')).toThrow('Unknown child component type: unknown')
    })
  })

  describe('createComponent with chartType', () => {
    it('passes chartType through to chart component', () => {
      const c = createComponent('chart', 10, 20, 'pie')
      expect(c.type).toBe('chart')
      expect(c.props.chartType).toBe('pie')
      expect(c.props.csvText).toContain('label,value')
    })
  })
})
