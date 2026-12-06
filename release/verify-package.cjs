// 构建后核对。用法：node release/verify-package.cjs [dist/win-unpacked]
//   1. 装进 app.asar 的东西与运行时清单（release/runtime-inventory.cjs）逐一对照：缺一个不行，多一个要说明
//   2. 包里的 package.json：版本、入口与仓库一致，开发依赖已经剔除
//   3. 安装目录：VibeHealth.exe 在，Electron 45 起要随行的 <exe>_wer.dll 与许可文件也在，没有自动更新配置
//   4. exe 里的 fuse 状态位与 package.json 的 build.electronFuses 一致
// 全部成立退出码 0，否则 1。
const fs = require('fs')
const path = require('path')
const { collectRuntimeFiles } = require('./runtime-inventory.cjs')

const root = path.join(__dirname, '..')
const out = path.resolve(process.argv[2] || path.join(root, 'dist', 'win-unpacked'))
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const build = pkg.build || {}
const exeName = `${build.productName || pkg.productName}.exe`

// 允许多带的东西：字体的许可与子集说明（OFL 要求许可随字体一起分发）
const EXTRA = [/^src\/fonts\//]
// 一旦出现就算失败的东西
const FORBIDDEN = [
  /^(?:test|tests|docs|design|work|tools|scripts|release|project|node_modules|\.github)\//,
  /^src\/(?:context|companion)\//,
  /^src\/health\/(?!data\/evidence\.json$)/,
  /^src\/preview\./,
]

// exe 里的 fuse 区：哨兵字符串、一个字节的版本号、一个字节的状态位个数，然后每个 fuse 一个字节（'0' 关、'1' 开、'r' 已移除）。
// 下面是 @electron/fuses 认识的 8 个，顺序即状态位的顺序；Electron 的二进制里可能还有更新的，多出来的原样列出。
const FUSES = [
  'runAsNode', 'enableCookieEncryption', 'enableNodeOptionsEnvironmentVariable', 'enableNodeCliInspectArguments',
  'enableEmbeddedAsarIntegrityValidation', 'onlyLoadAppFromAsar', 'loadBrowserProcessSpecificV8Snapshot',
  'grantFileProtocolExtraPrivileges',
]
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX')
const FUSE_HEAD = FUSE_SENTINEL.length + 2
const FUSE_KEEP = FUSE_HEAD + 16

const problems = []
const expect = (ok, message) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${message}`)
  if (!ok) problems.push(message)
}

// asar：前 8 字节是 pickle 长度，接着是同样长度的文件头（一段 JSON），文件数据从 8 + 文件头长度 开始
function openAsar(file) {
  const fd = fs.openSync(file, 'r')
  const lead = Buffer.alloc(16)
  fs.readSync(fd, lead, 0, 16, 0)
  const json = Buffer.alloc(lead.readUInt32LE(12))
  fs.readSync(fd, json, 0, json.length, 16)
  const header = JSON.parse(json.toString('utf8'))
  const dataStart = 8 + lead.readUInt32LE(4)
  const entryOf = (entryPath) => entryPath.split('/').reduce((node, name) => (node && node.files ? node.files[name] : undefined), header)
  const read = (entryPath) => {
    const entry = entryOf(entryPath)
    if (!entry || entry.files || entry.unpacked) return null
    const buffer = Buffer.alloc(entry.size)
    fs.readSync(fd, buffer, 0, entry.size, dataStart + Number(entry.offset))
    return buffer
  }
  const close = () => fs.closeSync(fd)
  return { header, read, close }
}

function listAsar(header) {
  const files = []
  const walk = (node, prefix) => {
    for (const [name, entry] of Object.entries(node.files || {})) {
      const rel = prefix ? `${prefix}/${name}` : name
      if (entry.files) walk(entry, rel)
      else files.push({ path: rel, unpacked: !!entry.unpacked, size: entry.size })
    }
  }
  walk(header, '')
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

// 在 exe 里找 fuse 区，读出各 fuse 的状态。找不到返回 null。
function readFuses(file) {
  const fd = fs.openSync(file, 'r')
  const size = fs.fstatSync(fd).size
  const chunk = 16 * 1024 * 1024
  let position = 0
  let tail = Buffer.alloc(0)
  try {
    while (position < size) {
      const buffer = Buffer.alloc(Math.min(chunk, size - position))
      fs.readSync(fd, buffer, 0, buffer.length, position)
      const hay = Buffer.concat([tail, buffer])
      const at = hay.indexOf(FUSE_SENTINEL)
      if (at !== -1 && at + FUSE_KEEP <= hay.length) {
        const count = hay[at + FUSE_SENTINEL.length + 1]
        const state = hay.subarray(at + FUSE_HEAD, at + FUSE_HEAD + count).toString('latin1')
        const fuses = { version: hay[at + FUSE_SENTINEL.length] }
        FUSES.forEach((name, index) => { fuses[name] = state[index] })
        for (let index = FUSES.length; index < count; index++) fuses[`fuse${index}`] = state[index]
        return fuses
      }
      tail = hay.subarray(Math.max(0, hay.length - FUSE_KEEP))
      position += buffer.length
    }
  } finally {
    fs.closeSync(fd)
  }
  return null
}

console.log(`verifying ${path.relative(root, out) || out}`)

// 1. app.asar 的内容
const asarFile = path.join(out, 'resources', 'app.asar')
if (!fs.existsSync(asarFile)) {
  expect(false, `app.asar is missing (${path.relative(root, asarFile)})`)
} else {
  const asar = openAsar(asarFile)
  const packed = listAsar(asar.header)
  const packedPaths = packed.map((file) => file.path)
  const inventory = collectRuntimeFiles(root)

  const missing = inventory.filter((file) => !packedPaths.includes(file))
  expect(missing.length === 0, `every runtime file is packed (${inventory.length} expected)${missing.length ? ` — missing: ${missing.join(', ')}` : ''}`)
  const unpacked = packed.filter((file) => file.unpacked)
  expect(unpacked.length === 0, `nothing is left unpacked outside the archive${unpacked.length ? ` — ${unpacked.map((file) => file.path).join(', ')}` : ''}`)
  const extra = packedPaths.filter((file) => !inventory.includes(file) && !EXTRA.some((pattern) => pattern.test(file)))
  expect(extra.length === 0, `no unexplained extras in the archive${extra.length ? ` — ${extra.join(', ')}` : ''}`)
  const forbidden = packedPaths.filter((file) => FORBIDDEN.some((pattern) => pattern.test(file)))
  expect(forbidden.length === 0, `no tests, docs, design files, isolated engines or preview pages in the archive${forbidden.length ? ` — ${forbidden.join(', ')}` : ''}`)
  const total = packed.reduce((sum, file) => sum + (file.size || 0), 0)
  console.log(`     archive: ${packed.length} files, ${(total / 1024).toFixed(0)} KB unpacked`)

  // 2. 包里的 package.json
  const shipped = JSON.parse(asar.read('package.json').toString('utf8'))
  expect(shipped.version === pkg.version && shipped.main === pkg.main, `packaged package.json keeps version ${pkg.version} and entry ${pkg.main}`)
  expect(!shipped.devDependencies || Object.keys(shipped.devDependencies).length === 0, 'dev dependencies are not shipped in package.json')
  asar.close()
}

// 3. 安装目录
const exe = path.join(out, exeName)
expect(fs.existsSync(exe), `${exeName} exists`)
const wer = exe.replace(/\.exe$/, '_wer.dll')
expect(fs.existsSync(wer), `${path.basename(wer)} ships next to the executable (required since Electron 45)`)
// 没有自动更新：resources 里不该有 electron-updater 的配置文件，Electron 的许可与第三方声明则要随行
expect(!fs.existsSync(path.join(out, 'resources', 'app-update.yml')), 'no auto-update configuration ships (this release has no updater)')
for (const notice of ['LICENSE.electron.txt', 'LICENSES.chromium.html']) {
  expect(fs.existsSync(path.join(out, notice)), `${notice} ships with the application`)
}

// 4. fuse
const fuses = fs.existsSync(exe) ? readFuses(exe) : null
if (!fuses) {
  expect(false, 'the fuse wire could not be found in the executable')
} else {
  for (const [name, wanted] of Object.entries(build.electronFuses || {})) {
    expect(fuses[name] === (wanted ? '1' : '0'), `fuse ${name} is ${fuses[name] === '1' ? 'on' : fuses[name] === '0' ? 'off' : fuses[name]} (wanted ${wanted ? 'on' : 'off'})`)
  }
  console.log(`     fuses: ${FUSES.map((name) => `${name}=${fuses[name]}`).join(' ')}`)
}

console.log(problems.length ? `\n${problems.length} problem(s)` : '\npackage verified')
process.exit(problems.length ? 1 : 0)
