// 采集进度看板 / 缺口分析共用的「建议达标线」与权重解析。
// 单一来源,避免 TrackProgress.vue 与 gapAnalysis.js 各写一份导致漂移。
// 目标优先取方案里 AI 分析的 plan.collectTargets;缺失则回落下列默认值(等权)。
export const MATERIAL_MIN = 8 // 材料(照片/访谈记录/调研笔记等)默认建议数
export const PEOPLE_MIN = 4 // 访谈人物默认建议数
export const DEFAULT_WEIGHTS = { task: 1, metric: 1, material: 1, people: 1 }

/**
 * 解析本档案的采集目标。AI 生成方案时可能写入 plan.collectTargets;
 * 缺失/非法则回落默认常量与等权。
 * @param {object} plan - 档案的方案对象
 * @returns {{ material: number, people: number, weights: {task,metric,material,people} }}
 */
export function resolveTargets(plan) {
  const ct = plan && typeof plan === 'object' ? plan.collectTargets : null
  const posInt = (v, fallback) => {
    const n = Math.round(Number(v))
    return Number.isFinite(n) && n > 0 ? n : fallback
  }
  const posNum = (v) => {
    const n = Number(v)
    return Number.isFinite(n) && n > 0 ? n : 1
  }
  const w = ct && typeof ct.weights === 'object' ? ct.weights : {}
  return {
    material: posInt(ct && ct.material, MATERIAL_MIN),
    people: posInt(ct && ct.people, PEOPLE_MIN),
    weights: {
      task: posNum(w.task),
      metric: posNum(w.metric),
      material: posNum(w.material),
      people: posNum(w.people),
    },
  }
}
