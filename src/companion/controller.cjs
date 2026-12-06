'use strict'
/**
 * Companion 控制器：把纯调度器接到端口上（Health、Context、呈现层、偏好、可选的合成模型建议）。
 *
 * 不变量：
 * - 一个串行邮箱、一个计时器。所有输入（快照变化、可见确认、用户操作、计时到点）在这里排队依次处理。
 * - 时钟、ID、计时器、端口全部注入。本模块不读 Date.now，不碰 Electron、网络、文件。
 * - OFFERED 只在通过校验的可见确认之后发出；呈现层在真正显示之前还会再过一次闸门。
 * - 模型建议默认关闭，且只接受自报 synthetic 的端口。建议只能影响用哪条白名单文案。
 * - 医学数字与来源只经 Health 的 explain；行为确认只接受被提议行动的确认表；不读取任何工作内容。
 */

const { reduceScheduler, createScheduler } = require('./reducer.cjs')
const { evaluateContextGate, evaluateCandidate } = require('./admission.cjs')
const { resolvePolicy } = require('./policy.cjs')
const { resolvePreferences, validatePreferenceRecord } = require('./preferences.cjs')
const { buildCompanionView, reportSheetFor } = require('./templates.cjs')
const { buildAdviceRequest, validateAdviceResponse } = require('./model-advice.cjs')
const { planProposal } = require('./planner.cjs')
const { budgetVerdict, nextBudgetWake } = require('./budget.cjs')
const { bundleKey } = require('./merge.cjs')
const { OPEN_UPSTREAM_STATUSES } = require('./bridge.cjs')
const { checkOverride } = require('../health/policy.cjs')
const contract = require('../health/contract.cjs')

// 计时到点的迟到容忍。超过它说明进程被挂起过（休眠、断点），计时按失效处理。工程候选，不是 UX 或医学阈值。
const TIMER_LATENESS_TOLERANCE_MS = 5000
const MAX_DIAGNOSTICS = 200
const TICK = 'RECONCILE_TICK'
const FIRE = 'TIMER_FIRE'
const USER = 'USER_ACTION'

// 用户对当前介入的操作 → 状态机事件
const OFFER_ACTIONS = Object.freeze({
  accept: 'USER_ACCEPT',
  snooze: 'USER_SNOOZE',
  skip: 'USER_SKIP',
  dismiss: 'USER_DISMISS',
  start_timer: 'USER_START_TIMER',
  cancel_timer: 'USER_CANCEL_TIMER',
})

// 可以带行为确认的介入状态
const REPORTABLE = Object.freeze(['VISIBLE', 'ACCEPTED', 'TIMER_RUNNING', 'TIMER_FINISHED'])
// 可以改参数的偏好键（不含规则参数：规则参数走 apply_setting）
const INTERACTION_KEYS = Object.freeze(['tone', 'channels.pet', 'channels.tray', 'snooze_ms', 'hydration_merge_opt_in'])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function defaultIdFactory() {
  let n = 0
  return { nextId() { n += 1; return `cp-${n}` } }
}

function firstCode(result) {
  return result && Array.isArray(result.diagnostics) && result.diagnostics[0] ? result.diagnostics[0].code : null
}

/**
 * options:
 *   healthPort       { readSnapshot(), explain(candidateId), submit(kind, payload, options) }
 *   contextPort      { readSnapshot() }（可为 null，等于「没有上下文」）
 *   presenter        { reserveAndShow(view, token, gateCheck), hide(token, reason) [, bind(onAck)] }
 *   timerPort        { setTimeout(fn, ms), clearTimeout(id) }
 *   clock            { now() } → { monotonic_ms, wall_ms, wall_utc, clock_rollback? }
 *   idFactory        { nextId() }
 *   templates        createTemplateRegistry 的结果 registry
 *   policy           策略种子；policyOverrides 覆盖值
 *   mode             'prototype' | 'release'
 *   preferencesPort  { get(), set(), propose(), reviewAndSave(), clear(), export() }
 *   modelPort        自报 synthetic: true 的建议端口
 */
function createCompanionController(options = {}) {
  const policyCheck = resolvePolicy(options.policy, options.policyOverrides)
  if (!policyCheck.ok) throw new Error(`createCompanionController: ${policyCheck.error.code}`)
  const policy = policyCheck.policy
  const mode = options.mode === 'release' ? 'release' : 'prototype'
  const healthPort = options.healthPort
  const contextPort = options.contextPort || null
  const presenter = options.presenter
  const preferencesPort = options.preferencesPort || null
  const modelPort = options.modelPort || null
  const timerPort = options.timerPort
  const clock = options.clock
  const idFactory = options.idFactory || defaultIdFactory()
  const registry = options.templates && options.templates.byId ? options.templates : null
  const requireIt = (condition, message) => { if (!condition) throw new Error(`createCompanionController: ${message}`) }
  requireIt(healthPort && typeof healthPort.readSnapshot === 'function' && typeof healthPort.submit === 'function', 'healthPort is required')
  requireIt(presenter && typeof presenter.reserveAndShow === 'function' && typeof presenter.hide === 'function', 'presenter is required')
  requireIt(timerPort && typeof timerPort.setTimeout === 'function' && typeof timerPort.clearTimeout === 'function', 'timerPort is required')
  requireIt(clock && typeof clock.now === 'function', 'clock is required')
  requireIt(registry, 'templates registry is required')
  // 本期没有获准任何真实模型：不是自报 synthetic 的端口连挂都挂不上。
  requireIt(!modelPort || modelPort.synthetic === true, 'only synthetic model ports are allowed')

  let state = createScheduler({ policy, mode, now: clock.now().monotonic_ms })
  let processing = false
  let timerId = null
  let lastAction = null
  let lastManualRefusal = null
  const queue = []
  const diagnostics = []
  const advice = { pending: null, ready: null, triedKey: null }
  // 本会话已收下的行为确认：action_id → 内容指纹。界面没收到答复而重试时据此幂等处理。
  const acceptedReports = new Map()
  const stats = {
    advice_calls: 0, advice_accepted: 0, advice_rejected: 0, advice_timeouts: 0, advice_errors: 0, advice_late: 0, advice_cancelled: 0,
  }

  function record(entry) {
    diagnostics.push({ at_ms: clock.now().monotonic_ms, ...entry })
    if (diagnostics.length > MAX_DIAGNOSTICS) diagnostics.splice(0, diagnostics.length - MAX_DIAGNOSTICS)
  }

  function safeRead(port) {
    if (!port) return null
    try { return port.readSnapshot() } catch (error) { record({ code: 'PORT_READ_ERROR', message: String(error && error.message) }); return null }
  }

  function effectivePreferences() {
    let records = []
    if (preferencesPort) {
      try { records = preferencesPort.get() || [] } catch { records = [] }
    }
    return resolvePreferences(policy, records)
  }

  function findCandidate(health, candidateId) {
    if (!isPlainObject(health) || !Array.isArray(health.candidates)) return null
    return health.candidates.find((candidate) => candidate && candidate.id === candidateId) || null
  }

  function upstreamOpen(health, offer) {
    if (!offer || !isPlainObject(health) || !isPlainObject(health.open_interventions)) return true
    return OPEN_UPSTREAM_STATUSES.includes(health.open_interventions[offer.intervention_id])
  }

  function drain() {
    if (processing) return
    processing = true
    try {
      while (queue.length) {
        const input = queue.shift()
        try {
          step(input)
        } catch (error) {
          record({ code: 'CONTROLLER_ERROR', message: String(error && error.message) })
        }
      }
    } finally {
      processing = false
      arm()
    }
  }

  function enqueue(input) {
    queue.push(input)
    drain()
  }

  function step(input) {
    if (input.type === TICK) return reconcileTick()
    if (input.type === FIRE) return onTimer()
    if (input.type === USER) return runUserAction(input.action)
    return dispatch(input)
  }

  function dispatch(event) {
    const result = reduceScheduler(state, event, { registry })
    if (result.next === state) {
      for (const entry of result.diagnostics) record(entry)
      return result
    }
    state = result.next
    runEffects(result.effects)
    for (const entry of result.diagnostics) record(entry)
    return result
  }

  function nowEvent(event) {
    return { ...event, now: event.now === undefined ? clock.now().monotonic_ms : event.now }
  }

  function submitReceipt(effect) {
    let result = null
    try {
      result = healthPort.submit(effect.event.kind, effect.event.payload, { source: effect.event.source, quality: effect.event.quality })
    } catch (error) {
      record({ code: 'SUBMIT_ERROR', receipt: effect.event.kind, message: String(error && error.message) })
    }
    queue.push({
      type: 'SUBMIT_RESULT',
      kind: effect.event.kind,
      intervention_id: effect.intervention_id,
      accepted: !!(result && result.accepted === true),
      idempotent: !!(result && result.idempotent),
      code: firstCode(result),
      now: clock.now().monotonic_ms,
    })
  }

  // 呈现层在真正显示之前调用的闸门：此刻仍然允许展示吗。
  function gateCheck(token) {
    const offer = state.offer
    if (state.stopped || !offer || offer.reservation_token !== token || offer.status !== 'RESERVED') {
      return { ok: false, reason: 'STALE_RESERVATION' }
    }
    const now = clock.now().monotonic_ms
    const health = safeRead(healthPort)
    const context = contextPort ? safeRead(contextPort) : null
    const gate = evaluateContextGate({
      health, context, mode, policy, preferences: effectivePreferences(), stopped: state.stopped, autoBlocked: state.budget.auto_blocked, now,
    })
    if (gate.hard.length) return { ok: false, reason: gate.hard[0] }
    if (offer.kind === 'automatic' && gate.display.length) return { ok: false, reason: gate.display[0] }
    if (gate.channel !== offer.channel) return { ok: false, reason: 'CHANNEL_CHANGED' }
    // 从预留到真正显示之间，候选可能已被上游撤回：显示前再核一遍。
    for (const id of offer.candidate_ids) {
      const verdict = evaluateCandidate(findCandidate(health, id), {
        gate, mode, policy, ledger: state.ledger, now, manual: offer.kind !== 'automatic',
      })
      if (!verdict.admitted) return { ok: false, reason: verdict.reasons[0] }
    }
    return { ok: true, reason: null }
  }

  function manualGateCheck(token) {
    const manual = state.manual
    if (state.stopped || !manual || manual.token !== token) return { ok: false, reason: 'STALE_RESERVATION' }
    const gate = evaluateContextGate({
      health: safeRead(healthPort), context: contextPort ? safeRead(contextPort) : null, mode, policy, stopped: state.stopped, now: clock.now().monotonic_ms,
    })
    return gate.hard.length ? { ok: false, reason: gate.hard[0] } : { ok: true, reason: null }
  }

  function runEffects(effects) {
    for (const effect of effects) {
      if (effect.type === 'reserve') {
        const view = buildCompanionView(state, registry)
        if (view.state !== 'OFFER' || view.reservation_token !== effect.offer.reservation_token) {
          presenter.hide(effect.offer.reservation_token, 'SUPERSEDED')
          continue
        }
        try {
          presenter.reserveAndShow(view, effect.offer.reservation_token, gateCheck)
        } catch (error) {
          record({ code: 'PRESENTER_ERROR', message: String(error && error.message) })
          // 呈现失败：按「没有显示」收尾，不产生 OFFERED。
          queue.push({ type: 'ACK', token: effect.offer.reservation_token, shown: false, reason: 'PRESENTER_ERROR', now: clock.now().monotonic_ms })
        }
      } else if (effect.type === 'hide') {
        try { presenter.hide(effect.token, effect.reason) } catch (error) { record({ code: 'PRESENTER_ERROR', message: String(error && error.message) }) }
      } else if (effect.type === 'submit') {
        submitReceipt(effect)
      } else if (effect.type === 'manual_show') {
        const view = buildCompanionView(state, registry)
        if (view.state !== 'MANUAL' || view.reservation_token !== effect.token) continue
        try {
          presenter.reserveAndShow(view, effect.token, manualGateCheck)
        } catch (error) {
          record({ code: 'PRESENTER_ERROR', message: String(error && error.message) })
          dispatch(nowEvent({ type: 'MANUAL_CLOSE' }))
        }
      } else if (effect.type === 'manual_refused') {
        lastManualRefusal = effect
      }
    }
  }

  // 计时期间上下文必须连续：采样缺口、会话切换、时钟回拨都会让计时不可信。
  function timerContextValid(context) {
    const timer = state.timer
    if (!timer || !context) return true
    if (context.clock_valid === false) return false
    if (timer.context_session_id !== null && context.session_id !== timer.context_session_id) return false
    if (Number.isSafeInteger(timer.gap_count) && context.gap_count !== timer.gap_count) return false
    return true
  }

  // 活动中的介入此刻是否已经站不住。返回原因码，或 null。
  function invalidationReason(health, context, preferences, now) {
    const offer = state.offer
    const gate = evaluateContextGate({ health, context, mode, policy, preferences, autoBlocked: false, now })
    if (gate.hard.length) return gate.hard[0]
    if (!offer) return null
    if (isPlainObject(health) && isPlainObject(health.open_interventions)
      && health.open_interventions[offer.intervention_id] !== undefined
      && !OPEN_UPSTREAM_STATUSES.includes(health.open_interventions[offer.intervention_id])) {
      return 'UPSTREAM_CLOSED'
    }
    if (offer.kind === 'automatic') {
      if (gate.display.length) return gate.display[0]
      if (gate.channel !== offer.channel) return gate.channel_reasons[0] || 'CHANNEL_CHANGED'
    }
    if (offer.status === 'RESERVED') {
      for (const id of offer.candidate_ids) {
        const verdict = evaluateCandidate(findCandidate(health, id), { gate, mode, policy, ledger: state.ledger, now, manual: offer.kind !== 'automatic' })
        if (!verdict.admitted) return verdict.reasons[0] || 'CANDIDATE_WITHDRAWN'
      }
    }
    if (!timerContextValid(context)) return 'TIMER_CONTEXT_CHANGED'
    return null
  }

  // —— 模型建议（可选）——

  function settleAdvice(pending, raw, how, notify) {
    if (!advice.pending || advice.pending !== pending) {
      // 已经超时或取消：迟到的回复一律忽略，不产生第二次调用。
      stats.advice_late += 1
      return
    }
    advice.pending = null
    if (how === 'RESOLVED') {
      const checked = validateAdviceResponse(raw, { request: pending.request })
      if (checked.ok) {
        advice.ready = { ...checked.advice, bundle_key: pending.bundle_key }
        stats.advice_accepted += 1
      } else {
        stats.advice_rejected += 1
        record({ code: 'ADVICE_REJECTED', reason: checked.error.code })
      }
    } else if (how === 'TIMEOUT') {
      stats.advice_timeouts += 1
      record({ code: 'ADVICE_TIMEOUT' })
    } else {
      stats.advice_errors += 1
      record({ code: 'ADVICE_ERROR' })
    }
    if (notify) enqueue({ type: TICK })
  }

  function maybeRequestAdvice(health, context, preferences, now) {
    // 真实模型尚未获准；合成端口也只用于隔离测试，不能给真实用户的自动建议出主意。
    if (mode === 'release' || !modelPort || policy.defaults.model_enabled !== true || advice.pending) return
    const verdict = budgetVerdict(state.budget, { now, policy, autoBlocked: state.budget.auto_blocked })
    if (!verdict.allowed) return
    // 先用确定性方案看一眼有没有值得发的；没有就不打扰模型。
    const dry = planProposal({
      health, context, mode, policy, ledger: state.ledger, firstSeen: state.first_seen, now, preferences, autoBlocked: state.budget.auto_blocked,
    })
    if (!dry.proposal) return
    // 同一束候选只问一次（max_model_retries 为 0）：出错、超时、作废之后都直接走确定性方案。
    const key = bundleKey(dry.proposal.candidate_ids)
    if (advice.triedKey === key) return
    advice.triedKey = key
    const request = buildAdviceRequest({
      bundle: dry.proposal,
      context,
      registry,
      requestId: idFactory.nextId(),
      snapshotRevision: `${health.revision}:${context ? context.revision : 'none'}`,
    })
    const pending = { request, deadline_ms: now + policy.defaults.model_timeout_ms, bundle_key: key }
    advice.pending = pending
    advice.ready = null
    stats.advice_calls += 1
    Promise.resolve().then(() => {
      // 请求还没真正发出就已作废（撤权、换段、停止）：不调用模型。
      if (advice.pending !== pending) {
        stats.advice_cancelled += 1
        return null
      }
      return Promise.resolve(modelPort.advise(request)).then(
        (raw) => settleAdvice(pending, raw, 'RESOLVED', true),
        () => settleAdvice(pending, null, 'ERROR', true),
      )
    })
  }

  // —— 对账 ——

  function reconcileTick() {
    const now = clock.now().monotonic_ms
    const health = safeRead(healthPort)
    const context = contextPort ? safeRead(contextPort) : null
    const preferences = effectivePreferences()
    const sessionId = isPlainObject(health) && health.session_active === true && typeof health.session_id === 'string' ? health.session_id : null
    if (sessionId !== state.session_id) {
      advice.pending = null
      advice.ready = null
      advice.triedKey = null
      dispatch(nowEvent({ type: 'SESSION_CHANGE', session_id: sessionId, now }))
    }
    if (state.offer || state.manual) {
      const reason = invalidationReason(health, context, preferences, now)
      if (reason) {
        // 介入失效：未决的模型建议一并作废，迟到的回复只会被记一笔。
        advice.pending = null
        advice.ready = null
        dispatch(nowEvent({ type: 'INVALIDATE', reason, upstream_open: upstreamOpen(health, state.offer), now }))
      }
    }
    if (state.stopped || state.offer || state.manual) return
    // 硬门闩关着（暂停、撤权、锁屏……）：未决的建议一并作废，也不发起新的请求。对账照常进行，诊断才留得下来。
    const gate = evaluateContextGate({ health, context, mode, policy, preferences, autoBlocked: state.budget.auto_blocked, now })
    if (gate.hard.length) {
      advice.pending = null
      advice.ready = null
    } else if (!advice.pending && !advice.ready) {
      // 已经有可用的建议时就直接采纳，不再发起新的请求（否则每拍都会再问一次模型）。
      maybeRequestAdvice(health, context, preferences, now)
    }
    if (advice.pending) {
      if (now >= advice.pending.deadline_ms) settleAdvice(advice.pending, null, 'TIMEOUT', false)
      else return // 等建议或超时；最迟 model_timeout_ms 后走确定性方案
    }
    dispatch(nowEvent({ type: 'RECONCILE', health, context, preferences, advice: advice.ready, now }))
    advice.ready = null
    // 新的一束已经发出：下一束候选可以再问一次。
    if (state.offer) advice.triedKey = null
  }

  // —— 计时 ——

  function nextDeadline() {
    if (state.stopped) return null
    const list = []
    if (state.offer) {
      if (state.offer.status === 'RESERVED') {
        if (state.ack_deadline_ms !== null) list.push(state.ack_deadline_ms)
      } else if (state.timer) {
        list.push(state.timer.ends_at_ms)
      } else if (state.ttl_deadline_ms !== null) {
        list.push(state.ttl_deadline_ms)
      }
    } else if (!state.manual) {
      if (advice.pending) {
        list.push(advice.pending.deadline_ms)
      } else {
        const wake = nextBudgetWake(state.budget, policy)
        if (wake !== null) list.push(wake)
        for (const entry of Object.values(state.ledger)) {
          if (!entry.closed && !entry.retries_exhausted && Number.isSafeInteger(entry.snooze_not_before_ms)) list.push(entry.snooze_not_before_ms)
        }
      }
    }
    const now = clock.now().monotonic_ms
    const future = list.filter((at) => Number.isSafeInteger(at) && at > now)
    return future.length ? Math.min(...future) : null
  }

  function arm() {
    if (timerId !== null) {
      timerPort.clearTimeout(timerId)
      timerId = null
    }
    const deadline = nextDeadline()
    if (deadline === null) return
    timerId = timerPort.setTimeout(() => {
      timerId = null
      enqueue({ type: FIRE })
    }, Math.max(0, deadline - clock.now().monotonic_ms))
  }

  function onTimer() {
    timerId = null
    const now = clock.now().monotonic_ms
    if (state.stopped) return
    const offer = state.offer
    if (offer && offer.status === 'RESERVED' && state.ack_deadline_ms !== null && now >= state.ack_deadline_ms) {
      dispatch({ type: 'ACK_TIMEOUT', now })
      return
    }
    if (state.timer && now >= state.timer.ends_at_ms) {
      const context = contextPort ? safeRead(contextPort) : null
      const late = now - state.timer.ends_at_ms
      const valid = late <= TIMER_LATENESS_TOLERANCE_MS && timerContextValid(context) && clock.now().clock_rollback !== true
      dispatch({
        type: 'TIMER_ELAPSED', valid, reason: 'TIMER_INVALIDATED',
        upstream_open: upstreamOpen(safeRead(healthPort), state.offer), now,
      })
      return
    }
    if (offer && state.ttl_deadline_ms !== null && now >= state.ttl_deadline_ms) {
      dispatch({ type: 'TTL_ELAPSED', now })
      return
    }
    reconcileTick()
  }

  // —— 用户操作 ——

  function done(result) {
    lastAction = result
    return result
  }

  function validateActionReport(action, offer) {
    if (!isPlainObject(action)) return { ok: false, error: { code: 'REPORT_NOT_OBJECT' } }
    if (!contract.ACTION_KINDS.includes(action.action_kind)) return { ok: false, error: { code: 'UNKNOWN_ACTION_KIND' } }
    // 只收被提议行动的确认表（含表里列出的替代行动）；表外的行为数据不收。
    const sheet = offer ? reportSheetFor(offer.primary_action) : null
    if (!sheet || ![sheet.action_kind, ...sheet.alternatives].includes(action.action_kind)) {
      return { ok: false, error: { code: 'ACTION_NOT_OFFERED' } }
    }
    const attributes = action.attributes === undefined ? {} : action.attributes
    if (!isPlainObject(attributes)) return { ok: false, error: { code: 'BAD_ATTRIBUTES' } }
    const out = {}
    for (const [key, value] of Object.entries(attributes)) {
      if (!sheet.attributes.includes(key)) return { ok: false, error: { code: 'ATTRIBUTE_NOT_ACCEPTED', detail: key } }
      const type = contract.ACTION_ATTRIBUTES[key]
      if (value === null) { out[key] = null; continue }
      if (type === 'boolean' && typeof value === 'boolean') { out[key] = value; continue }
      if (type === 'non_negative_int' && Number.isSafeInteger(value) && value >= 0) { out[key] = value; continue }
      if (type === 'non_negative_finite' && typeof value === 'number' && Number.isFinite(value) && value >= 0) { out[key] = value; continue }
      if (type === 'enumerated' && contract.INTAKE_BASES.includes(value)) { out[key] = value; continue }
      return { ok: false, error: { code: 'BAD_ATTRIBUTE_VALUE', detail: key } }
    }
    const actionId = action.action_id === undefined ? `act-${idFactory.nextId()}` : action.action_id
    if (typeof actionId !== 'string' || !actionId || actionId.length > 200) return { ok: false, error: { code: 'BAD_ACTION_ID' } }
    const payload = { action_id: actionId, action_kind: action.action_kind, attributes: out }
    // 确认表只为当前这条介入而开：回执关联到它。调用方给了别的 intervention_id 一律拒绝。
    if (action.intervention_id !== undefined && action.intervention_id !== offer.intervention_id) {
      return { ok: false, error: { code: 'UNKNOWN_INTERVENTION' } }
    }
    payload.intervention_id = offer.intervention_id
    return { ok: true, payload }
  }

  function runReport(action, now) {
    if (state.stopped) return done({ ok: false, error: { code: 'STOPPED' } })
    // 同一 action_id 的重试：内容相同即幂等，不重复提交；内容不同视为冲突。
    if (isPlainObject(action) && acceptedReports.has(action.action_id)) {
      const fingerprint = JSON.stringify([action.action_kind, action.attributes === undefined ? {} : action.attributes])
      if (fingerprint !== acceptedReports.get(action.action_id)) return done({ ok: false, error: { code: 'ACTION_ID_CONFLICT' } })
      return done({ ok: true, accepted: false, idempotent: true, action_id: action.action_id })
    }
    const context = contextPort ? safeRead(contextPort) : null
    // 暂停期间不收集；也不为了发回执重开已经结束的会话。
    if (context && context.modes && context.modes.pause === true) return done({ ok: false, error: { code: 'COLLECTION_PAUSED' } })
    const health = safeRead(healthPort)
    if (!health || health.session_active !== true) return done({ ok: false, error: { code: 'SESSION_NOT_ACTIVE' } })
    const offer = state.offer && REPORTABLE.includes(state.offer.status) ? state.offer : null
    const checked = validateActionReport(action, offer)
    if (!checked.ok) return done({ ok: false, error: checked.error })
    let result = null
    try {
      result = healthPort.submit('ACTION_REPORTED', checked.payload, { source: 'user_self_report', quality: 'self_reported' })
    } catch (error) {
      record({ code: 'SUBMIT_ERROR', receipt: 'ACTION_REPORTED', message: String(error && error.message) })
    }
    const accepted = !!(result && result.accepted === true)
    const idempotent = !!(result && result.idempotent)
    if (!accepted && !idempotent) {
      // 上游没有收下：不显示为「已记录」。
      record({ code: 'REPORT_NOT_SAVED', upstream: firstCode(result) })
      return done({ ok: false, error: { code: 'REPORT_NOT_SAVED' } })
    }
    acceptedReports.set(checked.payload.action_id, JSON.stringify([checked.payload.action_kind, checked.payload.attributes]))
    if (acceptedReports.size > 100) acceptedReports.delete(acceptedReports.keys().next().value)
    if (checked.payload.intervention_id && state.offer && state.offer.intervention_id === checked.payload.intervention_id) {
      dispatch({ type: 'USER_REPORT_ACCEPTED', intervention_id: checked.payload.intervention_id, now })
    }
    return done({ ok: true, accepted, idempotent, action_id: checked.payload.action_id })
  }

  // 给反馈建议补上具体数值：当前值 → 建议值，落在规则自己的产品范围内。
  function decorateSuggestion(suggestion) {
    const registry_ = healthPort.registry
    const rule = registry_ && registry_.rules && registry_.rules.get ? registry_.rules.get(suggestion.rule_id) : null
    const parameter = rule && rule.parameterByName ? rule.parameterByName.interval : null
    if (!parameter || !Number.isFinite(parameter.value)) return { ...suggestion, parameter: 'interval', from_value: null, to_value: null, unit: null }
    const health = safeRead(healthPort)
    const candidate = isPlainObject(health) && Array.isArray(health.candidates)
      ? health.candidates.find((item) => item && item.rule_id === suggestion.rule_id) : null
    const entry = candidate && candidate.parameters ? candidate.parameters.interval : null
    const current = entry && Number.isFinite(entry.value) ? entry.value : parameter.value
    const bounds = Array.isArray(parameter.product_bounds) ? parameter.product_bounds : null
    const proposed = current + Math.max(1, Math.round(current / 2))
    const to = bounds ? Math.min(bounds[1], proposed) : proposed
    return { ...suggestion, parameter: 'interval', from_value: current, to_value: to, unit: parameter.unit }
  }

  // 规则参数只能由用户显式修改，且只对已经开着的规则生效：这里不启用任何规则。
  function applyRuleOverride(ruleId, name, value) {
    const registry_ = healthPort.registry
    const rule = registry_ && registry_.rules && registry_.rules.get ? registry_.rules.get(ruleId) : null
    if (!rule) return { ok: false, error: { code: 'RULE_UNKNOWN' } }
    const health = safeRead(healthPort)
    if (!isPlainObject(health) || !Array.isArray(health.enabled_rules) || !health.enabled_rules.includes(ruleId)) {
      return { ok: false, error: { code: 'RULE_NOT_ENABLED' } }
    }
    const checked = checkOverride(rule, name, value, [])
    if (checked === null) return { ok: false, error: { code: 'OVERRIDE_OUT_OF_BOUNDS' } }
    let result = null
    try {
      result = healthPort.submit('SETTINGS_CHANGED', { rules: { [ruleId]: { overrides: { [name]: checked } } } }, { source: 'user_control', quality: 'self_reported' })
    } catch (error) {
      record({ code: 'SUBMIT_ERROR', receipt: 'SETTINGS_CHANGED', message: String(error && error.message) })
    }
    if (!result || result.accepted !== true) return { ok: false, error: { code: 'SETTINGS_REJECTED', upstream: firstCode(result) } }
    return { ok: true, rule_id: ruleId, parameter: name, value: checked }
  }

  function runOfferAction(action, now) {
    const offer = state.offer
    if (!offer) return done({ ok: false, error: { code: 'NO_ACTIVE_OFFER' } })
    if (action.token !== undefined && action.token !== offer.reservation_token) return done({ ok: false, error: { code: 'STALE_CALLBACK' } })
    // 应用回调之前先核一遍此刻的权限与上下文。
    const health = safeRead(healthPort)
    const context = contextPort ? safeRead(contextPort) : null
    const reason = invalidationReason(health, context, effectivePreferences(), now)
    if (reason) {
      advice.pending = null
      advice.ready = null
      dispatch({ type: 'INVALIDATE', reason, upstream_open: upstreamOpen(health, state.offer), now })
      return done({ ok: false, error: { code: 'INVALIDATED', reason } })
    }
    const event = { type: OFFER_ACTIONS[action.type], now, token: offer.reservation_token, generation: offer.generation }
    // 推迟时长：用户这次给的 > 用户的显式设置 / 已确认偏好 > 策略默认
    if (action.type === 'snooze') event.duration_ms = action.duration_ms !== undefined ? action.duration_ms : effectivePreferences().snooze_ms
    if (action.type === 'skip' || action.type === 'dismiss') event.scope = action.scope
    if (action.type === 'start_timer') {
      event.duration_ms = action.duration_ms
      event.timer_id = action.timer_id || idFactory.nextId()
      event.context_session_id = context ? context.session_id : null
      event.gap_count = context ? context.gap_count : null
    }
    const before = state
    const result = dispatch(event)
    if (state === before) {
      const code = result.diagnostics[0] ? result.diagnostics[0].code : 'NOT_APPLIED'
      return done({ ok: false, error: { code, from: state.offer ? state.offer.status : null } })
    }
    return done({ ok: true, status: state.offer ? state.offer.status : state.status })
  }

  function runUserAction(action) {
    const now = clock.now().monotonic_ms
    lastAction = null
    if (!isPlainObject(action) || typeof action.type !== 'string') return done({ ok: false, error: { code: 'BAD_ACTION' } })
    if (OFFER_ACTIONS[action.type]) return runOfferAction(action, now)

    switch (action.type) {
      case 'why': {
        // 医学数字与来源只经 Health 的 explain；这里不添加任何事实。
        const offer = state.offer
        const candidateId = action.candidate_id || (offer ? offer.primary_candidate_id : null)
        if (!candidateId) return done({ ok: false, error: { code: 'NOTHING_TO_EXPLAIN' } })
        let explanation = null
        try { explanation = healthPort.explain(candidateId) } catch (error) { record({ code: 'EXPLAIN_ERROR', message: String(error && error.message) }) }
        return done(explanation ? { ok: true, explanation } : { ok: false, error: { code: 'EXPLAIN_UNAVAILABLE' } })
      }
      case 'manual_open': {
        if (state.stopped) return done({ ok: false, error: { code: 'STOPPED' } })
        lastManualRefusal = null
        dispatch({ type: 'MANUAL_OPEN', health: safeRead(healthPort), context: contextPort ? safeRead(contextPort) : null, preferences: effectivePreferences(), now })
        if (state.offer && state.offer.kind === 'manual') return done({ ok: true, reserved: true, status: state.offer.status })
        if (state.manual) return done({ ok: true, reserved: false, generic: true })
        const refusal = lastManualRefusal ? lastManualRefusal.reasons : ['MANUAL_REFUSED']
        return done({ ok: false, error: { code: 'MANUAL_REFUSED', reasons: refusal } })
      }
      case 'manual_close':
        dispatch({ type: 'MANUAL_CLOSE', now })
        return done({ ok: true })
      case 'report':
        return runReport(action, now)
      case 'feedback':
        // 只有明确的「太打扰了」才算反馈；跳过、关闭从不走到这里。
        if (action.kind !== 'too_disruptive') return done({ ok: false, error: { code: 'UNKNOWN_FEEDBACK' } })
        dispatch({ type: 'TOO_DISRUPTIVE', rule_id: action.rule_id, now })
        return done({ ok: true, suggestion_pending: !!state.feedback.suggestion })
      case 'open_settings': {
        // 建议只在用户自己打开设置时出现，每会话最多一次。
        const suggestion = state.feedback.suggestion
        if (!suggestion) return done({ ok: true, suggestion: null })
        const first = state.feedback.suggestions_shown === 0
        if (first) dispatch({ type: 'SUGGESTION_SHOWN', now })
        return done({ ok: true, suggestion: decorateSuggestion(suggestion) })
      }
      case 'preference_review': {
        if (!preferencesPort) return done({ ok: false, error: { code: 'PREFERENCES_UNAVAILABLE' } })
        const suggestion = state.feedback.suggestion
        if (!suggestion || suggestion.id !== action.id) return done({ ok: false, error: { code: 'SUGGESTION_NOT_FOUND' } })
        if (action.accept !== true) {
          preferencesPort.reviewAndSave(action.id, false)
          dispatch({ type: 'SUGGESTION_RESOLVED', now })
          return done({ ok: true, accepted: false })
        }
        const decorated = decorateSuggestion(suggestion)
        if (decorated.to_value === null) return done({ ok: false, error: { code: 'SUGGESTION_NOT_APPLICABLE' } })
        // 用户确认之后才写入偏好，并作为一次显式的设置变更送上游。
        preferencesPort.propose({ id: suggestion.id, key: 'rule_interval', rule_id: suggestion.rule_id, value: decorated.to_value, source: 'suggestion', status: 'proposed', created_at_ms: now })
        preferencesPort.reviewAndSave(action.id, true)
        const applied = applyRuleOverride(suggestion.rule_id, 'interval', decorated.to_value)
        dispatch({ type: 'SUGGESTION_RESOLVED', now })
        return done({ ok: applied.ok, accepted: true, applied: applied.ok, error: applied.error })
      }
      case 'preference_set': {
        // 用户显式的交互偏好。
        if (!preferencesPort) return done({ ok: false, error: { code: 'PREFERENCES_UNAVAILABLE' } })
        const checked = validatePreferenceRecord(action.record, { policy, ruleIds: healthPort.registry ? [...healthPort.registry.rules.keys()] : null })
        if (!checked.ok) return done({ ok: false, error: checked.error })
        if (!INTERACTION_KEYS.includes(checked.record.key)) return done({ ok: false, error: { code: 'USE_APPLY_SETTING' } })
        preferencesPort.set(checked.record)
        return done({ ok: true, record: checked.record })
      }
      case 'apply_setting':
        return done(applyRuleOverride(action.rule_id, action.parameter, action.value))
      case 'preference_clear': {
        const scope = action.scope === 'history' || action.scope === 'all' ? action.scope : 'derived'
        if (preferencesPort) preferencesPort.clear(scope)
        dispatch({ type: 'HISTORY_CLEAR', scope, now })
        if (scope === 'derived') return done({ ok: true, scope })
        // 删除历史 / 全部删除：由同一条控制路径送上游，全部删除会让上游进入暂停。
        let result = null
        try { result = healthPort.submit('HISTORY_DELETED', { scope }, { source: 'user_control', quality: 'self_reported' }) } catch (error) { result = null }
        if (!result || result.accepted !== true) return done({ ok: false, error: { code: 'HISTORY_DELETE_REJECTED', upstream: firstCode(result) } })
        return done({ ok: true, scope })
      }
      case 'preference_export': {
        // 偏好持久化是单独的授权，默认关闭：没有授权就不导出任何东西。
        if (!preferencesPort || policy.defaults.preference_persistence_opt_in !== true) {
          return done({ ok: false, error: { code: 'PERSISTENCE_NOT_AUTHORIZED' } })
        }
        const exported = preferencesPort.export()
        return done(exported === null ? { ok: false, error: { code: 'PERSISTENCE_NOT_AUTHORIZED' } } : { ok: true, records: exported })
      }
      case 'resync':
        dispatch({ type: 'RESYNC', now })
        queue.push({ type: TICK })
        return done({ ok: true, auto_blocked: state.budget.auto_blocked })
      default:
        return done({ ok: false, error: { code: 'UNKNOWN_ACTION' } })
    }
  }

  function presenterAck(ack) {
    if (!isPlainObject(ack)) return
    enqueue({
      type: 'ACK',
      token: ack.token,
      session_id: ack.session_id,
      intervention_id: ack.intervention_id,
      channel: ack.channel,
      shown: ack.shown === true,
      monotonic_ms: Number.isSafeInteger(ack.monotonic_ms) ? ack.monotonic_ms : undefined,
      reason: ack.reason,
      now: clock.now().monotonic_ms,
    })
  }

  function stop(reason) {
    // 先关门，再收尾：之后到达的任何回调都会被状态机丢弃。
    dispatch({ type: 'STOP', reason, upstream_open: upstreamOpen(safeRead(healthPort), state.offer), now: clock.now().monotonic_ms })
    advice.pending = null
    advice.ready = null
    advice.triedKey = null
    if (!processing) drain()
    queue.length = 0
    if (timerId !== null) {
      timerPort.clearTimeout(timerId)
      timerId = null
    }
    return { stopped: state.stopped, reason: state.stop_reason }
  }

  if (typeof presenter.bind === 'function') presenter.bind(presenterAck)

  return {
    mode,
    policy,
    // 宿主在快照变化、恢复、设置变更后调用；内部会合并多余的调用。
    reconcile() { enqueue({ type: TICK }) },
    // 呈现层的可见确认回调。宿主也可以在构造后用 presenter.bind 接上。
    presenterAck,
    handleUserAction(action) {
      enqueue({ type: USER, action })
      // 邮箱是同步排干的：非重入调用走到这里时已经处理完。呈现层若在排干途中就回了确认，
      // 介入此刻的状态要比结果里记下的更靠后——以当前状态为准。
      if (lastAction && lastAction.reserved === true && state.offer) lastAction = { ...lastAction, status: state.offer.status }
      return lastAction || { ok: false, error: { code: 'NOT_PROCESSED' }, queued: true }
    },
    stop,
    resync() { return this.handleUserAction({ type: 'resync' }) },
    explain(candidateId) {
      const offer = state.offer
      const id = candidateId || (offer ? offer.primary_candidate_id : null)
      return id ? healthPort.explain(id) : null
    },
    view() { return buildCompanionView(state, registry) },
    getState() { return state },
    diagnostics() { return diagnostics.slice() },
    stats() { return { ...stats, advice_in_flight: advice.pending ? 1 : 0 } },
  }
}

module.exports = { createCompanionController, TIMER_LATENESS_TOLERANCE_MS }
