# 测试强化设计 · 覆盖率 85%+ 含异常路径与并发测试

- 作者：gym + Claude
- 日期：2026-07-14
- 目标：statement 覆盖率 ≥85%，覆盖核心逻辑层，含异常路径与并发测试
- 当前基线：64 个测试文件，493 个用例，485 通过 / 8 失败，零覆盖率配置

---

## 1. 范围界定

覆盖率统计限定核心逻辑层，排除模板、路由薄层、启动脚本、配置文件：

**纳入（三层）：**

| 层 | 路径 | 文件数 |
|----|------|--------|
| server/lib | `server/lib/*.js` | 11 |
| server/services | `server/services/*.js` | 15 |
| 前端 logic | `src/lib/*.js` + `src/modules/practice/mine/*.js` + `src/modules/builder/editor/*.js`（纯 JS，不含 `.vue`） | ~20 |

**排除：**
- `.vue` 文件 — 模板与样式无法被 v8 准确度量 statement 覆盖率
- `server/routes/` — 路由薄层，逻辑在 service 层
- `server/index.js`、`server/app.js`、`server/db/` — 启动/迁移/连接脚本
- 配置文件、纯数据文件

---

## 2. 覆盖率工具搭建

### 2.1 安装与配置

```bash
npm install --save-dev @vitest/coverage-v8
```

`vitest.config.js` 新增 `test.coverage`：

```js
test: {
  environment: 'jsdom',
  globals: true,
  coverage: {
    provider: 'v8',
    include: [
      'server/lib/**/*.js',
      'server/services/**/*.js',
      'src/lib/**/*.js',
      'src/modules/practice/mine/**/*.js',
      'src/modules/builder/editor/**/*.js',
    ],
    exclude: [
      '**/*.vue',
      '**/__tests__/**',
      '**/node_modules/**',
      '**/*.test.js',
    ],
    reporter: ['text', 'text-summary', 'html', 'lcov'],
    reportsDirectory: './coverage',
    thresholds: {
      statements: 85,
    },
  },
}
```

### 2.2 运行命令

```bash
npx vitest run --coverage
```

覆盖率报告输出到 `coverage/`（HTML + lcov + text-summary），加入 `.gitignore`。

---

## 3. 三层补测策略

按先易后难推进，每层先跑基线覆盖率再补：

### 3.1 第一层：server/lib（目标 90%+ statements）

11 个文件，当前有测试覆盖的约 6 个。优先补无测试文件，再补测试不足文件的异常路径。

| 文件 | 现状 | 补测项 |
|------|------|--------|
| `deepseek.js` | 无独立测试 | 4 用例：chatJSON 正常返回 / 无 key 抛 NoKeyError / 超时抛错 + 重试 / 返回非 JSON 抛 DeepseekError |
| `elevation.js` | 无测试 | 3 用例：fetch mock 正常 / 超时兜底 / API 返回错误码 |
| `genId.js` | 无测试 | 3 用例：生成唯一 ID / 长度固定 / 连续调用不重复 |
| `inviteCode.js` | 无测试 | 4 用例：生成可校验 / 过期校验失败 / 篡改校验失败 / UUID 生成 |
| `planTemplate.js` | 无测试 | 3 用例：生成默认模板 / 含 metrics / 空参数 |
| `fileText.js` | 已有但缺异常路径 | 补：空 buffer / 未知扩展名 / mammoth 抛错兜底 |
| `rateLimiter.js` | 已有但缺并发场景 | 补：并发 acquire（移至并发测试文件） |
| `token.js` | 已有 | 补：过期 token 校验 |
| `validate.js` | 已有 | 补：非英文输入 / SQL 注入 pattern |
| `planSchema.js` | 已有较全 | 补：深层嵌套非法结构 |
| `webSearch.js` | 已有较全 | 无需补 |

### 3.2 第二层：server/services（目标 85%+）

15 个文件，已有测试的约 8 个。重点补无测试文件，依赖注入 mock（不真调 DB/LLM/FS）。

| 文件 | 现状 | 补测项 |
|------|------|--------|
| `aiContentService.js` | 无测试 | 5 用例：generateIntro / generateFacts / generateTags / 无 LLM key 兜底 / AI 返回非 JSON |
| `practiceSummaryService.js` | 无测试 | 4 用例：正常综述生成 / 空指标 / 空人物 / LLM 不可用兜底 |
| `imageDescribeService.js` | 已有部分 | 补：非图片输入 422 / LLM 视觉不可用 → available:false |
| `villageService.js` | 已有部分 | 补：分页边界 page=0 → 默认 page=1 / pageSize≤0 / 标签聚合空表 / rowToVillage JSON 字段为 null |
| `mediaService.js` | 已有 | 补：空文件名 / 超大 size（0 字节） |
| `dossierService.js` | 已有 | 补：不存在的 dossierId → 404 / 非 owner 更新 → 403 |
| `planService.js` | 已有 | 补：空方案 / 方案无 phases |
| `builderService.js` | 已有部分 | 补：不存在的 docId / 超大 body |
| `searchService.js` | 已有 | 补：空 query / 含特殊字符 query |
| `zipImportService.js` | 已有较全 | 无需补 |
| `practiceExtractService.js` | 已有较全 | 无需补 |
| `userService.js` | 已有 | 无需补 |
| `teamService.js` | 已有 | 无需补 |
| `worksService.js` | 已有 | 补：未知 work id |
| `voiceService.js` | 无测试 | 4 用例：创建/列表筛选/更新状态/未知 id |

### 3.3 第三层：前端 logic（目标 80%+）

纯 `.js` 文件，不包含 `.vue` 组件模板。

| 文件 | 现状 | 补测项 |
|------|------|--------|
| `src/lib/villageResources.js` | 需确认 | 补边界 |
| `src/lib/encyclopedia.js` | 已有但非全覆盖 | 补：空列表 / 单元素 / 深层嵌套 |
| `src/modules/practice/mine/extract.js` | 无测试 | 4 用例：正常抽取 / 空文本 / LLM 错误 / 去重 |
| `src/modules/practice/mine/dossier.js` | 部分 | 补：空档案 / 仅前值 / 仅后值 |
| `src/modules/practice/mine/planGen.js` | 部分 | 补：无目标村 / API 失败 |
| `src/modules/practice/mine/retrieval.js` | 部分 | 补：0 结果 / source 过滤 |
| `src/modules/practice/mine/sources.js` | 无测试 | 3 用例：平台检索 / 网络搜索 / 合并来源 |
| `src/modules/practice/mine/mediaApi.js` | 部分 | 补：超时 / 413 响应 |
| `src/modules/builder/editor/stageEditor.js` | 部分 | 补：空画布 / 越界操作 |
| `src/modules/builder/editor/layoutBoxEngine.js` | 无测试 | 3 用例：布局计算 / 碰撞检测 / 空 children |
| `src/modules/builder/editor/sensorRenderer.js` | 无测试 | 3 用例：正常渲染 / 空数据 / 单 sensor |

---

## 4. 并发测试设计

新建独立文件 `src/__tests__/concurrency.test.js`，包含 API 级和单元级并发测试。

### 4.1 API 级并发（supertest + Promise.all）

用 `:memory:` SQLite，每个场景创建独立的 app 实例，测试间隔离。

| 场景 | 验证点 | 方法 |
|------|--------|------|
| 并发注册同用户名 | 只有一个 201，其余 409 | 5 个请求同时 `POST /api/auth/register` 同名 |
| 并发上传文件到同 dossier | 全部 201，文件不重名 | 10 请求同时 `POST /api/practice/media` |
| 并发 GET 村庄列表 | 全部 200，结果一致 | 20 请求同时 `GET /api/villages` |
| 同 token 并发鉴权接口 | 无 401，token 未失效 | 5 请求同时打到不同需鉴权接口 |

### 4.2 单元级并发（vi.fn + Promise.all + 共享对象）

| 场景 | 验证点 | 方法 |
|------|--------|------|
| 令牌桶并发 acquire | 不超发、队列按序 drain | `TokenBucket` 单例，50 并发 acquire，断言实际执行 token 数 ≤ 桶容量 |
| LRU 缓存并发读写 | 同一 key 只算一次 | mock 昂贵函数，3 并发 `getOrCompute` 同 key，断言 expensive 只调 1 次 |
| AI 抽取并发调用 | 限流合并、无竞态 | `extractFromText` 同文本 3 并发，断言结果一致 |

### 4.3 设计原则

- API 并发测试用内存 DB（`:memory:`）隔离，不碰真实文件
- 所有并发场景用 `Promise.allSettled` 收结果再断言
- 断言聚焦并发安全：无死锁、无数据错乱、无不一致
- 每个并发测试独立跑，不依赖顺序

---

## 5. 异常路径覆盖率要求

每个补测的文件至少覆盖以下异常路径中的 3 个：

1. **空/null/undefined 输入** — 函数不抛或抛预期错误
2. **网络/IO 失败** — 依赖外部服务的 mock reject
3. **超时** — AbortController / timeout 路径
4. **格式非法** — 非预期 JSON 结构、非标准编码
5. **并发竞态** — 共享状态在并发下的安全性

已在现有测试中大量覆盖的异常路径（如 `practiceExtractService` 的 LLM 兜底、`zipImportService` 的损坏 zip/空包/ZIP 炸弹）不重复补，但会在覆盖率报告中验证是否计入。

---

## 6. 推进行程

| 顺序 | 步骤 | 预计新增用例 |
|------|------|-------------|
| 1 | 安装 `@vitest/coverage-v8` + 配置 | 0 |
| 2 | 跑基线覆盖率 → 拿到各文件 statement% | 0 |
| 3 | 第一层补测 server/lib | ~30 |
| 4 | 第二层补测 server/services | ~35 |
| 5 | 第三层补测前端 logic | ~25 |
| 6 | 并发测试文件 | ~10 |
| 7 | 修 8 个现有失败测试 | 0 |
| 8 | 终局覆盖率验证 + 调优到 85%+ | ~10 |

预计总新增用例：~100-110 个（从 493 → ~600）

---

## 7. 忽略清单（不计入覆盖率目标）

以下文件/目录不纳入 statement 覆盖率统计，仍可保留现有测试：

- `server/routes/` — 已有关联测试，但路由层逻辑薄，不计覆盖率目标内
- 所有 `.vue` 文件 — v8 对 SFC 模板/样式行计量不准
- `scripts/` — 构建脚本，不在运行时
- `server/db/` — 迁移与连接脚本
- `server/index.js`、`server/app.js` — 入口与工厂函数
