<template>
  <section class="atlas-page">
    <div class="container">
      <header class="page-head">
        <p class="kicker">乡村百科</p>
        <EncyclopediaNav />
        <h1>数据图鉴</h1>
        <p class="desc">从荣誉、认证、年代、海拔多个维度看懂名村家底。点击任意图表可筛出对应村庄。数据以湖北名村为主。</p>
      </header>

      <!-- 搜索框 -->
      <div v-if="!loading && !error" class="search-bar">
        <span class="search-ic">🔍</span>
        <input v-model="keyword" type="text" placeholder="搜索村庄名称、荣誉、标签…" aria-label="搜索村庄" />
        <button v-if="keyword" class="search-clear" aria-label="清除搜索" @click="keyword = ''">×</button>
      </div>

      <div v-if="error" class="empty">{{ error }}，请刷新重试。</div>
      <div v-else-if="loading" class="empty">加载中…</div>

      <template v-else>
        <div class="chart-grid">
          <div class="chart-card">
            <h3 class="chart-title">荣誉分布</h3>
            <div ref="honorEl" class="chart"></div>
          </div>
          <div class="chart-card">
            <h3 class="chart-title">认证级别</h3>
            <div ref="certEl" class="chart"></div>
          </div>
          <div class="chart-card">
            <h3 class="chart-title">建村年代</h3>
            <div ref="eraEl" class="chart"></div>
          </div>
          <div class="chart-card">
            <h3 class="chart-title">海拔分布</h3>
            <div ref="elevEl" class="chart"></div>
          </div>
        </div>

        <!-- 搜索结果 或 点击下钻结果（互斥，以最后一次操作为准） -->
        <div v-if="isSearching || selection" class="result">
          <p class="result-count">
            {{ resultLabel }}：{{ matched.length }} 个村庄
            <button class="clear-sel" @click="clearResult">清空</button>
          </p>
          <div v-if="matched.length" class="grid">
            <VillageCard v-for="v in matched" :key="v.id" :village="v" />
          </div>
          <p v-else class="hint">没有匹配的村庄，试试换个关键词。</p>
        </div>
        <p v-else class="hint">点击上方任意图表中的条形、扇区或柱子，或用上方搜索框查找村庄。</p>
      </template>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, computed, nextTick, watch } from 'vue'
import * as echarts from 'echarts'
import VillageCard from '@/components/VillageCard.vue'
import EncyclopediaNav from '@/components/EncyclopediaNav.vue'
import { fetchAllVillages } from '@/api/villages.js'
import {
  honorDistribution,
  certLevelDistribution,
  eraBuckets,
  elevationBuckets,
  filterByDimensionValue,
  filterVillages,
} from '@/lib/encyclopedia.js'

// 暖绿主题色板
const GREEN = '#6b8c5c'
const GREEN_SOFT = '#a9c98d'
const CORAL = '#e07a5f'
const AXIS = '#8a8577'
const CERT_COLORS = ['#4d6b3e', '#84b062', '#cfe0be']

const villages = ref([])
const loading = ref(true)
const error = ref('')

const honorEl = ref(null)
const certEl = ref(null)
const eraEl = ref(null)
const elevEl = ref(null)
const charts = {}

// 当前选中的下钻维度：{ dimension, value, label }
const selection = ref(null)
const keyword = ref('')

// 搜索与图表下钻互斥：有关键词时优先显示搜索结果，否则显示下钻结果
const searchMatched = computed(() =>
  keyword.value.trim() ? filterVillages(villages.value, { keyword: keyword.value }) : [],
)
const drillMatched = computed(() =>
  selection.value ? filterByDimensionValue(villages.value, selection.value.dimension, selection.value.value) : [],
)
const isSearching = computed(() => !!keyword.value.trim())
const matched = computed(() => (isSearching.value ? searchMatched.value : drillMatched.value))
const resultLabel = computed(() =>
  isSearching.value ? `搜索“${keyword.value.trim()}”` : selection.value ? selection.value.label : '',
)

const GRAY = '#d9d4c9'

function baseGrid() {
  return { left: 8, right: 24, top: 12, bottom: 8, containLabel: true }
}
function tooltip() {
  return {
    backgroundColor: 'rgba(255,255,255,.96)',
    borderColor: '#ede8e0',
    borderWidth: 1,
    textStyle: { color: '#1e1e1e' },
    extraCssText: 'border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.08);',
  }
}

// 每个图元的命中村数：从搜索结果里按维度值反查（为空则全 0）
function matchedCounts(dimension, values) {
  const set = searchMatched.value
  if (!set.length) return values.map(() => 0)
  return values.map((val) => filterByDimensionValue(set, dimension, val).length)
}

// 条形图（横/纵通用）：无搜索时单条主题色；搜索时堆叠 灰底(未命中) + 橘色(命中)，总高仍=全量分布
function barSeries(dimension, values, counts, themeColor, horizontal) {
  const radius = horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]
  if (!isSearching.value) {
    return [{
      type: 'bar', data: counts, barWidth: horizontal ? '60%' : '55%',
      itemStyle: { color: themeColor, borderRadius: radius },
      emphasis: { itemStyle: { color: CORAL } },
    }]
  }
  const hit = matchedCounts(dimension, values)
  const rest = counts.map((c, i) => Math.max(0, c - hit[i]))
  return [
    { type: 'bar', stack: 'x', data: rest, barWidth: horizontal ? '60%' : '55%', itemStyle: { color: GRAY, borderRadius: horizontal ? [0, 0, 0, 0] : [0, 0, 0, 0] }, silent: true },
    { type: 'bar', stack: 'x', data: hit, barWidth: horizontal ? '60%' : '55%', itemStyle: { color: CORAL, borderRadius: radius } },
  ]
}

function renderHonor() {
  const data = honorDistribution(villages.value).slice(0, 10).reverse()
  const values = data.map((d) => d.honor)
  const c = charts.honor || (charts.honor = echarts.init(honorEl.value))
  c.setOption({
    tooltip: { ...tooltip(), trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: baseGrid(),
    xAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: AXIS }, splitLine: { lineStyle: { color: '#f0ebe4' } } },
    yAxis: { type: 'category', data: values, axisLine: { lineStyle: { color: '#e3dccd' } }, axisTick: { show: false }, axisLabel: { color: '#4d6b3e', fontSize: 11 } },
    series: barSeries('honor', values, data.map((d) => d.count), GREEN, true),
  }, { replaceMerge: ['series'] })
  if (!c._bound) { c.on('click', (p) => select('honor', values[p.dataIndex], `荣誉「${values[p.dataIndex]}」`)); c._bound = true }
}

function renderCert() {
  const data = certLevelDistribution(villages.value)
  const hit = matchedCounts('cert', data.map((d) => d.level))
  const c = charts.cert || (charts.cert = echarts.init(certEl.value))
  c.setOption({
    tooltip: { ...tooltip(), trigger: 'item', formatter: isSearching.value ? '{b}：命中 {c} 村' : '{b}：{c} 村 ({d}%)' },
    legend: { bottom: 0, textStyle: { color: AXIS } },
    series: [{
      type: 'pie', radius: ['42%', '68%'], center: ['50%', '46%'], avoidLabelOverlap: true,
      data: data.map((d, i) => ({
        name: d.label, value: d.count, _level: d.level,
        // 搜索时：有命中的级别橘色、无命中灰色，标签标出命中/总数；无搜索时正常配色
        itemStyle: { color: isSearching.value ? (hit[i] > 0 ? CORAL : GRAY) : CERT_COLORS[i % CERT_COLORS.length] },
        label: isSearching.value ? { formatter: `${d.label} ${hit[i]}/${d.count}` } : undefined,
      })),
      label: { color: '#4d6b3e', fontSize: 12 },
      emphasis: { scale: true, scaleSize: 6 },
    }],
  }, { replaceMerge: ['series'] })
  if (!c._bound) { c.on('click', (p) => select('cert', p.data._level, `认证级别「${p.name}」`)); c._bound = true }
}

function renderEra() {
  const data = eraBuckets(villages.value)
  const values = data.map((d) => d.bucket)
  const c = charts.era || (charts.era = echarts.init(eraEl.value))
  c.setOption({
    tooltip: { ...tooltip(), trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: baseGrid(),
    xAxis: { type: 'category', data: values, axisLine: { lineStyle: { color: '#e3dccd' } }, axisTick: { show: false }, axisLabel: { color: '#4d6b3e', fontSize: 11 } },
    yAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: AXIS }, splitLine: { lineStyle: { color: '#f0ebe4' } } },
    series: barSeries('era', values, data.map((d) => d.count), GREEN_SOFT, false),
  }, { replaceMerge: ['series'] })
  if (!c._bound) { c.on('click', (p) => select('era', values[p.dataIndex], `${values[p.dataIndex]}建村`)); c._bound = true }
}

function renderElev() {
  const data = elevationBuckets(villages.value)
  const values = data.map((d) => d.range)
  const c = charts.elev || (charts.elev = echarts.init(elevEl.value))
  c.setOption({
    tooltip: { ...tooltip(), trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: baseGrid(),
    xAxis: { type: 'category', data: values, axisLine: { lineStyle: { color: '#e3dccd' } }, axisTick: { show: false }, axisLabel: { color: '#4d6b3e', fontSize: 10 } },
    yAxis: { type: 'value', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: AXIS }, splitLine: { lineStyle: { color: '#f0ebe4' } } },
    series: barSeries('elevation', values, data.map((d) => d.count), GREEN, false),
  }, { replaceMerge: ['series'] })
  if (!c._bound) { c.on('click', (p) => select('elevation', values[p.dataIndex], `海拔 ${values[p.dataIndex]}`)); c._bound = true }
}

function renderAll() {
  if (!honorEl.value) return
  renderHonor(); renderCert(); renderEra(); renderElev()
}

// 搜索关键词变化：清掉图表下钻选中（互斥，以最后操作为准），并重绘图表叠加命中
watch(keyword, () => {
  if (keyword.value.trim()) selection.value = null
  renderAll()
})

// 清空结果区：搜索中清关键词，否则清下钻选中
function clearResult() {
  if (isSearching.value) keyword.value = ''
  else selection.value = null
}

function select(dimension, value, label) {
  // 再次点击同一项则取消
  if (selection.value && selection.value.dimension === dimension && selection.value.value === value) {
    selection.value = null
  } else {
    selection.value = { dimension, value, label }
  }
}

let resizeHandler = null
onMounted(async () => {
  try {
    villages.value = await fetchAllVillages()
  } catch (e) {
    error.value = e.message || '加载失败'
    return
  } finally {
    loading.value = false
  }
  await nextTick()
  if (error.value) return
  renderAll()
  resizeHandler = () => Object.values(charts).forEach((c) => c.resize())
  window.addEventListener('resize', resizeHandler)
})

onBeforeUnmount(() => {
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  Object.values(charts).forEach((c) => c.dispose())
})
</script>

<style scoped>
.atlas-page { padding: 2.6rem 0 3rem; }
.container { max-width: 1180px; margin: 0 auto; padding: 0 clamp(1rem, 4vw, 2rem); }
.page-head { margin-bottom: 1.6rem; }
.kicker { font-size: 13px; font-weight: 700; color: var(--color-highlight); letter-spacing: .08em; margin: 0 0 .6rem; }
.page-head h1 { font-size: clamp(28px, 4vw, 38px); font-weight: 700; color: var(--color-primary-dark); font-family: var(--sx-serif); }
.desc { max-width: 680px; margin: .8rem 0 0; color: var(--color-text-secondary); }

.search-bar { display: flex; align-items: center; gap: .5rem; max-width: 420px; margin-bottom: 1.4rem; padding: .55rem .9rem; background: var(--color-card); border: 1px solid var(--color-border); border-radius: 50px; }
.search-bar .search-ic { opacity: .6; font-size: .9rem; }
.search-bar input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; font-size: .9rem; color: var(--color-text); font-family: inherit; }
.search-clear { border: none; background: transparent; cursor: pointer; font-size: 1.2rem; line-height: 1; color: var(--color-text-light); padding: 0 .2rem; }
.search-clear:hover { color: var(--color-highlight); }

.chart-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 1.2rem; margin-bottom: 1.8rem; }
.chart-card { background: var(--color-card); border: 1px solid var(--color-border); border-radius: var(--radius); padding: 1.1rem 1.2rem .8rem; box-shadow: var(--shadow-sm); }
.chart-title { font-size: 1rem; color: var(--color-primary-dark); font-family: var(--sx-serif); margin: 0 0 .6rem; display: flex; align-items: center; gap: .5rem; }
.chart-title::before { content: ''; width: 4px; height: 1.1em; background: var(--color-primary); border-radius: 2px; }
.chart { width: 100%; height: 280px; }

.result-count { font-size: .9rem; color: var(--color-text-secondary); margin: 0 0 1rem; display: flex; align-items: center; gap: .6rem; }
.clear-sel { padding: .15rem .7rem; font-size: .75rem; cursor: pointer; color: var(--color-primary); background: transparent; border: 1px solid var(--color-border); border-radius: 50px; transition: all var(--transition); }
.clear-sel:hover { border-color: var(--color-highlight); color: var(--color-highlight); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1.4rem; }
.hint { color: var(--color-text-light); font-size: .88rem; padding: 1rem 0; }
.empty { padding: 2.5rem; text-align: center; color: var(--color-text-light); background: var(--color-card); border: 1px dashed var(--color-border); border-radius: var(--radius); }
</style>
