// 黄金测试：锁定 StageTrack 拆分前的关键行为，确保后续拆分子组件不改变行为。
// 覆盖：seedFromPlan、adoptDraft 三桶合并与字段归一、dedupeState、tab 计数、
// save 的 emit 结构、综述采纳。通过 w.vm 访问内部方法（拆分后这些方法可能移入
// composable，届时同步调整入口，但断言的「行为」必须不变）。
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import StageTrack from '@/modules/practice/mine/StageTrack.vue'

// summarizeCollected 走网络，mock 掉；其余子组件不发请求，用真实实现。
vi.mock('@/modules/practice/mine/extract.js', async (orig) => {
  const actual = await orig()
  return { ...actual, summarizeCollected: vi.fn() }
})
import { summarizeCollected } from '@/modules/practice/mine/extract.js'

function makeDossier(overrides = {}) {
  return {
    id: 'd1', title: 'T', idea: '', village: '小朱湾',
    plan: {
      goal: '', topic: '非遗竹编', targetVillage: '小朱湾', metrics: [],
      expected: '', background: '', methods: [], risks: [], phases: [], source: 'ai',
    },
    refs: [],
    collected: { metricValues: [], materials: [], people: [], places: [] },
    ...overrides,
  }
}

describe('StageTrack 黄金测试 —— seedFromPlan', () => {
  it('方案里的计划指标首次进入时补入采集表（不重复）', () => {
    const dossier = makeDossier({
      plan: { ...makeDossier().plan, metrics: [{ name: '年收入', unit: '元' }, { name: '游客量', unit: '人次' }] },
      collected: { metricValues: [{ name: '年收入', before: '1', after: '2', unit: '元', category: '' }], materials: [], people: [], places: [] },
    })
    const w = mount(StageTrack, { props: { dossier } })
    const names = w.vm.state.metricValues.map((m) => m.name)
    expect(names).toContain('年收入')
    expect(names).toContain('游客量') // 新计划指标补入
    expect(names.filter((n) => n === '年收入')).toHaveLength(1) // 已有的不重复
  })
})

describe('StageTrack 黄金测试 —— adoptDraft 采纳合并', () => {
  it('people：新条目按完整形状入 state', () => {
    const w = mount(StageTrack, { props: { dossier: makeDossier() } })
    w.vm.draft.people.push({ name: '张篾匠', role: '手艺人', quote: '竹编四十年', story: '', highlight: '', category: '手艺人' })
    w.vm.adoptDraft('people', 0)
    expect(w.vm.state.people).toHaveLength(1)
    expect(w.vm.state.people[0]).toMatchObject({ name: '张篾匠', role: '手艺人', quote: '竹编四十年', category: '手艺人' })
    expect(w.vm.draft.people).toHaveLength(0) // 采纳后从草稿移除
  })

  it('people：同名合并，已有非空字段不被覆盖', () => {
    const dossier = makeDossier({ collected: { metricValues: [], materials: [], places: [], people: [{ name: '张篾匠', role: '书记', quote: '', story: '', highlight: '', category: '' }] } })
    const w = mount(StageTrack, { props: { dossier } })
    w.vm.draft.people.push({ name: '张篾匠', role: '手艺人', quote: '你好', story: '', highlight: '', category: '' })
    w.vm.adoptDraft('people', 0)
    expect(w.vm.state.people).toHaveLength(1) // 合并不新增
    expect(w.vm.state.people[0].role).toBe('书记') // 已有非空不覆盖
    expect(w.vm.state.people[0].quote).toBe('你好') // 空字段补上
  })

  it('metrics：draft 的 value 归一化为 state 的 after', () => {
    const w = mount(StageTrack, { props: { dossier: makeDossier() } })
    w.vm.draft.metrics.push({ name: '游客量', value: '5000', unit: '人次', insight: '翻倍', category: '产业' })
    w.vm.adoptDraft('metrics', 0)
    const m = w.vm.state.metricValues.find((x) => x.name === '游客量')
    expect(m).toBeTruthy()
    expect(m.after).toBe('5000') // value → after
    expect(m.before).toBe('') // 新增 before 为空
    expect(m.unit).toBe('人次')
    expect(m.category).toBe('产业')
  })

  it('materialHints：新条目打上 type=其他、source=auto', () => {
    const w = mount(StageTrack, { props: { dossier: makeDossier() } })
    w.vm.draft.materialHints.push({ name: '竹编工艺濒危', summary: '仅剩5位传承人', theme: '非遗传承', note: '' })
    w.vm.adoptDraft('materialHints', 0)
    const found = w.vm.state.materials.find((m) => m.name === '竹编工艺濒危')
    expect(found).toBeTruthy()
    expect(found.source).toBe('auto')
    expect(found.type).toBe('其他')
    expect(found.theme).toBe('非遗传承')
  })
})

describe('StageTrack 黄金测试 —— dedupeState 去重', () => {
  it('四桶同名项合并，dedupeMsg 报告合并条数', async () => {
    const dossier = makeDossier({
      collected: {
        metricValues: [{ name: '收入', before: '1', after: '', unit: '', category: '' }, { name: '收入', before: '', after: '2', unit: '元', category: '' }],
        materials: [], places: [],
        people: [{ name: '李四', role: '村民', quote: '', story: '', highlight: '', category: '' }, { name: '李四', role: '', quote: '很好', story: '', highlight: '', category: '' }],
      },
    })
    const w = mount(StageTrack, { props: { dossier } })
    w.vm.dedupeState()
    expect(w.vm.state.metricValues).toHaveLength(1) // 收入合并
    expect(w.vm.state.people).toHaveLength(1) // 李四合并
    expect(w.vm.dedupeMsg).toContain('已合并')
  })
})

describe('StageTrack 黄金测试 —— tab 计数徽标', () => {
  it('tabs 计数反映各桶数量', () => {
    const dossier = makeDossier({
      collected: {
        metricValues: [{ name: 'a', before: '', after: '1', unit: '', category: '' }],
        people: [{ name: 'p', role: '', quote: '', story: '', highlight: '', category: '' }],
        places: [{ name: 'pl', date: '', event: '', note: '', category: '' }],
        materials: [{ name: '发现1', source: 'auto', theme: '文化', summary: 's' }],
      },
    })
    const w = mount(StageTrack, { props: { dossier } })
    const byKey = Object.fromEntries(w.vm.tabs.map((t) => [t.key, t.count]))
    expect(byKey.data).toBe(1)
    expect(byKey.people).toBe(1)
    expect(byKey.places).toBe(1)
    expect(byKey.findings).toBe(1) // source=auto 归发现
  })
})

describe('StageTrack 黄金测试 —— save emit 结构', () => {
  it('save 发出 collected 六字段快照', async () => {
    const w = mount(StageTrack, { props: { dossier: makeDossier() } })
    w.vm.save()
    const emissions = w.emitted('update')
    expect(emissions).toBeTruthy()
    const payload = emissions[emissions.length - 1][0]
    expect(payload.collected).toBeTruthy()
    expect(Object.keys(payload.collected).sort()).toEqual(
      ['highlights', 'materials', 'metricValues', 'people', 'places', 'summary'].sort(),
    )
  })
})

describe('StageTrack 黄金测试 —— 综述采纳', () => {
  it('adoptSummary 把草稿写进 state 并 emit', async () => {
    const w = mount(StageTrack, { props: { dossier: makeDossier() } })
    w.vm.summaryDraft.summary = '本次实践成效显著'
    w.vm.summaryDraft.highlights = ['亮点一', '  ', '亮点二']
    w.vm.summaryDraft.has = true
    w.vm.adoptSummary()
    expect(w.vm.state.summary).toBe('本次实践成效显著')
    expect(w.vm.state.highlights).toEqual(['亮点一', '亮点二']) // 空白亮点被过滤
    expect(w.vm.summaryDraft.has).toBe(false)
  })
})
