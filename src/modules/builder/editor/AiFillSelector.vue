<!-- src/modules/builder/editor/AiFillSelector.vue -->
<template>
  <div v-if="visible" class="aif-overlay" @click.self="$emit('close')">
    <div class="aif-panel">
      <div class="aif-header">
        <span>AI 数据选择器</span>
        <button class="aif-close" @click="$emit('close')">✕</button>
      </div>

      <!-- Loading -->
      <div v-if="loading || generating" class="aif-body aif-loading">
        {{ componentType === 'text' ? '正在生成文本方案...' : componentType === 'map-3d' ? '正在搜索地点事件...' : '正在从档案材料中提取数据...' }}
      </div>

      <!-- Error -->
      <div v-else-if="error" class="aif-body aif-empty">
        <p>{{ error }}</p>
      </div>

      <!-- Chart: empty (no data yet — show generate UI) -->
      <div v-else-if="componentType === 'chart' && !items.length && !generating" class="aif-body">
        <div class="aif-chart-type-label">
          图表类型：<strong>{{ chartTypeLabel }}</strong>
          <span class="aif-hint">（在属性面板中修改）</span>
        </div>

        <div class="aif-field">
          <label>描述你想要的数据内容</label>
          <textarea
            v-model="intent"
            class="aif-intent-input"
            rows="3"
            placeholder="例如：近三年各村茶叶产量对比、帮扶前后各项指标变化"
          ></textarea>
        </div>
        <button
          class="aif-generate-btn"
          @click="onGenerateChart"
        >
          ✨ 生成
        </button>
      </div>

      <!-- Timeline: empty (no data yet — show search UI) -->
      <div v-else-if="componentType === 'timeline' && !items.length && !generating" class="aif-body">
        <div class="aif-field">
          <label>描述你想要搜索的时间范围或事件类型（可选）</label>
          <textarea
            v-model="intent"
            class="aif-intent-input"
            rows="3"
            placeholder="例如：近三年产业发展事件、基础设施建设节点"
          ></textarea>
        </div>
        <button class="aif-generate-btn" @click="onSearchTimeline">
          ✨ 搜索
        </button>
      </div>

      <!-- Map-3D: empty (no data yet — show search UI) -->
      <div v-else-if="componentType === 'map-3d' && !items.length && !generating" class="aif-body">
        <div class="aif-field">
          <label>描述你想要搜索的地点或事件类型（可选）</label>
          <textarea
            v-model="intent"
            class="aif-intent-input"
            rows="3"
            placeholder="例如：各村产业项目、基础设施建设地点"
          ></textarea>
        </div>
        <button class="aif-generate-btn" @click="onSearchMap3d">
          🔍 搜索
        </button>
      </div>

      <!-- Chart: has results -->
      <div v-else class="aif-body">
        <template v-if="componentType === 'chart'">
          <div class="aif-chart-type-label">
            图表类型：<strong>{{ chartTypeLabel }}</strong>
          </div>
          <div class="aif-field">
            <label>图表标题</label>
            <input type="text" v-model="suggestedTitle" />
          </div>
          <div class="aif-field">
            <label>选择数据项</label>
          </div>
          <!-- sankey：跳过勾选，显示数据预览 -->
          <div v-if="isSankey" class="aif-sankey-preview">
            <div class="aif-field">
              <label>已提取 {{ items.length }} 条流向数据</label>
            </div>
            <div v-for="(item, i) in items.slice(0, 10)" :key="i" class="aif-sankey-row">
              <span class="aif-sankey-node aif-sankey-source">{{ item.source }}</span>
              <span class="aif-sankey-arrow">→</span>
              <span class="aif-sankey-node aif-sankey-target">{{ item.target }}</span>
              <span class="aif-sankey-value">{{ item.value }}</span>
            </div>
            <div v-if="items.length > 10" class="aif-hint">...还有 {{ items.length - 10 }} 条</div>
          </div>

          <!-- 其余图表：勾选列表 -->
          <div v-else v-for="(item, i) in items" :key="i" class="aif-item">
            <label class="aif-check">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-label">{{ item.label }}</span>
              <span class="aif-value">
                <template v-if="props.chartType === 'radar' && dimensions.length">
                  <span v-for="(dim, di) in dimensions" :key="di" class="aif-dim-tag">{{ dim }}:{{ (item.values || [])[di] }}</span>
                </template>
                <template v-else-if="(props.chartType === 'stacked-bar' || props.chartType === 'line') && seriesNames.length">
                  <span v-for="(sn, si) in seriesNames" :key="si" class="aif-dim-tag">{{ sn }}:{{ (item.values || [])[si] }}</span>
                </template>
                <template v-else>
                  {{ item.value || item.start + ' → ' + item.end || (item.values || []).join(', ') }}
                </template>
              </span>
              <span v-if="item._source" class="aif-source">{{ item._source }}</span>
            </label>
          </div>
          <button
            class="aif-generate-btn aif-generate-btn--outline"
            @click="onGenerateChart"
            :disabled="generating"
          >
            {{ generating ? '⏳ 重新生成...' : '🔄 重新生成' }}
          </button>
        </template>

        <!-- Timeline: has results -->
        <div v-else-if="componentType === 'timeline'" class="aif-body">
          <div class="aif-field">
            <label>选择要填入的事件</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item">
            <label class="aif-check">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-label">{{ item.date }}</span>
              <span class="aif-value">{{ item.title }}</span>
            </label>
            <div class="aif-item-desc">{{ item.description }}</div>
            <button
              v-if="resolveMaterialUrl(item._source)"
              class="aif-view-source-btn"
              @click="openMaterial(item._source)"
            >📄 查看</button>
          </div>
          <button
            class="aif-generate-btn aif-generate-btn--outline"
            @click="onSearchTimeline"
            :disabled="generating"
          >
            {{ generating ? '⏳ 重新搜索...' : '🔄 重新搜索' }}
          </button>
        </div>

        <!-- Map-3D: has results -->
        <div v-else-if="componentType === 'map-3d'" class="aif-body">
          <div class="aif-field">
            <label>📍 搜到 {{ items.length }} 个地点事件</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item aif-item--map3d">
            <div class="aif-map3d-location">📍 {{ item.locationName }}</div>
            <div class="aif-map3d-title">{{ item.eventTitle }}</div>
            <div class="aif-item-desc">{{ item.description }}</div>
            <button
              v-if="resolveMaterialUrl(item._source)"
              class="aif-view-source-btn"
              @click="openMaterial(item._source)"
            >📄 查看</button>
          </div>
          <button
            class="aif-generate-btn aif-generate-btn--outline"
            @click="onSearchMap3d"
            :disabled="generating"
          >
            {{ generating ? '⏳ 重新搜索...' : '🔄 重新搜索' }}
          </button>
        </div>

        <template v-else-if="componentType === 'text'">
          <!-- Intent input area -->
          <div class="aif-field">
            <label>描述你想要的文本内容</label>
            <textarea
              v-model="intent"
              class="aif-intent-input"
              rows="3"
              placeholder="例如：介绍王家村茶产业的发展历程和成果"
              :disabled="generating"
            ></textarea>
          </div>
          <button
            class="aif-generate-btn"
            :disabled="!intent.trim() || generating"
            @click="onGenerate"
          >
            {{ generating ? '⏳ 生成中...' : '✨ 生成' }}
          </button>

          <!-- Generated options -->
          <div v-if="items.length" class="aif-options-section">
            <div class="aif-field">
              <label>选择一个文本方案</label>
            </div>
            <div v-for="(item, i) in items" :key="i" class="aif-item aif-item--text">
              <label class="aif-check aif-check--text" :class="{ 'aif-check--selected': selectedIndex === i }">
                <input type="radio" :value="i" v-model="selectedIndex" />
                <span class="aif-opt-num">{{ i + 1 }}</span>
                <span class="aif-text-preview">{{ item.text }}</span>
              </label>
            </div>
          </div>
        </template>
      </div>

      <!-- Footer -->
      <div v-if="!loading && componentType !== 'map-3d'" class="aif-footer">
        <button class="aif-btn aif-btn--cancel" @click="$emit('close')">取消</button>
        <button
          v-if="componentType === 'timeline'"
          class="aif-btn aif-btn--apply"
          :disabled="checkedCount === 0"
          @click="onApplyTimeline"
        >
          填入 {{ checkedCount }} 项
        </button>
        <button
          v-else-if="componentType !== 'map-3d'"
          class="aif-btn aif-btn--apply"
          :disabled="checkedCount === 0"
          @click="onApply"
        >
          {{ isSankey ? '填入全部 ' + checkedCount + ' 条' : '填入 ' + checkedCount + ' 项' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import { extractForComponent, generateText, clearMap3dCache } from '../services/aiDataPipeline.js'

const CHART_TYPE_LABELS = {
  bar: '柱状图', pie: '饼图', line: '折线图', 'stacked-bar': '堆叠柱状图',
  dumbbell: '哑铃图', 'trend-badge': '涨跌徽标', radar: '雷达图', sankey: '桑基图',
}

// 每种图表类型的 CSV 表头（字符串数组），stacked-bar/radar 用函数动态生成
const CSV_HEADERS = {
  bar: ['label', 'value'],
  pie: ['label', 'value'],
  line: null,           // 动态：从第一条数据的 values 长度推算
  'stacked-bar': null,  // 动态：从第一条数据的 values 长度推算
  dumbbell: ['label', 'start', 'end'],
  'trend-badge': ['label', 'value', 'change'],
  radar: null,           // 动态：从第一条数据的 values 长度推算
  sankey: ['source', 'target', 'value'],
}

// 跳过勾选的图表类型 — 生成后直接填入全部数据
const SKIP_CHECKBOX = new Set(['sankey'])

// 雷达图的维度名、叠柱图/折线图的系列名（来自 AI 提取，所有行共享）
const dimensions = ref([])
const seriesNames = ref([])

function toCsv(chartType, options) {
  if (!options || !options.length) return ''
  const headerDef = CSV_HEADERS[chartType]
  let headers
  if (headerDef) {
    headers = headerDef
  } else if (chartType === 'stacked-bar' || chartType === 'line') {
    const n = options[0].values ? options[0].values.length : 2
    if (seriesNames.value && seriesNames.value.length) {
      headers = ['label', ...seriesNames.value.slice(0, n)]
      // 补齐（AI 可能返回的系列名数量不匹配 values 长度）
      while (headers.length <= n) headers.push(`系列${headers.length}`)
    } else {
      headers = ['label', ...Array.from({ length: n }, (_, i) => `系列${i + 1}`)]
    }
  } else if (chartType === 'radar') {
    const n = options[0].values ? options[0].values.length : 5
    if (dimensions.value && dimensions.value.length) {
      headers = ['label', ...dimensions.value.slice(0, n)]
      while (headers.length <= n) headers.push(`维度${headers.length}`)
    } else {
      headers = ['label', ...Array.from({ length: n }, (_, i) => `维度${i + 1}`)]
    }
  } else {
    headers = ['label', 'value']
  }
  function esc(v) { const s = String(v || ''); return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s }
  const rows = [headers.join(',')]
  for (const o of options) {
    if (chartType === 'sankey') {
      rows.push(`${esc(o.source)},${esc(o.target)},${esc(o.value)}`)
    } else if (chartType === 'stacked-bar' || chartType === 'radar' || chartType === 'line') {
      rows.push([esc(o.label), ...(o.values || []).map(esc)].join(','))
    } else if (chartType === 'dumbbell') {
      rows.push(`${esc(o.label)},${esc(o.start)},${esc(o.end)}`)
    } else if (chartType === 'trend-badge') {
      rows.push(`${esc(o.label)},${esc(o.value)},${esc(o.change)}`)
    } else {
      rows.push(`${esc(o.label)},${esc(o.value)}`)
    }
  }
  return rows.join('\n')
}

const props = defineProps({
  dossierId: { type: String, required: true },
  componentType: { type: String, required: true },
  visible: { type: Boolean, default: false },
  chartType: { type: String, default: 'bar' },  // 从 PropertyPanel 传入
  materials: { type: Array, default: () => [] },  // 新增：用于解析 _source → URL
})

const emit = defineEmits(['close', 'apply'])

function resolveMaterialUrl(sourceName) {
  if (!sourceName) return null
  const materials = props.materials || []
  const found = materials.find(m => m.name === sourceName)
  return found?.url || null
}

function openMaterial(sourceName) {
  const url = resolveMaterialUrl(sourceName)
  if (url) window.open(url, '_blank')
}

const loading = ref(false)
const generating = ref(false)
const error = ref('')
const intent = ref('')
const suggestedTitle = ref('')
const suggestedType = ref('bar')
const items = ref([])
const selectedIndex = ref(-1)

const chartTypeLabel = computed(() => CHART_TYPE_LABELS[props.chartType] || props.chartType || '柱状图')

const checkedCount = computed(() => {
  if (props.componentType === 'text') {
    return selectedIndex.value >= 0 ? 1 : 0
  }
  if (props.componentType === 'map-3d') return 0  // map-3d 无勾选
  if (isSankey.value) return items.value.length  // sankey 自动计为全选
  // chart / timeline：勾选的项数
  return items.value.filter(item => item._checked).length
})

const isSankey = computed(() => props.chartType === 'sankey')

watch(() => props.visible, (v) => {
  if (!v) return
  intent.value = ''
  selectedIndex.value = -1
  loading.value = false
  generating.value = false
  error.value = ''
  items.value = []
  dimensions.value = []
  seriesNames.value = []
  suggestedTitle.value = ''
  suggestedType.value = props.chartType || 'bar'

  // map-3d：打开时尝试从缓存恢复
  if (props.componentType === 'map-3d') {
    loadCachedMap3dResults()
  }
})

// map-3d 缓存：打开弹窗时从缓存加载
async function loadCachedMap3dResults() {
  try {
    const cached = await extractForComponent(props.dossierId, 'map-3d')
    if (cached && cached.source === 'ai' && cached.extracted?.locationEvents?.length) {
      items.value = cached.extracted.locationEvents.map(d => ({ ...d }))
    }
  } catch (e) {
    // 缓存未命中，不做任何事，用户需手动搜索
  }
}

async function onSearchMap3d() {
  generating.value = true
  error.value = ''
  items.value = []

  // 清除旧缓存后重新请求
  clearMap3dCache(props.dossierId)

  try {
    const result = await extractForComponent(props.dossierId, 'map-3d', {
      intent: intent.value.trim() || undefined,
    })
    if (result.source === 'error') {
      error.value = result.error || 'AI 搜索失败，请稍后重试'
      return
    }
    if (result.source === 'empty' || !result.extracted?.locationEvents?.length) {
      error.value = '未找到匹配的地点事件，请检查材料或调整搜索描述'
      return
    }
    items.value = result.extracted.locationEvents.map(d => ({ ...d }))
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}

async function onSearchTimeline() {
  generating.value = true
  error.value = ''
  items.value = []

  try {
    const result = await extractForComponent(props.dossierId, 'timeline', {
      intent: intent.value.trim() || undefined,
    })
    if (result.source === 'error') {
      error.value = result.error || 'AI 提取失败，请稍后重试'
      return
    }
    if (result.source === 'empty' || !result.extracted?.events?.length) {
      error.value = '未找到匹配的时间事件，请检查材料或调整搜索描述'
      return
    }
    items.value = result.extracted.events.map(d => ({ ...d, _checked: true }))
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}

async function onGenerateChart() {
  generating.value = true
  error.value = ''
  items.value = []

  try {
    const result = await extractForComponent(props.dossierId, 'chart', {
      chartType: props.chartType,
      intent: intent.value.trim() || undefined,
    })
    if (result.source === 'error') {
      error.value = result.error || 'AI 提取失败，请稍后重试'
      return
    }
    if (result.source === 'empty' || !result.extracted) {
      error.value = '暂无可提取的数据。请调整描述或先在实践阶段上传文档或表格材料。'
      return
    }
    const ex = result.extracted
    suggestedTitle.value = ex.suggestedTitle || ''
    suggestedType.value = props.chartType || ex.suggestedType || 'bar'
    items.value = (ex.dataOptions || []).map(d => ({ ...d, _checked: true }))
    dimensions.value = ex.dimensions || []
    seriesNames.value = ex.seriesNames || []
    if (!items.value.length) {
      error.value = '未找到匹配的数据。请尝试更具体地描述需求，或检查是否已上传包含相关数据的材料。'
      return
    }
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}

async function onGenerate() {
  if (!intent.value.trim() || generating.value) return
  generating.value = true
  error.value = ''
  items.value = []
  selectedIndex.value = -1

  try {
    const result = await generateText(props.dossierId, intent.value.trim())
    if (result.source === 'error') {
      error.value = result.error || '生成失败，请稍后重试'
      return
    }
    if (!result.options || !result.options.length) {
      error.value = '未生成文本方案，请调整描述后重试'
      return
    }
    items.value = result.options.map(t => ({ text: t, _checked: false }))
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    generating.value = false
  }
}

function onApply() {
  if (props.componentType === 'chart') {
    const checked = isSankey.value ? items.value : items.value.filter(d => d._checked)
    if (!checked.length) return
    emit('apply', {
      title: suggestedTitle.value,
      chartType: suggestedType.value,
      csvText: toCsv(props.chartType, checked),
      dataOptions: checked,
    })
  } else {
    if (selectedIndex.value < 0 || !items.value[selectedIndex.value]) return
    emit('apply', { text: items.value[selectedIndex.value].text })
  }
}

function onApplyTimeline() {
  const checked = items.value.filter(d => d._checked)
  if (!checked.length) return
  emit('apply', {
    events: checked.map(d => ({
      date: d.date,
      title: d.title,
      description: d.description,
      child: null,
      popupWidth: 280,
      popupHeight: 200,
    })),
  })
}
</script>

<style scoped>
.aif-overlay {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(0,0,0,0.3);
  display: flex; align-items: center; justify-content: center;
}
.aif-panel {
  width: 480px; max-height: 70vh;
  background: #fff; border-radius: 16px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.15);
  display: flex; flex-direction: column; overflow: hidden;
}
.aif-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 1rem 1.2rem; border-bottom: 1px solid #eef2f6;
  font-size: 1rem; font-weight: 700;
}
.aif-close { border: none; background: transparent; cursor: pointer; font-size: 1.1rem; color: #8ea3b2; }
.aif-close:hover { color: #c0392b; }
.aif-body { padding: 1rem 1.2rem; overflow-y: auto; flex: 1; }
.aif-loading, .aif-empty { text-align: center; color: #687b8b; padding: 2rem 0; }
.aif-field { margin-bottom: 0.8rem; }
.aif-field label { font-size: 0.78rem; color: #687b8b; font-weight: 500; display: block; margin-bottom: 0.25rem; }
.aif-field input, .aif-field select {
  width: 100%; padding: 0.45rem 0.6rem;
  border: 1px solid #dde4ea; border-radius: 10px;
  font-size: 0.82rem; outline: none;
}
.aif-field input:focus, .aif-field select:focus { border-color: #2c7da0; }
.aif-item { margin-bottom: 0.5rem; }
.aif-check {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 0.5rem 0.6rem; border-radius: 8px;
  background: #f8fafb; cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.aif-check:hover { border-color: #dde4ea; }
.aif-check input[type="checkbox"] { width: auto; accent-color: #2c7da0; }
.aif-label { font-weight: 500; font-size: 0.82rem; min-width: 60px; }
.aif-value { font-size: 0.82rem; color: #2c7da0; font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aif-dim-tag {
  display: inline-block;
  padding: 1px 5px; margin-right: 3px;
  border-radius: 4px; background: rgba(44,125,160,0.08);
  font-size: 0.7rem; color: #2c7da0; white-space: nowrap;
}
.aif-source { font-size: 0.68rem; color: #a0b4c4; margin-left: auto; }
.aif-text-preview { font-size: 0.8rem; color: #333; line-height: 1.5; flex: 1; }
.aif-intent-input {
  width: 100%; padding: 0.5rem 0.7rem;
  border: 1px solid #dde4ea; border-radius: 10px;
  font-size: 0.82rem; outline: none; resize: vertical;
  font-family: inherit;
}
.aif-intent-input:focus { border-color: #2c7da0; }
.aif-generate-btn {
  width: 100%; padding: 0.5rem;
  border: 1px solid #2c7da0; border-radius: 10px;
  background: #2c7da0; color: #fff;
  font-size: 0.85rem; font-weight: 600; cursor: pointer;
  transition: all 0.15s; margin-bottom: 1rem;
}
.aif-generate-btn:hover:not(:disabled) { background: #245a73; }
.aif-generate-btn:disabled { background: #a0b4c4; border-color: #a0b4c4; cursor: not-allowed; }
.aif-generate-btn--outline {
  background: transparent; color: #2c7da0; border: 1px solid #2c7da0;
}
.aif-generate-btn--outline:hover:not(:disabled) { background: rgba(44,125,160,0.06); color: #245a73; }
.aif-chart-type-label { font-size: 0.85rem; color: #333; margin-bottom: 0.8rem; padding: 0.4rem 0.6rem; background: #f0f6f9; border-radius: 8px; }
.aif-hint { font-size: 0.7rem; color: #a0b4c4; font-weight: 400; }
.aif-options-section { border-top: 1px solid #eef2f6; padding-top: 0.8rem; }
.aif-opt-num {
  width: 22px; height: 22px; border-radius: 50%;
  background: #2c7da0; color: #fff; font-size: 0.72rem;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.aif-check--selected {
  border-color: #2c7da0;
  background: rgba(44,125,160,0.04);
}
.aif-footer {
  display: flex; gap: 0.6rem; justify-content: flex-end;
  padding: 1rem 1.2rem; border-top: 1px solid #eef2f6;
}
.aif-btn {
  padding: 0.5rem 1.2rem; border-radius: 999px;
  font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.aif-btn--cancel {
  border: 1px solid #dde4ea; background: #fff; color: #687b8b;
}
.aif-btn--cancel:hover { border-color: #a0b4c4; }
.aif-btn--apply {
  border: none; background: #2c7da0; color: #fff;
}
.aif-btn--apply:hover { background: #245a73; }
.aif-btn--apply:disabled { background: #a0b4c4; cursor: not-allowed; }
.aif-sankey-preview { margin-bottom: 0.8rem; }
.aif-sankey-row {
  display: flex; align-items: center; gap: 0.4rem;
  padding: 0.35rem 0.5rem; margin-bottom: 0.25rem;
  border-radius: 6px; background: #f8fafb;
  font-size: 0.78rem;
}
.aif-sankey-node { font-weight: 500; }
.aif-sankey-source { color: #2c7da0; }
.aif-sankey-target { color: #16a34a; }
.aif-sankey-arrow { color: #8ea3b2; font-size: 0.7rem; }
.aif-sankey-value { margin-left: auto; color: #333; font-weight: 600; }
.aif-item-desc {
  font-size: 0.75rem; color: #687b8b; margin-top: 0.2rem; margin-left: 1.6rem;
  line-height: 1.4;
}
.aif-view-source-btn {
  border: none; background: transparent; color: #2c7da0;
  font-size: 0.72rem; cursor: pointer; margin-left: 1.6rem; margin-top: 0.15rem;
  padding: 0; text-decoration: underline;
}
.aif-view-source-btn:hover { color: #245a73; }
.aif-item--map3d {
  padding: 0.6rem; border-radius: 8px; background: #f8fafb;
  margin-bottom: 0.5rem; border: 1px solid #eef2f6;
}
.aif-map3d-location {
  font-size: 0.78rem; font-weight: 600; color: #333;
}
.aif-map3d-title {
  font-size: 0.82rem; font-weight: 500; color: #2c7da0; margin-top: 0.15rem;
}
</style>
