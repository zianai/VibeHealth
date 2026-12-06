'use strict'
/**
 * 准入：此刻能不能展示，哪一条候选可以，不行的话为什么。
 *
 * 不变量：
 * - 纯函数、只读。输入是一份 Health 快照和一份 Context 快照。
 * - 准入只在Health / Context 之上收紧，从不放松：上游说不可展示的候选，这里不会变成可展示。
 * - 任务提示（task_hint）只影响文案，不参与准入：它不能降低任何门槛，也不能让候选变得合格。
 * - 无输入不确定（INACTIVITY_UNCERTAIN）期间不做工作代理类展示。
 */

const UNCERTAIN_STATE = 'INACTIVITY_UNCERTAIN'

// 所有可能的「不展示」原因。文案层只能解释这些码，不得自行补事实。
const HOLD_REASONS = Object.freeze([
  'STOPPED',
  'AUTO_BLOCKED_UNTIL_RESYNC',
  'HEALTH_PORT_UNAVAILABLE',
  'HEALTH_SNAPSHOT_STALE',
  'SESSION_NOT_ACTIVE',
  'MODE_MISMATCH',
  'CONTEXT_PORT_UNAVAILABLE',
  'CLOCK_INVALID',
  'CONTEXT_STALE',
  'CANDIDATE_GATE_CLOSED',
  'DEVICE_LOCKED_OR_SUSPENDED',
  'LOGIN_INACTIVE',
  'DEVICE_STATE_UNKNOWN',
  'PAUSED',
  'DOWNSTREAM_REJECTED',
  'LEGACY_GATE_ACTIVE',
  'QUIET_FOCUS_ACTIVE',
  'CHANNEL_NOT_AUTHORIZED',
  'CONTROLS_NOT_SYNCHRONIZED',
  'OCCURRENCE_NOT_VALIDATED',
  'NO_WORK_WINDOW',
  'CONSENT_WORK_PROXY_MISSING',
  'INACTIVITY_UNCERTAIN',
  'CANDIDATE_INVALID',
  'CANDIDATE_NOT_ELIGIBLE',
  'REFERENCE_ONLY',
  'SYNTHETIC_IN_RELEASE',
  'CLINICAL_REVIEW_PENDING',
  'EPISODE_CLOSED',
  'DELIVERY_FAILED_NO_RETRY',
  'SNOOZE_RETRIES_EXHAUSTED',
  'SNOOZE_NOT_BEFORE',
  'RULE_EPISODE_CONFLICT',
  'ALL_RULES_DISABLED',
])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function push(list, code) {
  if (!list.includes(code)) list.push(code)
}

function sameConsent(a, b) {
  return !!a && !!b && a.work_proxy === b.work_proxy
    && a.history_opt_in === b.history_opt_in && a.notifications === b.notifications
}

function sameModes(a, b) {
  if (!a || !b) return false
  return ['quiet', 'focus', 'pause', 'hidden'].every((mode) => (a[mode] === true) === (b[mode] === true))
}

/**
 * 此刻仍然有效的任务提示。真实的任务提示尚未获准使用：release 下一律当作没有；
 * prototype 只认 Context 给出的合成提示，过期的同样不算数。
 */
function liveTaskHint(context, mode, now) {
  if (mode === 'release') return null
  if (!isPlainObject(context)) return null
  const hint = context.task_hint
  if (!isPlainObject(hint) || typeof hint.kind !== 'string') return null
  if (Number.isSafeInteger(now) && Number.isSafeInteger(hint.received_mono_ms) && Number.isSafeInteger(hint.ttl_ms)
    && now >= hint.received_mono_ms + hint.ttl_ms) {
    return null
  }
  return { kind: hint.kind, source: hint.source, received_mono_ms: hint.received_mono_ms, ttl_ms: hint.ttl_ms }
}

/**
 * 上下文级闸门。返回：
 *   hard     关门原因：任何展示都不行（包括手动打开）
 *   display  只压自动展示的原因（安静 / 专注）
 *   channel  'pet' | 'tray' | null；null 表示此刻没有获准的渠道
 * 旧的 quiet / hidden 迁移设置：未经用户重新确认之前保留暂停语义，按关门处理。
 */
function evaluateContextGate({ health, context, mode, policy, preferences = null, stopped = false, autoBlocked = false, now = null }) {
  const hard = []
  const display = []
  const channel_reasons = []
  if (stopped) push(hard, 'STOPPED')
  if (autoBlocked) push(hard, 'AUTO_BLOCKED_UNTIL_RESYNC')

  const healthOk = isPlainObject(health)
  if (!healthOk) push(hard, 'HEALTH_PORT_UNAVAILABLE')
  else {
    if (health.available === false || health.stale === true) push(hard, 'HEALTH_SNAPSHOT_STALE')
    if (health.session_active !== true) push(hard, 'SESSION_NOT_ACTIVE')
    if (health.mode !== undefined && health.mode !== null && health.mode !== mode) push(hard, 'MODE_MISMATCH')
  }

  const contextOk = isPlainObject(context)
  if (!contextOk) push(hard, 'CONTEXT_PORT_UNAVAILABLE')
  else {
    if (context.clock_valid === false) push(hard, 'CLOCK_INVALID')
    // 观测已经停了，快照就是旧的：宁可不给。
    if (healthOk && health.session_active === true && context.observation_open === false) push(hard, 'CONTEXT_STALE')
    if (context.candidate_gate === false) push(hard, 'CANDIDATE_GATE_CLOSED')
    const blockers = Array.isArray(context.blockers) ? context.blockers : []
    if (blockers.includes('lock') || blockers.includes('suspend') || context.device_state === 'LOCKED_OR_SUSPENDED') {
      push(hard, 'DEVICE_LOCKED_OR_SUSPENDED')
    }
    if (blockers.includes('login_inactive')) push(hard, 'LOGIN_INACTIVE')
    if (context.device_state === 'UNKNOWN') push(hard, 'DEVICE_STATE_UNKNOWN')
    const modes = isPlainObject(context.modes) ? context.modes : {}
    if (modes.pause === true) push(hard, 'PAUSED')
    const reasons = Array.isArray(context.reason_codes) ? context.reason_codes : []
    if (context.downstream_failed === true || reasons.includes('DOWNSTREAM_FAILED')) push(hard, 'DOWNSTREAM_REJECTED')
    const legacy = isPlainObject(context.legacy_gate) ? context.legacy_gate : {}
    if (legacy.accepted_new_semantics !== true) {
      if ((legacy.quiet_pauses_timing === true && modes.quiet === true) || reasons.includes('LEGACY_QUIET_PAUSE')) {
        push(hard, 'LEGACY_GATE_ACTIVE')
      }
      if ((legacy.hidden_pauses_timing === true && modes.hidden === true) || reasons.includes('LEGACY_HIDDEN_PAUSE')) {
        push(hard, 'LEGACY_GATE_ACTIVE')
      }
    }
    if (context.presentation_suppressed === true || modes.quiet === true || modes.focus === true) {
      push(display, 'QUIET_FOCUS_ACTIVE')
    }
  }

  // 单渠道：桌宠可见就用桌宠；隐藏时只有明确允许通知才走托盘，否则不展示。
  let channel = null
  if (contextOk) {
    const modes = isPlainObject(context.modes) ? context.modes : {}
    if (modes.hidden === true) {
      const consent = isPlainObject(context.consent) ? context.consent : {}
      const allowedByConsent = consent.notifications === true
      const allowedByPreference = !(preferences && preferences.channels && preferences.channels.tray === false)
      if (allowedByConsent && allowedByPreference) channel = 'tray'
      else push(channel_reasons, 'CHANNEL_NOT_AUTHORIZED')
    } else {
      channel = 'pet'
    }
  }

  // Health 与 Context 对同意和模式的看法必须一致；不一致时日历规则不自动展示。
  const controls_synchronized = healthOk && contextOk
    && isPlainObject(health.consent) && isPlainObject(health.modes)
    && isPlainObject(context.consent) && isPlainObject(context.modes)
    && sameConsent(health.consent, context.consent) && sameModes(health.modes, context.modes)

  // 手动打开时至少要有一条规则是开着的；全部关闭就连通用邀请也不发。
  let manual_rules_available = true
  if (healthOk && Array.isArray(health.enabled_rules)) {
    manual_rules_available = health.enabled_rules.some((id) => policy.priority_order.includes(id))
  }

  return {
    hard: Object.freeze(hard),
    display: Object.freeze(display),
    channel,
    channel_reasons: Object.freeze(channel_reasons),
    controls_synchronized,
    manual_rules_available,
    device_state: contextOk ? context.device_state : null,
    work_window: contextOk ? context.work_window === true : false,
    consent: contextOk && isPlainObject(context.consent) ? { ...context.consent } : null,
    task_hint: liveTaskHint(context, mode, now),
  }
}

/**
 * 单条候选的准入。manual 为 true 时跳过只约束自动展示的账本限制，
 * 但硬门闩、合格性、模式、渠道照常检查。
 */
function evaluateCandidate(candidate, { gate, mode, policy, ledger = null, now = 0, manual = false }) {
  const reasons = []
  if (!isPlainObject(candidate) || typeof candidate.id !== 'string' || !candidate.id || typeof candidate.rule_id !== 'string') {
    return { admitted: false, reasons: ['CANDIDATE_INVALID'] }
  }
  // 上游是唯一的候选来源：它说不可展示，这里就没有商量余地。
  if (candidate.offer_eligible !== true) push(reasons, 'CANDIDATE_NOT_ELIGIBLE')
  if (policy.reference_only.includes(candidate.rule_id) || candidate.kind === 'reference_only') push(reasons, 'REFERENCE_ONLY')
  if (candidate.mode !== undefined && candidate.mode !== null && candidate.mode !== mode) push(reasons, 'MODE_MISMATCH')
  if (mode === 'release' && (candidate.synthetic === true || candidate.mode === 'prototype')) push(reasons, 'SYNTHETIC_IN_RELEASE')
  // 发布门禁在上游生效；这里再核一遍（纵深防御）：release 下未获批准的规则，只有触发参数是用户自己设的才可展示。
  if (mode === 'release' && candidate.release_approved !== true) {
    const trigger = candidate.kind === 'calendar_reminder' ? 'lead_time' : 'interval'
    const entry = isPlainObject(candidate.parameters) ? candidate.parameters[trigger] : null
    if (!isPlainObject(entry) || entry.origin !== 'user_preference') push(reasons, 'CLINICAL_REVIEW_PENDING')
  }

  if (candidate.kind === 'calendar_reminder') {
    // 日历规则不走工作代理，但要求：当前这一次是上游校验过的、控制路径一致。
    if (!gate.controls_synchronized) push(reasons, 'CONTROLS_NOT_SYNCHRONIZED')
    if (typeof candidate.occurrence_id !== 'string' || !candidate.occurrence_id || !isPlainObject(candidate.window)) {
      push(reasons, 'OCCURRENCE_NOT_VALIDATED')
    }
  } else {
    if (gate.work_window !== true) push(reasons, 'NO_WORK_WINDOW')
    if (!gate.consent || gate.consent.work_proxy !== true) push(reasons, 'CONSENT_WORK_PROXY_MISSING')
    if (gate.device_state === UNCERTAIN_STATE && policy.constraints.allow_work_proxy_offer_when_uncertain !== true) {
      push(reasons, 'INACTIVITY_UNCERTAIN')
    }
  }

  for (const code of gate.hard) push(reasons, code)
  if (!manual) {
    for (const code of gate.display) push(reasons, code)
    for (const code of gate.channel_reasons) push(reasons, code)
    const entry = ledger ? ledger[candidate.id] : null
    if (entry) {
      if (entry.closed) push(reasons, 'EPISODE_CLOSED')
      if (entry.delivery_failed === true) push(reasons, 'DELIVERY_FAILED_NO_RETRY')
      if (entry.retries_exhausted === true) push(reasons, 'SNOOZE_RETRIES_EXHAUSTED')
      if (Number.isSafeInteger(entry.snooze_not_before_ms) && now < entry.snooze_not_before_ms) push(reasons, 'SNOOZE_NOT_BEFORE')
    }
  } else if (!gate.channel) {
    for (const code of gate.channel_reasons) push(reasons, code)
  }

  return { admitted: reasons.length === 0, reasons }
}

module.exports = { HOLD_REASONS, liveTaskHint, evaluateContextGate, evaluateCandidate }
