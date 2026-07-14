import { describe, it, expect } from 'vitest'
import { generateTemplatePlan, _internals } from '../../server/lib/planTemplate.js'

describe('planTemplate.generateTemplatePlan', () => {
  it('空输入 → 返回默认模板', () => {
    const plan = generateTemplatePlan()
    expect(plan.source).toBe('template')
    expect(plan.topic).toBe('乡村综合调研')
    expect(plan.phases).toHaveLength(3)
    expect(plan.phases[0].stage).toBe('plan')
    expect(plan.metrics.length).toBeGreaterThan(0)
  })

  it('含非遗关键词 → 匹配文化选题', () => {
    const plan = generateTemplatePlan({ idea: '去学竹编手艺' })
    expect(plan.topic).toBe('非遗文化挖掘与活化')
  })

  it('含电商关键词 → 匹配产业选题', () => {
    const plan = generateTemplatePlan({ idea: '帮村民卖农产品做电商' })
    expect(plan.topic).toBe('特色产业帮扶与品牌推广')
  })

  it('含支教关键词 → 匹配教育选题', () => {
    const plan = generateTemplatePlan({ idea: '去山村支教' })
    expect(plan.topic).toBe('教育支援与课程共建')
  })

  it('含生态/旅游关键词 → 匹配生态选题', () => {
    const plan = generateTemplatePlan({ idea: '开发民宿旅游' })
    expect(plan.topic).toBe('生态旅游与可持续规划')
  })

  it('targetVillage 从 idea 中提取村名', () => {
    const plan = generateTemplatePlan({ idea: '去桃花村调研' })
    expect(plan.targetVillage).toBe('桃花村')
  })

  it('泛称「乡村/农村/山村」不当作村名', () => {
    const plan = generateTemplatePlan({ idea: '去美丽乡村看看' })
    expect(plan.targetVillage).toBe('')
  })

  it('refs 中有 village source 卡片 → 优先取卡片标题', () => {
    const plan = generateTemplatePlan({
      idea: '调研',
      refs: [{ source: 'village', title: '梧桐村' }],
    })
    expect(plan.targetVillage).toBe('梧桐村')
  })

  it('含 startDate/endDate → background 含时段', () => {
    const plan = generateTemplatePlan({ idea: '支教', startDate: '2026-08-01', endDate: '2026-08-15' })
    expect(plan.background).toContain('2026-08-01')
    expect(plan.background).toContain('2026-08-15')
  })

  it('now 传入 → generatedAt 用指定时间', () => {
    const plan = generateTemplatePlan({ now: 1700000000000 })
    expect(plan.generatedAt).toBe(new Date(1700000000000).toISOString())
  })

  it('注入 village 参数 → 用作 targetVillage 回落', () => {
    const plan = generateTemplatePlan({ village: '李家庄' })
    expect(plan.targetVillage).toBe('李家庄')
  })

  it('phases 三阶段 tasks 含 text/output/done', () => {
    const plan = generateTemplatePlan({ idea: '竹编' })
    for (const phase of plan.phases) {
      expect(phase.tasks.length).toBeGreaterThan(0)
      for (const t of phase.tasks) {
        expect(t).toHaveProperty('text')
        expect(t).toHaveProperty('output')
        expect(t.done).toBe(false)
      }
    }
  })

  it('methods 和 risks 均为数组', () => {
    const plan = generateTemplatePlan()
    expect(Array.isArray(plan.methods)).toBe(true)
    expect(Array.isArray(plan.risks)).toBe(true)
  })

  it('idea 为 null/undefined 不抛', () => {
    expect(() => generateTemplatePlan({ idea: null })).not.toThrow()
    expect(() => generateTemplatePlan({ idea: undefined })).not.toThrow()
  })

  it('refs 含空元素不抛', () => {
    expect(() => generateTemplatePlan({ refs: [null, undefined, {}] })).not.toThrow()
  })
})
