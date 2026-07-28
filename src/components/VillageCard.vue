<template>
  <router-link class="v-card" :to="`/villages/${village.id}`">
    <div class="cover">
      <img
        v-if="village.cover && !imgFailed"
        :src="village.cover"
        :alt="village.name"
        loading="lazy"
        @error="imgFailed = true"
      />
      <AiCoverBadge v-if="village.coverSource === 'ai' && !imgFailed" />
      <svg v-else class="ph-art" viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">
        <!-- 天空渐变 -->
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" :stop-color="skyTop" />
            <stop offset="100%" :stop-color="skyBottom" />
          </linearGradient>
          <linearGradient id="land" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" :stop-color="landTop" />
            <stop offset="100%" :stop-color="landBottom" />
          </linearGradient>
        </defs>
        <!-- 天空 -->
        <rect width="300" height="130" fill="url(#sky)" />
        <!-- 太阳 -->
        <circle cx="230" cy="45" r="22" :fill="sunColor" opacity="0.5" />
        <!-- 远山 -->
        <path d="M0 130 L60 75 L120 105 L180 65 L240 100 L300 70 L300 130 Z" :fill="mountainColor" opacity="0.5" />
        <!-- 大地 -->
        <rect y="130" width="300" height="70" fill="url(#land)" />
        <!-- 类型图标 -->
        <text x="150" y="110" text-anchor="middle" font-size="42" opacity="0.75">{{ typeIcon }}</text>
        <!-- 村名底栏 -->
        <rect y="165" width="300" height="35" fill="rgba(0,0,0,0.35)" />
        <text x="150" y="189" text-anchor="middle" fill="#fff" font-size="17" font-weight="700" font-family="serif">{{ village.name }}</text>
      </svg>
      <span v-if="topHonor" class="honor">{{ topHonor }}</span>
    </div>
    <div class="body">
      <div class="name">{{ village.name }}</div>
      <div class="meta">{{ village.fullName }}</div>
      <div class="tags">
        <span class="tag">{{ village.type || village.province }}</span>
        <span class="tag">{{ village.status || village.city }}</span>
      </div>
      <p class="summary">{{ village.summary }}</p>
      <p v-if="village.certLabel" class="cert" :class="certClass">✓ {{ village.certLabel }}</p>
    </div>
  </router-link>
</template>

<script setup>
import { computed, ref } from 'vue'
import AiCoverBadge from '@/components/AiCoverBadge.vue'
const props = defineProps({ village: { type: Object, required: true } })

const imgFailed = ref(false)
const topHonor = computed(() => (props.village.honors && props.village.honors[0]) || '')
const certClass = computed(() => {
  const lvl = props.village.certLevel
  return lvl === 'province' ? 'cert-province' : lvl === 'county' ? 'cert-county' : 'cert-township'
})

// SVG 插画：按村庄类型配置颜色与图标
const TYPE_ART = {
  古村落:    { skyTop: '#c8d8e8', skyBottom: '#e8dcc8', landTop: '#b8a888', landBottom: '#8a7a5a', mountainColor: '#7a8a6a', sunColor: '#f0d890', icon: '🏘️' },
  茶文化:    { skyTop: '#d8e8d8', skyBottom: '#c8d8c8', landTop: '#8aaa6a', landBottom: '#5a8a3a', mountainColor: '#6a8a5a', sunColor: '#e8f0c0', icon: '🍃' },
  民族村寨:  { skyTop: '#c8d8e8', skyBottom: '#d8c8b8', landTop: '#c8a878', landBottom: '#8a5a3a', mountainColor: '#5a6a8a', sunColor: '#f0c880', icon: '🛖' },
  农旅融合:  { skyTop: '#d8e8f0', skyBottom: '#e8e0c0', landTop: '#c8b868', landBottom: '#8a8a3a', mountainColor: '#8aaa6a', sunColor: '#f8e898', icon: '🌾' },
  文旅基础:  { skyTop: '#c8d8e8', skyBottom: '#e0dcc8', landTop: '#a8b888', landBottom: '#6a8a5a', mountainColor: '#8a9a7a', sunColor: '#f0e080', icon: '🏡' },
}
const FALLBACK_ART = { skyTop: '#c8d8e8', skyBottom: '#d8d0c0', landTop: '#a0a880', landBottom: '#6a7a4a', mountainColor: '#7a8a6a', sunColor: '#f0e080', icon: '🏡' }

const art = computed(() => TYPE_ART[props.village.type] || FALLBACK_ART)
const skyTop = computed(() => art.value.skyTop)
const skyBottom = computed(() => art.value.skyBottom)
const landTop = computed(() => art.value.landTop)
const landBottom = computed(() => art.value.landBottom)
const mountainColor = computed(() => art.value.mountainColor)
const sunColor = computed(() => art.value.sunColor)
const typeIcon = computed(() => art.value.icon)
</script>

<style scoped>
.v-card {
  display: block;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--color-card);
  color: var(--color-text);
  box-shadow: var(--shadow-card);
  transition:
    transform var(--transition-fast),
    box-shadow var(--transition-fast),
    border-color var(--transition-fast);
}
.v-card:hover {
  transform: translateY(-6px);
  border-color: var(--color-primary);
  box-shadow: var(--shadow-card-hover);
}
.cover {
  position: relative;
  height: 200px;
  background: linear-gradient(135deg, var(--color-primary-dark), var(--color-primary-soft));
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--transition-slow);
}
.v-card:hover .cover img { transform: scale(1.04); }
.ph-art {
  width: 100%;
  height: 100%;
}
.honor {
  position: absolute;
  left: .7rem;
  top: .7rem;
  padding: .2rem .7rem;
  border-radius: var(--radius-full);
  background: rgba(232, 201, 155, .92);
  color: var(--color-primary-dark);
  font-size: .72rem;
  font-weight: 700;
  backdrop-filter: blur(4px);
}
.body { padding: 1.1rem 1.2rem 1.2rem; }
.name {
  font-family: var(--sx-serif);
  font-weight: 700;
  font-size: 1.2rem;
  color: var(--color-primary-dark);
}
.meta {
  font-size: .8rem;
  color: var(--color-text-secondary);
  margin-top: .25rem;
}
.tags {
  margin: .55rem 0;
  display: flex;
  flex-wrap: wrap;
  gap: .4rem;
}
.tag {
  font-size: .74rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  padding: .12rem .7rem;
  color: var(--color-secondary);
  font-weight: 500;
}
.summary {
  font-size: .88rem;
  margin: 0 0 .5rem;
  color: var(--color-text-secondary);
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.cert {
  margin: 0;
  font-size: .78rem;
  font-weight: 600;
}
.cert-township { color: var(--color-primary); }
.cert-county { color: #4a8fbf; }
.cert-province { color: var(--color-secondary); }
</style>
