<template>
  <section class="voice-page">
    <div class="container">
      <header class="page-head">
        <div class="head-copy">
          <p class="kicker">乡村之声 · 真实需求协作平台</p>
          <h1>乡村出题，青年回应</h1>
          <p class="desc">让乡村的真实问题被看见，让高校团队用专业能力给出长期、可落地的回应。</p>
          <div class="head-actions">
            <button class="btn-publish" type="button" @click="onPublish">发布乡村需求</button>
            <a class="btn-anchor" href="#demand-list">浏览全部需求 ↓</a>
          </div>
        </div>

        <div class="overview" aria-label="需求概览">
          <div class="overview-item">
            <strong>{{ totalCount }}</strong>
            <span>真实需求</span>
          </div>
          <div class="overview-item warm">
            <strong>{{ pendingCount }}</strong>
            <span>等待响应</span>
          </div>
          <div class="overview-item blue">
            <strong>{{ doingCount }}</strong>
            <span>正在协作</span>
          </div>
        </div>
      </header>

      <div v-if="demandNotice" class="data-notice" role="status">
        <span>当前展示随站点发布的只读需求数据，实时服务恢复后会自动同步。</span>
        <button type="button" @click="loadDemandsData">重新连接</button>
      </div>

      <button
        class="filter-toggle"
        type="button"
        :aria-expanded="filterOpen"
        aria-controls="voice-filters"
        @click="filterOpen = true"
      >
        <span>筛选与搜索</span>
        <span>{{ hasActiveFilter ? `${activeChips.length} 项已启用` : '查看条件' }} →</span>
      </button>

      <div id="demand-list" class="voice-body">
        <aside
          id="voice-filters"
          class="filter-sidebar"
          :class="{ open: filterOpen }"
          aria-label="需求筛选"
        >
          <div class="sidebar-head">
            <div>
              <span class="sidebar-eyebrow">发现需求</span>
              <span class="sidebar-title">筛选条件</span>
            </div>
            <button class="sidebar-close" type="button" aria-label="关闭筛选" @click="filterOpen = false">✕</button>
          </div>

          <label class="search-bar">
            <span aria-hidden="true">⌕</span>
            <input
              v-model="keyword"
              type="search"
              placeholder="标题、村庄、专业…"
              aria-label="搜索需求"
            />
          </label>

          <div class="fgroup">
            <p class="fgroup-title">排序方式</p>
            <div class="sort-list" role="radiogroup" aria-label="排序方式">
              <button
                v-for="option in sortOptions"
                :key="option.value"
                class="sort-item"
                :class="{ active: sortBy === option.value }"
                type="button"
                role="radio"
                :aria-checked="sortBy === option.value"
                @click="sortBy = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>

          <div class="fgroup">
            <p class="fgroup-title">需求类型</p>
            <div class="chip-wall" role="group" aria-label="需求类型">
              <button
                v-for="type in typeOptions"
                :key="type"
                class="fchip"
                :class="{ active: typeFilter === type }"
                type="button"
                @click="typeFilter = type"
              >
                {{ type }}
              </button>
            </div>
          </div>

          <div class="fgroup">
            <p class="fgroup-title">协作状态</p>
            <div class="chip-wall" role="group" aria-label="协作状态">
              <button
                v-for="status in statusOptions"
                :key="status"
                class="fchip"
                :class="{ active: statusFilter === status }"
                type="button"
                @click="statusFilter = status"
              >
                {{ status }}
              </button>
            </div>
          </div>

          <button
            class="favorite-toggle"
            :class="{ active: favoriteOnly }"
            type="button"
            :aria-pressed="favoriteOnly"
            @click="favoriteOnly = !favoriteOnly"
          >
            <span>{{ favoriteOnly ? '★' : '☆' }}</span>
            <span>仅看我的收藏</span>
          </button>

          <button v-if="hasActiveFilter" class="btn-clear" type="button" @click="clearFilters">
            重置全部条件
          </button>
        </aside>

        <div v-if="filterOpen" class="filter-backdrop" aria-hidden="true" @click="filterOpen = false" />

        <main class="result-area">
          <div class="result-toolbar">
            <div>
              <p class="result-eyebrow">需求广场</p>
              <h2>{{ resultHeading }}</h2>
            </div>
            <span v-if="!loadingDemands" class="result-count">{{ filteredDemands.length }} 条结果</span>
          </div>

          <div v-if="activeChips.length" class="crumbs" aria-label="已启用筛选">
            <button
              v-for="chip in activeChips"
              :key="chip.type"
              class="crumb"
              type="button"
              :aria-label="`移除筛选：${chip.label}`"
              @click="removeChip(chip)"
            >
              {{ chip.label }} <span aria-hidden="true">×</span>
            </button>
            <button class="crumb-clear" type="button" @click="clearFilters">清空</button>
          </div>

          <div v-if="loadingDemands" class="state-card" role="status">
            <span class="state-icon loading-icon" aria-hidden="true">◌</span>
            <strong>正在汇集乡村需求</strong>
            <p>稍等片刻，真实问题正在抵达。</p>
          </div>

          <div v-else-if="demandError && !demands.length" class="state-card error-card">
            <span class="state-icon" aria-hidden="true">!</span>
            <strong>需求暂时没有加载成功</strong>
            <p>{{ demandError }}</p>
            <button type="button" @click="loadDemandsData">重新加载</button>
          </div>

          <div v-else-if="filteredDemands.length" class="demand-list">
            <RouterLink
              v-for="demand in filteredDemands"
              :key="demand.id"
              :to="{ name: 'voice-detail', params: { id: demand.id } }"
              class="demand-card"
              :class="statusMeta(demand.status).className"
            >
              <div class="card-topline">
                <div class="card-labels">
                  <span class="status" :class="statusMeta(demand.status).className">
                    {{ statusMeta(demand.status).label }}
                  </span>
                  <span class="type-badge">{{ demand.type || '类型待确认' }}</span>
                </div>
                <span class="deadline" :class="deadlineMeta(demand).tone">
                  {{ deadlineMeta(demand).label }}
                </span>
              </div>

              <h3>{{ demand.title || '未命名需求' }}</h3>
              <p class="demand-summary">{{ demand.desc || '需求详情正在补充中。' }}</p>

              <div class="skill-list" aria-label="所需专业">
                <span v-for="major in safeMajors(demand)" :key="major">{{ major }}</span>
                <span v-if="!safeMajors(demand).length">专业不限</span>
              </div>

              <div class="card-footer">
                <div class="location-cert">
                  <span>📍 {{ demand.town || '地区待确认' }} · {{ demand.village || '村庄待确认' }}</span>
                  <span v-if="demand.certBy" class="cert">✓ {{ demand.certBy }}发布</span>
                </div>
                <div class="card-stats">
                  <span>浏览 {{ formatNumber(demand.views) }}</span>
                  <span>收藏 {{ formatNumber(demand.favorites) }}</span>
                  <span class="card-arrow" aria-hidden="true">→</span>
                </div>
              </div>
            </RouterLink>
          </div>

          <div v-else class="state-card">
            <span class="state-icon" aria-hidden="true">⌕</span>
            <strong>{{ favoriteOnly ? '还没有收藏的需求' : '没有找到匹配需求' }}</strong>
            <p>{{ favoriteOnly ? '可以先浏览全部需求，在详情页收藏感兴趣的项目。' : '换个关键词或减少筛选条件再试试。' }}</p>
            <button type="button" @click="clearFilters">查看全部需求</button>
          </div>
        </main>
      </div>

      <section class="qa-section" aria-labelledby="qa-title">
        <div class="qa-head">
          <div>
            <p class="result-eyebrow">乡村问答知识库</p>
            <h2 id="qa-title">一个具体问题，一次专业回答</h2>
          </div>
          <p>真实的问题值得被认真记录，青年经验也应该留下来继续帮助更多村庄。</p>
        </div>

        <div v-if="qaNotice" class="qa-notice" role="status">{{ qaNotice }}</div>
        <div v-if="loadingQa" class="qa-loading">正在加载乡村问答…</div>
        <div v-else-if="qaList.length" class="qa-list">
          <article v-for="question in qaList" :key="question.id" class="qa-card">
            <div class="qa-question">
              <span class="q-mark" aria-hidden="true">问</span>
              <div class="q-body">
                <h3>{{ question.question }}</h3>
                <p>{{ question.asker }} · {{ question.askTime }} · {{ safeAnswers(question).length }} 个回答</p>
              </div>
            </div>

            <div class="qa-answers">
              <div v-for="answer in safeAnswers(question)" :key="answer.id" class="qa-answer">
                <span class="a-mark" aria-hidden="true">答</span>
                <div class="a-body">
                  <p class="a-author">{{ answer.author || '青年答主' }}</p>
                  <p class="a-text">{{ answer.content }}</p>
                  <button
                    class="a-like"
                    :class="{ active: likedAnswerIds.has(answer.id) }"
                    type="button"
                    :aria-pressed="likedAnswerIds.has(answer.id)"
                    @click="toggleAnswerLike(answer)"
                  >
                    {{ likedAnswerIds.has(answer.id) ? '已赞' : '有帮助' }} · {{ answerLikeCount(answer) }}
                  </button>
                </div>
              </div>
            </div>

            <button class="btn-answer" type="button" @click="onAnswer">我来回答</button>
          </article>
        </div>
        <div v-else class="qa-loading">问答内容暂不可用，请稍后再试。</div>
      </section>
    </div>

    <AppToast ref="toastRef" />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AppToast from '@/components/AppToast.vue'

import { listDemands, listQa } from './api.js'
import seedData from './voice-data.json'
import {
  ALL_OPTION,
  filterAndSortDemands,
  getDeadlineMeta,
  getVoiceStatusMeta,
  parseStoredIds,
  toggleVoiceId,
} from './voiceCatalog.js'

const FAVORITE_KEY = 'sx.voice.faved'
const ANSWER_LIKE_KEY = 'sx.voice.answer-liked.v1'

const demands = ref([])
const qaList = ref([])
const loadingDemands = ref(true)
const loadingQa = ref(true)
const demandError = ref('')
const demandNotice = ref('')
const qaNotice = ref('')

const filterOpen = ref(false)
const keyword = ref('')
const sortBy = ref('latest')
const typeFilter = ref(ALL_OPTION)
const statusFilter = ref(ALL_OPTION)
const favoriteOnly = ref(false)
const favoriteIds = ref(readIds(FAVORITE_KEY))
const likedAnswerIds = ref(readIds(ANSWER_LIKE_KEY))

const toastRef = ref(null)

const sortOptions = [
  { value: 'latest', label: '最新发布' },
  { value: 'views', label: '最热浏览' },
  { value: 'favorites', label: '最多收藏' },
  { value: 'deadline', label: '即将截止' },
]
const typeOptions = [ALL_OPTION, '产业帮扶', '文化挖掘', '教育支援', '乡村规划', '科技助农', '医疗健康', '志愿服务']
const statusOptions = [ALL_OPTION, '待响应', '响应中', '已完成']

const totalCount = computed(() => demands.value.length)
const pendingCount = computed(() => demands.value.filter((demand) => demand.status === '待响应').length)
const doingCount = computed(() => demands.value.filter((demand) => demand.status === '响应中').length)
const sortLabel = computed(() => sortOptions.find((option) => option.value === sortBy.value)?.label || '')
const hasActiveFilter = computed(() => Boolean(
  keyword.value.trim()
  || typeFilter.value !== ALL_OPTION
  || statusFilter.value !== ALL_OPTION
  || sortBy.value !== 'latest'
  || favoriteOnly.value
))
const resultHeading = computed(() => {
  if (favoriteOnly.value) return '我收藏的需求'
  if (statusFilter.value !== ALL_OPTION) return `${statusFilter.value}的需求`
  if (typeFilter.value !== ALL_OPTION) return `${typeFilter.value}需求`
  return '等待青年回应的真实问题'
})
const activeChips = computed(() => {
  const chips = []
  if (keyword.value.trim()) chips.push({ type: 'keyword', label: `“${keyword.value.trim()}”` })
  if (typeFilter.value !== ALL_OPTION) chips.push({ type: 'type', label: typeFilter.value })
  if (statusFilter.value !== ALL_OPTION) chips.push({ type: 'status', label: statusFilter.value })
  if (sortBy.value !== 'latest') chips.push({ type: 'sort', label: sortLabel.value })
  if (favoriteOnly.value) chips.push({ type: 'favorite', label: '我的收藏' })
  return chips
})
const filteredDemands = computed(() => filterAndSortDemands(demands.value, {
  keyword: keyword.value,
  type: typeFilter.value,
  status: statusFilter.value,
  sortBy: sortBy.value,
  favoriteOnly: favoriteOnly.value,
  favoriteIds: favoriteIds.value,
}))

function readIds(key) {
  try {
    return parseStoredIds(localStorage.getItem(key))
  } catch {
    return new Set()
  }
}

function saveIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
  } catch {
    // 隐私模式下保留当前会话状态。
  }
}

async function loadDemandsData() {
  loadingDemands.value = true
  demandError.value = ''
  demandNotice.value = ''
  try {
    const result = await listDemands({ pageSize: 1000 })
    demands.value = Array.isArray(result?.demands) ? result.demands : []
  } catch (error) {
    const fallback = Array.isArray(seedData.demands) ? seedData.demands : []
    demands.value = fallback.map((demand) => ({ ...demand }))
    demandError.value = error?.message || '实时需求加载失败'
    if (demands.value.length) demandNotice.value = demandError.value
  } finally {
    loadingDemands.value = false
  }
}

async function loadQaData() {
  loadingQa.value = true
  qaNotice.value = ''
  try {
    qaList.value = await listQa()
  } catch {
    qaList.value = (Array.isArray(seedData.qa) ? seedData.qa : []).map((question) => ({
      ...question,
      answers: safeAnswers(question).map((answer) => ({ ...answer })),
    }))
    if (qaList.value.length) qaNotice.value = '问答区当前展示只读知识库内容。'
  } finally {
    loadingQa.value = false
  }
}

function clearFilters() {
  keyword.value = ''
  typeFilter.value = ALL_OPTION
  statusFilter.value = ALL_OPTION
  sortBy.value = 'latest'
  favoriteOnly.value = false
}

function removeChip(chip) {
  if (chip.type === 'keyword') keyword.value = ''
  if (chip.type === 'type') typeFilter.value = ALL_OPTION
  if (chip.type === 'status') statusFilter.value = ALL_OPTION
  if (chip.type === 'sort') sortBy.value = 'latest'
  if (chip.type === 'favorite') favoriteOnly.value = false
}

function statusMeta(status) {
  return getVoiceStatusMeta(status)
}

function deadlineMeta(demand) {
  if (demand?.status === '已完成') return { label: '已完成交付', tone: 'complete' }
  return getDeadlineMeta(demand?.deadline)
}

function safeMajors(demand) {
  return Array.isArray(demand?.majors) ? demand.majors : []
}

function safeAnswers(question) {
  return Array.isArray(question?.answers) ? question.answers : []
}

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value) || 0)
}

function answerLikeCount(answer) {
  return (Number(answer?.likes) || 0) + (likedAnswerIds.value.has(answer?.id) ? 1 : 0)
}

function toggleAnswerLike(answer) {
  likedAnswerIds.value = toggleVoiceId(likedAnswerIds.value, answer?.id)
  saveIds(ANSWER_LIKE_KEY, likedAnswerIds.value)
}

function toast(text) {
  toastRef.value?.show(text)
}

function onPublish() {
  toast('在线发布入口尚未开放，请先联系平台运营人员完成需求核验')
}

function onAnswer() {
  toast('在线回答提交尚未开放，当前问答区为只读知识库')
}

function handleEscape(event) {
  if (event.key === 'Escape') filterOpen.value = false
}

function handleStorage(event) {
  if (event.key === FAVORITE_KEY) favoriteIds.value = parseStoredIds(event.newValue)
  if (event.key === ANSWER_LIKE_KEY) likedAnswerIds.value = parseStoredIds(event.newValue)
}

watch(filterOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
})

onMounted(() => {
  loadDemandsData()
  loadQaData()
  window.addEventListener('keydown', handleEscape)
  window.addEventListener('storage', handleStorage)
})

onBeforeUnmount(() => {
  document.body.style.overflow = ''
  window.removeEventListener('keydown', handleEscape)
  window.removeEventListener('storage', handleStorage)
})
</script>

<style scoped>
.voice-page { padding: 2.4rem 0 4rem; background: linear-gradient(180deg, rgba(243, 247, 239, .75), transparent 28rem); }
.container { width: min(1240px, calc(100% - 2rem)); margin: 0 auto; }

.page-head { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(320px, .8fr); gap: clamp(2rem, 6vw, 5rem); align-items: end; padding: clamp(1.8rem, 4vw, 3.2rem); border: 1px solid rgba(78, 112, 61, .15); border-radius: 28px; background: linear-gradient(135deg, rgba(255,255,255,.96), rgba(237,245,232,.9)); box-shadow: 0 20px 60px rgba(57, 78, 46, .09); overflow: hidden; }
.kicker, .result-eyebrow, .sidebar-eyebrow { margin: 0 0 .65rem; color: var(--color-highlight); font-size: .76rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.page-head h1 { margin: 0; color: var(--color-primary-dark); font-size: clamp(2.2rem, 5vw, 4.6rem); line-height: 1.04; letter-spacing: -.045em; }
.desc { max-width: 680px; margin: 1rem 0 0; color: var(--color-text-secondary); font-size: 1rem; line-height: 1.8; }
.head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .8rem; margin-top: 1.5rem; }
.btn-publish, .state-card button { border: 0; border-radius: 999px; background: var(--color-highlight); color: #fff; cursor: pointer; font-weight: 700; }
.btn-publish { padding: .78rem 1.4rem; }
.btn-anchor { padding: .7rem 1rem; color: var(--color-primary-dark); font-size: .9rem; font-weight: 700; text-decoration: none; }
.btn-publish:hover, .btn-publish:focus-visible { transform: translateY(-2px); box-shadow: 0 10px 26px rgba(224, 122, 95, .26); }

.overview { display: grid; grid-template-columns: repeat(3, 1fr); gap: .65rem; }
.overview-item { min-height: 120px; display: flex; flex-direction: column; justify-content: flex-end; padding: 1rem; border-radius: 18px; background: #edf5e8; color: var(--color-primary-dark); }
.overview-item.warm { background: #fff0e8; color: #b85d42; }
.overview-item.blue { background: #e9f3f8; color: #397ca6; }
.overview-item strong { font-size: clamp(1.8rem, 3vw, 2.6rem); line-height: 1; }
.overview-item span { margin-top: .45rem; font-size: .8rem; font-weight: 700; opacity: .8; }

.data-notice { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-top: 1rem; padding: .8rem 1rem; border: 1px solid #efc9ba; border-radius: 12px; background: #fff8f4; color: #8a503d; font-size: .85rem; }
.data-notice button { border: 0; background: transparent; color: inherit; cursor: pointer; font-weight: 800; white-space: nowrap; }

.voice-body { display: grid; grid-template-columns: 245px minmax(0, 1fr); gap: 2rem; align-items: start; margin-top: 2.2rem; scroll-margin-top: 5rem; }
.filter-sidebar { position: sticky; top: 88px; display: flex; flex-direction: column; gap: 1.25rem; padding: 1.2rem; border: 1px solid var(--color-border); border-radius: 18px; background: rgba(255,255,255,.92); box-shadow: var(--shadow-sm); }
.sidebar-head { display: flex; justify-content: space-between; align-items: center; }
.sidebar-head > div { display: flex; flex-direction: column; }
.sidebar-eyebrow { margin-bottom: .2rem; font-size: .66rem; }
.sidebar-title { color: var(--color-primary-dark); font-size: 1.05rem; font-weight: 800; }
.sidebar-close { display: none; border: 0; background: transparent; color: var(--color-text-light); cursor: pointer; font-size: 1.15rem; }
.search-bar { display: flex; align-items: center; gap: .45rem; padding: .25rem .8rem; border: 1px solid var(--color-border); border-radius: 12px; background: var(--color-bg); }
.search-bar:focus-within { border-color: var(--color-primary); box-shadow: 0 0 0 3px rgba(78, 112, 61, .1); }
.search-bar input { width: 100%; min-width: 0; padding: .55rem 0; border: 0; outline: 0; background: transparent; color: var(--color-text); font-size: .88rem; }
.fgroup { display: flex; flex-direction: column; gap: .55rem; }
.fgroup-title { margin: 0; color: var(--color-text-light); font-size: .73rem; font-weight: 800; letter-spacing: .06em; }
.sort-list { display: grid; grid-template-columns: 1fr 1fr; gap: .4rem; }
.sort-item, .fchip { border: 1px solid var(--color-border); background: transparent; color: var(--color-text-secondary); cursor: pointer; transition: all var(--transition); }
.sort-item { padding: .48rem .4rem; border-radius: 9px; font-size: .78rem; }
.chip-wall { display: flex; flex-wrap: wrap; gap: .4rem; }
.fchip { padding: .3rem .66rem; border-radius: 999px; font-size: .75rem; }
.sort-item:hover, .fchip:hover { border-color: var(--color-primary); color: var(--color-primary); }
.sort-item.active, .fchip.active { border-color: var(--color-primary); background: var(--color-primary); color: #fff; }
.favorite-toggle { display: flex; align-items: center; justify-content: center; gap: .5rem; padding: .65rem; border: 1px solid #e5c67a; border-radius: 12px; background: #fffaf0; color: #8c6b1f; cursor: pointer; font-size: .83rem; font-weight: 700; }
.favorite-toggle.active { background: #f7e8b7; }
.btn-clear { border: 0; background: transparent; color: var(--color-highlight); cursor: pointer; font-size: .8rem; font-weight: 700; }

.result-toolbar { display: flex; justify-content: space-between; align-items: end; gap: 1rem; margin-bottom: 1rem; }
.result-toolbar h2, .qa-head h2 { margin: 0; color: var(--color-primary-dark); font-size: clamp(1.35rem, 3vw, 1.85rem); }
.result-count { color: var(--color-text-light); font-size: .82rem; white-space: nowrap; }
.crumbs { display: flex; flex-wrap: wrap; gap: .45rem; margin-bottom: 1rem; }
.crumb, .crumb-clear { padding: .32rem .75rem; border-radius: 999px; cursor: pointer; font-size: .76rem; }
.crumb { border: 1px solid rgba(78,112,61,.28); background: #eef5e9; color: var(--color-primary-dark); }
.crumb-clear { border: 1px solid var(--color-border); background: transparent; color: var(--color-highlight); }

.demand-list { display: grid; gap: .9rem; }
.demand-card { position: relative; display: block; padding: 1.35rem 1.45rem 1.25rem; border: 1px solid var(--color-border); border-left: 4px solid #aaa; border-radius: 17px; background: rgba(255,255,255,.96); box-shadow: 0 8px 26px rgba(57,78,46,.06); color: inherit; text-decoration: none; transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition); }
.demand-card.st-pending { border-left-color: var(--color-highlight); }
.demand-card.st-doing { border-left-color: #4a8fbf; }
.demand-card.st-done { border-left-color: #9aa09a; }
.demand-card.st-unknown { border-left-color: #8d7aa8; }
.demand-card:hover, .demand-card:focus-visible { transform: translateY(-3px); border-color: rgba(78,112,61,.38); box-shadow: 0 16px 38px rgba(57,78,46,.11); outline: 0; }
.card-topline, .card-footer, .card-labels, .card-stats, .location-cert { display: flex; align-items: center; }
.card-topline { justify-content: space-between; gap: .8rem; }
.card-labels { flex-wrap: wrap; gap: .45rem; }
.status, .type-badge, .deadline { border-radius: 999px; font-size: .72rem; font-weight: 800; }
.status { padding: .28rem .68rem; }
.status.st-pending { background: #fff0e8; color: #b85d42; }
.status.st-doing { background: #e9f3f8; color: #397ca6; }
.status.st-done { background: #eff1ef; color: #707770; }
.status.st-unknown { background: #f1edf5; color: #725d8e; }
.type-badge { padding: .26rem .62rem; background: var(--color-bg); color: var(--color-text-secondary); }
.deadline { color: var(--color-text-light); }
.deadline.urgent { color: var(--color-highlight); }
.deadline.overdue { color: #9a5959; }
.deadline.complete { color: var(--color-primary); }
.demand-card h3 { margin: .85rem 0 .45rem; color: var(--color-text); font-size: clamp(1.05rem, 2vw, 1.22rem); line-height: 1.45; }
.demand-summary { display: -webkit-box; overflow: hidden; margin: 0; color: var(--color-text-secondary); font-size: .86rem; line-height: 1.7; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.skill-list { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .85rem; }
.skill-list span { padding: .25rem .62rem; border-radius: 999px; background: rgba(226,238,216,.62); color: var(--color-primary-dark); font-size: .72rem; font-weight: 700; }
.card-footer { justify-content: space-between; gap: 1rem; margin-top: 1rem; padding-top: .9rem; border-top: 1px solid rgba(0,0,0,.06); color: var(--color-text-light); font-size: .76rem; }
.location-cert { flex-wrap: wrap; gap: .7rem; }
.cert { color: var(--color-primary); font-weight: 700; }
.card-stats { gap: .9rem; white-space: nowrap; }
.card-arrow { display: grid; width: 28px; height: 28px; place-items: center; border-radius: 50%; background: var(--color-primary); color: #fff; font-size: 1rem; }

.state-card { display: flex; min-height: 280px; flex-direction: column; align-items: center; justify-content: center; padding: 2rem; border: 1px dashed var(--color-border); border-radius: 18px; background: rgba(255,255,255,.72); text-align: center; }
.state-card strong { color: var(--color-primary-dark); font-size: 1.05rem; }
.state-card p { max-width: 440px; margin: .45rem 0 1rem; color: var(--color-text-light); font-size: .86rem; line-height: 1.6; }
.state-card button { padding: .55rem 1rem; }
.state-icon { display: grid; width: 42px; height: 42px; place-items: center; margin-bottom: .8rem; border-radius: 50%; background: var(--color-bg); color: var(--color-primary); font-size: 1.25rem; font-weight: 800; }
.loading-icon { animation: spin 1.1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.qa-section { margin-top: 4.5rem; padding-top: 2.5rem; border-top: 1px solid var(--color-border); }
.qa-head { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, .65fr); gap: 2rem; align-items: end; margin-bottom: 1.4rem; }
.qa-head > p { margin: 0; color: var(--color-text-secondary); font-size: .9rem; line-height: 1.7; }
.qa-notice, .qa-loading { margin-bottom: 1rem; padding: .8rem 1rem; border-radius: 12px; background: var(--color-bg); color: var(--color-text-light); font-size: .82rem; text-align: center; }
.qa-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.qa-card { display: flex; flex-direction: column; gap: 1rem; padding: 1.3rem; border: 1px solid var(--color-border); border-radius: 17px; background: var(--color-card); box-shadow: 0 8px 26px rgba(57,78,46,.05); }
.qa-question, .qa-answer { display: flex; gap: .75rem; }
.q-mark, .a-mark { display: grid; flex: 0 0 28px; width: 28px; height: 28px; place-items: center; border-radius: 9px; font-size: .75rem; font-weight: 800; }
.q-mark { background: var(--color-highlight); color: #fff; }
.a-mark { background: var(--color-accent); color: var(--color-primary-dark); }
.q-body h3 { margin: 0; color: var(--color-text); font-size: .96rem; line-height: 1.55; }
.q-body p { margin: .35rem 0 0; color: var(--color-text-light); font-size: .75rem; }
.qa-answers { display: flex; flex-direction: column; gap: .9rem; padding-top: .9rem; border-top: 1px solid var(--color-border); }
.a-author { margin: 0; color: var(--color-primary); font-size: .8rem; font-weight: 800; }
.a-text { margin: .3rem 0 .55rem; color: var(--color-text-secondary); font-size: .84rem; line-height: 1.65; }
.a-like { padding: .25rem .65rem; border: 1px solid var(--color-border); border-radius: 999px; background: var(--color-bg); color: var(--color-text-light); cursor: pointer; font-size: .72rem; }
.a-like.active { border-color: #d7b55a; background: #fff8df; color: #866719; }
.btn-answer { align-self: flex-start; margin-top: auto; padding: .48rem .9rem; border: 1px solid var(--color-primary); border-radius: 999px; background: transparent; color: var(--color-primary); cursor: pointer; font-size: .78rem; font-weight: 800; }

.filter-toggle { display: none; }
.filter-backdrop { display: none; }

@media (max-width: 960px) {
  .page-head { grid-template-columns: 1fr; }
  .voice-body { grid-template-columns: 1fr; margin-top: 1rem; }
  .filter-toggle { display: flex; justify-content: space-between; width: 100%; margin-top: 1rem; padding: .75rem 1rem; border: 1px solid var(--color-border); border-radius: 12px; background: var(--color-card); color: var(--color-primary-dark); cursor: pointer; font-size: .82rem; font-weight: 700; }
  .filter-sidebar { position: fixed; inset: 0 auto 0 0; z-index: 70; width: min(330px, 88vw); border-radius: 0 18px 18px 0; overflow-y: auto; transform: translateX(-105%); transition: transform var(--transition); }
  .filter-sidebar.open { transform: translateX(0); }
  .sidebar-close { display: block; }
  .filter-backdrop { display: block; position: fixed; inset: 0; z-index: 60; background: rgba(26,34,23,.45); backdrop-filter: blur(2px); }
}

@media (max-width: 700px) {
  .voice-page { padding-top: 1rem; }
  .container { width: min(100% - 1rem, 1240px); }
  .page-head { gap: 1.5rem; padding: 1.35rem; border-radius: 20px; }
  .page-head h1 { font-size: 2.25rem; }
  .overview-item { min-height: 92px; padding: .75rem; }
  .overview-item strong { font-size: 1.7rem; }
  .overview-item span { font-size: .7rem; }
  .data-notice { align-items: flex-start; }
  .result-toolbar { align-items: flex-start; }
  .card-topline, .card-footer { align-items: flex-start; }
  .card-topline { flex-direction: column; gap: .55rem; }
  .card-footer { flex-direction: column; }
  .card-stats { width: 100%; justify-content: space-between; }
  .qa-head { grid-template-columns: 1fr; gap: .6rem; }
  .qa-list { grid-template-columns: 1fr; }
}
</style>
