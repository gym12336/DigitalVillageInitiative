<template>
  <div class="vp">
    <!-- 已选村庄：显示卡片 + 换/清 -->
    <div v-if="selected" class="vp-selected">
      <span class="vp-sel-icon">📍</span>
      <div class="vp-sel-body">
        <span class="vp-sel-name">{{ selected.name }}</span>
        <span class="vp-sel-loc">{{ selected.province }}<template v-if="selected.city"> · {{ selected.city }}</template></span>
      </div>
      <span class="vp-sel-badge">已关联百科</span>
      <button type="button" class="vp-sel-clear" @click="clearSelected">更换</button>
    </div>

    <!-- 未选：搜索框 -->
    <template v-else>
      <div class="vp-search" :class="{ invalid }">
        <span class="vp-search-ic">🔍</span>
        <input
          v-model.trim="keyword"
          class="vp-search-input"
          :placeholder="placeholder"
          @focus="open = true"
          @input="onInput"
        />
        <button v-if="keyword" type="button" class="vp-search-clear" aria-label="清除" @click="keyword = ''; results = []">×</button>
      </div>

      <!-- 下拉结果 -->
      <div v-if="open && keyword" class="vp-drop">
        <p v-if="loading" class="vp-drop-hint">搜索中…</p>
        <template v-else-if="results.length">
          <button
            v-for="v in results"
            :key="v.id"
            type="button"
            class="vp-opt"
            @click="pick(v)"
          >
            <span class="vp-opt-name">{{ v.name }}</span>
            <span class="vp-opt-loc">{{ v.province }}<template v-if="v.city"> · {{ v.city }}</template></span>
          </button>
        </template>
        <p v-else class="vp-drop-hint">百科里没找到「{{ keyword }}」。可点下方"手动填写"直接录入。</p>
      </div>

      <!-- 手填降级 -->
      <div class="vp-manual">
        <button type="button" class="vp-manual-toggle" @click="manualMode = !manualMode">
          {{ manualMode ? '↑ 收起手填' : '找不到？手动填写目标地' }}
        </button>
        <input
          v-if="manualMode"
          v-model.trim="manualName"
          class="vp-manual-input"
          placeholder="直接输入村庄名，如 陈家铺村（不关联百科）"
          @input="onManualInput"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { fetchVillagesPage } from '@/api/villages.js'

const props = defineProps({
  // 回显：{ villageId, village, province }
  modelValue: { type: Object, default: () => ({}) },
  placeholder: { type: String, default: '搜索百科村庄名，如 陈家铺村' },
  invalid: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const keyword = ref('')
const results = ref([])
const loading = ref(false)
const open = ref(false)
const manualMode = ref(false)
const manualName = ref('')

// 已选村庄（来自百科）。初始回显：有 villageId 才算"已关联"。
const selected = ref(
  props.modelValue?.villageId
    ? { id: props.modelValue.villageId, name: props.modelValue.village, province: props.modelValue.province }
    : null,
)

// 防抖搜索
let timer = null
function onInput() {
  open.value = true
  clearTimeout(timer)
  const q = keyword.value
  if (!q) { results.value = []; return }
  timer = setTimeout(() => search(q), 250)
}

async function search(q) {
  loading.value = true
  try {
    const { villages } = await fetchVillagesPage({ q, page: 1, pageSize: 8 })
    // 仅当关键词未变时写回，避免竞态
    if (q === keyword.value) results.value = villages
  } catch {
    results.value = []
  } finally {
    loading.value = false
  }
}

function pick(v) {
  selected.value = v
  open.value = false
  keyword.value = ''
  results.value = []
  emit('update:modelValue', { villageId: v.id, village: v.name, province: v.province || '' })
}

function clearSelected() {
  selected.value = null
  emit('update:modelValue', { villageId: '', village: '', province: '' })
}

// 手填：不带 villageId，只回 village 名
function onManualInput() {
  emit('update:modelValue', { villageId: '', village: manualName.value, province: '' })
}

// 外部 modelValue 变化时同步内部状态：
// - 清空 → 复位；带 villageId（如百科「在此发起实践」预填）→ 回显已选卡片。
watch(() => props.modelValue, (val) => {
  if (!val || (!val.villageId && !val.village)) {
    selected.value = null
    manualName.value = ''
  } else if (val.villageId && (!selected.value || selected.value.id !== val.villageId)) {
    selected.value = { id: val.villageId, name: val.village, province: val.province || '' }
  } else if (!val.villageId && val.village) {
    // 外部预填了手填名：展开手填并回显
    manualName.value = val.village
    manualMode.value = true
  }
})
</script>

<style scoped>
.vp { position: relative; display: flex; flex-direction: column; gap: .5rem; }

/* 搜索框 */
.vp-search {
  display: flex; align-items: center; gap: .5rem;
  padding: 0 .8rem; background: var(--color-bg);
  border: 1px solid var(--color-border); border-radius: 10px;
  transition: border-color var(--transition);
}
.vp-search:focus-within { border-color: var(--color-primary); }
.vp-search.invalid { border-color: var(--color-highlight); }
.vp-search-ic { font-size: .9rem; }
.vp-search-input { flex: 1; border: none; outline: none; background: transparent; padding: .7rem 0; font-size: .92rem; color: var(--color-text); }
.vp-search-clear { border: none; background: transparent; cursor: pointer; font-size: 1.2rem; color: var(--color-text-light); line-height: 1; }

/* 下拉 */
.vp-drop {
  position: absolute; top: 3rem; left: 0; right: 0; z-index: 20;
  max-height: 260px; overflow-y: auto;
  background: var(--color-card); border: 1px solid var(--color-border);
  border-radius: 10px; box-shadow: var(--shadow-card); padding: .3rem;
}
.vp-drop-hint { margin: 0; padding: .7rem .8rem; font-size: .82rem; color: var(--color-text-light); }
.vp-opt {
  width: 100%; display: flex; flex-direction: column; align-items: flex-start; gap: .1rem;
  border: none; background: transparent; cursor: pointer; text-align: left;
  padding: .55rem .8rem; border-radius: 8px; transition: background var(--transition);
}
.vp-opt:hover { background: var(--color-accent); }
.vp-opt-name { font-size: .9rem; font-weight: 600; color: var(--color-text); }
.vp-opt-loc { font-size: .78rem; color: var(--color-text-light); }

/* 已选卡片 */
.vp-selected {
  display: flex; align-items: center; gap: .6rem;
  padding: .7rem .9rem; background: var(--color-accent);
  border: 1px solid var(--color-primary); border-radius: 10px;
}
.vp-sel-icon { font-size: 1.1rem; }
.vp-sel-body { flex: 1; display: flex; flex-direction: column; gap: .1rem; min-width: 0; }
.vp-sel-name { font-size: .95rem; font-weight: 700; color: var(--color-primary-dark); }
.vp-sel-loc { font-size: .78rem; color: var(--color-text-secondary); }
.vp-sel-badge { font-size: .7rem; color: var(--color-primary-dark); background: var(--color-card); padding: .15rem .5rem; border-radius: 50px; white-space: nowrap; }
.vp-sel-clear { border: none; background: transparent; cursor: pointer; font-size: .82rem; font-weight: 600; color: var(--color-primary); white-space: nowrap; }
.vp-sel-clear:hover { text-decoration: underline; }

/* 手填 */
.vp-manual { display: flex; flex-direction: column; gap: .4rem; }
.vp-manual-toggle { align-self: flex-start; border: none; background: transparent; cursor: pointer; font-size: .8rem; color: var(--color-text-light); padding: 0; }
.vp-manual-toggle:hover { color: var(--color-primary); text-decoration: underline; }
.vp-manual-input {
  padding: .7rem .9rem; font-size: .92rem; color: var(--color-text);
  background: var(--color-bg); border: 1px dashed var(--color-border); border-radius: 10px; outline: none;
}
.vp-manual-input:focus { border-color: var(--color-primary); }
</style>
