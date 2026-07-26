<template>
  <section class="honors-page">
    <div class="container">
      <header class="page-head">
        <p class="kicker">乡村百科</p>
        <EncyclopediaNav />
        <h1>名村榜单</h1>
        <p class="desc">从荣誉、建村年代、海拔、认证级别多个维度为名村排名。数据以湖北名村为主。</p>
      </header>

      <!-- 搜索框 -->
      <div class="search-bar">
        <span class="search-ic">🔍</span>
        <input v-model="keyword" type="text" placeholder="搜索村庄名称、荣誉、标签…" aria-label="搜索村庄" />
        <button v-if="keyword" class="search-clear" aria-label="清除搜索" @click="keyword = ''">×</button>
      </div>

      <!-- 维度切换 -->
      <div class="chips" role="tablist" aria-label="排名维度">
        <button
          v-for="d in dimensions"
          :key="d.value"
          class="chip"
          :class="{ active: dimension === d.value }"
          @click="dimension = d.value"
        >{{ d.label }}</button>
      </div>

      <!-- 无匹配 -->
      <p v-if="!loading && !error && !ranked.length" class="empty">没有匹配的村庄，试试换个关键词。</p>

      <!-- 榜单 -->
      <ol v-if="!loading && !error && ranked.length" class="rank-list">
        <li v-for="(row, i) in pageData.items" :key="row.village.id" class="rank-row">
          <span class="rank-no" :class="{ top: rankNo(i) <= 3 }">{{ rankNo(i) }}</span>
          <div class="rank-main">
            <router-link class="rank-name" :to="`/villages/${row.village.id}`">{{ row.village.name }}</router-link>
            <span class="rank-loc">{{ row.village.province }} · {{ row.village.city }}</span>
            <div class="rank-honors">
              <span v-for="h in row.village.honors" :key="h" class="honor-badge">{{ h }}</span>
            </div>
          </div>
          <div class="rank-value">
            <div class="bar" :style="{ width: barWidth(row) }"></div>
            <span class="num">{{ row.text }}</span>
          </div>
        </li>
      </ol>

      <!-- 分页器 -->
      <div v-if="!loading && !error && pageData.totalPages > 1" class="pager">
        <button class="pg-btn" :disabled="page <= 1" @click="page--">‹ 上一页</button>
        <button
          v-for="p in pageData.totalPages"
          :key="p"
          class="pg-num"
          :class="{ active: p === pageData.page }"
          @click="page = p"
        >{{ p }}</button>
        <button class="pg-btn" :disabled="page >= pageData.totalPages" @click="page++">下一页 ›</button>
      </div>

      <p v-if="error" class="empty">{{ error }}，请刷新重试。</p>
      <p v-else-if="loading" class="empty">加载中…</p>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { fetchAllVillages } from '@/api/villages.js'
import { rankByDimension, paginate, filterVillages } from '@/lib/encyclopedia.js'
import EncyclopediaNav from '@/components/EncyclopediaNav.vue'

const villages = ref([])
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  try {
    villages.value = await fetchAllVillages()
  } catch (e) {
    error.value = e.message || '加载失败'
  } finally {
    loading.value = false
  }
})

const dimensions = [
  { value: 'honors', label: '荣誉数量' },
  { value: 'era', label: '建村年代' },
  { value: 'elevation', label: '海拔高度' },
  { value: 'cert', label: '认证级别' },
  { value: 'specialties', label: '特产丰富度' },
  { value: 'festivals', label: '民俗节庆' },
  { value: 'timeline', label: '历史底蕴' },
]
const dimension = ref('honors')

const PAGE_SIZE = 20
const page = ref(1)
const keyword = ref('')

// 先按关键词过滤（复用 filterVillages），再按维度排名
const filtered = computed(() => filterVillages(villages.value, { keyword: keyword.value }))
// [{ village, value, text }]，value 大者在前，缺值排末尾
const ranked = computed(() => rankByDimension(filtered.value, dimension.value))
// 比例条以全榜峰值为基准（跨页一致，不随分页变化）
const maxValue = computed(() =>
  Math.max(1, ...ranked.value.map((r) => (r.value == null ? 0 : r.value)))
)
const pageData = computed(() => paginate(ranked.value, page.value, PAGE_SIZE))
// 当前页第 i 行的全局排名序号（跨页连续）
function rankNo(i) {
  return (pageData.value.page - 1) * PAGE_SIZE + i + 1
}
// 切维度或改关键词回到第 1 页
watch([dimension, keyword], () => { page.value = 1 })

function barWidth(row) {
  if (row.value == null) return '0%'
  return `${Math.round((row.value / maxValue.value) * 100)}%`
}
</script>

<style scoped>
.honors-page { padding: 2.6rem 0 3rem; }
.container { max-width: 960px; margin: 0 auto; padding: 0 clamp(1rem, 4vw, 2rem); }
.page-head { margin-bottom: 1.6rem; }
.kicker { font-size: 13px; font-weight: 700; color: var(--color-highlight); letter-spacing: .08em; margin: 0 0 .6rem; }
.page-head h1 { font-size: clamp(28px, 4vw, 38px); font-weight: 700; color: var(--color-primary-dark); font-family: var(--sx-serif); }
.desc { max-width: 640px; margin: .8rem 0 0; color: var(--color-text-secondary); }

.search-bar { display: flex; align-items: center; gap: .5rem; max-width: 420px; margin-bottom: 1.2rem; padding: .55rem .9rem; background: var(--color-card); border: 1px solid var(--color-border); border-radius: 50px; }
.search-bar .search-ic { opacity: .6; font-size: .9rem; }
.search-bar input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; font-size: .9rem; color: var(--color-text); font-family: inherit; }
.search-clear { border: none; background: transparent; cursor: pointer; font-size: 1.2rem; line-height: 1; color: var(--color-text-light); padding: 0 .2rem; }
.search-clear:hover { color: var(--color-highlight); }

.chips { display: flex; flex-wrap: wrap; gap: .6rem; margin-bottom: 1.6rem; }
.chip { padding: .45rem 1.1rem; border: 1px solid var(--color-border); border-radius: 50px; background: var(--color-card); color: var(--color-text-secondary); font-size: .88rem; cursor: pointer; transition: all var(--transition); }
.chip:hover { border-color: var(--color-primary); color: var(--color-primary); }
.chip.active { background: var(--color-primary); border-color: var(--color-primary); color: #fff; }

.rank-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: .8rem; }
.rank-row {
  display: flex; align-items: center; gap: 1.1rem;
  padding: 1rem 1.3rem; background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: var(--radius); box-shadow: var(--shadow-card);
}
.rank-no {
  flex-shrink: 0; width: 2.2rem; text-align: center;
  font-family: var(--sx-serif); font-size: 1.5rem; font-weight: 700; color: var(--color-text-light);
}
.rank-no.top { color: var(--color-highlight); }
.rank-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .25rem; }
.rank-name { font-family: var(--sx-serif); font-weight: 700; font-size: 1.15rem; color: var(--color-primary-dark); }
.rank-name:hover { color: var(--color-primary); }
.rank-loc { font-size: .82rem; color: var(--color-text-light); }
.rank-honors { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .2rem; }
.honor-badge { padding: .12rem .6rem; border-radius: 50px; background: var(--color-accent); color: var(--color-primary-dark); font-size: .72rem; font-weight: 600; }
.rank-value { flex-shrink: 0; width: clamp(120px, 22vw, 200px); display: flex; align-items: center; gap: .6rem; }
.bar { height: 8px; border-radius: 50px; background: linear-gradient(90deg, var(--color-primary), var(--color-primary-soft)); min-width: 4px; transition: width var(--transition); }
.num { font-size: .8rem; color: var(--color-text-secondary); white-space: nowrap; }

/* 分页器 */
.pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: .4rem; margin-top: 1.6rem; }
.pg-btn, .pg-num {
  padding: .4rem .8rem; font-size: .85rem; cursor: pointer;
  color: var(--color-text-secondary); background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: 8px; transition: all var(--transition);
}
.pg-num { min-width: 2.2rem; }
.pg-btn:hover:not(:disabled), .pg-num:hover { border-color: var(--color-primary); color: var(--color-primary); }
.pg-btn:disabled { opacity: .45; cursor: default; }
.pg-num.active { background: var(--color-primary); border-color: var(--color-primary); color: #fff; }

@media (max-width: 640px) {
  .rank-value { width: 90px; }
  .rank-value .bar { display: none; }
}
</style>
