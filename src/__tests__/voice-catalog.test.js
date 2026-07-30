import { describe, expect, it } from 'vitest'

import {
  filterAndSortDemands,
  getDeadlineMeta,
  getVoiceStatusMeta,
  parseStoredIds,
  toggleVoiceId,
} from '@/modules/voice/voiceCatalog.js'

const demands = [
  {
    id: 'a', title: '竹编影像记录', town: '四都乡', village: '陈家铺村', type: '文化挖掘',
    status: '待响应', majors: ['传媒类'], publishTime: '2026-07-01', deadline: '2026-08-01',
    views: 20, favorites: 3, desc: '记录传统竹编技艺',
  },
  {
    id: 'b', title: '电商运营培训', town: '江湾镇', village: '篁岭村', type: '产业帮扶',
    status: '响应中', majors: ['电商类'], publishTime: '2026-07-05', deadline: '2026-07-30',
    views: 80, favorites: 10, desc: '帮助村民搭建网店',
  },
  {
    id: 'c', title: '字段不完整的需求', type: '产业帮扶', status: '待响应',
    publishTime: '2026-06-01', views: 0, favorites: 0,
  },
]

describe('voiceCatalog', () => {
  it('组合搜索、类型和收藏筛选，并安全处理缺失字段', () => {
    expect(filterAndSortDemands(demands, { keyword: '竹编' }).map((d) => d.id)).toEqual(['a'])
    expect(filterAndSortDemands(demands, {
      type: '产业帮扶', favoriteOnly: true, favoriteIds: new Set(['b']),
    }).map((d) => d.id)).toEqual(['b'])
    expect(() => filterAndSortDemands(demands, { keyword: '不存在' })).not.toThrow()
  })

  it('按浏览、收藏、截止日期和发布时间稳定排序', () => {
    expect(filterAndSortDemands(demands, { sortBy: 'views' }).map((d) => d.id)).toEqual(['b', 'a', 'c'])
    expect(filterAndSortDemands(demands, { sortBy: 'favorites' }).map((d) => d.id)).toEqual(['b', 'a', 'c'])
    expect(filterAndSortDemands(demands, { sortBy: 'deadline' }).map((d) => d.id)).toEqual(['b', 'a', 'c'])
    expect(filterAndSortDemands(demands).map((d) => d.id)).toEqual(['b', 'a', 'c'])
  })

  it('未知状态使用中性信息而不是已完成', () => {
    expect(getVoiceStatusMeta('待确认')).toMatchObject({
      className: 'st-unknown', label: '进展待确认', action: '咨询进展',
    })
    expect(getVoiceStatusMeta('已完成').actionTone).toBe('complete')
  })

  it('生成临近、过期和无效截止日期提示', () => {
    const now = '2026-07-28T12:00:00+08:00'
    expect(getDeadlineMeta('2026-07-30', now)).toEqual({ label: '2 天后截止', tone: 'urgent' })
    expect(getDeadlineMeta('2026-07-20', now).tone).toBe('overdue')
    expect(getDeadlineMeta('', now)).toEqual({ label: '截止日期待确认', tone: 'neutral' })
  })

  it('损坏存储返回空集合，并过滤非字符串 ID', () => {
    expect(parseStoredIds('{broken')).toEqual(new Set())
    expect(parseStoredIds(JSON.stringify(['v1', 2, '', 'v2']))).toEqual(new Set(['v1', 'v2']))
  })

  it('切换 ID 时不修改原集合', () => {
    const original = new Set(['v1'])
    const removed = toggleVoiceId(original, 'v1')
    const added = toggleVoiceId(original, 'v2')
    expect(original).toEqual(new Set(['v1']))
    expect(removed).toEqual(new Set())
    expect(added).toEqual(new Set(['v1', 'v2']))
  })
})
