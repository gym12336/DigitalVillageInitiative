import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

import GoodsView from '@/modules/goods/GoodsView.vue'

let wrapper

function findCard(name) {
  return wrapper.findAll('.goods-card').find((card) => card.text().includes(name))
}

async function openGoods(name) {
  await findCard(name).trigger('click')
  await nextTick()
}

async function closeDialog() {
  document.querySelector('.modal-close')?.click()
  await nextTick()
}

describe('GoodsView', () => {
  beforeEach(() => {
    localStorage.clear()
    wrapper = mount(GoodsView, { attachTo: document.body })
  })

  afterEach(() => {
    wrapper?.unmount()
    document.body.innerHTML = ''
    localStorage.clear()
  })

  it('按商品保存收藏并支持仅看我的收藏', async () => {
    await openGoods('深山百花蜜')
    const favoriteButton = [...document.querySelectorAll('.ghost-btn')]
      .find((button) => button.textContent.includes('收藏'))

    favoriteButton.click()
    await nextTick()

    const saved = JSON.parse(localStorage.getItem('shuxiang.goods.preferences.v1'))
    expect(saved.favoriteIds).toEqual(['honey-lishui'])
    expect(favoriteButton.textContent).toContain('已收藏')

    await closeDialog()
    await wrapper.find('.favorite-toggle').trigger('click')
    expect(wrapper.findAll('.goods-card')).toHaveLength(1)
    expect(wrapper.find('.goods-card').text()).toContain('深山百花蜜')

    await openGoods('深山百花蜜')
    const reopenedButton = [...document.querySelectorAll('.ghost-btn')]
      .find((button) => button.textContent.includes('收藏'))
    expect(reopenedButton.textContent).toContain('已收藏')
  })

  it('根据销售状态显示正确行动入口', async () => {
    const cases = [
      ['深山百花蜜', '联系购买'],
      ['古法腊肉', '参与预售'],
      ['草木染围巾', '支持众筹'],
    ]

    for (const [name, label] of cases) {
      await openGoods(name)
      expect(document.querySelector('.buy-btn').textContent.trim()).toBe(label)
      await closeDialog()
    }
  })
})
