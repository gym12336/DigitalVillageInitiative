<template>
  <section class="block up-panel">
    <h2 class="block-title">上传实践材料</h2>
    <p class="block-desc">按类型点击对应行上传。文档/表格会自动解析并交 AI 抽取，图片/音视频存档归类。</p>

    <div class="type-list">
      <label
        v-for="t in types"
        :key="t.key"
        class="type-row"
        :class="{ busy: busy === t.key }"
      >
        <span class="type-ic">{{ t.icon }}</span>
        <span class="type-main">
          <span class="type-name">{{ t.name }}</span>
          <span class="type-formats">{{ t.formats }}</span>
        </span>
        <span class="type-limit">{{ t.limit }}</span>
        <span class="type-action">{{ busy === t.key ? '上传中…' : '选择文件 ↗' }}</span>
        <input
          type="file"
          class="file-input"
          :accept="t.accept"
          :disabled="busy !== ''"
          @change="onPick(t, $event)"
        />
      </label>
    </div>

    <p v-if="msg" class="up-msg" :class="{ err: msgErr }">{{ msg }}</p>

    <!-- 村庄封面投稿 -->
    <div class="cover-submit">
      <h3 class="cover-submit-title">📸 投稿村庄封面</h3>
      <p class="cover-submit-desc">拍摄的村庄实景照片可投稿为封面，审核通过后替换 AI 生成封面。</p>
      <div class="cover-submit-row">
        <select v-model="coverVillageId" class="cover-select">
          <option value="">选择村庄…</option>
          <option v-for="v in villageList" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
        <input
          type="file"
          accept="image/*"
          :disabled="!coverVillageId || coverBusy"
          class="cover-file"
          @change="onCoverPick"
        />
        <button
          class="cover-btn"
          :disabled="!coverFile || coverBusy"
          @click="submitCover"
        >{{ coverBusy ? '提交中…' : '投稿封面' }}</button>
      </div>
      <p v-if="coverMsg" class="up-msg" :class="{ err: coverMsgErr }">{{ coverMsg }}</p>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { uploadMedia, extractAndStoreDoc, importZip } from './mediaApi.js'
import { getToken } from './api.js'

const props = defineProps({
  dossierId: { type: String, required: true },
})
// imported: { materials: [...], drafts: {people,metrics,materialHints}|null }
const emit = defineEmits(['imported'])

const KIND_TO_TYPE = { image: '照片', av: '视频', doc: '文档', table: '表格', other: '其他' }

const types = [
  { key: 'zip', icon: '📦', name: '压缩包整包导入', formats: '.zip', limit: '≤100MB', accept: '.zip', mode: 'zip' },
  { key: 'doc', icon: '📄', name: '文档', formats: 'pdf / word / txt / md', limit: '≤10MB', accept: '.pdf,.doc,.docx,.txt,.md', mode: 'parse' },
  { key: 'table', icon: '📊', name: '表格', formats: 'xlsx / xls / csv', limit: '≤10MB', accept: '.xlsx,.xls,.csv', mode: 'parse' },
  { key: 'image', icon: '🖼', name: '图片', formats: 'jpg / png / webp / gif', limit: '≤20MB', accept: 'image/*', mode: 'store' },
  { key: 'av', icon: '🎬', name: '音视频', formats: 'mp4 / mov / mp3 / wav', limit: '≤200MB', accept: 'audio/*,video/*', mode: 'store' },
]

const busy = ref('')
const msg = ref('')
const msgErr = ref(false)

// ── 封面投稿 ──
const villageList = ref([])
const coverVillageId = ref('')
const coverFile = ref(null)
const coverBusy = ref(false)
const coverMsg = ref('')
const coverMsgErr = ref(false)

async function loadVillages() {
  try {
    const res = await fetch('/api/villages?pageSize=500')
    const data = await res.json()
    villageList.value = data.villages || []
  } catch { /* ignore */ }
}

function onCoverPick(e) {
  coverFile.value = e.target.files?.[0] || null
  coverMsg.value = ''
}

async function submitCover() {
  if (!coverVillageId.value || !coverFile.value || coverBusy.value) return
  coverBusy.value = true
  coverMsg.value = ''
  coverMsgErr.value = false
  try {
    // 先上传图片
    const media = await uploadMedia(props.dossierId, coverFile.value)
    // 提交封面投稿
    const token = getToken()
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetch('/api/covers/submit', {
      method: 'POST',
      headers,
      body: JSON.stringify({ villageId: coverVillageId.value, url: media.url }),
    })
    const data = await res.json()
    if (data.error) { coverMsg.value = data.error; coverMsgErr.value = true; return }
    coverMsg.value = `封面投稿已提交，等待审核。村庄: ${coverVillageId.value}`
    coverFile.value = null
    coverVillageId.value = ''
  } catch (err) {
    coverMsgErr.value = true
    coverMsg.value = '投稿失败: ' + (err.message || '未知错误')
  } finally {
    coverBusy.value = false
  }
}

onMounted(() => { loadVillages() })

async function onPick(t, e) {
  const file = e.target.files && e.target.files[0]
  e.target.value = ''
  if (!file || busy.value) return
  busy.value = t.key
  msg.value = ''
  msgErr.value = false
  try {
    if (t.mode === 'zip') {
      const r = await importZip(props.dossierId, file)
      emit('imported', { materials: r.materials || [], drafts: r.drafts || null })
      const skip = (r.skipped || []).length
      msg.value = `导入 ${r.imported} 个文件${skip ? `（跳过 ${skip} 个）` : ''}`
    } else if (t.mode === 'parse') {
      const { media, text } = await extractAndStoreDoc(props.dossierId, file)
      const item = { type: KIND_TO_TYPE[media.kind] || '文档', name: media.name, note: '', url: media.url, kind: media.kind, ext: media.ext, text: text || '', rawText: media.rawText || text || '', _index: media._index || null }
      emit('imported', { materials: [item], drafts: null })
      msg.value = `「${media.name}」已上传并解析，请在素材栏中点击「AI 提取」`
    } else {
      const media = await uploadMedia(props.dossierId, file)
      const item = { type: KIND_TO_TYPE[media.kind] || '其他', name: media.name, note: '', url: media.url, kind: media.kind, ext: media.ext, rawText: media.rawText || '', _index: media._index || null }
      emit('imported', { materials: [item], drafts: null })
      msg.value = `「${media.name}」已上传`
    }
  } catch (err) {
    msgErr.value = true
    msg.value = err.status === 413 ? (err.message || '文件过大') : (err.status === 422 ? '该文件无法解析，请确认格式' : (err.message || '上传失败'))
  } finally {
    busy.value = ''
  }
}
</script>

<style scoped>
.block-title { font-size: 1.15rem; color: var(--color-primary-dark); margin: 0 0 .4rem; }
.block-desc { margin: 0 0 .9rem; font-size: .88rem; color: var(--color-text-secondary); }
.up-panel {
  padding: 1.3rem 1.4rem; background: var(--color-card);
  border: 1px solid var(--color-border); border-radius: var(--radius); box-shadow: var(--shadow-card);
}

.type-list { display: flex; flex-direction: column; gap: .5rem; }
.type-row {
  position: relative; overflow: hidden; cursor: pointer;
  display: flex; align-items: center; gap: .8rem;
  padding: .7rem .9rem; background: var(--color-bg);
  border: 1px solid var(--color-border); border-radius: 12px;
  transition: all var(--transition);
}
.type-row:hover { border-color: var(--color-primary); transform: translateY(-1px); }
.type-row.busy { opacity: .6; pointer-events: none; }
.type-ic { font-size: 1.4rem; flex-shrink: 0; }
.type-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
.type-name { font-size: .92rem; font-weight: 600; color: var(--color-text); }
.type-formats { font-size: .76rem; color: var(--color-text-light); }
.type-limit { font-size: .76rem; color: var(--color-text-light); white-space: nowrap; }
.type-action { font-size: .82rem; font-weight: 600; color: var(--color-primary); white-space: nowrap; }
/* 透明文件输入铺满整行，但因 .type-row 有 position:relative，被约束在行内，不逃逸。 */
.file-input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }

.up-msg { margin: .9rem 0 0; font-size: .84rem; color: var(--color-primary); }
.up-msg.err { color: var(--color-highlight); }

/* 封面投稿 */
.cover-submit {
  margin-top: 1.2rem; padding-top: 1.2rem;
  border-top: 2px dashed var(--color-border);
}
.cover-submit-title { font-size: 1rem; color: var(--color-primary-dark); margin: 0 0 .3rem; }
.cover-submit-desc { font-size: .8rem; color: var(--color-text-secondary); margin: 0 0 .7rem; }
.cover-submit-row { display: flex; gap: .6rem; align-items: center; flex-wrap: wrap; }
.cover-select {
  padding: .45rem .7rem; border: 1px solid var(--color-border); border-radius: 8px;
  background: var(--color-bg); color: var(--color-text); font-family: inherit; font-size: .85rem;
  min-width: 140px;
}
.cover-file { font-size: .82rem; max-width: 200px; }
.cover-btn {
  padding: .45rem 1rem; border: 1px solid var(--color-primary); border-radius: 8px;
  background: var(--color-primary); color: #fff; cursor: pointer; font-family: inherit;
  font-size: .85rem; font-weight: 500; transition: all .15s;
}
.cover-btn:hover:not(:disabled) { filter: brightness(.92); }
.cover-btn:disabled { opacity: .4; cursor: not-allowed; }
</style>
