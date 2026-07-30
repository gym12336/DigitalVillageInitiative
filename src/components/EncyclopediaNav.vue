<template>
  <nav class="enc-nav" aria-label="乡村百科子导航">
    <router-link
      v-for="item in items"
      :key="item.path"
      :to="item.path"
      class="enc-tab"
      :class="{ active: isActive(item.path) }"
    >{{ item.name }}</router-link>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { modules } from '@/modules.config.js'

const route = useRoute()

// 首项「全部村庄」+ modules.config 里 villages 的 children，避免硬编码、随配置同步
const items = computed(() => {
  const villages = modules.find((m) => m.id === 'villages')
  const children = (villages && villages.children) || []
  return [{ name: '全部村庄', path: '/villages' }, ...children.map((c) => ({ name: c.name, path: c.path }))]
})

// /villages 需精确匹配（否则子页也会命中）；其余前缀匹配
function isActive(path) {
  const currentPath = route.path || ''
  if (path === '/villages') return currentPath === '/villages'
  return currentPath === path || currentPath.startsWith(path + '/')
}
</script>

<style scoped>
.enc-nav {
  display: flex; flex-wrap: wrap; gap: .4rem;
  padding: .35rem; margin-bottom: 1.4rem;
  background: var(--color-card); border: 1px solid var(--color-border);
  border-radius: 50px; box-shadow: var(--shadow-sm);
  width: fit-content; max-width: 100%;
}
.enc-tab {
  padding: .5rem 1.2rem; border-radius: 50px;
  font-size: .9rem; font-weight: 600; white-space: nowrap;
  color: var(--color-text-secondary); transition: all var(--transition);
}
.enc-tab:hover { color: var(--color-primary-dark); background: rgba(107, 140, 92, .08); }
.enc-tab.active {
  color: #fff; background: var(--color-primary);
  box-shadow: 0 3px 12px rgba(107, 140, 92, .25);
}
</style>
