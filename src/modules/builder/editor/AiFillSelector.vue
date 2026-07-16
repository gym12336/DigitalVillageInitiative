<!-- src/modules/builder/editor/AiFillSelector.vue -->
<template>
  <div v-if="visible" class="aif-overlay" @click.self="$emit('close')">
    <div class="aif-panel">
      <div class="aif-header">
        <span>AI 数据选择器</span>
        <button class="aif-close" @click="$emit('close')">✕</button>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="aif-body aif-loading">
        正在从档案材料中提取数据...
      </div>

      <!-- Error / empty -->
      <div v-else-if="error" class="aif-body aif-empty">
        <p>{{ error }}</p>
      </div>
      <div v-else-if="!items.length" class="aif-body aif-empty">
        <p>暂无可提取的数据</p>
      </div>

      <!-- Data items -->
      <div v-else class="aif-body">
        <template v-if="componentType === 'chart'">
          <div class="aif-field">
            <label>图表标题</label>
            <input type="text" v-model="suggestedTitle" />
          </div>
          <div class="aif-field">
            <label>图表类型</label>
            <select v-model="suggestedType">
              <option value="bar">柱状图</option>
              <option value="pie">饼图</option>
              <option value="line">折线图</option>
              <option value="dumbbell">哑铃图</option>
              <option value="stacked-bar">堆叠柱状图</option>
              <option value="radar">雷达图</option>
            </select>
          </div>
          <div class="aif-field">
            <label>选择数据项</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item">
            <label class="aif-check">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-label">{{ item.label }}</span>
              <span class="aif-value">{{ item.value }}</span>
              <span v-if="item._source" class="aif-source">{{ item._source }}</span>
            </label>
          </div>
        </template>

        <template v-else-if="componentType === 'text'">
          <div class="aif-field">
            <label>选择文本内容</label>
          </div>
          <div v-for="(item, i) in items" :key="i" class="aif-item aif-item--text">
            <label class="aif-check aif-check--text">
              <input type="checkbox" v-model="item._checked" />
              <span class="aif-text-preview">{{ item.text }}</span>
            </label>
          </div>
        </template>
      </div>

      <!-- Footer -->
      <div v-if="!loading" class="aif-footer">
        <button class="aif-btn aif-btn--cancel" @click="$emit('close')">取消</button>
        <button class="aif-btn aif-btn--apply" :disabled="checkedCount === 0" @click="onApply">
          填入 {{ checkedCount }} 项
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import { extractForComponent } from '../services/aiDataPipeline.js'

const props = defineProps({
  dossierId: { type: String, required: true },
  componentType: { type: String, required: true },
  visible: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'apply'])

const loading = ref(false)
const error = ref('')
const suggestedTitle = ref('')
const suggestedType = ref('bar')
const items = ref([])

const checkedCount = computed(() => {
  return items.value.filter(item => item._checked).length
})

watch(() => props.visible, async (v) => {
  if (!v) return
  loading.value = true
  error.value = ''
  items.value = []
  suggestedTitle.value = ''
  suggestedType.value = 'bar'

  try {
    const result = await extractForComponent(props.dossierId, props.componentType)
    if (result.source === 'error') {
      error.value = result.error || 'AI 提取失败，请稍后重试'
      return
    }
    if (result.source === 'empty') {
      error.value = '暂无可提取的数据。请先在实践阶段上传文档或表格材料。'
      return
    }

    const ex = result.extracted
    if (props.componentType === 'chart') {
      suggestedTitle.value = ex.suggestedTitle || ''
      suggestedType.value = ex.suggestedType || 'bar'
      items.value = (ex.dataOptions || []).map(d => ({ ...d, _checked: true }))
    } else {
      // server returns rewrittenOptions as string[]
      items.value = (ex.rewrittenOptions || []).map(t => ({ text: String(t), _checked: false }))
    }
  } catch (e) {
    error.value = e?.message || '网络错误'
  } finally {
    loading.value = false
  }
})

function onApply() {
  if (props.componentType === 'chart') {
    const checked = items.value.filter(d => d._checked)
    if (!checked.length) return
    function csvEscape(v) {
      const s = String(v || '')
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`
      }
      return s
    }
    const csvRows = ['label,value']
    checked.forEach(d => {
      csvRows.push(`${csvEscape(d.label)},${csvEscape(d.value)}`)
    })
    emit('apply', {
      title: suggestedTitle.value,
      chartType: suggestedType.value,
      csvText: csvRows.join('\n'),
      dataOptions: checked,
    })
  } else {
    const checked = items.value.filter(t => t._checked)
    if (!checked.length) return
    emit('apply', { text: checked[0].text })
  }
}
</script>

<style scoped>
.aif-overlay {
  position: fixed; inset: 0; z-index: 2000;
  background: rgba(0,0,0,0.3);
  display: flex; align-items: center; justify-content: center;
}
.aif-panel {
  width: 480px; max-height: 70vh;
  background: #fff; border-radius: 16px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.15);
  display: flex; flex-direction: column; overflow: hidden;
}
.aif-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 1rem 1.2rem; border-bottom: 1px solid #eef2f6;
  font-size: 1rem; font-weight: 700;
}
.aif-close { border: none; background: transparent; cursor: pointer; font-size: 1.1rem; color: #8ea3b2; }
.aif-close:hover { color: #c0392b; }
.aif-body { padding: 1rem 1.2rem; overflow-y: auto; flex: 1; }
.aif-loading, .aif-empty { text-align: center; color: #687b8b; padding: 2rem 0; }
.aif-field { margin-bottom: 0.8rem; }
.aif-field label { font-size: 0.78rem; color: #687b8b; font-weight: 500; display: block; margin-bottom: 0.25rem; }
.aif-field input, .aif-field select {
  width: 100%; padding: 0.45rem 0.6rem;
  border: 1px solid #dde4ea; border-radius: 10px;
  font-size: 0.82rem; outline: none;
}
.aif-field input:focus, .aif-field select:focus { border-color: #2c7da0; }
.aif-item { margin-bottom: 0.5rem; }
.aif-check {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 0.5rem 0.6rem; border-radius: 8px;
  background: #f8fafb; cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.aif-check:hover { border-color: #dde4ea; }
.aif-check input[type="checkbox"] { width: auto; accent-color: #2c7da0; }
.aif-label { font-weight: 500; font-size: 0.82rem; min-width: 60px; }
.aif-value { font-size: 0.82rem; color: #2c7da0; font-weight: 600; }
.aif-source { font-size: 0.68rem; color: #a0b4c4; margin-left: auto; }
.aif-text-preview { font-size: 0.8rem; color: #333; line-height: 1.5; }
.aif-footer {
  display: flex; gap: 0.6rem; justify-content: flex-end;
  padding: 1rem 1.2rem; border-top: 1px solid #eef2f6;
}
.aif-btn {
  padding: 0.5rem 1.2rem; border-radius: 999px;
  font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all 0.15s;
}
.aif-btn--cancel {
  border: 1px solid #dde4ea; background: #fff; color: #687b8b;
}
.aif-btn--cancel:hover { border-color: #a0b4c4; }
.aif-btn--apply {
  border: none; background: #2c7da0; color: #fff;
}
.aif-btn--apply:hover { background: #245a73; }
.aif-btn--apply:disabled { background: #a0b4c4; cursor: not-allowed; }
</style>
