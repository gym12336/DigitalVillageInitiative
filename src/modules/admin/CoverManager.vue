<template>
  <div class="cover-manager">
    <header class="cm-header">
      <h1 class="cm-title">封面管理</h1>
      <p class="cm-desc">上传 AI 生成的默认封面 + 审核队伍实拍投稿</p>
    </header>

    <nav class="cm-tabs">
      <button
        v-for="t in tabs"
        :key="t.key"
        class="cm-tab"
        :class="{ active: activeTab === t.key }"
        @click="activeTab = t.key"
      >
        {{ t.label }}
        <span v-if="t.key === 'review' && pendingCount" class="cm-badge">{{ pendingCount }}</span>
      </button>
    </nav>

    <!-- Tab 1: 全部村庄 + 上传封面 -->
    <section v-if="activeTab === 'all'" class="cm-grid">
      <div v-for="v in villages" :key="v.id" class="cm-card" :class="{ 'no-cover': !v.cover }">
        <div class="cm-cover">
          <img v-if="v.cover" :src="v.cover" :alt="v.name" loading="lazy" />
          <svg v-else class="ph-art" viewBox="0 0 300 200"><rect width="300" height="200" fill="linear-gradient(135deg,#2d5a27,#5a8a4f)"/><text x="150" y="120" text-anchor="middle" fill="#e8c99b" font-size="48" font-family="serif" opacity=".85">{{ v.name.slice(0, 1) }}</text></svg>
          <span class="cm-source" :class="'src-' + (v.coverSource || 'none')">
            {{ sourceLabel(v.coverSource) }}
          </span>
        </div>
        <div class="cm-body">
          <div class="cm-name">{{ v.name }}</div>
          <div class="cm-type">{{ v.type || '未分类' }}</div>
          <!-- Prompt 提示（可复制） -->
          <details v-if="v.prompt" class="cm-prompt">
            <summary>📋 AI生图Prompt</summary>
            <div class="cm-prompt-box">
              <div class="cm-prompt-style">风格: {{ v.prompt.style }}</div>
              <div class="cm-prompt-text">{{ v.prompt.prompt }}</div>
              <button class="cm-copy-btn" @click="copyPrompt(v.prompt.prompt)">📋 复制</button>
            </div>
          </details>
          <!-- 上传封面 -->
          <div class="cm-upload-row">
            <input
              type="file"
              accept="image/*"
              class="cm-file-input"
              :id="'fu-' + v.id"
              @change="onFilePick(v.id, $event)"
            />
            <button
              class="cm-btn upload"
              :disabled="uploadBusy === v.id"
              @click="doUpload(v.id)"
            >
              {{ uploadBusy === v.id ? '上传中…' : '📤 上传封面' }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Tab 2: 待审核 -->
    <section v-if="activeTab === 'review'" class="cm-grid">
      <div v-if="!submissions.length" class="cm-empty">暂无待审核投稿</div>
      <div v-for="s in submissions" :key="s.id" class="cm-card review">
        <div class="cm-cover">
          <img :src="s.url" :alt="s.village_id" loading="lazy" />
        </div>
        <div class="cm-body">
          <div class="cm-name">{{ s.village_id }}</div>
          <div class="cm-meta">上传者: {{ s.submitter }} · {{ s.team_name }}</div>
          <div class="cm-meta">{{ s.created_at }}</div>
          <div class="cm-actions">
            <button class="cm-btn approve" @click="approve(s.id)">✅ 通过</button>
            <button class="cm-btn reject" @click="rejectWithNote(s.id)">❌ 驳回</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 消息 -->
    <div v-if="msg" class="cm-toast" :class="{ err: msgErr }">{{ msg }}</div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getToken } from '@/modules/practice/mine/api.js'

const tabs = [
  { key: 'all', label: '全部村庄' },
  { key: 'review', label: '待审核' },
]
const activeTab = ref('all')
const villages = ref([])
const submissions = ref([])
const uploadBusy = ref('')
const pendingFiles = ref({})  // villageId → File
const msg = ref('')
const msgErr = ref(false)

const pendingCount = computed(() => submissions.value.length)

function tokenHeaders() {
  const h = {}
  const t = getToken()
  if (t) h.Authorization = `Bearer ${t}`
  h['Content-Type'] = 'application/json'
  return h
}

function sourceLabel(s) {
  if (s === 'upload') return '📸 实拍'
  if (s === 'ai') return '🤖 AI'
  return '🎨 兜底'
}

async function loadVillages() {
  try {
    const res = await fetch('/api/covers/admin/villages', { headers: tokenHeaders() })
    const data = await res.json()
    if (data.error) { showMsg(data.error, true); return }
    villages.value = data.villages || []
  } catch (err) {
    showMsg('加载失败: ' + err.message, true)
  }
}

async function loadSubmissions() {
  try {
    const res = await fetch('/api/covers/admin/submissions?status=pending', { headers: tokenHeaders() })
    const data = await res.json()
    if (data.error) return
    submissions.value = data.submissions || []
  } catch { /* ignore */ }
}

function onFilePick(villageId, e) {
  const file = e.target.files?.[0]
  if (file) pendingFiles.value[villageId] = file
}

async function doUpload(villageId) {
  const file = pendingFiles.value[villageId]
  if (!file) { showMsg('请先选择图片文件', true); return }

  uploadBusy.value = villageId
  try {
    const form = new FormData()
    form.append('villageId', villageId)
    form.append('file', file)

    const t = getToken()
    const headers = {}
    if (t) headers.Authorization = `Bearer ${t}`

    const res = await fetch('/api/covers/admin/upload', { method: 'POST', headers, body: form })
    const data = await res.json()
    if (data.error) { showMsg(data.error, true); return }

    showMsg(`${villageId} 封面已更新`)
    delete pendingFiles.value[villageId]
    // 清空文件 input
    const inp = document.getElementById('fu-' + villageId)
    if (inp) inp.value = ''
    await loadVillages()
  } catch (err) {
    showMsg('上传失败: ' + err.message, true)
  } finally {
    uploadBusy.value = ''
  }
}

async function approve(submissionId) {
  try {
    const res = await fetch('/api/covers/admin/approve', {
      method: 'POST',
      headers: tokenHeaders(),
      body: JSON.stringify({ submissionId }),
    })
    const data = await res.json()
    if (data.error) { showMsg(data.error, true); return }
    showMsg('审核通过，封面已更新')
    await loadSubmissions()
    await loadVillages()
  } catch (err) {
    showMsg('审核失败: ' + err.message, true)
  }
}

async function rejectWithNote(submissionId) {
  const note = prompt('驳回理由（可选）：')
  if (note === null) return
  try {
    const res = await fetch('/api/covers/admin/reject', {
      method: 'POST',
      headers: tokenHeaders(),
      body: JSON.stringify({ submissionId, note: note || '' }),
    })
    const data = await res.json()
    if (data.error) { showMsg(data.error, true); return }
    showMsg('已驳回')
    await loadSubmissions()
  } catch (err) {
    showMsg('驳回失败: ' + err.message, true)
  }
}

async function copyPrompt(text) {
  try {
    await navigator.clipboard.writeText(text)
    showMsg('Prompt 已复制到剪贴板')
  } catch {
    // 降级
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    showMsg('Prompt 已复制')
  }
}

function showMsg(text, isErr = false) {
  msg.value = text
  msgErr.value = isErr
  setTimeout(() => { msg.value = '' }, 4000)
}

onMounted(() => {
  loadVillages()
  loadSubmissions()
})
</script>

<style scoped>
.cover-manager {
  max-width: 1200px;
  margin: 0 auto;
  padding: 2rem 1.5rem;
  color: var(--color-text);
}
.cm-header { margin-bottom: 1.5rem; }
.cm-title { font-family: var(--sx-serif); font-size: 1.8rem; color: var(--color-primary-dark); margin: 0; }
.cm-desc { color: var(--color-text-secondary); font-size: .9rem; margin: .3rem 0 0; }

.cm-tabs {
  display: flex; gap: .5rem; margin-bottom: 1.5rem;
  border-bottom: 2px solid var(--color-border); padding-bottom: .5rem;
}
.cm-tab {
  padding: .5rem 1.2rem; border: none; border-radius: 8px 8px 0 0;
  background: transparent; color: var(--color-text-secondary); cursor: pointer;
  font-size: .9rem; font-weight: 500; position: relative; font-family: inherit;
}
.cm-tab.active { color: var(--color-primary); background: var(--color-bg); }
.cm-badge {
  background: #e8734a; color: #fff; border-radius: 999px;
  font-size: .7rem; padding: .1rem .45rem; margin-left: .3rem; vertical-align: middle;
}

.cm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 1rem; }
.cm-card {
  border: 1px solid var(--color-border); border-radius: 10px; overflow: hidden;
  background: var(--color-card); box-shadow: var(--shadow-card);
}
.cm-cover {
  height: 160px; background: linear-gradient(135deg, var(--color-primary-dark), var(--color-primary-soft));
  display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden;
}
.cm-cover img { width: 100%; height: 100%; object-fit: cover; }
.ph-art { width: 100%; height: 100%; }
.cm-source {
  position: absolute; left: .5rem; top: .5rem;
  padding: .15rem .5rem; border-radius: 999px; font-size: .68rem;
  background: rgba(0,0,0,.55); color: #fff; backdrop-filter: blur(4px);
}
.src-upload { background: rgba(90,140,79,.85); }
.src-ai { background: rgba(74,144,217,.85); }

.cm-body { padding: .8rem; }
.cm-name { font-weight: 700; font-size: .95rem; color: var(--color-primary-dark); }
.cm-type { font-size: .75rem; color: var(--color-text-secondary); margin: .2rem 0 .4rem; }
.cm-meta { font-size: .75rem; color: var(--color-text-secondary); margin: .15rem 0; }

/* Prompt 折叠 */
.cm-prompt { margin: .4rem 0; font-size: .78rem; }
.cm-prompt summary { cursor: pointer; color: var(--color-primary); font-weight: 500; }
.cm-prompt-box {
  background: var(--color-bg); border-radius: 6px; padding: .5rem; margin-top: .3rem;
  max-height: 120px; overflow-y: auto;
}
.cm-prompt-style { font-weight: 600; color: var(--color-primary-dark); margin-bottom: .2rem; }
.cm-prompt-text { color: var(--color-text-secondary); line-height: 1.5; word-break: break-all; }
.cm-copy-btn {
  margin-top: .3rem; padding: .2rem .5rem; border: 1px solid var(--color-border); border-radius: 4px;
  background: var(--color-card); cursor: pointer; font-size: .7rem; font-family: inherit;
}
.cm-copy-btn:hover { background: var(--color-accent); }

/* 上传区 */
.cm-upload-row { display: flex; gap: .4rem; margin-top: .5rem; align-items: center; }
.cm-file-input { flex: 1; font-size: .75rem; min-width: 0; }

.cm-btn {
  padding: .4rem .7rem; border: 1px solid var(--color-border); border-radius: 6px;
  background: var(--color-bg); color: var(--color-text); cursor: pointer; font-size: .78rem;
  font-family: inherit; transition: all .15s; white-space: nowrap;
}
.cm-btn:hover { background: var(--color-primary-soft); border-color: var(--color-primary); }
.cm-btn:disabled { opacity: .5; cursor: not-allowed; }
.cm-btn.upload { background: var(--color-primary); color: #fff; border-color: var(--color-primary); }
.cm-btn.upload:hover:not(:disabled) { filter: brightness(.92); }

.cm-actions { display: flex; gap: .4rem; margin-top: .5rem; }
.cm-actions .cm-btn { flex: 1; }
.cm-btn.approve:hover { background: #e8f0e0; border-color: #5a8a4f; color: #5a8a4f; }
.cm-btn.reject:hover { background: #fce8e8; border-color: #c44; color: #c44; }

.cm-empty { grid-column: 1/-1; text-align: center; padding: 3rem; color: var(--color-text-light); }

.cm-toast {
  position: fixed; bottom: 2rem; left: 50%; transform: translateX(-50%);
  padding: .6rem 1.4rem; border-radius: 50px; background: #333; color: #fff;
  font-size: .85rem; z-index: 500; box-shadow: 0 4px 16px rgba(0,0,0,.2);
}
.cm-toast.err { background: #c44; }
</style>
