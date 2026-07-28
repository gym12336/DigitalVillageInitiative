import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import VoiceDetailView from '@/modules/voice/VoiceDetailView.vue'

const routeState = vi.hoisted(() => ({ params: { id: 'v1' } }))
const api = vi.hoisted(() => ({
  getDemand: vi.fn(),
  incrementView: vi.fn(),
  adjustFavorite: vi.fn(),
  listDemands: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useRoute: () => routeState }
})
vi.mock('@/modules/voice/api.js', () => api)

const demand = {
  id: 'v1', title: '乡村品牌设计需求', town: '青山镇', village: '桃花村',
  type: '产业帮扶', status: '待响应', majors: ['设计类'], publishTime: '2026-07-20',
  deadline: '2026-08-20', views: 20, favorites: 5, desc: '需求背景', expected: '品牌方案',
  contact: '张老师', phone: '138****0000', certBy: '青山镇团委',
}

function mountDetail() {
  return mount(VoiceDetailView, {
    attachTo: document.body,
    global: {
      stubs: {
        RouterLink: { props: ['to'], template: '<a><slot /></a>' },
      },
    },
  })
}

describe('VoiceDetailView', () => {
  beforeEach(() => {
    localStorage.clear()
    window.scrollTo = vi.fn()
    routeState.params.id = 'v1'
    api.getDemand.mockReset().mockResolvedValue({ ...demand })
    api.listDemands.mockReset().mockResolvedValue({ demands: [demand] })
    api.incrementView.mockReset().mockResolvedValue({ ...demand, views: 21 })
    api.adjustFavorite.mockReset().mockResolvedValue({ ...demand, favorites: 6 })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
  })

  it('收藏接口失败时回滚本地状态和展示计数', async () => {
    api.adjustFavorite.mockRejectedValueOnce(new Error('网络错误'))
    const wrapper = mountDetail()
    await flushPromises()

    expect(wrapper.find('.contact-block a').exists()).toBe(false)
    expect(wrapper.find('.phone-text').text()).toContain('隐私保护')

    const buttons = wrapper.findAll('.secondary-actions button')
    await buttons[1].trigger('click')
    await flushPromises()

    expect(JSON.parse(localStorage.getItem('sx.voice.faved'))).toEqual([])
    expect(wrapper.findAll('.secondary-actions button')[1].attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('.hero-stats').text()).toContain('5')
    expect(document.body.textContent).toContain('已恢复原状态')
    wrapper.unmount()
  })

  it('未知状态显示咨询进展且操作可用', async () => {
    api.getDemand.mockResolvedValueOnce({ ...demand, status: '待确认' })
    const wrapper = mountDetail()
    await flushPromises()

    expect(wrapper.find('.primary-action').text()).toContain('咨询进展')
    expect(wrapper.find('.primary-action').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('.status').classes()).toContain('st-unknown')
    wrapper.unmount()
  })

  it('404 不使用种子数据掩盖已下线需求', async () => {
    api.getDemand.mockRejectedValueOnce(Object.assign(new Error('not found'), { status: 404 }))
    const wrapper = mountDetail()
    await flushPromises()

    expect(wrapper.find('.error-card').text()).toContain('不存在或已下线')
    expect(wrapper.find('.hero').exists()).toBe(false)
    wrapper.unmount()
  })
})
