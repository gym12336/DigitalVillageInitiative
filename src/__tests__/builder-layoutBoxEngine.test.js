import { describe, it, expect } from 'vitest'
import { calcLayoutSlots, DEFAULT_RATIOS, LAYOUTS_FOR_COUNT } from '@/modules/builder/editor/layoutBoxEngine'

describe('layoutBoxEngine.calcLayoutSlots', () => {
  it('horizontal 3 列 → 3 slots + 2 dividers', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'horizontal', [33, 33, 34], 3)
    expect(slots).toHaveLength(3)
    expect(dividers).toHaveLength(2)
    // 所有 slot y=12（PAD）, 高度 = 600 - 24 = 576
    for (const s of slots) {
      expect(s.y).toBe(12)
      expect(s.h).toBe(600 - 24)
    }
  })

  it('vertical 2 列 → 2 slots + 1 divider', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'vertical', [50, 50], 2)
    expect(slots).toHaveLength(2)
    expect(dividers).toHaveLength(1)
    // 所有 slot x=12
    for (const s of slots) expect(s.x).toBe(12)
  })

  it('grid-2x2 → 4 slots + 2 dividers', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'grid-2x2', [50, 50, 50, 50], 4)
    expect(slots).toHaveLength(4)
    expect(dividers).toHaveLength(2)
  })

  it('main-right → 左宽右窄', () => {
    const { slots } = calcLayoutSlots(900, 600, 'main-right', [67, 33], 2)
    expect(slots[0].w).toBeGreaterThan(slots[1].w)
  })

  it('main-left → 左窄右宽', () => {
    const { slots } = calcLayoutSlots(900, 600, 'main-left', [33, 67], 2)
    expect(slots[0].w).toBeLessThan(slots[1].w)
  })

  it('1+2-right → 3 slots，左侧全高、右侧分上下', () => {
    const { slots } = calcLayoutSlots(900, 600, '1+2-right', [60, 50], 3)
    expect(slots).toHaveLength(3)
    expect(slots[0].h).toBe(600 - 24) // 全高
    expect(slots[1].h + slots[2].h).toBeLessThan(600) // 分上下
  })

  it('2+1-top → 3 slots，上排 2 个、下排 1 个', () => {
    const { slots } = calcLayoutSlots(900, 600, '2+1-top', [50, 50], 3)
    expect(slots).toHaveLength(3)
    expect(slots[0].w).toBeLessThan(slots[2].w) // 上排左窄
    expect(slots[2].w).toBe(900 - 24) // 下排全宽
  })

  it('空 Ratios → 用均分', () => {
    const { slots } = calcLayoutSlots(900, 600, 'horizontal', [], 3)
    expect(slots).toHaveLength(3)
  })

  it('default case（未知 layout）→ fallback horizontal', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'unknown-layout', [50, 50], 2)
    expect(slots).toHaveLength(2)
  })

  it('零尺寸容器 → 负 inner 尺寸，slots 可能出界但不抛', () => {
    expect(() => calcLayoutSlots(0, 0, 'horizontal', [50, 50], 2)).not.toThrow()
  })

  it('单 slot → 无 divider', () => {
    const { slots, dividers } = calcLayoutSlots(200, 200, 'horizontal', [100], 1)
    expect(slots).toHaveLength(1)
    expect(dividers).toHaveLength(0)
  })

  // —— 补充未覆盖的布局类型 ——

  it('main-bottom → 上高下低 + 水平 divider', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'main-bottom', [67, 33], 2)
    expect(slots).toHaveLength(2)
    expect(slots[0].h).toBeGreaterThan(slots[1].h)
    expect(dividers).toHaveLength(1)
    expect(dividers[0].dir).toBe('v')
  })

  it('main-top → 上低下高 + 水平 divider', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'main-top', [33, 67], 2)
    expect(slots).toHaveLength(2)
    expect(slots[0].h).toBeLessThan(slots[1].h)
    expect(dividers).toHaveLength(1)
    expect(dividers[0].dir).toBe('v')
  })

  it('2+1-right → 3 slots，左侧上下 2 个、右侧全高', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, '2+1-right', [50, 60], 3)
    expect(slots).toHaveLength(3)
    expect(slots[2].h).toBe(600 - 24) // 右侧全高
    expect(slots[0].h + slots[1].h).toBeLessThan(600) // 左分上下
    expect(dividers).toHaveLength(2)
  })

  it('1+2-bottom → 3 slots，上排 1 个全宽、下排 2 个分左右', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, '1+2-bottom', [60, 50], 3)
    expect(slots).toHaveLength(3)
    expect(slots[0].w).toBe(900 - 24) // 上排全宽
    expect(slots[1].w + slots[2].w).toBeLessThan(900) // 下排分左右
    expect(dividers).toHaveLength(2)
  })

  it('DEFAULT_RATIOS 对所有已知布局都有定义', () => {
    const layouts = ['horizontal', 'vertical', 'grid-2x2', 'main-right', 'main-left',
      'main-bottom', 'main-top', '1+2-right', '2+1-right', '1+2-bottom', '2+1-top']
    for (const layout of layouts) {
      expect(DEFAULT_RATIOS[layout]).toBeDefined()
    }
  })

  it('LAYOUTS_FOR_COUNT 对 2/3/4 都有布局', () => {
    expect(LAYOUTS_FOR_COUNT[2].length).toBeGreaterThanOrEqual(6)
    expect(LAYOUTS_FOR_COUNT[3].length).toBeGreaterThanOrEqual(6)
    expect(LAYOUTS_FOR_COUNT[4].length).toBeGreaterThanOrEqual(3)
  })
})
