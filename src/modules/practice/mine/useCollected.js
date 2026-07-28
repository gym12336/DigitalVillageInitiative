// useCollected：实践「采集数据」的状态与操作逻辑，从 StageTrack.vue 抽出。
// 持有 state（四桶采集数据 + summary/highlights）与 draft（待审校四桶），
// 提供：数据生命周期(clone/save/seedFromPlan)、AI 抽取并入(mergeDraft/adopt*/dedupe)、
// 综述(summarize/adoptSummary)、增删。
//
// 用法：const c = useCollected(props, emit)；组件模板与子组件从 c 取状态与方法。
// 行为由 mine-stageTrack-golden.test.js 锁定，抽取过程保持等价。
import { reactive, ref, computed, watch } from 'vue'
import { summarizeCollected } from './extract.js'
import { applyEditOp, describeOp } from './editApply.js'
import { MERGE_FIELDS, mergeEntity, dedupeByName } from './collected.js'

// 从 dossier.collected 克隆出可编辑的采集态（补默认字段）。
function clone(d) {
  const c = d.collected || {}
  return {
    metricValues: (c.metricValues || []).map((m) => ({ category: '', ...m })),
    materials: (c.materials || []).map((m) => ({ type: '照片', ...m })),
    people: (c.people || []).map((p) => ({ category: '', ...p })),
    places: (c.places || []).map((p) => ({ category: '', ...p })),
    summary: c.summary || '',
    highlights: Array.isArray(c.highlights) ? c.highlights.slice() : [],
  }
}

export function useCollected(props, emit) {
  const state = reactive(clone(props.dossier))
  const draft = reactive({ people: [], metrics: [], materialHints: [], places: [] })
  const justSaved = ref(false)
  const dedupeMsg = ref('')

  // —— 保存：emit collected 六字段快照给父组件落库 ——
  function save() {
    emit('update', {
      collected: {
        metricValues: state.metricValues.map((m) => ({ ...m })),
        materials: state.materials.map((m) => ({ ...m })),
        people: state.people.map((p) => ({ ...p })),
        places: state.places.map((p) => ({ ...p })),
        summary: state.summary || '',
        highlights: Array.isArray(state.highlights) ? state.highlights.slice() : [],
      },
    })
    justSaved.value = true
    setTimeout(() => (justSaved.value = false), 1800)
  }

  // 首次进入：把方案里计划的指标补进采集表（若尚未登记）。
  function seedFromPlan() {
    const planned = props.dossier.plan?.metrics || []
    const have = new Set(state.metricValues.map((m) => m.name))
    for (const pm of planned) {
      if (pm.name && !have.has(pm.name)) {
        state.metricValues.push({ name: pm.name, before: '', after: '', unit: pm.unit || '', category: '' })
      }
    }
  }
  seedFromPlan()

  watch(
    () => props.dossier.id,
    () => {
      Object.assign(state, clone(props.dossier))
      seedFromPlan()
    },
  )

  // —— 待审校并入：合并一次抽取结果（追加、去重），返回新增条数 ——
  function mergeDraft(r) {
    let added = 0
    const key = (o, fs) => fs.map((f) => String(o?.[f] || '').trim()).join('|')
    for (const p of r.people || []) {
      if (key(p, ['name', 'quote']) === '|') continue
      if (draft.people.some((x) => key(x, ['name', 'quote']) === key(p, ['name', 'quote']))) continue
      draft.people.push({ ...p }); added++
    }
    for (const m of r.metrics || []) {
      if (key(m, ['name', 'value']) === '|') continue
      if (draft.metrics.some((x) => key(x, ['name', 'value']) === key(m, ['name', 'value']))) continue
      draft.metrics.push({ ...m }); added++
    }
    for (const h of r.materialHints || []) {
      if (key(h, ['name']) === '') continue
      if (draft.materialHints.some((x) => key(x, ['name']) === key(h, ['name']))) continue
      draft.materialHints.push({ ...h }); added++
    }
    for (const p of r.places || []) {
      if (key(p, ['name']) === '') continue
      if (draft.places.some((x) => key(x, ['name']) === key(p, ['name']))) continue
      draft.places.push({ ...p }); added++
    }
    return added
  }

  function onExtracted(r) { mergeDraft(r) }

  // UploadPanel 上传完成：材料入清单，抽取草稿并入待审校。
  function onImported({ materials, drafts } = {}) {
    for (const m of materials || []) state.materials.push({ ...m })
    if (drafts) mergeDraft(drafts)
    save()
  }

  // —— 采纳单条：并入 state，同名去重合并，从 draft 移除，保存 ——
  function adoptDraft(kind, i) {
    if (kind === 'people') {
      const p = draft.people[i]
      const dup = state.people.find((x) => x.name === p.name)
      if (dup) mergeEntity(dup, p, MERGE_FIELDS.people)
      else state.people.push({ name: p.name, role: p.role || '', quote: p.quote || '', story: p.story || '', highlight: p.highlight || '', category: p.category || '' })
      draft.people.splice(i, 1)
    } else if (kind === 'metrics') {
      const m = draft.metrics[i]
      // draft 用 value，state 用 after：先归一成 state 形状再合并/新增。
      const norm = { name: m.name, before: '', after: m.value || '', unit: m.unit || '', insight: m.insight || '', isHighlight: !!m.isHighlight, category: m.category || '' }
      const dup = state.metricValues.find((x) => x.name === m.name)
      if (dup) mergeEntity(dup, norm, MERGE_FIELDS.metrics)
      else state.metricValues.push(norm)
      draft.metrics.splice(i, 1)
    } else if (kind === 'materialHints') {
      const h = draft.materialHints[i]
      const dup = state.materials.find((x) => x.name === h.name)
      if (dup) mergeEntity(dup, h, MERGE_FIELDS.materials)
      else state.materials.push({ type: '其他', name: h.name, note: h.note || '', summary: h.summary || '', theme: h.theme || '', source: 'auto' })
      draft.materialHints.splice(i, 1)
    } else if (kind === 'places') {
      const p = draft.places[i]
      const dup = state.places.find((x) => x.name === p.name)
      if (dup) mergeEntity(dup, p, MERGE_FIELDS.places)
      else state.places.push({ name: p.name, date: p.date || '', event: p.event || '', note: p.note || '', category: p.category || '' })
      draft.places.splice(i, 1)
    }
    save()
  }

  // 批量采纳/丢弃某类（从后往前采纳以保下标稳定）。
  function adoptAll(kind) {
    const map = { people: draft.people, metrics: draft.metrics, materialHints: draft.materialHints, places: draft.places }
    const arr = map[kind] || []
    for (let i = arr.length - 1; i >= 0; i--) adoptDraft(kind, i)
  }
  function discardAll(kind) {
    const map = { people: draft.people, metrics: draft.metrics, materialHints: draft.materialHints, places: draft.places }
    const arr = map[kind] || []
    arr.splice(0, arr.length)
  }

  // —— 去重：四桶同名项合并 ——
  function dedupeState() {
    let n = 0
    n += dedupeByName(state.people, MERGE_FIELDS.people)
    n += dedupeByName(state.metricValues, MERGE_FIELDS.metrics)
    n += dedupeByName(state.materials, MERGE_FIELDS.materials)
    n += dedupeByName(state.places, MERGE_FIELDS.places)
    if (n > 0) { dedupeMsg.value = `已合并 ${n} 条重复项`; save() }
    else dedupeMsg.value = '没有重复项'
    setTimeout(() => (dedupeMsg.value = ''), 2500)
  }

  // —— AI 自然语言编辑：待确认操作区 ——
  const editOps = ref([])
  function onEditOps(ops) {
    editOps.value = ops.map((op) => ({ op, desc: describeOp(state, op) }))
  }
  function confirmEditOp(i) {
    const entry = editOps.value[i]
    if (!entry) return
    const r = applyEditOp(state, entry.op)
    if (r.ok) { editOps.value.splice(i, 1); save() }
    else { entry.error = r.desc }
  }
  function confirmAllEdits() {
    for (let i = editOps.value.length - 1; i >= 0; i--) confirmEditOp(i)
  }
  function discardEditOps() { editOps.value = [] }

  // 给 TrackExtract 的四桶精简快照（含每桶所有可编辑字段）。
  const editSnapshot = computed(() => ({
    people: state.people.map((p) => ({ name: p.name, role: p.role, quote: p.quote, story: p.story, highlight: p.highlight, category: p.category })),
    metrics: state.metricValues.map((m) => ({ name: m.name, before: m.before, after: m.after, unit: m.unit, insight: m.insight, category: m.category })),
    places: state.places.map((p) => ({ name: p.name, date: p.date, event: p.event, note: p.note, category: p.category })),
    materials: state.materials.filter((m) => m.source === 'auto').map((m) => ({ name: m.name, note: m.note, summary: m.summary, theme: m.theme })),
  }))

  // —— 综述：AI 生成 ——
  const summarizing = ref(false)
  const summaryMsg = ref('')
  const summarySource = ref('')
  const summaryDraft = reactive({ summary: '', highlights: [], has: false, source: '' })

  async function onSummarize() {
    if (summarizing.value) return
    summarizing.value = true
    summaryMsg.value = ''
    try {
      const r = await summarizeCollected({
        people: state.people,
        metricValues: state.metricValues,
        materials: state.materials,
        topic: props.dossier.plan?.topic || '',
        village: props.dossier.village || props.dossier.plan?.targetVillage || '',
      })
      summarySource.value = r.source
      if (r.source === 'empty') {
        summaryMsg.value = '还没有可综述的采集数据，请先补充素材/数据/人物/发现。'
        summaryDraft.has = false
      } else if (r.source === 'error' || (!r.summary && !r.highlights.length)) {
        summaryMsg.value = '综述暂未生成，可补充材料后重试。'
        summaryDraft.has = false
      } else {
        summaryDraft.summary = r.summary || ''
        summaryDraft.highlights = Array.isArray(r.highlights) ? r.highlights.slice() : []
        summaryDraft.source = r.source
        summaryDraft.has = true
        summaryMsg.value = ''
      }
    } catch {
      summaryMsg.value = '生成失败，请重试。'
      summarySource.value = 'error'
    } finally {
      summarizing.value = false
    }
  }

  function adoptSummary() {
    state.summary = summaryDraft.summary
    state.highlights = summaryDraft.highlights.filter((h) => String(h).trim())
    summaryDraft.has = false
    summaryMsg.value = '成果综述已采纳 ✓'
    save()
  }

  // —— 增删 ——
  function addMetric() { state.metricValues.push({ name: '', before: '', after: '', unit: '', category: '' }) }
  function removeMetric(i) { state.metricValues.splice(i, 1) }
  function addPerson() { state.people.push({ name: '', role: '', quote: '', category: '' }) }
  function removePerson(i) { state.people.splice(i, 1) }
  function addPlace() { state.places.push({ name: '', date: '', event: '', note: '', category: '' }) }

  // 按分类 / 全部批量删除。bucketKey 为 state 上的数组字段名。
  function removeByCategory(bucketKey, cat) {
    const arr = state[bucketKey]
    if (!Array.isArray(arr)) return
    const fallback = '未分类'
    const n = arr.filter((it) => ((it.category || '').trim() || fallback) === cat).length
    if (!n) return
    if (!confirm(`确定删除「${cat}」分类下的 ${n} 条吗?`)) return
    for (let i = arr.length - 1; i >= 0; i--) {
      if (((arr[i].category || '').trim() || fallback) === cat) arr.splice(i, 1)
    }
    save()
  }
  function removeAll(bucketKey, label) {
    const arr = state[bucketKey]
    if (!Array.isArray(arr) || !arr.length) return
    if (!confirm(`确定清空全部 ${arr.length} 条${label}吗?此操作不可撤销。`)) return
    arr.splice(0, arr.length)
    save()
  }

  return {
    state, draft, justSaved, dedupeMsg,
    save, seedFromPlan, mergeDraft, onExtracted, onImported,
    adoptDraft, adoptAll, discardAll, dedupeState,
    editOps, onEditOps, confirmEditOp, confirmAllEdits, discardEditOps, editSnapshot,
    summarizing, summaryMsg, summarySource, summaryDraft, onSummarize, adoptSummary,
    addMetric, removeMetric, addPerson, removePerson, addPlace, removeByCategory, removeAll,
  }
}
