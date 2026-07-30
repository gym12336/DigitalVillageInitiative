<template>
  <div class="pd-body">
    <!-- 封面头图 -->
    <header class="pd-cover" :style="coverStyle">
      <div class="pd-cover-mask" />
      <div class="pd-cover-inner">
        <p v-if="meta.kicker" class="pd-kicker">{{ meta.kicker }}</p>
        <h1 class="pd-title">{{ cover.title || meta.fallbackTitle || '实践成果' }}</h1>
        <p v-if="cover.subtitle" class="pd-subtitle">{{ cover.subtitle }}</p>
        <div class="pd-meta">
          <span v-if="meta.village" class="pd-meta-item">📍 {{ meta.village }}</span>
          <span v-if="meta.teamName" class="pd-meta-item">🚩 {{ meta.teamName }}</span>
          <span v-if="meta.dateLabel" class="pd-meta-item">🗓 {{ meta.dateLabel }}</span>
        </div>
      </div>
    </header>

    <!-- 块流 -->
    <div class="pd-blocks">
      <template v-for="(blk, i) in blocks" :key="i">
        <!-- 综述 -->
        <section v-if="blk.type === 'overview'" class="card pd-overview">
          <h3 class="card-title">📝 实践综述</h3>
          <p v-if="blk.data.headline" class="pd-headline">{{ blk.data.headline }}</p>
          <p v-if="blk.data.summary" class="pd-para">{{ blk.data.summary }}</p>
          <p v-if="blk.data.background" class="pd-para pd-bg">{{ blk.data.background }}</p>
        </section>

        <!-- 数据看板：对比条 + 关键指标 -->
        <template v-else-if="blk.type === 'dashboard'">
          <CompareBars :items="cmpItems(blk.resolved)" />
          <KpiGrid :items="kpiItems(blk.resolved)" />
        </template>

        <!-- 成果亮点 -->
        <section v-else-if="blk.type === 'highlights'" class="card">
          <h3 class="card-title">✨ 成果亮点</h3>
          <ul class="pd-highlights">
            <li v-for="(it, hi) in blk.resolved" :key="hi">{{ it.text }}</li>
          </ul>
        </section>

        <!-- 人物故事 -->
        <PeopleWall v-else-if="blk.type === 'people'" :items="blk.resolved" />

        <!-- 图片墙 -->
        <section v-else-if="blk.type === 'gallery'" class="card">
          <h3 class="card-title">🖼️ 图片墙</h3>
          <div class="pd-gallery">
            <figure v-for="(m, gi) in blk.resolved" :key="gi" class="pd-gitem">
              <img v-if="m.url" :src="m.url" :alt="m.name || '图片'" loading="lazy" />
              <figcaption v-if="m.name">{{ m.name }}</figcaption>
            </figure>
          </div>
        </section>

        <!-- 时间线/足迹 -->
        <TimelineView v-else-if="blk.type === 'timeline'" :items="blk.resolved" />

        <!-- 成果大屏（V1 入口卡） -->
        <section v-else-if="blk.type === 'builder'" class="card pd-builder">
          <h3 class="card-title">📺 成果大屏</h3>
          <p class="pd-para">团队制作了一份可视化成果大屏。</p>
          <button v-if="meta.canOpenBuilder" type="button" class="btn primary" @click="$emit('open-builder', blk.data.documentId)">
            查看成果大屏 ↗
          </button>
          <p v-else class="pd-para pd-hint">登录团队成员可查看完整大屏。</p>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import KpiGrid from '../mine/KpiGrid.vue'
import CompareBars from '../mine/CompareBars.vue'
import PeopleWall from '../mine/PeopleWall.vue'
import TimelineView from '../mine/TimelineView.vue'
import { toComparison, toKpi, isNumStr } from '../mine/collected.js'
import { resolveBlocks } from './detailPage.js'

const props = defineProps({
  detailPage: { type: Object, required: true },
  collected: { type: Object, default: () => ({}) },
  // { kicker, fallbackTitle, village, teamName, dateLabel, canOpenBuilder }
  meta: { type: Object, default: () => ({}) },
})
defineEmits(['open-builder'])

const cover = computed(() => props.detailPage?.cover || {})
const coverStyle = computed(() => {
  const img = cover.value.image
  return img ? { backgroundImage: `url(${img})` } : {}
})

const blocks = computed(() => resolveBlocks(props.detailPage, props.collected))

// dashboard：沿用现成转换器。对比条只收 before/after 均为数值的项。
function cmpItems(metrics) {
  return (metrics || []).filter((m) => isNumStr(m.before) && isNumStr(m.after)).map(toComparison)
}
function kpiItems(metrics) {
  return (metrics || []).map(toKpi)
}
</script>

<style scoped>
.pd-body { display: flex; flex-direction: column; }

/* 封面 */
.pd-cover {
  position: relative; min-height: 360px; display: flex; align-items: flex-end;
  background: linear-gradient(135deg, var(--color-primary), var(--color-primary-dark));
  background-size: cover; background-position: center; border-radius: var(--radius);
  overflow: hidden; margin-bottom: 2rem;
}
.pd-cover-mask { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,.5) 30%, rgba(0,0,0,.02)); }
.pd-cover-inner { position: relative; padding: 2.4rem 2.8rem; color: #fff; width: 100%; }
.pd-kicker { margin: 0 0 .6rem; font-size: .8rem; font-weight: 700; letter-spacing: .1em; opacity: .85; text-transform: uppercase; }
.pd-title { margin: 0; font-size: clamp(28px, 5vw, 40px); font-weight: 700; line-height: 1.15; }
.pd-subtitle { margin: .7rem 0 0; font-size: 1.1rem; line-height: 1.5; opacity: .92; max-width: 700px; }
.pd-meta { display: flex; flex-wrap: wrap; gap: 1.4rem; margin-top: 1.4rem; }
.pd-meta-item { font-size: .88rem; opacity: .92; }

/* 块流 */
.pd-blocks { display: flex; flex-direction: column; gap: 1.8rem; }
.card {
  padding: 1.8rem 2rem; background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: var(--radius); box-shadow: var(--shadow-card);
}
.card-title { margin: 0 0 1.2rem; font-size: 1.1rem; color: var(--color-primary-dark); }

.pd-headline { margin: 0 0 1rem; font-size: 1.15rem; font-weight: 700; color: var(--color-text); line-height: 1.5; }
.pd-para { margin: 0 0 1rem; font-size: .94rem; color: var(--color-text-secondary); line-height: 1.85; }
.pd-para:last-child { margin-bottom: 0; }
.pd-bg { color: var(--color-text-light); font-style: italic; }
.pd-hint { color: var(--color-text-light); font-size: .84rem; }

.pd-highlights { margin: 0; padding-left: 1.2rem; display: flex; flex-direction: column; gap: .7rem; }
.pd-highlights li { font-size: .94rem; color: var(--color-text-secondary); line-height: 1.7; }

.pd-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1rem; }
.pd-gitem { margin: 0; }
.pd-gitem img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 10px; display: block; }
.pd-gitem figcaption { margin-top: .4rem; font-size: .78rem; color: var(--color-text-light); text-align: center; }

.pd-builder .btn.primary { padding: .6rem 1.4rem; background: var(--color-primary); color: #fff; }
.pd-builder .btn.primary:hover { background: var(--color-primary-dark); }
</style>
