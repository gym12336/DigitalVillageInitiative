# 数据表 AI 智能单元格填充

> 状态：已批准 | 日期：2026-07-16

## 背景

图表和文本组件的 AI 填充已打通，但数据表（datatable）完全未接入。数据表的交互模式不同于图表——用户先手工搭建表格骨架（列名 + 行标识），AI 按骨架去材料中搜索对应数据填入单元格。

## 交互流程

1. 用户在属性面板手动定义 `columns`（列名）和每行第一列值（行标识）
2. 点击「AI 填充」按钮
3. 前端把 `columns` + 当前 `rows` 发给后端提取接口
4. AI 用第一列值作为匹配键，从材料中搜索其他列的数据
5. 直接写回 `rows`，搜不到的单元格保留空白

**无弹窗、无选择器、无意图输入框、无 CSV。** 表格骨架本身就是查询条件。

## 数据格式

### 输入（前端 → Service → Prompt）

```json
{
  "columns": ["村名", "茶叶产量", "旅游收入", "人口"],
  "rows": [
    ["王家村", "", "", ""],
    ["李家村", "", "", ""]
  ]
}
```

### 输出（AI → Service → 前端）

```json
{
  "extracted": {
    "rows": [
      ["王家村", "1200吨", "800万元", "3500人"],
      ["李家村", "950吨", "1200万元", "2800人"]
    ]
  }
}
```

## 边界规则

- **第一列为空的行** → 跳过，不做任何匹配
- **搜不到数据的单元格** → 保留空字符串（不覆盖空白为占位符）
- **用户已手动填入的非第一列单元格** → 先传给 AI（作为已有数据的上下文），AI 返回时保留原值；若 AI 返回了空串，前端用 `||` 兜底保留原值
- **第一列有值的行** → 作为匹配键传给 AI，AI 以此为线索在材料中查找

## 改动范围

| 层 | 文件 | 改动 |
|---|---|---|
| Prompt | `server/services/prompts/builderAiPrompt.js` | `EXTRACT_SYSTEM` 新增 datatable 段；新增 `buildExtractDatatableUserPrompt` |
| Service | `server/services/builderAiService.js` | `extractForComponent` 新增 `datatable` 分支；新增 `extractForDatatable` |
| 路由 | `server/routes/builderAi.js` | extract 端点支持 `componentType: 'datatable'` |
| 前端管道 | `src/modules/builder/services/aiDataPipeline.js` | `extractForComponent` 类型扩展 `'datatable'`；新增 `fillDatatable` |
| 属性面板 | `src/modules/builder/editor/PropertyPanel.vue` | AI 填充按钮对 datatable 可见；`onAiFill` / `onAiFillApply` 支持 datatable 直接写入 |

## 不变

- chart / text 的 AI 填充流程不变
- aiPolish 流程不变
- 缓存策略不变
- 三层兜底（`source: 'ai'|'empty'|'error'`）不变
- 数据表渲染器（`datatableRenderer.js`）不变
