// 人物轮廓：把姿态精灵图缩到屏幕上的尺寸，记下哪些像素看得见。
// 桌宠的点击和右键面板都贴这张轮廓，不再贴 300×360 的窗口矩形——
// 站着时人物只占窗口一成多，其余是给气泡留的空位。
// 这里只有纯计算，不碰 Electron；test/figure.test.cjs 直接跑。

const ALPHA_MIN = 12 // 缩到显示尺寸后，alpha 低于它就当看不见（抗锯齿的残边）
const HALO = 4 // 轮廓外放宽的像素：边上也好点、好抓，但仍然贴着人物
const PANEL_GAP = 8 // 面板卡片和人物轮廓之间留的空

function inside(rect, x, y) {
  return x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height
}

// bitmap：整张精灵图缩到显示尺寸后的 BGRA（nativeImage.toBitmap()），横排 frames 帧。
// 各帧取并集，动画播到哪一帧轮廓都成立。lift 是整个人会上移的像素数（轻跳）。
function buildMask(bitmap, width, height, frames, lift = 0) {
  if (!(frames > 0) || width % frames) throw new Error(`sheet ${width}x${height} does not split into ${frames} frames`)
  if (bitmap.length < width * height * 4) throw new Error(`bitmap has ${bitmap.length} bytes, expected ${width * height * 4}`)
  const frameW = width / frames
  const frameH = height
  let visible = new Uint8Array(frameW * frameH)
  for (let f = 0; f < frames; f++) {
    const base = f * frameW
    for (let y = 0; y < frameH; y++) {
      for (let x = 0; x < frameW; x++) {
        if (bitmap[(y * width + base + x) * 4 + 3] >= ALPHA_MIN) visible[y * frameW + x] = 1
      }
    }
  }
  let box = null
  if (lift > 0) {
    const lifted = new Uint8Array(visible)
    for (let y = frameH - 1 - lift; y >= 0; y--) {
      for (let x = 0; x < frameW; x++) {
        if (visible[(y + lift) * frameW + x]) lifted[y * frameW + x] = 1
      }
    }
    visible = lifted
  }
  const solid = new Uint8Array(visible.length)
  for (let y = 0; y < frameH; y++) {
    for (let x = 0; x < frameW; x++) {
      if (!visible[y * frameW + x]) continue
      if (!box) box = { x, y, width: 1, height: 1 }
      box.x = Math.min(box.x, x)
      box.width = Math.max(box.width, x - box.x + 1)
      box.height = Math.max(box.height, y - box.y + 1)
      for (let dy = -HALO; dy <= HALO; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= frameH) continue
        for (let dx = -HALO; dx <= HALO; dx++) {
          const xx = x + dx
          if (xx >= 0 && xx < frameW) solid[yy * frameW + xx] = 1
        }
      }
    }
  }
  return {
    width: frameW,
    height: frameH,
    solid,
    // 看得见的像素的外接框（不含放宽的那一圈），坐标在单帧人物图内
    box: box || { x: 0, y: 0, width: 0, height: 0 },
  }
}

// 光标是否点在人物身上：看得见的像素、它们外圈那一点放宽、或者气泡。
// 返回 null 表示渲染端还没报来布局，调用方自己退回旧办法。
// layout：{ pose, sprite: {x,y,width,height}, bubble: rect|null }，坐标相对桌宠窗口。
function cursorHits({ bounds, cursor, layout, masks }) {
  if (!layout || !layout.sprite) return null
  const x = cursor.x - bounds.x
  const y = cursor.y - bounds.y
  if (layout.bubble && inside(layout.bubble, x, y)) return true
  const sprite = layout.sprite
  if (!inside(sprite, x, y)) return false
  const mask = masks.get(layout.pose)
  if (!mask) return true // 没有这张姿态的轮廓数据：整格人物图都能点，不至于点不动
  const u = x - sprite.x
  const v = y - sprite.y
  return mask.solid[v * mask.width + u] === 1
}

// 人物看得见的那一块在屏幕上的位置。没有轮廓时退一格，按整格人物图算。
function figureRect(layout, bounds, masks) {
  if (!layout || !layout.sprite) return null
  const sprite = layout.sprite
  const mask = masks.get(layout.pose)
  const box = mask ? mask.box : { x: 0, y: 0, width: sprite.width, height: sprite.height }
  return {
    x: bounds.x + sprite.x + box.x,
    y: bounds.y + sprite.y + box.y,
    width: box.width,
    height: box.height,
  }
}

// 右键面板摆在人物旁边：卡片（不含阴影边）离人物轮廓 PANEL_GAP 像素，压不到人物，
// 气泡开着时也压不到气泡。依次试人物左侧（卡片底边对齐脚底）、上方、右侧，
// 都放不下就钳在工作区里。坐标都是屏幕 DIP。
// figure/bubble：屏幕上的矩形；card：卡片在面板窗口里的位置；panel：面板窗口大小。
function placePanel({ figure, bubble, area, card, panel, gap = PANEL_GAP }) {
  const keep = bubble ? {
    x: Math.min(figure.x, bubble.x),
    y: Math.min(figure.y, bubble.y),
    width: Math.max(figure.x + figure.width, bubble.x + bubble.width) - Math.min(figure.x, bubble.x),
    height: Math.max(figure.y + figure.height, bubble.y + bubble.height) - Math.min(figure.y, bubble.y),
  } : figure
  const minX = area.x
  const maxX = area.x + area.width - panel.width
  const minY = area.y
  const maxY = area.y + area.height - panel.height
  // 先夹上限再抬到工作区起点：工作区比面板还小时，面板留在工作区左上角
  const clampX = (x) => Math.round(Math.max(minX, Math.min(x, maxX)))
  const clampY = (y) => Math.round(Math.max(minY, Math.min(y, maxY)))
  const feet = figure.y + figure.height
  const beside = { x: keep.x - gap - card.width - card.x, y: feet - card.height - card.y }
  const above = { x: figure.x - card.x, y: keep.y - gap - card.height - card.y }
  const after = { x: keep.x + keep.width + gap - card.x, y: beside.y }
  if (beside.x >= minX) return { side: 'left', x: Math.round(beside.x), y: clampY(beside.y) }
  if (above.y >= minY) return { side: 'above', x: clampX(above.x), y: Math.round(above.y) }
  if (after.x <= maxX) return { side: 'right', x: Math.round(after.x), y: clampY(after.y) }
  return { side: 'left', x: clampX(beside.x), y: clampY(beside.y) }
}

module.exports = { ALPHA_MIN, HALO, PANEL_GAP, buildMask, cursorHits, figureRect, placePanel }
