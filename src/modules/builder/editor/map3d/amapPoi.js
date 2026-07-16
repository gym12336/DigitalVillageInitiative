// src/modules/builder/editor/map3d/amapPoi.js
import { getAmapWebKey } from './mapConfig.js'

export const PROVINCE_MAP = [
  { name: '不限', adminCode: '' },
  { name: '北京市', adminCode: '110000' },
  { name: '天津市', adminCode: '120000' },
  { name: '河北省', adminCode: '130000' },
  { name: '山西省', adminCode: '140000' },
  { name: '内蒙古自治区', adminCode: '150000' },
  { name: '辽宁省', adminCode: '210000' },
  { name: '吉林省', adminCode: '220000' },
  { name: '黑龙江省', adminCode: '230000' },
  { name: '上海市', adminCode: '310000' },
  { name: '江苏省', adminCode: '320000' },
  { name: '浙江省', adminCode: '330000' },
  { name: '安徽省', adminCode: '340000' },
  { name: '福建省', adminCode: '350000' },
  { name: '江西省', adminCode: '360000' },
  { name: '山东省', adminCode: '370000' },
  { name: '河南省', adminCode: '410000' },
  { name: '湖北省', adminCode: '420000' },
  { name: '湖南省', adminCode: '430000' },
  { name: '广东省', adminCode: '440000' },
  { name: '广西壮族自治区', adminCode: '450000' },
  { name: '海南省', adminCode: '460000' },
  { name: '重庆市', adminCode: '500000' },
  { name: '四川省', adminCode: '510000' },
  { name: '贵州省', adminCode: '520000' },
  { name: '云南省', adminCode: '530000' },
  { name: '西藏自治区', adminCode: '540000' },
  { name: '陕西省', adminCode: '610000' },
  { name: '甘肃省', adminCode: '620000' },
  { name: '青海省', adminCode: '630000' },
  { name: '宁夏回族自治区', adminCode: '640000' },
  { name: '新疆维吾尔自治区', adminCode: '650000' },
  { name: '香港特别行政区', adminCode: '810000' },
  { name: '澳门特别行政区', adminCode: '820000' },
  { name: '台湾省', adminCode: '710000' },
]

const SEARCH_TIMEOUT = 5000
const AMAP_POI_URL = 'https://restapi.amap.com/v3/place/text'

export async function searchVillages({ name, provinceCode = '', cityKeyword = '' }) {
  const key = getAmapWebKey()
  if (!key) {
    throw new Error('高德密钥未配置')
  }

  const params = new URLSearchParams({
    keywords: name,
    offset: '20',
    extensions: 'all',
    key,
  })

  if (provinceCode) {
    // citylimit=true 时 city 字段限定 adcode 范围内搜索
    params.set('city', provinceCode)
    params.set('citylimit', 'true')
  } else {
    params.set('city', '全国')
  }

  const url = `${AMAP_POI_URL}?${params.toString()}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT)

  let data
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) {
      throw new Error(`高德 POI 搜索返回 ${res.status}`)
    }
    data = await res.json()
  } finally {
    clearTimeout(timer)
  }

  if (!data || data.status !== '1' || !Array.isArray(data.pois)) {
    return []
  }

  let results = data.pois
    .filter(poi => poi.location)
    .map(poi => {
      const [lng, lat] = poi.location.split(',').map(Number)
      return {
        name: poi.name || '',
        address: poi.address || '',
        lng,
        lat,
      }
    })

  if (cityKeyword && cityKeyword.trim()) {
    const kw = cityKeyword.trim()
    results = results.filter(r => r.address.includes(kw))
  }

  return results
}

export function normalizeRegion(address) {
  if (!address) return ''
  const parts = []
  const match = address.match(
    /^(.+?(?:省|自治区|特别行政区|市))?(.+?(?:市|自治州|地区|盟))?(.+?(?:县|区|自治县|县级市|旗))?(.+?(?:乡|镇|街道))?$/
  )
  if (match) {
    if (match[1]) parts.push(match[1])
    if (match[2]) parts.push(match[2])
    if (match[3]) parts.push(match[3])
    if (match[4]) parts.push(match[4])
  }
  return parts.length > 0 ? parts.join(' · ') : address
}
