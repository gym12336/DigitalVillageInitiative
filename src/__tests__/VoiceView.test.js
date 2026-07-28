import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

import VoiceView from '@/modules/voice/VoiceView.vue'

const api = vi.hoisted(() => ({
  listDemands: vi.fn(),
  listQa: vi.fn(),
}))

vi.mock('@/modules/voice/api.js', () => api)

const demand = {
  id: 'v-test', title: '农产品品牌设计需求', town: '青山镇', village: '桃花村',
  type: '产业帮扶', status: '待响应', majors: ['设计类'], publishTime: '2026-07-20',
  deadline: '2026-08-20', views: 20, favorites: 5, desc: '希望青年团队帮助设计品牌。',
  certBy: '青山镇团委',
}

function mountView() {
  return mount(VoiceView, {
    attachTo: document.body,
    global: {
      stubs: {
        RouterLink: { props: ['to'], template: '<a><slot /></a>' },
      },
    },
  })
}

describe('VoiceView', () => {
  beforeEach(() => {
    localStorage.clear()
    api.listDemands.mockReset().mockResolvedValue({ demands: [demand] })
    api.listQa.mockReset().mockResolvedValue([])
  })

  afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
  })

  it('问答加载失败时仍正常展示需求列表', async () => {
    api.listQa.mockRejectedValueOnce(new Error('问答不可用'))
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.findAll('.demand-card')).toHaveLength(1)
    expect(wrapper.find('.demand-card').text()).toContain('农产品品牌设计需求')
    expect(wrapper.find('.qa-notice').text()).toContain('只读知识库')
    wrapper.unmount()
  })

  it('仅看我的收藏会按本地收藏集合筛选', async () => {
    localStorage.setItem('sx.voice.faved', JSON.stringify(['v-test']))
    const wrapper = mountView()
    await flushPromises()

    await wrapper.find('.favorite-toggle').trigger('click')
    expect(wrapper.findAll('.demand-card')).toHaveLength(1)
    expect(wrapper.find('.result-toolbar').text()).toContain('我收藏的需求')
    wrapper.unmount()
  })

  it('未接入发布接口时不显示虚假成功反馈', async () => {
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('.btn-publish').trigger('click')
    await flushPromises()

    expect(document.body.textContent).toContain('在线发布入口尚未开放')
    expect(document.body.textContent).not.toContain('发布成功')
    wrapper.unmount()
  })
})
