<template>
  <AuthGate>
    <section class="ed-page">
      <div class="ed-head">
        <div class="container ed-head-inner">
          <div>
            <p class="kicker">实践后 · 详情页编辑</p>
            <h1>{{ dossier?.title || '实践详情页' }}</h1>
          </div>
          <div class="ed-head-actions">
            <button type="button" class="btn ghost" @click="goBack">返回工作台</button>
            <button type="button" class="btn primary" :disabled="saving" @click="onSave">
              {{ saving ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="loading" class="container ed-state">正在加载…</div>
      <div v-else-if="loadErr" class="container ed-state">{{ loadErr }}</div>

      <div v-else class="container ed-grid">
        <!-- 左：编辑面板 -->
        <div class="ed-panel">
          <!-- 封面 -->
          <section class="ed-card">
            <h3 class="ed-card-title">封面</h3>
            <label class="ed-field"><span>大标题</span>
              <input v-model.trim="dp.cover.title" class="ed-input" :placeholder="dossier?.title" />
            </label>
            <label class="ed-field"><span>副标题</span>
              <input v-model.trim="dp.cover.subtitle" class="ed-input" placeholder="一句话概括这次实践" />
            </label>
            <label class="ed-field"><span>封面图 URL</span>
              <input v-model.trim="dp.cover.image" class="ed-input" placeholder="留空用默认底色" />
            </label>
          </section>

          <!-- AI 自然语言编辑区（层 3） -->
          <section class="ed-card">
            <h3 class="ed-card-title">🤖 AI 编辑助手</h3>
            <div class="ed-nl">
              <input
                v-model.trim="nlInput"
                class="ed-input"
                placeholder="例如：把人物故事放到数据看板前面 / 隐藏图片墙"
                @keydown.enter="onNlEdit"
              />
              <button type="button" class="btn primary sm" :disabled="nlBusy || !nlInput" @click="onNlEdit">
                {{ nlBusy ? '思考中…' : '生成' }}
              </button>
            </div>
            <p v-if="nlMsg" class="ed-nl-msg" :class="{ err: nlErr }">{{ nlMsg }}</p>
            <!-- 待确认操作 -->
            <div v-if="pendingOps.length" class="ed-ops">
              <div v-for="(e, i) in pendingOps" :key="i" class="ed-op">
                <span class="ed-op-desc">{{ e.desc }}</span>
                <span class="ed-op-btns">
                  <button type="button" class="op-yes" @click="confirmOp(i)">应用</button>
                  <button type="button" class="op-no" @click="discardOp(i)">忽略</button>
                </span>
              </div>
              <button v-if="pendingOps.length > 1" type="button" class="btn ghost sm" @click="confirmAllOps">全部应用</button>
            </div>
          </section>

          <!-- 块列表 -->
          <section class="ed-card">
            <h3 class="ed-card-title">板块（拖拽排序 · 开关显隐）</h3>
            <ul class="ed-blocks">
              <li
                v-for="(b, i) in dp.blocks"
                :key="b.type"
                class="ed-block"
                :class="{ off: !b.visible, drag: dragIndex === i }"
                draggable="true"
                @dragstart="onDragStart(i)"
                @dragover.prevent
                @drop="onDrop(i)"
                @dragend="dragIndex = -1"
              >
                <span class="ed-block-handle">⠿</span>
                <div class="ed-block-main">
                  <div class="ed-block-head">
                    <span class="ed-block-name">{{ BLOCK_LABELS[b.type] }}</span>
                    <label class="ed-switch">
                      <input type="checkbox" v-model="b.visible" />
                      <span>{{ b.visible ? '显示' : '隐藏' }}</span>
                    </label>
                  </div>

                  <!-- overview 文案 -->
                  <div v-if="b.type === 'overview'" class="ed-block-body">
                    <input v-model.trim="b.data.headline" class="ed-input sm" placeholder="标题句" />
                    <textarea v-model.trim="b.data.summary" class="ed-input sm" rows="3" placeholder="综述正文" />
                    <textarea v-model.trim="b.data.background" class="ed-input sm" rows="2" placeholder="背景（可选）" />
                  </div>

                  <!-- highlights 亮点 -->
                  <div v-else-if="b.type === 'highlights'" class="ed-block-body">
                    <div v-for="(it, hi) in b.data.items" :key="hi" class="ed-hl-row">
                      <input v-model.trim="it.text" class="ed-input sm" placeholder="一条亮点" />
                      <button type="button" class="ed-mini-del" @click="b.data.items.splice(hi, 1)">×</button>
                    </div>
                    <button type="button" class="ed-mini-add" @click="b.data.items.push({ text: '', metricRef: null })">+ 添加亮点</button>
                  </div>

                  <!-- 引用型块：勾选 collected 条目 -->
                  <div v-else-if="refField[b.type]" class="ed-block-body">
                    <p v-if="!bucketFor(b.type).length" class="ed-hint">采集阶段暂无{{ BLOCK_LABELS[b.type] }}数据。</p>
                    <label v-for="(item, idx) in bucketFor(b.type)" :key="idx" class="ed-check">
                      <input
                        type="checkbox"
                        :checked="b.data[refField[b.type]].includes(idx)"
                        @change="toggleRef(b, idx)"
                      />
                      <span>{{ itemLabel(b.type, item) }}</span>
                    </label>
                  </div>

                  <!-- builder 大屏 -->
                  <div v-else-if="b.type === 'builder'" class="ed-block-body">
                    <p v-if="!displayDocs.length" class="ed-hint">本队暂无成果大屏，可先到搭建台制作。</p>
                    <select v-else v-model="b.data.documentId" class="ed-input sm">
                      <option value="">不嵌入</option>
                      <option v-for="doc in displayDocs" :key="doc.id" :value="doc.id">{{ doc.name || '成果大屏' }}</option>
                    </select>
                  </div>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <!-- 右：实时预览 -->
        <div class="ed-preview">
          <p class="ed-preview-tag">实时预览</p>
          <PracticeDetailBody :detail-page="dp" :collected="collected" :meta="previewMeta" />
        </div>
      </div>

      <AppToast ref="toastRef" />
    </section>
  </AuthGate>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthGate from '../mine/AuthGate.vue'
import AppToast from '@/components/AppToast.vue'
import PracticeDetailBody from './PracticeDetailBody.vue'
import { getDossier, updateDossier, normalizeDetailPage } from '../mine/dossier.js'
import { apiLoadDocuments } from '@/modules/builder/builderApi.js'
import { apiEditDetail } from '../mine/postApi.js'
import { applyDetailOp, describeDetailOp } from './detailEdit.js'

const route = useRoute()
const router = useRouter()

const BLOCK_LABELS = {
  overview: '实践综述', dashboard: '数据看板', highlights: '成果亮点',
  people: '人物故事', gallery: '图片墙', timeline: '时间线/足迹', builder: '成果大屏',
}
// 引用型块 → 其 data 里的引用字段名 + collected 桶名
const refField = { dashboard: 'metricIds', people: 'personIds', gallery: 'materialIds', timeline: 'placeIds' }
const bucketName = { dashboard: 'metricValues', people: 'people', gallery: 'materials', timeline: 'places' }

const loading = ref(true)
const loadErr = ref('')
const saving = ref(false)
const dossier = ref(null)
const dp = reactive(normalizeDetailPage(null))
const collected = reactive({ metricValues: [], materials: [], people: [], places: [] })
const displayDocs = ref([])
const toastRef = ref(null)

const previewMeta = computed(() => ({
  kicker: '乡村实践 · 实践成果',
  fallbackTitle: dossier.value?.title || '',
  village: dossier.value?.village || dossier.value?.plan?.targetVillage || '',
  teamName: dossier.value?.teamName || '',
  canOpenBuilder: false,
}))

function bucketFor(type) { return collected[bucketName[type]] || [] }

function itemLabel(type, item) {
  if (type === 'dashboard') return `${item.name || '指标'}${item.after ? '：' + item.after + (item.unit || '') : ''}`
  if (type === 'people') return `${item.name || '（无名）'}${item.role ? '·' + item.role : ''}`
  if (type === 'gallery') return item.name || '图片'
  if (type === 'timeline') return `${item.name || '地点'}${item.date ? '·' + item.date : ''}`
  return ''
}

// 勾选/取消引用下标，保持升序
function toggleRef(block, idx) {
  const key = refField[block.type]
  const arr = block.data[key]
  const at = arr.indexOf(idx)
  if (at >= 0) arr.splice(at, 1)
  else { arr.push(idx); arr.sort((a, b) => a - b) }
}

// —— 拖拽排序 ——
const dragIndex = ref(-1)
function onDragStart(i) { dragIndex.value = i }
function onDrop(i) {
  const from = dragIndex.value
  if (from < 0 || from === i) return
  const [moved] = dp.blocks.splice(from, 1)
  dp.blocks.splice(i, 0, moved)
  dragIndex.value = -1
}

// —— AI 自然语言编辑（层 3）——
const nlInput = ref('')
const nlBusy = ref(false)
const nlMsg = ref('')
const nlErr = ref(false)
const pendingOps = ref([])

async function onNlEdit() {
  if (nlBusy.value || !nlInput.value) return
  nlBusy.value = true
  nlMsg.value = ''
  nlErr.value = false
  try {
    const r = await apiEditDetail({
      instruction: nlInput.value,
      blocks: dp.blocks.map((b) => ({ type: b.type, visible: b.visible })),
    })
    const ops = Array.isArray(r?.ops) ? r.ops : []
    if (!ops.length) {
      nlMsg.value = r?.source === 'error' ? 'AI 暂时不可用，可手动调整。' : '没理解到可执行的修改，换个说法试试。'
      nlErr.value = true
    } else {
      pendingOps.value = ops.map((op) => ({ op, desc: describeDetailOp(dp, op) }))
      nlInput.value = ''
    }
  } catch {
    nlMsg.value = '生成失败，请重试。'
    nlErr.value = true
  } finally {
    nlBusy.value = false
  }
}

function confirmOp(i) {
  const e = pendingOps.value[i]
  if (!e) return
  const ok = applyDetailOp(dp, e.op)
  if (ok) pendingOps.value.splice(i, 1)
}
function discardOp(i) { pendingOps.value.splice(i, 1) }
function confirmAllOps() {
  for (let i = pendingOps.value.length - 1; i >= 0; i--) confirmOp(i)
}

// —— 加载 / 保存 ——
async function load() {
  loading.value = true
  loadErr.value = ''
  try {
    const d = await getDossier(route.params.dossierId)
    if (!d) { loadErr.value = '档案不存在。'; return }
    dossier.value = d
    Object.assign(collected, {
      metricValues: d.collected?.metricValues || [],
      materials: d.collected?.materials || [],
      people: d.collected?.people || [],
      places: d.collected?.places || [],
    })
    Object.assign(dp, normalizeDetailPage(d.detailPage))
    // builder display 文档下拉
    try { displayDocs.value = await apiLoadDocuments(d.id, 'display') } catch { displayDocs.value = [] }
  } catch (e) {
    loadErr.value = e?.message || '加载失败。'
  } finally {
    loading.value = false
  }
}

async function onSave() {
  if (saving.value) return
  saving.value = true
  try {
    const payload = JSON.parse(JSON.stringify(dp))
    payload.source = 'manual'
    payload.updatedAt = new Date().toISOString()
    await updateDossier(route.params.dossierId, { detailPage: payload })
    Object.assign(dp, payload)
    toastRef.value?.show('已保存')
  } catch (e) {
    toastRef.value?.show(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

function goBack() {
  router.push(`/practice/mine/team/${route.params.teamId}?open=${route.params.dossierId}`)
}

onMounted(load)
</script>

<style scoped>
.ed-page { padding-bottom: 3rem; }
.container { max-width: 1200px; margin: 0 auto; padding: 0 clamp(1rem, 4vw, 2rem); }
.ed-head { background: var(--color-card); border-bottom: 1px solid var(--color-border); padding: 1.2rem 0; margin-bottom: 1.6rem; position: sticky; top: 0; z-index: 10; }
.ed-head-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.kicker { font-size: 12px; font-weight: 700; color: var(--color-highlight); letter-spacing: .08em; margin: 0 0 .3rem; }
.ed-head h1 { margin: 0; font-size: clamp(20px, 3vw, 26px); color: var(--color-primary-dark); }
.ed-head-actions { display: flex; gap: .6rem; }

.ed-state { padding: 4rem 1rem; text-align: center; color: var(--color-text-secondary); }

.ed-grid { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 1.6rem; align-items: start; }
@media (max-width: 900px) { .ed-grid { grid-template-columns: 1fr; } }

.ed-panel { display: flex; flex-direction: column; gap: 1.2rem; }
.ed-card { padding: 1.2rem 1.3rem; background: var(--color-card); border: 1px solid var(--color-border); border-radius: var(--radius); }
.ed-card-title { margin: 0 0 .9rem; font-size: .95rem; color: var(--color-primary-dark); }
.ed-field { display: flex; flex-direction: column; gap: .3rem; margin-bottom: .7rem; }
.ed-field span { font-size: .8rem; color: var(--color-text-secondary); }
.ed-input { padding: .55rem .7rem; font-size: .88rem; color: var(--color-text); background: var(--color-bg); border: 1px solid var(--color-border); border-radius: 8px; outline: none; resize: vertical; width: 100%; }
.ed-input:focus { border-color: var(--color-primary); }
.ed-input.sm { font-size: .84rem; margin-bottom: .4rem; }

.ed-nl { display: flex; gap: .5rem; }
.ed-nl .ed-input { flex: 1; }
.ed-nl-msg { margin: .5rem 0 0; font-size: .8rem; color: var(--color-text-secondary); }
.ed-nl-msg.err { color: var(--color-highlight); }
.ed-ops { margin-top: .8rem; display: flex; flex-direction: column; gap: .5rem; }
.ed-op { display: flex; align-items: center; justify-content: space-between; gap: .6rem; padding: .5rem .7rem; background: var(--color-accent); border-radius: 8px; }
.ed-op-desc { font-size: .82rem; color: var(--color-text); }
.ed-op-btns { display: flex; gap: .4rem; flex-shrink: 0; }
.op-yes, .op-no { border: none; cursor: pointer; font-size: .78rem; padding: .25rem .6rem; border-radius: 6px; }
.op-yes { background: var(--color-primary); color: #fff; }
.op-no { background: transparent; color: var(--color-text-light); }

.ed-blocks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .7rem; }
.ed-block { display: flex; gap: .6rem; padding: .8rem; background: var(--color-bg); border: 1px solid var(--color-border); border-radius: 10px; }
.ed-block.off { opacity: .6; }
.ed-block.drag { border-color: var(--color-primary); box-shadow: 0 0 0 2px var(--color-accent); }
.ed-block-handle { cursor: grab; color: var(--color-text-light); font-size: 1.1rem; user-select: none; }
.ed-block-main { flex: 1; min-width: 0; }
.ed-block-head { display: flex; align-items: center; justify-content: space-between; }
.ed-block-name { font-size: .88rem; font-weight: 600; color: var(--color-text); }
.ed-switch { display: inline-flex; align-items: center; gap: .3rem; font-size: .76rem; color: var(--color-text-secondary); cursor: pointer; }
.ed-block-body { margin-top: .7rem; }
.ed-check { display: flex; align-items: center; gap: .4rem; font-size: .82rem; color: var(--color-text-secondary); padding: .2rem 0; }
.ed-hint { margin: 0; font-size: .78rem; color: var(--color-text-light); }
.ed-hl-row { display: flex; gap: .4rem; align-items: center; }
.ed-hl-row .ed-input { flex: 1; }
.ed-mini-del { border: none; background: transparent; color: var(--color-text-light); cursor: pointer; font-size: 1.1rem; }
.ed-mini-add { border: 1px dashed var(--color-border); background: transparent; color: var(--color-primary); cursor: pointer; font-size: .8rem; padding: .35rem .7rem; border-radius: 6px; }

.ed-preview { position: sticky; top: 6rem; }
.ed-preview-tag { margin: 0 0 .8rem; font-size: .8rem; color: var(--color-text-light); }

.btn.primary { padding: .6rem 1.4rem; background: var(--color-primary); color: #fff; font-size: .88rem; }
.btn.primary:hover:not(:disabled) { background: var(--color-primary-dark); }
.btn.primary.sm { padding: .5rem 1rem; }
.btn.ghost { padding: .6rem 1.2rem; background: transparent; border: 1px solid var(--color-border); color: var(--color-text-secondary); font-size: .84rem; }
.btn.ghost.sm { padding: .4rem .9rem; align-self: flex-start; }
.btn:disabled { opacity: .6; cursor: not-allowed; }
</style>
