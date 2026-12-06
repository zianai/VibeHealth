// state.json 的读写与旧数据迁移。路径上的事都在这里，好让 node:test 直接测（test/release/state-store.test.cjs）。
const fs = require('fs')
const path = require('path')
const scheduler = require('../src/scheduler.cjs')

// 重启不复活上一次没回应的提醒：停在「提醒 / 休息 / 回执」里的状态回到待机。
// 做法是把「安静」开一次再关回去——进去时 scheduler 本来就会收掉界面上的东西（disarmSurface），
// 计时按那条既有规则处理：没回应的那条提醒得到一段宽限，休息中的眼睛计时重新从间隔算起。
function settle(state) {
  const quiet = state.runtime.quiet
  return scheduler.setQuiet(scheduler.setQuiet(scheduler.setQuiet(state, false), true), quiet)
}

// 读存档。文件不存在、读不出来或不是合法 JSON，都从默认值起步；
// 读不出来的那份先改名留底（state.json.corrupt-<时间>），不会被之后的保存覆盖。
function readState(file, now = Date.now()) {
  if (!fs.existsSync(file)) return scheduler.createState(now)
  try {
    return settle(scheduler.migrate(JSON.parse(fs.readFileSync(file, 'utf8'))))
  } catch (error) {
    keepUnreadable(file, error)
    return scheduler.createState(now)
  }
}

function keepUnreadable(file, error) {
  // 名字带时间；同一秒里已有留底就顺延编号，绝不盖掉上一份
  const base = `${file}.corrupt-${stamp(new Date())}`
  let kept = base
  for (let n = 2; fs.existsSync(kept); n++) kept = `${base}-${n}`
  try {
    fs.renameSync(file, kept)
  } catch {
    // 改不了名（被别的程序占着之类）：留一份副本也好
    try {
      fs.copyFileSync(file, kept)
    } catch { /* 两样都没成：照常起步，错误已经记在下面 */ }
  }
  console.error(`state.json could not be read (${error && (error.code || error.message) || error}); kept a copy as ${path.basename(kept)}`)
  return kept
}

function stamp(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

// 写存档：先写同目录下的临时文件，再改名覆盖。写到一半断电或被结束时，留下的不会是一份截断的 state.json。
function writeState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  fs.writeFileSync(temp, JSON.stringify({ settings: state.settings, runtime: state.runtime }, null, 2))
  try {
    fs.renameSync(temp, file)
  } catch {
    // 目标被别的程序占着、改不了名（偶发）：退回直接覆盖，内容一样
    fs.copyFileSync(temp, file)
    fs.rmSync(temp, { force: true })
  }
}

// 旧的「护眼精灵」只留下 state.json。新目录里还没有存档时复制一份过去，原件不动；
// 新目录里已经有存档就不碰。返回这次有没有复制。
function adoptLegacyState(nextState, legacyState) {
  if (fs.existsSync(nextState) || !fs.existsSync(legacyState)) return false
  fs.mkdirSync(path.dirname(nextState), { recursive: true })
  fs.copyFileSync(legacyState, nextState)
  return true
}

module.exports = { settle, readState, writeState, adoptLegacyState }
