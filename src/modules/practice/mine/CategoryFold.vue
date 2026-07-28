<template>
  <div v-if="groups.length" class="cat-groups">
    <div v-for="[cat, items] in groups" :key="prefix + cat" class="cat-group">
      <div class="cat-toggle-row">
        <button class="cat-toggle" @click="toggle(cat)">
          <span class="cat-arrow">{{ isOpen(cat) ? '▾' : '▸' }}</span>
          <span class="cat-label">{{ cat }}</span>
          <span class="cat-n">{{ items.length }}</span>
        </button>
        <button class="cat-del" title="删除本分类全部" @click="$emit('remove-cat', cat)">🗑 删本类</button>
      </div>
      <div v-show="isOpen(cat)" class="cat-body">
        <slot :items="items" :cat="cat" />
      </div>
    </div>
  </div>
  <p v-else class="hint">{{ emptyHint }}</p>
</template>

<script setup>
import { reactive } from 'vue'

defineProps({
  // [ [分类名, items[]], ... ]，由父级 groupByCat 产出
  groups: { type: Array, required: true },
  // 折叠状态 key 前缀，隔离不同 Tab（原为 'm-'/'p-'/'l-'）
  prefix: { type: String, default: '' },
  emptyHint: { type: String, default: '还没有内容。' },
})
defineEmits(['remove-cat'])

// 折叠状态自持：默认全部展开（未记录即 open），与原 catOpen 行为一致
const expand = reactive({})
function toggle(cat) { expand[cat] = !isOpen(cat) }
function isOpen(cat) { return expand[cat] !== false }
</script>

<style scoped>
.cat-groups { display: flex; flex-direction: column; gap: .3rem; }
.cat-toggle {
  width: 100%; display: flex; align-items: center; gap: .5rem;
  border: none; background: var(--color-bg); cursor: pointer;
  padding: .45rem .7rem; border-radius: 9px; font-size: .84rem;
  font-weight: 600; color: var(--color-text-secondary); transition: background var(--transition);
}
.cat-toggle:hover { background: var(--color-accent); }
.cat-toggle-row { display: flex; align-items: center; gap: .4rem; }
.cat-toggle-row .cat-toggle { flex: 1; }
.cat-del {
  border: none; background: transparent; cursor: pointer; flex-shrink: 0;
  padding: .35rem .6rem; font-size: .74rem; font-weight: 600; color: var(--color-text-light);
  border-radius: 8px; white-space: nowrap; transition: all var(--transition);
}
.cat-del:hover { background: #fdecea; color: #b0322a; }
.cat-arrow { font-size: .7rem; width: 14px; text-align: center; flex-shrink: 0; }
.cat-label { flex: 1; text-align: left; }
.cat-n {
  font-size: .7rem; color: var(--color-text-light);
  background: var(--color-card); padding: .1rem .45rem; border-radius: 50px;
}
.cat-body { padding: .3rem 0 .3rem .4rem; }
.hint { font-size: .85rem; color: var(--color-text-light); margin: 0 0 .6rem; }
</style>
