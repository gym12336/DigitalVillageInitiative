# 乡村实践模块完善 + 与乡村百科串联

## 背景与现状诊断

乡村实践现在是**三个互不咬合的碎片**：

1. **公开成果页 `/practice`**(PracticeView.vue)——全静态假数据(`practice-data.json` 的 highlights/people/videos/results),关键动作都是占位:`openResult`→"详情页即将上线"、`onUpload`→"请登录后上传成果"。
2. **真实工作台 `/practice/mine`**——TeamsView(队伍墙)→ TeamWorkbench(档案列表 + 三阶段)→ StagePlan/StageTrack/StageBuilder。产出真实 SQLite dossier,但**队伍做的真实成果永远流不到公开页**。
3. **乡村百科 `/villages`**——VillageDetailView 已有"该村实践成果"板块(第 273-282 行),但它筛的是 `practice-data.json` 的假数据(第 754 行按村名匹配),`goPractice()` 只是跳 `#/practice`。

**根因:数据孤岛。** dossier 的"目标地"是纯文本手填(`NewPracticeView.vue:20`,存 `dossier.village` / `plan.targetVillage`),跟百科村庄库零外键关联。所以既没法"从村庄看到它的实践",也没法"把真实成果发布出去"。

## 已确认的决策

- **村庄关联**:选村但不强制——建档时提供百科选村入口(存 `villageId`),同时保留纯文本手填兜底。
- **成果发布**:加「发布」动作——实践后(builder 阶段)队伍一键发布到公开长廊;公开页 + 村庄详情页读**真实已发布档案**,假数据降级为空态兜底。
- **推进**:先出完整方案(本文档)→ 审批后分阶段实现。

## 目标架构:一条闭环

```
建档选村(villageId) → 三阶段工作台 → 实践后发布 → 公开成果长廊 + 村庄详情"该村实践成果"
         ↑                                                    ↓
         └──────────── 村庄详情页"在此发起实践"入口 ←──────────┘
```

## 数据模型改动

### dossier(payload JSON,无需硬迁移)
`createDossier` / `normalizeDossier`(dossier.js)新增字段:
- `villageId: ''` —— 关联百科村庄 id(可空,手填时为空)
- `published: false` —— 是否已发布到公开长廊
- `publishedAt: ''` —— 发布时间
- `cover: ''` —— 成果封面(发布时选,缺省取村庄封面或首图)

### 后端 dossiers 表(schema.sql)
`payload` 已整存 JSON,`villageId`/`published` 随 payload 落库即可,**但**公开长廊要跨队查询"所有已发布成果",需要能被高效筛选:
- 加冗余列 `village_id TEXT DEFAULT ''`、`published INTEGER DEFAULT 0`、`published_at TEXT DEFAULT ''`(与 title/stage 一样从 payload 提升)
- 加索引 `idx_dossiers_published ON dossiers(published, published_at)`
- 幂等 `ALTER TABLE ... ADD COLUMN`(migrate.js 里已有加列模式)

### villages.practices 计数
现为静态值。发布/撤销发布时同步 `UPDATE villages SET practices = practices ± 1`,让计数变成真实聚合。

## 后端 API 改动

1. **`GET /api/dossiers/published`**(新,免登录)——公开长廊数据源。支持 `?villageId=` 筛某村、`?limit=`、关键词/类型筛选。返回发布快照(title/cover/village/topic/highlights 摘要)。
2. **`POST /api/dossiers/:id/publish`** / **`DELETE .../publish`**(需登录,限本队)——发布/撤销,写 `published` 列 + 同步村庄计数。
3. **`GET /api/villages/:id`** 已返回 practices;详情页改调 `GET /api/dossiers/published?villageId=` 拿真实成果。

## 前端改动(分阶段)

### 阶段 A:村庄关联(选村组件 + 建档打通)
- 新增 `VillagePicker.vue`(practice/mine):搜索百科村庄库(复用 `fetchAllVillages`),选中回填 `{ villageId, village, province }`;支持"找不到?手填"降级。
- `NewPracticeView.vue`:目标地字段换成 VillagePicker;`addDossier` 传 `villageId`。
- `dossier.js`:`createDossier`/`normalizeDossier`/`loadDossiers` 带上 `villageId`。
- 工作台档案卡(TeamWorkbench.vue:65)的 📍 村名:有 `villageId` 时变成可点链接 → 跳百科村庄详情。

### 阶段 B:实践后发布
- `StageBuilder.vue`:加"发布成果"区块——填/确认标题+封面+一句话亮点,调 `publish` API。已发布显示状态 + "撤销发布"。
- 发布前校验:至少有综述或若干采集数据,避免发空成果。

### 阶段 C:公开页接真实数据
- `PracticeView.vue`:成果列表(results)改读 `GET /api/dossiers/published`;`openResult` 跳真实成果详情(或先展开卡片摘要)。假数据保留为无发布时的空态占位。
- 头条 highlights 从最新发布成果动态取。

### 阶段 D:村庄详情双向打通
- `VillageDetailView.vue`:`relatedResults`(第 752 行)改读 `GET /api/dossiers/published?villageId=`;卡片点击跳真实成果。
- 加"在此发起实践"入口:登录队员点击 → 跳 `/practice/mine`(带 villageId 预填),形成"看村 → 做实践 → 成果回流该村"闭环。

## 验证策略

- **纯函数测试**:`createDossier`/`normalizeDossier` 带 villageId/published 字段的默认值与兼容旧档案(补空不覆盖)。
- **黄金测试**:发布/撤销的 API 契约(published 列翻转 + 村庄计数 ±1,单事务)。
- **组件测试**:VillagePicker 选中回填、手填降级;PracticeView 空态兜底。
- 每阶段跑 `npx vitest run` 相关用例 + `npm run build`;完成后跑全量。
- 全程行为兼容:旧档案无 villageId 照常打开渲染不崩。

## 分阶段落地顺序(建议)

A(村庄关联)→ B(发布)→ C(公开页)→ D(村庄详情回流)。每阶段独立可用、独立验证、独立提交。A 是地基(数据模型),必须先行;C/D 依赖 B 的发布数据。

## 不做 / 边界

- 不做成果审核工作流(发布即公开,后续需要再加)。
- 不动 builder 大屏搭建本身逻辑,只在其外层加发布入口。
- 不改 voice/goods/guide 等其它栏目。
- practice-data.json 假数据保留作空态兜底,不删除(避免全空页面)。
