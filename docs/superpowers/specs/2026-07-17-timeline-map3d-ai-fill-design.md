# 时间轴 & 3D 地图 — AI 填充设计

> 状态：已批准 | 日期：2026-07-17

## 问题

当前 AI 填充仅支持 chart 和 text 组件。时间轴（timeline）和 3D 地图（map-3d）需要各自接入 AI 能力：
- 时间轴：从档案材料中搜索带时间节点的事件，用户勾选后填入
- 3D 地图：从档案材料中搜索与地点相关的事件，作为地图标记参考

## 方案

扩展现有 `EXTRACT_SYSTEM` prompt + `builderAiService` + `AiFillSelector` 体系，新增 `timeline` 和 `map-3d` 两种 componentType。

## 数据 Schema

### Timeline — AI 提取格式

```json
{
  "extracted": {
    "events": [
      {
        "date": "2020年3月",
        "title": "茶叶加工厂投产",
        "description": "王家村首座标准化茶叶加工厂建成投产，日处理鲜叶2吨",
        "_source": "王家村产业报告.pdf"
      }
    ]
  }
}
```

三个字段 `date / title / description` 对应现有 timeline 事件模型。AI 只填这三个，`child` 保持 null。

### Map-3D — AI 搜索格式

```json
{
  "extracted": {
    "locationEvents": [
      {
        "locationName": "王家村茶叶加工厂",
        "eventTitle": "茶叶加工厂投产",
        "description": "首座标准化茶叶加工厂建成投产，日处理鲜叶2吨",
        "_source": "王家村产业报告.pdf"
      }
    ]
  }
}
```

不包含坐标——AI 只负责搜事件，用户参考搜索结果后手动去地图上放置标记。

### 资料来源（"查看"按钮）

`_source` 是文件名。前端匹配 `dossier.collected.materials` 中对应 `name` 的材料，取其 `url`，`window.open(url)` 新标签页打开。

## 交互设计

### Timeline（弹窗选择器模式）

```
属性面板点击「✨ AI 填充」
  → 弹出 AiFillSelector（timeline 模式）
  → 展示输入区：意图描述（可选）
  → 点击「✨ 搜索」
  → loading → AI 从材料中提取时间事件
  → 展示候选事件列表（date · title · description），每条带勾选框 + 「📄 查看」按钮
  → 用户勾选想加入的事件
  → 点击「填入 N 项」→ 追加到 timeline.events 末尾
  → 弹窗关闭
```

- 每条事件默认勾选
- 「📄 查看」→ `window.open(材料url)`
- 支持「🔄 重新搜索」
- 填入方式：追加到现有事件列表末尾（不替换已有事件）
- AI 填入的事件 `child` 为 null

### Map-3D（数据搜索工具模式）

```
属性面板点击「🔍 AI 搜索」
  → 弹出 AiFillSelector（map-3d 模式）
  → 输入区：意图描述（可选）
  → 点击「🔍 搜索」
  → loading → AI 从材料中提取地点事件
  → 展示结果列表（locationName · eventTitle · description），每条带「📄 查看」按钮
  → 无勾选框、无 footer 按钮
  → 用户手动查看结果，参考信息去地图上放置标记
```

- 结果做会话级缓存：同一 dossierId 不重复请求
- 弹窗可随时关闭，结果保留在缓存中，下次打开直接展示
- 「🔄 重新搜索」清除缓存重新请求
- 切换档案时清除缓存

## Prompt 设计

在 `EXTRACT_SYSTEM` 中 `### text（文本）` 段之后新增：

### timeline（时间轴）

```
### timeline（时间轴）
从材料中搜索带有时间节点的事件。每个事件必须包含时间标识、标题和简要描述。

输出格式：
{
  "extracted": {
    "events": [
      {
        "date": "时间标识",
        "title": "事件标题（4-12字）",
        "description": "简要描述（20-60字）",
        "_source": "来源文件名"
      }
    ]
  }
}

规则：
- date 可以是具体年份（"2020年"）、年月（"2020年3月"）、季节（"2020年春"）或时期（"脱贫攻坚期间"）
- 只提取材料中明确提及的时间事件，不编造
- 事件按时间从早到晚排列
- 没有时间信息的事件不提取
```

### map-3d（3D 地图）

```
### map-3d（3D 地图）
从材料中搜索与具体地点相关的事件，用于在地图上标注。

输出格式：
{
  "extracted": {
    "locationEvents": [
      {
        "locationName": "地点名称",
        "eventTitle": "事件标题（4-12字）",
        "description": "简要描述（20-60字）",
        "_source": "来源文件名"
      }
    ]
  }
}

规则：
- locationName 是事件发生的地点，尽可能精确（如"王家村茶叶加工厂"而不只是"王家村"）
- 只提取材料中明确提及地点的事件
- 同一地点多个事件分别列出
```

`## 规则` 段追加：

```
- 对于 timeline：只提取材料中明确提及时间的事件，按时间排序
- 对于 map-3d：只提取材料中明确提及地点的事件，包含尽可能精确的地点名称
```

## 改动范围

| 文件 | 改动 |
|---|---|
| `server/services/prompts/builderAiPrompt.js` | `EXTRACT_SYSTEM` 新增 timeline / map-3d 段；规则段追加两条 |
| `server/services/builderAiService.js` | `extractForComponent` 白名单加 `timeline` / `map-3d`；新增 normalize 逻辑 |
| `server/routes/builderAi.js` | 已透传 `componentType`，无需改动 |
| `src/modules/builder/services/aiDataPipeline.js` | 类型扩展；map-3d 独立缓存 key |
| `src/modules/builder/editor/AiFillSelector.vue` | 新增 timeline 模式（勾选+填入）、map-3d 模式（纯列表+缓存+无 footer） |
| `src/modules/builder/editor/PropertyPanel.vue` | AI 按钮对 timeline / map-3d 可见；`onAiFillApply` 新增对应分支 |

## 边界 & 兜底

### 通用

| 场景 | 处理 |
|---|---|
| 材料中无匹配事件 | AI 返回空数组，展示「未找到匹配的事件，请检查材料或调整搜索描述」 |
| AI 调用失败 | `source: 'error'`，展示错误信息 + 重试提示 |
| 材料无文本内容 | 返回 `empty` |

### Timeline 专属

| 场景 | 处理 |
|---|---|
| 用户已有时事件 + AI 新增 | AI 填入的事件追加到 `events` 末尾，不覆盖已有 |
| AI 返回的 date 和 title 均为空 | normalize 阶段过滤掉 |
| 重复事件 | 不做去重（用户可手动删除） |

### Map-3D 专属

| 场景 | 处理 |
|---|---|
| 缓存命中 | 跳过请求，直接展示上次结果 |
| 切换档案 | 清除缓存 |
| 关闭弹窗后重新打开 | 从缓存恢复，无需重新搜索 |
| 「🔄 重新搜索」 | 清除缓存 + 重新请求 |

## 不变

- chart / text / datatable 的 AI 填充流程不变
- aiPolish 流程不变
- 现有 `timelinePrompt.js`（村庄历史沿革生成）不变——那是独立的 AI 生成能力，与此 AI 填充互补
- 缓存策略：chart / text / datatable 的缓存逻辑不受影响
- 错误兜底三级范式（`source: 'ai'|'empty'|'error'`）不变

## 验证标准

- [ ] Timeline：属性面板点 AI 填充 → 弹窗 → 搜索 → 勾选事件 → 填入后 `events` 列表增加对应条目
- [ ] Timeline：填入的事件 date / title / description 正确，child 为 null
- [ ] Timeline：「📄 查看」→ 新标签页打开对应材料
- [ ] Map-3D：属性面板点 AI 搜索 → 弹窗 → 搜索 → 展示地点事件列表（无勾选框、无 footer）
- [ ] Map-3D：关闭弹窗再打开 → 缓存命中，直接展示上次结果
- [ ] Map-3D：「📄 查看」→ 新标签页打开对应材料
- [ ] 两个组件的 AI 按钮只在对应组件选中时出现在属性面板标题栏
- [ ] AI 失败 / 空结果 → 展示友好提示
