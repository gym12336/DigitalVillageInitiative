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
    // sensor cards have padding:12px 14px; header uses margin-bottom:6px
    expect(markup).not.toContain('padding:12px 14px')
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
