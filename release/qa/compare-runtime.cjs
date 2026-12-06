// 供应链核对：安装目录里的 Electron 运行时文件，与官方发行包逐字节对照。
// 用法：node release/qa/compare-runtime.cjs <解压好的官方 Electron 目录> <win-unpacked 目录>
//
//   - 官方目录里的每个文件（electron.exe 除外）都要在安装目录里找到，并且逐字节相同
//   - electron_wer.dll 被改名为 VibeHealth_wer.dll，内容必须相同
//   - VibeHealth.exe 与 electron.exe 的差异必须能逐项说明：
//       · PE 头里只有描述资源段的字段变了（节的长度与位置，重定位表跟着后移，映像大小与校验和）
//       · 各节的代码与数据逐字节相同，唯一例外是 .rdata 里的 fuse 状态位
//       · 资源段里的每一项都有出处：清单与官方的相同，图标来自 assets/icon.ico，版本信息来自 package.json，
//         asar 完整性值等于在这里独立算出的 app.asar 文件头哈希，此外没有别的资源
//       · 节的后面没有追加数据
// 全部成立退出码 0，否则 1。
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const official = process.argv[2]
const built = process.argv[3]
if (!official || !built) {
  console.error('usage: compare-runtime.cjs <official electron dir> <win-unpacked dir>')
  process.exit(2)
}

const root = path.join(__dirname, '..', '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')
const problems = []
const expect = (ok, message) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${message}`)
  if (!ok) problems.push(message)
}

function walk(dir, prefix = '') {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) files.push(...walk(path.join(dir, entry.name), rel))
    else files.push(rel)
  }
  return files
}

// ---------- PE 文件 ----------

const DIRECTORIES = ['Export', 'Import', 'Resource', 'Exception', 'Security', 'BaseRelocation', 'Debug', 'Architecture', 'GlobalPtr', 'TLS', 'LoadConfig', 'BoundImport', 'IAT', 'DelayImport', 'Clr', 'Reserved']
// 可选头的固定部分（PE32+，x64）：字段名、相对可选头的偏移、长度
const OPTIONAL = [
  ['Magic', 0, 2], ['MajorLinkerVersion', 2, 1], ['MinorLinkerVersion', 3, 1], ['SizeOfCode', 4, 4],
  ['SizeOfInitializedData', 8, 4], ['SizeOfUninitializedData', 12, 4], ['AddressOfEntryPoint', 16, 4],
  ['BaseOfCode', 20, 4], ['ImageBase', 24, 8], ['SectionAlignment', 32, 4], ['FileAlignment', 36, 4],
  ['MajorOperatingSystemVersion', 40, 2], ['MinorOperatingSystemVersion', 42, 2], ['MajorImageVersion', 44, 2],
  ['MinorImageVersion', 46, 2], ['MajorSubsystemVersion', 48, 2], ['MinorSubsystemVersion', 50, 2],
  ['Win32VersionValue', 52, 4], ['SizeOfImage', 56, 4], ['SizeOfHeaders', 60, 4], ['CheckSum', 64, 4],
  ['Subsystem', 68, 2], ['DllCharacteristics', 70, 2], ['SizeOfStackReserve', 72, 8], ['SizeOfStackCommit', 80, 8],
  ['SizeOfHeapReserve', 88, 8], ['SizeOfHeapCommit', 96, 8], ['LoaderFlags', 104, 4], ['NumberOfRvaAndSizes', 108, 4],
]

function image(file) {
  const buffer = fs.readFileSync(file)
  const pe = buffer.readUInt32LE(0x3c)
  if (buffer.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error(`${file} is not a PE file`)
  const count = buffer.readUInt16LE(pe + 6)
  const optionalSize = buffer.readUInt16LE(pe + 20)
  const optional = pe + 24
  if (buffer.readUInt16LE(optional) !== 0x20b) throw new Error(`${file} is not a PE32+ (x64) image`)
  const table = optional + optionalSize
  const list = []
  for (let index = 0; index < count; index++) {
    const at = table + index * 40
    list.push({
      name: buffer.subarray(at, at + 8).toString('latin1').replace(/\0.*$/, ''),
      virtualSize: buffer.readUInt32LE(at + 8),
      virtualAddress: buffer.readUInt32LE(at + 12),
      rawSize: buffer.readUInt32LE(at + 16),
      rawPointer: buffer.readUInt32LE(at + 20),
    })
  }
  const rvaToOffset = (rva) => {
    const section = list.find((item) => rva >= item.virtualAddress && rva < item.virtualAddress + Math.max(item.virtualSize, item.rawSize))
    return section ? rva - section.virtualAddress + section.rawPointer : null
  }
  const directory = (index) => ({ rva: buffer.readUInt32LE(optional + 112 + index * 8), size: buffer.readUInt32LE(optional + 112 + index * 8 + 4) })
  const overlay = buffer.length - Math.max(...list.map((section) => section.rawPointer + section.rawSize))
  return { buffer, pe, optional, optionalSize, table, count, list, rvaToOffset, directory, overlay }
}

// PE 头里每个字段的位置：DOS 头与桩程序、签名、COFF 头、可选头、数据目录、节表
function headerFields(pe) {
  const fields = []
  const add = (name, from, size) => fields.push({ name, from, to: from + size })
  add('DOS header and stub', 0, pe.pe)
  add('Signature', pe.pe, 4)
  add('Machine', pe.pe + 4, 2)
  add('NumberOfSections', pe.pe + 6, 2)
  add('TimeDateStamp', pe.pe + 8, 4)
  add('PointerToSymbolTable', pe.pe + 12, 4)
  add('NumberOfSymbols', pe.pe + 16, 4)
  add('SizeOfOptionalHeader', pe.pe + 20, 2)
  add('Characteristics', pe.pe + 22, 2)
  for (const [name, offset, size] of OPTIONAL) add(name, pe.optional + offset, size)
  DIRECTORIES.forEach((name, index) => {
    add(`${name}.Directory.rva`, pe.optional + 112 + index * 8, 4)
    add(`${name}.Directory.size`, pe.optional + 112 + index * 8 + 4, 4)
  })
  pe.list.forEach((section, index) => {
    for (const [field, offset, size] of [['name', 0, 8], ['virtualSize', 8, 4], ['virtualAddress', 12, 4], ['rawSize', 16, 4], ['rawPointer', 20, 4], ['pointerToRelocations', 24, 4], ['pointerToLineNumbers', 28, 4], ['numberOfRelocations', 32, 2], ['numberOfLineNumbers', 34, 2], ['characteristics', 36, 4]]) {
      add(`Section[${index}] ${section.name}.${field}`, pe.table + index * 40 + offset, size)
    }
  })
  return fields
}

// 资源段被重写之后，PE 头里跟着变的只可能是这些字段：资源目录的大小，资源节自身的长度与位置，
// 排在它后面的重定位节的位置，以及映像总大小和校验和。其余任何一个字段不同都说明代码或加载方式被动过。
function headerChangeIsExplained(name, resource, relocation) {
  return name === 'Resource.Directory.size'
    || name === 'BaseRelocation.Directory.rva'
    || (name.startsWith(`Section[${resource}] `) && /\.(virtualSize|virtualAddress|rawSize|rawPointer)$/.test(name))
    || (name.startsWith(`Section[${relocation}] `) && /\.(virtualAddress|rawPointer)$/.test(name))
    || name === 'SizeOfImage' || name === 'CheckSum'
}

// fuse 区：哨兵字符串、一个字节的版本号、一个字节的状态位个数，然后每个 fuse 一个字节（'0' 关、'1' 开、'r' 已移除）
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX')
function fuseWire(pe) {
  const at = pe.buffer.indexOf(FUSE_SENTINEL)
  if (at === -1 || pe.buffer.indexOf(FUSE_SENTINEL, at + 1) !== -1) return null
  const from = at + FUSE_SENTINEL.length
  const to = from + 2 + pe.buffer[from + 1]
  return { at, from, to, version: pe.buffer[from], state: pe.buffer.subarray(from + 2, to).toString('latin1') }
}

// 资源段是三层目录：类型 → 名称或编号 → 语言，叶子指向数据条目
const RESOURCE_TYPES = { '1': 'RT_CURSOR', '3': 'RT_ICON', '12': 'RT_GROUP_CURSOR', '14': 'RT_GROUP_ICON', '16': 'RT_VERSION', '24': 'RT_MANIFEST', INTEGRITY: 'INTEGRITY' }
function resources(pe) {
  const base = pe.directory(2).rva
  const list = []
  const label = (value) => {
    if (!(value & 0x80000000)) return String(value)
    const at = pe.rvaToOffset(base + (value & 0x7fffffff))
    return pe.buffer.toString('utf16le', at + 2, at + 2 + pe.buffer.readUInt16LE(at) * 2)
  }
  const walkDirectory = (offset, trail) => {
    const at = pe.rvaToOffset(base + offset)
    const entries = pe.buffer.readUInt16LE(at + 12) + pe.buffer.readUInt16LE(at + 14)
    for (let index = 0; index < entries; index++) {
      const entry = at + 16 + index * 8
      const target = pe.buffer.readUInt32LE(entry + 4)
      if (target & 0x80000000) {
        walkDirectory(target & 0x7fffffff, [...trail, label(pe.buffer.readUInt32LE(entry))])
      } else {
        const data = pe.rvaToOffset(base + target)
        const start = pe.rvaToOffset(pe.buffer.readUInt32LE(data))
        const [type, id, lang] = [...trail, label(pe.buffer.readUInt32LE(entry))]
        list.push({ type, id, lang, data: pe.buffer.subarray(start, start + pe.buffer.readUInt32LE(data + 4)) })
      }
    }
  }
  if (base) walkDirectory(0, [])
  return list
}
const tree = (list) => [...new Set(list.map((item) => item.type))].map((type) => {
  const items = list.filter((item) => item.type === type)
  return `${RESOURCE_TYPES[type] || `type ${type}`} x${items.length} (${items.map((item) => `${item.id}/${item.lang}`).join(', ')})`
}).join('; ')
// 图标文件：6 字节的头，每个图像 16 字节的目录项（宽、高、…、数据长度、数据位置）
function iconImages(file) {
  const buffer = fs.readFileSync(file)
  const images = []
  for (let index = 0; index < buffer.readUInt16LE(4); index++) {
    const at = 6 + index * 16
    const start = buffer.readUInt32LE(at + 12)
    images.push({ width: buffer[at] || 256, height: buffer[at + 1] || 256, bits: buffer.readUInt16LE(at + 6), data: buffer.subarray(start, start + buffer.readUInt32LE(at + 8)) })
  }
  return images
}

// 版本信息资源是一串嵌套的节点：长度、值长度、类型、UTF-16 键、值、子节点。只有根节点 VS_VERSION_INFO
// 把值和子节点对齐到 4 字节边界，其余节点（字符串表、字符串、翻译）自身就落在边界上。
function versionNode(data, at) {
  const length = data.readUInt16LE(at)
  const valueLength = data.readUInt16LE(at + 2)
  const type = data.readUInt16LE(at + 4)
  let key = ''
  for (let cursor = at + 6; data.readUInt16LE(cursor) !== 0; cursor += 2) key += String.fromCharCode(data.readUInt16LE(cursor))
  const align = (position) => at + Math.ceil((position - at) / 4) * 4
  const afterKey = at + 6 + key.length * 2 + 2
  let start = afterKey
  // 根节点的值对齐到 4 字节边界。字符串的值紧跟在键后面：electron-builder（resedit）写入的字符串会在键后补一个零字
  // 凑齐对齐，微软的工具生成的则不补，所以只跳过确实是零的那个对齐字。
  if (key === 'VS_VERSION_INFO' || (align(afterKey) !== afterKey && data.readUInt16LE(afterKey) === 0)) start = align(afterKey)
  const value = valueLength ? data.subarray(start, start + valueLength * (type === 1 ? 2 : 1)) : null
  const children = []
  // 只有根节点同时带值和子节点；字符串、翻译这类带值的节点到自己的值为止（长度里可能含填充），没有子节点
  if (key === 'VS_VERSION_INFO' || valueLength === 0) {
    let child = align(start + (value ? value.length : 0))
    while (child + 6 <= at + length) {
      const node = versionNode(data, child)
      if (node.length < 6) break
      children.push(node)
      child = align(child + node.length)
    }
  }
  return { key, type, value, children, length }
}
function versionInfo(data) {
  const info = { strings: {}, fixed: versionNode(data, 0).value }
  const visit = (node) => {
    for (const child of node.children) {
      if (child.type === 1 && child.value) info.strings[child.key] = child.value.toString('utf16le').replace(/\0$/, '')
      visit(child)
    }
  }
  visit(versionNode(data, 0))
  return info
}
const numericVersion = (fixed, ms, ls) => `${fixed.readUInt32LE(ms) >>> 16}.${fixed.readUInt32LE(ms) & 0xffff}.${fixed.readUInt32LE(ls) >>> 16}.${fixed.readUInt32LE(ls) & 0xffff}`

console.log(`official: ${official}`)
console.log(`built:    ${built}\n`)

if (!fs.existsSync(official) || !fs.existsSync(built)) {
  console.error('both directories must exist')
  process.exit(2)
}

// 1. 运行时文件逐一对照。electron-builder 会改两个名字、去掉两个开发期文件：
//    electron_wer.dll → VibeHealth_wer.dll（随可执行文件改名），LICENSE → LICENSE.electron.txt；
//    去掉 version（Electron 发行包的版本标记）与 resources/default_app.asar（没有应用时才用的默认页面）。
const officialFiles = walk(official)
const renamed = { 'electron_wer.dll': 'VibeHealth_wer.dll', LICENSE: 'LICENSE.electron.txt' }
const dropped = new Set(['version', 'resources/default_app.asar'])
const restored = (rel) => rel.split('/').map((part) => part === 'VibeHealth_wer.dll' ? 'electron_wer.dll' : part === 'LICENSE.electron.txt' ? 'LICENSE' : part).join('/')
let compared = 0
for (const rel of officialFiles) {
  if (rel === 'electron.exe' || dropped.has(rel)) continue
  const target = rel.split('/').map((part) => renamed[part] || part).join('/')
  if (!fs.existsSync(path.join(built, target))) {
    expect(false, `missing from the build: ${target}`)
    continue
  }
  if (sha256(fs.readFileSync(path.join(official, rel))) !== sha256(fs.readFileSync(path.join(built, target)))) expect(false, `differs from the official distribution: ${target}`)
  compared++
}
expect(compared > 20 && problems.length === 0, `every Electron runtime file is byte-identical to the official distribution (${compared} files compared)`)

// 2. 多出来的文件只能是应用自己的东西与改名后的帮助库
const allowedExtra = [/^VibeHealth\.exe$/, /^VibeHealth_wer\.dll$/, /^LICENSE\.electron\.txt$/, /^resources\//]
const extras = walk(built).filter((rel) => !officialFiles.includes(restored(rel)))
expect(extras.every((rel) => allowedExtra.some((pattern) => pattern.test(rel))), `only the application's own files are added (${extras.join(', ')})`)
for (const rel of ['version', 'resources/default_app.asar']) {
  expect(!fs.existsSync(path.join(built, rel)), `development-only ${rel} is not shipped`)
}

// 3. 可执行文件
const reference = image(path.join(official, 'electron.exe'))
const application = extras.filter((rel) => !rel.includes('/') && rel.endsWith('.exe'))
if (application.length !== 1) {
  expect(false, `exactly one application executable is expected at the top level (found: ${application.join(', ') || 'none'})`)
} else {
  const product = image(path.join(built, application[0]))

  // 3a. PE 头：逐字节比较，把每个不同的字节归到它所在的字段上
  const headerEnd = Math.min(reference.list[0].rawPointer, product.list[0].rawPointer)
  const fields = headerFields(reference)
  const changed = new Map()
  for (let at = 0; at < headerEnd; at++) {
    if (reference.buffer[at] === product.buffer[at]) continue
    const field = fields.find((item) => at >= item.from && at < item.to)
    const name = field ? field.name : 'header bytes outside every field'
    changed.set(name, (changed.get(name) || 0) + 1)
  }
  for (const [name, bytes] of changed) console.log(`     header: ${name} (${bytes} byte${bytes === 1 ? '' : 's'})`)
  const resourceIndex = reference.list.findIndex((section) => section.name === '.rsrc')
  const relocationIndex = reference.list.findIndex((section) => section.name === '.reloc')
  const unexplained = [...changed.keys()].filter((name) => resourceIndex === -1 || relocationIndex === -1 || !headerChangeIsExplained(name, resourceIndex, relocationIndex))
  expect(unexplained.length === 0, `the PE header differs only where the rewritten resource section requires it${unexplained.length ? ` — unexplained: ${unexplained.join(', ')}` : ''}`)

  // 3b. 各节的内容。资源段在 3c 里逐项核对；fuse 区是唯一允许的数据差异，两个文件里都只许出现一次，位置相同
  const referenceFuse = fuseWire(reference)
  const productFuse = fuseWire(product)
  if (!referenceFuse || !productFuse) {
    expect(false, 'the fuse wire could not be found exactly once in both executables')
  } else {
    console.log(`     fuse wire: electron.exe v${referenceFuse.version} [${referenceFuse.state}] -> ${application[0]} v${productFuse.version} [${productFuse.state}]`)
  }
  for (const section of reference.list) {
    const other = product.list.find((candidate) => candidate.name === section.name)
    if (!other) {
      expect(false, `section ${section.name} is missing from ${application[0]}`)
      continue
    }
    if (section.name === '.rsrc') continue
    if (section.rawSize !== other.rawSize) {
      expect(false, `section ${section.name} keeps the size it has in electron.exe (${section.rawSize} -> ${other.rawSize})`)
      continue
    }
    let differing = 0
    let outsideFuse = 0
    // 每个文件按各自的节偏移读：排在资源段后面的节，在两个文件里的位置并不相同
    for (let offset = 0; offset < section.rawSize; offset++) {
      if (reference.buffer[section.rawPointer + offset] === product.buffer[other.rawPointer + offset]) continue
      differing++
      const inReference = section.rawPointer + offset
      const inProduct = other.rawPointer + offset
      if (!referenceFuse || !productFuse || inReference < referenceFuse.from || inReference >= referenceFuse.to || inProduct < productFuse.from || inProduct >= productFuse.to) outsideFuse++
    }
    if (differing) console.log(`     section ${section.name}: ${differing} byte${differing === 1 ? '' : 's'} differ${outsideFuse ? `, ${outsideFuse} of them outside the fuse wire` : ', all in the fuse wire'}`)
    expect(!outsideFuse, `section ${section.name} is identical to electron.exe apart from the fuse wire`)
  }

  // 3c. 资源段：逐项说明
  const referenceResources = resources(reference)
  const productResources = resources(product)
  console.log(`     resources of electron.exe: ${tree(referenceResources)}`)
  console.log(`     resources of ${application[0]}: ${tree(productResources)}`)
  const of = (list, type) => list.filter((item) => item.type === type)

  const manifests = of(productResources, '24')
  expect(manifests.length === 1 && of(referenceResources, '24').length === 1 && manifests[0].data.equals(of(referenceResources, '24')[0].data), 'the manifest is byte-identical to the official one')
  expect(manifests.length === 1 && /<requestedExecutionLevel\s+level="asInvoker"/.test(manifests[0].data.toString('utf8')), 'the manifest asks to run as the invoking user (asInvoker)')

  const iconFile = path.join(root, (pkg.build && pkg.build.win && pkg.build.win.icon) || '')
  const groups = of(productResources, '14')
  const icons = of(productResources, '3')
  if (!fs.existsSync(iconFile) || groups.length !== 1) {
    expect(false, 'exactly one icon group is expected, and the icon file from package.json must exist')
  } else {
    const images = iconImages(iconFile)
    const group = groups[0].data
    const entries = group.readUInt16LE(4)
    const matches = []
    for (let index = 0; index < entries; index++) {
      const at = 6 + index * 14
      const id = String(group.readUInt16LE(at + 12))
      const packed = icons.find((item) => item.id === id)
      const source = images[index]
      matches.push(!!packed && !!source && packed.data.equals(source.data) && (group[at] || 256) === source.width && (group[at + 1] || 256) === source.height)
    }
    console.log(`     icons: ${entries} images from ${path.relative(root, iconFile)} (${images.map((item) => `${item.width}x${item.height}`).join(', ')}); ${icons.length} icon resources`)
    expect(matches.length === images.length && icons.length === images.length && matches.every(Boolean), 'every icon in the executable is an image of the icon file, in the same order')
  }

  const versions = of(productResources, '16')
  if (versions.length !== 1) {
    expect(false, 'exactly one version information resource is expected')
  } else {
    const info = versionInfo(versions[0].data)
    const upstream = versionInfo(of(referenceResources, '16')[0].data)
    console.log(`     version: file ${numericVersion(info.fixed, 8, 12)}, product ${numericVersion(info.fixed, 16, 20)}`)
    for (const [key, value] of Object.entries(info.strings)) console.log(`     version string ${key} = ${JSON.stringify(value)}`)
    const owner = pkg.author && typeof pkg.author === 'object' ? pkg.author.name : pkg.author
    const version = String(pkg.version)
    // electron-builder 把 FileVersion 写成三段（0.1.0），把 ProductVersion 写成四段（0.1.0.0），数值形式都是 0.1.0.0
    expect(info.strings.ProductName === pkg.build.productName && info.strings.FileVersion === version && info.strings.ProductVersion.split('.').slice(0, 3).join('.') === version
      && info.strings.InternalName === pkg.build.productName && numericVersion(info.fixed, 8, 12) === `${version}.0` && numericVersion(info.fixed, 16, 20) === `${version}.0`,
    `version information names the product and the version (${pkg.build.productName} ${version})`)
    // electron-builder 只能改写版本字符串，不能删。package.json 没有 author 时，上游 electron.exe 的公司名会原样留在文件属性里。
    expect(!!owner && info.strings.CompanyName === owner, `the company name is the author from package.json (${owner || 'missing'}), not the one electron.exe carries (${upstream.strings.CompanyName})`)
    // SquirrelAwareVersion 同样是 electron.exe 自带的（Squirrel 安装器据此调用应用的升级钩子）。本项目用 NSIS 发布，
    // 没有任何东西读它，保留并如实列出；其余字符串若还与 electron.exe 相同，就说明有一项没被改写。
    const leftover = Object.keys(info.strings).filter((key) => key !== 'SquirrelAwareVersion' && upstream.strings[key] === info.strings[key])
    expect(leftover.length === 0, `no version string still says what it says in electron.exe${leftover.length ? ` — ${leftover.join(', ')}` : ''}`)
    expect(!/undefined|\[object/.test(Object.values(info.strings).join(' ')), 'no version string is a placeholder')
  }

  const integrity = of(productResources, 'INTEGRITY')
  const asarFile = path.join(built, 'resources', 'app.asar')
  if (integrity.length !== 1 || !fs.existsSync(asarFile)) {
    expect(false, 'exactly one asar integrity resource is expected, next to resources/app.asar')
  } else {
    // asar：前 16 字节是两个 pickle 长度，接着是文件头（一段 JSON），长度记在第 12 字节
    const fd = fs.openSync(asarFile, 'r')
    const lead = Buffer.alloc(16)
    fs.readSync(fd, lead, 0, 16, 0)
    const json = Buffer.alloc(lead.readUInt32LE(12))
    fs.readSync(fd, json, 0, json.length, 16)
    fs.closeSync(fd)
    const expected = sha256(json)
    let recorded = null
    try {
      recorded = JSON.parse(integrity[0].data.toString('utf8'))
    } catch (error) {
      recorded = null
    }
    const entry = Array.isArray(recorded) && recorded.length === 1 ? recorded[0] : null
    console.log(`     asar integrity: ${entry ? `${entry.file} ${entry.alg} ${entry.value}` : 'unreadable'}`)
    console.log(`     asar header sha256 computed here: ${expected}`)
    expect(!!entry && entry.file === 'resources\\app.asar' && entry.alg === 'SHA256' && entry.value === expected, 'the asar integrity resource equals the header hash of resources/app.asar computed here')
  }

  const types = [...new Set(productResources.map((item) => item.type))]
  expect(types.every((type) => referenceResources.some((item) => item.type === type) || type === 'INTEGRITY'), 'no resource type beyond the official ones and the integrity entry')

  // 3d. 节的后面不许多出数据（签名或别的东西都会追加在这里）
  expect(reference.overlay === 0 && product.overlay === 0, `nothing is appended after the last section (overlay: electron.exe ${reference.overlay} bytes, ${application[0]} ${product.overlay} bytes)`)
}

console.log(problems.length ? `\n${problems.length} problem(s)` : '\nruntime verified')
process.exit(problems.length ? 1 : 0)
