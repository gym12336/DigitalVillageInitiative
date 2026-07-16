# Bug 发现与修复记录

**记录人**：alice  
**覆盖范围**：2026-07-03 ~ 2026-07-15  

---

## 记录明细

| # | 查的模块/文件 | 问题数 | 已修复 | 主要问题和修复说明 | 检查日期 |
|---|-------------|--------|--------|------------------|---------|
| 1 | **搭建台 DB 存储**<br>`EditorCanvas.vue`、`DossierPicker.vue` | 2 | 2 | 合并后 import 冲突白屏 + 入口按钮丢失；`DossierPicker` 字符串路由未用 named routes + 缺 `update:dossierId` emit | 07-10 |
| 2 | **时间轴悬浮弹窗**<br>`timelineRenderer.js`、`PropertyPanel.vue` | 2 | 2 | 弹出层 z-index 被遮挡 + overflow 裁剪；hover 热区过大 + 切换类型 CSV 被重置 + sensor 状态色 `danger` → `error` | 07-13 |
| 3 | **缩略图拖拽平移**<br>`Map3DComponent.vue` | 1 | 1 | <3px 阈值漏实现 + ESC 未监听 + zoom≠1 时 dx/dy 未缩放 + 缺 grab 光标和 touch-action | 07-13 |
| 4 | **实践-图片选择器**<br>`PracticeImagePicker.vue` | 1 | 1 | 手动登记缺行内选文件按钮；canvas 图片可被浏览器原生拖拽；路径错误 + 缺清理/retry | 07-10 ~ 07-11 |
| 5 | **流动组件框**<br>`flowBoxComponent.js` | 1 | 1 | `_resetTimer()` 缺 autoPlay 守卫；删除子组件 activeIndex 偏移 + 切换漏 pushHistory | 07-13 |
| 6 | **桑基图**<br>`chartRenderer.js`、`ComponentLibrary.vue` | 1 | 1 | 贝塞尔曲线底部越界 + 节点查找 O(n²)→Map；ComponentLibrary chartType 漏改为 'sankey' | 07-10 |
| 7 | **图表 + 展示工作台**<br>`chartRenderer.js`、`DisplayComponentLibrary.vue`、`layout-box` | 1 | 1 | 哑铃图硬编码色值 → COLORS；DisplayComponentLibrary 对称文件漏改；layout-box padding 无法拖拽 | 07-10 ~ 07-11 |
| 8 | **预览路由迁移**<br>`buildPreview.js` | 1 | 1 | 预览 HTML 缺 `<base>` 标签图片 404；SiteHeader 和 SiteFooter 对称文件漏改只隐藏了一端 | 07-13 ~ 07-14 |

---

## 汇总

| 维度 | 数据 |
|------|------|
| 覆盖模块数 | 8 |
| 总发现问题数 | **10** |
| 总已修复数 | **10** |
| 修复率 | 100% |

---

*基于 git 提交日志 + AI 反思文档交叉验证，2026-07-15*
