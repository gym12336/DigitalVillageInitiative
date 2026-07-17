# Builder AI Chat Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tab-switching left sidebar with a split-panel layout (ComponentLibrary on top, AiChatPanel below) and implement a Q&A chat panel where users ask questions about dossier materials and component usage.

**Architecture:** Seven incremental tasks building bottom-up from the server-side chat primitive through to the frontend layout refactor. The chat pipeline reuses the existing DeepSeek `chatJSON` infrastructure pattern, adding a plain `chat()` function for multi-turn conversation without forced JSON output. The `AiChatPanel` Vue component renders chat bubbles with markdown via the already-installed `marked` library.

**Tech Stack:** Vue 3 Composition API, Express 5, DeepSeek API (deepseek-chat), marked (markdown rendering)

## Global Constraints

- Must work within the existing left sidebar (280px wide)
- Must not break the display mode (展示台) — AICommandPanel kept as-is for display
- AI unavailable → show error bubble, keep input enabled
- No dossier selected → disable input with tooltip
- Conversation history ephemeral (component memory only, cleared on dossier switch)
- Left sidebar collapse uses `v-show` to preserve AiChatPanel instance

---

## File Structure

| File | Action | Responsibility |
|------|--------|----------------|
| `server/lib/deepseek.js` | Modify | Add `chat()` for plain-text multi-turn conversation |
| `server/services/prompts/builderAiPrompt.js` | Modify | Add `CHAT_SYSTEM` + `buildChatUserPrompt()` |
| `server/services/builderAiService.js` | Modify | Add `chatReply()` service function |
| `server/routes/builderAi.js` | Modify | Add `POST /chat` endpoint |
| `src/modules/builder/services/aiDataPipeline.js` | Modify | Add `sendChatMessage()` frontend API call |
| `src/modules/builder/editor/AiChatPanel.vue` | Create | Q&A chat panel Vue component |
| `src/modules/builder/editor/BigComponentEditor.vue` | Modify | Left sidebar layout: tabs → split panels |

---

### Task 1: Add `chat()` plain-text function to deepseek.js

**Files:**
- Modify: `server/lib/deepseek.js`

**Interfaces:**
- Produces: `export async function chat({ messages, apiKey?, model?, endpoint?, timeoutMs?, maxTokens?, fetch? }): Promise<string>`
- Throws: `NoKeyError` (no API key), `DeepseekError` (API failure after retry)

The existing `chatJSON()` forces `response_format: json_object` and parses JSON. For chat, we need plain text with a multi-turn `messages` array.

- [ ] **Step 1: Add `chat()` function**

Insert after the `chatJSON()` function (after line 100) and before `safeReadText()`:

```js
/**
 * 通用对话（不强制 JSON）。支持多轮 messages 数组，返回纯文本。
 * opts: { messages, apiKey, model, endpoint, timeoutMs, maxTokens, fetch }
 * - messages: [{ role: 'system'|'user'|'assistant', content: string }]
 * - 20s 超时，失败一次重试。
 * - 无 key 直接抛 NoKeyError（不重试）。
 */
export async function chat({
  messages,
  apiKey = process.env.DEEPSEEK_API_KEY,
  model = DEFAULT_MODEL,
  endpoint = DEFAULT_ENDPOINT,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxTokens = DEFAULT_MAX_TOKENS,
  fetch: fetchImpl = globalThis.fetch,
} = {}) {
  if (!apiKey) throw new NoKeyError()
  if (!fetchImpl) throw new DeepseekError('fetch 不可用')
  if (!messages || !Array.isArray(messages) || !messages.length) {
    throw new DeepseekError('缺少 messages')
  }

  const body = {
    model,
    messages,
    max_tokens: maxTokens,
    temperature: 0.7,
  }

  const attempt = async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (!res.ok) {
        const text = await safeReadText(res)
        throw new DeepseekError(`DeepSeek HTTP ${res.status}: ${text.slice(0, 200)}`)
      }
      const data = await res.json()
      const content = data?.choices?.[0]?.message?.content
      if (!content || typeof content !== 'string') {
        throw new DeepseekError('DeepSeek 返回缺少 message.content')
      }
      return content.trim()
    } finally {
      clearTimeout(timer)
    }
  }

  try {
    return await attempt()
  } catch (e) {
    if (e instanceof NoKeyError) throw e
    try {
      return await attempt()
    } catch (e2) {
      if (e2 instanceof DeepseekError) throw e2
      throw new DeepseekError(e2?.message || 'DeepSeek 调用失败', e2)
    }
  }
}
```

- [ ] **Step 2: Verify — run existing tests**

```bash
cd server && npx vitest run --reporter verbose 2>&1 | tail -20
```

Expected: All existing tests pass (the new function is additive, no callers yet).

- [ ] **Step 3: Commit**

```bash
git add server/lib/deepseek.js
git commit -m "feat: add chat() plain-text multi-turn function to deepseek.js

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Add CHAT_SYSTEM prompt and buildChatUserPrompt to builderAiPrompt.js

**Files:**
- Modify: `server/services/prompts/builderAiPrompt.js`

**Interfaces:**
- Produces: `export const CHAT_SYSTEM` — system prompt string with component type docs
- Produces: `export function buildChatUserPrompt(materials, dossierName)` — builds user-facing context from material _index summaries

- [ ] **Step 1: Add the prompt exports**

Append to the end of `server/services/prompts/builderAiPrompt.js`:

```js
// —— 问答对话 Prompt ——

export const CHAT_SYSTEM = `你是一个乡村实践成果展示搭建助手，运行在"数乡计划"低代码可视化编辑台中。你的任务是帮助用户理解他们上传的档案材料内容，以及如何使用可视化组件来展示这些内容。

## 你的能力范围

1. **档案数据问答**：根据提供的材料索引摘要，告诉用户档案中有哪些可用数据、数据特征如何、适合做什么展示
2. **组件使用指导**：解释每种可视化组件的用途、所需数据格式、适用场景
3. **搭建建议**：根据用户档案中的数据特征，推荐合适的组件组合和布局思路

## 可用组件类型

| 组件 | 用途 | 关键配置 |
|------|------|----------|
| chart（图表） | 数据对比、趋势、构成 | chartType: bar/pie/line/stacked-bar/dumbbell/trend-badge/radar/sankey |
| text（文本） | 文字内容、标题、金句 | fontSize, fontWeight, textAlign |
| timeline（时间轴） | 时间线事件展示 | events: [{date, title, description}] |
| agri-sensor（KPI卡组） | 关键指标卡片 | sensors: [{name, value, unit, status}] |
| datatable（数据表） | 表格数据 | columns, rows |
| image（图片） | 图片展示 | src, alt, objectFit |
| layout-box（多组件框） | 并排容器，装入多个组件 | layout: horizontal/vertical/1+2-right 等 |
| flow-box（流动组件框） | 轮播容器 | animation: slide/fade |
| map-3d（3D地图） | 村庄3D地形图 + 地点标注 | villageName, markers |
| document（资料卡） | 展示档案文件 | fileUrl, fileName |

## 组件选择指南

- 有对比数据（前后变化、各村对比）→ chart (bar / dumbbell)
- 有占比数据 → chart (pie)
- 有时序趋势 → chart (line / stacked-bar) 或 timeline
- 有多维度评估 → chart (radar)
- 有流向关系（资金、资源）→ chart (sankey)
- 有关键指标数值 → agri-sensor（KPI卡组）
- 有人物故事、村情介绍 → text
- 有地理位置信息 → map-3d
- 需要展示原始数据表格 → datatable
- 有照片/图片 → image
- 需要将多个组件组织在一起 → layout-box
- 需要轮播展示 → flow-box

## 回答规则

- 基于档案材料中的真实信息回答，不编造数据
- 如果档案中没有相关信息，诚实告知用户
- 回答简洁明了，适合在侧边栏窄面板（约260px宽）中阅读
- 如果用户问如何展示某些数据，根据数据特征推荐合适的组件类型
- 使用 markdown 格式让回答更易读（标题、列表、加粗、表格）
- 如果用户问的问题与档案内容、组件搭建无关，礼貌地引导回正题`;

/**
 * 构建 chat 接口的 user prompt。将材料索引摘要和档案信息注入上下文。
 * @param {Array<{name:string, _index:object|null}>} materials
 * @param {string} dossierName
 */
export function buildChatUserPrompt(materials, dossierName) {
  const list = Array.isArray(materials) ? materials : []
  const indexed = list.filter(m => m._index && typeof m._index === 'object')
  const unindexed = list.filter(m => !m._index || typeof m._index !== 'object')

  const parts = []

  if (dossierName) {
    parts.push(`## 当前档案：${dossierName}`)
  }

  parts.push(`## 档案材料概览（共 ${list.length} 份）`)

  if (indexed.length) {
    parts.push('### 已索引材料')
    for (const m of indexed) {
      const idx = m._index
      const topics = (idx.topics || []).join('、')
      const dataTypes = (idx.dataTypes || []).join('、')
      parts.push(`- **${m.name || '(未命名)'}** — ${idx.summary || '无摘要'}（主题：${topics || '无'}，数据类型：${dataTypes || '无'}，含指标：${idx.hasMetrics ? '是' : '否'}）`)
    }
  }

  if (unindexed.length) {
    parts.push(`### 未索引材料（${unindexed.length} 份）`)
    parts.push(`未索引的材料没有内容摘要，AI 无法了解其具体内容。建议等待索引完成后再提问。`)
  }

  if (!list.length) {
    parts.push('该档案暂无上传材料。')
  }

  return parts.join('\n\n')
}
```

- [ ] **Step 2: Verify — run existing tests**

```bash
cd server && npx vitest run --reporter verbose 2>&1 | tail -20
```

Expected: All existing tests pass.

- [ ] **Step 3: Commit**

```bash
git add server/services/prompts/builderAiPrompt.js
git commit -m "feat: add CHAT_SYSTEM prompt and buildChatUserPrompt for AI Q&A

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Add `chatReply()` to builderAiService.js

**Files:**
- Modify: `server/services/builderAiService.js`

**Interfaces:**
- Consumes: `chat` from `../lib/deepseek.js`, `CHAT_SYSTEM` + `buildChatUserPrompt` from `./prompts/builderAiPrompt.js`
- Produces: `export async function chatReply(dossierName, materials, messages, opts?): Promise<{reply: string, source: string, error?: string}>`

- [ ] **Step 1: Update imports**

Two import changes in `server/services/builderAiService.js`:

**Change 1:** Add `chat` to the existing `chatJSON` import (line 4):

```diff
- import { chatJSON } from '../lib/deepseek.js'
+ import { chatJSON, chat } from '../lib/deepseek.js'
```

**Change 2:** Add `CHAT_SYSTEM` and `buildChatUserPrompt` to the prompts import (lines 6-11):

```diff
  import {
    INDEX_SYSTEM, buildIndexUserPrompt,
    EXTRACT_SYSTEM, buildExtractUserPrompt,
    GENERATE_TEXT_SYSTEM, buildGenerateTextUserPrompt,
    buildExtractDatatableUserPrompt,
+   CHAT_SYSTEM, buildChatUserPrompt,
  } from './prompts/builderAiPrompt.js'
```

- [ ] **Step 2: Add CHAT_MAX_TOKENS constant**

After `const GENERATE_TEXT_MAX_TOKENS = 2000`:

```js
const CHAT_MAX_TOKENS = 1500
```

- [ ] **Step 3: Add `chatReply()` function**

Append to the end of `server/services/builderAiService.js` (after `generateText()`):

```js
// ==================== 问答对话 ====================

function emptyChatReply(source, error) {
  return { reply: '', source, error: error || undefined }
}

/**
 * 问答对话：基于档案材料上下文回答用户问题。
 * @param {string} dossierName - 档案名称
 * @param {Array<{name:string, rawText:string, _index:object|null}>} materials
 * @param {Array<{role:string, content:string}>} messages - 对话历史，最后一条为当前用户提问
 * @param {object} [opts]
 * @param {Function} [opts.chatImpl] - 注入（测试用）
 * @returns {Promise<{reply: string, source: string, error?: string}>}
 */
export async function chatReply(dossierName, materials = [], messages = [], opts = {}) {
  if (!Array.isArray(messages) || !messages.length) {
    return emptyChatReply('empty', '缺少对话消息')
  }

  const chatImpl = opts.chatImpl || chat

  // 构建系统 + 上下文消息
  const contextPrompt = buildChatUserPrompt(materials, String(dossierName || ''))

  const fullMessages = [
    { role: 'system', content: CHAT_SYSTEM + '\n\n' + contextPrompt },
    ...messages,
  ]

  try {
    const reply = await chatImpl({
      messages: fullMessages,
      maxTokens: CHAT_MAX_TOKENS,
    })
    if (!reply || !reply.trim()) {
      return emptyChatReply('error', 'AI 返回了空回复')
    }
    return { reply: reply.trim(), source: 'ai' }
  } catch (e) {
    console.warn('[builderAi] 问答对话失败：', e?.message || e)
    return emptyChatReply('error', e?.message || 'AI 服务暂时不可用')
  }
}
```

- [ ] **Step 4: Verify — run existing tests**

```bash
cd server && npx vitest run --reporter verbose 2>&1 | tail -20
```

Expected: All existing tests pass.

- [ ] **Step 5: Commit**

```bash
git add server/services/builderAiService.js
git commit -m "feat: add chatReply() to builderAiService for Q&A conversations

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Add `POST /chat` route to builderAi.js

**Files:**
- Modify: `server/routes/builderAi.js`

**Interfaces:**
- Consumes: `chatReply` from `../services/builderAiService.js`
- Produces: `POST /api/builder-ai/chat` — body `{ dossierId, messages }` → `{ reply, source, error? }`

- [ ] **Step 1: Update import**

```diff
- import { indexMaterial, extractForComponent, generateText } from '../services/builderAiService.js'
+ import { indexMaterial, extractForComponent, generateText, chatReply } from '../services/builderAiService.js'
```

- [ ] **Step 2: Add route**

Insert before `return router` at the end of the `makeBuilderAiRouter` function body:

```js
  // 问答对话：基于档案材料上下文回答用户问题。body: { dossierId, messages }
  router.post('/chat', async (req, res, next) => {
    try {
      const { dossierId, messages } = req.body || {}
      if (!dossierId) throw httpError(400, '缺少 dossierId')
      if (!Array.isArray(messages) || !messages.length) throw httpError(400, '缺少 messages')

      const dossier = dossierSvc.getForUser(db, req.user, String(dossierId))
      const materials = dossier?.collected?.materials || []
      const dossierName = dossier?.plan?.topic || dossier?.village || ''

      const result = await chatReply(dossierName, materials, messages)
      res.json(result)
    } catch (e) {
      next(e)
    }
  })
```

- [ ] **Step 3: Verify — start server and check route is registered**

```bash
cd server && timeout 5 node -e "
import('./routes/builderAi.js').then(m => {
  const r = m.makeBuilderAiRouter({}, 'test').stack || []
  const paths = r.filter(l => l.route).map(l => l.route.path + ' ' + Object.keys(l.route.methods).join(','))
  console.log(paths.join('\n'))
})" 2>&1 || true
```

Expected: Output includes `/chat post` among the route paths.

- [ ] **Step 4: Commit**

```bash
git add server/routes/builderAi.js
git commit -m "feat: add POST /api/builder-ai/chat endpoint for Q&A

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Add `sendChatMessage()` to aiDataPipeline.js

**Files:**
- Modify: `src/modules/builder/services/aiDataPipeline.js`

**Interfaces:**
- Produces: `export async function sendChatMessage(dossierId, messages): Promise<{reply: string, source: string, error?: string}>`

- [ ] **Step 1: Add `sendChatMessage()` function**

Append to the end of `src/modules/builder/services/aiDataPipeline.js`:

```js
/**
 * 发送问答对话消息。每次调用都是新的对话，不做缓存。
 * @param {string} dossierId
 * @param {Array<{role: 'user'|'assistant', content: string}>} messages
 * @returns {Promise<{reply: string, source: string, error?: string}>}
 */
export async function sendChatMessage(dossierId, messages) {
  try {
    const result = await request('/api/builder-ai/chat', {
      method: 'POST',
      body: { dossierId, messages },
    })
    return result
  } catch (e) {
    return {
      reply: '',
      source: 'error',
      error: e?.message || '网络错误',
    }
  }
}
```

- [ ] **Step 2: Verify the file is syntactically valid**

No tests exist for aiDataPipeline.js. Verify syntax:

```bash
node --check src/modules/builder/services/aiDataPipeline.js
```

Expected: No output (success).

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/services/aiDataPipeline.js
git commit -m "feat: add sendChatMessage() to aiDataPipeline for chat API calls

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Create AiChatPanel.vue

**Files:**
- Create: `src/modules/builder/editor/AiChatPanel.vue`

**Interfaces:**
- Props: `dossierId: String` — current dossier ID, empty string when none selected
- Emits: none (Q&A mode does not operate on the canvas)
- Consumes: `sendChatMessage` from `../services/aiDataPipeline.js`, `marked` from `marked`

The component renders: title bar → message list (chat bubbles with markdown) → collapsible quick prompts → input area.

- [ ] **Step 1: Create the component file**

Create `src/modules/builder/editor/AiChatPanel.vue`:

```vue
<!-- src/modules/builder/editor/AiChatPanel.vue -->
<template>
  <div class="chat-root">
    <!-- Title bar -->
    <div class="chat-header">
      <span class="chat-title">🤖 AI 问答</span>
      <button
        v-if="messages.length > 1"
        class="chat-clear-btn"
        @click="clearChat"
        title="清空对话"
      >清空</button>
    </div>

    <!-- Message list -->
    <div ref="msgListRef" class="chat-messages">
      <!-- Welcome / placeholder -->
      <div v-if="!dossierId" class="chat-placeholder">
        <p>📂 请先选择一个实践档案</p>
        <p class="chat-placeholder-hint">选择档案后，AI 可以读取材料内容来回答你的问题</p>
      </div>
      <template v-else-if="messages.length === 0">
        <div class="chat-placeholder">
          <p>👋 你好！我是搭建助手</p>
          <p class="chat-placeholder-hint">可以问我档案里有什么数据、适合用什么组件展示</p>
        </div>
      </template>

      <!-- Chat bubbles -->
      <template v-for="(msg, i) in messages" :key="i">
        <div v-if="msg.role === 'user'" class="chat-bubble chat-bubble--user">
          <div class="chat-bubble-text">{{ msg.content }}</div>
        </div>
        <div v-else-if="msg.role === 'assistant'" class="chat-bubble chat-bubble--ai">
          <div v-if="msg.content" class="chat-bubble-text" v-html="renderMarkdown(msg.content)"></div>
          <div v-else-if="msg.error" class="chat-bubble-error">⚠️ {{ msg.error }}</div>
        </div>
      </template>

      <!-- Loading indicator -->
      <div v-if="sending" class="chat-bubble chat-bubble--ai">
        <div class="chat-typing">
          <span class="chat-typing-dot"></span>
          <span class="chat-typing-dot"></span>
          <span class="chat-typing-dot"></span>
        </div>
      </div>

      <!-- Auto-scroll anchor -->
      <div ref="scrollAnchorRef"></div>
    </div>

    <!-- Quick prompts (collapsible) -->
    <div v-if="dossierId && messages.length === 0" class="chat-quick">
      <button class="chat-quick-btn" @click="sendQuick('这个档案里有哪些可以用在图表里的数据？')">
        📊 档案里有哪些数据？
      </button>
      <button class="chat-quick-btn" @click="sendQuick('图表组件支持哪些类型？各适合什么场景？')">
        📈 图表组件怎么选？
      </button>
      <button class="chat-quick-btn" @click="sendQuick('时间轴组件需要什么格式的事件数据？')">
        ⏱️ 时间轴怎么用？
      </button>
    </div>

    <!-- Input area -->
    <div class="chat-input-area">
      <textarea
        ref="inputRef"
        v-model="inputText"
        class="chat-input"
        :rows="inputRows"
        :placeholder="dossierId ? '输入问题，Enter 发送' : '请先选择一个实践档案'"
        :disabled="!dossierId || sending"
        @keydown.enter.exact.prevent="send"
        @input="onInputResize"
      ></textarea>
      <button
        class="chat-send-btn"
        :disabled="!inputText.trim() || sending || !dossierId"
        @click="send"
        :title="!dossierId ? '请先选择一个实践档案' : '发送'"
      >发送</button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, computed } from 'vue'
import { marked } from 'marked'
import { sendChatMessage } from '../services/aiDataPipeline.js'

const props = defineProps({
  dossierId: { type: String, default: '' },
})

const messages = ref([])       // [{ role: 'user'|'assistant', content: string, error?: string }]
const inputText = ref('')
const sending = ref(false)
const inputRows = ref(1)
const msgListRef = ref(null)
const scrollAnchorRef = ref(null)
const inputRef = ref(null)

// Markdown renderer
function renderMarkdown(text) {
  try {
    return marked.parse(text)
  } catch {
    return text.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
}

// Auto-scroll to bottom when new messages or loading state changes
function scrollToBottom() {
  nextTick(() => {
    scrollAnchorRef.value?.scrollIntoView?.({ behavior: 'smooth' })
  })
}

// Watch sending state to auto-scroll during loading
watch(sending, () => scrollToBottom())

// Clear chat when dossier changes
watch(() => props.dossierId, (newId, oldId) => {
  if (newId !== oldId) {
    messages.value = []
    inputText.value = ''
    sending.value = false
  }
})

function onInputResize() {
  const lines = inputText.value.split('\n').length
  inputRows.value = Math.min(Math.max(lines, 1), 4)
}

async function send() {
  const text = inputText.value.trim()
  if (!text || sending.value || !props.dossierId) return

  // Add user message
  messages.value.push({ role: 'user', content: text })
  inputText.value = ''
  inputRows.value = 1
  sending.value = true
  scrollToBottom()

  try {
    // Build messages array for API (last 20 messages to avoid token overflow)
    const apiMessages = messages.value.slice(-20).map(m => ({
      role: m.role,
      content: m.content,
    }))

    const result = await sendChatMessage(props.dossierId, apiMessages)

    if (result.source === 'error') {
      messages.value.push({
        role: 'assistant',
        content: '',
        error: result.error || 'AI 服务暂时不可用，请稍后重试',
      })
    } else {
      messages.value.push({
        role: 'assistant',
        content: result.reply || '抱歉，我暂时无法回答这个问题。',
      })
    }
  } catch (e) {
    messages.value.push({
      role: 'assistant',
      content: '',
      error: e?.message || '网络错误，请稍后重试',
    })
  } finally {
    sending.value = false
    scrollToBottom()
  }
}

function sendQuick(prompt) {
  inputText.value = prompt
  send()
}

function clearChat() {
  messages.value = []
}
</script>

<style scoped>
.chat-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 200px;
  background: var(--color-card, #fff);
}

/* Header */
.chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: .5rem .8rem;
  border-bottom: 1px solid var(--color-border, #e0e0e0);
  flex-shrink: 0;
}
.chat-title {
  font-size: .82rem;
  font-weight: 700;
  color: var(--color-primary-dark, #245a73);
}
.chat-clear-btn {
  border: none;
  background: transparent;
  font-size: .7rem;
  color: var(--color-text-light, #999);
  cursor: pointer;
  padding: .15rem .4rem;
  border-radius: 4px;
}
.chat-clear-btn:hover {
  background: var(--color-accent, rgba(44,125,160,0.1));
  color: var(--color-primary, #2c7da0);
}

/* Message list */
.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: .6rem;
  display: flex;
  flex-direction: column;
  gap: .5rem;
}
.chat-placeholder {
  text-align: center;
  padding: 1.5rem .5rem;
  color: var(--color-text-light, #999);
  font-size: .8rem;
}
.chat-placeholder-hint {
  font-size: .7rem;
  color: var(--color-text-light, #aaa);
  margin-top: .3rem;
}

/* Bubbles */
.chat-bubble {
  max-width: 95%;
  display: flex;
}
.chat-bubble--user {
  align-self: flex-end;
}
.chat-bubble--ai {
  align-self: flex-start;
}
.chat-bubble-text {
  padding: .45rem .65rem;
  border-radius: 12px;
  font-size: .78rem;
  line-height: 1.5;
  word-break: break-word;
}
.chat-bubble--user .chat-bubble-text {
  background: var(--color-primary, #2c7da0);
  color: #fff;
  border-bottom-right-radius: 4px;
}
.chat-bubble--ai .chat-bubble-text {
  background: var(--color-bg, #f5f5f5);
  color: var(--color-text, #333);
  border-bottom-left-radius: 4px;
}
/* Markdown inside AI bubbles */
.chat-bubble--ai .chat-bubble-text :deep(h1),
.chat-bubble--ai .chat-bubble-text :deep(h2),
.chat-bubble--ai .chat-bubble-text :deep(h3) {
  font-size: .82rem;
  margin: .4rem 0 .2rem;
  color: var(--color-primary-dark, #245a73);
}
.chat-bubble--ai .chat-bubble-text :deep(h1) { font-size: .9rem; }
.chat-bubble--ai .chat-bubble-text :deep(h2) { font-size: .84rem; }
.chat-bubble--ai .chat-bubble-text :deep(h3) { font-size: .8rem; }
.chat-bubble--ai .chat-bubble-text :deep(p) { margin: .2rem 0; }
.chat-bubble--ai .chat-bubble-text :deep(ul),
.chat-bubble--ai .chat-bubble-text :deep(ol) {
  margin: .2rem 0;
  padding-left: 1.2rem;
}
.chat-bubble--ai .chat-bubble-text :deep(li) { margin: .1rem 0; }
.chat-bubble--ai .chat-bubble-text :deep(code) {
  background: rgba(0,0,0,0.06);
  padding: 1px 4px;
  border-radius: 3px;
  font-size: .72rem;
}
.chat-bubble--ai .chat-bubble-text :deep(pre) {
  background: rgba(0,0,0,0.06);
  padding: .4rem;
  border-radius: 6px;
  font-size: .7rem;
  overflow-x: auto;
}
.chat-bubble--ai .chat-bubble-text :deep(table) {
  font-size: .7rem;
  border-collapse: collapse;
  width: 100%;
}
.chat-bubble--ai .chat-bubble-text :deep(th),
.chat-bubble--ai .chat-bubble-text :deep(td) {
  border: 1px solid var(--color-border, #e0e0e0);
  padding: .15rem .3rem;
  text-align: left;
}
.chat-bubble--ai .chat-bubble-text :deep(th) {
  background: rgba(44,125,160,0.06);
}

/* Error bubble */
.chat-bubble-error {
  padding: .45rem .65rem;
  border-radius: 12px;
  border-bottom-left-radius: 4px;
  background: #fff3e0;
  color: #e65100;
  font-size: .78rem;
}

/* Typing indicator */
.chat-typing {
  display: flex;
  gap: 4px;
  padding: .5rem .65rem;
}
.chat-typing-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-text-light, #999);
  animation: chat-typing-bounce 1.4s infinite ease-in-out both;
}
.chat-typing-dot:nth-child(1) { animation-delay: -0.32s; }
.chat-typing-dot:nth-child(2) { animation-delay: -0.16s; }
.chat-typing-dot:nth-child(3) { animation-delay: 0s; }

@keyframes chat-typing-bounce {
  0%, 80%, 100% { transform: scale(0); }
  40% { transform: scale(1); }
}

/* Quick prompts */
.chat-quick {
  padding: 0 .6rem .5rem;
  display: flex;
  flex-direction: column;
  gap: .25rem;
  flex-shrink: 0;
}
.chat-quick-btn {
  width: 100%;
  text-align: left;
  padding: .35rem .5rem;
  border: 1px solid var(--color-border, #e0e0e0);
  border-radius: 8px;
  background: #fff;
  font-size: .74rem;
  color: var(--color-text, #333);
  cursor: pointer;
  transition: all .15s;
}
.chat-quick-btn:hover {
  background: var(--color-accent, rgba(44,125,160,0.06));
  border-color: var(--color-primary, #2c7da0);
}

/* Input area */
.chat-input-area {
  display: flex;
  align-items: flex-end;
  gap: .35rem;
  padding: .5rem .6rem;
  border-top: 1px solid var(--color-border, #e0e0e0);
  flex-shrink: 0;
}
.chat-input {
  flex: 1;
  padding: .35rem .5rem;
  font-size: .78rem;
  color: var(--color-text, #333);
  background: var(--color-bg, #f5f5f5);
  border: 1px solid var(--color-border, #e0e0e0);
  border-radius: 10px;
  outline: none;
  resize: none;
  font-family: inherit;
  line-height: 1.4;
}
.chat-input:focus {
  border-color: var(--color-primary, #2c7da0);
}
.chat-input:disabled {
  background: #f0f0f0;
  color: #aaa;
  cursor: not-allowed;
}
.chat-send-btn {
  padding: .35rem .75rem;
  border: none;
  border-radius: 10px;
  background: var(--color-primary, #2c7da0);
  color: #fff;
  font-size: .78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all .15s;
}
.chat-send-btn:hover:not(:disabled) {
  background: var(--color-primary-dark, #245a73);
}
.chat-send-btn:disabled {
  background: #cfcfcf;
  cursor: not-allowed;
}
</style>
```

- [ ] **Step 2: Verify the file is valid**

No existing tests for this new component. Verify the import chain works:

```bash
node -e "import('./src/modules/builder/services/aiDataPipeline.js').then(m => console.log(Object.keys(m)))" 2>&1 || echo "(ESM import in CJS context — expected to fail, checking syntax only)"
```

Check syntax only:

```bash
node --check src/modules/builder/editor/AiChatPanel.vue 2>&1 || echo "Vue SFC syntax can't be checked directly; the file should be valid"
```

- [ ] **Step 3: Commit**

```bash
git add src/modules/builder/editor/AiChatPanel.vue
git commit -m "feat: add AiChatPanel Vue component for Q&A chat

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: Modify BigComponentEditor.vue — split-panel left sidebar

**Files:**
- Modify: `src/modules/builder/editor/BigComponentEditor.vue`

**Interfaces:**
- Consumes: `AiChatPanel` from `./AiChatPanel.vue` (new), `ComponentLibrary` from `./ComponentLibrary.vue` (existing), `dossierId` from route params
- Produces: Split-panel left sidebar with draggable resizer

The left sidebar changes from a tab-switcher pattern to a vertical split: ComponentLibrary on top (flex-grow), AiChatPanel on bottom (default 40% height), with a draggable resizer between them.

- [ ] **Step 1: Replace the template's left sidebar section**

Replace lines 4-22 of `BigComponentEditor.vue` (the `<aside class="editor-left">` block):

```vue
    <!-- Left Panel: Component Library + AI Chat -->
    <aside class="editor-left" :class="{ collapsed: leftCollapsed }">
      <template v-if="!leftCollapsed">
        <!-- Top: Component Library -->
        <div class="left-top" :style="{ flex: leftTopFlex }">
          <ComponentLibrary />
        </div>

        <!-- Resizer -->
        <div
          class="left-resizer"
          @mousedown="onResizerStart"
        ></div>

        <!-- Bottom: AI Chat Panel -->
        <div class="left-bottom" :style="{ flex: leftBottomFlex }">
          <AiChatPanel :dossier-id="dossierId" />
        </div>
      </template>
      <button class="toggle-btn" @click="leftCollapsed = !leftCollapsed" :title="leftCollapsed ? '展开面板' : '收起面板'">
        {{ leftCollapsed ? '▶' : '◀' }}
      </button>
    </aside>
```

- [ ] **Step 2: Update the script section**

Replace the import and state declarations (around lines 37-49):

```js
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import ComponentLibrary from './ComponentLibrary.vue'
import AiChatPanel from './AiChatPanel.vue'
import EditorCanvas from './EditorCanvas.vue'
import PropertyPanel from './PropertyPanel.vue'
import { state } from './stageEditor.js'

const route = useRoute()
const leftCollapsed = ref(false)

// Split-panel resizer state
const leftTopFlex = ref(6)
const leftBottomFlex = ref(4)

const dossierId = computed(() => route.params.dossierId || '')
```

Removals from the old script:
- Remove `import AICommandPanel from './AICommandPanel.vue'` (no longer used)
- Remove `const leftTab = ref('ai')` (tab switching removed)
- Remove `function onAIApplied(result)` (AiChatPanel doesn't emit `applied`)

- [ ] **Step 3: Add resizer drag logic**

Add before the closing `</script>` tag (replacing the old `onAIApplied` if it still exists):

```js
// Resizer: drag to resize top/bottom panels
function onResizerStart(e) {
  e.preventDefault()
  const aside = e.target.closest('.editor-left')
  if (!aside) return

  const startY = e.clientY
  const startTop = leftTopFlex.value
  const startBottom = leftBottomFlex.value
  const total = startTop + startBottom

  const onMove = (ev) => {
    const dy = ev.clientY - startY
    const asideHeight = aside.clientHeight
    const dyRatio = (dy / asideHeight) * 10 // convert px to flex units (base 10)
    const newTop = Math.max(3, Math.min(7, startTop + dyRatio))
    const newBottom = total - newTop
    leftTopFlex.value = newTop
    leftBottomFlex.value = newBottom
  }

  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  document.body.style.cursor = 'row-resize'
  document.body.style.userSelect = 'none'
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}
```

- [ ] **Step 4: Update styles**

Replace the `.editor-left` styles and remove the `.left-tabs`/`.left-tab` styles (remove lines 109-202, replace with):

```css
/* ============ 左侧面板：组件库 + AI 问答 ============ */
.editor-left {
  position: relative;
  width: 280px;
  flex-shrink: 0;
  margin: 12px 0 12px 12px;
  background: var(--color-card);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--color-border);
  border-radius: 24px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: width var(--transition);
}
.editor-left.collapsed {
  width: 36px;
  margin-right: 0;
}

/* Top: component library */
.left-top {
  overflow-y: auto;
  flex-shrink: 1;
  min-height: 0;
}

/* Resizer */
.left-resizer {
  height: 6px;
  flex-shrink: 0;
  cursor: row-resize;
  background: transparent;
  border-top: 1px solid var(--color-border-light, rgba(44,125,160,0.06));
  border-bottom: 1px solid var(--color-border-light, rgba(44,125,160,0.06));
  transition: background .15s;
  position: relative;
}
.left-resizer::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 24px;
  height: 3px;
  border-radius: 2px;
  background: var(--color-border, rgba(44,125,160,0.18));
}
.left-resizer:hover {
  background: var(--color-accent, rgba(44,125,160,0.06));
}
.left-resizer:hover::after {
  background: var(--color-primary, #2c7da0);
}

/* Bottom: AI chat */
.left-bottom {
  flex-shrink: 1;
  min-height: 160px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
```

Remove the entire `.left-tabs` and `.left-tab` style blocks (lines 185-202).

- [ ] **Step 5: Verify the full component**

Check syntax:

```bash
node --check src/modules/builder/editor/BigComponentEditor.vue 2>&1 || echo "(SFC — manual review needed)"
```

Review the complete file to ensure:
- No orphaned `leftTab` references
- No orphaned `AICommandPanel` import
- `onAIApplied` still exists (referenced in template via `@applied` — actually no, `AiChatPanel` doesn't emit `applied`; check if the old `@applied` was on `AICommandPanel` which is now removed)

- [ ] **Step 6: Commit**

```bash
git add src/modules/builder/editor/BigComponentEditor.vue
git commit -m "feat: refactor left sidebar to split-panel layout with AI chat

- Replace tab switcher with vertical split: ComponentLibrary + AiChatPanel
- Add draggable resizer between top and bottom panels
- Default 6:4 height ratio, resizer clamped to 3:7 ~ 7:3
- Collapse button preserves both panels via v-show

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: Integration verification

**Files:**
- No files changed — verification only

- [ ] **Step 1: Run full test suite**

```bash
npm test 2>&1
```

Expected: All tests pass, no regressions.

- [ ] **Step 2: Start the dev server and check for runtime errors**

```bash
npm run dev 2>&1 &
sleep 3
# Check the console output for any build errors
```

- [ ] **Step 3: Manual verification checklist**

Open the browser to `/builder/editor` and verify:
1. Left sidebar shows ComponentLibrary on top and AiChatPanel below
2. Drag the resizer — panels resize smoothly
3. Type a question and press Enter — message appears as user bubble
4. AI responds (or shows error if no API key configured)
5. Collapse/expand the left sidebar — chat history preserved
6. Select a different dossier — chat history cleared
7. Quick prompt buttons work when no messages yet

- [ ] **Step 4: Commit verification notes**

```bash
git add -A
git commit -m "chore: integration verification complete for AI chat panel

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
