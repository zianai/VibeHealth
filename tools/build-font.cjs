// 内嵌字体子集：把界面上真会出现的字收成一份字符表（src/fonts/glyphs.txt），
// 再用 fonttools 从原字体里切出只带这些字的 woff2。
// 桌宠的文案是定死的，两三百个字就够，字体文件可以很小。
//
//   node tools/build-font.cjs                           只刷新字符表
//   node tools/build-font.cjs <原字体.ttf> <输出.woff2>    再切子集
//                                                         （要先 pip install fonttools brotli）
//
// 文案新用到表外的字时，npm test 会报出来：回到这里重跑，再切一次字体。
// 现在用的是霞鹜文楷 Medium，v1.530
// （SIL Open Font License 1.1，https://github.com/lxgw/LxgwWenKai，许可全文在 src/fonts/）。
const fs = require('fs')
const path = require('path')
const { createHash } = require('crypto')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
const fontsDir = path.join(root, 'src', 'fonts')
const glyphsFile = path.join(fontsDir, 'glyphs.txt')
// 子集是照哪份字符表切的：字符表后来变了，npm test 就会要求重切。
const manifestFile = path.join(fontsDir, 'manifest.json')

// 文案之外始终带上的：数字、英文字母、常用中英文标点
const ALWAYS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  + ' .,:;!?()[]{}/+-=*%@#&_"\'…—～·、。，：；？！“”‘’（）【】《》「」'

const NON_ASCII = /[^\x00-\x7f]/g
const LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
  ))
}

// 界面文案里用到的非 ASCII 字符：cjs/js 只看字符串字面量（注释不算），html 取全文。
function copyChars(dir = path.join(root, 'src')) {
  const chars = new Set()
  const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  for (const file of walk(dir).filter((name) => /\.(cjs|js|html)$/.test(name))) {
    const text = fs.readFileSync(file, 'utf8')
    const copy = /\.(cjs|js)$/.test(file) ? (stripComments(text).match(LITERAL) || []).join('') : text
    for (const char of copy.match(NON_ASCII) || []) chars.add(char)
  }
  return chars
}

function glyphsText() {
  return [...new Set(ALWAYS + [...copyChars()].join(''))].sort().join('')
}

const digest = (text) => createHash('sha256').update(text).digest('hex')

module.exports = { copyChars, glyphsText, glyphsFile, manifestFile, digest }

if (require.main === module) {
  const [source, output] = process.argv.slice(2)
  const text = glyphsText()
  fs.mkdirSync(fontsDir, { recursive: true })
  fs.writeFileSync(glyphsFile, text)
  console.log(`src/fonts/glyphs.txt: ${text.length} characters`)
  if (source && output) {
    execFileSync(process.env.PYTHON || 'python', [
      '-m', 'fontTools.subset', path.resolve(source),
      `--text-file=${glyphsFile}`,
      '--flavor=woff2',
      `--output-file=${path.resolve(output)}`,
      '--no-hinting',
      '--name-IDs=0,1,2,3,4,5,6,13,14',
      '--name-languages=*',
    ], { stdio: 'inherit', cwd: root })
    fs.writeFileSync(manifestFile, `${JSON.stringify({
      source: path.basename(source),
      glyphs: digest(text),
      cut: new Date().toISOString().slice(0, 10),
    }, null, 2)}\n`)
    console.log(`${output}: ${fs.statSync(output).size} bytes`)
  } else if (fs.existsSync(manifestFile) && JSON.parse(fs.readFileSync(manifestFile, 'utf8')).glyphs !== digest(text)) {
    console.log('字符表和现用的子集对不上了：带着原字体重跑一遍，把 woff2 重切。')
  }
}
