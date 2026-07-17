# 编辑台 AI 问答面板 设计文档

- 作者：alice
- 日期：2026-07-17
- 所属平台：数乡计划
- 落地位置：成果搭建台左侧栏（`/builder/editor`）
- 关联：
  - [[2026-07-15-builder-ai-integration-design]] — 编辑台 AI 功能集成总体设计，本设计实现其中 §5 对话面板的问答型部分
  - [[2026-07-10-lowcode-visualization-platform-design]] — 低代码平台架构

---

## 一、背景

编辑台（BigComponentEditor）当前左侧栏使用 tab 切换：「🤖 AI 助手」和「🧩 组件库」二选一可见。AI 助手面板（AICommandPanel.vue）是一个简单的"输入 → 生成 → 应用到画布"一次性流程，不支持多轮对话和问答。

本项目已有 AI 基础设施（DeepSeek API、令牌桶限流、JSON 模式），数据管线（材料索引 + 深度提取）和内联 AI 按钮（AI 填充 + AI 润色）也已实现。对话面板是最后一块拼图。

本期聚焦**问答型对话**：用户就当前档案内容、组件用法向 AI 提问，AI 以聊天气泡形式回答。编排型三步走留待后续迭代。

---

## 二、左侧栏布局重构

### 2.1 现状

```
┌──────────────────┐
│ 🤖 AI │ 🧩 组件库  │  ← tab 切换，二选一可见
├──────────────────┤
│                  │
│ AICommandPanel   │  ← 全高度单一面板
│      或           │
│ ComponentLibrary │
│                  │
└──────────────────┘
```

### 2.2 目标

```
┌──────────────────┐
│ 🧩 可视化组件库    │
│  [搜索组件...]    │  ← 上半部分（flex: 1，可滚动）
│                  │
│  · 分类列表      │
│  · 可拖拽组件    │
│                  │
├──────────────────┤  ← 可拖拽分隔条
│ 🤖 AI 问答       │
│                  │  ← 下半部分（默认 40% 高度，最小 200px）
│  · 对话气泡      │
│  · 输入框        │
│                  │
└──────────────────┘
```

**关键变化：**
- 去掉 tab 切换，组件库和 AI 面板同时可见
- 中间可拖拽分隔线，默认 6:4 高度分配
- 折叠按钮保留，点击后整个左侧栏收起（`v-show` 控制，不销毁内部组件）
- 各自保留独立标题栏

---

## 三、AiChatPanel 组件设计

### 3.1 组件结构

```
AiChatPanel.vue
├── 标题栏（"🤖 AI 问答" + 清空对话按钮）
├── 消息列表（flex: 1，overflow-y: auto）
│   ├── 欢迎消息（dossierId 为空时："请先选择一个实践档案"）
│   ├── 用户消息（右对齐，蓝色气泡）
│   ├── AI 回复（左对齐，白色气泡，markdown 渲染）
│   └── 加载指示器（AI 思考中...）
├── 快捷提问区（可折叠）
│   └── 预设问题按钮，如：
│       · "这个档案里有哪些可用数据？"
│       · "图表组件支持哪些类型？"
│       · "时间轴组件怎么用？"
└── 底部输入区
    ├── textarea（支持 Enter 发送、Shift+Enter 换行）
    └── 发送按钮（消息为空时置灰）
```

### 3.2 Props & Emits

```js
// Props
{
  dossierId: String,    // 当前档案 ID，为空时输入框置灰
}

// Emits
{
  // 无 — 问答型不操作画布，不向外 emit
}
```

### 3.3 状态管理

```js
// 组件内部状态
messages: ref([])       // [{ role, content, timestamp }]
inputText: ref('')      // 当前输入
sending: ref(false)     // 是否正在等待 AI 回复
showQuickPrompts: ref(true)  // 快捷提问默认展开
```

- 对话历史仅保存在组件内存中，不做持久化
- 切换档案时自动清空 + 发欢迎消息
- 左侧栏折叠时用 `v-show` 保持组件实例（不丢对话）

---

## 四、后端 API 设计

### 4.1 新增端点

```
POST /api/builder-ai/chat

Body:
{
  dossierId: string,
  messages: [
    { role: "user" | "assistant", content: string }
  ]
}

Response (200):
{
  reply: string,         // AI 回答（markdown 格式）
  source: "ai" | "error",
  error?: string         // source === "error" 时的错误信息
}
```

### 4.2 AI 系统 Prompt

调用 DeepSeek `chatJSON` 时注入以下上下文：

1. **档案材料摘要**：遍历当前 dossier 的 materials，取每份 `_index.summary`、`_index.topics`、`_index.dataTypes`，拼接为上下文
2. **组件类型说明**：从 `componentFactory.js` 抽取 9 种组件的类型名、用途说明、关键 props 列表
3. **画布当前状态**：当前画布上的组件列表（类型 + 标题 + 位置），方便用户问「我画布上有什么」

### 4.3 实现文件

| 层 | 文件 | 操作 |
|----|------|------|
| 路由 | `server/routes/builderAi.js` | 新增 `POST /chat` |
| 服务 | `server/services/builderAiService.js` | 新增 `chatReply()` |
| Prompt | `server/services/prompts/builderAiPrompt.js` | 新增 `CHAT_SYSTEM` prompt |
| 前端管线 | `src/modules/builder/services/aiDataPipeline.js` | 新增 `sendChatMessage()` |

---

## 五、边界条件

| 场景 | 处理方式 |
|------|----------|
| AI 无 key / 超时 | 返回错误气泡：「AI 服务暂时不可用，请稍后重试」，输入框保持可用 |
| 用户未关联档案 | 输入框置灰 + tooltip「请先选择一个实践档案」 |
| 空消息提交 | 发送按钮置灰，阻止提交 |
| 左侧栏折叠 | 组件用 `v-show` 保持实例，对话历史保留 |
| 切换到其他档案 | 清空对话历史，自动插入一条欢迎消息 |
| 回答超出面板宽度 | 气泡 `max-width: 100%`，markdown 内容自动换行 |
| AI 返回非预期格式 | chatReply 兜底返回 `{ reply: "抱歉，我暂时无法回答这个问题。", source: "error" }` |

---

## 六、集成方式

### 6.1 BigComponentEditor.vue 变更

```diff
- <div class="left-tabs">
-   <button @click="leftTab = 'ai'">🤖 AI 助手</button>
-   <button @click="leftTab = 'components'">🧩 组件库</button>
- </div>
- <AICommandPanel v-if="leftTab === 'ai'" mode="big-component" ... />
- <ComponentLibrary v-else />

+ <div class="left-top">
+   <ComponentLibrary />
+ </div>
+ <div class="left-resizer" @mousedown="onResizeStart"></div>
+ <div class="left-bottom">
+   <AiChatPanel :dossierId="dossierId" />
+ </div>
```

### 6.2 文件变更清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/modules/builder/editor/AiChatPanel.vue` | **新增** | Q&A 对话面板组件 |
| `src/modules/builder/editor/BigComponentEditor.vue` | **修改** | 左侧栏改为上下分区，集成 AiChatPanel |
| `server/routes/builderAi.js` | **修改** | 新增 `POST /chat` |
| `server/services/builderAiService.js` | **修改** | 新增 `chatReply()` |
| `server/services/prompts/builderAiPrompt.js` | **修改** | 新增 `CHAT_SYSTEM` |
| `src/modules/builder/services/aiDataPipeline.js` | **修改** | 新增 `sendChatMessage()` |

---

## 七、本期不做

- 编排型三步走（内容规划 → 组件匹配 → 排版落地）
- 对话历史持久化
- 自然语言操作画布（如"把这个文本改成蓝色"）
- 流式输出（SSE）
- AICommandPanel 的 display 模式（展示台继续使用现有组件，不受影响）

---

## 八、验收标准

1. 左侧栏同时显示组件库（上半）和 AI 问答面板（下半）
2. 中间分隔条可拖拽调整高度比例
3. 在输入框输入问题并发送，AI 在 5 秒内返回回答（正常网络环境）
4. 对话历史在面板内滚动可见，支持 markdown 渲染
5. AI 无 key 时返回错误提示气泡，不影响手动拖拽组件
6. 未关联档案时输入框置灰 + 提示
7. 切换到其他档案后对话历史清空
8. 左侧栏折叠后重新展开，对话历史不丢失
9. `npm test` 全绿
