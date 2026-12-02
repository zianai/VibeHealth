const zlib = require('zlib')

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

// 偶奇规则的多边形包含测试
function inPoly(px, py, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

// 旋转椭圆包含测试（θ 为 y 向下坐标系里的顺时针角，度）
function inEllipse(px, py, cx, cy, rx, ry, deg) {
  const t = (deg * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)
  const dx = px - cx
  const dy = py - cy
  const u = dx * cos + dy * sin
  const v = -dx * sin + dy * cos
  return (u / rx) ** 2 + (v / ry) ** 2 <= 1
}

function inWedge(px, py, apex, left, right) {
  return inPoly(px, py, [apex, left, right])
}

// 鲸尾鳍：照 idle 图里人物自己的尾巴描——两片圆瓣（旋转椭圆，
// 外倾 30°）+ 中间深 U 凹口（减去楔形）+ 短茎（梯形）。
// 全部单位坐标（0..1），绘制时整体缩 0.9 留圆边呼吸。
const LOBES = [
  { cx: 0.35, cy: 0.36, rx: 0.155, ry: 0.19, deg: -30 },
  { cx: 0.65, cy: 0.36, rx: 0.155, ry: 0.19, deg: 30 },
]
const NOTCH = { apex: [0.5, 0.13], left: [0.468, 0.44], right: [0.532, 0.44] }
const STEM = [
  [0.46, 0.46],
  [0.54, 0.46],
  [0.512, 0.84],
  [0.488, 0.84],
]

function flukeAt(px, py) {
  if (inWedge(px, py, NOTCH.apex, NOTCH.left, NOTCH.right)) return false
  if (inPoly(px, py, STEM)) return true
  for (const l of LOBES) {
    if (inEllipse(px, py, l.cx, l.cy, l.rx, l.ry, l.deg)) return true
  }
  return false
}

function mapUnit(x, y, scale) {
  return [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]
}

// 围裙白圆底 + 深蓝鲸尾鳍。4× 超采样，边缘平滑。
function trayPng(size) {
  const SS = 4
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2 + size * 0.02
  const radius = size * 0.42
  // 尾鳍整体缩 0.9，圆边留呼吸
  const lobes = LOBES.map((l) => {
    const [cx, cy] = mapUnit(l.cx, l.cy, 0.9)
    return { cx: cx * size, cy: cy * size, rx: l.rx * size * 0.9, ry: l.ry * size * 0.9, deg: l.deg }
  })
  const notch = {
    apex: mapUnit(...NOTCH.apex, 0.9).map((v) => v * size),
    left: mapUnit(...NOTCH.left, 0.9).map((v) => v * size),
    right: mapUnit(...NOTCH.right, 0.9).map((v) => v * size),
  }
  const stem = STEM.map(([x, y]) => mapUnit(x, y, 0.9).map((v) => v * size))

  const NAVY = [58, 76, 120]
  const CREAM = [253, 248, 239]

  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < size; x++) {
      let covCircle = 0
      let covFluke = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS
          const py = y + (sy + 0.5) / SS
          const dx = px - cx
          const dy = py - cy
          if (dx * dx + dy * dy <= radius * radius) {
            covCircle++
            let inside = false
            if (inPoly(px, py, stem)) inside = true
            else if (!inWedge(px, py, notch.apex, notch.left, notch.right)) {
              for (const l of lobes) {
                if (inEllipse(px, py, l.cx, l.cy, l.rx, l.ry, l.deg)) {
                  inside = true
                  break
                }
              }
            }
            if (inside) covFluke++
          }
        }
      }
      const total = SS * SS
      const i = y * stride + 1 + x * 4
      const aCircle = covCircle / total
      const aFluke = covFluke / total
      // 先铺底色（圆外 alpha 0），再把尾鳍混上去
      const baseR = CREAM[0] * aCircle
      const baseG = CREAM[1] * aCircle
      const baseB = CREAM[2] * aCircle
      raw[i] = Math.round(baseR + (NAVY[0] - baseR) * aFluke)
      raw[i + 1] = Math.round(baseG + (NAVY[1] - baseG) * aFluke)
      raw[i + 2] = Math.round(baseB + (NAVY[2] - baseB) * aFluke)
      raw[i + 3] = Math.round(255 * aCircle)
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// —— 旧版米色圆脸：不再被引用，先留着以便回退 ——
function circlePng(size) {
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2 + size * 0.04
  const radius = size * 0.4

  function dot(px, py, rad, red, green, blue) {
    const r2 = rad * rad
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - px
        const dy = y - py
        if (dx * dx + dy * dy > r2) continue
        const i = y * stride + 1 + x * 4
        if (raw[i + 3] === 0) continue
        raw[i] = red
        raw[i + 1] = green
        raw[i + 2] = blue
        raw[i + 3] = 255
      }
    }
  }

  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < size; x++) {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy)
      let alpha = 0
      if (dist <= radius) alpha = 255
      else if (dist <= radius + 1) alpha = Math.round((radius + 1 - dist) * 255)
      const i = y * stride + 1 + x * 4
      raw[i] = 242
      raw[i + 1] = 226
      raw[i + 2] = 210
      raw[i + 3] = alpha
    }
  }

  dot(size * 0.38, size * 0.5, size * 0.055, 36, 48, 44)
  dot(size * 0.62, size * 0.5, size * 0.055, 36, 48, 44)
  dot(size * 0.5, size * 0.22, size * 0.07, 110, 139, 114)

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

module.exports = { trayPng, circlePng }
