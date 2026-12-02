const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { copyChars, glyphsText, glyphsFile, manifestFile, digest } = require('../tools/build-font.cjs')

const fontsDir = path.join(__dirname, '..', 'src', 'fonts')

test('every character the UI can show is listed for the embedded font', () => {
  const listed = fs.readFileSync(glyphsFile, 'utf8')
  assert.equal(listed, glyphsText(), 'src/fonts/glyphs.txt is stale — run: node tools/build-font.cjs')
  const missing = [...copyChars()].filter((char) => !listed.includes(char))
  assert.deepEqual(missing, [], 'copy uses characters outside the font list')
})

test('the shipped font subset was cut from the current character list', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  assert.equal(
    manifest.glyphs,
    digest(fs.readFileSync(glyphsFile, 'utf8')),
    'the font subset is older than glyphs.txt — re-cut it: node tools/build-font.cjs <原字体.ttf> src/fonts/lxgw-wenkai-medium.woff2',
  )
  assert.ok(fs.statSync(path.join(fontsDir, 'lxgw-wenkai-medium.woff2')).size > 1024)
})

test('the font ships with its license and with every file the stylesheet asks for', () => {
  assert.match(fs.readFileSync(path.join(fontsDir, 'OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/)
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'pet.css'), 'utf8')
  const used = [...css.matchAll(/url\(["']?fonts\/([^"')]+)["']?\)/g)].map((match) => match[1])
  assert.ok(used.length > 0, 'pet.css no longer references the embedded font')
  for (const file of used) {
    assert.ok(fs.existsSync(path.join(fontsDir, file)), `pet.css asks for fonts/${file}, which is missing`)
  }
})
