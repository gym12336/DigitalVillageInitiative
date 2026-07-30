<template>
  <section class="pd-page">
    <div class="container">
      <div class="pd-back">
        <button type="button" class="pd-back-btn" @click="goBack">← 返回</button>
      </div>

      <!-- 加载中 -->
      <div v-if="loading" class="pd-state">正在加载实践详情…</div>

      <!-- 出错 / 未生成 -->
      <div v-else-if="errorMsg" class="pd-state pd-empty">
        <p class="pd-empty-icon">🌾</p>
        <p class="pd-empty-msg">{{ errorMsg }}</p>
        <button type="button" class="btn primary" @click="goGallery">去成果长廊看看</button>
      </div>

      <!-- 详情 -->
      <PracticeDetailBody
        v-else
        :detail-page="detailPage"
        :collected="collected"
        :meta="meta"
        @open-builder="openBuilder"
      />
    </div>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PracticeDetailBody from './PracticeDetailBody.vue'
import { apiGetPublished, getToken } from '../mine/api.js'
import { getDossier, normalizeDetailPage } from '../mine/dossier.js'
import { hasDetailPage } from './detailPage.js'

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const errorMsg = ref('')
const detailPage = ref(normalizeDetailPage(null))
const collected = reactive({ metricValues: [], materials: [], people: [], places: [] })
const dossier = ref(null)

const meta = computed(() => {
  const d = dossier.value || {}
  return {
    kicker: '乡村实践 · 实践成果',
    fallbackTitle: d.title || '',
    village: d.village || d.plan?.targetVillage || '',
    teamName: d.teamName || '',
    dateLabel: dateRange(d.startDate, d.endDate),
    canOpenBuilder: false, // 游客态不开放大屏内联；V2 再放开
  }
})

function dateRange(a, b) {
  if (a && b) return `${a} 至 ${b}`
  return a || b || ''
}

// 读档案：先按公开成果读；未发布(404)时，若已登录则回退到带鉴权读取，
// 让本队成员能预览自己未发布的详情页(服务端仍校验队员，非成员照样 404)。
async function fetchDossier(id) {
  try {
    return await apiGetPublished(id)
  } catch (e) {
    if (e?.status === 404 && getToken()) {
      return await getDossier(id) // 非成员会抛 403/404，由外层兜底
    }
    throw e
  }
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const d = await fetchDossier(route.params.dossierId)
    if (!d) {
      errorMsg.value = '这份成果不存在或尚未公开。'
      return
    }
    dossier.value = d
    Object.assign(collected, {
      metricValues: d.collected?.metricValues || [],
      materials: d.collected?.materials || [],
      people: d.collected?.people || [],
      places: d.collected?.places || [],
    })
    const dp = normalizeDetailPage(d.detailPage)
    if (!hasDetailPage(dp, collected)) {
      errorMsg.value = '该成果的实践详情页尚未生成。'
      return
    }
    detailPage.value = dp
  } catch (e) {
    errorMsg.value = e?.status === 404
      ? '这份成果不存在或尚未公开。'
      : '加载失败，请稍后重试。'
  } finally {
    loading.value = false
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else goGallery()
}
function goGallery() { router.push('/practice') }
function openBuilder() { /* 游客态不触发；登录态由编辑器/工作台入口处理 */ }

onMounted(load)
</script>

<style scoped>
.pd-page { padding: 0 0 3rem; min-height: 60vh; }
.container { max-width: 1100px; margin: 0 auto; padding: 0 clamp(1.5rem, 6vw, 3rem); }
.pd-back { padding-top: .8rem; margin-bottom: 1rem; }
.pd-back-btn { border: none; background: transparent; cursor: pointer; font-size: .9rem; color: var(--color-text-secondary); padding: .3rem 0; }
.pd-back-btn:hover { color: var(--color-primary); }

.pd-state { padding: 4rem 1rem; text-align: center; color: var(--color-text-secondary); }
.pd-empty-icon { font-size: 2.4rem; margin: 0 0 .6rem; }
.pd-empty-msg { margin: 0 0 1.4rem; font-size: 1rem; }
.pd-empty .btn.primary { padding: .7rem 1.6rem; background: var(--color-primary); color: #fff; }
.pd-empty .btn.primary:hover { background: var(--color-primary-dark); }
</style>
