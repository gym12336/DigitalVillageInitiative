# 测试强化实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将核心逻辑层 statement 覆盖率从 0（未配置）提升至 85%+，含异常路径与并发测试。

**Architecture:** 安装 @vitest/coverage-v8 → 跑基线覆盖率 → 分三层补测 → 并发测试 → 修失败测试 → 终局调优到 85%+。

**Tech Stack:** Vitest 2.1 + @vitest/coverage-v8 + jsdom + supertest + @vue/test-utils

## Global Constraints

- statement 覆盖率阈值：85%
- 每个补测文件至少覆盖 3 个异常路径（空/null、网络/IO 失败、超时、格式非法、并发竞态）
- 覆盖率 include：`server/lib/**/*.js`、`server/services/**/*.js`、`src/lib/**/*.js`、`src/modules/practice/mine/**/*.js`、`src/modules/builder/editor/**/*.js`
- 覆盖率 exclude：`.vue`、`__tests__`、`node_modules`、`*.test.js`
- API 并发测试用 `:memory:` SQLite，不碰磁盘
- 保持现有测试风格：依赖注入 mock、pure function assertions

---

## Phase 1: 覆盖率基础设施

### Task 1: 安装 @vitest/coverage-v8 并配置 vitest

**Files:**
- Modify: `vitest.config.js`
- Modify: `package.json` (devDependencies + scripts)
- Modify: `.gitignore`

- [ ] **Step 1: 安装覆盖率依赖**

```bash
npm install --save-dev @vitest/coverage-v8
```

- [ ] **Step 2: 更新 vitest.config.js**

在 `test` 块中新增 `coverage` 配置。当前文件内容：

```js
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: { environment: 'jsdom', globals: true },
})
```

替换 `test: { environment: 'jsdom', globals: true }` 为：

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
        'server/db/**',
        'server/index.js',
        'server/app.js',
        'server/routes/**',
        'server/services/prompts/**',
        'scripts/**',
      ],
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      reportsDirectory: './coverage',
      thresholds: {
        statements: 85,
      },
    },
  },
```

- [ ] **Step 3: Update package.json scripts**

Add `"test:coverage": "vitest run --coverage"` to scripts:

```json
"test:coverage": "vitest run --coverage"
```

- [ ] **Step 4: 更新 .gitignore**

在 `.gitignore` 末尾追加：

```
coverage/
```

- [ ] **Step 5: 跑基线覆盖率**

```bash
npx vitest run --coverage
```

Expected: 测试全部运行，终端输出 text-summary（各文件 statement %），`coverage/` 目录生成 HTML 报告。阈值 85% 会报 warning（符合预期——还没开始补测）。

- [ ] **Step 6: 记录基线数据**

打开 `coverage/index.html`，记录每个文件的 statement % 作为基线。重点关注 0% 的文件列表。

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json vitest.config.js .gitignore
git commit -m "chore: add @vitest/coverage-v8 with 85% statement threshold"
```

---

## Phase 2: server/lib 补测（目标 90%+）

### Task 2: 补 deepseek.test.js — chatJSON + chatVision

**Files:**
- Create: `src/__tests__/server-deepseek.test.js`

**Interfaces:**
- Consumes: `chatJSON`, `chatVision`, `NoKeyError`, `DeepseekError` from `server/lib/deepseek.js`
- Produces: 9 test cases covering normal/error/timeout paths

- [ ] **Step 1: Write test file**

```js
import { describe, it, expect, vi } from 'vitest'
import { chatJSON, chatVision, NoKeyError, DeepseekError } from '../../server/lib/deepseek.js'

describe('deepseek.chatJSON', () => {
  it('正常返回 JSON → 解析为对象', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"name":"张三","age":30}' } }] }),
    })
    const result = await chatJSON({
      system: '你是助手',
      user: '我叫什么',
      apiKey: 'sk-test',
      fetch: fetchImpl,
    })
    expect(result).toEqual({ name: '张三', age: 30 })
  })

  it('无 apiKey → 抛 NoKeyError（不重试）', async () => {
    const fetchImpl = vi.fn()
    await expect(chatJSON({ apiKey: '', fetch: fetchImpl })).rejects.toThrow(NoKeyError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('fetch 不可用 → 抛 DeepseekError', async () => {
    await expect(chatJSON({ apiKey: 'sk-test', fetch: null })).rejects.toThrow(DeepseekError)
  })

  it('HTTP 非 ok → 抛 DeepseekError + 重试一次', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Internal Error' })
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Internal Error' })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl, user: 'hi' })).rejects.toThrow(DeepseekError)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('返回缺少 message.content → 抛 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: {} }] }),
    })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl })).rejects.toThrow(DeepseekError)
  })

  it('content 非合法 JSON → 抛 DeepseekError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'not json' } }] }),
    })
    await expect(chatJSON({ apiKey: 'sk-test', fetch: fetchImpl })).rejects.toThrow(DeepseekError)
  })

  it('第一次失败、第二次成功 → 返回结果', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('network reset'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
      })
    const result = await chatJSON({ apiKey: 'sk-test', fetch: fetchImpl, user: 'ping' })
    expect(result).toEqual({ ok: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

describe('deepseek.chatVision', () => {
  it('正常返回描述文本', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '一张竹编工艺照片' } }] }),
    })
    const result = await chatVision({
      prompt: '描述图片',
      imageDataUrl: 'data:image/png;base64,abc',
      apiKey: 'sk-test',
      fetch: fetchImpl,
    })
    expect(result).toBe('一张竹编工艺照片')
  })

  it('无 apiKey → 抛 NoKeyError', async () => {
    await expect(chatVision({ apiKey: '', imageDataUrl: 'data:image/png;base64,x' })).rejects.toThrow(NoKeyError)
  })

  it('缺少 imageDataUrl → 抛 DeepseekError', async () => {
    await expect(chatVision({ apiKey: 'sk-test' })).rejects.toThrow(DeepseekError)
  })
})
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/__tests__/server-deepseek.test.js
```

Expected: 9 passed

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/server-deepseek.test.js
git commit -m "test: add deepseek.js unit tests — chatJSON + chatVision normal/error/timeout paths"
```

### Task 3: 补 server-inviteCode.test.js

**Files:**
- Create: `src/__tests__/server-inviteCode.test.js`

- [ ] **Step 1: Write test file**

```js
import { describe, it, expect } from 'vitest'
import { makeInviteCode, makeUniqueInviteCode, CODE_LEN, ALPHABET } from '../../server/lib/inviteCode.js'

describe('inviteCode.makeInviteCode', () => {
  it('生成 8 位码，仅含合法字符', () => {
    const code = makeInviteCode()
    expect(code).toHaveLength(CODE_LEN)
    for (const c of code) expect(ALPHABET.includes(c)).toBe(true)
  })

  it('惰性随机源 → 确定性输出', () => {
    // 注入一个总是返回 0 的 rand，得到全 A
    const code = makeInviteCode(() => 0)
    expect(code).toBe('AAAAAAAA')
  })

  it('注入 rand 返回最大值 → 取字母表最后一个字符', () => {
    const code = makeInviteCode(() => 0.99999)
    expect(code).toHaveLength(CODE_LEN)
    // 每个字符都是最后一个字母表中的字符 '9'
    for (const c of code) expect(c).toBe('9')
  })

  it('连续调用不重复（统计意义上）', () => {
    const codes = new Set(Array.from({ length: 100 }, () => makeInviteCode()))
    expect(codes.size).toBe(100)
  })
})

describe('inviteCode.makeUniqueInviteCode', () => {
  it('无碰撞 → 首次即返回', () => {
    const exists = (c) => false
    const code = makeUniqueInviteCode(exists, () => 0)
    expect(code).toBe('AAAAAAAA')
  })

  it('前 3 次碰撞、第 4 次不撞 → 返回第 4 个', () => {
    let calls = 0
    const exists = (c) => ++calls <= 3
    const rand = () => 0.1
    const code = makeUniqueInviteCode(exists, rand, 10)
    expect(code).toBeTruthy()
    expect(calls).toBeGreaterThanOrEqual(3)
  })

  it('全部碰撞 → 抛错', () => {
    const exists = () => true
    expect(() => makeUniqueInviteCode(exists, () => 0, 5)).toThrow(/唯一邀请码/)
  })
})
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/__tests__/server-inviteCode.test.js
```

Expected: 7 passed

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/server-inviteCode.test.js
git commit -m "test: add inviteCode.js unit tests — generation, uniqueness, collision"
```

### Task 4: 补 server-planTemplate.test.js + server-genId.test.js

**Files:**
- Create: `src/__tests__/server-planTemplate.test.js`
- Create: `src/__tests__/server-genId.test.js`

- [ ] **Step 1: Write server-genId.test.js**

```js
import { describe, it, expect } from 'vitest'
import { genId } from '../../server/lib/genId.js'

describe('genId', () => {
  it('生成以 d 开头的 id', () => {
    const id = genId()
    expect(id.startsWith('d')).toBe(true)
  })

  it('固定输入 → 确定性输出', () => {
    const id = genId(1700000000000, 0.5)
    expect(id).toBe(genId(1700000000000, 0.5))
  })

  it('序列调用不重复', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => genId()))
    expect(ids.size).toBe(1000)
  })

  it('rand 为 0 → id 以 d 开头且无随机后缀', () => {
    const id = genId(999, 0)
    expect(id).toBe('d' + (999).toString(36) + '0')
  })
})
```

- [ ] **Step 2: Write server-planTemplate.test.js**

```js
import { describe, it, expect } from 'vitest'
import { generateTemplatePlan, _internals } from '../../server/lib/planTemplate.js'

describe('planTemplate.generateTemplatePlan', () => {
  it('空输入 → 返回默认模板', () => {
    const plan = generateTemplatePlan()
    expect(plan.source).toBe('template')
    expect(plan.topic).toBe('乡村综合调研')
    expect(plan.phases).toHaveLength(3)
    expect(plan.phases[0].stage).toBe('plan')
    expect(plan.metrics.length).toBeGreaterThan(0)
  })

  it('含非遗关键词 → 匹配文化选题', () => {
    const plan = generateTemplatePlan({ idea: '去学竹编手艺' })
    expect(plan.topic).toBe('非遗文化挖掘与活化')
  })

  it('含电商关键词 → 匹配产业选题', () => {
    const plan = generateTemplatePlan({ idea: '帮村民卖农产品做电商' })
    expect(plan.topic).toBe('特色产业帮扶与品牌推广')
  })

  it('含支教关键词 → 匹配教育选题', () => {
    const plan = generateTemplatePlan({ idea: '去山村支教' })
    expect(plan.topic).toBe('教育支援与课程共建')
  })

  it('含生态/旅游关键词 → 匹配生态选题', () => {
    const plan = generateTemplatePlan({ idea: '开发民宿旅游' })
    expect(plan.topic).toBe('生态旅游与可持续规划')
  })

  it('targetVillage 从 idea 中提取村名', () => {
    const plan = generateTemplatePlan({ idea: '去桃花村调研' })
    expect(plan.targetVillage).toBe('桃花村')
  })

  it('泛称「乡村/农村/山村」不当作村名', () => {
    const plan = generateTemplatePlan({ idea: '去美丽乡村看看' })
    expect(plan.targetVillage).toBe('')
  })

  it('refs 中有 village source 卡片 → 优先取卡片标题', () => {
    const plan = generateTemplatePlan({
      idea: '调研',
      refs: [{ source: 'village', title: '梧桐村' }],
    })
    expect(plan.targetVillage).toBe('梧桐村')
  })

  it('含 startDate/endDate → background 含时段', () => {
    const plan = generateTemplatePlan({ idea: '支教', startDate: '2026-08-01', endDate: '2026-08-15' })
    expect(plan.background).toContain('2026-08-01')
    expect(plan.background).toContain('2026-08-15')
  })

  it('now 传入 → generatedAt 用指定时间', () => {
    const plan = generateTemplatePlan({ now: 1700000000000 })
    expect(plan.generatedAt).toBe(new Date(1700000000000).toISOString())
  })

  it('注入 village 参数 → 用作 targetVillage 回落', () => {
    const plan = generateTemplatePlan({ village: '李家庄' })
    expect(plan.targetVillage).toBe('李家庄')
  })

  it('phases 三阶段 tasks 含 text/output/done', () => {
    const plan = generateTemplatePlan({ idea: '竹编' })
    for (const phase of plan.phases) {
      expect(phase.tasks.length).toBeGreaterThan(0)
      for (const t of phase.tasks) {
        expect(t).toHaveProperty('text')
        expect(t).toHaveProperty('output')
        expect(t.done).toBe(false)
      }
    }
  })

  it('methods 和 risks 均为数组', () => {
    const plan = generateTemplatePlan()
    expect(Array.isArray(plan.methods)).toBe(true)
    expect(Array.isArray(plan.risks)).toBe(true)
  })

  it('idea 为 null/undefined 不抛', () => {
    expect(() => generateTemplatePlan({ idea: null })).not.toThrow()
    expect(() => generateTemplatePlan({ idea: undefined })).not.toThrow()
  })

  it('refs 含空元素不抛', () => {
    expect(() => generateTemplatePlan({ refs: [null, undefined, {}] })).not.toThrow()
  })
})
```

- [ ] **Step 3: Run tests**

```bash
npx vitest run src/__tests__/server-genId.test.js src/__tests__/server-planTemplate.test.js
```

Expected: 19 passed (4 + 15)

- [ ] **Step 4: Commit**

```bash
git add src/__tests__/server-genId.test.js src/__tests__/server-planTemplate.test.js
git commit -m "test: add genId + planTemplate unit tests"
```

### Task 5: 补 server-elevation.test.js

**Files:**
- Create: `src/__tests__/server-elevation.test.js`

- [ ] **Step 1: Write test file**

```js
import { describe, it, expect, vi } from 'vitest'
import { getElevation, getElevationBatch, ElevationError } from '../../server/lib/elevation.js'

describe('elevation.getElevation', () => {
  it('坐标缺失 → 返回 null source:none', async () => {
    const r = await getElevation(null, null, { fetch: vi.fn() })
    expect(r.altitude).toBeNull()
    expect(r.source).toBe('none')
  })

  it('无任何 API key → 返回 error 信息', async () => {
    const r = await getElevation(120.1, 30.2, { amapKey: '', tencentKey: '', fetch: vi.fn() })
    expect(r.source).toBe('none')
    expect(r.error).toContain('未配置')
  })

  it('高德 API 正常返回（regeo）→ 含 address 字段', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: '1',
        regeocode: { formatted_address: '浙江省杭州市西湖区' },
      }),
    })
    const r = await getElevation(120.1, 30.2, { amapKey: 'amap-key', tencentKey: '', fetch: fetchImpl })
    expect(r.source).toBe('amap_regeo')
    expect(r.address).toBe('浙江省杭州市西湖区')
  })

  it('高德 API HTTP 错误 → 尝试腾讯 fallback', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 0, results: [{ elevation: 150 }] }),
      })
    const r = await getElevation(120.1, 30.2, { amapKey: 'a', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('tencent_map')
    expect(r.altitude).toBe(150)
  })

  it('两个 API 都失败 → 返回 error 合并信息', async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce(new Error('refused'))
    const r = await getElevation(120.1, 30.2, { amapKey: 'a', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('none')
    expect(r.error).toContain('高德')
    expect(r.error).toContain('腾讯')
  })

  it('腾讯返回 elevation=-9999 → altitude 为 null', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0, results: [{ elevation: -9999 }] }),
    })
    const r = await getElevation(120.1, 30.2, { amapKey: '', tencentKey: 't', fetch: fetchImpl })
    expect(r.source).toBe('tencent_map')
    expect(r.altitude).toBeNull()
  })
})

describe('elevation.getElevationBatch', () => {
  it('批量 5 点、并发 2 → 分 3 批', async () => {
    const points = [{ lng: 120, lat: 30 }, { lng: 121, lat: 31 }, { lng: 122, lat: 32 }, { lng: 123, lat: 33 }, { lng: 124, lat: 34 }]
    let callCount = 0
    const fetchImpl = vi.fn().mockImplementation(() => {
      callCount++
      return Promise.resolve({
        ok: true,
        json: async () => ({
          status: '1',
          regeocode: { formatted_address: 'addr' },
        }),
      })
    })
    const results = await getElevationBatch(points, { amapKey: 'a', tencentKey: '', fetch: fetchImpl, concurrency: 2 })
    expect(results).toHaveLength(5)
    expect(callCount).toBe(5)
  })

  it('某点失败 → 标记 source:error，不中断批次', async () => {
    const points = [{ lng: 120, lat: 30 }, { lng: 121, lat: 31 }]
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: '1', regeocode: { formatted_address: 'addr' } }),
      })
    const results = await getElevationBatch(points, { amapKey: 'a', tencentKey: '', fetch: fetchImpl, concurrency: 2 })
    expect(results[0].source).toBe('error')
    expect(results[1].source).toBe('amap_regeo')
  })

  it('空数组 → 返回空数组', async () => {
    const results = await getElevationBatch([], { fetch: vi.fn() })
    expect(results).toEqual([])
  })
})
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/__tests__/server-elevation.test.js
```

Expected: 9 passed

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/server-elevation.test.js
git commit -m "test: add elevation.js unit tests — amap/tencent fallback, batch, error paths"
```

### Task 6: 补 rateLimiter 并发测试 + token/validate/fileText 异常路径补充

**Files:**
- Create: `src/__tests__/server-rateLimiter.test.js`
- Modify: `src/__tests__/server-token.test.js`（追加过期 token 测试）
- Modify: `src/__tests__/server-validate.test.js`（追加 SQL 注入/非英文测试）
- Modify: `src/__tests__/server-fileText.test.js`（追加空 buffer/未知扩展名/mammoth 抛错）

- [ ] **Step 1: Write server-rateLimiter.test.js**

```js
import { describe, it, expect, vi } from 'vitest'
import { TokenBucket, rateLimitedFetch } from '../../server/lib/rateLimiter.js'

describe('TokenBucket', () => {
  it('初始有 tokens=maxTokens', () => {
    const b = new TokenBucket(10, 10)
    expect(b.available).toBeCloseTo(10, 1)
  })

  it('acquire 消耗一个 token', async () => {
    const b = new TokenBucket(10, 10)
    await b.acquire()
    expect(b.available).toBeLessThan(10)
  })

  it('tryAcquire 无令牌时返回 false', () => {
    const b = new TokenBucket(0.1, 1)
    b.tokens = 0
    expect(b.tryAcquire()).toBe(false)
  })

  it('tryAcquire 有令牌时返回 true 并消耗', () => {
    const b = new TokenBucket(10, 10)
    expect(b.tryAcquire()).toBe(true)
    expect(b.available).toBeCloseTo(9, 0)
  })

  it('并发 acquire —— 50 个请求不会超发', async () => {
    const b = new TokenBucket(5, 5)
    b.tokens = 5
    // 冻结时间：每次 refill 都让 tokens 回到 5
    const origRefill = b._refill.bind(b)
    b._refill = () => { b.lastRefill = Date.now() } // 不补充，模拟瞬时高并发

    let acquired = 0
    const tasks = Array.from({ length: 50 }, async () => {
      await b.acquire()
      acquired++
    })
    await Promise.allSettled(tasks)
    // 前 5 个直接拿到 token，剩余 45 个在队列等待
    expect(acquired).toBeLessThanOrEqual(5)
  })

  it('_refill 按速率恢复令牌', async () => {
    const b = new TokenBucket(100, 10) // 100/秒
    b.tokens = 0
    b.lastRefill = Date.now() - 100 // 过去了 100ms
    b._refill()
    expect(b.tokens).toBeCloseTo(10, 0) // 100/秒 * 0.1秒 = 10
  })

  it('tokens 不超过 maxTokens', () => {
    const b = new TokenBucket(100, 5)
    b.lastRefill = Date.now() - 10000 // 10 秒前
    b._refill()
    expect(b.tokens).toBe(5) // capped at maxTokens
  })
})

describe('rateLimitedFetch', () => {
  it('正常响应 → 直接返回', async () => {
    const bucket = new TokenBucket(10, 10)
    const res = { status: 200, ok: true }
    const fn = vi.fn().mockResolvedValue(res)
    const r = await rateLimitedFetch(bucket, fn)
    expect(r).toBe(res)
  })

  it('429 → 等待后重试', async () => {
    const bucket = new TokenBucket(10, 10)
    const okRes = { status: 200, ok: true }
    const fn = vi.fn()
      .mockResolvedValueOnce({ status: 429, headers: { get: () => '0' } })
      .mockResolvedValueOnce(okRes)
    const r = await rateLimitedFetch(bucket, fn, { baseDelayMs: 10 })
    expect(r).toBe(okRes)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('网络错误 → 退避重试', async () => {
    const bucket = new TokenBucket(10, 10)
    const okRes = { status: 200, ok: true }
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(okRes)
    const r = await rateLimitedFetch(bucket, fn, { baseDelayMs: 1 })
    expect(r).toBe(okRes)
  })

  it('全部重试失败 → 抛错', async () => {
    const bucket = new TokenBucket(10, 10)
    const fn = vi.fn().mockRejectedValue(new Error('always fail'))
    await expect(rateLimitedFetch(bucket, fn, { maxRetries: 2, baseDelayMs: 1 })).rejects.toThrow(/超过最大重试/)
  })
})
```

- [ ] **Step 2: 在 server-token.test.js 追加过期 token 测试**

Read existing file, append:

```js
describe('token.verifyToken — 过期', () => {
  it('过期 token 返回 null', () => {
    const token = signToken({ id: 'u1' }, 'secret', '0ms')
    const payload = verifyToken(token, 'secret')
    expect(payload).toBeNull()
  })
})
```

- [ ] **Step 3: 在 server-validate.test.js 追加 SQL 注入 pattern 测试**

Append:

```js
describe('validate — SQL injection patterns', () => {
  it("输入含 ' OR '1'='1 → 被清理或拒绝", () => {
    const r = checkString("admin' OR '1'='1", { name: 'username', min: 1, max: 50 })
    expect(r).not.toContain("'")
  })
})
```

- [ ] **Step 4: 在 server-fileText.test.js 追加异常路径**

Append:

```js
describe('fileText.extractText — 异常路径', () => {
  it('空 buffer → 返回空文本', async () => {
    const r = await extractText(Buffer.from(''), 'empty.txt')
    expect(r.text).toBe('')
    expect(r.truncated).toBe(false)
  })

  it('未知扩展名 → 抛错', async () => {
    await expect(extractText(Buffer.from('x'), 'file.xyz')).rejects.toThrow()
  })

  it('mammoth 抛错 → 透传', async () => {
    const parsers = { mammoth: { extractRawText: vi.fn().mockRejectedValue(new Error('parse error')) } }
    await expect(extractText(Buffer.from('x'), 'bad.docx', { parsers })).rejects.toThrow('parse error')
  })
})
```

- [ ] **Step 5: Run all lib tests**

```bash
npx vitest run src/__tests__/server-rateLimiter.test.js src/__tests__/server-token.test.js src/__tests__/server-validate.test.js src/__tests__/server-fileText.test.js
```

Expected: all pass

- [ ] **Step 6: Commit**

```bash
git add src/__tests__/server-rateLimiter.test.js src/__tests__/server-token.test.js src/__tests__/server-validate.test.js src/__tests__/server-fileText.test.js
git commit -m "test: add rateLimiter tests + supplement token/validate/fileText edge cases"
```

---

## Phase 3: server/services 补测（目标 85%+）

### Task 7: 补 aiContentService.test.js

**Files:**
- Create: `src/__tests__/server-aiContentService.test.js`

- [ ] **Step 1: Write test file**

```js
import { describe, it, expect, vi } from 'vitest'
import { generateIntro, generateFacts, generateTags, shouldSkipForManual, checkAvailability, enrichAll } from '../../server/services/aiContentService.js'
import { NoKeyError, DeepseekError } from '../../server/lib/deepseek.js'

// Mock rateLimiter to avoid waiting
vi.mock('../../server/lib/rateLimiter.js', () => ({
  getDefaultBucket: () => ({
    acquire: vi.fn().mockResolvedValue(undefined),
    _refill: vi.fn(),
    _drain: vi.fn(),
  }),
  TokenBucket: vi.fn(),
}))

describe('aiContentService.shouldSkipForManual', () => {
  it('source=manual → true', () => {
    expect(shouldSkipForManual({ source: 'manual' })).toBe(true)
  })

  it('source=auto → false', () => {
    expect(shouldSkipForManual({ source: 'auto' })).toBe(false)
  })

  it('null/undefined → false', () => {
    expect(shouldSkipForManual(null)).toBe(false)
    expect(shouldSkipForManual(undefined)).toBe(false)
  })
})

describe('aiContentService.generateIntro', () => {
  it('正常返回 → 含 intro/highlights/confidence', async () => {
    const chatJSON = vi.fn().mockResolvedValue({ intro: '美丽村庄', highlights: ['a', 'b'], confidence: 0.85 })
    vi.spyOn({ chatJSON }, 'chatJSON').mockImplementation(chatJSON)
    // 直接调 generateIntro，依赖注入 chatImpl 是间接的——我们需要 mock deepseek module
    // 实际实现：在测试中 import 并重写 module level 的调用
    // 这里使用 vi.mock 拦截 deepseek
  })
})
```

Wait — `aiContentService.js` 内部直接 import `chatJSON` 且没有依赖注入。需要用 `vi.mock` 拦截。重写：

- [ ] **Step 1 (revised): Write test file with vi.mock**

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock deepseek before importing the service
vi.mock('../../server/lib/deepseek.js', () => ({
  chatJSON: vi.fn(),
  NoKeyError: class NoKeyError extends Error { constructor() { super('DEEPSEEK_API_KEY 未配置'); this.name = 'NoKeyError' } },
  DeepseekError: class DeepseekError extends Error { constructor(m) { super(m); this.name = 'DeepseekError' } },
}))

vi.mock('../../server/lib/rateLimiter.js', () => ({
  getDefaultBucket: () => ({ acquire: vi.fn().mockResolvedValue(undefined), _refill: vi.fn(), _drain: vi.fn() }),
  TokenBucket: vi.fn(),
}))

vi.mock('../../server/lib/elevation.js', () => ({
  getElevation: vi.fn().mockResolvedValue({ altitude: 200, source: 'tencent_map' }),
}))

import { chatJSON } from '../../server/lib/deepseek.js'
import { generateIntro, generateFacts, generateTags, shouldSkipForManual, enrichAll } from '../../server/services/aiContentService.js'
import { getElevation } from '../../server/lib/elevation.js'

beforeEach(() => { vi.clearAllMocks() })

describe('aiContentService.generateIntro', () => {
  it('正常返回 → 含 intro/highlights/confidence/_meta', async () => {
    chatJSON.mockResolvedValueOnce({ intro: '美丽村庄介绍', highlights: ['古树', '宗祠'], confidence: 0.85 })
    const r = await generateIntro({ name: '桃花村', province: '浙江' })
    expect(r.intro).toBe('美丽村庄介绍')
    expect(r.highlights).toEqual(['古树', '宗祠'])
    expect(r.confidence).toBe(0.85)
    expect(r._meta.source).toBe('auto')
    expect(r._meta.generator).toBe('generateIntro')
  })

  it('LLM 返回缺字段 → 降级为空串/空数组', async () => {
    chatJSON.mockResolvedValueOnce({})
    const r = await generateIntro({ name: 'x' })
    expect(r.intro).toBe('')
    expect(r.highlights).toEqual([])
    expect(r.confidence).toBe(0.7) // default
  })
})

describe('aiContentService.generateFacts', () => {
  it('有 coord → 先调 elevation 再调 LLM', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: 180, source: 'ai_guess', confidence: 0.5 },
      foundedYear: { value: 1368, display: '明洪武元年', confidence: 0.7 },
      foundedDynasty: { value: '明', confidence: 0.7 },
      mainSurnames: { value: ['张', '李'], confidence: 0.6 },
      households: { value: 200, confidence: 0.4 },
      population: { value: 800, confidence: 0.4 },
      areaKm2: { value: 3.5, confidence: 0.5 },
    })
    const r = await generateFacts({ name: 'x', coord: [120.1, 30.2] })
    expect(getElevation).toHaveBeenCalledWith(120.1, 30.2, expect.any(Object))
    expect(r.altitude).toBeDefined()
    expect(r.foundedYear.value).toBe(1368)
    expect(r._meta.source).toBe('auto')
  })

  it('无 coord → 不调 elevation', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 },
      foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 },
      mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 },
      population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    const r = await generateFacts({ name: 'x' })
    expect(getElevation).not.toHaveBeenCalled()
    expect(r.overallConfidence).toBeGreaterThan(0)
  })

  it('elevation 失败 → 不阻塞，LLM 仍执行', async () => {
    getElevation.mockRejectedValueOnce(new Error('timeout'))
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 },
      foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 },
      mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 },
      population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    const r = await generateFacts({ name: 'x', coord: [120, 30] })
    expect(r._meta.source).toBe('auto')
  })
})

describe('aiContentService.generateTags', () => {
  it('正常返回 → 六大类齐全', async () => {
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 0.9, tags: ['竹编', '剪纸'], confidence: 0.85 },
      '生态类': { score: 0.5, tags: [], confidence: 0.3 },
      '产业类': { score: 0.4, tags: [], confidence: 0.3 },
      '历史类': { score: 0.3, tags: [], confidence: 0.3 },
      '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
      '美食类': { score: 0.3, tags: [], confidence: 0.3 },
      overallConfidence: 0.6,
    })
    const r = await generateTags({ name: 'x' })
    expect(r['文化类'].score).toBe(0.9)
    expect(r['文化类'].tags[0].name).toBe('竹编')
    expect(r.overallConfidence).toBe(0.6)
  })

  it('缺某类 → 补默认值', async () => {
    chatJSON.mockResolvedValueOnce({ '文化类': { score: 0.8, tags: ['a'], confidence: 0.8 } })
    const r = await generateTags({ name: 'x' })
    expect(r['生态类'].score).toBe(0.3)
    expect(r['美食类'].tags).toEqual([])
  })

  it('tags 中字符串自动转 {name, reason:""},', async () => {
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 0.8, tags: ['竹编', { name: '剪纸', reason: '非遗' }], confidence: 0.8 },
      '生态类': { score: 0.5, tags: [], confidence: 0.3 },
      '产业类': { score: 0.4, tags: [], confidence: 0.3 },
      '历史类': { score: 0.3, tags: [], confidence: 0.3 },
      '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
      '美食类': { score: 0.3, tags: [], confidence: 0.3 },
    })
    const r = await generateTags({ name: 'x' })
    expect(r['文化类'].tags[0]).toEqual({ name: '竹编', reason: '' })
    expect(r['文化类'].tags[1].reason).toBe('非遗')
  })
})

describe('aiContentService.enrichAll', () => {
  it('全部字段生成成功', async () => {
    chatJSON
      .mockResolvedValueOnce({ intro: 'intro text', highlights: [], confidence: 0.8 })
      .mockResolvedValueOnce({
        altitude: { value: null, confidence: 0.3 },
        foundedYear: { value: null, confidence: 0.3 },
        foundedDynasty: { value: null, confidence: 0.3 },
        mainSurnames: { value: [], confidence: 0.3 },
        households: { value: null, confidence: 0.2 },
        population: { value: null, confidence: 0.2 },
        areaKm2: { value: null, confidence: 0.2 },
      })
      .mockResolvedValueOnce({
        '文化类': { score: 0.8, tags: [], confidence: 0.8 },
        '生态类': { score: 0.5, tags: [], confidence: 0.3 },
        '产业类': { score: 0.4, tags: [], confidence: 0.3 },
        '历史类': { score: 0.3, tags: [], confidence: 0.3 },
        '民俗类': { score: 0.3, tags: [], confidence: 0.3 },
        '美食类': { score: 0.3, tags: [], confidence: 0.3 },
      })
    const r = await enrichAll({ name: 'x' })
    expect(r.intro).not.toBeNull()
    expect(r.facts).not.toBeNull()
    expect(r.tags).not.toBeNull()
    expect(r.skipped.length).toBe(0)
  })

  it('intro 已有人工编辑（>100 字且非 auto）→ 跳过', async () => {
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 }, foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 }, mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 }, population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 1, tags: [], confidence: 1 }, '生态类': { score: 1, tags: [], confidence: 1 },
      '产业类': { score: 1, tags: [], confidence: 1 }, '历史类': { score: 1, tags: [], confidence: 1 },
      '民俗类': { score: 1, tags: [], confidence: 1 }, '美食类': { score: 1, tags: [], confidence: 1 },
    })
    const r = await enrichAll({ name: 'x', intro: 'A'.repeat(200) })
    expect(r.intro).toBeNull()
    expect(r.skipped).toContain('intro')
  })

  it('某字段生成失败 → 记 error 不抛', async () => {
    chatJSON.mockRejectedValueOnce(new Error('timeout')) // intro fails
    chatJSON.mockResolvedValueOnce({
      altitude: { value: null, confidence: 0.3 }, foundedYear: { value: null, confidence: 0.3 },
      foundedDynasty: { value: null, confidence: 0.3 }, mainSurnames: { value: [], confidence: 0.3 },
      households: { value: null, confidence: 0.2 }, population: { value: null, confidence: 0.2 },
      areaKm2: { value: null, confidence: 0.2 },
    })
    chatJSON.mockResolvedValueOnce({
      '文化类': { score: 1, tags: [], confidence: 1 }, '生态类': { score: 1, tags: [], confidence: 1 },
      '产业类': { score: 1, tags: [], confidence: 1 }, '历史类': { score: 1, tags: [], confidence: 1 },
      '民俗类': { score: 1, tags: [], confidence: 1 }, '美食类': { score: 1, tags: [], confidence: 1 },
    })
    const r = await enrichAll({ name: 'x' })
    expect(r.intro.error).toBe('timeout')
    expect(r.facts).not.toBeNull()
  })
})
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/__tests__/server-aiContentService.test.js
```

Expected: ~13 passed

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/server-aiContentService.test.js
git commit -m "test: add aiContentService unit tests — intro/facts/tags/enrichAll"
```

### Task 8: 补 practiceSummary + voice + imageDescribe 测试

**Files:**
- Create: `src/__tests__/server-practiceSummary.test.js`
- Create: `src/__tests__/server-voiceService.test.js`
- Modify: `src/__tests__/server-media-route.test.js`（追加 imageDescribe 异常路径）

- [ ] **Step 1: Write server-practiceSummary.test.js**

```js
import { describe, it, expect, vi } from 'vitest'
import { summarize } from '../../server/services/practiceSummaryService.js'

// Mock rateLimiter
vi.mock('../../server/lib/rateLimiter.js', () => ({
  getDefaultBucket: () => ({ acquire: vi.fn().mockResolvedValue(undefined) }),
}))

describe('practiceSummaryService.summarize', () => {
  it('空数据 → 返回 source:empty 不调 LLM', async () => {
    const chatImpl = vi.fn()
    const r = await summarize({}, { chatImpl })
    expect(r.source).toBe('empty')
    expect(r.summary).toBe('')
    expect(chatImpl).not.toHaveBeenCalled()
  })

  it('有人物数据 → 调 LLM 并规范化', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: '本次实践成果显著。',
      highlights: ['亮点一', '亮点二', '', '亮点三'],
    })
    const r = await summarize({
      people: [{ name: '张三' }],
      metricValues: [],
      materials: [],
    }, { chatImpl })
    expect(r.source).toBe('ai')
    expect(r.summary).toBe('本次实践成果显著。')
    expect(r.highlights).toEqual(['亮点一', '亮点二', '亮点三'])
  })

  it('有指标数据 → 调 LLM', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: '指标完成良好。',
      highlights: [],
    })
    const r = await summarize({
      people: [],
      metricValues: [{ name: '销售额', before: '100', after: '500' }],
      materials: [],
    }, { chatImpl })
    expect(r.source).toBe('ai')
    expect(chatImpl).toHaveBeenCalled()
  })

  it('LLM 抛错 → 兜底 source:error', async () => {
    const chatImpl = vi.fn().mockRejectedValue(new Error('timeout'))
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.source).toBe('error')
  })

  it('LLM 返回非对象 → 兜底 source:error', async () => {
    const chatImpl = vi.fn().mockResolvedValue('not object')
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.source).toBe('error')
  })

  it('highlights 超 8 条 → 截断到 8', async () => {
    const chatImpl = vi.fn().mockResolvedValue({
      summary: 'ok',
      highlights: Array.from({ length: 12 }, (_, i) => `亮点${i + 1}`),
    })
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.highlights).toHaveLength(8)
  })

  it('highlights 非数组 → 降级为空数组', async () => {
    const chatImpl = vi.fn().mockResolvedValue({ summary: 'ok', highlights: 'not array' })
    const r = await summarize({ people: [{ name: 'x' }] }, { chatImpl })
    expect(r.highlights).toEqual([])
  })

  it('带 topic/village → 传入 prompt', async () => {
    const chatImpl = vi.fn().mockResolvedValue({ summary: 'ok', highlights: [] })
    await summarize({
      people: [{ name: 'x' }],
      topic: '非遗',
      village: '桃花村',
    }, { chatImpl })
    const call = chatImpl.mock.calls[0][0]
    expect(call.user).toContain('非遗')
    expect(call.user).toContain('桃花村')
  })

  it('null/undefined 输入 → source:empty', async () => {
    const r = await summarize(null)
    expect(r.source).toBe('empty')
  })
})
```

- [ ] **Step 2: Write server-voiceService.test.js**

```js
import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '../../server/db/migrate.js'
import { list, getById, incrementViews, adjustFavorites, listQa } from '../../server/services/voiceService.js'

let db
beforeEach(() => {
  db = new Database(':memory:')
  migrate(db)
  // Seed a demand
  db.prepare(`INSERT INTO demands (id, title, village, town, type, status, publish_time, views, favorites, descr, majors)
    VALUES ('d1','修路需求','桃花村','青山镇','基建','open','2026-07-01',10,3,'需要修一条水泥路','["土木","交通"]')`).run()
  db.prepare(`INSERT INTO qa (id, question, asker, ask_time, answers)
    VALUES ('q1','村里有民宿吗？','游客','2026-07-01','[{"text":"有的","by":"村委"}]')`).run()
})

describe('voiceService.list', () => {
  it('默认分页 → 返回 demand 数组 + 分页信息', () => {
    const r = list(db)
    expect(r.demands).toHaveLength(1)
    expect(r.total).toBe(1)
    expect(r.page).toBe(1)
  })

  it('搜索 → 模糊匹配 title/village/town/descr', () => {
    const r = list(db, { q: '桃花' })
    expect(r.demands).toHaveLength(1)
    const empty = list(db, { q: '不存在' })
    expect(empty.demands).toHaveLength(0)
  })

  it('类型筛选', () => {
    const r = list(db, { type: '基建' })
    expect(r.demands).toHaveLength(1)
    const empty = list(db, { type: '教育' })
    expect(empty.demands).toHaveLength(0)
  })

  it('page=0 → 自动修正为 1', () => {
    const r = list(db, { page: 0 })
    expect(r.page).toBe(1)
  })

  it('pageSize=0 → 自动修正为 1', () => {
    const r = list(db, { pageSize: 0 })
    expect(r.pageSize).toBe(1)
  })

  it('空表不抛', () => {
    db.prepare('DELETE FROM demands').run()
    const r = list(db)
    expect(r.demands).toEqual([])
    expect(r.total).toBe(0)
  })
})

describe('voiceService.getById', () => {
  it('存在 → 返回需求对象（majors 已解析）', () => {
    const d = getById(db, 'd1')
    expect(d.title).toBe('修路需求')
    expect(d.majors).toEqual(['土木', '交通'])
  })

  it('不存在 → null', () => {
    expect(getById(db, 'nonexistent')).toBeNull()
  })
})

describe('voiceService.incrementViews', () => {
  it('views +1 并返回新对象', () => {
    const d = incrementViews(db, 'd1')
    expect(d.views).toBe(11)
  })

  it('不存在 → null', () => {
    expect(incrementViews(db, 'nonexistent')).toBeNull()
  })
})

describe('voiceService.adjustFavorites', () => {
  it('delta>0 → +1', () => {
    const d = adjustFavorites(db, 'd1', 1)
    expect(d.favorites).toBe(4)
  })

  it('delta<0 → -1，不跌破 0', () => {
    adjustFavorites(db, 'd1', -1)
    adjustFavorites(db, 'd1', -1)
    adjustFavorites(db, 'd1', -1)
    const d = adjustFavorites(db, 'd1', -1)
    expect(d.favorites).toBe(0)
  })

  it('不存在 → null', () => {
    expect(adjustFavorites(db, 'nonexistent', 1)).toBeNull()
  })
})

describe('voiceService.listQa', () => {
  it('返回问答数组，answers 已解析', () => {
    const qas = listQa(db)
    expect(qas).toHaveLength(1)
    expect(qas[0].answers[0].text).toBe('有的')
  })
})
```

- [ ] **Step 3: Run tests**

```bash
npx vitest run src/__tests__/server-practiceSummary.test.js src/__tests__/server-voiceService.test.js
```

Expected: ~20 passed total

- [ ] **Step 4: Commit**

```bash
git add src/__tests__/server-practiceSummary.test.js src/__tests__/server-voiceService.test.js
git commit -m "test: add practiceSummary + voiceService unit tests"
```

---

## Phase 4: 前端 logic 补测（目标 80%+）

### Task 9: 补 layoutBoxEngine + sensorRenderer + sources + extract 测试

**Files:**
- Create: `src/__tests__/builder-layoutBoxEngine.test.js`
- Create: `src/__tests__/builder-sensorRenderer.test.js`
- Create: `src/__tests__/mine-sources.test.js`
- Modify: `src/__tests__/mine-extract.test.js`（追加 localExtract 测试）

- [ ] **Step 1: Write builder-layoutBoxEngine.test.js**

```js
import { describe, it, expect } from 'vitest'
import { calcLayoutSlots, DEFAULT_RATIOS, LAYOUTS_FOR_COUNT } from '@/modules/builder/editor/layoutBoxEngine'

describe('layoutBoxEngine.calcLayoutSlots', () => {
  it('horizontal 3 列 → 3 slots + 2 dividers', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'horizontal', [33, 33, 34], 3)
    expect(slots).toHaveLength(3)
    expect(dividers).toHaveLength(2)
    // 所有 slot y=12（PAD）, 高度 = 600 - 24 = 576
    for (const s of slots) {
      expect(s.y).toBe(12)
      expect(s.h).toBe(600 - 24)
    }
  })

  it('vertical 2 列 → 2 slots + 1 divider', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'vertical', [50, 50], 2)
    expect(slots).toHaveLength(2)
    expect(dividers).toHaveLength(1)
    // 所有 slot x=12
    for (const s of slots) expect(s.x).toBe(12)
  })

  it('grid-2x2 → 4 slots + 2 dividers', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'grid-2x2', [50, 50, 50, 50], 4)
    expect(slots).toHaveLength(4)
    expect(dividers).toHaveLength(2)
  })

  it('main-right → 左宽右窄', () => {
    const { slots } = calcLayoutSlots(900, 600, 'main-right', [67, 33], 2)
    expect(slots[0].w).toBeGreaterThan(slots[1].w)
  })

  it('main-left → 左窄右宽', () => {
    const { slots } = calcLayoutSlots(900, 600, 'main-left', [33, 67], 2)
    expect(slots[0].w).toBeLessThan(slots[1].w)
  })

  it('1+2-right → 3 slots，左侧全高、右侧分上下', () => {
    const { slots } = calcLayoutSlots(900, 600, '1+2-right', [60, 50], 3)
    expect(slots).toHaveLength(3)
    expect(slots[0].h).toBe(600 - 24) // 全高
    expect(slots[1].h + slots[2].h).toBeLessThan(600) // 分上下
  })

  it('2+1-top → 3 slots，上排 2 个、下排 1 个', () => {
    const { slots } = calcLayoutSlots(900, 600, '2+1-top', [50, 50], 3)
    expect(slots).toHaveLength(3)
    expect(slots[0].w).toBeLessThan(slots[2].w) // 上排左窄
    expect(slots[2].w).toBe(900 - 24) // 下排全宽
  })

  it('空 Ratios → 用均分', () => {
    const { slots } = calcLayoutSlots(900, 600, 'horizontal', [], 3)
    expect(slots).toHaveLength(3)
  })

  it('default case（未知 layout）→ fallback horizontal', () => {
    const { slots, dividers } = calcLayoutSlots(900, 600, 'unknown-layout', [50, 50], 2)
    expect(slots).toHaveLength(2)
  })

  it('零尺寸容器 → 负 inner 尺寸，slots 可能出界但不抛', () => {
    expect(() => calcLayoutSlots(0, 0, 'horizontal', [50, 50], 2)).not.toThrow()
  })

  it('单 slot → 无 divider', () => {
    const { slots, dividers } = calcLayoutSlots(200, 200, 'horizontal', [100], 1)
    expect(slots).toHaveLength(1)
    expect(dividers).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Write builder-sensorRenderer.test.js**

```js
import { describe, it, expect } from 'vitest'
import { renderSensorMarkup } from '@/modules/builder/editor/sensorRenderer'

describe('sensorRenderer.renderSensorMarkup', () => {
  const component = {
    width: 300,
    height: 400,
    props: {
      title: '环境监测',
      sensors: [
        { name: '温度', value: '25', unit: '°C', status: 'normal' },
        { name: '湿度', value: '80', unit: '%', status: 'warning' },
        { name: 'PM2.5', value: '35', unit: 'µg/m³', status: 'error' },
      ],
    },
  }

  it('render 含 title', () => {
    const markup = renderSensorMarkup(component)
    expect(markup).toContain('环境监测')
  })

  it('render 含所有 sensor 名称', () => {
    const markup = renderSensorMarkup(component)
    expect(markup).toContain('温度')
    expect(markup).toContain('湿度')
    expect(markup).toContain('PM2.5')
  })

  it('含对应的状态颜色', () => {
    const markup = renderSensorMarkup(component)
    expect(markup).toContain('#6fcf97') // normal green
    expect(markup).toContain('#f2c94c') // warning yellow
    expect(markup).toContain('#eb5757') // error red
  })

  it('空 sensors → 不报错，无 sensor card', () => {
    const c = { width: 200, height: 200, props: { title: '空', sensors: [] } }
    const markup = renderSensorMarkup(c)
    expect(markup).toContain('空')
    expect(markup).not.toContain('display:flex;align-items:center;justify-content:space-between')
  })

  it('单 sensor → 正常', () => {
    const c = { width: 200, height: 200, props: { title: '单', sensors: [{ name: 'a', value: '1', unit: 'x', status: 'normal' }] } }
    expect(() => renderSensorMarkup(c)).not.toThrow()
  })

  it('HTML 特殊字符被转义', () => {
    const c = { width: 200, height: 200, props: { title: '<script>alert(1)</script>', sensors: [] } }
    const markup = renderSensorMarkup(c)
    expect(markup).not.toContain('<script>')
    expect(markup).toContain('&lt;script&gt;')
  })

  it('未知 status → fallback 显示原值', () => {
    const c = { width: 200, height: 200, props: { title: 't', sensors: [{ name: 'x', value: '1', unit: '', status: 'critical' }] } }
    const markup = renderSensorMarkup(c)
    expect(markup).toContain('critical')
  })
})
```

- [ ] **Step 3: Write mine-sources.test.js**

```js
import { describe, it, expect, vi } from 'vitest'

// Mock the data imports and API
vi.mock('@/api/villages.js', () => ({ fetchAllVillages: vi.fn() }))
vi.mock('@/modules/practice/practice-data.json', () => ({ default: { results: [{ id: 'r1' }] } }))
vi.mock('@/modules/voice/voice-data.json', () => ({ default: { demands: [{ id: 'd1' }] } }))
vi.mock('@/modules/guide/guide-data.json', () => ({ default: { chapters: [] } }))

import { getRetrievalSources } from '@/modules/practice/mine/sources.js'
import { fetchAllVillages } from '@/api/villages.js'

describe('sources.getRetrievalSources', () => {
  it('首次调用 → 调 fetchAllVillages + 构造 sources', async () => {
    fetchAllVillages.mockResolvedValueOnce([{ id: 'v1', name: '桃花村' }])
    const sources = await getRetrievalSources()
    expect(fetchAllVillages).toHaveBeenCalledTimes(1)
    expect(sources.villages).toEqual([{ id: 'v1', name: '桃花村' }])
    expect(sources.results).toBeDefined()
    expect(sources.demands).toBeDefined()
    expect(sources.guide).toBeDefined()
  })

  it('二次调用 → 走缓存，不调 fetchAllVillages', async () => {
    fetchAllVillages.mockResolvedValueOnce([{ id: 'v1' }])
    await getRetrievalSources() // prime cache

    const sources2 = await getRetrievalSources()
    expect(fetchAllVillages).toHaveBeenCalledTimes(1)
    expect(sources2.villages).toEqual([{ id: 'v1' }])
  })
})
```

- [ ] **Step 4: 在 mine-extract.test.js 追加 localExtract 测试**

Read existing file and find `localExtract` import. Append:

```js
describe('extract.localExtract (local fallback)', () => {
  it('空文本 → source:empty', () => {
    const r = localExtract('')
    expect(r.source).toBe('empty')
  })

  it('识别「李伯说：xxx」→ 提取人物+引语', () => {
    const r = localExtract('李伯说：这门手艺不能断，得传下去。')
    expect(r.people).toHaveLength(1)
    expect(r.people[0].name).toBe('李伯')
    expect(r.people[0].quote).toContain('这门手艺')
  })

  it('识别「王姐提到：xxx」→ 提取人物+引语', () => {
    const r = localExtract('王姐提到：今年月销售额达到了5000元。')
    expect(r.people.some(p => p.name === '王姐')).toBe(true)
  })

  it('识别指标 → 「月销售额 5000 元」', () => {
    const r = localExtract('月销售额 5000 元，比去年翻了一番。')
    expect(r.metrics.some(m => m.name === '月销售额')).toBe(true)
  })

  it('识别指标 → 「受益学生 30 人」', () => {
    const r = localExtract('受益学生 30 人，开了 5 门课。')
    expect(r.metrics.some(m => m.name === '受益学生' && m.value === '30')).toBe(true)
  })

  it('同名人物去重', () => {
    const r = localExtract('李伯说：好。李伯表示：很好。李伯提到：非常好。')
    expect(r.people.filter(p => p.name === '李伯')).toHaveLength(1)
  })

  it('同指标名去重', () => {
    const r = localExtract('月销售额 5000 元，月销售额 6000 元')
    expect(r.metrics.filter(m => m.name === '月销售额')).toHaveLength(1)
  })

  it('null → source:empty 不抛', () => {
    expect(() => localExtract(null)).not.toThrow()
  })

  it('source 为 template（非 ai）', () => {
    const r = localExtract('李伯说：好。月销售额 5000 元。')
    expect(r.source).toBe('template')
  })

  it('超 10 人 → 截断', () => {
    const names = Array.from({ length: 15 }, (_, i) => `张${i}说：好。`).join('')
    const r = localExtract(names)
    expect(r.people.length).toBeLessThanOrEqual(10)
  })
})
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run src/__tests__/builder-layoutBoxEngine.test.js src/__tests__/builder-sensorRenderer.test.js src/__tests__/mine-sources.test.js src/__tests__/mine-extract.test.js
```

Expected: all pass

- [ ] **Step 6: Commit**

```bash
git add src/__tests__/builder-layoutBoxEngine.test.js src/__tests__/builder-sensorRenderer.test.js src/__tests__/mine-sources.test.js src/__tests__/mine-extract.test.js
git commit -m "test: add frontend logic tests — layoutBoxEngine, sensorRenderer, sources, extract"
```

---

## Phase 5: 并发测试

### Task 10: 创建 concurrency.test.js（API 并发 + 单元并发）

**Files:**
- Create: `src/__tests__/concurrency.test.js`

- [ ] **Step 1: Write concurrency.test.js**

```js
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import Database from 'better-sqlite3'
import { migrate } from '../../server/db/migrate.js'
import { createApp } from '../../server/app.js'
import { TokenBucket } from '../../server/lib/rateLimiter.js'

const SECRET = 'test-secret-concurrency'

// —— API 并发 ——
describe('API concurrency', () => {
  let app

  beforeEach(() => {
    const db = new Database(':memory:')
    migrate(db)
    app = createApp({ db, secret: SECRET })
  })

  async function registerAndGetToken(username) {
    const reg = await request(app).post('/api/auth/register')
      .send({ username, password: 'test123', displayName: username })
    return reg.body.token
  }

  const auth = (token) => ({ Authorization: `Bearer ${token}` })

  it('并发注册同用户名 → 只有一个 201，其余 409', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        request(app).post('/api/auth/register')
          .send({ username: 'sameuser', password: 'test123', displayName: 'sameuser' })
      ),
    )
    const statuses = results.map(r => r.value.status)
    const created = statuses.filter(s => s === 201)
    const conflicts = statuses.filter(s => s === 409 || s === 400)
    expect(created.length).toBe(1)
    expect(conflicts.length).toBe(4)
  })

  it('并发 GET /api/villages → 全部 200', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => request(app).get('/api/villages')),
    )
    for (const r of results) {
      expect(r.value.status).toBe(200)
    }
  })

  it('同 token 并发多个鉴权接口 → 无 401', async () => {
    const token = await registerAndGetToken('concurrent_user')
    const results = await Promise.allSettled([
      request(app).get('/api/teams').set(auth(token)),
      request(app).get('/api/dossiers').set(auth(token)),
      request(app).get('/api/villages').set(auth(token)),
      request(app).get('/api/works').set(auth(token)),
      request(app).get('/api/config').set(auth(token)),
    ])
    for (const r of results) {
      expect(r.value.status).not.toBe(401)
    }
  })

  it('并发上传文件到同 dossier → 全部 201，url 唯一', async () => {
    const token = await registerAndGetToken('uploader')
    const team = (await request(app).post('/api/teams').set(auth(token)).send({ name: '并发队' })).body.team
    const dossier = (await request(app).post('/api/dossiers').set(auth(token))
      .send({ teamId: team.id, id: 'd-conc-1', title: '并发测试档案', plan: { goal: 'g' } })).body.dossier

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        request(app).post('/api/practice/media').set(auth(token))
          .field('dossierId', dossier.id)
          .attach('file', Buffer.from(`content-${i}`), `file-${i}.txt`)
      ),
    )
    const urls = results
      .filter(r => r.status === 'fulfilled' && r.value.status === 201)
      .map(r => r.value.body.media.url)
    expect(urls.length).toBe(10)
    // All urls are unique
    expect(new Set(urls).size).toBe(10)
  })
})

// —— 单元并发 ——
describe('Unit concurrency', () => {
  it('TokenBucket 并发 acquire → 不超发', async () => {
    const bucket = new TokenBucket(5, 5)
    // 冻结 refill
    bucket._refill = () => { bucket.lastRefill = Date.now() }

    let acquired = 0
    const tasks = Array.from({ length: 50 }, async () => {
      await bucket.acquire()
      acquired++
    })
    // 不应全部同时拿到（最多 5 个直接拿，其余排队）
    // 等 200ms 让 drain 跑
    await new Promise(r => setTimeout(r, 300))
    expect(acquired).toBeLessThanOrEqual(5)
    expect(bucket.queue.length).toBeGreaterThanOrEqual(44)
  })

  it('TokenBucket tryAcquire 并发 → 总共拿到的 ≤ maxTokens', async () => {
    const bucket = new TokenBucket(5, 5)
    bucket._refill = () => { bucket.lastRefill = Date.now() }

    let acquired = 0
    await Promise.all(Array.from({ length: 20 }, async () => {
      if (bucket.tryAcquire()) acquired++
    }))
    expect(acquired).toBeLessThanOrEqual(5)
  })
})
```

- [ ] **Step 2: Run tests**

```bash
npx vitest run src/__tests__/concurrency.test.js
```

Expected: 7 passed (4 API + 2 unit + 1 for same-token)

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/concurrency.test.js
git commit -m "test: add concurrency tests — API concurrent register/upload/read + TokenBucket unit concurrency"
```

---

## Phase 6: 修 8 个现有失败测试

### Task 11: 修复失败测试

- [ ] **Step 1: 识别失败原因**

从基线覆盖率跑的结果看，2 个文件 8 个用例失败：

1. `builder-tianditu.test.js` — 3 个失败，searchVillages 测试与代码实现不匹配
2. `mine-stagePlan-web.test.js` — 5 个失败，fetch URL 缺少 base URL（`/api/villages` 被当作完整 URL 解析失败）

- [ ] **Step 2: 修复 mine-stagePlan-web.test.js**

问题根因：`sources.js` 中 `fetchAllVillages` 调 `fetch('/api/villages?...')`，jsdom 环境无 base URL。

修复方案：在测试文件中 mock `sources.js` 模块避免真调 fetch，或设置 jsdom base URL。

在 `mine-stagePlan-web.test.js` 测试文件顶部加：

```js
// 或在 vitest setup 中全局设置
beforeAll(() => {
  // jsdom 默认 URL 是 about:blank，相对 URL 无法解析
  // 通过设置 window.location 或 mock fetch 解决
  globalThis.location = new URL('http://localhost:3000')
})
```

实际上 jsdom 不支持直接改 location。更好的方案是在 vite.config.js 的 test 中加 base URL 配置，或在测试文件中 mock fetch。

最简单的修复——用 vi.mock 拦截 `@/api/villages` 中的 fetch：

在 `mine-stagePlan-web.test.js` 顶部加：

```js
vi.mock('@/api/villages.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchAllVillages: vi.fn().mockResolvedValue([{ id: 'v1', name: '测试村' }]),
  }
})
```

- [ ] **Step 3: 修复 builder-tianditu.test.js**

阅读测试文件找出断言不匹配处，对齐代码实现。

```bash
npx vitest run src/__tests__/builder-tianditu.test.js --reporter=verbose 2>&1 | grep -A5 "FAIL\|×\|Expected\|received"
```

根据具体 mismatch 修正断言或代码。

- [ ] **Step 4: 验证修复**

```bash
npx vitest run
```

Expected: 所有 493 用例通过，0 失败

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix: repair 8 failing tests in tianditu + stagePlan-web"
```

---

## Phase 7: 终局覆盖率验证与调优

### Task 12: 终局验证

- [ ] **Step 1: 跑全量覆盖率**

```bash
npx vitest run --coverage
```

- [ ] **Step 2: 检查报告**

打开 `coverage/index.html`，逐文件检查 statement%。低于 85% 的文件：

1. 如果差距 < 5% → 补 2-3 个用例覆盖未命中语句
2. 如果差距 ≥ 5% → 分析原因（大量分支？mock 不生效？文件过大？）

- [ ] **Step 3: 针对性补测**

对 < 85% 的文件，读其未覆盖语句（coverage HTML 高亮红色行），写针对性测试。

- [ ] **Step 4: 再次验证**

```bash
npx vitest run --coverage
```

Expected: `✓ statement coverage threshold met (85%)`

- [ ] **Step 5: 截图存档**

截图 `coverage/index.html` 的 summary 行（statements 85%+ 标绿）。

- [ ] **Step 6: Final commit**

```bash
git add -A
git commit -m "test: final coverage tuning — 85%+ statement coverage achieved"
```
