# 编辑台 AI 功能集成 设计文档

- 作者：alice
- 日期：2026-07-15
- 所属平台：数乡计划
- 落地位置：成果搭建台（`/builder/editor` + `/builder/display`）
- 关联：
  - [[2026-07-10-lowcode-visualization-platform-design]] — 低代码平台架构，AI 能力原标注为「预留接缝」
  - [[2026-07-09-builder-big-component-editor-design]] — 大组件编辑台设计
  - [[2026-07-10-ai-rich-data-for-studio-design]] — 工作台 AI 数据丰富

---

## 一、背景与痛点

### 1.1 现状

编辑台（BigComponentEditor）是三栏布局的低代码画布：左栏组件库、中栏画布、右栏属性面板。队员可以在画布上拖拽 9 种组件（文本、图表、传感器、时间轴、数据表、layout-box、flow-box、地图3D、图片），通过属性面板手动填写每个字段。

项目已有 AI 基础设施（DeepSeek API、令牌桶限流、JSON 模式），并在 `aiContentService` / `practiceExtractService` 等模块中投入使用。

### 1.2 核心痛点

1. **数据被锁在文件里**：实践档案中上传了大量文档、表格、访谈记录，但编辑台组件无法消费这些数据，队员需要手动从文件中翻找、复制、填入
2. **空白画布无从下手**：打开编辑台面对空白画布，不知道应该放哪些组件、如何布局
3. **文案填充耗时**：所有标题、描述、图注都要手动撰写，过程机械且重复

---

## 二、整体架构

编辑台 AI 功能分为三大模块，以**数据管线**为地基，**内联 AI 按钮**和**对话面板**在其上运行：

```
编辑台 AI
├── 数据管线（地基）
│   ├── 第一层：上传时预处理 —— AI 给每份材料贴索引标签
│   └── 第二层：编辑时深度提取 —— 按组件类型精准读材料、出结构化数据
├── 内联 AI 按钮（局部操作）
│   ├── 属性面板「AI 填充」→ 数据选择器 → 勾选填入
│   └── 文本字段旁「AI 润色」→ 多选项改写
└── 对话面板（整体编排）
    ├── 问答型：读档案 + 组件文档，回答用户问题
    └── 编排型：三步走 —— 内容规划 → 组件匹配 → 排版落地
```

**与现有系统的关系**：
- 复用 `server/lib/deepseek.js`（OpenAI 兼容、强制 JSON、令牌桶限流）
- 复用 `server/services/practiceExtractService.js` 的提取范式（source/confidence 标记、失败兜底）
- 写入走 `stageEditor.js` 现有 reactive 状态系统（所有 AI 操作进 undo 栈）
- 渲染复用现有 innerHTML 渲染管线，不引入新渲染路径

---

## 三、数据管线

### 3.1 第一层：上传时预处理

**触发时机**：文件上传到实践档案时，在 `mediaService.js` 的文件存储流程中异步挂载。上传不阻塞，预处理在后台完成。

**处理步骤**：

1. **自动分类**（不调 AI）：按文件扩展名判定 `kind: 'document' | 'table' | 'image' | 'audio'`
2. **文本提取**（不调 AI）：文档类用 mammoth/pdf-parse 抽纯文本，表格类用 xlsx/papaparse 抽行列数据，存为 `rawText`（截断至 8000 字）
3. **AI 索引**（一次调用）：送 `rawText` 给 DeepSeek，输出结构化索引

**预处理输出**：每份 material 附加 `_index` 字段：

```json
{
  "_index": {
    "topics": ["产业发展", "访谈记录"],
    "dataTypes": ["narrative", "tabular"],
    "summary": "王家村茶叶合作社访谈，含产量数据和带头人故事",
    "hasMetrics": true,
    "hasPeople": true,
    "hasEvents": false,
    "hasLocations": false,
    "suggestedUse": ["chart", "sensor"],
    "confidence": 0.85,
    "indexedAt": "2026-07-15T10:00:00Z"
  }
}
```

**失败兜底**：AI 索引失败（无 key / 超时 / 返回异常）→ `_index` 置为 `null`，材料仍正常可用，仅深度提取时需全量扫描。

### 3.2 索引如何服务深度提取

编辑台深度提取不扫描全量文件原始文本。流程：

1. **查索引**：根据当前组件类型，筛选命中的材料
   - chart → `hasMetrics: true`
   - timeline → `hasEvents: true` 或 `dataTypes` 含 `'narrative'`
   - agri-sensor → `hasMetrics: true`
   - text → 按档案主题匹配材料 summary
   - datatable → `dataTypes` 含 `'tabular'`
   - image → 档案主题 + 文件名
2. **仅送命中材料的 rawText 给 AI 做深度提取**（如 20 份材料中 4 份命中，只送 4 份）
3. **结果缓存**：同档案同组件类型的提取结果缓存至编辑台会话，同一场编辑只跑一次

### 3.3 第二层：编辑时深度提取

**触发时机**：
- 用户点击属性面板「AI 填充」按钮
- 编排型对话中组件匹配阶段的自动提取
- 对话面板中用户明确要求（"帮我把茶叶产量数据填进这个图表"）

**处理方式**：每种组件类型对应一张提取 Prompt，强制 JSON 输出，结构直接对齐组件 props：

| 组件类型 | AI 提取目标 | 输入 |
|---------|------------|------|
| chart | `{ suggestedTitle, suggestedType, dataOptions: [{label, value}] }` | 命中的 `hasMetrics:true` 材料 rawText |
| text | `{ rewrittenOptions: string[] }` | 所有材料 summary + topics |
| timeline | `{ events: [{date, title, description}] }` | 命中 narrative 材料 rawText |
| agri-sensor | `{ sensors: [{name, value, unit, status}] }` | 命中 `hasMetrics:true` 材料 rawText |
| datatable | `{ columns: [{name, type}], rows: [[cell]] }` | 表格类材料 rawText |
| image | `{ suggestedCaption, suggestedAlt }` | 档案主题 + 文件名 |

**输出格式**（以 chart 为例）：

```json
{
  "extracted": {
    "suggestedTitle": "王家村2025年茶叶产量统计",
    "suggestedType": "bar",
    "dataOptions": [
      { "label": "春茶", "value": "1200", "_source": "访谈记录_王家村.docx" },
      { "label": "夏茶", "value": "800",  "_source": "访谈记录_王家村.docx" },
      { "label": "秋茶", "value": "600",  "_source": "访谈记录_王家村.docx" }
    ]
  },
  "_meta": {
    "extractedAt": "2026-07-15T10:00:00Z",
    "model": "deepseek-chat",
    "sourcesUsed": 2
  }
}
```

**失败兜底**：AI 提取失败 → 前端展示"暂无可提取的数据"提示，不阻塞手动编辑。

---

## 四、内联 AI 按钮

### 4.1 属性面板「AI 填充」

位置：属性面板顶部，组件名称右侧。按钮 label：「✨ AI 填充」。

点击后交互流程：

1. 触发数据管线深度提取（以当前组件类型 + 关联档案 id 为参数）
2. 弹出数据选择器 overlay：按材料来源分组展示 AI 返回的候选项，每条标注来源文件名
3. 用户勾选需要的条目 → 点击「填入」
4. 数据写入组件 props，画布即时更新，操作进 undo 栈

```
┌─────────────────────────────────────────┐
│  AI 数据选择器                    ✕     │
│                                         │
│  ▸ 访谈记录_王家村.docx                  │
│    ☑ 春茶产量    1200 斤                │
│    ☐ 夏茶产量    800 斤                 │
│    ☑ 秋茶产量    600 斤                 │
│  ▸ 2024年产量统计表.xlsx                │
│    ☑ 年总产值    48万 元                │
│                                         │
│  [取消]                    [填入 3 项]  │
└─────────────────────────────────────────┘
```

**组件对应写入方式**：

| 组件类型 | 用户勾选了什么 | 写入哪个 prop |
|---------|-------------|-------------|
| chart | 3 条 dataOptions + suggestedType | `props.chartType` + `props.csvData` 渲染为选中行 |
| text | 1 个 rewrittenOption | `props.text` 替换 |
| timeline | N 个 events | 追加到 `props.events[]` |
| agri-sensor | N 个 sensors | 追加到 `props.sensors[]` |
| datatable | columns + rows | 覆盖 `props.columns` + `props.rows` |
| image | 1 个 suggestedCaption | 写入 `props.alt` |

### 4.2 文本字段「AI 润色」

位置：属性面板中所有文本输入框（text 组件文本区、图表标题、timeline 事件描述等）右侧。

交互：点击 ✨ 图标 → AI 根据档案上下文润色当前文本 → 返回 3 个改写选项 → 用户选一个替换。

**边界条件**：
- AI 无 key / 超时 → 按钮置灰 + tooltip 提示原因，不阻断手动编辑
- 深度提取缓存命中 → 瞬间出结果，无需等待

---

## 五、对话面板

### 5.1 位置与形态

对话面板位于左侧栏组件库下方，常驻展示。形态为对话气泡 + 结构化卡片混合：

- 普通对话：气泡形式（用户问、AI 答）
- 编排流程：每个阶段以富交互卡片呈现（勾选清单、下拉选择器），卡片内用户操作完才推进下一阶段

### 5.2 问答型

用户就当前档案内容、组件用法、编辑操作向 AI 提问：

- "这个档案里有哪些可以用在图表里的数据？"
- "时间轴组件需要什么格式的事件？"
- "layout-box 的 1+2-right 布局是什么样的？"

AI 读取档案内容 + 组件元信息（从 `registry` 和材料 `_index` 获取），以对话气泡形式回答。问答型不操作画布。

### 5.3 编排型：三步走

编排型以卡片式 UI 在对话面板中推进，分三个阶段：

#### 阶段 1：内容规划卡

AI 扫描档案所有材料索引，分析可展示的数据和内容，以勾选清单呈现：

```
┌──────────────────────────────────┐
│ 📋 可展示的内容    [王家村档案]   │
│                                  │
│ ☑ 近三年茶叶产量对比             │
│   来源：2 份材料 · 6 个数据点     │
│                                  │
│ ☑ 带头人王建国的故事             │
│   来源：访谈记录 · 1 位人物       │
│                                  │
│ ☑ 茶园核心指标                   │
│   来源：产量统计表 · 4 项指标     │
│                                  │
│ ☑ 茶叶产业发展历程               │
│   来源：访谈+调研报告 · 5 事件    │
│                                  │
│ [+ 添加自定义内容]               │
│                                  │
│ [取消]                 [下一步]  │
└──────────────────────────────────┘
```

- 用户可取消勾选、可添加 AI 未发现的条目
- 每条标注来源材料，用户可追溯

#### 阶段 2：组件匹配卡

AI 为每条确认的内容推荐最合适的组件类型，以下拉选择器呈现。组件类型分为两类：**内容组件**（直接承载数据，如图表、文本、传感器）和**容器组件**（layout-box，用于组织多个内容组件的布局）。

```
┌──────────────────────────────────┐
│ 🧩 组件匹配                      │
│                                  │
│ 内容组件：                       │
│  产量对比 →  [图表 ▼]      ✔    │
│  人物故事 →  [文本 ▼]      ✔    │
│  茶园指标 →  [传感器 ▼]    ✔    │
│  发展历程 →  [时间轴 ▼]    ✔    │
│                                  │
│ 容器组件（可选）：               │
│  [+ 添加 layout-box]            │
│                                  │
│ [上一步]              [生成排版] │
└──────────────────────────────────┘
```

用户点击「+ 添加 layout-box」后，AI 推荐一个分组方案，用户从已确认的内容项中勾选哪些装入该容器：

```
┌──────────────────────────────────┐
│ 📦 layout-box 内容选择           │
│                                  │
│ AI 建议：将产量数据和茶园指标    │
│ 放在一起，便于对比查看           │
│                                  │
│ 选择装入的内容：                 │
│ ☑ 产量对比（图表）              │
│ ☑ 茶园指标（传感器）            │
│ ☐ 人物故事（文本）              │
│ ☐ 发展历程（时间轴）            │
│                                  │
│ 布局方案：[二列 ▼]              │
│                                  │
│ [取消]                  [确认]   │
└──────────────────────────────────┘
```

- 内容组件：下拉选项根据内容的数据特征动态过滤
- layout-box：用户选择装入哪些内容组件 + 选布局方案；选择的装入内容仅作为规划元数据传给阶段 3，AI 不实际填充插槽
- 一个内容项只能属于一个 layout-box（已被选中的在后续 layout-box 中置灰）
- 用户可添加多个 layout-box 来组织不同内容组
- 未被装入任何 layout-box 的内容项则作为独立组件直接排版

#### 阶段 3：排版落地

AI 基于选定的组件列表计算画布布局并落地：

**排版算法**（纯平铺定位，不嵌套 layout-box）：

1. 组件按内容逻辑排序：标题类 → 关键指标类 → 详情/叙事类
2. 用行列网格计算坐标：
   - 画布尺寸 1920×1080（默认）
   - 3 列布局时 `colWidth = (1920 - padding*4) / 3`
   - 按组件尺寸建议分配合适的行
3. 每个组件计算 `{x, y, width, height}`，平级写入 `components[]`

**layout-box 特殊处理**：
- layout-box 在排版时作为空壳放在画布上（根据其计划装入内容的数量和布局方案确定位置和容器尺寸）
- AI 不向其内部插槽填入任何内容——插槽保持空白
- 在阶段 2 中被指定装入该 layout-box 的内容组件，作为独立组件出现在画布上、紧邻 layout-box 摆放
- 用户手动将独立组件拖入 layout-box 对应插槽
- layout-box 上标注其布局方案（如「二列」），方便用户知道该往哪拖

**落地后的用户体验**：
- 所有组件一次性写入 `components[]`，作为单个 undo 节点
- 组件数据已预填（来自数据管线深度提取）
- 每个 AI 生成组件右上角显示小标签「✨ AI 生成」，hover 可看来源材料
- 用户可自由调整位置、尺寸、属性，不满意可整体 Ctrl+Z 撤回
- 所有组件数据仍可手动修改或通过 AI 填充替换

### 5.4 编排型边界条件

- **档案无材料**：AI 提示"该档案暂无上传材料，无法提取数据。请先在实践阶段上传文件。"
- **AI 无 key / 超时**：提示不可用原因，建议手动搭建
- **用户中途取消**：对话面板回到空闲态，画布不受影响
- **阶段 3 排版后用户不满意**：Ctrl+Z 撤回整体编排，或逐组件手动调整

---

## 六、与现有低代码架构的关系

### 6.1 与内核层的关系

低代码平台设计文档中的内核层（`registry / validate / binding / renderer`）是 AI 的"安全闸门"。当前内核层尚未实现，一期实现策略：

- **registry 未就绪时**：AI 产出的组件数据以 `componentFactory.js` 的组件类型定义和 props 结构为契约进行校验，等 registry 上线后切换
- **validate 未就绪时**：AI 产出数据在写入 `components[]` 前做轻量 schema 检查（类型、必填字段、坐标合法性），拦截明显脏数据
- **长期方向**：编排型阶段 3 产出过 `validate` 校验；深度提取 JSON 强制过 schema 校验；AI 不直接产渲染代码，只产数据（符合平台设计文档 §6）

### 6.2 与 stageEditor 的关系

- AI 所有画布写入操作通过 `stageEditor` 现有 API（`addComponent` / `updateComponentProps` 等）
- 每次写入自动进 undo 栈，用户可撤销
- 不引入新的渲染路径或旁路状态

### 6.3 与现有 AI 服务的关系

- 新增 `server/services/builderAiService.js`：封装编辑台专用的 AI 调用（预处理索引、深度提取、文本润色、编排规划）
- 复用 `server/lib/deepseek.js` 和 `server/lib/rateLimiter.js`
- 复用 `practiceExtractService` 的 source/confidence 标记范式

---

## 七、数据库变更

### 7.1 materials 表新增字段

在 `dossiers.payload.collected.materials[]` 中每项新增可选字段：

```json
{
  "_index": {
    "topics": ["string"],
    "dataTypes": ["narrative", "tabular"],
    "summary": "string",
    "hasMetrics": true,
    "hasPeople": true,
    "hasEvents": false,
    "hasLocations": false,
    "suggestedUse": ["chart", "sensor"],
    "confidence": 0.85,
    "indexedAt": "ISO8601"
  }
}
```

### 7.2 新增 AI 缓存表（可选）

```sql
CREATE TABLE IF NOT EXISTS builder_ai_cache (
  id          TEXT PRIMARY KEY,
  dossier_id  TEXT NOT NULL,
  component_type TEXT NOT NULL,
  result      TEXT NOT NULL,  -- JSON
  created_at  TEXT NOT NULL,
  FOREIGN KEY (dossier_id) REFERENCES dossiers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_bai_cache_dossier_type
  ON builder_ai_cache(dossier_id, component_type);
```

用于跨会话缓存深度提取结果，避免同一档案同一组件类型重复调 AI。

---

## 八、文件清单

| 文件 | 类型 | 说明 |
|------|------|------|
| `server/services/builderAiService.js` | 新增 | 编辑台 AI 服务：预处理索引、深度提取、文本润色、编排规划 |
| `server/services/prompts/builderIndexPrompt.js` | 新增 | 预处理索引 Prompt |
| `server/services/prompts/builderExtractPrompt.js` | 新增 | 深度提取 Prompt（按组件类型分节） |
| `server/routes/builderAi.js` | 新增 | AI 相关 API 路由 |
| `src/modules/builder/services/aiDataPipeline.js` | 新增 | 前端数据管线封装：调后端、缓存管理 |
| `src/modules/builder/editor/AiChatPanel.vue` | 新增 | 对话面板组件（问答 + 编排卡片） |
| `src/modules/builder/editor/AiFillSelector.vue` | 新增 | AI 填充数据选择器 overlay |
| `src/modules/builder/editor/BigComponentEditor.vue` | 修改 | 左栏新增 AiChatPanel，传入 dossierId |
| `src/modules/builder/editor/PropertyPanel.vue` | 修改 | 顶部新增「AI 填充」按钮，文本字段新增「AI 润色」按钮 |

---

## 九、一期范围与优先级

| 优先级 | 模块 | 范围 |
|--------|------|------|
| P0 | 数据管线 | 预处理索引（全文件类型）+ 深度提取（chart / text 两种组件） |
| P1 | 内联按钮 | 属性面板「AI 填充」（chart / text）+ 文本润色 |
| P2 | 对话面板 | 问答型 + 编排型三步走（chart / text / sensor 三类组件） |

一期不做：
- layout-box AI 嵌套排版
- 跨档案数据聚合
- 对话面板中的自然语言画布操作（如"把这个文本改成蓝色"）
- RAG 平台知识问答

---

## 十、验收标准

1. 文件上传后，材料 `_index` 字段在 15 秒内完成填充（或标记失败）
2. 选中 chart 组件点击「AI 填充」，弹出数据选择器，展示从档案材料中提取的数值候选项
3. 勾选候选项点「填入」，chart props 更新、画布重绘，Ctrl+Z 可撤销
4. 对话面板中输入"帮王家村做一个茶叶产业成果页"，走完内容规划 → 组件匹配 → 排版落地三步
5. 编排落地后画布上出现预填数据的组件，可手动修改、撤销
6. AI 不可用时（无 key / 超时）所有功能按钮置灰 + 提示，不阻断手动编辑
7. `npm test` 全绿，无回归
