<template>
  <div class="stage">
    <!-- 实践详情页（主线）：一键生成 + 编辑 -->
    <section class="block detail" :class="{ ready: detailReady }">
      <div class="detail-info">
        <h2 class="block-title">📄 实践详情页</h2>
        <p class="block-desc">
          <template v-if="detailReady">
            详情页已生成，可编辑或预览。发布后将展示在成果长廊与村庄百科。
          </template>
          <template v-else>
            一键生成一份图文详情页（综述 / 数据看板 / 亮点 / 人物 / 图片墙 / 足迹），可再编辑。
          </template>
        </p>
      </div>
      <div class="detail-actions">
        <template v-if="detailReady">
          <button class="btn ghost" @click="goEdit">编辑详情页</button>
          <button class="btn ghost" @click="goPreview">预览</button>
          <button class="btn primary" :disabled="genBusy" @click="onGenerate">
            {{ genBusy ? '生成中…' : '重新生成' }}
          </button>
        </template>
        <button v-else class="btn primary" :disabled="genBusy" @click="onGenerate">
          {{ genBusy ? 'AI 生成中…' : '✨ 一键生成实践详情页' }}
        </button>
      </div>
    </section>

    <section class="block">
      <div class="builder-head">
        <div>
          <h2 class="block-title">🛠️ 成果搭建台</h2>
          <p class="block-desc">
            选择一种方式开始制作成果。
            <template v-if="dossier.plan?.targetVillage">目标村：{{ dossier.plan.targetVillage }}。</template>
          </p>
        </div>
      </div>
    </section>

    <BuilderCards :dossier-id="dossier.id" />

    <!-- 发布到公开成果长廊 -->
    <section class="block publish" :class="{ live: dossier.published }">
      <div class="pub-info">
        <h3 class="pub-title">
          {{ dossier.published ? '✅ 已发布到成果长廊' : '📢 发布成果' }}
        </h3>
        <p class="pub-desc">
          <template v-if="dossier.published">
            这份成果已在「乡村实践」公开长廊展示{{ dossier.villageId ? '，并计入该村百科的实践数' : '' }}。
            <span v-if="dossier.publishedAt" class="pub-time">发布于 {{ formatDate(dossier.publishedAt) }}</span>
          </template>
          <template v-else>
            发布后，成果将出现在公开的「乡村实践」长廊{{ dossier.villageId ? '，并计入该村百科的实践成果' : '' }}。
            <span v-if="!dossier.villageId" class="pub-warn">当前未关联百科村庄，成果不会显示在任何村庄页。</span>
          </template>
        </p>
      </div>
      <div class="pub-actions">
        <button
          v-if="!dossier.published"
          class="btn primary"
          :disabled="busy"
          @click="onPublish"
        >{{ busy ? '发布中…' : '发布成果' }}</button>
        <button
          v-else
          class="btn ghost"
          :disabled="busy"
          @click="onUnpublish"
        >{{ busy ? '处理中…' : '取消发布' }}</button>
      </div>
    </section>

    <section class="block note">
      <p>
        所有成果可视化均在「成果搭建台」中完成。支持拖拽组件、AI智能生成、自由组合图表、一键导出。
      </p>
    </section>

    <AppToast ref="toastRef" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BuilderCards from '@/modules/builder/BuilderCards.vue'
import AppToast from '@/components/AppToast.vue'
import { publishDossier, unpublishDossier, updateDossier, normalizeDetailPage } from './dossier.js'
import { apiNarrate } from './postApi.js'
import { assembleDetailPage, hasDetailPage } from '../detail/detailPage.js'

const props = defineProps({
  dossier: { type: Object, required: true },
})
const emit = defineEmits(['update'])

const route = useRoute()
const router = useRouter()
const busy = ref(false)
const genBusy = ref(false)
const toastRef = ref(null)

// 已生成 = detailPage 有可见且有内容的块
const detailReady = computed(() =>
  hasDetailPage(normalizeDetailPage(props.dossier.detailPage), props.dossier.collected || {}),
)

// 一键 AI 生成整页：叙事 → 组装 → 落库 → 跳编辑器校正
async function onGenerate() {
  if (genBusy.value) return
  genBusy.value = true
  try {
    const c = props.dossier.collected || {}
    const narrative = await apiNarrate({
      people: c.people || [],
      metricValues: c.metricValues || [],
      materials: c.materials || [],
      places: c.places || [],
      topic: props.dossier.plan?.topic || '',
      village: props.dossier.village || props.dossier.plan?.targetVillage || '',
    })
    const detailPage = assembleDetailPage(props.dossier, narrative)
    await updateDossier(props.dossier.id, { detailPage })
    emit('update', { detailPage })
    toastRef.value?.show(narrative.source === 'error' ? '已用采集数据生成（AI 暂不可用）' : '详情页已生成')
    goEdit()
  } catch (e) {
    toastRef.value?.show(e?.message || '生成失败')
  } finally {
    genBusy.value = false
  }
}

function goEdit() {
  router.push(`/practice/mine/team/${route.params.teamId}/dossier/${props.dossier.id}/detail-edit`)
}
function goPreview() {
  router.push(`/practice/result/${props.dossier.id}`)
}

function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function onPublish() {
  if (busy.value) return
  busy.value = true
  try {
    const updated = await publishDossier(props.dossier.id)
    emit('update', { published: true, publishedAt: updated?.publishedAt || new Date().toISOString() })
    toastRef.value?.show('已发布到成果长廊')
  } catch (e) {
    toastRef.value?.show(e.message || '发布失败')
  } finally {
    busy.value = false
  }
}

async function onUnpublish() {
  if (busy.value) return
  busy.value = true
  try {
    await unpublishDossier(props.dossier.id)
    emit('update', { published: false, publishedAt: '' })
    toastRef.value?.show('已从长廊下架')
  } catch (e) {
    toastRef.value?.show(e.message || '取消发布失败')
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.stage { display: flex; flex-direction: column; gap: 1.6rem; }
.block-title { font-size: 1.15rem; color: var(--color-primary-dark); margin: 0 0 .4rem; }

/* 详情页区 */
.detail {
  display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
  padding: 1.3rem 1.5rem; background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: var(--radius);
}
.detail.ready { border-color: var(--color-primary); background: var(--color-accent); }
.detail-info { flex: 1; min-width: 240px; }
.detail-actions { display: flex; gap: .6rem; flex-wrap: wrap; }
.detail-actions .btn.primary { padding: .7rem 1.4rem; background: var(--color-primary); color: #fff; }
.detail-actions .btn.primary:hover:not(:disabled) { background: var(--color-primary-dark); }
.detail-actions .btn.ghost { padding: .7rem 1.2rem; background: transparent; border: 1px solid var(--color-border); color: var(--color-text-secondary); }
.detail-actions .btn.ghost:hover { border-color: var(--color-primary); color: var(--color-primary); }
.detail-actions .btn:disabled { opacity: .6; cursor: not-allowed; }
.block-desc { margin: 0; font-size: .88rem; color: var(--color-text-secondary); }
.builder-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.note { padding: 1.2rem 1.4rem; background: var(--color-bg); border: 1px dashed var(--color-border); border-radius: var(--radius); }
.note p { margin: 0; font-size: .86rem; color: var(--color-text-secondary); line-height: 1.7; }

/* 发布区 */
.publish {
  display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
  padding: 1.3rem 1.5rem; background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: var(--radius);
}
.publish.live { border-color: var(--color-primary); background: var(--color-accent); }
.pub-info { flex: 1; min-width: 240px; }
.pub-title { margin: 0 0 .4rem; font-size: 1.02rem; color: var(--color-primary-dark); }
.pub-desc { margin: 0; font-size: .86rem; color: var(--color-text-secondary); line-height: 1.7; }
.pub-time { color: var(--color-text-light); }
.pub-warn { display: block; margin-top: .3rem; color: var(--color-highlight); }
.pub-actions .btn.primary { padding: .7rem 1.6rem; background: var(--color-primary); color: #fff; }
.pub-actions .btn.primary:hover:not(:disabled) { background: var(--color-primary-dark); }
.pub-actions .btn.ghost { padding: .7rem 1.4rem; background: transparent; border: 1px solid var(--color-border); color: var(--color-text-secondary); }
.pub-actions .btn:disabled { opacity: .6; cursor: not-allowed; }
</style>
