// src/modules/builder/editor/map3d/mapConfig.js

let _amapJsKey = ''
let _amapWebKey = ''
let _amapSecurityJsCode = ''
let _fetched = false

export async function fetchMapConfig() {
  if (_fetched) return
  try {
    const res = await fetch('/api/config')
    if (res.ok) {
      const data = await res.json()
      _amapJsKey = data.amapJsKey || ''
      _amapWebKey = data.amapWebKey || ''
      _amapSecurityJsCode = data.amapSecurityJsCode || ''
    }
  } catch (e) {
    console.warn('[map3d] 获取密钥配置失败，地图功能将受限:', e)
  }
  _fetched = true
}

export function getAmapJsKey() {
  return _amapJsKey
}

export function getAmapWebKey() {
  return _amapWebKey
}

export function getAmapSecurityJsCode() {
  return _amapSecurityJsCode
}
