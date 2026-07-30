<template>
  <section class="detail-page">
    <div class="container">
      <nav class="breadcrumb" aria-label="面包屑">
        <RouterLink to="/voice">乡村之声</RouterLink>
        <span aria-hidden="true">/</span>
        <span>需求详情</span>
        <RouterLink to="/voice" class="back">← 返回需求广场</RouterLink>
      </nav>

      <div v-if="loading" class="state-card" role="status">
        <span class="state-icon loading-icon" aria-hidden="true">◌</span>
        <strong>正在读取需求详情</strong>
        <p>我们正在整理这条乡村声音。</p>
      </div>

      <div v-else-if="error" class="state-card error-card">
        <span class="state-icon" aria-hidden="true">!</span>
        <strong>{{ error }}</strong>
        <p>你可以重新加载，或返回需求广场查看其他项目。</p>
        <div class="state-actions">
          <button type="button" @click="load(route.params.id)">重新加载</button>
          <RouterLink to="/voice">返回需求广场</RouterLink>
        </div>
      </div>

      <template v-else-if="demand">
        <div v-if="dataNotice" class="data-notice" role="status">
          {{ dataNotice }}
        </div>

        <header class="hero" :class="statusMeta.className">
          <div class="hero-main">
            <div class="badges">
              <span class="status" :class="statusMeta.className">{{ statusMeta.label }}</span>
              <span class="type-badge">{{ demand.type || '类型待确认' }}</span>
              <span v-if="demand.certBy" class="cert-badge">✓ {{ demand.certBy }}核验发布</span>
            </div>
            <h1>{{ demand.title || '未命名需求' }}</h1>
            <p class="location">📍 {{ demand.town || '地区待确认' }} · {{ demand.village || '村庄待确认' }}</p>
          </div>

          <div class="hero-stats" aria-label="需求数据">
            <div>
              <strong>{{ formatNumber(demand.views) }}</strong>
              <span>浏览</span>
            </div>
            <div>
              <strong>{{ formatNumber(displayFavorites) }}</strong>
              <span>收藏</span>
            </div>
          </div>
        </header>

        <div class="detail-grid">
          <main class="content-card">
            <section class="content-section">
              <p class="section-kicker">问题背景</p>
              <h2>需求详情</h2>
              <p class="body-copy">{{ demand.desc || '这条需求的详细背景正在补充中。' }}</p>
            </section>

            <section class="content-section">
              <p class="section-kicker">期待协作</p>
              <h2>预期成果</h2>
              <p class="body-copy">{{ demand.expected || '具体交付成果将由发布方与响应团队共同确认。' }}</p>
            </section>

            <section class="content-section">
              <p class="section-kicker">能力匹配</p>
              <h2>所需专业与技能</h2>
              <div class="majors">
                <span v-for="major in safeMajors" :key="major">{{ major }}</span>
                <span v-if="!safeMajors.length">专业不限，欢迎跨学科团队参与</span>
              </div>
            </section>
          </main>

          <aside class="action-column">
            <div class="action-card">
              <p class="action-eyebrow">下一步</p>
              <h2>{{ statusMeta.action }}</h2>
              <p class="action-hint">{{ actionHint }}</p>

              <dl class="facts">
                <div>
                  <dt>需求状态</dt>
                  <dd>{{ statusMeta.label }}</dd>
                </div>
                <div>
                  <dt>截止安排</dt>
                  <dd :class="deadlineMeta.tone">{{ deadlineMeta.label }}</dd>
                </div>
                <div>
                  <dt>发布时间</dt>
                  <dd>{{ demand.publishTime || '待确认' }}</dd>
                </div>
              </dl>

              <div class="contact-block">
                <span>需求联系人</span>
                <strong>{{ demand.contact || '发布方联系人待确认' }}</strong>
                <a v-if="phoneHref" :href="phoneHref">{{ demand.phone }}</a>
                <span v-else-if="demand.phone" class="phone-text">{{ demand.phone }}（隐私保护）</span>
              </div>

              <button
                class="primary-action"
                :class="`tone-${statusMeta.actionTone}`"
                type="button"
                :disabled="demand.status === '已完成'"
                @click="onRespond"
              >
                {{ statusMeta.action }}
              </button>

              <div class="secondary-actions">
                <button
                  type="button"
                  :class="{ active: liked }"
                  :aria-pressed="liked"
                  @click="toggleLike"
                >
                  {{ liked ? '♥ 已点赞' : '♡ 点赞' }}
                </button>
                <button
                  type="button"
                  :class="{ active: faved }"
                  :aria-pressed="faved"
                  :aria-busy="favoritePending"
                  :disabled="favoritePending"
                  @click="toggleFavorite"
                >
                  {{ favoritePending ? '保存中…' : faved ? '★ 已收藏' : '☆ 收藏' }}
                </button>
              </div>
            </div>
          </aside>
        </div>

        <section v-if="related.length" class="related" aria-labelledby="related-title">
          <div class="related-head">
            <div>
              <p class="section-kicker">继续发现</p>
              <h2 id="related-title">相关需求</h2>
            </div>
            <RouterLink to="/voice">查看全部 →</RouterLink>
          </div>

          <div class="related-grid">
            <RouterLink
              v-for="item in related"
              :key="item.id"
              :to="{ name: 'voice-detail', params: { id: item.id } }"
              class="related-card"
              :class="getVoiceStatusMeta(item.status).className"
            >
              <div class="related-labels">
                <span class="status small" :class="getVoiceStatusMeta(item.status).className">
                  {{ getVoiceStatusMeta(item.status).label }}
                </span>
                <span>{{ item.type || '类型待确认' }}</span>
              </div>
              <h3>{{ item.title }}</h3>
              <p>📍 {{ item.town || '地区待确认' }} · {{ item.village || '村庄待确认' }}</p>
              <span class="related-arrow" aria-hidden="true">→</span>
            </RouterLink>
          </div>
        </section>
      </template>
    </div>

    <AppToast ref="toastRef" />
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppToast from '@/components/AppToast.vue'

import { adjustFavorite, getDemand, incrementView, listDemands } from './api.js'
import { relatedDemands } from './related.js'
import seedData from './voice-data.json'
import {
  getDeadlineMeta,
  getVoiceStatusMeta,
  parseStoredIds,
  toggleVoiceId,
} from './voiceCatalog.js'

const LIKE_KEY = 'sx.voice.liked'
const FAVORITE_KEY = 'sx.voice.faved'

const route = useRoute()
const demand = ref(null)
const allDemands = ref([])
const loading = ref(true)
const error = ref('')
const dataNotice = ref('')
const offlineMode = ref(false)
const likedIds = ref(readIds(LIKE_KEY))
const favoriteIds = ref(readIds(FAVORITE_KEY))
const pendingFavoriteIds = ref(new Set())
const toastRef = ref(null)

let loadSequence = 0

const liked = computed(() => Boolean(demand.value?.id && likedIds.value.has(demand.value.id)))
const faved = computed(() => Boolean(demand.value?.id && favoriteIds.value.has(demand.value.id)))
const favoritePending = computed(() => Boolean(demand.value?.id && pendingFavoriteIds.value.has(demand.value.id)))
const statusMeta = computed(() => getVoiceStatusMeta(demand.value?.status))
const deadlineMeta = computed(() => {
  if (demand.value?.status === '已完成') return { label: '已完成交付', tone: 'complete' }
  return getDeadlineMeta(demand.value?.deadline)
})
const safeMajors = computed(() => Array.isArray(demand.value?.majors) ? demand.value.majors : [])
const related = computed(() => demand.value ? relatedDemands(demand.value, allDemands.value, 3) : [])
const displayFavorites = computed(() => {
  const base = Number(demand.value?.favorites) || 0
  return offlineMode.value && faved.value ? base + 1 : base
})
const actionHint = computed(() => {
  if (demand.value?.status === '待响应') return '确认团队能力与时间后，可通过联系人进一步沟通需求。'
  if (demand.value?.status === '响应中') return '该需求已有团队参与，如有互补能力可联系发布方协作。'
  if (demand.value?.status === '已完成') return '需求已完成交付，你仍可以查看成果目标和相关项目。'
  return '当前进展尚未确认，请联系发布方了解最新情况。'
})
const phoneHref = computed(() => {
  const phone = String(demand.value?.phone || '').trim()
  return phone && /^[+\d\s-]+$/.test(phone) ? `tel:${phone}` : ''
})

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

function setPending(id, pending) {
  const next = new Set(pendingFavoriteIds.value)
  if (pending) next.add(id)
  else next.delete(id)
  pendingFavoriteIds.value = next
}

function setFavoriteMembership(id, active) {
  const next = new Set(favoriteIds.value)
  if (active) next.add(id)
  else next.delete(id)
  favoriteIds.value = next
  saveIds(FAVORITE_KEY, next)
}

async function load(id) {
  const sequence = ++loadSequence
  loading.value = true
  error.value = ''
  dataNotice.value = ''
  offlineMode.value = false
  demand.value = null
  window.scrollTo?.({ top: 0, behavior: 'smooth' })

  const [detailResult, listResult] = await Promise.allSettled([
    getDemand(id),
    listDemands({ pageSize: 1000 }),
  ])
  if (sequence !== loadSequence) return

  if (detailResult.status === 'fulfilled' && detailResult.value) {
    demand.value = detailResult.value
  } else {
    const requestError = detailResult.status === 'rejected' ? detailResult.reason : null
    if (requestError?.status === 404) {
      error.value = '该需求不存在或已下线'
    } else {
      const fallback = seedData.demands?.find((item) => item.id === id)
      if (fallback) {
        demand.value = { ...fallback }
        offlineMode.value = true
        dataNotice.value = '实时服务暂不可用，当前展示随站点发布的只读需求数据。'
      } else {
        error.value = requestError?.message || '需求详情加载失败'
      }
    }
  }

  if (listResult.status === 'fulfilled') {
    allDemands.value = Array.isArray(listResult.value?.demands) ? listResult.value.demands : []
  } else {
    allDemands.value = Array.isArray(seedData.demands) ? seedData.demands : []
  }

  loading.value = false

  if (demand.value && !offlineMode.value) {
    incrementView(id)
      .then((updated) => {
        if (sequence === loadSequence && demand.value?.id === id && updated) {
          demand.value.views = updated.views
        }
      })
      .catch(() => {})
  }
}

function toggleLike() {
  if (!demand.value?.id) return
  likedIds.value = toggleVoiceId(likedIds.value, demand.value.id)
  saveIds(LIKE_KEY, likedIds.value)
}

async function toggleFavorite() {
  const id = demand.value?.id
  if (!id || pendingFavoriteIds.value.has(id)) return

  const wasFavorite = favoriteIds.value.has(id)
  const nextFavorite = !wasFavorite
  const previousCount = Number(demand.value.favorites) || 0
  setFavoriteMembership(id, nextFavorite)

  if (offlineMode.value) {
    toast(nextFavorite ? '已收藏到本机，联网后可重新打开同步' : '已取消本机收藏')
    return
  }

  demand.value.favorites = Math.max(0, previousCount + (nextFavorite ? 1 : -1))
  setPending(id, true)
  try {
    const updated = await adjustFavorite(id, nextFavorite ? 1 : -1)
    if (demand.value?.id === id && updated) demand.value.favorites = updated.favorites
  } catch {
    setFavoriteMembership(id, wasFavorite)
    if (demand.value?.id === id) demand.value.favorites = previousCount
    toast('收藏没有保存成功，已恢复原状态')
  } finally {
    setPending(id, false)
  }
}

function onRespond() {
  if (demand.value?.status === '已完成') return
  if (demand.value?.status === '响应中') {
    toast('在线协作申请尚未开放，请通过需求联系人沟通互补协作')
    return
  }
  toast('在线响应申请尚未开放，请先通过需求联系人完成项目确认')
}

function toast(text) {
  toastRef.value?.show(text)
}

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value) || 0)
}

watch(
  () => route.params.id,
  (id) => {
    if (id) load(id)
  },
  { immediate: true },
)
</script>

<style scoped>
.detail-page { min-height: 70vh; padding: 1.6rem 0 4rem; background: linear-gradient(180deg, rgba(243,247,239,.7), transparent 26rem); }
.container { width: min(1120px, calc(100% - 2rem)); margin: 0 auto; }
.breadcrumb { display: flex; align-items: center; gap: .5rem; margin-bottom: 1rem; color: var(--color-text-light); font-size: .8rem; }
.breadcrumb a { color: var(--color-primary); text-decoration: none; }
.breadcrumb a:hover { text-decoration: underline; }
.breadcrumb .back { margin-left: auto; font-weight: 700; }

.data-notice { margin-bottom: .8rem; padding: .75rem 1rem; border: 1px solid #efc9ba; border-radius: 12px; background: #fff8f4; color: #8a503d; font-size: .82rem; }
.hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2rem; align-items: end; padding: clamp(1.5rem, 4vw, 2.5rem); border: 1px solid var(--color-border); border-top: 5px solid #999; border-radius: 23px; background: linear-gradient(135deg, rgba(255,255,255,.98), rgba(243,247,239,.92)); box-shadow: 0 18px 52px rgba(57,78,46,.09); }
.hero.st-pending { border-top-color: var(--color-highlight); }
.hero.st-doing { border-top-color: #4a8fbf; }
.hero.st-done { border-top-color: #999; }
.hero.st-unknown { border-top-color: #8d7aa8; }
.badges { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.status, .type-badge, .cert-badge { border-radius: 999px; font-size: .73rem; font-weight: 800; }
.status { padding: .3rem .7rem; }
.status.st-pending { background: #fff0e8; color: #b85d42; }
.status.st-doing { background: #e9f3f8; color: #397ca6; }
.status.st-done { background: #eff1ef; color: #707770; }
.status.st-unknown { background: #f1edf5; color: #725d8e; }
.status.small { padding: .24rem .58rem; font-size: .68rem; }
.type-badge { padding: .28rem .65rem; background: var(--color-bg); color: var(--color-text-secondary); }
.cert-badge { padding: .28rem .65rem; background: #eaf5e6; color: var(--color-primary); }
.hero h1 { max-width: 790px; margin: .85rem 0 0; color: var(--color-primary-dark); font-size: clamp(1.7rem, 4vw, 2.8rem); line-height: 1.25; letter-spacing: -.025em; }
.location { margin: .7rem 0 0; color: var(--color-text-secondary); font-size: .88rem; }
.hero-stats { display: grid; grid-template-columns: repeat(2, minmax(80px, 1fr)); gap: .6rem; }
.hero-stats div { min-width: 92px; padding: .85rem; border-radius: 15px; background: rgba(255,255,255,.82); text-align: center; }
.hero-stats strong { display: block; color: var(--color-primary-dark); font-size: 1.35rem; }
.hero-stats span { color: var(--color-text-light); font-size: .72rem; }

.detail-grid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(280px, .75fr); gap: 1.4rem; align-items: start; margin-top: 1.4rem; }
.content-card, .action-card { border: 1px solid var(--color-border); border-radius: 19px; background: var(--color-card); box-shadow: 0 8px 30px rgba(57,78,46,.06); }
.content-card { padding: clamp(1.4rem, 3vw, 2rem); }
.content-section + .content-section { margin-top: 2rem; padding-top: 1.8rem; border-top: 1px solid var(--color-border); }
.section-kicker, .action-eyebrow { margin: 0 0 .35rem; color: var(--color-highlight); font-size: .7rem; font-weight: 800; letter-spacing: .1em; }
.content-section h2, .action-card h2, .related-head h2 { margin: 0; color: var(--color-primary-dark); font-size: 1.15rem; }
.body-copy { margin: .8rem 0 0; color: var(--color-text-secondary); font-size: .92rem; line-height: 1.95; white-space: pre-line; }
.majors { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .85rem; }
.majors span { padding: .4rem .85rem; border-radius: 999px; background: var(--color-accent); color: var(--color-primary-dark); font-size: .8rem; font-weight: 700; }

.action-card { position: sticky; top: 88px; padding: 1.3rem; }
.action-hint { margin: .55rem 0 1.1rem; color: var(--color-text-secondary); font-size: .82rem; line-height: 1.6; }
.facts { margin: 0; border-block: 1px solid var(--color-border); }
.facts div { display: flex; justify-content: space-between; gap: 1rem; padding: .72rem 0; }
.facts div + div { border-top: 1px solid rgba(0,0,0,.05); }
.facts dt { color: var(--color-text-light); font-size: .77rem; }
.facts dd { margin: 0; color: var(--color-text); font-size: .78rem; font-weight: 700; text-align: right; }
.facts dd.urgent { color: var(--color-highlight); }
.facts dd.overdue { color: #9a5959; }
.facts dd.complete { color: var(--color-primary); }
.contact-block { display: flex; flex-direction: column; gap: .2rem; margin-top: 1rem; padding: .9rem; border-radius: 12px; background: var(--color-bg); }
.contact-block span { color: var(--color-text-light); font-size: .72rem; }
.contact-block strong { color: var(--color-text); font-size: .88rem; }
.contact-block a { color: var(--color-primary); font-size: .84rem; font-weight: 700; text-decoration: none; }
.contact-block .phone-text { color: var(--color-text-secondary); font-size: .78rem; }
.primary-action { width: 100%; margin-top: 1rem; padding: .72rem; border: 0; border-radius: 999px; background: var(--color-highlight); color: #fff; cursor: pointer; font-size: .88rem; font-weight: 800; }
.primary-action.tone-collaborate { background: #397ca6; }
.primary-action.tone-inquiry { background: #725d8e; }
.primary-action:disabled { background: #c8ccc8; cursor: not-allowed; }
.primary-action:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 9px 24px rgba(224,122,95,.25); }
.secondary-actions { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin-top: .6rem; }
.secondary-actions button { padding: .55rem .3rem; border: 1px solid var(--color-border); border-radius: 999px; background: transparent; color: var(--color-text-secondary); cursor: pointer; font-size: .77rem; }
.secondary-actions button:hover, .secondary-actions button.active { border-color: #d7b55a; background: #fff8df; color: #866719; }
.secondary-actions button:disabled { cursor: wait; opacity: .65; }

.related { margin-top: 2.8rem; padding-top: 2rem; border-top: 1px solid var(--color-border); }
.related-head { display: flex; justify-content: space-between; align-items: end; margin-bottom: 1rem; }
.related-head a { color: var(--color-primary); font-size: .82rem; font-weight: 700; text-decoration: none; }
.related-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .9rem; }
.related-card { position: relative; display: block; min-height: 175px; padding: 1.15rem; border: 1px solid var(--color-border); border-top: 3px solid #999; border-radius: 16px; background: var(--color-card); color: inherit; text-decoration: none; transition: transform var(--transition), box-shadow var(--transition); }
.related-card.st-pending { border-top-color: var(--color-highlight); }
.related-card.st-doing { border-top-color: #4a8fbf; }
.related-card.st-unknown { border-top-color: #8d7aa8; }
.related-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-card-hover); }
.related-labels { display: flex; align-items: center; gap: .5rem; color: var(--color-text-light); font-size: .7rem; }
.related-card h3 { margin: .8rem 0 .5rem; color: var(--color-text); font-size: .94rem; line-height: 1.5; }
.related-card p { margin: 0; color: var(--color-text-secondary); font-size: .76rem; }
.related-arrow { position: absolute; right: 1rem; bottom: 1rem; color: var(--color-primary); font-size: 1.1rem; }

.state-card { display: flex; min-height: 420px; flex-direction: column; align-items: center; justify-content: center; padding: 2rem; border: 1px dashed var(--color-border); border-radius: 20px; background: rgba(255,255,255,.76); text-align: center; }
.state-card strong { color: var(--color-primary-dark); font-size: 1.08rem; }
.state-card p { margin: .5rem 0 1rem; color: var(--color-text-light); font-size: .86rem; }
.state-icon { display: grid; width: 44px; height: 44px; place-items: center; margin-bottom: .8rem; border-radius: 50%; background: var(--color-bg); color: var(--color-primary); font-size: 1.3rem; font-weight: 800; }
.loading-icon { animation: spin 1.1s linear infinite; }
.state-actions { display: flex; gap: .6rem; }
.state-actions button, .state-actions a { padding: .55rem 1rem; border: 1px solid var(--color-primary); border-radius: 999px; background: var(--color-primary); color: #fff; cursor: pointer; font-size: .8rem; text-decoration: none; }
.state-actions a { background: transparent; color: var(--color-primary); }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 860px) {
  .detail-grid { grid-template-columns: 1fr; }
  .action-card { position: static; }
  .related-grid { grid-template-columns: 1fr 1fr; }
}

@media (max-width: 620px) {
  .detail-page { padding-top: .8rem; }
  .container { width: min(100% - 1rem, 1120px); }
  .breadcrumb span:not(:last-of-type) { display: none; }
  .hero { grid-template-columns: 1fr; gap: 1.2rem; padding: 1.25rem; border-radius: 18px; }
  .hero-stats { width: 100%; }
  .hero-stats div { min-width: 0; }
  .detail-grid { margin-top: .8rem; }
  .content-card { padding: 1.2rem; }
  .related-grid { grid-template-columns: 1fr; }
  .related-head { align-items: flex-start; }
}
</style>
