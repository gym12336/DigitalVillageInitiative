# 复杂组件子组件 AI 填充 设计文档

- 作者：alice
- 日期：2026-07-17
- 所属平台：数乡计划
- 落地位置：成果搭建台 PropertyPanel
- 关联：
  - [[2026-07-15-builder-ai-integration-design]] — 编辑台 AI 功能集成，定义了 AI 填充的架构
  - [[2026-07-09-builder-big-component-editor-design]] — 大组件编辑台设计，定义了容器组件的子编辑模式

---

## 一、背景与痛点

### 1.1 现状

四大容器组件（layout-box、flow-box、timeline、map-3d）支持嵌套子组件：chart、text、image、agri-sensor、timeline、datatable。编辑台采用双视图模式：

- **View A**：容器的顶层属性（槽位数量、布局方案、事件列表、标记列表）
- **View B**：子组件的属性编辑（标题、数据、样式等）

AI 填充功能（`AiFillSelector`）已在顶层组件（chart、text、timeline、map-3d）可用，但在 View B 编辑子组件时完全不可用。

### 1.2 根因

`PropertyPanel.vue` 中 AI 填充的三个环节全部硬编码了顶层组件 `comp`：

| 环节 | 当前代码 | 问题 |
|------|---------|------|
| 按钮可见性 (L34) | `v-if="['chart','text','timeline','map-3d'].includes(comp.type)"` | 进入 View B 后 `comp` 仍是容器，`comp.type` = `'layout-box'` 等，按钮直接不显示 |
| 弹窗传参 (L1194) | `:component-type="comp?.type \|\| ''"` | 传给后端的 componentType 是容器类型，后端无对应提取逻辑 |
| 数据回写 (L1563) | `comp.value.props.title = ...` | 始终写入父容器 props，子组件数据永远不被更新 |

### 1.3 影响范围

| 父容器 | View B 中 `comp.type` | AI 按钮可见？ | 实际填充目标 |
|--------|----------------------|-------------|------------|
| layout-box | `'layout-box'` | ❌ | 应该是槽位中的子组件 |
| flow-box | `'flow-box'` | ❌ | 应该是列表中的子组件 |
| timeline | `'timeline'` | ✅ 但填充父级事件 | 应该是事件的关联子组件 |
| map-3d | `'map-3d'` | ✅ 但填充父级标记 | 应该是标记的关联子组件 |
| document | `'document'` | ❌ | 应该是关联的子组件 |

---

## 二、设计

### 2.1 交互设计

在子组件编辑视图（View B）的标题行右侧新增「✨ AI 填充」按钮，与顶层组件的 AI 填充体验完全一致。

**layout-box 示例**：

```
┌─────────────────────────────────┐
│ 📦 多组件框              [🗑]   │
├─────────────────────────────────┤
│ ← 返回容器设置                   │
│                                 │
│ 📊 图表 - 槽位 1   [✨ AI 填充] │  ← 子编辑标题行，新增按钮
│                                 │
│ 标题: [________________]        │
│ 图表类型: [柱状图 ▼]            │
│ CSV 数据: [________________]    │
└─────────────────────────────────┘
```

四种容器的子编辑标题行：

| 容器 | 子编辑标题格式 | 按钮出现条件 |
|------|--------------|------------|
| layout-box | `{图标} {类型} - 槽位 {N}` | 子组件类型为 chart / text / timeline / datatable |
| flow-box | `{图标} {类型} - 第 {N} 项` | 同上 |
| timeline | `{图标} {类型} - 事件 {N}` | 同上 |
| map-3d | `{图标} {类型} - 标记 {N}` | 同上 |
| document | `{图标} {类型}` | 同上 |

### 2.2 数据流设计

新增三个计算属性，让 AI 填充统一感知编辑上下文：

```
aiFillComponentType  = editingChild?.type ?? comp.type
aiFillChartType      = editingChild?.type === 'chart'
                         ? editingChild.props.chartType
                         : comp.props?.chartType ?? 'bar'
aiFillTarget         = editingChild ?? comp
```

| 环节 | 改前 | 改后 |
|------|------|------|
| 按钮 v-if | 检查 `comp.type` | 检查 `aiFillComponentType` |
| AiFillSelector `component-type` | `comp?.type` | `aiFillComponentType` |
| AiFillSelector `chart-type` | `comp?.props?.chartType` | `aiFillChartType` |
| onAiFillApply 写入目标 | `comp.value.props` | `aiFillTarget.props` |

### 2.3 子组件类型 × AI 填充能力矩阵

| 子组件类型 | AI 填充 | 提取内容 | 写入目标 |
|-----------|---------|---------|---------|
| chart | ✅ | dataOptions + suggestedTitle + suggestedType | `child.props.title` + `child.props.chartType` + `child.props.csvText` |
| text | ✅ | 生成 3 个文本方案 | `child.props.text` |
| timeline | ✅ | 搜索时间事件 | 追加到 `child.props.events[]` |
| datatable | ✅ | AI 填充数据单元格 | 写入 `child.props.rows[][]` |
| image | ❌ | — | 无 AI 填充，仅手动编辑 |
| agri-sensor | ❌ | — | 无 AI 填充（一期不做） |

### 2.4 按钮实现策略

按钮放在子编辑视图（View B）内部的标题行。每个容器的子编辑模板中，在 `<h4 class="pp-subtitle">` 标题行末尾添加 AI 填充按钮。

涉及 5 个 View B 模板（layout-box、flow-box、timeline、map-3d、document），每个模板中新增一个按钮。

**虽然按钮分散在多个模板中，但所有按钮共享同一套逻辑**：
- 点击任意子编辑视图的按钮 → 设置 `showAiFill = true`
- AiFillSelector 通过 `aiFillComponentType` / `aiFillChartType` 自动识别当前编辑的子组件类型
- `onAiFillApply` 通过 `aiFillTarget` 自动写入子组件 props

即：按钮 HTML 需要在各模板中分别添加（每个 ~3 行），但弹窗和数据处理逻辑完全不重复。

### 2.5 datatable 子组件的特殊处理

datatable 的 AI 填充不走 AiFillSelector 弹窗，而是直接调用 `extractForComponent` 填充单元格（`onAiFillDatatable`）。因此 datatable 子组件的 AI 填充按钮不与其他类型共用标题行按钮，而是在 datatable 子编辑区域内部放置独立的「✨ AI 填充」按钮，复用 `onAiFillDatatable` 但传入 `editingChild` 而非 `comp`。

### 2.6 边界条件

- **子组件无 AI 填充支持**（image / agri-sensor）：按钮不显示
- **AI 不可用**（无 key / 超时）：AiFillSelector 内部已有错误处理，无需额外改动
- **undo 栈**：子组件 AI 填充写入同样调用 `pushHistory()`，Ctrl+Z 可整体撤销
- **缓存**：深度提取缓存仍按 dossierId + componentType（子组件的实际类型）命中，与顶层组件共享缓存

---

## 三、改动文件清单

| 文件 | 改动 | 说明 |
|------|------|------|
| `src/modules/builder/editor/PropertyPanel.vue` | 修改 | 核心改动文件。新增计算属性、修改 AI 按钮/AiFillSelector/onAiFillApply 为上下文感知、在 4 个子编辑模板标题行新增按钮 |
| 无其他文件 | — | AiFillSelector、aiDataPipeline、后端 API 均无需改动 |

---

## 四、验收标准

1. layout-box：选中槽位的 chart 子组件，进入编辑视图 → 标题行显示「✨ AI 填充」→ 点击弹出选择器 → 勾选填入 → 子 chart 数据更新，Ctrl+Z 可撤销
2. flow-box：同上，子组件为 text / chart / timeline / datatable 均可用
3. timeline：进入事件的子组件编辑 → 可 AI 填充子 chart / text 等
4. map-3d：进入标记的子组件编辑 → 可 AI 填充子 chart / text 等
5. 顶层组件的 AI 填充不受影响（chart / text / timeline / map-3d 仍正常工作）
6. 子组件无 AI 支持（image / agri-sensor）时按钮不出现
7. AI 不可用时按钮置灰 + 提示，不阻断手动编辑
8. `npm test` 全绿，无回归
