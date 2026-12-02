// 姿态表：名字 → 图片、帧数、一轮毫秒数、loop（循环）或 once（只播一遍停在最后一帧）。
// 还没有精灵图的姿态先记 1 帧，指向原来的单帧 PNG；画好后把 frames 改成帧数即可。
const POSES = {
  idle: { src: 'poses/sheets/idle.png', frames: 8, ms: 2400, mode: 'loop' },
  still: { src: 'poses/sheets/still.png', frames: 6, ms: 4000, mode: 'loop' },
  stretch: { src: 'poses/stretch.png', frames: 1, ms: 1600, mode: 'once' },
  // 打盹和睡前共用躺着那张精灵图（norm/ 出发生成，按 idle 的头身比例缩过）；
  // 呼吸起伏循环，打盹播得更慢。
  doze: { src: 'poses/sheets/sleep.png', frames: 6, ms: 5000, mode: 'loop' },
  rub: { src: 'poses/sheets/rub.png', frames: 6, ms: 1200, mode: 'loop' },
  look: { src: 'poses/sheets/look.png', frames: 6, ms: 2800, mode: 'loop' },
  sleep: { src: 'poses/sheets/sleep.png', frames: 6, ms: 3500, mode: 'loop' },
  stand: { src: 'poses/stand.png', frames: 1, ms: 1600, mode: 'once' },
  sip: { src: 'poses/sip.png', frames: 1, ms: 1600, mode: 'once' },
  drag: { src: 'poses/sheets/idle.png', frames: 8, ms: 2400, mode: 'loop' },
  // 轻跳会整个人上移最多 8px（pet.css 的 hop），主进程算点击轮廓时照这个放宽。
  hop: { src: 'poses/sheets/idle.png', frames: 8, ms: 2400, mode: 'loop', lift: 8 },
}

// 主进程（electron/main.cjs）照这张表读精灵图的像素，CommonJS 下把表导出给它。
if (typeof module !== 'undefined' && module.exports) module.exports = { POSES }

if (typeof window !== 'undefined') window.spriteMarkup = function spriteMarkup() {
  const clips = Object.entries(POSES).map(([name, pose]) => {
    // 帧动画的位移是「图自身宽度的百分比」，只有图真的有 frames 帧宽才成立；
    // 还是单帧原图的姿态不标记，也就不会接上帧动画（pet.css 里只认 .sheet-ready）。
    const ready = pose.frames > 1 ? ' sheet-ready' : ''
    return `<div class="clip${ready}" data-pose="${name}">` +
      `<img src="${pose.src}" alt="" draggable="false"` +
      ` style="--frames:${pose.frames}; animation-duration:${pose.ms}ms" />` +
      `</div>`
  }).join('')
  return `<div class="sprite" aria-hidden="true">${clips}</div>`
}
