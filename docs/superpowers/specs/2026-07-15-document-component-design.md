# 资料组件（document-component）设计文档

**日期**：2026-07-15  
**状态**：待实现  
**分支**：feat/builder-websearch-theme

---

## 1. 概述

新增 `document` 类型的资料组件。它是一个单槽位容器组件（外观与 layout-box 一致），除了装入一个小组件外，还能关联实践档案中上传的资料文件（doc、pdf 等）。在预览页点击组件标题栏的按钮后，在新标签页打开关联文件。

## 2. 功能需求

1. **容器框**：只有 1 个槽位，外观与多组件框一致（可见边框，圆角，浅色背景）
2. **槽位限制**：只能装入叶子组件（text、image、chart、agri-sensor、datatable），不可嵌套 document、timeline、layout-box、flow-box、map-3d
3. **文件关联**：通过文件选择器从实践档案的 `collected.materials` 中选取文件（不限 kind，支持所有类型）
4. **预览打开**：预览页中点击标题栏文件图标 → `window.open(fileUrl)` 在新标签页打开

## 3. 数据模型

```js
{
  type: 'document',
  id: number,
  x: number,
  y: number,
  width: 800,
  height: 500,
  props: {
    title: '',       // 标题栏文字（可选）
    fileUrl: '',     // 关联文件 URL
    fileName: '',    // 文件名（标题栏展示用）
    fileKind: '',    // 文件类型（image/doc/pdf/xlsx/...），用于展示图标
    child: null,     // 子组件对象 { type, props } — 无 x/y/width/height
  }
}
```

## 4. 涉及文件

### 4.1 修改文件

| 文件 | 改动 |
|---|---|
| `src/modules/builder/editor/componentFactory.js` | 新增 `createDocumentComponent()`、更新 `createComponent` 的 switch 分支 |
| `src/modules/builder/editor/ComponentLibrary.vue` | 新增「资料」分类，添加资料组件入口 |
| `src/modules/builder/display/DisplayComponentLibrary.vue` | 同上 |
| `src/modules/builder/editor/EditorCanvas.vue` | 新增 `renderDocumentMarkup()`、支持拖入 document 组件槽位、工具栏添加按钮 |
| `src/modules/builder/editor/preview/PreviewComponent.vue` | 新增 document 类型渲染分支、标题栏+文件按钮+槽位+点击打开 |
| `src/modules/builder/editor/PropertyPanel.vue` | 新增 document 属性编辑面板（标题、文件选择器、子组件配置） |

### 4.2 新增文件

| 文件 | 说明 |
|---|---|
| `src/modules/builder/editor/DocumentFilePicker.vue` | 从实践素材选取所有类型文件（区别于 PracticeImagePicker 只过滤 image） |

### 4.3 不需要改动

- `stageEditor.js` — 组件 CRUD 完全通用，无需变更
- `layoutBoxEngine.js` — 单槽位不需要布局计算
- `builderApi.js` — 序列化/持久化无需变更
- `buildPreview.js` — 预览打开机制不变
- 后端 — 纯前端改动

## 5. 详细设计

### 5.1 componentFactory.js

```js
// 新增 export
export function createDocumentComponent(x, y) {
  return {
    type: 'document',
    x, y,
    width: 800,
    height: 500,
    props: {
      title: '',
      fileUrl: '',
      fileName: '',
      fileKind: '',
      child: null,
    },
  }
}

// createComponent 的 switch 新增分支
case 'document': return createDocumentComponent(x, y)
```

### 5.2 组件库入口

在 ComponentLibrary.vue 和 DisplayComponentLibrary.vue 的 `NATIVE_CATEGORIES` 中新增分类：

```js
{
  id: 'document',
  icon: '📄',
  name: '资料',
  items: [
    { label: '资料卡', icon: '📄', type: 'document' },
  ],
}
```

### 5.3 EditorCanvas.vue

- **工具栏**：添加 `📄 资料` 按钮，点击在画布中心添加 document 组件
- **渲染**：新增 `renderDocumentMarkup(comp)` — 标题栏（显示 title / fileName / 文件图标）+ 1 个槽位，空槽位显示"拖入组件"占位
- **拖放**：已选的 document 组件槽位支持拖入组件（类似 layout-box 的单槽位逻辑）

### 5.4 PreviewComponent.vue

- 新增 `v-else-if="component.type === 'document'"` 分支
- 布局：顶部标题栏（左边文件图标 + 文件名/标题，右边 📂 按钮）+ 下方槽位区域
- 标题栏按钮点击：`window.open(fileUrl, '_blank')`
- 槽位渲染：递归使用 `PreviewComponent`，child 数据转为标准组件 shape（x/y/width/height 由槽位尺寸计算）

### 5.5 PropertyPanel.vue

新增 document 属性面板，包含：

- 标题输入
- 文件选择器（DocumentFilePicker，默认收起状态）
- 已选文件展示（文件名 + 类型图标）
- 子组件配置（下拉选择类型 + 编辑按钮，进入子编辑视图）
- 子编辑视图复用现有的 child 编辑逻辑（chart/text/image/agri-sensor/datatable）

### 5.6 DocumentFilePicker.vue

参照 PracticeImagePicker.vue 实现，差异：

- 不过滤 `kind === 'image'`，展示所有 materials
- 每种 kind 显示对应图标（📄 doc、📊 xlsx、📝 pdf、🖼 image 等）
- 选中后回调返回 `{ url, name, kind }`

### 5.7 限制规则

**编辑器端**：拖入子组件时，校验类型。若拖入的是 document、timeline、layout-box、flow-box、map-3d，拒绝并忽略。

**属性面板**：子组件类型下拉选项只包含 text、image、chart、agri-sensor、datatable。

## 6. 测试要点

1. 资料组件创建、拖放位置、resize
2. 槽位拖入合法组件成功，拖入非法组件被拒绝
3. 文件选择器加载实践素材所有类型文件
4. 属性面板编辑标题、选择文件、配置子组件
5. 预览页渲染正确：标题栏 + 子组件 + 文件按钮
6. 预览页点击文件按钮 → 新标签页打开文件
7. 无子组件时槽位空状态展示正确
8. 无关联文件时文件按钮不可见/禁用
9. 序列化/反序列化（保存/加载）正确
10. 撤销/重做正确
