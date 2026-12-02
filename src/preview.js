const poses = [
  ['idle', '待着'],
  ['stretch', '伸懒腰'],
  ['doze', '打盹'],
  ['rub', '揉眼睛'],
  ['look', '望远'],
  ['sleep', '睡着'],
  ['stand', '起身'],
  ['sip', '喝水'],
  ['still', '安静'],
  ['drag', '被拖着'],
  ['hop', '点一下'],
]

const grid = document.getElementById('grid')
for (const [pose, label] of poses) {
  const figure = document.createElement('figure')
  figure.innerHTML = `<div class="sprite-host pose-${pose}">${window.spriteMarkup(pose)}</div><figcaption>${label}</figcaption>`
  grid.append(figure)
}
