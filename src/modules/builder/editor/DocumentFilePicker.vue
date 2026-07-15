<!-- src/modules/builder/editor/DocumentFilePicker.vue -->
<template>
  <div class="dfp-root" ref="rootRef">
    <button class="dfp-trigger" type="button" @click="toggle">
      📁 从实践选取文件
    </button>

    <div v-if="open" class="dfp-dropdown">
      <div class="dfp-header">
        <span class="dfp-header-title">📁 选择文件</span>
        <button class="dfp-close" type="button" @click="open = false">✕</button>
      </div>

      <div v-if="loading" class="dfp-status">
        <span class="dfp-spinner"></span> 加载中...
      </div>

      <div v-else-if="error" class="dfp-status dfp-status--error">
        <span>加载失败</span>
        <button class="dfp-retry" type="button" @click="fetchFiles">重试</button>
      </div>

      <div v-else-if="files.length === 0" class="dfp-status">
        <div class="dfp-empty-icon">📂</div>
        <div>当前档案暂无文件</div>
      </div>

      <div v-else class="dfp-list">
        <div
          v-for="f in files"
          :key="f.url"
          class="dfp-item"
          :class="{ 'dfp-item--selected': modelValue === f.url }"
          @click="select(f)"
        >
          <span class="dfp-item-icon">{{ kindIcon(f.kind) }}</span>
          <span class="dfp-item-name">{{ f.name }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onBeforeUnmount } from 'vue'
import { apiGetDossier } from '../../practice/mine/api.js'

const props = defineProps({
  dossierId: { type: String, required: true },
  modelValue: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue', 'select'])

const KIND_ICON = {
  image: '🖼',
  av: '🎬',
  doc: '📄',
  table: '📊',
  other: '📎',
}

function kindIcon(kind) {
  return KIND_ICON[kind] || '📎'
}

const rootRef = ref(null)
const open = ref(false)
const loading = ref(false)
const error = ref(false)
const files = ref([])

async function fetchFiles() {
  if (!props.dossierId) {
    files.value = []
    return
  }
  loading.value = true
  error.value = false
  files.value = []
  try {
    const dossier = await apiGetDossier(props.dossierId)
    const materials = dossier?.collected?.materials || []
    files.value = materials
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function toggle() {
  open.value = !open.value
  if (open.value) fetchFiles()
}

function select(f) {
  emit('update:modelValue', f.url)
  emit('select', { url: f.url, name: f.name, kind: f.kind })
  open.value = false
}

function onDocClick(e) {
  if (rootRef.value && !rootRef.value.contains(e.target)) {
    open.value = false
  }
}

watch(open, (val) => {
  if (val) {
    document.addEventListener('click', onDocClick, true)
  } else {
    document.removeEventListener('click', onDocClick, true)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick, true)
})
</script>

<style scoped>
.dfp-root {
  position: relative;
}

.dfp-trigger {
  width: 100%;
  padding: 0.45rem 0.6rem;
  border: 1px dashed var(--color-border);
  border-radius: 12px;
  background: rgba(44,125,160,0.03);
  color: #2c7da0;
  font-size: 0.82rem;
  cursor: pointer;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}
.dfp-trigger:hover {
  border-color: #2c7da0;
  background: rgba(44,125,160,0.08);
}

.dfp-dropdown {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  margin-top: 4px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 14px;
  box-shadow: 0 8px 28px rgba(0,0,0,0.12);
  z-index: 100;
  padding: 0.75rem;
  max-height: 300px;
  overflow-y: auto;
}

.dfp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.5rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--color-border-light);
}
.dfp-header-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text);
}
.dfp-close {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 0.85rem;
  color: var(--color-text-light);
  padding: 0.15rem 0.3rem;
  border-radius: 6px;
  line-height: 1;
  transition: all var(--transition-fast);
}
.dfp-close:hover {
  color: #c0392b;
  background: rgba(192,57,43,0.06);
}

.dfp-status {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.5rem 0.5rem;
  font-size: 0.8rem;
  color: var(--color-text-light);
  gap: 0.4rem;
}
.dfp-status--error {
  color: #c0392b;
}
.dfp-retry {
  margin-top: 0.3rem;
  padding: 0.25rem 0.75rem;
  border: 1px solid #c0392b;
  border-radius: 8px;
  background: transparent;
  color: #c0392b;
  font-size: 0.76rem;
  cursor: pointer;
  transition: all var(--transition-fast);
}
.dfp-retry:hover {
  background: #c0392b;
  color: #fff;
}
.dfp-empty-icon {
  font-size: 2rem;
  opacity: 0.5;
}
.dfp-spinner {
  display: inline-block;
  width: 18px;
  height: 18px;
  border: 2px solid var(--color-border);
  border-top-color: #2c7da0;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

.dfp-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dfp-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  border-radius: 10px;
  transition: border-color var(--transition-fast), background var(--transition-fast);
}
.dfp-item:hover {
  border-color: rgba(44,125,160,0.3);
  background: rgba(44,125,160,0.03);
}
.dfp-item--selected {
  border-color: #2c7da0;
  background: #e8f4fd;
}
.dfp-item-icon {
  font-size: 1.1rem;
  flex-shrink: 0;
}
.dfp-item-name {
  font-size: 0.82rem;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
