<template>
  <div class="dtoc-wrapper">
    <!-- 阅读进度条 -->
    <div class="dtoc-progress-bar" :style="{ width: progressPct + '%' }"></div>

    <!-- 桌面端：左侧全高目录轨道 -->
    <nav class="dtoc-side" :class="{ visible: scrolledPastHero }">
      <ul class="dtoc-list">
        <li v-for="item in items" :key="item.slug" class="dtoc-item" :class="{ active: activeSlug === item.slug }">
          <a :href="'#' + item.slug" class="dtoc-link" @click.prevent="scrollTo(item.slug)">
            <span class="dtoc-icon">{{ item.icon }}</span>
            <span class="dtoc-label">{{ item.label }}</span>
          </a>
        </li>
      </ul>
    </nav>

    <!-- 移动端：顶部折叠 chip -->
    <div class="dtoc-mobile" :class="{ open: mobileOpen }">
      <button class="dtoc-chip" @click="mobileOpen = !mobileOpen">
        <span>{{ activeItem ? activeItem.icon + ' ' + activeItem.label : '📑 目录' }}</span>
        <span class="dtoc-chip-arrow">{{ mobileOpen ? '▲' : '▼' }}</span>
      </button>
      <ul v-if="mobileOpen" class="dtoc-mobile-list">
        <li v-for="item in items" :key="item.slug" class="dtoc-mobile-item" :class="{ active: activeSlug === item.slug }">
          <a :href="'#' + item.slug" @click.prevent="scrollTo(item.slug); mobileOpen = false">
            {{ item.icon }} {{ item.label }}
          </a>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  /** @type {Array<{ slug: string, label: string, icon: string }>} */
  items: { type: Array, required: true },
})

const activeSlug = ref('')
const progressPct = ref(0)
const scrolledPastHero = ref(false)
const mobileOpen = ref(false)

let observer = null
let scrollTicking = false
const HERO_THRESHOLD = 300

const activeItem = computed(() => props.items.find((i) => i.slug === activeSlug.value))

function setupObserver() {
  const targets = props.items
    .map((item) => document.getElementById(item.slug))
    .filter(Boolean)

  if (!targets.length) return

  observer = new IntersectionObserver(
    (entries) => {
      // 取当前可见的所有 section 中最靠上的那个
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible.length) {
        activeSlug.value = visible[0].target.id
      }
    },
    {
      rootMargin: '-10% 0px -70% 0px',
      threshold: 0,
    }
  )

  targets.forEach((el) => observer.observe(el))
}

function onScroll() {
  if (!scrollTicking) {
    requestAnimationFrame(() => {
      const h = document.documentElement
      const docH = h.scrollHeight - h.clientHeight
      progressPct.value = docH > 0 ? Math.min(100, (h.scrollTop / docH) * 100) : 0
      scrolledPastHero.value = h.scrollTop > HERO_THRESHOLD
      scrollTicking = false
    })
    scrollTicking = true
  }
}

function scrollTo(slug) {
  const el = document.getElementById(slug)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    // 手动更新 active，避免 observer 延迟
    activeSlug.value = slug
  }
}

onMounted(() => {
  setupObserver()
  window.addEventListener('scroll', onScroll, { passive: true })
  // 初始检查
  onScroll()
})

onBeforeUnmount(() => {
  if (observer) observer.disconnect()
  window.removeEventListener('scroll', onScroll)
})
</script>

<style scoped>
/* ===== 进度条 ===== */
.dtoc-progress-bar {
  position: fixed;
  top: 0;
  left: 0;
  height: 3px;
  background: var(--color-primary);
  z-index: 200;
  transition: width 0.15s linear;
  border-radius: 0 2px 2px 0;
}

/* ===== 桌面端：左侧全高目录轨道 ===== */
.dtoc-side {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 90;
  width: calc((100vw - 1200px) / 2);
  min-width: 220px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-end;
  padding: 3rem 2rem 3rem 1.5rem;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.3s ease;
  background: linear-gradient(90deg, var(--color-page) 60%, transparent);
}

.dtoc-side.visible {
  opacity: 1;
  pointer-events: auto;
}

.dtoc-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-width: 240px;
}

.dtoc-item {
  position: relative;
  border-radius: 10px;
  transition: background 0.2s, box-shadow 0.2s;
}

.dtoc-item:hover {
  background: var(--color-accent);
}

.dtoc-item.active {
  background: var(--color-card);
  box-shadow: 0 2px 8px rgba(0,0,0,.06);
}

.dtoc-item.active::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 8px;
  bottom: 8px;
  width: 5px;
  background: var(--color-primary);
  border-radius: 3px;
}

.dtoc-link {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.7rem 1rem 0.7rem 1.2rem;
  text-decoration: none;
  color: var(--color-text-secondary);
  font-size: 0.95rem;
  font-weight: 500;
  white-space: nowrap;
  transition: color 0.2s;
}

.dtoc-item.active .dtoc-link {
  color: var(--color-primary-dark);
  font-weight: 650;
}

.dtoc-icon {
  font-size: 1.2rem;
  flex-shrink: 0;
  width: 1.6rem;
  text-align: center;
}

.dtoc-label {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ===== 移动端目录 ===== */
.dtoc-mobile {
  display: none;
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 99;
}

.dtoc-chip {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 1rem;
  border-radius: 50px;
  border: 1px solid var(--color-border);
  background: var(--color-card);
  backdrop-filter: blur(8px);
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  cursor: pointer;
  box-shadow: var(--shadow-card);
  transition: border-color 0.2s;
}

.dtoc-chip:hover {
  border-color: var(--color-primary);
}

.dtoc-chip-arrow {
  font-size: 0.7rem;
}

.dtoc-mobile-list {
  list-style: none;
  padding: 0.5rem;
  margin: 0.4rem 0 0;
  background: var(--color-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-card);
  max-height: 50vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dtoc-mobile-item a {
  display: block;
  padding: 0.5rem 0.8rem;
  border-radius: 4px;
  text-decoration: none;
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  transition: background 0.15s, color 0.15s;
}

.dtoc-mobile-item a:hover,
.dtoc-mobile-item.active a {
  background: var(--color-accent);
  color: var(--color-primary-dark);
  font-weight: 600;
}

@media (max-width: 1100px) {
  .dtoc-side { display: none; }
  .dtoc-mobile { display: block; }
}
</style>
