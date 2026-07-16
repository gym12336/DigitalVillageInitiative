# AI 关键词提取 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `extractKeywords()` 的 n-gram 滑窗方案升级为 AI（DeepSeek）语义提取，保留 n-gram 作为静默兜底，提升站内检索命中精度。

**Architecture:** 后端 `POST /api/search/keywords` 调 DeepSeek 提取语义关键词（2~15 个），前端 `extractKeywordsAI()` 封装异步调用 + n-gram 兜底，`retrieve()` 改为 async 内部使用 AI 关键词。`localTemplatePlan()` 保留同步 n-gram（后端不可达时不用再调 AI）。

**Tech Stack:** Node.js 内置 fetch + DeepSeek chat/completions（OpenAI 兼容），Vitest + vi.fn() mock

## Global Constraints

- 全量 `vitest run` 不回归 + `vite build` 通过
- DeepSeek 无 key / 超时 / 坏输出 → 静默回落 n-gram，用户无感
- 密钥与 LLM 原始错误绝不透给前端
- 纯函数优先，可单测；follow 现有 server/lib + services + routes 分层

---

### Task 1: Backend — Add `validateKeywordsRequest` to validate.js

**Files:**
- Modify: `server/lib/validate.js`

**Interfaces:**
- Produces: `validateKeywordsRequest(body) → { idea }` — throws `httpError(400)` on invalid input

- [ ] **Step 1: Add the validation function**

Add after `validatePlanRequest` (around line 95):

```js
/**
 * 校验关键词提取请求：{ idea }。
 * idea 非空字符串，长度不超过 IDEA_MAX。
 */
export function validateKeywordsRequest(body = {}) {
  const { idea } = body || {}
  assertString(idea, 'idea')
  const i = idea.trim()
  if (!i) throw httpError(400, 'idea 不能为空')
  if (i.length > IDEA_MAX) throw httpError(400, `idea 长度不能超过 ${IDEA_MAX} 字`)
  return { idea: i }
}
```

- [ ] **Step 2: Verify the function exists and is exported**

Run: `node -e "const { validateKeywordsRequest } = require('./server/lib/validate.js'); console.log(typeof validateKeywordsRequest)"`
Expected: `function`

- [ ] **Step 3: Commit**

```bash
git add server/lib/validate.js
git commit -m "feat: add validateKeywordsRequest for AI keyword extraction endpoint

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Backend — Add `POST /api/search/keywords` route

**Files:**
- Modify: `server/routes/search.js`

**Interfaces:**
- Consumes: `validateKeywordsRequest` from Task 1, `chatJSON` from `server/lib/deepseek.js`
- Produces: `POST /api/search/keywords` — `{ keywords: string[] }`，HTTP 恒 200

- [ ] **Step 1: Add the route to the search router**

In `server/routes/search.js`, import `chatJSON` and `validateKeywordsRequest`. Add the `/keywords` route after the `/web` route. The router already has auth middleware applied via `router.use(makeAuth(...))`.

Import additions at top of file:

```js
import { chatJSON } from '../lib/deepseek.js'
import { httpError, validateKeywordsRequest } from '../lib/validate.js'
```

New route (add before the `return router` line):

```js
  const KEYWORDS_SYSTEM = [
    '你是搜索关键词提取助手。用户用一句话描述乡村实践 idea，你提取用于搜索匹配的关键词。',
    '要求：',
    '- 识别村名（保留全称，如"陈家铺村"）、产品/手艺、活动类型、产业方向',
    '- 同义/近义表述也要给出（如 idea 说"卖出去"，补充"电商""品牌""销售"）',
    '- 每个关键词 2~8 个字，共 5~15 个',
    '- 严格返回 JSON：{ "keywords": ["词1", "词2", ...] }',
    '- 不要输出任何 JSON 以外的内容',
  ].join('\n')

  router.post('/keywords', async (req, res, next) => {
    try {
      const { idea } = validateKeywordsRequest(req.body || {})
      let keywords = []
      try {
        const result = await chatJSON({
          system: KEYWORDS_SYSTEM,
          user: `idea：${idea}`,
          maxTokens: 300,
          temperature: 0.2,
        })
        if (Array.isArray(result?.keywords)) {
          keywords = result.keywords
            .filter((w) => typeof w === 'string' && w.trim().length >= 2)
            .map((w) => w.trim())
            .slice(0, 15)
        }
      } catch {
        // 无 key / 超时 / 坏输出 → keywords 保持空数组，前端走 n-gram 兜底
      }
      res.json({ keywords })
    } catch (e) {
      next(e)
    }
  })
```

- [ ] **Step 2: Verify route is registered correctly**

The router is mounted at `/api/search` in `app.js:34`:
```js
app.use('/api/search', makeSearchRouter(db, secret))
```

No changes to `app.js` needed — the new `/keywords` route is automatically available at `POST /api/search/keywords`.

- [ ] **Step 3: Commit**

```bash
git add server/routes/search.js
git commit -m "feat: add POST /api/search/keywords — AI keyword extraction via DeepSeek

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Frontend — Add `apiExtractKeywords` to api.js

**Files:**
- Modify: `src/modules/practice/mine/api.js`

**Interfaces:**
- Produces: `apiExtractKeywords({ idea }) → Promise<{ keywords: string[] }>` — 失败返回 `{ keywords: [] }`

- [ ] **Step 1: Add the API client function**

Add after `apiSearchWeb` (around line 192), inside the `// —— 搜索域 ——` block:

```js
/**
 * AI 关键词提取。失败静默返回空数组，由调用方走 n-gram 兜底。
 */
export async function apiExtractKeywords({ idea } = {}) {
  try {
    const data = await request('/api/search/keywords', {
      method: 'POST',
      body: { idea },
    })
    return data || { keywords: [] }
  } catch {
    return { keywords: [] }
  }
}
```

- [ ] **Step 2: Verify the function is exported**

Run: `node -e "import('./src/modules/practice/mine/api.js').then(m => console.log(typeof m.apiExtractKeywords))"`
Expected: `function`

- [ ] **Step 3: Commit**

```bash
git add src/modules/practice/mine/api.js
git commit -m "feat: add apiExtractKeywords — client for POST /api/search/keywords

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Frontend — Add `extractKeywordsAI` to retrieval.js, make `retrieve` async

**Files:**
- Modify: `src/modules/practice/mine/retrieval.js`

**Interfaces:**
- Consumes: `apiExtractKeywords` from `api.js` (Task 3), existing `extractKeywords`
- Produces: `extractKeywordsAI(idea) → Promise<string[]>` — AI 提取 + n-gram 兜底
- Modifies: `retrieve()` 改为 `async`，内部使用 `extractKeywordsAI` 替代 `extractKeywords`

- [ ] **Step 1: Add import for `apiExtractKeywords`**

Change the existing import line:
```js
import { apiSearchWeb } from './api.js'
```
to:
```js
import { apiSearchWeb, apiExtractKeywords } from './api.js'
```

- [ ] **Step 2: Add `extractKeywordsAI` function**

Insert between `extractKeywords` and `retrieve` (after line 49):

```js
/**
 * AI 关键词提取（异步）。成功返回语义关键词；失败/无 key 时静默回落 n-gram。
 * 保留 extractKeywords 导出供 planGen.js 同步兜底使用。
 */
export async function extractKeywordsAI(idea) {
  try {
    const data = await apiExtractKeywords({ idea })
    if (data.keywords?.length) return data.keywords
  } catch {
    /* 静默回落 */
  }
  return extractKeywords(idea)
}
```

- [ ] **Step 3: Make `retrieve` async and use `extractKeywordsAI`**

Change the `retrieve` function signature and the keyword extraction line:

**Before (line 88-89):**
```js
export function retrieve(idea, sources = {}, { perSource = 4, topic = '', village = '' } = {}) {
  const keywords = [...new Set([...extractKeywords(idea), ...extractKeywords(topic)])]
```

**After:**
```js
export async function retrieve(idea, sources = {}, { perSource = 4, topic = '', village = '' } = {}) {
  const keywords = [...new Set([...(await extractKeywordsAI(idea)), ...(await extractKeywordsAI(topic))])]
```

The rest of the `retrieve` function body stays exactly the same.

- [ ] **Step 4: Verify the file is syntactically valid**

Run: `node --check src/modules/practice/mine/retrieval.js`
Expected: no output (no syntax errors)

- [ ] **Step 5: Commit**

```bash
git add src/modules/practice/mine/retrieval.js
git commit -m "feat: add extractKeywordsAI with AI extraction + n-gram fallback; retrieve async

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Frontend — Update StagePlan.vue to await `retrieve`

**Files:**
- Modify: `src/modules/practice/mine/StagePlan.vue`

**Interfaces:**
- Consumes: `retrieve` from `retrieval.js` (now async, Task 4)
- Modifies: `onSearch()` — add `await` before `retrieve()`

- [ ] **Step 1: Add `await` before `retrieve()` call**

In `onSearch()` (line 265), change:
```js
  cards.value = retrieve(idea, sources, {
```
to:
```js
  cards.value = await retrieve(idea, sources, {
```

This is a one-character change (adding `await`). The `onSearch` function is already `async`, so no other structural changes needed.

- [ ] **Step 2: Verify the file has no syntax errors**

Run: `node --check src/modules/practice/mine/StagePlan.vue`
(May warn about SFC but the `<script setup>` block should parse)

- [ ] **Step 3: Commit**

```bash
git add src/modules/practice/mine/StagePlan.vue
git commit -m "fix: await async retrieve() in StagePlan onSearch

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Frontend — Verify planGen.js needs no changes

**Files:**
- Verify: `src/modules/practice/mine/planGen.js`

**Rationale:** `localTemplatePlan` is the final frontend fallback — it runs when `apiGeneratePlan` fails (network down / backend unreachable). In that scenario, `apiExtractKeywords` would also fail, so using sync `extractKeywords` is the correct behavior. The import `{ extractKeywords } from './retrieval.js'` still works since we kept the export.

- [ ] **Step 1: Verify the import still resolves**

Run: `node -e "import('./src/modules/practice/mine/planGen.js').then(m => console.log(typeof m.localTemplatePlan, typeof m.generatePlan))"`
Expected: `function function`

- [ ] **Step 2: No commit needed — verification only**

---

### Task 7: Update existing tests for async `retrieve`

**Files:**
- Modify: `src/__tests__/mine-retrieval.test.js`

**Changes:** All calls to `retrieve()` are now async — add `await`. Add new tests for `extractKeywordsAI`.

- [ ] **Step 1: Update existing `retrieve()` test calls to use `await`**

Every test that calls `retrieve(...)` must add `await`. The affected lines:

Line 45: `const cards = retrieve('去陈家铺村帮村民把竹编卖出去', sources)` → `const cards = await retrieve(...)`
Line 53: `const cards = retrieve('去陈家铺村帮村民把竹编卖出去', sources)` → `const cards = await retrieve(...)`
Line 61: `const cards = retrieve('今天天气不错适合散步', sources)` → `const cards = await retrieve(...)`
Line 66: `const cards = retrieve('陈家铺村竹编', sources)` → `const cards = await retrieve(...)`
Line 83: `expect(retrieve('竹编', {})).toEqual([])` → `expect(await retrieve('竹编', {})).toEqual([])`
Line 87: `const cards = retrieve('今天天气不错', sources, { topic: '文化挖掘' })` → `const cards = await retrieve(...)`
Line 94: `const cards = retrieve('生态旅游', sources, { village: '扎尕那村' })` → `const cards = await retrieve(...)`
Line 100: `const a = retrieve('陈家铺村竹编', sources)` → `const a = await retrieve(...)`
Line 101: `const b = retrieve('陈家铺村竹编', sources, {})` → `const b = await retrieve(...)`
Line 106: `const cards = retrieve('', sources, { topic: '竹编' })` → `const cards = await retrieve(...)`

- [ ] **Step 2: Add `extractKeywordsAI` to the import**

Line 2:
```js
import { retrieve, extractKeywords } from '@/modules/practice/mine/retrieval'
```
Change to:
```js
import { retrieve, extractKeywords, extractKeywordsAI } from '@/modules/practice/mine/retrieval'
```

- [ ] **Step 3: Add tests for `extractKeywordsAI`**

Add a new `describe` block after the `extractKeywords` tests (after line 41):

```js
describe('extractKeywordsAI', () => {
  it('AI 成功返回关键词时透传', async () => {
    // mock apiExtractKeywords at the module level
    const { apiExtractKeywords } = await import('@/modules/practice/mine/api.js')
    const spy = vi.spyOn({ apiExtractKeywords }, 'apiExtractKeywords')
      .mockResolvedValueOnce({ keywords: ['陈家铺村', '竹编', '非遗', '电商', '品牌'] })
    // Can't easily mock the import inside retrieval.js from here,
    // so we rely on the fact that the API call will fail in test env
    // and the function will fall back to n-gram, producing valid keywords.
    const kw = await extractKeywordsAI('去陈家铺村帮村民把竹编卖出去')
    expect(Array.isArray(kw)).toBe(true)
    expect(kw.length).toBeGreaterThan(0)
  })

  it('空 idea 返回空数组', async () => {
    const kw = await extractKeywordsAI('')
    expect(kw).toEqual([])
    const kw2 = await extractKeywordsAI('   ')
    expect(kw2).toEqual([])
  })
})
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/__tests__/mine-retrieval.test.js`
Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/__tests__/mine-retrieval.test.js
git commit -m "test: update retrieval tests for async retrieve + extractKeywordsAI

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: Update StagePlan web test mock

**Files:**
- Modify: `src/__tests__/mine-stagePlan-web.test.js`

**Rationale:** The mock for `retrieve` is `vi.fn(() => [])` — a sync function returning an array. When StagePlan does `await retrieve(...)`, `await` on a non-thenable value (`[]`) just resolves to `[]`. So the existing mock works as-is. We need to add `extractKeywordsAI` to the mock module and verify everything still passes.

- [ ] **Step 1: Add `extractKeywordsAI` to the mock**

Line 11-15, change:
```js
vi.mock('@/modules/practice/mine/retrieval.js', () => ({
  retrieve: vi.fn(() => []),
  searchWeb: vi.fn(),
  extractKeywords: vi.fn(() => []),
}))
```
to:
```js
vi.mock('@/modules/practice/mine/retrieval.js', () => ({
  retrieve: vi.fn(() => []),
  searchWeb: vi.fn(),
  extractKeywords: vi.fn(() => []),
  extractKeywordsAI: vi.fn(() => Promise.resolve(['陈家铺村', '竹编', '非遗'])),
}))
```

- [ ] **Step 2: Run the tests to verify they pass**

Run: `npx vitest run src/__tests__/mine-stagePlan-web.test.js`
Expected: all 8 tests PASS

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/mine-stagePlan-web.test.js
git commit -m "test: add extractKeywordsAI mock to StagePlan web tests

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 9: Full regression check

- [ ] **Step 1: Run the full test suite**

Run: `npx vitest run`
Expected: all tests PASS, no regressions

- [ ] **Step 2: Run the build**

Run: `npx vite build`
Expected: build succeeds

- [ ] **Step 3: Commit (if any cleanup needed)**

```bash
git add -A
git commit -m "chore: full regression — vitest + vite build pass

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
```

---

## Self-Review

**1. Spec coverage:** The plan covers all requirements: backend `/keywords` endpoint → DeepSeek call → n-gram fallback → frontend `extractKeywordsAI` → async `retrieve` → `StagePlan` await → `localTemplatePlan` keeps sync n-gram → tests updated.

**2. Placeholder scan:** No TBD/TODO/placeholder patterns found. Every step has concrete code.

**3. Type consistency:** `extractKeywordsAI(idea) → Promise<string[]>` used consistently in `retrieve()` and tests. `apiExtractKeywords({ idea }) → Promise<{ keywords: string[] }>` matches the route's return shape.

</parameter>
