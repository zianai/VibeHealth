const test = require('node:test')
const assert = require('node:assert/strict')
const {
  ALPHA_MIN,
  HALO,
  PANEL_GAP,
  buildMask,
  cursorHits,
  figureRect,
  placePanel,
} = require('../electron/figure.cjs')

// 造一张横排 frames 帧、每帧 frameW×frameH 的 BGRA 精灵图；
// alpha(x, y, f) 给出该像素的 alpha。
function sheet(frames, frameW, frameH, alpha) {
  const width = frames * frameW
  const bitmap = Buffer.alloc(width * frameH * 4)
  for (let f = 0; f < frames; f++) {
    for (let y = 0; y < frameH; y++) {
      for (let x = 0; x < frameW; x++) {
        bitmap[(y * width + f * frameW + x) * 4 + 3] = alpha(x, y, f)
      }
    }
  }
  return { bitmap, width, height: frameH }
}

const solid = (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 30 ? 255 : 0)

test('mask unions every frame, keeps a tight visible box, and the halo stops at the frame edge', () => {
  // 第 0 帧是中间的竖条，第 1 帧多出右下角一块：轮廓要两帧都算进去
  const source = sheet(2, 40, 40, (x, y, f) => (solid(x, y) || (f === 1 && x === 22 && y === 32) ? 255 : 0))
  const mask = buildMask(source.bitmap, source.width, source.height, 2)
  assert.deepEqual(mask.box, { x: 10, y: 10, width: 13, height: 23 })
  assert.equal(mask.solid[20 * 40 + 15], 1) // 竖条里
  assert.equal(mask.solid[15 * 40 + 10 - HALO], 1) // 放宽的那一圈里
  assert.equal(mask.solid[15 * 40 + 10 - HALO - 1], 0) // 再往外就穿透
  // 放宽不会越出人物图：贴着左边的像素只往右让出 HALO
  const edge = sheet(1, 20, 20, (x, y) => (x < 3 && y < 3 ? 255 : 0))
  const edgeMask = buildMask(edge.bitmap, edge.width, edge.height, 1)
  assert.deepEqual(edgeMask.box, { x: 0, y: 0, width: 3, height: 3 })
  assert.equal(edgeMask.solid[1 * 20 + 2 + HALO], 1)
  assert.equal(edgeMask.solid[1 * 20 + 3 + HALO], 0)
  assert.equal(edgeMask.solid.length, 20 * 20)
})

test('faint anti-aliased fringe does not count as visible, lift carries the outline upward', () => {
  const faint = sheet(1, 40, 40, (x, y) => (solid(x, y) ? ALPHA_MIN : 0))
  assert.equal(buildMask(faint.bitmap, faint.width, faint.height, 1).box.width, 10)
  const dimmer = sheet(1, 40, 40, (x, y) => (solid(x, y) ? ALPHA_MIN - 1 : 0))
  assert.deepEqual(buildMask(dimmer.bitmap, dimmer.width, dimmer.height, 1).box, { x: 0, y: 0, width: 0, height: 0 })

  const still = buildMask(faint.bitmap, faint.width, faint.height, 1)
  const lifted = buildMask(faint.bitmap, faint.width, faint.height, 1, 6)
  assert.deepEqual(still.box, { x: 10, y: 10, width: 10, height: 20 })
  assert.deepEqual(lifted.box, { x: 10, y: 4, width: 10, height: 26 })
})

test('a sheet that does not split into equal frames is rejected', () => {
  const source = sheet(3, 10, 10, () => 0)
  assert.throws(() => buildMask(source.bitmap, source.width + 1, source.height, 3), /does not split/)
})

test('clicks land on visible pixels, the halo around them, and the bubble — not on blank window', () => {
  // 桌宠窗口 300×360，人物图在 (71, 188) 的 225×170 格子里；人物是格子中间 100×150 的一块
  const frameW = 225
  const frameH = 170
  const source = sheet(1, frameW, frameH, (x, y) => (x >= 60 && x < 160 && y >= 10 && y < 160 ? 255 : 0))
  const masks = new Map([['idle', buildMask(source.bitmap, source.width, source.height, 1)]])
  const bounds = { x: 1000, y: 500, width: 300, height: 360 }
  const layout = { pose: 'idle', sprite: { x: 71, y: 188, width: frameW, height: frameH }, bubble: null }
  const at = (x, y) => cursorHits({ bounds, cursor: { x: bounds.x + x, y: bounds.y + y }, layout, masks })

  assert.equal(at(71 + 100, 188 + 80), true) // 身上
  assert.equal(at(71 + 160 - 1 + HALO, 188 + 72), true) // 轮廓外放宽的一圈
  assert.equal(at(71 + 160 + HALO, 188 + 72), false) // 再往外，虽然还在人物图格子里
  assert.equal(at(71 + 20, 188 + 72), false) // 人物图左侧的透明留白
  assert.equal(at(150, 100), false) // 窗口上部：平时留给气泡的空位
  assert.equal(at(2, 2), false) // 窗口角上

  const withBubble = { ...layout, bubble: { x: 8, y: 40, width: 284, height: 142 } }
  const bubbleAt = (x, y) => cursorHits({ bounds, cursor: { x: bounds.x + x, y: bounds.y + y }, layout: withBubble, masks })
  assert.equal(bubbleAt(150, 100), true)
  assert.equal(bubbleAt(150, 20), false)

  // 渲染端还没报来布局：交给调用方退回旧办法
  assert.equal(cursorHits({ bounds, cursor: { x: bounds.x + 171, y: bounds.y + 268 }, layout: null, masks }), null)
  assert.equal(cursorHits({ bounds, cursor: { x: bounds.x + 171, y: bounds.y + 268 }, layout: { pose: 'idle' }, masks }), null)
})

test('a pose without outline data still takes clicks on its whole frame', () => {
  const bounds = { x: 0, y: 0, width: 300, height: 360 }
  const layout = { pose: 'sip', sprite: { x: 71, y: 188, width: 225, height: 170 }, bubble: null }
  assert.equal(cursorHits({ bounds, cursor: { x: 80, y: 200 }, layout, masks: new Map() }), true)
  assert.equal(cursorHits({ bounds, cursor: { x: 10, y: 10 }, layout, masks: new Map() }), false)
})

test('the figure box follows the pose outline inside the pet window', () => {
  const source = sheet(1, 225, 170, (x, y) => (x >= 60 && x < 160 && y >= 10 && y < 160 ? 255 : 0))
  const masks = new Map([['idle', buildMask(source.bitmap, source.width, source.height, 1)]])
  const layout = { pose: 'idle', sprite: { x: 71, y: 188, width: 225, height: 170 }, bubble: null }
  const bounds = { x: 1000, y: 500, width: 300, height: 360 }
  assert.deepEqual(figureRect(layout, bounds, masks), { x: 1131, y: 698, width: 100, height: 150 })
  assert.deepEqual(figureRect({ ...layout, pose: 'sip' }, bounds, masks), { x: 1071, y: 688, width: 225, height: 170 })
  assert.equal(figureRect(null, bounds, masks), null)
})

// 屏幕工作区 1920×1040；面板窗口 260×334，卡片在 (12, 12) 的 236×293。
const area = { x: 0, y: 0, width: 1920, height: 1040 }
const card = { x: 12, y: 12, width: 236, height: 293 }
const panel = { width: 260, height: 334 }
// 人物在右下角：窗口 (1608, 672)，轮廓在窗口里的 (125, 190)
const corner = { x: 1608 + 125, y: 672 + 190, width: 117, height: 166 }
const cardRect = (spot) => ({ x: spot.x + card.x, y: spot.y + card.y, width: card.width, height: card.height })
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('panel sits a fixed gap left of the figure, as low as the work area allows', () => {
  const spot = placePanel({ figure: corner, bubble: null, area, card, panel })
  assert.equal(spot.side, 'left')
  assert.equal(spot.x, 1477) // 1608 + 125 - PANEL_GAP - 236 - 12
  const rect = cardRect(spot)
  assert.equal(corner.x - (rect.x + rect.width), PANEL_GAP)
  assert.equal(overlaps(rect, corner), false)
  // 脚底离工作区底边 12px，卡片想和脚底对齐就要探出工作区：整扇面板被抬回工作区里
  assert.equal(spot.y + panel.height, area.height)
  assert.ok(rect.y + rect.height <= corner.y + corner.height)
})

test('panel bottom edge lines up with the feet when there is room below', () => {
  const mid = { x: 1000, y: 400, width: 117, height: 166 }
  const spot = placePanel({ figure: mid, bubble: null, area, card, panel })
  const rect = cardRect(spot)
  assert.equal(spot.side, 'left')
  assert.equal(rect.y + rect.height, mid.y + mid.height)
  assert.equal(mid.x - (rect.x + rect.width), PANEL_GAP)
})

test('panel never leaves the work area, even when the feet sit below its bottom', () => {
  const low = { ...corner, y: 1040 - 40 }
  const spot = placePanel({ figure: low, bubble: null, area, card, panel })
  const rect = cardRect(spot)
  assert.equal(spot.y + panel.height, 1040)
  assert.equal(rect.y + rect.height, 1040 - 29)
})

test('no room on the left: the panel goes right above the figure (pet parked at the screen edge)', () => {
  // 躺着的人物：窗口贴着屏幕左边 (0, 680)，轮廓宽 151、高 98
  const lying = { x: 108, y: 680 + 258, width: 151, height: 98 }
  const spot = placePanel({ figure: lying, bubble: null, area, card, panel })
  const rect = cardRect(spot)
  assert.equal(spot.side, 'above')
  assert.equal(rect.y + rect.height, lying.y - PANEL_GAP)
  assert.equal(rect.x, lying.x)
  assert.equal(overlaps(rect, lying), false)
})

test('an open speech bubble is kept clear in every direction', () => {
  // 左边放得下，但气泡比人物更靠左：卡片要让开的是气泡的左缘
  const bubble = { x: 1608 + 8, y: 672 + 40, width: 284, height: 142 }
  const spot = placePanel({ figure: corner, bubble, area, card, panel })
  const rect = cardRect(spot)
  assert.equal(spot.side, 'left')
  assert.equal(bubble.x - (rect.x + rect.width), PANEL_GAP)
  assert.equal(overlaps(rect, bubble), false)
  assert.equal(overlaps(rect, corner), false)

  // 人物在屏幕左下角：走上方时，卡片底边在气泡顶上而不是人物顶上
  const edge = { x: 150, y: 1040 - 8 - 4 - 166, width: 117, height: 166 }
  const edgeBubble = { x: 8, y: edge.y - 178, width: 284, height: 142 }
  const above = placePanel({ figure: edge, bubble: edgeBubble, area, card, panel })
  const aboveRect = cardRect(above)
  assert.equal(above.side, 'above')
  assert.equal(aboveRect.y + aboveRect.height, edgeBubble.y - PANEL_GAP)
  assert.equal(aboveRect.x, edge.x)
  assert.equal(overlaps(aboveRect, edgeBubble), false)
})

test('right side is the third choice, clamped left placement the last resort', () => {
  // 人物又高又贴着屏幕上沿：左边、上方都放不下，只能到右侧
  const tall = { x: 108, y: 100, width: 151, height: 300 }
  const right = placePanel({ figure: tall, bubble: null, area, card, panel })
  const rightRect = cardRect(right)
  assert.equal(right.side, 'right')
  assert.equal(rightRect.x, tall.x + tall.width + PANEL_GAP)
  assert.equal(rightRect.y + rightRect.height, tall.y + tall.height)
  assert.equal(overlaps(rightRect, tall), false)

  // 四面都没有整块地方：仍然钳在工作区里
  const tiny = { x: 0, y: 0, width: 300, height: 200 }
  const squeezed = placePanel({ figure: { x: 120, y: 60, width: 100, height: 100 }, bubble: null, area: tiny, card, panel })
  assert.deepEqual(squeezed, { side: 'left', x: 0, y: 0 })
})

test('halo and panel gap stay small: the invisible part is a thin rim, not a box', () => {
  assert.ok(HALO <= 4)
  assert.ok(PANEL_GAP <= 8)
})
