<!-- src/modules/builder/editor/AiPolishPopover.vue -->
<template>
  <div v-if="visible" class="aip-popover">
    <!-- Loading -->
    <div v-if="loading" class="aip-loading">⏳ 润色中...</div>

    <!-- Error -->
    <div v-else-if="error" class="aip-error">{{ error }}</div>

    <!-- Options -->
    <div v-else class="aip-options">
      <div class="aip-title">✨ AI 润色建议（选一个替换）</div>
      <div
        v-for="(opt, i) in options"
        :key="i"
        class="aip-option"
        @click="$emit('select', opt)"
      >
        <span class="aip-opt-num">{{ i + 1 }}</span>
        <span class="aip-opt-text">{{ opt }}</span>
      </div>
      <button class="aip-cancel" @click="$emit('close')">保持原文</button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { apiPolish } from '../../practice/mine/postApi.js'

const props = defineProps({
  text: { type: String, default: '' },
  context: { type: String, default: '' },
  visible: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'select'])

const loading = ref(false)
const error = ref('')
const options = ref([])

watch(() => props.visible, async (v) => {
  if (!v) return
  if (!props.text.trim()) {
    error.value = '文本为空'
    return
  }
  loading.value = true
  error.value = ''
  options.value = []

  try {
    const result = await apiPolish(props.text, props.context)
    if (result.source === 'error') {
      // 失败时返回原文 + changes 为空
      error.value = 'AI 润色暂不可用'
      return
    }
    // apiPolish 返回 { polished, changes, source }
    // 我们需要多个选项；当前 api 只返回一个 polished 版本
    // 一期：展示 polished 版本作为唯一选项
    if (result.polished && result.polished !== props.text) {
      options.value = [result.polished]
    } else {
      error.value = '未生成润色建议'
    }
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.aip-popover {
  position: absolute; top: 100%; right: 0; z-index: 1500;
  width: 360px; max-height: 320px;
  background: #fff; border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.12);
  border: 1px solid #eef2f6;
  overflow-y: auto; margin-top: 4px;
}
.aip-loading, .aip-error, .aip-title {
  padding: 0.75rem 1rem; font-size: 0.78rem;
}
.aip-loading { color: #687b8b; }
.aip-error { color: #c0392b; }
.aip-title { font-weight: 600; color: #245a73; border-bottom: 1px solid #eef2f6; }
.aip-option {
  display: flex; align-items: flex-start; gap: 0.5rem;
  padding: 0.65rem 1rem; cursor: pointer;
  border-bottom: 1px solid #f5f7f9; transition: background 0.15s;
}
.aip-option:hover { background: #f0f6f9; }
.aip-opt-num {
  width: 20px; height: 20px; border-radius: 50%;
  background: #2c7da0; color: #fff; font-size: 0.7rem;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-top: 2px;
}
.aip-opt-text { font-size: 0.82rem; color: #333; line-height: 1.5; }
.aip-cancel {
  display: block; width: 100%; padding: 0.6rem; border: none; background: transparent;
  color: #687b8b; font-size: 0.78rem; cursor: pointer; text-align: center;
}
.aip-cancel:hover { color: #c0392b; }
</style>
