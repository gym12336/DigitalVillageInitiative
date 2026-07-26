// 村庄海报生成：纯 Canvas 绘制竖版分享图，无第三方依赖。
// 封面图跨域可能污染画布导致 toDataURL 失败，故 try 加载封面、失败则用暖绿渐变兜底。

const W = 800
const H = 1200

/** 加载图片，超时或失败返回 null（不阻塞海报生成）。 */
function loadImage(src, timeout = 4000) {
  return new Promise((resolve) => {
    if (!src) return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    let done = false
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    img.onload = () => finish(img)
    img.onerror = () => finish(null)
    setTimeout(() => finish(null), timeout)
    img.src = src
  })
}

/** 圆角矩形路径 */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** 按宽度断行绘制文本，返回结束的 y 坐标 */
function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 99) {
  const chars = String(text || '').split('')
  let line = ''
  let lines = 0
  for (const ch of chars) {
    const test = line + ch
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y)
      line = ch
      y += lineH
      if (++lines >= maxLines - 1) break
    } else {
      line = test
    }
  }
  ctx.fillText(line, x, y)
  return y + lineH
}

/**
 * 生成村庄海报，返回 dataURL（image/png）。
 * @param {object} village 村庄详情对象
 * @returns {Promise<string|null>} dataURL；封面污染画布导致导出失败时返回 null
 */
export async function generateVillagePoster(village) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')

  // 背景：米纸底
  ctx.fillStyle = '#faf7f0'
  ctx.fillRect(0, 0, W, H)

  // 顶部封面区（含渐变兜底）
  const coverH = 520
  const cover = await loadImage(village?.cover)
  if (cover) {
    // 等比裁剪填满
    const scale = Math.max(W / cover.width, coverH / cover.height)
    const dw = cover.width * scale
    const dh = cover.height * scale
    ctx.drawImage(cover, (W - dw) / 2, (coverH - dh) / 2, dw, dh)
  } else {
    const g = ctx.createLinearGradient(0, 0, W, coverH)
    g.addColorStop(0, '#4d6b3e')
    g.addColorStop(1, '#6b8c5c')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, coverH)
  }
  // 封面底部压暗，保证文字可读
  const shade = ctx.createLinearGradient(0, coverH - 200, 0, coverH)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,.55)')
  ctx.fillStyle = shade
  ctx.fillRect(0, coverH - 200, W, 200)

  // 顶部栏目角标
  ctx.fillStyle = 'rgba(255,255,255,.9)'
  ctx.font = '600 26px "Microsoft YaHei", sans-serif'
  ctx.fillText('乡村百科 · 数乡计划', 48, 64)

  // 村名（封面底部）
  ctx.fillStyle = '#fff'
  ctx.font = '700 60px "KaiTi", "STKaiti", serif'
  ctx.fillText(village?.name || '乡村', 48, coverH - 96)
  // 地点
  ctx.fillStyle = 'rgba(255,255,255,.92)'
  ctx.font = '400 28px "Microsoft YaHei", sans-serif'
  const loc = [village?.province, village?.city, village?.district].filter(Boolean).join(' · ')
  ctx.fillText(loc, 50, coverH - 50)

  let y = coverH + 70

  // 荣誉徽章（最多 3 个）
  const honors = (village?.honors || []).slice(0, 3)
  if (honors.length) {
    let bx = 48
    ctx.font = '600 22px "Microsoft YaHei", sans-serif'
    for (const h of honors) {
      const tw = ctx.measureText(h).width
      const bw = tw + 40
      if (bx + bw > W - 48) break
      ctx.fillStyle = '#eef3e8'
      roundRect(ctx, bx, y - 30, bw, 44, 22)
      ctx.fill()
      ctx.fillStyle = '#4d6b3e'
      ctx.fillText(h, bx + 20, y)
      bx += bw + 14
    }
    y += 70
  }

  // 简介
  if (village?.summary) {
    ctx.fillStyle = '#5a5648'
    ctx.font = '400 28px "Microsoft YaHei", sans-serif'
    y = wrapText(ctx, village.summary, 48, y, W - 96, 44, 4) + 20
  }

  // 速览事实（两列）
  const facts = village?.facts || {}
  const factItems = [
    ['🏔️ 海拔', facts.elevation],
    ['🏛️ 建村', facts.founded],
    ['🏘️ 规模', facts.scale],
    ['🌸 最佳季节', facts.bestSeason],
  ].filter(([, v]) => v)
  if (factItems.length) {
    y += 10
    const colW = (W - 96 - 24) / 2
    for (let i = 0; i < factItems.length; i++) {
      const col = i % 2
      const row = Math.floor(i / 2)
      const fx = 48 + col * (colW + 24)
      const fy = y + row * 96
      ctx.fillStyle = '#fff'
      roundRect(ctx, fx, fy, colW, 80, 14)
      ctx.fill()
      ctx.strokeStyle = '#ede8e0'
      ctx.lineWidth = 1
      roundRect(ctx, fx, fy, colW, 80, 14)
      ctx.stroke()
      ctx.fillStyle = '#8a8577'
      ctx.font = '600 20px "Microsoft YaHei", sans-serif'
      ctx.fillText(factItems[i][0], fx + 20, fy + 32)
      ctx.fillStyle = '#3a3a3a'
      ctx.font = '600 22px "Microsoft YaHei", sans-serif'
      const val = String(factItems[i][1])
      const short = val.length > 14 ? val.slice(0, 13) + '…' : val
      ctx.fillText(short, fx + 20, fy + 62)
    }
    y += Math.ceil(factItems.length / 2) * 96 + 20
  }

  // 底部落款
  ctx.fillStyle = '#4d6b3e'
  roundRect(ctx, 0, H - 100, W, 100, 0)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,.95)'
  ctx.font = '600 26px "Microsoft YaHei", sans-serif'
  ctx.fillText('数乡计划 · 一村一页，读懂中国乡村', 48, H - 42)

  try {
    return canvas.toDataURL('image/png')
  } catch {
    return null // 封面跨域污染画布
  }
}

/** 触发浏览器下载 dataURL */
export function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
