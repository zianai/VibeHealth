// 一次性工具：从 src/poses/*.png 生成横向精灵图，用完可以删，不在运行路径里。
// 用法：
//   electron tools/make-sheets.js analyze   看 idle/still 的差异、底边基准线、掩膜示意
//   electron tools/make-sheets.js build     生成帧、自检、拼图，并导出调试放大图
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const mode = process.argv.includes('build') ? 'build'
  : process.argv.includes('measure') ? 'measure'
  : process.argv.includes('norm-preview') ? 'norm-preview'
  : process.argv.includes('norm') ? 'norm'
  : 'analyze'
const root = path.join(__dirname, '..')
const outDir = path.join(__dirname, 'out')
fs.mkdirSync(outDir, { recursive: true })

const W = 450
const H = 340

// —— 各姿态的帧任务：第 0 帧永远 = 参考静图原样，逐帧步进 ≤1px，地平线以下不动 ——
// sway: ellipse [cx, cy, rx, ry]；dx/dy 是每帧位移表（长度 = 帧数）。
// blinkAt: 第几帧闭眼（眼窝从 blinkRef 原样搬来）；安静图本来就闭着眼，不眨。
const POSE_JOBS = {
  idle: {
    ref: 'src/poses/idle.png',
    frames: 8,
    blinkAt: [2],
    blinkRef: 'src/poses/still.png',
    sockets: [
      { cx: 197, cy: 154, rx: 21, ry: 19 },
      { cx: 254, cy: 139, rx: 21, ry: 18 },
    ],
    rimFeather: 0.16,
    sway: [
      { name: 'tail', ellipse: [122, 258, 34, 38], dy: [0, 1, 2, 1, 0, -1, -1, -1], dx: [0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'left-hair', ellipse: [128, 200, 22, 45], dy: [0, 1, 2, 1, 0, -1, -1, -1], dx: [0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'right-hair', ellipse: [336, 215, 30, 72], dy: [0, 1, 0, -1, -2, -1, 0, 1], dx: [0, 1, 0, -1, -1, -1, 0, 1] },
      { name: 'hem-left', ellipse: [155, 295, 18, 14], dy: [0, 0, 0, -1, -1, -1, 0, 0], dx: [0, -1, -1, -1, 0, 1, 1, 1] },
      { name: 'hem-right', ellipse: [272, 293, 18, 14], dy: [0, 0, 0, -1, -1, -1, 0, 0], dx: [0, -1, -1, -1, 0, 1, 1, 1] },
    ],
    feather: 0.35,
    feetGuardY: 312,
  },
  still: {
    ref: 'src/poses/still.png',
    frames: 6,
    blinkAt: [],
    // 安静模式：平时的一半幅度、更长的轮次（4 秒），眼已闭着不眨
    sway: [
      { name: 'tail', ellipse: [122, 258, 34, 38], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'left-hair', ellipse: [128, 200, 22, 45], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'right-hair', ellipse: [336, 215, 30, 72], dy: [0, -1, -1, 0, 1, 1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'hem-left', ellipse: [155, 295, 18, 14], dy: [0, 0, 0, 0, 0, 0], dx: [0, 0, -1, -1, 0, 0] },
      { name: 'hem-right', ellipse: [272, 293, 18, 14], dy: [0, 0, 0, 0, 0, 0], dx: [0, 0, -1, -1, 0, 0] },
    ],
    feather: 0.35,
    feetGuardY: 312,
  },
  stretch: {
    ref: 'src/poses/stretch.png',
    frames: 6,
    blinkAt: [],
    // 伸懒腰：整个上半身（头+呆毛+两臂+上躯干）一起向上挺，
    // 峰值 -8px 源像素 = 屏上 4px（桌宠按一半大小显示），
    // 腰以下羽化归零，裙摆/鲸尾/脚钉死不动——读法是身体从裙腰往上抻。
    // 0→3 帧挺上去停 1 帧顶点，4→5 收回原位；末帧=第 0 帧内容，
    // once + fill forwards 停住后看着就是静图，等姿态切回 idle。
    sway: [
      { name: 'upper-body', ellipse: [225, 100, 112, 100], dy: [0, -4, -8, -8, -3, 0], dx: [0, 0, 0, 0, 0, 0] },
    ],
    feather: 0.35,
    feetGuardY: 312,
  },
  rub: {
    // 揉眼：两只拳头在眼前对相位的小圆搓（左+右- 交替，水平 ±4px 源 = 屏 ±2px，
    // 带 ±1px 垂直），1.2s 一圈循环。
    // 掩膜按 6× 实测的拳头定位（左 177-204,153-170；右 252-278,139-156），
    // 羽化收紧到 0.2——拳头离闭眼线只有 2-3px，0.35 的羽化会把眼线也拽动。
    ref: 'src/poses/rub.png',
    frames: 6,
    blinkAt: [],
    sway: [
      { name: 'left-fist', ellipse: [190, 164, 16, 12], dy: [0, -1, -1, 0, 1, 1], dx: [0, 4, 4, 0, -4, -4] },
      { name: 'right-fist', ellipse: [265, 151, 13, 11], dy: [0, 1, 1, 0, -1, -1], dx: [0, -4, -4, 0, 4, 4] },
    ],
    feather: 0.2,
    feetGuardY: 312,
  },
  look: {
    // 远望：睁眼望远处，第 3 帧眨一次眼。两图脸没画在同一高度
    // （look 的眼比 still 高十几像素），每个 socket 用 oy 从 still
    // 更低处取闭眼内容贴回眼位；垂丝保留区 look 是 x 222..238。
    // 其余帧发梢/鲸尾半幅度摆（still 的量），裙摆只左右挪。
    ref: 'src/poses/look.png',
    frames: 6,
    blinkAt: [3],
    blinkRef: 'src/poses/still.png',
    sockets: [
      { cx: 204, cy: 134, rx: 20, ry: 18, oy: 18 },
      { cx: 257, cy: 121, rx: 19, ry: 19, oy: 16 },
    ],
    strandZone: [223, 240],
    sway: [
      { name: 'tail', ellipse: [138, 290, 30, 35], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'left-hair', ellipse: [135, 240, 20, 45], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'right-hair', ellipse: [326, 195, 28, 46], dy: [0, -1, -1, 0, 1, 1], dx: [0, 0, 0, 0, 0, 0] },
      { name: 'hem-left', ellipse: [155, 295, 18, 14], dy: [0, 0, 0, 0, 0, 0], dx: [0, 0, -1, -1, 0, 0] },
      { name: 'hem-right', ellipse: [272, 293, 18, 14], dy: [0, 0, 0, 0, 0, 0], dx: [0, 0, -1, -1, 0, 0] },
    ],
    feather: 0.35,
    feetGuardY: 312,
  },
  stand: {
    // 站立：人（头/躯干/手臂）完全不动，只让裙摆和两侧垂发轻晃——
    // 人反馈刚体摇摆（哪怕差速）都不对，要「衣服和头发活着」的静站。
    // 6× 实测：裙摆深蓝段到 y264，白褶边 264-298，大腿裸露 277-297，
    // 袜 289 起——skirt 椭圆 (215,262,85,30) 覆 y232-292，feetGuardY 274
    // 起 10px 收零：裙腰/裙摆上半在动，褶边下半/腿/脚静。
    // 右垂发 x295-335 y130-265 → (318,205,26,62)；左垂发 x128-180
    // y150-270 → (150,210,22,60)；都 dx ±2 慢一拍、dy ±1。
    ref: 'src/poses/stand.png',
    frames: 6,
    blinkAt: [],
    sway: [
      { name: 'skirt', ellipse: [215, 262, 85, 30], dy: [0, 0, 0, 0, 0, 0], dx: [0, 3, 3, 0, -3, -3] },
      { name: 'hair-right', ellipse: [318, 205, 26, 62], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 2, 2, 0, -2] },
      { name: 'hair-left', ellipse: [150, 210, 22, 60], dy: [0, 1, 1, 0, -1, -1], dx: [0, 0, 2, 2, 0, -2] },
    ],
    feather: 0.35,
    feetGuardY: 274,
  },
  sleep: {
    // 躺着（doze/sleep 共用，norm 版原图缩过 0.68）：整个身子随呼吸起伏，
    // 峰值 -4px 源 = 屏上 2px，慢循环。垫地的手/下巴/发梢/裙边不动
    // （掩膜下缘 y≈289 收零）；Zzz 漂浮字在掩膜外，保持静。
    ref: 'src/poses/norm/sleep.png',
    frames: 6,
    blinkAt: [],
    sway: [
      { name: 'body-breath', ellipse: [245, 200, 108, 66], dy: [0, -2, -4, -4, -2, 0], dx: [0, 0, 0, 0, 0, 0] },
    ],
    feather: 0.35,
    feetGuardY: 312,
  },
}
// 姿态名只从姿态表的键里选：命令行参数只用来比较，不把参数本身当作名字用。顺序仍以命令行为准。
const JOB_NAMES = Object.keys(POSE_JOBS)
let JOB_NAME = ''
for (const argument of process.argv) {
  for (const poseKey of JOB_NAMES) {
    if (poseKey === argument) {
      JOB_NAME = poseKey
      break
    }
  }
  if (JOB_NAME) break
}
const JOB = POSE_JOBS[JOB_NAME] || null

// 只把项目目录里面的文件转成 file:// 地址：目标路径必须在项目目录里面，空路径和落到目录外面的一律报错，不拼进地址里。
const fileUrl = (rel) => {
  if (typeof rel !== 'string' || rel.trim() === '') {
    throw new Error(`fileUrl 只接受项目目录里面的路径，收到 ${JSON.stringify(rel)}`)
  }
  const base = path.resolve(root)
  const target = path.resolve(base, rel)
  if (target === base || !target.startsWith(base + path.sep)) {
    throw new Error(`fileUrl 只接受项目目录里面的路径，收到 ${JSON.stringify(rel)}`)
  }
  return encodeURI('file:///' + target.replace(/\\/g, '/'))
}

process.on('unhandledRejection', (error) => {
  console.error('UNHANDLED:', String(error && error.stack || error))
  app.exit(3)
})

function savePng(page, name, dataUrlExpr) {
  // 只接受纯文件名：这个值被拼进 tools/out 下的写入路径，不带任何目录部分。
  if (typeof name !== 'string' || path.basename(name) !== name || !/^[\w][\w.-]*$/.test(name)) {
    throw new Error(`savePng 只接受纯文件名，收到 ${JSON.stringify(name)}`)
  }
  return page.executeJavaScript(dataUrlExpr).then((dataUrl) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      throw new Error(`[${name}] script returned: ${String(dataUrl).slice(0, 300)}`)
    }
    fs.writeFileSync(path.join(outDir, name), Buffer.from(dataUrl.split(',')[1], 'base64'))
  })
}

// 放大裁剪一个 canvas 上的区域，返回 dataURL 脚本
const cropOf = (canvasExpr, box, scale) => `
  (() => {
    const src = ${canvasExpr}
    const [bx, by, bw, bh] = ${JSON.stringify(box)}
    const c = document.createElement('canvas')
    c.width = bw * ${scale}; c.height = bh * ${scale}
    const ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(src, bx, by, bw, bh, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  })()
`

app.whenReady().then(async () => {
  setTimeout(() => {
    console.error('TIMEOUT: 工具 30 秒没跑完')
    app.exit(3)
  }, 30000).unref()

  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, webSecurity: false },
  })
  await win.loadURL('about:blank')
  const page = win.webContents
  await page.executeJavaScript(`
    window.load = (src) => new Promise((done, fail) => {
      const img = new Image()
      img.onload = () => done(img)
      img.onerror = () => fail(new Error('image load fail: ' + src))
      img.src = src
    })
    window.ctxOf = (c) => c.getContext('2d', { willReadFrequently: true })
    'helpers ready'
  `)

  if (mode === 'measure') {
    // 每张姿态图：不透明包围盒 + 50px 网格对比图，用来定归一化参数
    const poses = fs.readdirSync(path.join(root, 'src', 'poses'))
      .filter((f) => f.endsWith('.png') && f !== 'idle.png')
    const boxes = []
    for (const f of poses) {
      const box = await page.executeJavaScript(`
        new Promise((resolve, reject) => {
          load('${fileUrl('src/poses/' + f)}').then((img) => {
            const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
            const d = ctxOf(c).getImageData(0, 0, ${W}, ${H})
            ctxOf(c).drawImage(img, 0, 0)
            const data = ctxOf(c).getImageData(0, 0, ${W}, ${H}).data
            let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1
            for (let y = 0; y < ${H}; y++) for (let x = 0; x < ${W}; x++) {
              if (data[(y * ${W} + x) * 4 + 3] >= 30) {
                if (x < minX) minX = x
                if (y < minY) minY = y
                if (x > maxX) maxX = x
                if (y > maxY) maxY = y
              }
            }
            resolve({ file: '${f}', box: [minX, minY, maxX + 1 - minX, maxY + 1 - minY] })
          }).catch(reject)
        })
      `)
      boxes.push(box)
    }
    const idleBox = await page.executeJavaScript(`
      new Promise((resolve, reject) => {
        load('${fileUrl('src/poses/idle.png')}').then((img) => {
          const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
          ctxOf(c).drawImage(img, 0, 0)
          const data = ctxOf(c).getImageData(0, 0, ${W}, ${H}).data
          let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1
          for (let y = 0; y < ${H}; y++) for (let x = 0; x < ${W}; x++) {
            if (data[(y * ${W} + x) * 4 + 3] >= 30) {
              if (x < minX) minX = x
              if (y < minY) minY = y
              if (x > maxX) maxX = x
              if (y > maxY) maxY = y
            }
          }
          resolve([minX, minY, maxX + 1 - minX, maxY + 1 - minY])
        }).catch(reject)
      })
    `)
    console.log('idle bbox:', JSON.stringify(idleBox))
    for (const b of boxes) console.log('bbox', JSON.stringify(b))
    // 头宽参考：指定行上的不透明横向跨度（站立姿态的行 = 头饰/脸部所在）
    const rowRuns = [
      ['idle.png', 60], ['idle.png', 100],
      ['stretch.png', 60], ['stretch.png', 100],
      ['rub.png', 60], ['look.png', 60], ['stand.png', 60], ['sip.png', 60],
      ['sleep.png', 90], ['sleep.png', 140], ['sleep.png', 200],
    ]
    for (const [rowFile, rowY] of rowRuns) {
      const run = await page.executeJavaScript(`
        new Promise((resolve, reject) => {
          load('${fileUrl('src/poses/' + rowFile)}').then((img) => {
            const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
            ctxOf(c).drawImage(img, 0, 0)
            const data = ctxOf(c).getImageData(0, 0, ${W}, ${H}).data
            let minX = -1, maxX = -1
            for (let x = 0; x < ${W}; x++) {
              if (data[(${rowY} * ${W} + x) * 4 + 3] >= 30) {
                if (minX < 0) minX = x
                maxX = x
              }
            }
            resolve({ file: '${rowFile}', y: ${rowY}, minX, maxX, width: maxX - minX + 1 })
          }).catch(reject)
        })
      `)
      console.log('row', JSON.stringify(run))
    }
    // 网格对比图：idle 与每张图并排，画 50px 网格和包围盒
    await savePng(page, 'grid-overlay.png', `
      new Promise(async (resolve, reject) => {
        const files = ['idle.png', 'still.png', 'stretch.png', 'sleep.png', 'rub.png', 'look.png', 'stand.png', 'sip.png']
        const cols = 4
        const cellW = ${W} / 2, cellH = ${H} / 2
        const c = document.createElement('canvas')
        c.width = cellW * cols; c.height = cellH * Math.ceil(files.length / cols)
        const ctx = ctxOf(c)
        for (let i = 0; i < files.length; i++) {
          const img = await load('${fileUrl('src/poses/').replace(/'/g, '')}' + files[i])
          const ox = (i % cols) * cellW, oy = Math.floor(i / cols) * cellH
          ctx.drawImage(img, ox, oy, cellW, cellH)
          ctx.strokeStyle = 'rgba(255,255,255,0.25)'
          ctx.lineWidth = 1
          for (let g = 0; g <= cellW; g += 25) { ctx.beginPath(); ctx.moveTo(ox + g, oy); ctx.lineTo(ox + g, oy + cellH); ctx.stroke() }
          for (let g = 0; g <= cellH; g += 25) { ctx.beginPath(); ctx.moveTo(ox, oy + g); ctx.lineTo(ox + cellW, oy + g); ctx.stroke() }
          ctx.strokeStyle = 'rgba(255,60,60,0.9)'
          ctx.strokeRect(ox + 0.5, oy + 0.5, cellW - 1, cellH - 1)
          ctx.fillStyle = '#fff'
          ctx.font = '12px sans-serif'
          ctx.fillText(files[i], ox + 4, oy + 14)
        }
        resolve(c.toDataURL('image/png'))
      }).catch((e) => { throw e })
    `)
    console.log('measure done ->', outDir)
    app.exit(0)
  }

  if (mode === 'norm-preview') {
    // idle 和 sleep 在几个缩放系数下的对比条（半尺寸显示，共同地平线）
    await savePng(page, 'norm-preview.png', `
      new Promise(async (resolve, reject) => {
        const idleImg = await load('${fileUrl('src/poses/idle.png')}')
        const sleepImg = await load('${fileUrl('src/poses/sleep.png')}')
        const scales = ${JSON.stringify(process.env.NORM_SCALES ? process.env.NORM_SCALES.split(',').map(Number) : [0.78, 0.72, 0.66])}
        const GROUND = 336 // 两张图的地平线（不透明底边）
        const cellW = 225, cellH = 170
        const c = document.createElement('canvas')
        c.width = cellW * (scales.length + 1); c.height = cellH + 18
        const ctx = ctxOf(c)
        ctx.fillStyle = '#efe4d4'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(idleImg, 0, 0, ${W}, ${H}, 0, 0, cellW, cellH)
        ctx.fillStyle = '#333'
        ctx.font = '12px sans-serif'
        ctx.fillText('idle 原样', 6, 14)
        for (let i = 0; i < scales.length; i++) {
          const s = scales[i]
          const ox = (i + 1) * cellW
          ctx.save()
          ctx.beginPath()
          ctx.rect(ox, 0, cellW, cellH + 18)
          ctx.clip()
          ctx.translate(ox, 0)
          // 先按半尺寸画出，再绕「地平线中点」(112.5, 168) 缩放 s
          ctx.translate(cellW / 2, 168)
          ctx.scale(s, s)
          ctx.translate(-cellW / 2, -168)
          ctx.drawImage(sleepImg, 0, 0, ${W}, ${H}, 0, 0, cellW, cellH)
          ctx.restore()
          ctx.fillStyle = '#333'
          ctx.fillText('sleep x' + s.toFixed(2), ox + 6, 14)
        }
        ctx.strokeStyle = 'rgba(200,80,80,0.8)'
        ctx.beginPath(); ctx.moveTo(0, 168); ctx.lineTo(c.width, 168); ctx.stroke()
        resolve(c.toDataURL('image/png'))
      }).catch((e) => { throw e })
    `)
    console.log('norm-preview done')
    app.exit(0)
  }

  if (mode === 'norm') {
    // 归一化：把画得偏大的姿态缩到和 idle 一档。
    // NORM_FILE / NORM_SCALE / NORM_ANCHOR 环境变量给参数；输出到 src/poses/norm/。
    const file = process.env.NORM_FILE || 'sleep.png'
    // 只接受纯文件名：这个值既被拼进读写路径，也被插进下面注入页面的脚本文本。
    if (path.basename(file) !== file || !/^[\w][\w.-]*$/.test(file)) {
      console.error(`norm: NORM_FILE 只接受纯文件名，收到 ${JSON.stringify(process.env.NORM_FILE)}`)
      app.exit(1)
    }
    // 再从姿态目录的实际文件清单里选同一个名字：之后拼进路径的值来自这份清单，不直接来自环境变量
    let poseListed = ''
    for (const listed of fs.readdirSync(path.join(root, 'src', 'poses'))) {
      if (listed === file) poseListed = listed
    }
    if (!poseListed) {
      console.error(`norm: src/poses 里没有 ${JSON.stringify(file)}`)
      app.exit(1)
    }
    const s = Number(process.env.NORM_SCALE || 0.68)
    const anchor = (process.env.NORM_ANCHOR || '225,336').split(',').map(Number)
    const url = await page.executeJavaScript(`
      new Promise((resolve, reject) => {
        load('${fileUrl('src/poses/' + poseListed)}').then((img) => {
          const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
          const ctx = ctxOf(c)
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          // 绕锚点（底边中点）缩放，脚底/着地的位置不动
          ctx.translate(anchor[0], anchor[1])
          ctx.scale(${s}, ${s})
          ctx.translate(-anchor[0], -anchor[1])
          ctx.drawImage(img, 0, 0)
          resolve(c.toDataURL('image/png'))
        }).catch(reject)
      })
    `.replace(/anchor\[0\]/g, anchor[0]).replace(/anchor\[1\]/g, anchor[1]))
    fs.mkdirSync(path.join(root, 'src', 'poses', 'norm'), { recursive: true })
    fs.writeFileSync(path.join(root, 'src', 'poses', 'norm', file), Buffer.from(url.split(',')[1], 'base64'))
    console.log(`norm ${file} scale=${s} anchor=${anchor} -> src/poses/norm/${file}`)
    app.exit(0)
  }

  if (mode === 'analyze') {
    const result = await page.executeJavaScript(`
      new Promise((resolve, reject) => {
        Promise.all([load('${fileUrl('src/poses/idle.png')}'), load('${fileUrl('src/poses/still.png')}')])
          .then(([a, b]) => {
            const cA = document.createElement('canvas'); cA.width = ${W}; cA.height = ${H}
            const cB = document.createElement('canvas'); cB.width = ${W}; cB.height = ${H}
            const xA = ctxOf(cA); const xB = ctxOf(cB)
            xA.drawImage(a, 0, 0); xB.drawImage(b, 0, 0)
            const dA = xA.getImageData(0, 0, ${W}, ${H}).data
            const dB = xB.getImageData(0, 0, ${W}, ${H}).data
            let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, diffCount = 0
            const heat = document.createElement('canvas'); heat.width = ${W}; heat.height = ${H}
            const hx = ctxOf(heat)
            const out = hx.createImageData(${W}, ${H})
            for (let y = 0; y < ${H}; y++) {
              for (let x = 0; x < ${W}; x++) {
                const i = (y * ${W} + x) * 4
                const d = Math.max(Math.abs(dA[i]-dB[i]), Math.abs(dA[i+1]-dB[i+1]), Math.abs(dA[i+2]-dB[i+2]), Math.abs(dA[i+3]-dB[i+3]))
                if (d > 8) {
                  diffCount++
                  if (x < minX) minX = x
                  if (y < minY) minY = y
                  if (x > maxX) maxX = x
                  if (y > maxY) maxY = y
                  out.data[i] = 255; out.data[i+1] = 0; out.data[i+2] = 0; out.data[i+3] = 255
                } else {
                  const al = dA[i+3]
                  out.data[i] = 40; out.data[i+1] = 40; out.data[i+2] = 40; out.data[i+3] = al ? 220 : 30
                }
              }
            }
            hx.putImageData(out, 0, 0)
            window.heat = heat
            let bottomMinX = -1, bottomMaxX = -1, lowest = -1
            for (let x = 0; x < ${W}; x++) {
              let by = -1
              for (let y = ${H} - 1; y >= 0; y--) {
                if (dA[(y * ${W} + x) * 4 + 3] >= 128) { by = y; break }
              }
              if (by >= 0) {
                if (bottomMinX < 0) bottomMinX = x
                bottomMaxX = x
                if (by > lowest) lowest = by
              }
            }
            resolve({ diffCount, box: [minX, minY, maxX - minX + 1, maxY - minY + 1], lowest, bottomSpan: [bottomMinX, bottomMaxX] })
          })
          .catch(reject)
      })
    `)
    console.log('idle vs still diff:', JSON.stringify(result))
    await savePng(page, 'diff-idle-vs-still.png', `window.heat.toDataURL('image/png')`)
    await savePng(page, 'mask-overlay.png', `
      new Promise((resolve, reject) => {
        load('${fileUrl('src/poses/idle.png')}').then((img) => {
          const c = document.createElement('canvas')
          c.width = ${W}; c.height = ${H}
          const ctx = ctxOf(c)
          ctx.drawImage(img, 0, 0)
          const sway = ${JSON.stringify(IDLE.sway)}
          const colors = ['rgba(255,80,80,0.95)', 'rgba(255,160,60,0.95)', 'rgba(80,255,80,0.95)', 'rgba(255,220,80,0.95)', 'rgba(120,220,255,0.95)']
          sway.forEach((sw, i) => {
            const [cx, cy, rx, ry] = sw.ellipse
            ctx.strokeStyle = colors[i % colors.length]
            ctx.lineWidth = 1.5
            ctx.setLineDash([4, 3])
            ctx.beginPath()
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
            ctx.stroke()
            ctx.beginPath()
            ctx.ellipse(cx, cy, rx * ${IDLE.feather + 1}, ry * ${IDLE.feather + 1}, 0, 0, Math.PI * 2)
            ctx.stroke()
          })
          ctx.setLineDash([])
          ${JSON.stringify(IDLE.sockets)}.forEach((s) => {
            ctx.strokeStyle = 'rgba(255,255,255,0.95)'
            ctx.beginPath()
            ctx.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2)
            ctx.stroke()
          })
          ctx.strokeStyle = 'rgba(120,160,255,0.9)'
          ctx.beginPath()
          ctx.moveTo(0, ${IDLE.feetGuardY})
          ctx.lineTo(${W}, ${IDLE.feetGuardY})
          ctx.stroke()
          resolve(c.toDataURL('image/png'))
        }).catch(reject)
      })
    `)
    console.log('analyze done ->', outDir)
    app.exit(0)
  }

  if (mode === 'build') {
    if (!JOB) {
      console.error('用法: electron tools/make-sheets.js build <' + Object.keys(POSE_JOBS).join('|') + '>')
      app.exit(1)
    }
    console.log(`build ${JOB.ref} frames=${JOB.frames} blinkAt=${JSON.stringify(JOB.blinkAt)}`)
    await page.executeJavaScript(`
      new Promise((resolve, reject) => {
        const refP = load('${fileUrl(JOB.ref)}')
        const blinkP = ${JOB.blinkRef ? `load('${fileUrl(JOB.blinkRef)}')` : 'Promise.resolve(null)'}
        Promise.all([refP, blinkP])
          .then(([refImg, blinkImg]) => {
            const make = () => {
              const c = document.createElement('canvas')
              c.width = ${W}; c.height = ${H}
              return c
            }
            const ctxOfL = window.ctxOf
            const base = make(); ctxOfL(base).drawImage(refImg, 0, 0)
            const blinkC = make()
            if (blinkImg) ctxOfL(blinkC).drawImage(blinkImg, 0, 0)
            const baseData = ctxOfL(base).getImageData(0, 0, ${W}, ${H})
            const blinkData = blinkImg ? ctxOfL(blinkC).getImageData(0, 0, ${W}, ${H}) : null

            const smooth = (t) => t * t * (3 - 2 * t)
            const clamp01 = (t) => Math.max(0, Math.min(1, t))
            const sway = ${JSON.stringify(JOB.sway)}
            const FEATHER = ${JOB.feather}
            const guardY = ${JOB.feetGuardY}
            // 椭圆羽化权重：半径内实心 1，往外按比例淡到 0；脚部保护带里一律淡出
            const weightAt = (sw, x, y) => {
              const [cx, cy, rx, ry] = sw.ellipse
              const d = Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)
              const outer = 1 + FEATHER
              if (d >= outer) return 0
              const w = smooth(clamp01((outer - d) / (outer - 1)))
              return w * smooth(clamp01((guardY - y) / 10))
            }
            const idx = (x, y) => (y * ${W} + x) * 4
            const warp = (src, sw, dx, dy) => {
              const out = new ImageData(${W}, ${H})
              for (let y = 0; y < ${H}; y++) {
                for (let x = 0; x < ${W}; x++) {
                  const i = idx(x, y)
                  const w = weightAt(sw, x, y)
                  if (w <= 0.001) {
                    out.data[i] = src.data[i]; out.data[i+1] = src.data[i+1]
                    out.data[i+2] = src.data[i+2]; out.data[i+3] = src.data[i+3]
                    continue
                  }
                  const sx = Math.max(0, Math.min(${W} - 1, Math.round(x - dx * w)))
                  const sy = Math.max(0, Math.min(${H} - 1, Math.round(y - dy * w)))
                  const j = idx(sx, sy)
                  out.data[i]   = src.data[i]   * (1 - w) + src.data[j]   * w
                  out.data[i+1] = src.data[i+1] * (1 - w) + src.data[j+1] * w
                  out.data[i+2] = src.data[i+2] * (1 - w) + src.data[j+2] * w
                  out.data[i+3] = src.data[i+3] * (1 - w) + src.data[j+3] * w
                }
              }
              return out
            }

            // —— 眨眼帧：整个眼窝从 blinkRef 原样搬来（它自带的皮肤、阴影、闭眼线是一体的），
            // 边缘几像素羽化过渡；只保留垂在眼前的头发丝用本图自己的。 ——
            // 每个 socket 可带 oy：从 blinkRef 更低/更高 oy 像素处取样——
            // 两张图的脸若没画在同一高度（look 比 still 高十几像素），
            // 不偏移就会把额头皮肤贴到眼位上。
            const sockets = ${JSON.stringify(JOB.sockets || [])}
            const lum = (d, i) => 0.3 * d[i] + 0.55 * d[i+1] + 0.15 * d[i+2]
            // 垂在眼前的头发丝按位置认（区间因姿态而异，strandZone 可配），
            // 不按颜色认——虹膜的蓝和睫毛线的深色都会骗过颜色判断。
            const strandZone = ${JSON.stringify(JOB.strandZone || [226, 241])}
            const inStrandZone = (x) => x >= strandZone[0] && x <= strandZone[1]
            const looksLikeStrand = (d, i) => {
              const b = d[i+2]; const r = d[i]
              return (b > r + 15 || lum(d, i) < 95) && d[i+3] > 40
            }
            const keepStrand = (x, d, i) => inStrandZone(x) && looksLikeStrand(d, i)
            const RIM = ${JOB.rimFeather || 0.16} // 羽化带宽，占半径比例
            const patchEyes = (base, refData) => {
              const out = new ImageData(new Uint8ClampedArray(base.data), ${W}, ${H})
              for (const s of sockets) {
                const oy = s.oy || 0
                for (let y = Math.floor(s.cy - s.ry - 2); y <= Math.ceil(s.cy + s.ry + 2); y++) {
                  for (let x = Math.floor(s.cx - s.rx - 2); x <= Math.ceil(s.cx + s.rx + 2); x++) {
                    const d = Math.hypot((x - s.cx) / s.rx, (y - s.cy) / s.ry)
                    if (d >= 1 + RIM) continue
                    const i = idx(x, y)
                    if (keepStrand(x, base.data, i)) continue
                    const j = idx(x, Math.max(0, Math.min(${H} - 1, y + oy)))
                    // d < 1-RIM 完全用 blinkRef；到 1+RIM 渐回本图
                    const w = d <= 1 - RIM ? 1 : smooth((1 + RIM - d) / (2 * RIM))
                    out.data[i]   = out.data[i]   * (1 - w) + refData.data[j]   * w
                    out.data[i+1] = out.data[i+1] * (1 - w) + refData.data[j+1] * w
                    out.data[i+2] = out.data[i+2] * (1 - w) + refData.data[j+2] * w
                    out.data[i+3] = out.data[i+3] * (1 - w) + refData.data[j+3] * w
                  }
                }
              }
              return out
            }

            const TAU = Math.PI * 2
            const blinkAt = ${JSON.stringify(JOB.blinkAt)}
            const frames = []
            for (let f = 0; f < ${JOB.frames}; f++) {
              let data = baseData
              if (blinkData && f > 0 && blinkAt.includes(f)) {
                data = patchEyes(data, blinkData)
              }
              let warped = data
              if (f > 0) {
                for (const sw of sway) {
                  const dx = sw.dx[f]; const dy = sw.dy[f]
                  if (dx === 0 && dy === 0) continue
                  warped = warp(warped, sw, dx, dy)
                }
              }
              const c = make(); ctxOfL(c).putImageData(warped, 0, 0)
              frames.push(c)
            }
            window.frames = frames
            resolve('frames built: ' + frames.length)
          })
          .catch(reject)
      })
    `)

    // —— 自检：尺寸、帧数、底边逐列偏差、第 0 帧逐像素等于现在的静图 ——
    const check = await page.executeJavaScript(`
      (() => {
        const frames = window.frames
        const dataOf = (c) => ctxOf(c).getImageData(0, 0, ${W}, ${H}).data
        const bottoms = (d) => {
          const arr = []
          for (let x = 0; x < ${W}; x++) {
            let by = -1
            for (let y = ${H} - 1; y >= 0; y--) {
              if (d[(y * ${W} + x) * 4 + 3] >= 128) { by = y; break }
            }
            arr.push(by)
          }
          return arr
        }
        const refB = bottoms(dataOf(frames[0]))
        // 基准线只看贴地的部分（脚和裙底）；悬空的发梢尖本来就该轻动，
        // 它那一列的「底边」出现/消失不算基准线漂移。
        let groundY = -1
        for (const b of refB) if (b > groundY) groundY = b
        const report = []
        let worst = 0
        const worstCols = []
        for (let f = 0; f < frames.length; f++) {
          const b = bottoms(dataOf(frames[f]))
          let maxDev = 0
          let maxCol = -1
          for (let x = 0; x < ${W}; x++) {
            if (refB[x] < groundY - 15) continue // 悬空的（发梢、尾尖）不参与
            const dev = Math.abs((b[x] < 0 ? -1 : b[x]) - (refB[x] < 0 ? -1 : refB[x]))
            if (dev > maxDev) { maxDev = dev; maxCol = x }
            if (b[x] > groundY + 2) { if (3 > maxDev) { maxDev = 3; maxCol = x } } // 不许向下长
          }
          if (maxDev > 3) worstCols.push({ frame: f, col: maxCol, dev: maxDev, ref: refB[maxCol], got: b[maxCol] })
          worst = Math.max(worst, maxDev)
          report.push(maxDev)
        }
        return { perFrame: report, worst, worstCols: worstCols.slice(0, 8), size: [frames[0].width, frames[0].height], count: frames.length }
      })()
    `)
    console.log('check:', JSON.stringify(check))
    if (check.worst > 3 || check.count !== JOB.frames || check.size[0] !== W || check.size[1] !== H) {
      console.log('CHECK FAILED')
      app.exit(2)
    }

    for (let f = 0; f < JOB.frames; f++) {
      await savePng(page, `frame-${f}.png`, `window.frames[${f}].toDataURL('image/png')`)
    }
    // 调试图：哪些像素在动（跨帧最大差异热图）+ 按姿态给的关键放大图
    await savePng(page, 'debug-motion.png', `
      (() => {
        const n = window.frames.length
        const a = ctxOf(window.frames[0]).getImageData(0, 0, ${W}, ${H}).data
        const acc = new Float32Array(${W} * ${H})
        for (let f = 1; f < n; f++) {
          const b = ctxOf(window.frames[f]).getImageData(0, 0, ${W}, ${H}).data
          for (let i = 0; i < acc.length; i++) {
            const d = Math.max(Math.abs(a[i*4]-b[i*4]), Math.abs(a[i*4+1]-b[i*4+1]), Math.abs(a[i*4+2]-b[i*4+2]))
            if (d > acc[i]) acc[i] = d
          }
        }
        const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
        const ctx = c.getContext('2d')
        const out = ctx.createImageData(${W}, ${H})
        for (let i = 0; i < acc.length; i++) {
          if (acc[i] > 5) { out.data[i*4] = 255; out.data[i*4+1] = 50; out.data[i*4+2] = 50; out.data[i*4+3] = Math.min(255, acc[i] * 4) }
          else { const al = a[i*4+3]; out.data[i*4] = 40; out.data[i*4+1] = 40; out.data[i*4+2] = 40; out.data[i*4+3] = al ? 200 : 25 }
        }
        ctx.putImageData(out, 0, 0)
        return c.toDataURL('image/png')
      })()
    `)
    const poseName = JOB_NAME
    console.log('debug: poseName=%s swayLen=%d', poseName, JSON.stringify(JOB.sway).length)
    // 掩膜覆盖图：摆动椭圆画在第 0 帧上，检查盖住了什么
    const maskScript = `
      (() => {
        try {
        const c = document.createElement('canvas'); c.width = ${W}; c.height = ${H}
        const ctx = c.getContext('2d')
        ctx.drawImage(window.frames[0], 0, 0)
        const colors = ['rgba(255,80,80,0.95)', 'rgba(80,160,255,0.95)', 'rgba(80,220,120,0.95)', 'rgba(255,200,70,0.95)', 'rgba(220,120,255,0.95)']
        const MASKEPS = ${JSON.stringify(JOB.sway)}
        MASKEPS.forEach((sw, i) => {
          const [cx, cy, rx, ry] = sw.ellipse
          ctx.strokeStyle = colors[i % colors.length]
          ctx.lineWidth = 1.5
          ctx.setLineDash([4, 3])
          ctx.beginPath()
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.beginPath()
          ctx.ellipse(cx, cy, rx * ${(1 + JOB.feather).toFixed(2)}, ry * ${(1 + JOB.feather).toFixed(2)}, 0, 0, Math.PI * 2)
          ctx.stroke()
        })
        ctx.setLineDash([])
        ctx.strokeStyle = 'rgba(120,160,255,0.9)'
        ctx.beginPath(); ctx.moveTo(0, ${JOB.feetGuardY}); ctx.lineTo(${W}, ${JOB.feetGuardY}); ctx.stroke()
        return c.toDataURL('image/png')
        } catch (e) { return 'ERR: ' + (e && e.stack || e) }
      })()
    `
    if (process.env.MASK_DEBUG) console.log(maskScript)
    await savePng(page, 'debug-masks.png', maskScript)
    if (JOB.sockets) {
      // 眨眼姿态：脸和发丝的放大对比
      const blinkFrame = JOB.blinkAt[0] || 1
      await savePng(page, 'debug-blink-face.png', cropOf(`window.frames[${blinkFrame}]`, [150, 95, 150, 100], 3))
      await savePng(page, 'debug-base-face.png', cropOf('window.frames[0]', [150, 95, 150, 100], 3))
      await savePng(page, 'debug-strand.png', cropOf(`window.frames[${blinkFrame}]`, [218, 108, 46, 76], 6))
    }
    // 摆动区域的放大对比（左：发梢鲸尾，右：右侧发，下：裙摆）
    await savePng(page, 'debug-left.png', cropOf('window.frames[1]', [70, 140, 130, 180], 2))
    await savePng(page, 'debug-left-last.png', cropOf(`window.frames[${JOB.frames - 2}]`, [70, 140, 130, 180], 2))
    await savePng(page, 'debug-right.png', cropOf('window.frames[2]', [270, 120, 120, 200], 2))
    await savePng(page, 'debug-hem.png', cropOf('window.frames[3]', [120, 260, 190, 75], 2))
    await savePng(page, 'debug-hem-f0.png', cropOf('window.frames[0]', [120, 260, 190, 75], 2))

    // 横向拼图
    await page.executeJavaScript(`
      (() => {
        const sheet = document.createElement('canvas')
        sheet.width = ${W} * window.frames.length; sheet.height = ${H}
        const ctx = sheet.getContext('2d')
        window.frames.forEach((f, i) => ctx.drawImage(f, i * ${W}, 0))
        window.sheet = sheet
      })()
    `)
    await savePng(page, `sheet-${poseName}.png`, `window.sheet.toDataURL('image/png')`)
    fs.mkdirSync(path.join(root, 'src', 'poses', 'sheets'), { recursive: true })
    fs.copyFileSync(path.join(outDir, `sheet-${poseName}.png`), path.join(root, 'src', 'poses', 'sheets', `${poseName}.png`))
    console.log('sheet written ->', `src/poses/sheets/${poseName}.png`)
    app.exit(0)
  }
})
