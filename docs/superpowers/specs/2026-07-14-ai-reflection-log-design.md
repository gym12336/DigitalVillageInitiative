# AI 反思日志 — 设计规格

## 目的

记录每个开发日 AI 辅助开发的真实过程，用于：
- 证明开发者在 AI 辅助下的实际参与度和修改量
- 为老师/评审提供可查阅的逐日开发记录
- 积累 AI 使用经验，优化后续协作方式

## 存放位置

在 `docs/superpowers/` 下新建 `reflections/` 目录，与 `specs/`、`plans/` 并列：

```
docs/superpowers/
├── specs/
├── plans/
└── reflections/          ← 新增
    └── YYYY-MM-DD-ai-reflection.md
```

文件命名规则：`YYYY-MM-DD-ai-reflection.md`

## 文件结构

每个文件包含三个部分：

### Part 1：标题

```markdown
# AI 反思日志 YYYY-MM-DD
```

### Part 2：功能记录表格

| 列名 | 填写内容 |
|------|---------|
| 功能点 | 简短功能描述，可关联 spec/plan 文件名 |
| 我问了什么 | 对 AI 提的需求、问题、关键提示词要点 |
| AI 给了什么 | AI 输出概况（方案思路/代码结构/建议要点），不需要贴全文 |
| 我改了什么 | 在 AI 输出基础上做的实质性修改、调整、补充 |

### Part 3：今日小结

一段话（3-5 句）总结：
- 当天 AI 的整体表现（哪些做得好、哪些不行）
- 自己在 AI 输出之上做了多少修改工作
- 学到或注意到的点

## 写入时机

- 每次与 AI 交互完成一个任务后，立即在该日文件中追加一行
- 当天首次写入时新建文件（命名 `YYYY-MM-DD-ai-reflection.md`）
- 每天一个文件，跨天自动切换新文件
- 当天没有 AI 辅助开发则跳过

## 示例

```markdown
# AI 反思日志 2026-07-14

| 功能点 | 我问了什么 | AI 给了什么 | 我改了什么 |
|--------|-----------|------------|-----------|
| map3d 拖拽平移 ([[2026-07-13-map3d-drag-pan-design]]) | 让 AI 实现 canvas pointerdown/pointermove/pointerup 拖拽逻辑 | 给出了完整事件处理代码，用 absolute 定位移动元素 | 改用 CSS transform 代替 absolute（性能更好）；加 3px 移动阈值防误触；加 ESC 取消拖拽 |
| 预览路由迁移 | 把 blob URL 预览改成 hash 路由 | 给了 router 改造方案和 PreviewStage 组件骨架 | 调整了路由参数结构；加类型约束；处理了 SiteHeader/SiteFooter 隐藏逻辑 |

## 今日小结
今天主要用 AI 推进 map3d 的两个功能。AI 在方案设计层面帮助很大，给出的代码骨架方向正确，但具体实现基本都需要根据项目现有模式和性能要求调整。大约 40% 初始代码来自 AI，60% 的修改和调试由自己完成。拖拽的那个 3px 阈值 AI 没想到，是自己加上去的——细节还是要靠自己。
```

## 约束

- 一个文件只记录一天
- 表格为核心，务必填写完整
- 小结要真实，不夸大也不贬低 AI 的作用
- 文件放在 `docs/superpowers/reflections/` 目录下
