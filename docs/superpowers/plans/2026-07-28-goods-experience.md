# 乡村好物状态与体验优化实施计划

> 基于设计文档：`docs/superpowers/specs/2026-07-28-goods-experience-design.md`

## 任务列表

- [x] 1. 抽取可测试的商品筛选、排序、偏好和状态动作逻辑。
- [x] 2. 修复点赞与收藏的按商品状态及本地持久化。
- [x] 3. 完善卡片信息、收藏筛选、空态和状态化行动按钮。
- [x] 4. 完善弹窗焦点管理和键盘交互。
- [x] 5. 增加单元测试并运行测试、构建和浏览器检查。

## 涉及文件

| 文件 | 改动类型 | 说明 |
|------|---------|------|
| `src/modules/goods/goodsCatalog.js` | 新增 | 商品列表和偏好纯逻辑 |
| `src/modules/goods/GoodsView.vue` | 修改 | 页面状态、交互和视觉优化 |
| `src/__tests__/goods-catalog.test.js` | 新增 | 关键逻辑单元测试 |
| `docs/superpowers/specs/2026-07-28-goods-experience-design.md` | 新增 | 设计边界与交互约定 |
| `docs/superpowers/plans/2026-07-28-goods-experience.md` | 新增 | 实施步骤与验证范围 |

## 依赖关系与范围

任务 1 是任务 2、3 的基础；任务 4 可在页面逻辑完成后独立验证；任务 5 最后执行。整体改动范围为中等，仅影响乡村好物模块。
