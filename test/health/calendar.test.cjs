'use strict'
// HE28–HE30、S13：日历规则（睡前离屏）。窗口、跨午夜、去重、重启、夏令时、换时区、墙钟回退。
// 合成固定偏移时区跑主路径；Node 内置 Intl 的 IANA 时区跑夏令时用例。

const test = require('node:test')
const assert = require('node:assert/strict')
const { createHarness, fixedResolver, health, R06 } = require('./helpers.cjs')
const { createIntlZoneResolver } = require('../../src/health/calendar.cjs')

const DAY = 24 * 60 * 60 * 1000
const MIN = 60 * 1000

function sleepConfig(localTime, zone = 'Synthetic/Fixed', enabled = true) {
  return {
    rules: { [R06]: { enabled, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: localTime ? { plan_id: 'plan-1', local_time: localTime, zone } : null,
    work_window: false,
  }
}

// 固定偏移时区里，本地时间就是 UTC。
const at = (hour, minute) => Date.UTC(2026, 11, 4, hour, minute)

test('HE28: the prompt opens thirty minutes before the planned sleep time, only if enabled and only inside the window', () => {
  const h = createHarness({ config: sleepConfig('23:45') })
  h.clock.setWall(at(23, 14))
  assert.equal(h.candidate(R06), null, '23:14 is before the window')
  h.clock.setWall(at(23, 15))
  const candidate = h.candidate(R06)
  assert.ok(candidate, '23:15 opens the window [23:15, 23:45)')
  assert.equal(candidate.reason_code, 'SLEEP_PLAN_WINDOW_OPEN')
  assert.equal(candidate.window.start_utc, '2026-12-04T23:15:00Z')
  assert.equal(candidate.window.end_utc, '2026-12-04T23:45:00Z')
  assert.equal(candidate.proposal_action, 'wind_down')
  assert.equal(candidate.estimated_work_ms, null, 'the calendar rule does not depend on a work estimate')
  h.clock.setWall(at(23, 44))
  assert.ok(h.candidate(R06))
  h.clock.setWall(at(23, 45))
  assert.equal(h.candidate(R06), null, 'the window ends at the planned sleep time; nothing is made up afterwards')
  h.clock.setWall(at(23, 59))
  assert.equal(h.candidate(R06), null)

  const off = createHarness({ config: sleepConfig('23:45', 'Synthetic/Fixed', false) })
  off.clock.setWall(at(23, 20))
  assert.equal(off.candidate(R06), null, 'not enabled: never fires')

  const noPlan = createHarness({ config: sleepConfig(null) })
  noPlan.clock.setWall(at(23, 20))
  assert.equal(noPlan.candidate(R06), null, 'no plan: never fires')
})

test('HE28: a plan whose zone or time cannot be resolved never fires', () => {
  const h = createHarness({ config: sleepConfig('23:45', 'Mars/Olympus') })
  h.clock.setWall(at(23, 20))
  assert.equal(h.candidate(R06), null)
  const noResolver = createHarness({ config: sleepConfig('23:45'), resolver: null })
  // 装置总是给 resolver；这里直接用引擎求值，故意不传 resolver。
  const view = health.evaluate(noResolver.state, noResolver.registry, { now: () => ({ monotonic_ms: 0, wall_ms: at(23, 20) }) }, null)
  assert.equal(view.candidates.length, 0)
})

test('S13 / HE29: a plan just after midnight is anchored to the next sleep date and is not repeated after a restart', () => {
  const h = createHarness({ config: sleepConfig('00:15') })
  h.clock.setWall(at(23, 44))
  assert.equal(h.candidate(R06), null, '23:44 is one minute too early')
  h.clock.setWall(at(23, 45))
  const candidate = h.candidate(R06)
  assert.ok(candidate)
  assert.equal(candidate.occurrence_id, 'plan-1@2026-12-05', 'anchored to the planned sleep date, not the reminder date')
  assert.equal(candidate.id, `${R06}/test-session-1/plan-1@2026-12-05`)
  assert.equal(h.offer(R06, 'iv-night-1').accepted, true)
  assert.equal(h.state.ledger.occurrences['plan-1@2026-12-05'].offered_wall_ms, at(23, 45))

  // 次日 00:00 重启，只恢复最小去重账本。
  const restarted = createHarness({ config: sleepConfig('00:15'), sessionId: 'test-session-2', initialLedger: { occurrences: h.state.ledger.occurrences, last_zone: 'Synthetic/Fixed' } })
  restarted.clock.setWall(at(0, 0) + DAY)
  const afterRestart = restarted.candidate(R06)
  assert.ok(afterRestart, 'still inside the window, so the episode is still readable')
  assert.equal(afterRestart.offer_eligible, false, 'but it was already offered tonight')
  assert.ok(afterRestart.suppress_reasons.includes('ALREADY_OFFERED'))
  assert.equal(restarted.offer(R06, 'iv-night-2').accepted, false, 'a restart does not prompt twice')
  restarted.clock.setWall(at(0, 15) + DAY)
  assert.equal(restarted.candidate(R06), null, '00:15 closes the window; nothing is sent late')
  assert.equal(Object.keys(restarted.state.actions.by_id).length, 0, 'the ledger carries no behaviour history')
})

test('HE29: "not tonight" ends the occurrence; changing the plan does not reopen it; a new plan is a new occurrence', () => {
  const h = createHarness({ config: sleepConfig('23:45') })
  h.clock.setWall(at(23, 20))
  h.offer(R06, 'iv-tonight')
  assert.equal(h.send('SKIPPED', { intervention_id: 'iv-tonight', scope: 'today' }).accepted, true)
  assert.equal(h.candidate(R06), null)
  h.clock.setWall(at(23, 30))
  assert.equal(h.candidate(R06), null, 'no further automatic prompt tonight')
  // 修改计划时间：同一个 plan_id、同一个夜晚，不会重开。
  h.send('SETTINGS_CHANGED', { sleep_plan: { plan_id: 'plan-1', local_time: '23:50', zone: 'Synthetic/Fixed' } })
  assert.equal(h.candidate(R06), null, 'the disposed occurrence for tonight stays disposed')
  // 第二天晚上是新的 occurrence。
  h.clock.setWall(at(23, 25) + DAY)
  const nextNight = h.candidate(R06)
  assert.ok(nextNight)
  assert.equal(nextNight.occurrence_id, 'plan-1@2026-12-05')
})

test('HE29: disabling the rule closes the open occurrence and re-enabling does not re-prompt the old window', () => {
  const h = createHarness({ config: sleepConfig('23:45') })
  h.clock.setWall(at(23, 20))
  h.offer(R06, 'iv-on')
  h.send('SETTINGS_CHANGED', { rules: { [R06]: { enabled: false } } })
  assert.equal(h.candidate(R06), null)
  h.clock.setWall(at(23, 25))
  h.send('SETTINGS_CHANGED', { rules: { [R06]: { enabled: true } } })
  assert.equal(h.candidate(R06), null, 'the old window stays closed after an explicit re-enable')
})

test('HE29: a user-requested snooze may invite again inside the window', () => {
  const h = createHarness({ config: sleepConfig('23:45') })
  h.clock.setWall(at(23, 20))
  h.offer(R06, 'iv-snooze')
  assert.equal(h.send('SNOOZED', { intervention_id: 'iv-snooze', duration_ms: 5 * MIN }).accepted, true)
  h.clock.setWall(at(23, 22))
  assert.equal(h.candidate(R06).offer_eligible, false)
  h.clock.setWall(at(23, 25))
  assert.equal(h.candidate(R06).offer_eligible, true)
  assert.equal(h.offer(R06, 'iv-snooze-2').accepted, true)
})

test('HE30: the synthetic resolver has no daylight saving, and the contract is explicit about it', () => {
  assert.equal(fixedResolver.kind, 'fixed_offset_synthetic')
  assert.equal(fixedResolver.resolveLocal('2026-03-08', '02:30', 'Synthetic/Fixed').kind, 'normal')
  assert.equal(fixedResolver.resolveLocal('2026-03-08', '02:30', 'UTC').kind, 'unresolvable', 'the synthetic resolver knows only its own zone')
})

// 以下用例依赖 Node 运行时自带的 IANA 时区数据。环境不支持时如实跳过并说明，不算通过。
const intl = createIntlZoneResolver()
const intlAvailable = intl.supported('America/New_York')
const options = { skip: intlAvailable ? false : 'this Node runtime has no IANA time zone data (Intl)' }

test('HE30: a local time skipped by daylight saving resolves to the first valid instant after it', options, () => {
  // America/New_York 2026-03-08 02:00 → 03:00；02:30 这个本地时刻不存在。
  const resolved = intl.resolveLocal('2026-03-08', '02:30', 'America/New_York')
  assert.equal(resolved.kind, 'gap_shifted')
  assert.equal(resolved.utcMs, Date.UTC(2026, 2, 8, 7, 0), 'the instant of the jump (03:00 local)')
  assert.deepEqual(intl.toLocal(resolved.utcMs, 'America/New_York'), { localDate: '2026-03-08', localTime: '03:00' })
})

test('HE30: a local time repeated by daylight saving resolves to the earlier instant', options, () => {
  // America/New_York 2026-11-01 01:30 出现两次（EDT 与 EST）；契约取较早者。
  const resolved = intl.resolveLocal('2026-11-01', '01:30', 'America/New_York')
  assert.equal(resolved.kind, 'ambiguous_early')
  assert.equal(resolved.utcMs, Date.UTC(2026, 10, 1, 5, 30), 'EDT (UTC-4), the earlier one')
})

test('HE30: a plan inside the daylight saving gap prompts exactly once, during the shifted window', options, () => {
  const h = createHarness({ config: sleepConfig('02:30', 'America/New_York'), resolver: intl, startWallMs: Date.UTC(2026, 2, 8, 0, 0) })
  // 计划入睡 02:30 被跳到 03:00 EDT = 07:00Z；窗口 [06:30Z, 07:00Z)。
  h.clock.setWall(Date.UTC(2026, 2, 8, 6, 29))
  assert.equal(h.candidate(R06), null)
  h.clock.setWall(Date.UTC(2026, 2, 8, 6, 45))
  const candidate = h.candidate(R06)
  assert.ok(candidate)
  assert.equal(candidate.window.end_utc, '2026-03-08T07:00:00Z')
  assert.equal(h.offer(R06, 'iv-dst').accepted, true)
  h.clock.setWall(Date.UTC(2026, 2, 8, 6, 55))
  assert.equal(h.offer(R06, 'iv-dst-2').accepted, false, 'still the same occurrence: no second prompt')
  h.clock.setWall(Date.UTC(2026, 2, 8, 7, 0))
  assert.equal(h.candidate(R06), null)
})

test('HE30: a plan in the repeated hour is not prompted a second time when the clock falls back', options, () => {
  const h = createHarness({ config: sleepConfig('01:30', 'America/New_York'), resolver: intl, startWallMs: Date.UTC(2026, 10, 1, 0, 0) })
  // 计划入睡取较早的 01:30 EDT = 05:30Z；窗口 [05:00Z, 05:30Z)。
  h.clock.setWall(Date.UTC(2026, 10, 1, 5, 10))
  assert.ok(h.candidate(R06))
  h.offer(R06, 'iv-fall')
  h.send('SKIPPED', { intervention_id: 'iv-fall', scope: 'offer' })
  // 第二个 01:30（EST，06:30Z）：本地时间看似又回到了入睡时刻，但 occurrence 已处置、窗口已过。
  h.clock.setWall(Date.UTC(2026, 10, 1, 6, 30))
  assert.equal(h.candidate(R06), null, 'the repeated local time does not re-trigger the prompt')
})

test('HE30: changing time zone right after a prompt does not cause a duplicate inside the guard window', options, () => {
  const h = createHarness({ config: sleepConfig('23:45', 'America/New_York'), resolver: intl, startWallMs: Date.UTC(2026, 11, 5, 0, 0) })
  // 纽约 2026-12-05 23:45 EST = 12-06 04:45Z；窗口 [04:15Z, 04:45Z)。
  h.clock.setWall(Date.UTC(2026, 11, 6, 4, 20))
  h.offer(R06, 'iv-zone')
  h.send('SKIPPED', { intervention_id: 'iv-zone', scope: 'offer' })
  // 换到上海：计划仍是 23:45。上海 12-06 的窗口是 [15:15Z, 15:45Z)，距上一次处置只有约 11 小时，
  // 小于 12 小时的防重复窗口 —— 保守做法是不再自动提示。
  h.send('CALENDAR_CHANGED', { zone: 'Asia/Shanghai', sleep_plan: { plan_id: 'plan-1', local_time: '23:45', zone: 'Asia/Shanghai' } })
  h.clock.setWall(Date.UTC(2026, 11, 6, 15, 14))
  assert.equal(h.candidate(R06), null, '15:14Z is 23:14 in Shanghai: the window has not opened')
  h.clock.setWall(Date.UTC(2026, 11, 6, 15, 17))
  const candidate = h.candidate(R06)
  assert.ok(candidate, 'inside the window the episode is readable')
  assert.equal(candidate.offer_eligible, false)
  assert.ok(candidate.suppress_reasons.includes('CROSS_ZONE_DUPLICATE_GUARD'))
  // 上海再过一晚（12-07 的窗口）距上一次处置已超过 12 小时，恢复正常。
  h.clock.setWall(Date.UTC(2026, 11, 7, 15, 17))
  assert.equal(h.candidate(R06).offer_eligible, true)
  // 这是工程上的防重复窗口，不是医学阈值。
})

test('HE30: after the wall clock went backwards the calendar rule stops prompting automatically', options, () => {
  const h = createHarness({ config: sleepConfig('23:45') })
  h.clock.setWall(at(23, 30))
  assert.ok(h.candidate(R06).offer_eligible)
  // 先用一个无害的事件把「上一个见过的墙钟」锚定在 23:30。
  h.send('USER_MODE_CHANGED', { mode: 'quiet', enabled: false })
  h.clock.setWall(at(22, 0)) // 墙钟回退了一个半小时
  h.clock.advance(MIN)
  h.send('DEVICE_STATE_CHANGED', { device_state: 'ACTIVE_ESTIMATE' })
  assert.equal(h.state.context.wall.regressed, true)
  assert.ok(h.diagnostics.some((item) => item.code === 'WALL_CLOCK_REGRESSED'))
  h.clock.setWall(at(23, 30))
  const candidate = h.candidate(R06)
  assert.ok(candidate)
  assert.equal(candidate.offer_eligible, false)
  assert.ok(candidate.suppress_reasons.includes('WALL_CLOCK_UNTRUSTED'))
})

test('HE30: the Intl resolver reports what it is and refuses unknown zones', options, () => {
  assert.equal(intl.kind, 'intl_icu')
  assert.equal(intl.supported('Mars/Olympus'), false)
  assert.deepEqual(intl.resolveLocal('2026-12-04', '23:45', 'Mars/Olympus'), { utcMs: null, kind: 'unresolvable' })
  assert.throws(() => intl.resolveLocal('2026-02-30', '23:45', 'America/New_York'), /real calendar date/)
})
