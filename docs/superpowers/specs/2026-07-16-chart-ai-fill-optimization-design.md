# 图表 AI 填充 — 雷达图/饼图/叠柱图/折线图专项优化

> 状态：已批准 | 日期：2026-07-16

## 背景

per-chart-type AI 填充已打通（[2026-07-16-chart-ai-fill-per-type-schema-design.md](2026-07-16-chart-ai-fill-per-type-schema-design.md)），8 种图表各有独立的 data format。但雷达图、饼图、叠柱图、折线图仍有优化空间：维度/系列名匿名、饼图缺乏语义约束、折线图不支持多系列对比。

## 方案概览

| 图表 | 核心问题 | 方案 |
|---|---|---|
| 雷达图 | 维度是匿名的"维度1~N" | AI 输出 `dimensions` 数组，全链路命名化 |
| 饼图 | 和 bar/line 无区别，缺少语义约束 | 仅 Prompt 层加入部分-整体语义引导 |
| 叠柱图 | 系列是匿名的"系列1~N" | AI 输出 `seriesNames` 数组，全链路命名化 |
| 折线图 | 单系列 `{label,value}`，无法多线对比 | 升级为多系列 + Prompt 时序引导 |

## 新增顶层字段

所有 `dataOptions` 共享的数组都放在 `extracted` 顶层，与 `dataOptions` 平级：

| 图表 | 新增字段 | 类型 | 用途 |
|---|---|---|---|
| radar | `dimensions` | `string[]` | 维度名称，CSV 表头 + 轴线标签 |
| stacked-bar | `seriesNames` | `string[]` | 系列名称，CSV 表头 + 图例 |
| line | `seriesNames` | `string[]` | 系列名称，CSV 表头 + 图例 |

`dataOptions[i].values[j]` 对 `seriesNames[j]`（或 `dimensions[j]`）。

---

## 一、雷达图

### 数据格式

```json
{
  "extracted": {
    "suggestedTitle": "各村乡村振兴指标对比",
    "suggestedType": "radar",
    "dimensions": ["产业兴旺", "生态宜居", "乡风文明", "治理有效", "生活富裕"],
    "dataOptions": [
      { "label": "李家村", "values": ["80","65","72","88","70"], "_source": "..." },
      { "label": "全县平均", "values": ["60","55","58","62","50"], "_source": "..." }
    ]
  }
}
```

### Prompt（builderAiPrompt.js）

- radar JSON 示例加上 `dimensions` 字段
- 引导 AI 从材料中提取有意义的维度名称（而非匿名编号）
- 维度数 3-8 个，得分建议 0-100

### Service（builderAiService.js）

- `extractForComponent` radar 分支：保留 `extracted.dimensions` 数组

### 前端（AiFillSelector.vue）

- 新增 `dimensions` ref
- 预览改为 `维度名:值` 逐个展示（如 `产业兴旺:80  生态宜居:65  ...`）
- `toCsv()` 用 `dimensions` 生成 CSV 表头，替代 `维度1~N`

### 渲染（chartRenderer.js）

- 无需改动。`parseCSVRadar` 已动态适配任意维度名

---

## 二、饼图

### 仅改动 Prompt（builderAiPrompt.js）

pie 条目追加语义约束：

- 饼图适用于"部分占整体"场景，各数据项的 value 具有总和构成整体的语义
- 建议 3-8 个类别，过少（1-2）不适合饼图，过多应合并碎项
- 对于材料中单项占比 < 5% 的碎项，自动合并为"其他"
- 数值应为同单位、可比较的同类数据

Service / 前端 / 渲染均无改动。

---

## 三、叠柱图

### 数据格式

```json
{
  "extracted": {
    "suggestedTitle": "各村产业收入构成",
    "suggestedType": "stacked-bar",
    "seriesNames": ["茶叶收入", "旅游收入", "种植收入"],
    "dataOptions": [
      { "label": "王家村", "values": ["120","80","45"], "_source": "..." },
      { "label": "李家村", "values": ["95","120","60"], "_source": "..." }
    ]
  }
}
```

### Prompt（builderAiPrompt.js）

- stacked-bar JSON 示例加上 `seriesNames` 字段
- 引导 AI 从材料中提取有意义的系列名称

### Service（builderAiService.js）

- `extractForComponent` stacked-bar 分支：保留 `extracted.seriesNames` 数组

### 前端（AiFillSelector.vue）

- 新增 `seriesNames` ref（stacked-bar / line 共用）
- 预览改进：每项展示 `系列名:值` 分组
- `toCsv()` 用 `seriesNames` 生成 CSV 表头，替代 `系列1~N`

### 渲染（chartRenderer.js）

- 无需改动。`parseCSVMultiSeries` 已从 CSV 表头读取系列名

---

## 四、折线图

### 数据格式

从 `{ label, value }` 升级为多系列格式（与 stacked-bar 同模式）：

```json
{
  "extracted": {
    "suggestedTitle": "茶叶 vs 水稻产量趋势",
    "suggestedType": "line",
    "seriesNames": ["茶叶产量", "水稻产量"],
    "dataOptions": [
      { "label": "2020", "values": ["1200","800"], "_source": "..." },
      { "label": "2021", "values": ["1350","750"], "_source": "..." },
      { "label": "2022", "values": ["1500","680"], "_source": "..." }
    ]
  }
}
```

注：单线场景 `seriesNames` 长度为 1，`values` 为单元素数组。

### Prompt（builderAiPrompt.js）

- line 从 bar/pie/line 共用条目中分离，独立写出多系列 JSON 示例 + `seriesNames`
- 追加语义引导：折线图适合时序趋势对比，label 应按时间顺序排列，数值应有连续性

### Service（builderAiService.js）

- `normalizeDataOption` 中 line 从 bar/pie 组移出，进入多系列模式：`label` + `values[]` + `_source`
- `extractForComponent` 保留 line 的 `seriesNames`

### 前端（AiFillSelector.vue）

- `CSV_HEADERS.line` 改为 `null`（动态生成，与 stacked-bar 同）
- `toCsv()` 的 line/stacked-bar/radar 共用同一个 values 拼接分支
- 预览：多系列时展示各系列名 + 值

### 渲染（chartRenderer.js）

- `renderChartSvg` 的 `'line'` 分支：使用 `parseCSVMultiSeries` 解析 CSV
- 新增 `renderMultiLineChart(data, w, h, opts)`：
  - 多系列时每条线用不同颜色（`COLORS[si % COLORS.length]`）
  - 单系列时效果与现有 `renderLineChart` 一致
  - X 轴标签、Y 轴网格线、图例（多系列时）
- 保留旧 `renderLineChart` 函数（内部使用 `{label,value}[]`），作为 fallback

### 向后兼容

旧格式 `label,value` 渲染效果不变：
- CSV 被 `parseCSVMultiSeries` 解析为 `{ labels, series: [{name:'value', values:[...]}], totals }` 
- 单系列时 `renderMultiLineChart` 效果等同于旧单线渲染

---

## 改动范围总览

| 文件 | 改动 |
|---|---|
| `server/services/prompts/builderAiPrompt.js` | 4 种图表的 JSON 示例 + 语义引导更新 |
| `server/services/builderAiService.js` | `normalizeDataOption` 中 line 移出 bar/pie 组；`extractForComponent` 保留 `dimensions` / `seriesNames` |
| `src/modules/builder/editor/AiFillSelector.vue` | 存储 `dimensions`/`seriesNames`；`toCsv()` 更新；饼图百分比提示；四图预览改进 |
| `src/modules/builder/editor/chartRenderer.js` | 新增 `renderMultiLineChart`；`renderChartSvg` line 分支改用多系列解析 |

## 不变

- bar / dumbbell / trend-badge / sankey 的 AI 填充流程不变
- text 组件的 generate-text 流程不变
- aiPolish 流程不变
- 缓存策略不变
- 错误兜底不变
- 三层兜底（`source: 'ai'|'empty'|'error'`）不变
