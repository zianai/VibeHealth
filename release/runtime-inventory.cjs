// 运行时文件清单：从入口出发，把应用运行时真的会读到的本地文件收齐。
// 用在两处——test/release/package.test.cjs 拿它核对打包白名单，release/verify-package.cjs 拿它核对 asar 的内容。
//
// 跟着这些线索走：
//   - CommonJS 的 require('./x') / require('../x')
//   - 主进程用 path.join(__dirname, …) 指到的 preload，用 path.join(root, …) 指到的页面与数据
//   - 姿态表（src/sprite.js 的 POSES）里的图
//   - 页面引用的脚本与样式，样式表引用的图片与字体
// 只认字面量路径；不联网，也不读 data: 内嵌资源。
const fs = require('fs')
const path = require('path')

// 只在开发目录下才跑得到的模式（--shot 的合影页）。装好的应用拒绝这些模式，见 electron/main.cjs。
const DEV_ONLY = Object.freeze(['src/preview.html', 'src/preview.css', 'src/preview.js'])

const EXTENSIONS = ['', '.cjs', '.js', '.json', '/index.js', '/index.cjs']

function isFile(file) {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function resolveModule(from, request) {
  const base = path.resolve(path.dirname(from), request)
  return EXTENSIONS.map((ext) => base + ext).find(isFile) || null
}

function* matchAll(text, pattern) {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g')
  let match
  while ((match = re.exec(text))) yield match
}

function* literals(args) {
  for (const match of matchAll(args, /['"]([^'"]+)['"]/g)) yield match[1]
}

function isLocal(ref) {
  return !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)
}

// 返回相对 rootDir 的 POSIX 路径，已排序；不含 DEV_ONLY。
function collectRuntimeFiles(rootDir) {
  const modules = new Set()
  const assets = new Set()

  const visitModule = (file) => {
    if (modules.has(file) || !isFile(file) || !/\.(?:cjs|js)$/.test(file)) return
    modules.add(file)
    const text = fs.readFileSync(file, 'utf8')
    for (const match of matchAll(text, /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      const resolved = resolveModule(file, match[1])
      if (resolved) visitModule(resolved)
    }
    for (const match of matchAll(text, /path\.join\(\s*__dirname\s*,\s*['"]([^'"]+)['"]\s*\)/g)) {
      visitAsset(path.resolve(path.dirname(file), match[1]))
    }
    for (const match of matchAll(text, /path\.join\(\s*(?:h\.)?root\s*((?:,\s*['"][^'"]+['"]\s*)+)\)/g)) {
      visitAsset(path.resolve(rootDir, ...literals(match[1])))
    }
    for (const match of matchAll(text, /\bsrc:\s*['"]([^'"]+\.(?:png|jpe?g|webp|gif|svg))['"]/g)) {
      visitAsset(path.resolve(rootDir, 'src', match[1]))
    }
  }

  const visitAsset = (file) => {
    if (assets.has(file) || !isFile(file)) return
    assets.add(file)
    if (/\.(?:cjs|js)$/.test(file)) {
      visitModule(file)
      return
    }
    const text = fs.readFileSync(file, 'utf8')
    const refs = /\.html$/i.test(file) ? matchAll(text, /\s(?:src|href)=["']([^"']+)["']/g) : []
    for (const match of refs) {
      if (isLocal(match[1])) visitAsset(path.resolve(path.dirname(file), match[1]))
    }
    for (const match of matchAll(text, /url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      if (isLocal(match[1])) visitAsset(path.resolve(path.dirname(file), match[1]))
    }
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))
  visitModule(path.resolve(rootDir, pkg.main))
  assets.add(path.join(rootDir, 'package.json'))

  const rel = (file) => path.relative(rootDir, file).split(path.sep).join('/')
  const all = new Set([...modules, ...assets].map(rel))
  for (const file of DEV_ONLY) all.delete(file)
  return [...all].sort()
}

module.exports = { collectRuntimeFiles, DEV_ONLY }
