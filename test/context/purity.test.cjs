'use strict'
// CE03, CE04, CE41, CE43: isolation, ASCII literals, forbidden kinds, startup path.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..')
const CTX = path.join(ROOT, 'src', 'context')
const CORE = fs.readdirSync(CTX).filter((name) => name.endsWith('.cjs') && name !== 'controller.cjs' && name !== 'index.cjs')

test('CE03: context core imports no Electron/FS/network and no global clock/randomness', () => {
  const forbidden = [
    [/require\(['"]electron['"]/, 'electron'], [/require\(['"]child_process['"]/, 'child_process'],
    [/require\(['"]fs['"]/, 'fs'], [/require\(['"]http/, 'http'], [/require\(['"]net['"]/, 'net'],
    [/\bdocument\./, 'DOM'], [/\bwindow\./, 'window'], [/\bfetch\(/, 'fetch'],
    [/Date\.now\(/, 'Date.now'], [/Math\.random/, 'Math.random'], [/process\.env/, 'process.env'],
    [/setTimeout\(/, 'setTimeout'], [/setInterval\(/, 'setInterval'],
  ]
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  assert.ok(CORE.length >= 8)
  for (const file of CORE) {
    const text = strip(fs.readFileSync(path.join(CTX, file), 'utf8'))
    for (const [pattern, label] of forbidden) {
      assert.equal(pattern.test(text), false, `${file} must not use ${label}`)
    }
    for (const match of text.matchAll(/require\(([^)]+)\)/g)) {
      assert.ok(/^['"]\.\/[a-z]+\.cjs['"]$/.test(match[1]), `${file}: unexpected require ${match[1]}`)
    }
  }
})

test('CE03: string literals under src/context stay ASCII', () => {
  const LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name)
      if (fs.statSync(full).isDirectory()) walk(full)
      else if (name.endsWith('.cjs')) {
        const text = strip(fs.readFileSync(full, 'utf8'))
        const nonAscii = [...new Set((text.match(LITERAL) || []).join('').match(/[^\x00-\x7f]/g) || [])]
        assert.deepEqual(nonAscii, [], `${full} has non-ASCII characters inside string literals`)
      }
    }
  }
  walk(CTX)
})

test('CE04: existing npm test coverage and normal app startup are preserved', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.main, 'electron/main.cjs')
  const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.cjs'), 'utf8')
  assert.equal(/src\/context|createContextController/.test(main), false, 'electron/main.cjs does not load Context Engine')
  for (const file of ['test/scheduler.test.cjs', 'test/figure.test.cjs', 'test/bubble-font.test.cjs']) {
    assert.ok(pkg.scripts['test:legacy'].includes(file))
  }
  assert.ok(pkg.scripts.test.includes('test:legacy') && pkg.scripts.test.includes('test:health') && pkg.scripts.test.includes('test:context'))
  assert.match(pkg.scripts['test:context'] || '', /node --test/)
})

test('CE41: Context never emits ACTION_REPORTED or medical receipts', () => {
  const { FORBIDDEN_HEALTH_KINDS } = require('../../src/context/index.cjs')
  assert.ok(FORBIDDEN_HEALTH_KINDS.includes('ACTION_REPORTED'))
  assert.ok(FORBIDDEN_HEALTH_KINDS.includes('OFFERED'))
  const { createHarness, sample } = require('./helpers.cjs')
  const h = createHarness()
  h.controller.start({ consent: true, workWindow: true })
  sample(h, 'active', 0)
  sample(h, 'active', 5000)
  const kinds = h.controller.emitted().map((item) => item.kind)
  for (const kind of FORBIDDEN_HEALTH_KINDS) {
    assert.equal(kinds.includes(kind), false, `must not emit ${kind}`)
  }
})

test('CE43: no raw input, titles, paths, screenshots or network in core', () => {
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  const banned = [/screenshot/i, /clipboard/i, /globalShortcut/, /KeyboardEvent/, /keyCode/, /BrowserWindow\.getTitle/]
  for (const file of CORE) {
    const text = strip(fs.readFileSync(path.join(CTX, file), 'utf8'))
    for (const pattern of banned) assert.equal(pattern.test(text), false, `${file} ${pattern}`)
  }
  const probe = fs.readFileSync(path.join(ROOT, 'scripts', 'context-probe.cjs'), 'utf8')
  assert.match(probe, /--opt-in/)
  assert.match(probe, /mkdtempSync/)
  assert.match(probe, /state\.json is never opened|real_state_json_opened/)
})
