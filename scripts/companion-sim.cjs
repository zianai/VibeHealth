#!/usr/bin/env node
'use strict'
/**
 * Companion Agent 合成仿真（纯逻辑、虚拟时间）。
 *
 * 把一个「工作日上午」跑一遍：真实的 Health Engine + 真实的 Context 控制器（假 OS 适配器）
 * + Companion 控制器 + 假呈现层。一个脚本化的「用户」对每条介入做出不同处置。
 *
 * 这不是真实运行：没有真实操作系统、没有真实界面、没有真实模型，也没有任何真实等待。
 * 用途是给人看调度器在一条完整时间线上的行为，并顺带做一次冒烟。
 *
 *   npm run sim:companion             打印轨迹与汇总
 *   npm run sim:companion -- --json   只输出汇总 JSON
 */

const path = require('path')
const {
  MIN, R01, R02, R03S, createRealRig, realHealthConfig,
} = require(path.join(__dirname, '..', 'test', 'companion', 'helpers.cjs'))

const jsonOnly = process.argv.includes('--json')
const ORIGIN = Date.UTC(2026, 11, 4, 9, 0, 0) // 上午 09:00（UTC，仅为展示）
const TOTAL_MINUTES = 200
const STEP_MS = 15000

const lines = []
const say = (text) => { if (!jsonOnly) lines.push(text); process.stdout.write(`${text}\n`) }
const stamp = (rig) => {
  const ms = rig.clock.wallUtcMs - ORIGIN
  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

say('VibeHealth · Companion Agent 合成仿真（虚拟时间；真实 Health + Context 引擎；假 OS / 假界面；无模型）')
say('规则：R01 用眼 20 分钟、R02 活动 30 分钟、R03 短离屏 60 分钟。用户持续在工作。')
say('')

const rig = createRealRig({
  rules: [R01, R02, R03S],
  healthConfig: realHealthConfig([R01, R02, R03S]),
})
// 把时钟挪到上午 09:00：只动墙钟与单调时钟的起点，不改变它们之间的关系
rig.clock.setWall(ORIGIN)
rig.ctx.start({ consent: true, workWindow: true })

const seen = new Map()
let dismissed = 0
let userReports = 0
const outcomes = []

function noteOffer() {
  const offer = rig.state().offer
  if (!offer || seen.has(offer.intervention_id)) return
  seen.set(offer.intervention_id, { index: seen.size, template: offer.template_id, candidates: [...offer.candidate_ids], at: stamp(rig) })
  say(`[${stamp(rig)}] 展示  ${offer.template_id}（${offer.candidate_ids.length} 条候选）「${rig.view().text}」`)
}

// 脚本化的用户：第 1 条推迟，第 2 条接受并计时、到点后自己确认，第 3 条跳过，其余关闭。
function actAsUser() {
  const offer = rig.state().offer
  if (!offer) return
  const record = seen.get(offer.intervention_id)
  const token = offer.reservation_token
  const log = (text, result) => say(`[${stamp(rig)}] 用户    ${text}${result && result.ok === false ? `（未受理：${result.error.code}）` : ''}`)
  if (offer.status === 'TIMER_FINISHED') {
    // 只确认被提议的那一个行动，属性由用户自己给；没计时长就是 null。
    const sheet = rig.view().report_sheet
    const result = rig.controller.handleUserAction({
      type: 'report',
      action_kind: sheet.action_kind,
      attributes: sheet.attributes.includes('looked_far_confirmed') ? { looked_far_confirmed: true } : { duration_ms: null },
    })
    userReports += result.ok ? 1 : 0
    log(`确认「${sheet.action_kind}」`, result)
    outcomes.push({ ...record, outcome: result.ok ? 'reported' : 'not_reported' })
    return
  }
  if (offer.status !== 'VISIBLE') return
  if (record.index === 0) {
    log('推迟 5 分钟', rig.controller.handleUserAction({ type: 'snooze', token }))
    outcomes.push({ ...record, outcome: 'snoozed' })
  } else if (record.index === 1) {
    log('接受', rig.controller.handleUserAction({ type: 'accept', token }))
    log(`开始计时 ${offer.timer_options_ms[0] / 1000} 秒`, rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: offer.timer_options_ms[0] }))
  } else if (record.index === 2) {
    log('跳过', rig.controller.handleUserAction({ type: 'skip', token }))
    outcomes.push({ ...record, outcome: 'skipped' })
  } else {
    log('关闭', rig.controller.handleUserAction({ type: 'dismiss', token }))
    dismissed += 1
    outcomes.push({ ...record, outcome: 'dismissed' })
  }
}

// 预留发生时先记一笔，轨迹里「展示」才排在它的 OFFERED 回执前面
const originalReserve = rig.presenter.reserveAndShow.bind(rig.presenter)
rig.presenter.reserveAndShow = (view, token, gateCheck) => {
  noteOffer()
  return originalReserve(view, token, gateCheck)
}

const receiptLog = []
const originalSubmit = rig.writer.submit.bind(rig.writer)
rig.writer.submit = (kind, payload, options) => {
  const result = originalSubmit(kind, payload, options)
  const code = result.accepted ? '已接收' : `被回绝（${result.diagnostics[0].code}）`
  receiptLog.push({ kind, accepted: result.accepted })
  if (kind !== 'ACTION_REPORTED') say(`[${stamp(rig)}] 回执    ${kind} ${code}`)
  return result
}

let shownBefore = 0
for (let elapsed = 0; elapsed < TOTAL_MINUTES * 60 * 1000; elapsed += STEP_MS) {
  rig.work(STEP_MS)
  if (rig.presenter.log.reserved.length > shownBefore) shownBefore = rig.presenter.log.reserved.length
  actAsUser()
}

// —— 不变量 ——
const problems = []
const log = rig.writer.log()
const begin = log.findIndex((entry) => entry.kind === 'SESSION_BEGIN')
const accepted = log.slice(begin).filter((entry) => entry.accepted)
if (!accepted.every((entry, index) => entry.sequence === accepted[0].sequence + index)) problems.push('序号链有缺口或重复')
if (receiptLog.some((entry) => !entry.accepted) || log.some((entry) => !entry.accepted && !entry.idempotent)) problems.push('有回执被上游回绝')
if (rig.state().budget.auto_blocked) problems.push('自动展示处于封锁状态')
const acks = rig.state().budget.auto_acks
for (const at of acks) {
  if (acks.filter((time) => time > at - 3600000 && time <= at).length > 3) problems.push('滚动一小时内超过三次自动展示')
}
// 写入器的日志只留最近 200 条；全程的回执以这里自己记的账为准
const reports = receiptLog.filter((entry) => entry.kind === 'ACTION_REPORTED' && entry.accepted).length
if (reports !== userReports) problems.push('出现了没有用户确认的行为回执')
const state = rig.writer.getState()
const templates = {}
for (const record of seen.values()) templates[record.template] = (templates[record.template] || 0) + 1

const summary = {
  kind: 'SYNTHETIC_SIMULATION_NOT_A_REAL_RUN',
  simulated_minutes: TOTAL_MINUTES,
  offers_shown: seen.size,
  by_template: templates,
  outcomes,
  receipts: receiptLog.reduce((acc, entry) => ({ ...acc, [entry.kind]: (acc[entry.kind] || 0) + 1 }), {}),
  upstream: {
    rule_status: Object.fromEntries([R01, R02, R03S].map((id) => [id, state.rules[id].status])),
    episodes: Object.fromEntries([R01, R02, R03S].map((id) => [id, state.rules[id].episode])),
    actions_recorded: state.actions.order.length,
  },
  automatic_offers_in_budget: acks.length,
  companion_status: rig.state().status,
  problems,
}

if (!jsonOnly) {
  say('')
  say(`共展示 ${seen.size} 条介入；用户确认行为 ${userReports} 次；自动展示计入预算 ${acks.length} 次。`)
  say(`上游规则状态：${Object.entries(summary.upstream.rule_status).map(([id, status]) => `${id.split('.')[0]}=${status}`).join('，')}`)
  say(`不变量：${problems.length ? problems.join('；') : '全部成立'}`)
} else {
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}
process.exitCode = problems.length ? 1 : 0
