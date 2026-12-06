const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const pkg = require('../../package.json')
const { collectRuntimeFiles, DEV_ONLY } = require('../../release/runtime-inventory.cjs')

const root = path.join(__dirname, '../..')
const build = pkg.build
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

// 白名单里的两种写法：一个确定的路径，或者一个目录下的全部（dir/**）。
// package.json 不用写：electron-builder 总会带上它（剔除开发依赖之后的那一份）。
function covered(pattern, file) {
  if (pattern === 'package.json') return true
  if (pattern.endsWith('/**')) return file.startsWith(pattern.slice(0, -2))
  return pattern === file
}

test('[REL-PKG-01] the installer identity and the running app agree, and match the recorded product decision', () => {
  assert.equal(build.appId, 'com.vibehealth.app')
  assert.match(read('electron/main.cjs'), /app\.setAppUserModelId\('com\.vibehealth\.app'\)/)
  assert.equal(build.productName, 'VibeHealth')
  assert.equal(pkg.productName, 'VibeHealth')
  // 数据目录跟着产品名走；旧数据只从「护眼精灵」复制过来
  assert.match(read('electron/main.cjs'), /path\.join\(appData, 'VibeHealth'\)/)
  assert.match(read('electron/main.cjs'), /path\.join\(appData, '护眼精灵'\)/)
})

test('[REL-PKG-02] one NSIS x64 installer, per-user by default, user data kept on uninstall', () => {
  assert.deepEqual(build.win.target, [{ target: 'nsis', arch: ['x64'] }])
  const nsis = build.nsis
  assert.equal(nsis.oneClick, false, 'assisted installer')
  assert.equal(nsis.perMachine, false, 'per-user by default')
  assert.equal(nsis.selectPerMachineByDefault, false)
  assert.equal(nsis.allowToChangeInstallationDirectory, true)
  assert.equal(nsis.createStartMenuShortcut, true)
  assert.equal(nsis.createDesktopShortcut, true)
  assert.equal(nsis.runAfterFinish, true)
  assert.ok(!nsis.deleteAppDataOnUninstall, 'uninstall keeps %APPDATA%\\VibeHealth')
  assert.equal(build.win.requestedExecutionLevel, 'asInvoker', 'an ordinary install does not ask for administrator rights')
  assert.equal(build.asar, true)
  // 没有自动更新：不发布、不产更新元数据（publish 显式为 null，否则 electron-builder 会从 .git 认出仓库并生成 app-update.yml）
  assert.equal(build.publish, null)
  assert.equal(nsis.differentialPackage, false)
  assert.equal(pkg.scripts['package:win'], 'electron-builder --win nsis --x64 --publish never')
  for (const name of ['portable', 'msi', 'msix', 'appx', 'squirrel', 'nsis-web', 'zip', '7z', 'dir']) {
    assert.equal(JSON.stringify(build.win.target).includes(name), false, name)
  }
})

test('[REL-PKG-03] the installer is named after the product, version and architecture', () => {
  const name = build.win.artifactName
    .replace('${productName}', build.productName)
    .replace('${version}', pkg.version)
    .replace('${arch}', 'x64')
    .replace('${ext}', 'exe')
  assert.equal(name, 'VibeHealth-Setup-0.1.0-x64.exe')
  assert.equal(pkg.version, '0.1.0')
})

test('[REL-PKG-04] the icon is the Windows .ico already in the repository', () => {
  assert.equal(build.win.icon, 'assets/icon.ico')
  const icon = fs.readFileSync(path.join(root, build.win.icon))
  assert.equal(icon.readUInt16LE(2), 1, 'ICO signature')
  assert.ok(icon.readUInt16LE(4) >= 4, 'several sizes are embedded')
  // 256 像素那一层是 PNG 编码的：Windows 资源管理器的大图标靠它
  assert.ok(icon.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
})

test('[REL-PKG-05] the shipped files are exactly the runtime files, plus the font licence', () => {
  const inventory = collectRuntimeFiles(root)
  assert.ok(inventory.length > 20, 'the inventory was derived')
  const missing = inventory.filter((file) => file !== 'package.json' && !build.files.some((pattern) => covered(pattern, file)))
  assert.deepEqual(missing, [], `not covered by build.files: ${missing.join(', ')}`)
  // 反过来：白名单里没有一条是多余的（src/fonts/** 还带上了 OFL.txt 这些没有被引用的许可与说明）
  const redundant = build.files.filter((pattern) => pattern !== 'src/fonts/**' && !inventory.some((file) => covered(pattern, file)))
  assert.deepEqual(redundant, [], `build.files entries that match no runtime file: ${redundant.join(', ')}`)
  assert.ok(fs.existsSync(path.join(root, 'src/fonts/OFL.txt')), 'the font licence ships with the font')
})

test('[REL-PKG-06] nothing that is not runtime goes into the installer', () => {
  // 这些目录与文件一律不进安装包；src/health 里唯一的例外是界面要读的来源登记
  const forbidden = [
    'src/context', 'src/companion', 'test/', 'docs/', 'design/', 'work/', 'tools/', 'scripts/', 'release/',
    'node_modules', '.github', 'project/', '.baseline', 'src/preview.',
  ]
  for (const entry of build.files) {
    for (const prefix of forbidden) assert.equal(entry.startsWith(prefix), false, `${entry} ships ${prefix}`)
    if (entry.startsWith('src/health/')) assert.equal(entry, 'src/health/data/evidence.json', entry)
  }
  assert.equal(build.extraFiles, undefined)
  assert.equal(build.extraResources, undefined)
  // 未审核的医学规则表不随安装包走；界面只读来源登记
  assert.equal(build.files.includes('src/health/data/evidence.json'), true)
  assert.equal(build.files.includes('src/health/data/rules.json'), false)
})

test('[REL-PKG-07] the installed app refuses the development-only modes whose files are not shipped', () => {
  for (const file of DEV_ONLY) assert.equal(build.files.some((pattern) => covered(pattern, file)), false, `${file} must not ship`)
  const main = read('electron/main.cjs')
  assert.match(main, /if \(packaged && \(shot \|\| shotApp\)\) \{[\s\S]*?process\.exit\(2\)/)
  assert.match(main, /const packaged = app\.isPackaged/)
})

test('[REL-PKG-08] dependencies are pinned exactly; there are no runtime dependencies', () => {
  assert.equal(pkg.private, true)
  assert.deepEqual(pkg.devDependencies, { electron: '45.6.1', 'electron-builder': '26.18.1' })
  assert.equal(pkg.dependencies, undefined)
  const lock = JSON.parse(read('package-lock.json'))
  assert.equal(lock.packages['node_modules/electron'].version, pkg.devDependencies.electron)
  assert.equal(lock.packages['node_modules/electron-builder'].version, pkg.devDependencies['electron-builder'])
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies)
})

test('[REL-PKG-09] fuses: what the app does not use is switched off; file:// pages keep their standard privileges', () => {
  assert.deepEqual(build.electronFuses, {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  })
})

test('[REL-PKG-10] every test suite, including this one, runs under npm test', () => {
  const expected = ['test:legacy', 'test:health', 'test:context', 'test:companion', 'test:app', 'test:release']
  assert.deepEqual(pkg.scripts.test.split(' && ').map((part) => part.replace(/^npm run /, '')), expected)
  for (const file of fs.readdirSync(path.join(root, 'test', 'release')).filter((name) => name.endsWith('.test.cjs'))) {
    assert.ok(pkg.scripts['test:release'].includes(`test/release/${file}`), `${file} is not run by test:release`)
  }
})

test('[REL-PKG-11] the workflows exist and the draft one never publishes', () => {
  const ci = read('.github/workflows/windows-ci.yml')
  const draft = read('.github/workflows/draft-release.yml')
  assert.match(ci, /^\s*branches:\s*\[main\]/m)
  assert.match(ci, /npm ci\n[\s\S]*npm test\n[\s\S]*npm run package:win/)
  assert.match(ci, /permissions:\s*\n\s*contents: read/)
  assert.doesNotMatch(ci, /gh release|GITHUB_TOKEN|GH_TOKEN/)
  assert.match(draft, /workflow_dispatch:/)
  assert.match(draft, /--draft/)
  assert.match(draft, /--prerelease/)
  assert.match(draft, /contents: write/)
  assert.doesNotMatch(draft, /pull_request|push:/, 'the release workflow only ever runs on request')
})

test('[REL-PKG-12] the publisher is named, so the executable does not keep the one electron.exe carries', () => {
  // package.json 的 author 会写进 exe 文件属性里的公司名，也是「应用和功能」里显示的发布者。
  // 不写的话，上游 electron.exe 自带的 GitHub, Inc. 会原样留在安装包里。
  assert.equal(typeof pkg.author, 'string')
  assert.ok(pkg.author.trim().length > 0)
})

test('[REL-PKG-13] both workflows compare the shipped Electron runtime with the official distribution', () => {
  // Electron 45 的 npm 包没有 postinstall，二进制要显式安装；node_modules/electron/dist 就是核对用的官方发行包。
  assert.equal(pkg.scripts['install:electron'], 'install-electron')
  assert.match(pkg.scripts['verify:runtime'], /compare-runtime\.cjs node_modules\/electron\/dist dist\/win-unpacked$/)
  for (const workflow of ['.github/workflows/windows-ci.yml', '.github/workflows/draft-release.yml']) {
    assert.match(read(workflow), /npm run install:electron\n[\s\S]*npm run package:win\n[\s\S]*npm run verify:package\n\s*- name:[^\n]*\n\s*run: npm run verify:runtime/, workflow)
  }
})

test('[REL-PKG-14] both workflows check out files exactly as committed', () => {
  // GitHub 的 Windows runner 上 Git 默认 core.autocrlf=true，签出时 LF 会变成 CRLF。
  // test/companion/policy-templates.test.cjs 钉死了两份数据文件的 sha256，换行一变就失败（本地按 CRLF 签出模拟过）。
  // 所以签出之前要先关掉转换；放在 actions/checkout 之后就没有用了。
  for (const workflow of ['.github/workflows/windows-ci.yml', '.github/workflows/draft-release.yml']) {
    const text = read(workflow)
    const pinned = text.indexOf('git config --global core.autocrlf false')
    const checkout = text.search(/^\s*- name:.*\n\s*uses: actions\/checkout@/m)
    assert.ok(pinned !== -1, `${workflow} does not pin core.autocrlf`)
    assert.ok(checkout !== -1 && pinned < checkout, `${workflow} pins core.autocrlf only after checkout`)
  }
})

test('[REL-PKG-15] the checksum file the draft workflow writes ends with LF, not CRLF', () => {
  // Set-Content 默认写 CRLF。sha256sum -c 会把 \r 当成文件名的一部分，下载的人用标准工具校验会失败（本地复现过）。
  // 所以工作流里写 SHA256SUMS.txt 的那一行必须自带 `n 并加 -NoNewline（ASCII，无 BOM）。
  const draft = read('.github/workflows/draft-release.yml').split(/\r?\n/)
  const line = draft.find((text) => text.includes('Set-Content -Path dist/SHA256SUMS.txt'))
  assert.ok(line, 'the draft workflow writes dist/SHA256SUMS.txt')
  assert.match(line, /`n" \| Set-Content -Path dist\/SHA256SUMS\.txt -Encoding ascii -NoNewline\s*$/)
})
