# 村庄封面AI生成系统 — 设计文档

**日期**: 2026-07-27
**状态**: 设计中
**关联**: [[2026-07-05-shuxiang-ai-topic-design]] [[数乡后端化]]

---

## 1. 问题与目标

### 现状
- 221个村庄（前端6 + 后端215），`cover`字段全部为空
- VillageCard.vue fallback 仅显示村名首字 + 绿色渐变（`linear-gradient(135deg, #2d5a27, #5a8a4f)`）
- VillageDetailView、VillageListView、MediaView 同样缺乏视觉内容
- 视觉单调，用户体验差

### 目标
- 为全部村庄提供封面图，**零版权风险**
- 建立三级封面体系：**队伍实拍 > AI生成 > SVG兜底**
- 支持后续队伍实地拍摄后上传替换
- 管理后台可审核、批量生成、逐张替换

---

## 2. 三级封面体系

```
L1 队伍实拍 (cover_source='upload')
  → 实践队员上传真实照片 → 管理员审核通过 → 替换为封面
  ↓ 降级（暂无实拍或审核未通过）
L2 AI生成 (cover_source='ai')
  → 后台批量调用DALL·E根据村庄数据生成 → 管理员确认后入库
  ↓ 降级（生成失败或尚未生成）
L3 SVG插画 (cover_source=null)
  → 前端根据村庄type动态渲染矢量占位图
```

**优先级规则**: 前端渲染时，`cover_source='upload'` > `cover_source='ai'` > 无cover时渲染SVG

---

## 3. 系统架构

```
┌──────────────┐    ┌──────────────────┐    ┌─────────────────┐
│ 管理面板      │───▶│ POST /api/admin/  │───▶│ DALL·E API      │
│ CoverManager  │    │   covers/generate │    │ (付费生成)      │
│ (Vue SFC)     │◀───│   covers/approve  │◀───│                 │
└──────────────┘    │   covers/reject   │    └─────────────────┘
                    └────────┬─────────┘
                             │
┌──────────────┐    ┌────────▼─────────┐    ┌─────────────────┐
│ 实践工作台    │───▶│ POST /api/        │    │ public/images/  │
│ UploadPanel  │    │   covers/submit   │───▶│   villages/     │
│ (上传候选)    │    │ (队员投稿)        │    │ {id}_cover.webp │
└──────────────┘    └──────────────────┘    └─────────────────┘
```

---

## 4. 数据库变更

### 4.1 villages 表新增字段

```sql
ALTER TABLE villages ADD COLUMN cover_source TEXT NOT NULL DEFAULT '';
-- 值: '' (无), 'ai' (AI生成), 'upload' (队伍实拍审核通过)

ALTER TABLE villages ADD COLUMN cover_updated_at TEXT NOT NULL DEFAULT '';
-- ISO 时间戳，记录封面最近一次变更
```

### 4.2 新表: cover_submissions（投稿审核队列）

```sql
CREATE TABLE IF NOT EXISTS cover_submissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  village_id   TEXT NOT NULL REFERENCES villages(id),
  url          TEXT NOT NULL,                  -- 上传后的图片路径
  submitter    TEXT NOT NULL,                  -- 上传者 display_name
  team_name    TEXT NOT NULL DEFAULT '',       -- 所属实践队
  team_id      INTEGER,                        -- 队伍ID（可空）
  status       TEXT NOT NULL DEFAULT 'pending', -- 'pending'|'approved'|'rejected'
  review_note  TEXT NOT NULL DEFAULT '',        -- 审核备注/驳回理由
  reviewed_by  TEXT NOT NULL DEFAULT '',        -- 审核人
  created_at   TEXT NOT NULL,
  reviewed_at  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cover_submissions_village ON cover_submissions(village_id);
CREATE INDEX IF NOT EXISTS idx_cover_submissions_status ON cover_submissions(status);
```

---

## 5. Prompt生成策略

### 5.1 风格-类型映射

| 村庄类型 | 推荐风格 | DALL·E prompt 模板 |
|---------|---------|-------------------|
| 古村落 | 纪实摄影 | `documentary photography of {fullName}, ancient traditional Chinese village, historic stone architecture, cobblestone paths, warm natural light, rural Hubei Province, 4K, photorealistic` |
| 茶文化 | 航拍 | `aerial drone photography of {fullName}, terraced tea plantations on rolling hills, morning mist over tea fields, traditional tea culture village, golden hour lighting, Hubei Province, 4K` |
| 民族村寨 | 纪实摄影 | `documentary photography of {fullName}, traditional Tujia/Miao ethnic minority village, wooden stilt houses (diaojiaolou), mountain backdrop, vibrant cultural details, Hubei Province, 4K` |
| 农旅融合 | 航拍 | `aerial view of {fullName}, rural tourism village surrounded by farmlands and orchards, golden wheat fields, peaceful countryside, eco-tourism destination, Hubei Province, 4K` |
| 文旅基础/默认 | 新中式插画 | `Chinese ink wash painting style illustration of {fullName}, elegant village scenery with traditional architecture, watercolor texture, artistic composition, warm earth tones, elegant simplicity` |

### 5.2 生成参数

- **模型**: DALL·E 3 (1024×1024)
- **出图后处理**: sharp 压缩为 800×600 WebP (质量80)，目标文件大小 < 100KB
- **命名规则**: `public/images/villages/{village_id}_cover.webp`
- **DB写入**: cover=路径, cover_source='ai', cover_updated_at=当前时间

### 5.3 批量生成控制

- 默认并发: 3 张/批（避免API限流）
- 支持断点续传：跳过已有 `cover_source='ai'` 的村庄
- 强制重新生成：管理员指定村庄单独重生成

---

## 6. API 设计

### 6.1 管理端（需要管理员权限）

```
POST   /api/admin/covers/generate
  请求: { villageIds?: string[], force?: boolean }
  说明: 不传villageIds则全部无cover村庄；force=true覆盖已有AI封面
  返回: { taskId, total, status: 'started' }

GET    /api/admin/covers/generate/:taskId/status
  返回: { taskId, completed, total, results: [{villageId, url, error?}] }

POST   /api/admin/covers/approve
  请求: { submissionId: number }
  说明: 审核通过投稿 → 更新village.cover + cover_source='upload'
  返回: { ok: true }

POST   /api/admin/covers/reject
  请求: { submissionId: number, note: string }
  说明: 驳回投稿，填写理由
  返回: { ok: true }

GET    /api/admin/covers/submissions
  查询: ?status=pending|approved|rejected&village_id=xxx
  返回: { submissions: [...] }
```

### 6.2 队员端（已登录用户）

```
POST   /api/covers/submit
  请求: { villageId: string, file: File }
  说明: 队员上传实拍照片，标记为封面候选
  返回: { submissionId, status: 'pending' }

GET    /api/covers/my-submissions
  返回: { submissions: [...] }  // 当前用户的所有投稿及审核状态
```

---

## 7. 前端变更

### 7.1 新增文件

| 文件 | 说明 |
|------|------|
| `src/modules/admin/CoverManager.vue` | 封面管理面板（三Tab: 全部村庄/待审核/AI生成） |
| `src/modules/admin/routes.js` | 管理后台路由 `/admin/covers` |

### 7.2 修改文件

| 文件 | 变更 |
|------|------|
| `src/components/VillageCard.vue` | SVG fallback 增强（根据type渲染不同插画）|
| `src/modules/practice/mine/UploadPanel.vue` | 新增"封面候选"上传入口 |
| `server/db/schema.sql` | 新增字段 + cover_submissions表 |
| `server/db/migrate.js` | 新增 migration 步骤 |

### 7.3 VillageCard SVG Fallback 设计

当 `cover` 为空时，不再只显示一个汉字，而是根据村庄 `type` 渲染对应的矢量场景：

```
古村落   → 黛瓦屋顶剪影 + 石板路 + 暖黄色天光
茶文化   → 层叠茶园弧线 + 晨雾 + 浅绿色调
民族村寨 → 吊脚楼剪影 + 山峦 + 土黄色调
农旅融合 → 田地格纹 + 果树 + 金黄色调
默认     → 山水剪影 + 村庄图标 + 暖绿色调（现有主题色）
```

使用内联 `<svg>` 标签，零额外请求，即时渲染。

### 7.4 管理面板 UI（CoverManager.vue）

三Tab布局：
1. **全部村庄** — 卡片网格展示所有村庄当前封面，显示来源标签（🤖AI / 📸实拍 / 🎨兜底）
2. **待审核** — 队伍投稿队列，每张图显示上传者/队伍/时间，通过/驳回按钮
3. **AI生成** — 批量生成按钮 + 进度条 + 预览网格

---

## 8. 文件清单总览

```
🆕 server/services/coverService.js      — Prompt引擎 + DALL·E调用 + 图片存储
🆕 server/routes/coverRoutes.js         — /api/covers/* + /api/admin/covers/*
🆕 src/modules/admin/CoverManager.vue   — 封面管理面板
🆕 src/modules/admin/routes.js          — 管理后台路由注册
✏️ server/db/schema.sql                 — ALTER + 新表
✏️ server/db/migrate.js                 — migration
✏️ src/components/VillageCard.vue       — SVG fallback增强
✏️ src/modules/practice/mine/UploadPanel.vue — "封面候选"入口
✏️ server/index.js                      — 注册 /api/covers 路由
```

---

## 9. 风险与限制

- **DALL·E API费用**: 221张约 $5-10，一次性投入
- **生成质量不稳定**: 管理面板支持逐张重新生成
- **中国乡村题材**: 英文prompt可能生成不准确的建筑风格，需要调整prompt迭代
- **管理面板无现有基础**: 项目中尚无 `/admin` 路由模块，需要新建

---

## 10. 不在本期范围

- CDN/对象存储（图片量小，直接放 public/ 目录）
- 自动图片审核（人工审核即可，量不大）
- 移动端管理面板（桌面端为先）
- 封面A/B测试
