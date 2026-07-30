import { describe, expect, it } from 'vitest'
import {
  filterAndSortGoods,
  getFavoriteCount,
  getGoodsAction,
  parseGoodsPreferences,
  toggleGoodsId,
} from '@/modules/goods/goodsCatalog.js'

const goods = [
  {
    id: 'tea', name: '云雾茶', origin: '湖北', village: '茶园村', guardian: '周师傅',
    category: '农副产品', status: '可购买', price: 88, views: 100, favorites: 8,
    createdAt: '2026-07-01', tags: ['高山茶'], specs: [{ label: '规格', value: '80g' }],
  },
  {
    id: 'basket', name: '竹编篮', origin: '四川', village: '竹艺村', guardian: '陈师傅',
    category: '非遗作品', status: '预售中', price: 128, views: 260, favorites: 7,
    createdAt: '2026-07-03', tags: ['手工编织'], specs: [],
  },
  {
    id: 'scarf', name: '草木染围巾', origin: '云南', village: '染坊村', guardian: '杨师傅',
    category: '文创设计', status: '众筹中', price: 108, views: 180, favorites: 8,
    createdAt: '2026-07-02', tags: ['蓝靛'], specs: [],
  },
]

describe('filterAndSortGoods', () => {
  it('跨名称、产地、守护人、标签和规格搜索', () => {
    expect(filterAndSortGoods(goods, { keyword: '周师傅' }).map((item) => item.id)).toEqual(['tea'])
    expect(filterAndSortGoods(goods, { keyword: '手工编织' }).map((item) => item.id)).toEqual(['basket'])
    expect(filterAndSortGoods(goods, { keyword: '80g' }).map((item) => item.id)).toEqual(['tea'])
  })

  it('组合分类、状态和仅看收藏筛选', () => {
    const favoriteIds = new Set(['scarf'])
    expect(filterAndSortGoods(goods, {
      category: '文创设计', status: '众筹中', favoriteOnly: true, favoriteIds,
    }).map((item) => item.id)).toEqual(['scarf'])
  })

  it('用户收藏立即影响收藏数和排序，且不修改原数组', () => {
    const original = [...goods]
    const result = filterAndSortGoods(goods, { sortBy: 'fav', favoriteIds: new Set(['scarf']) })
    expect(result.map((item) => item.id)).toEqual(['scarf', 'tea', 'basket'])
    expect(getFavoriteCount(goods[2], new Set(['scarf']))).toBe(9)
    expect(goods).toEqual(original)
  })

  it('支持价格双向排序和热度排序', () => {
    expect(filterAndSortGoods(goods, { sortBy: 'priceAsc' }).map((item) => item.id)).toEqual(['tea', 'scarf', 'basket'])
    expect(filterAndSortGoods(goods, { sortBy: 'priceDesc' }).map((item) => item.id)).toEqual(['basket', 'scarf', 'tea'])
    expect(filterAndSortGoods(goods, { sortBy: 'hot' }).map((item) => item.id)).toEqual(['basket', 'scarf', 'tea'])
  })
})

describe('goods preferences', () => {
  it('按商品独立切换状态且不修改原集合', () => {
    const before = new Set(['tea'])
    const after = toggleGoodsId(before, 'scarf')
    expect([...before]).toEqual(['tea'])
    expect([...after]).toEqual(['tea', 'scarf'])
    expect([...toggleGoodsId(after, 'tea')]).toEqual(['scarf'])
  })

  it('只恢复当前商品库中的有效 ID，并安全处理损坏数据', () => {
    const validIds = new Set(['tea', 'basket'])
    const parsed = parseGoodsPreferences('{"likedIds":["tea","gone"],"favoriteIds":["basket",9]}', validIds)
    expect([...parsed.likedIds]).toEqual(['tea'])
    expect([...parsed.favoriteIds]).toEqual(['basket'])
    expect(parseGoodsPreferences('{bad json', validIds).favoriteIds.size).toBe(0)
  })
})

describe('getGoodsAction', () => {
  it.each([
    ['可购买', '联系购买', 'buy'],
    ['预售中', '参与预售', 'preorder'],
    ['众筹中', '支持众筹', 'crowdfund'],
    ['未知', '咨询详情', 'inquiry'],
  ])('为 %s 返回正确行动', (status, label, tone) => {
    expect(getGoodsAction(status)).toMatchObject({ label, tone })
  })
})
