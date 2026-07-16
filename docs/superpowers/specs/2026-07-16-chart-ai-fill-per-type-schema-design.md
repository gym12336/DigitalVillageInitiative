# 图表 AI 填充 — 按类型输出对应数据格式

> 状态：已批准 | 日期：2026-07-16

## 问题

当前 AI 填充对所有 8 种图表类型返回统一的 `{ label, value }` 结构，前端 CSV 生成也硬编码为 `label,value` 两列。导致 stacked-bar（需多系列）、dumbbell（需 start/end）、trend-badge（需 change）、radar（需多维 values）、sankey（需 source/target）无法正确填入。

## 方案

Prompt → Service → 前端三处联动：每种图表类型输出各自的字段，前端按类型拼 CSV。

## 数据格式定义

| 图表 | dataOptions 字段 | CSV 表头 |
|---|---|---|
| bar / pie / line | `{ label, value, _source }` | `label,value` |
| stacked-bar | `{ label, values: string[], _source }` | `label,系列1,系列2,...` |
| dumbbell | `{ label, start, end, _source }` | `label,start,end` |
| trend-badge | `{ label, value, change, _source }` | `label,value,change` |
| radar | `{ label, values: string[], _source }` | `label,维度1,维度2,...` |
| sankey | `{ source, target, value, _source }` | `source,target,value` |

## 交互差异

- **sankey**：跳过勾选，生成后直接填入所有节点和连线。footer 按钮文案改为"填入全部"。
- **其余 7 种**：保留勾选交互，用户可增删数据项。

## 改动范围

### 1. `server/services/prompts/builderAiPrompt.js`

`EXTRACT_SYSTEM` 中的 JSON 示例按 8 种图表类型分别写出各自的 schema，替换当前统一的 `{ label, value }`。

### 2. `server/services/builderAiService.js`

`extractForComponent` 的 chart 分支：按 `opts.chartType` 保留对应字段。`suggestedType` 白名单补上 `sankey`、`trend-badge`。

### 3. `src/modules/builder/editor/AiFillSelector.vue`

- 新增 `toCsv(chartType, options)` 函数，按类型映射字段到 CSV 列
- `onApply` 调用 `toCsv`，不再硬编码 `label,value`
- sankey：不展示 checkbox 列表，footer 按钮文案改为"填入全部"，`onApply` 直接填所有项
- radar 的 values 列头动态编号（维度1~维度N），stacked-bar 同理（系列1~系列N）

## 不变

- text 组件的 generate-text 流程不变
- aiPolish 流程不变
- 缓存策略不变
- 错误兜底不变
