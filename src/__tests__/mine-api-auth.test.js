import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import {
  getToken,
  setToken,
  apiLogin,
  apiListDossiers,
  apiCreateDossier,
  apiGeneratePlan,
  apiSearchWeb,
  apiRegister,
  apiMe,
  apiListTeams,
  apiCreateTeam,
  apiJoinTeam,
  apiGetTeam,
  apiTeamMembers,
  apiLeaveTeam,
  apiGetDossier,
  apiUpdateDossier,
  apiDeleteDossier,
  apiImportDossiers,
} from '@/modules/practice/mine/api.js'

// 每例给一个可控的 fetch mock。
function mockFetch(status, bodyObj) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (bodyObj === undefined ? '' : JSON.stringify(bodyObj)),
  })
}

beforeEach(() => {
  if (typeof localStorage !== 'undefined') localStorage.clear()
  setToken('')
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('api.js token 存取', () => {
  it('setToken/getToken 往返，空串清除', () => {
    setToken('abc')
    expect(getToken()).toBe('abc')
    setToken('')
    expect(getToken()).toBe('')
  })
})

describe('api.js request 封装', () => {
  it('带 token 时自动加 Authorization 头', async () => {
    setToken('tok123')
    const f = mockFetch(200, { dossiers: [] })
    vi.stubGlobal('fetch', f)
    await apiListDossiers()
    const [, opts] = f.mock.calls[0]
    expect(opts.headers.Authorization).toBe('Bearer tok123')
  })

  it('POST 带 body 时序列化并设 Content-Type', async () => {
    const f = mockFetch(200, { user: { id: 1 } })
    vi.stubGlobal('fetch', f)
    await apiLogin({ username: 'a', password: 'b' })
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('/api/auth/login')
    expect(opts.method).toBe('POST')
    expect(opts.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(opts.body)).toEqual({ username: 'a', password: 'b' })
  })

  it('非 2xx 抛带 status 与后端 error 消息的错误', async () => {
    vi.stubGlobal('fetch', mockFetch(403, { error: '你不是该队成员' }))
    await expect(apiCreateDossier(1, { id: 'x' })).rejects.toMatchObject({
      status: 403,
      message: '你不是该队成员',
    })
  })

  it('网络层失败 → status 0 + 可读消息', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    await expect(apiListDossiers(1)).rejects.toMatchObject({ status: 0 })
  })

  it('列表接口带 teamId 查询参数并解包 dossiers 数组', async () => {
    const f = mockFetch(200, { dossiers: [{ id: 'a' }] })
    vi.stubGlobal('fetch', f)
    expect(await apiListDossiers(7)).toEqual([{ id: 'a' }])
    expect(f.mock.calls[0][0]).toContain('teamId=7')
  })

  it('建档把 teamId 合进 body', async () => {
    const f = mockFetch(201, { dossier: { id: 'x' } })
    vi.stubGlobal('fetch', f)
    await apiCreateDossier(4, { id: 'x', title: 'T' })
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('/api/dossiers')
    expect(JSON.parse(opts.body)).toEqual({ id: 'x', title: 'T', teamId: 4 })
  })

  it('apiGeneratePlan POST 到 /api/plan/generate 并解包 plan', async () => {
    const f = mockFetch(200, { plan: { source: 'ai', topic: 'X', phases: [] } })
    vi.stubGlobal('fetch', f)
    const plan = await apiGeneratePlan({
      idea: '去村里',
      refs: [{ source: 'village', id: 'v1' }],
      village: '陈家铺村',
      topic: '产业',
      startDate: '2026-07-10',
      endDate: '2026-07-20',
    })
    expect(plan.source).toBe('ai')
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('/api/plan/generate')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({
      idea: '去村里',
      refs: [{ source: 'village', id: 'v1' }],
      village: '陈家铺村',
      topic: '产业',
      startDate: '2026-07-10',
      endDate: '2026-07-20',
    })
  })
})

/** 模拟一个 200 响应。 */
function okJson(bodyObj) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(bodyObj),
  }
}

describe('apiSearchWeb', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('请求形状正确 → 路径 /api/search/web, method POST, body 含 village/idea', async () => {
    fetch.mockResolvedValueOnce(okJson({ results: [] }))
    await apiSearchWeb({ village: '陈家铺村', idea: '帮村民卖竹编' })
    const [url, opts] = fetch.mock.calls[fetch.mock.calls.length - 1]
    expect(url).toBe('/api/search/web')
    expect(opts.method).toBe('POST')
    const body = JSON.parse(opts.body)
    expect(body.village).toBe('陈家铺村')
    expect(body.idea).toBe('帮村民卖竹编')
  })

  it('接口返回 results → 透传 { results, overview }', async () => {
    fetch.mockResolvedValueOnce(okJson({
      results: [{ title: 'X', url: 'https://x.com', snippet: '...', dimension: 'overview', relevance: 'high' }],
    }))
    const data = await apiSearchWeb({ village: '陈家铺村' })
    expect(data.results).toHaveLength(1)
    expect(data.results[0].title).toBe('X')
    expect(data.overview).toBeUndefined()
  })

  it('接口失败 → 返回 { results: [], overview: null }', async () => {
    fetch.mockRejectedValueOnce(new Error('网络错误'))
    const data = await apiSearchWeb({ village: '陈家铺村' })
    expect(data.results).toEqual([])
    expect(data.overview).toBeNull()
  })
})

// —— 覆盖未测的 auth / team / dossier 包装函数 ——

describe('apiRegister / apiMe / apiLogin', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200,
      text: async () => JSON.stringify({ user: { id: 1 } }),
    }))
  })

  it('apiRegister POST /api/auth/register', async () => {
    await apiRegister({ username: 'new', password: 'pw', nickname: 'N' })
    const [url, opts] = fetch.mock.calls[fetch.mock.calls.length - 1]
    expect(url).toBe('/api/auth/register')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ username: 'new', password: 'pw', nickname: 'N' })
  })

  it('apiMe GET /api/auth/me', async () => {
    await apiMe()
    const [url, opts] = fetch.mock.calls[fetch.mock.calls.length - 1]
    expect(url).toBe('/api/auth/me')
    expect(opts.method || 'GET').toBe('GET')
  })
})

describe('apiListTeams / apiCreateTeam / apiJoinTeam / apiGetTeam / apiTeamMembers / apiLeaveTeam', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('apiListTeams GET /api/teams，解包 teams 数组', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ teams: [{ id: 't1' }] }) })
    const teams = await apiListTeams()
    expect(teams).toEqual([{ id: 't1' }])
    expect(fetch.mock.calls[0][0]).toBe('/api/teams')
  })

  it('apiCreateTeam POST /api/teams，解包 team', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 201, text: async () => JSON.stringify({ team: { id: 't1', name: 'A队', inviteCode: 'ABC' } }) })
    const team = await apiCreateTeam('A队')
    expect(team.id).toBe('t1')
    const [, opts] = fetch.mock.calls[0]
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ name: 'A队' })
  })

  it('apiJoinTeam POST /api/teams/join，解包 team', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ team: { id: 't2', name: 'B队' } }) })
    const team = await apiJoinTeam('XYZ')
    expect(team.id).toBe('t2')
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toBe('/api/teams/join')
    expect(JSON.parse(opts.body)).toEqual({ inviteCode: 'XYZ' })
  })

  it('apiGetTeam GET /api/teams/:id，解包 team', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ team: { id: 't3' } }) })
    const team = await apiGetTeam('t3')
    expect(team.id).toBe('t3')
    expect(fetch.mock.calls[0][0]).toContain('/api/teams/t3')
  })

  it('apiTeamMembers GET /api/teams/:id/members，解包 members 数组', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ members: [{ id: 1 }] }) })
    const members = await apiTeamMembers('t1')
    expect(members).toEqual([{ id: 1 }])
    expect(fetch.mock.calls[0][0]).toContain('/members')
  })

  it('apiLeaveTeam DELETE /api/teams/:id/leave', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' })
    await apiLeaveTeam('t1')
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toContain('/leave')
    expect(opts.method).toBe('DELETE')
  })
})

describe('apiGetDossier / apiUpdateDossier / apiDeleteDossier / apiImportDossiers', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('apiGetDossier GET /api/dossiers/:id，解包 dossier', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ dossier: { id: 'd1' } }) })
    const d = await apiGetDossier('d1')
    expect(d.id).toBe('d1')
    expect(fetch.mock.calls[0][0]).toContain('/api/dossiers/d1')
  })

  it('apiUpdateDossier PUT /api/dossiers/:id，解包 dossier', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ dossier: { id: 'd2', title: 'T' } }) })
    const d = await apiUpdateDossier('d2', { title: 'T' })
    expect(d.title).toBe('T')
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toContain('/api/dossiers/d2')
    expect(opts.method).toBe('PUT')
  })

  it('apiDeleteDossier DELETE /api/dossiers/:id', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' })
    await apiDeleteDossier('d3')
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toContain('/api/dossiers/d3')
    expect(opts.method).toBe('DELETE')
  })

  it('apiImportDossiers POST /api/dossiers/import，带 teamId 和 dossiers', async () => {
    fetch.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ imported: 3 }) })
    await apiImportDossiers('t1', [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toBe('/api/dossiers/import')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ teamId: 't1', dossiers: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] })
  })
})

// —— 请求非 JSON 响应体 ——
describe('request 解析容错', () => {
  it('204 或空体 → 返回 null 不抛', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 204,
      text: async () => '',
    }))
    const result = await apiMe()
    expect(result).toBeNull()
  })

  it('JSON 解析失败 → 返回 null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200,
      text: async () => 'not json',
    }))
    const result = await apiMe()
    expect(result).toBeNull()
  })
})
