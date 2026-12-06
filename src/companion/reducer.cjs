'use strict'
/**
 * 调度状态机（纯 reducer）。
 *
 * 生命周期：IDLE -> RESERVED -> VISIBLE -> ACCEPTED -> TIMER_RUNNING -> TIMER_FINISHED -> CLOSED
 * 其余终态：SNOOZED / SKIPPED / DISMISSED / EXPIRED / CANCELLED / CONFIRMED
 *
 * 不变量：
 * - reduce 不修改传入的 state（每次先 structuredClone）；不读时钟、不做 I/O；时间由事件自带。
 * - 预留（RESERVED）不发任何上游回执。只有通过校验的可见确认才生成 OFFERED。
 * - OFFERED 被下游回绝：撤回展示，并挡住自动展示直到显式 resync。
 * - 任何失效（停止、暂停、锁屏、撤权、安静 / 专注、会话切换、时钟异常）都使回调与计时失效。
 * - 跳过、关闭、过期、计时结束都不重置暴露预算，也不产生行为完成。
 * - effects 只是意图，由控制器执行：reserve / hide / submit / manual_show / manual_refused。
 */

const { planProposal } = require('./planner.cjs')
const { createBudget, budgetVerdict, noteAutoAck, noteFlowEnd } = require('./budget.cjs')
const { createFeedbackState, reduceFeedback } = require('./feedback.cjs')
const { pickOfferTemplate, secondaryTemplate, timerOptionsFor } = require('./templates.cjs')
const { bundleKey } = require('./merge.cjs')
const { snoozeDuration } = require('./policy.cjs')
const { applyTimingHint } = require('./model-advice.cjs')

const ACTIVE_STATUSES = Object.freeze(['RESERVED', 'VISIBLE', 'ACCEPTED', 'TIMER_RUNNING', 'TIMER_FINISHED'])
const SNOOZE_FROM = Object.freeze(['VISIBLE', 'ACCEPTED', 'TIMER_FINISHED'])
const DISPOSE_FROM = Object.freeze(['VISIBLE', 'ACCEPTED', 'TIMER_RUNNING', 'TIMER_FINISHED'])
const MAX_DIAGNOSTICS = 100
const MAX_LEDGER_ENTRIES = 500

const EVENT_TYPES = Object.freeze([
  'RECONCILE', 'ACK', 'ACK_TIMEOUT', 'SUBMIT_RESULT', 'TTL_ELAPSED',
  'USER_ACCEPT', 'USER_START_TIMER', 'USER_CANCEL_TIMER', 'TIMER_ELAPSED',
  'USER_SNOOZE', 'USER_SKIP', 'USER_DISMISS', 'USER_REPORT_ACCEPTED',
  'INVALIDATE', 'SESSION_CHANGE', 'STOP', 'RESYNC',
  'MANUAL_OPEN', 'MANUAL_CLOSE',
  'TOO_DISRUPTIVE', 'SUGGESTION_SHOWN', 'SUGGESTION_RESOLVED', 'HISTORY_CLEAR',
])

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function createScheduler({ policy, mode, sessionId = null, now = 0 } = {}) {
  if (!isPlainObject(policy)) throw new Error('createScheduler: policy is required')
  return {
    schema_version: 1,
    mode: mode === 'release' ? 'release' : 'prototype',
    policy,
    session_id: sessionId,
    generation: 0,
    seq: 0,
    started_at_ms: now,
    stopped: false,
    stop_reason: null,
    status: 'IDLE',
    offer: null,
    manual: null,
    ack: null,
    last_closed: null,
    // 会话派生的记忆：episode 账本与首见时间。随会话销毁，不持久化。
    ledger: {},
    first_seen: {},
    // 频率预算：同一进程内的账，不随会话清零。
    budget: createBudget(now),
    ack_deadline_ms: null,
    ttl_deadline_ms: null,
    timer: null,
    timer_stopped_early: false,
    feedback: createFeedbackState(),
    diagnostics: [],
    counters: {
      automatic_visible: 0,
      manual_visible: 0,
      offers_expired: 0,
      offers_cancelled: 0,
      timing_hints_ignored: 0,
    },
  }
}

function sessionKey(health) {
  return isPlainObject(health) && health.session_active === true && typeof health.session_id === 'string' && health.session_id
    ? health.session_id
    : null
}

function ledgerEntry(state, candidateId) {
  if (!state.ledger[candidateId]) {
    state.ledger[candidateId] = {
      closed: null,
      shown: 0,
      snooze_retries: 0,
      snooze_not_before_ms: null,
      retries_exhausted: false,
      delivery_failed: false,
    }
  }
  return state.ledger[candidateId]
}

function closeEpisodes(state, offer, disposition) {
  for (const id of offer.candidate_ids) ledgerEntry(state, id).closed = disposition
}

function submit(ctx, kind, payload, offer) {
  ctx.effects.push({
    type: 'submit',
    kind,
    intervention_id: offer.intervention_id,
    session_id: offer.session_id,
    event: { kind, payload, source: offer.source, quality: 'inferred' },
  })
}

function hide(ctx, token, reason) {
  ctx.effects.push({ type: 'hide', token, reason })
}

function noteAutoFlowEnd(state, offer, ctx) {
  if (offer.kind === 'automatic') noteFlowEnd(state.budget, ctx.now, state.policy.defaults.cooldown_ms)
}

function closeOffer(state, status, reason, ctx) {
  const offer = state.offer
  state.last_closed = {
    intervention_id: offer.intervention_id,
    kind: offer.kind,
    status,
    reason,
    at_ms: ctx.now,
    candidate_ids: [...offer.candidate_ids],
  }
  state.offer = null
  state.status = status
  state.timer = null
  state.ack_deadline_ms = null
  state.ttl_deadline_ms = null
}

// 用户回执必须对得上当前介入的令牌；对不上的旧回调一律丢弃。
function requireOffer(state, event, ctx, allowed) {
  const offer = state.offer
  if (!offer) {
    ctx.diagnostics.push({ code: 'NO_ACTIVE_OFFER', action: event.type })
    return null
  }
  if (typeof event.token !== 'string' || event.token !== offer.reservation_token
    || (event.generation !== undefined && event.generation !== offer.generation)) {
    ctx.diagnostics.push({ code: 'STALE_CALLBACK', action: event.type })
    return null
  }
  if (!allowed.includes(offer.status)) {
    ctx.diagnostics.push({ code: 'INVALID_TRANSITION', action: event.type, from: offer.status })
    return null
  }
  return offer
}

function pruneLedger(state) {
  const ids = Object.keys(state.ledger)
  if (ids.length <= MAX_LEDGER_ENTRIES) return
  for (const id of ids) {
    if (Object.keys(state.ledger).length <= MAX_LEDGER_ENTRIES) break
    if (state.ledger[id].closed) delete state.ledger[id]
  }
}

function reserve(state, planned, { kind, channel, now, effects, diagnostics, deps, advice, health, context }) {
  const bundle = planned.proposal
  const policy = state.policy
  if (!deps || !deps.registry) {
    diagnostics.push({ code: 'DEPS_MISSING' })
    return false
  }
  const key = bundleKey(bundle.candidate_ids)
  let templateId = null
  let templateSource = 'DETERMINISTIC'
  // 模型建议只在对得上同一束候选时采用，而且只能在白名单模板里选。
  if (advice && advice.bundle_key === key) {
    if (applyTimingHint(advice.timing_hint).ignored) state.counters.timing_hints_ignored += 1
    templateId = advice.template_id
    templateSource = 'MODEL'
  }
  if (!templateId) templateId = pickOfferTemplate(deps.registry, bundle, { mode: state.mode, taskHint: planned.gate.task_hint })
  // 没有相称的安全文案就宁可不说：不为任何候选现编文案。
  if (!templateId) {
    diagnostics.push({ code: 'NO_TEMPLATE_FOR_BUNDLE', candidate_ids: bundle.candidate_ids })
    return false
  }
  const timerOptions = timerOptionsFor(bundle.primary)
  const allowedActions = ['accept', 'snooze', 'skip', 'why']
  if (timerOptions.length) allowedActions.push('start_timer')
  state.seq += 1
  state.generation += 1
  const interventionId = `iv-${state.session_id || 'nosession'}-${now}-${state.seq}`
  const offer = {
    schema_version: 1,
    intervention_id: interventionId,
    session_id: state.session_id,
    context_session_id: isPlainObject(context) && typeof context.session_id === 'string' ? context.session_id : null,
    generation: state.generation,
    reservation_token: `${interventionId}-${state.generation}`,
    kind,
    channel,
    status: 'RESERVED',
    candidate_ids: Object.freeze([...bundle.candidate_ids]),
    primary_candidate_id: bundle.primary.id,
    primary_action: bundle.primary.proposal_action || null,
    rule_ids: [...bundle.rule_ids],
    occurrence_id: bundle.primary.occurrence_id || null,
    template_id: templateId,
    template_source: templateSource,
    secondary_template_id: secondaryTemplate(deps.registry, bundle),
    reason_codes: [...bundle.reason_codes],
    created_monotonic_ms: now,
    health_revision: isPlainObject(health) ? (health.revision === undefined ? null : health.revision) : null,
    context_revision: isPlainObject(context) ? (context.revision === undefined ? null : context.revision) : null,
    // prototype 下上游只接受 synthetic 来源；release 下走 scheduler 来源。
    source: state.mode === 'release' ? 'scheduler' : 'synthetic',
    allowed_actions: Object.freeze(allowedActions),
    timer_options_ms: Object.freeze(timerOptions),
    visible_at_ms: null,
  }
  state.ack = null
  state.offer = offer
  state.status = 'RESERVED'
  state.ack_deadline_ms = now + policy.defaults.presenter_ack_timeout_ms
  state.ttl_deadline_ms = null
  state.timer = null
  effects.push({ type: 'reserve', offer: { ...offer }, channel })
  return true
}

// 会话切换：作废一切回调、预留与计时，销毁会话派生的记忆。频率预算保留。
function applySessionChange(state, sessionId, ctx) {
  state.generation += 1
  if (state.manual) {
    hide(ctx, state.manual.token, 'SESSION_CHANGE')
    state.manual = null
  }
  if (state.offer) {
    // 旧会话已经结束：它的任何回执都不能再发。
    hide(ctx, state.offer.reservation_token, 'SESSION_CHANGE')
    closeOffer(state, 'CANCELLED', 'SESSION_CHANGE', ctx)
  }
  state.timer = null
  state.ack = null
  state.ack_deadline_ms = null
  state.ttl_deadline_ms = null
  state.ledger = {}
  state.first_seen = {}
  state.session_id = sessionId
  if (!state.offer && !state.manual) state.status = state.stopped ? state.status : 'IDLE'
  ctx.diagnostics.push({ code: 'SESSION_CHANGE', session_id: sessionId })
}

function dispose(state, event, ctx, kind) {
  const offer = requireOffer(state, event, ctx, DISPOSE_FROM)
  if (!offer) return
  const scope = event.scope === 'today' ? 'today' : 'offer'
  submit(ctx, kind, { intervention_id: offer.intervention_id, scope }, offer)
  hide(ctx, offer.reservation_token, kind)
  const interventionId = offer.intervention_id
  closeOffer(state, kind, `USER_${kind}`, ctx)
  closeEpisodes(state, offer, kind.toLowerCase())
  if (kind === 'SKIPPED') {
    state.ack = { template_id: 'SKIP_ACK', status: kind, intervention_id: interventionId, at_ms: ctx.now, resume_at_ms: null }
  }
  noteAutoFlowEnd(state, offer, ctx)
}

const HANDLERS = Object.freeze({
  // 重新规划。只有空闲时才会产生新的预留。
  RECONCILE(state, event, ctx) {
    const policy = state.policy
    const sessionId = sessionKey(event.health)
    if (sessionId !== state.session_id) applySessionChange(state, sessionId, ctx)
    if (state.manual) {
      ctx.diagnostics.push({ code: 'MANUAL_ACTIVE' })
      return
    }
    if (state.offer) {
      ctx.diagnostics.push({ code: 'INTERVENTION_ACTIVE' })
      return
    }
    const verdict = budgetVerdict(state.budget, { now: ctx.now, policy, autoBlocked: state.budget.auto_blocked })
    const planned = planProposal({
      health: event.health,
      context: event.context,
      mode: state.mode,
      policy,
      ledger: state.ledger,
      firstSeen: state.first_seen,
      now: ctx.now,
      preferences: event.preferences,
      autoBlocked: state.budget.auto_blocked,
    })
    state.first_seen = planned.firstSeen || {}
    if (!planned.proposal) {
      for (const code of planned.reason_codes) ctx.diagnostics.push({ code, budget: verdict.reason })
      return
    }
    // 预算不够时保留候选（它继续等），不预留。
    if (!verdict.allowed) {
      ctx.diagnostics.push({ code: verdict.reason, candidate_ids: planned.proposal.candidate_ids })
      return
    }
    reserve(state, planned, {
      kind: 'automatic',
      channel: planned.gate.channel,
      now: ctx.now,
      effects: ctx.effects,
      diagnostics: ctx.diagnostics,
      deps: ctx.deps,
      advice: event.advice,
      health: event.health,
      context: event.context,
    })
  },

  // 呈现层的可见确认。只有对得上当前预留令牌、且 shown 为真的确认才算数。
  ACK(state, event, ctx) {
    const offer = state.offer
    const shownAt = Number.isSafeInteger(event.monotonic_ms) ? event.monotonic_ms : ctx.now
    if (offer && offer.reservation_token === event.token && offer.status !== 'RESERVED') {
      ctx.diagnostics.push({ code: 'DUPLICATE_ACK_IGNORED', intervention_id: offer.intervention_id })
      return
    }
    if (!offer || offer.status !== 'RESERVED' || offer.reservation_token !== event.token) {
      // 同一条介入、令牌却对不上：呈现层的状态已经和调度器错位。两个令牌都撤回，按「没有显示」收尾。
      if (offer && offer.status === 'RESERVED' && event.intervention_id === offer.intervention_id) {
        hide(ctx, event.token, 'ACK_MISMATCH')
        hide(ctx, offer.reservation_token, 'ACK_MISMATCH')
        closeOffer(state, 'CLOSED', 'ACK_MISMATCH', ctx)
        ctx.diagnostics.push({ code: 'ACK_MISMATCH', intervention_id: offer.intervention_id })
        return
      }
      if (event.shown === true) {
        // 迟到的确认说「已经显示出来了」：必须撤回，并记一条有界的投递异常。
        hide(ctx, event.token, 'STALE_ACK')
        ctx.diagnostics.push({ code: 'LATE_ACK_DISPLAYED' })
      } else {
        ctx.diagnostics.push({ code: 'STALE_ACK_IGNORED' })
      }
      return
    }
    if (event.shown !== true) {
      // 呈现层在最后一刻拒绝了：没有显示，就不发 OFFERED，不占预算，不占 episode。
      hide(ctx, offer.reservation_token, event.reason || 'PRESENTER_DECLINED')
      closeOffer(state, 'CLOSED', event.reason || 'PRESENTER_DECLINED', ctx)
      ctx.diagnostics.push({ code: 'PRESENTER_DECLINED', intervention_id: offer.intervention_id, reason: event.reason || null })
      return
    }
    if ((event.session_id !== undefined && event.session_id !== offer.session_id)
      || (event.channel !== undefined && event.channel !== offer.channel)) {
      hide(ctx, offer.reservation_token, 'ACK_MISMATCH')
      closeOffer(state, 'CLOSED', 'ACK_MISMATCH', ctx)
      ctx.diagnostics.push({ code: 'ACK_MISMATCH', intervention_id: offer.intervention_id })
      return
    }
    offer.status = 'VISIBLE'
    offer.visible_at_ms = shownAt
    state.status = 'VISIBLE'
    state.ack_deadline_ms = null
    state.ttl_deadline_ms = ctx.now + state.policy.defaults.offer_ttl_ms
    for (const id of offer.candidate_ids) ledgerEntry(state, id).shown += 1
    if (offer.kind === 'automatic') {
      noteAutoAck(state.budget, shownAt, state.policy.defaults.rolling_window_ms)
      state.counters.automatic_visible += 1
    } else {
      state.counters.manual_visible += 1
    }
    const payload = { intervention_id: offer.intervention_id, candidate_ids: [...offer.candidate_ids] }
    if (offer.occurrence_id) payload.occurrence_id = offer.occurrence_id
    submit(ctx, 'OFFERED', payload, offer)
  },

  ACK_TIMEOUT(state, event, ctx) {
    const offer = state.offer
    if (!offer || offer.status !== 'RESERVED' || !Number.isSafeInteger(state.ack_deadline_ms) || ctx.now < state.ack_deadline_ms) return
    hide(ctx, offer.reservation_token, 'ACK_TIMEOUT')
    // 确认超时：这一拍到底有没有显示出来并不确定。按没有显示收尾，同一 episode 不再自动重试。
    if (offer.kind === 'automatic') {
      for (const id of offer.candidate_ids) ledgerEntry(state, id).delivery_failed = true
    }
    closeOffer(state, 'CLOSED', 'ACK_TIMEOUT', ctx)
    noteAutoFlowEnd(state, offer, ctx)
    ctx.diagnostics.push({ code: 'ACK_TIMEOUT', intervention_id: offer.intervention_id })
  },

  // 上游对一份回执的答复。
  SUBMIT_RESULT(state, event, ctx) {
    if (event.accepted === true || event.idempotent === true) return
    const offer = state.offer && state.offer.intervention_id === event.intervention_id ? state.offer : null
    if (event.kind === 'OFFERED' && offer && offer.status === 'VISIBLE') {
      hide(ctx, offer.reservation_token, 'DOWNSTREAM_REJECTED')
      if (offer.kind === 'automatic') {
        for (const id of offer.candidate_ids) ledgerEntry(state, id).delivery_failed = true
      }
      closeOffer(state, 'CLOSED', 'DOWNSTREAM_REJECTED', ctx)
      noteAutoFlowEnd(state, offer, ctx)
      // 下游不认这次展示：调度器的认识和上游对不上了。挡住自动展示，直到显式 resync。
      state.budget.auto_blocked = true
      ctx.diagnostics.push({ code: 'DOWNSTREAM_REJECTED', receipt: 'OFFERED', upstream: event.code || null })
      return
    }
    if (offer && ACTIVE_STATUSES.includes(offer.status)) {
      // 后续回执被拒：这条介入在上游已不成立。收尾，同样挡住自动展示直到 resync。
      hide(ctx, offer.reservation_token, 'RECEIPT_REJECTED')
      closeOffer(state, 'CLOSED', 'RECEIPT_REJECTED', ctx)
      state.budget.auto_blocked = true
    }
    ctx.diagnostics.push({ code: 'RECEIPT_REJECTED', receipt: event.kind || null, upstream: event.code || null })
  },

  // 可见后长时间无回应。
  TTL_ELAPSED(state, event, ctx) {
    const offer = state.offer
    if (!offer || !Number.isSafeInteger(state.ttl_deadline_ms) || ctx.now < state.ttl_deadline_ms) return
    hide(ctx, offer.reservation_token, 'NO_RESPONSE')
    if (offer.status === 'VISIBLE') {
      submit(ctx, 'EXPIRED', { intervention_id: offer.intervention_id, reason: 'no_response' }, offer)
      closeOffer(state, 'EXPIRED', 'NO_RESPONSE', ctx)
      closeEpisodes(state, offer, 'expired')
      state.counters.offers_expired += 1
    } else {
      // 已接受或计时结束后仍无回应：上游只接受 CANCELLED。无回应是未知，不是未完成。
      submit(ctx, 'CANCELLED', { intervention_id: offer.intervention_id, reason: 'no_response' }, offer)
      closeOffer(state, 'CLOSED', 'NO_RESPONSE', ctx)
      closeEpisodes(state, offer, 'cancelled')
    }
    noteAutoFlowEnd(state, offer, ctx)
  },

  USER_ACCEPT(state, event, ctx) {
    const offer = requireOffer(state, event, ctx, ['VISIBLE'])
    if (!offer) return
    offer.status = 'ACCEPTED'
    state.status = 'ACCEPTED'
    // 接受之后仍给一段响应时间：不开始计时就按无回应收尾。
    state.ttl_deadline_ms = ctx.now + state.policy.defaults.offer_ttl_ms
    submit(ctx, 'ACCEPTED', { intervention_id: offer.intervention_id }, offer)
  },

  USER_START_TIMER(state, event, ctx) {
    const offer = requireOffer(state, event, ctx, ['VISIBLE', 'ACCEPTED'])
    if (!offer) return
    const duration = event.duration_ms
    // 只有来自已批准 / 用户自设参数的时长才能成为计时。
    if (!offer.timer_options_ms.includes(duration)) {
      ctx.diagnostics.push({ code: 'TIMER_DURATION_NOT_APPROVED' })
      return
    }
    const timerId = typeof event.timer_id === 'string' && event.timer_id ? event.timer_id : `timer-${offer.intervention_id}`
    if (offer.status === 'VISIBLE') {
      offer.status = 'ACCEPTED'
      state.status = 'ACCEPTED'
      submit(ctx, 'ACCEPTED', { intervention_id: offer.intervention_id }, offer)
    }
    offer.status = 'TIMER_RUNNING'
    state.status = 'TIMER_RUNNING'
    state.timer = {
      id: timerId,
      duration_ms: duration,
      started_at_ms: ctx.now,
      ends_at_ms: ctx.now + duration,
      context_session_id: typeof event.context_session_id === 'string' ? event.context_session_id : null,
      gap_count: Number.isSafeInteger(event.gap_count) ? event.gap_count : null,
    }
    state.ttl_deadline_ms = null
    submit(ctx, 'TIMER_STARTED', { intervention_id: offer.intervention_id, timer_id: timerId, duration_ms: duration }, offer)
  },

  USER_CANCEL_TIMER(state, event, ctx) {
    const offer = requireOffer(state, event, ctx, ['TIMER_RUNNING'])
    if (!offer || !state.timer) return
    // 提前停止：只说明「计时停了」。不记录任何时长，也不算完成。
    submit(ctx, 'TIMER_FINISHED', { intervention_id: offer.intervention_id, timer_id: state.timer.id }, offer)
    state.timer = null
    state.timer_stopped_early = true
    offer.status = 'TIMER_FINISHED'
    state.status = 'TIMER_FINISHED'
    state.ttl_deadline_ms = ctx.now + state.policy.defaults.offer_ttl_ms
  },

  TIMER_ELAPSED(state, event, ctx) {
    const offer = state.offer
    if (!offer || offer.status !== 'TIMER_RUNNING' || !state.timer) return
    if (event.valid === true && ctx.now < state.timer.ends_at_ms) return
    if (event.valid !== true) {
      // 休眠、时钟回拨、会话切换：计时不算数，绝不按时间跳变判定计时结束。
      const reason = typeof event.reason === 'string' && event.reason ? event.reason : 'TIMER_INVALIDATED'
      hide(ctx, offer.reservation_token, reason)
      if (event.upstream_open !== false) submit(ctx, 'CANCELLED', { intervention_id: offer.intervention_id, reason: 'timer_invalidated' }, offer)
      closeOffer(state, 'CANCELLED', reason, ctx)
      closeEpisodes(state, offer, 'cancelled')
      noteAutoFlowEnd(state, offer, ctx)
      ctx.diagnostics.push({ code: 'TIMER_INVALIDATED', reason })
      return
    }
    // 计时到点。不生成任何行动回执，不算完成。
    submit(ctx, 'TIMER_FINISHED', { intervention_id: offer.intervention_id, timer_id: state.timer.id }, offer)
    state.timer = null
    offer.status = 'TIMER_FINISHED'
    state.status = 'TIMER_FINISHED'
    state.ttl_deadline_ms = ctx.now + state.policy.defaults.offer_ttl_ms
  },

  USER_SNOOZE(state, event, ctx) {
    const offer = requireOffer(state, event, ctx, SNOOZE_FROM)
    if (!offer) return
    const policy = state.policy
    const duration = snoozeDuration(policy, event.duration_ms)
    if (duration === null) {
      ctx.diagnostics.push({ code: 'SNOOZE_OUT_OF_BOUNDS' })
      return
    }
    submit(ctx, 'SNOOZED', { intervention_id: offer.intervention_id, duration_ms: duration }, offer)
    const maxRetries = policy.defaults.max_auto_snooze_retries_per_episode
    for (const id of offer.candidate_ids) {
      const entry = ledgerEntry(state, id)
      entry.snooze_retries += 1
      entry.snooze_not_before_ms = ctx.now + duration
      // 每个 episode 最多一次自动重试；用户再次推迟后不再自动打扰这一集。
      if (entry.snooze_retries > maxRetries) entry.retries_exhausted = true
    }
    const interventionId = offer.intervention_id
    const resumeAt = ctx.now + duration
    hide(ctx, offer.reservation_token, 'SNOOZED')
    closeOffer(state, 'SNOOZED', 'USER_SNOOZE', ctx)
    state.ack = { template_id: 'SNOOZE_ACK', status: 'SNOOZED', intervention_id: interventionId, at_ms: ctx.now, resume_at_ms: resumeAt }
    noteAutoFlowEnd(state, offer, ctx)
  },

  USER_SKIP(state, event, ctx) {
    dispose(state, event, ctx, 'SKIPPED')
  },

  USER_DISMISS(state, event, ctx) {
    dispose(state, event, ctx, 'DISMISSED')
  },

  // 用户明确确认了被提议的行动，上游已接收。
  USER_REPORT_ACCEPTED(state, event, ctx) {
    const offer = state.offer
    if (!offer || offer.intervention_id !== event.intervention_id) return
    hide(ctx, offer.reservation_token, 'CONFIRMED')
    closeOffer(state, 'CONFIRMED', 'USER_REPORT', ctx)
    closeEpisodes(state, offer, 'confirmed')
    noteAutoFlowEnd(state, offer, ctx)
  },

  // 失效：停止、暂停、锁屏、撤权、安静 / 专注、候选被撤回、上游已自行收尾……
  INVALIDATE(state, event, ctx) {
    const reason = typeof event.reason === 'string' && event.reason ? event.reason : 'INVALIDATE'
    if (state.manual) {
      hide(ctx, state.manual.token, reason)
      state.manual = null
      if (!state.offer) state.status = 'IDLE'
    }
    const offer = state.offer
    if (!offer) return
    hide(ctx, offer.reservation_token, reason)
    if (offer.status === 'RESERVED') {
      // 上游还不知道这条介入：不发回执，episode 也不算关闭。
      closeOffer(state, 'CLOSED', reason, ctx)
      return
    }
    // 上游已经自行收尾（暂停、锁屏、撤权都会这样）时不再补发注定被拒的回执。
    if (event.upstream_open !== false) {
      submit(ctx, 'CANCELLED', { intervention_id: offer.intervention_id, reason: state.stopped ? 'STOPPED' : reason }, offer)
    }
    closeOffer(state, 'CANCELLED', reason, ctx)
    closeEpisodes(state, offer, 'cancelled')
    noteAutoFlowEnd(state, offer, ctx)
    state.counters.offers_cancelled += 1
  },

  SESSION_CHANGE(state, event, ctx) {
    applySessionChange(state, typeof event.session_id === 'string' ? event.session_id : null, ctx)
  },

  // 停止：先关门，再收尾。之后到达的任何回调都会被丢弃。
  STOP(state, event, ctx) {
    if (state.stopped) return
    state.stopped = true
    state.stop_reason = typeof event.reason === 'string' && event.reason ? event.reason : 'stop'
    state.generation += 1
    state.ack = null
    HANDLERS.INVALIDATE(state, { reason: 'STOPPED', upstream_open: event.upstream_open }, ctx)
  },

  // 显式 resync：解除自动展示的封锁。投递失败留下的「不再自动重试」也一并解除——
  // resync 本身就是一次新的、有意的条件。
  RESYNC(state, event, ctx) {
    state.budget.auto_blocked = false
    for (const entry of Object.values(state.ledger)) entry.delivery_failed = false
    ctx.diagnostics.push({ code: 'RESYNC' })
  },

  // 用户主动打开。不走自动预算，不计入，也不受冷却、防饥饿与账本的自动限制；硬门闩照常。
  MANUAL_OPEN(state, event, ctx) {
    if (state.manual || state.offer) {
      ctx.diagnostics.push({ code: 'ALREADY_SHOWING' })
      return
    }
    const planned = planProposal({
      health: event.health,
      context: event.context,
      mode: state.mode,
      policy: state.policy,
      ledger: state.ledger,
      firstSeen: {},
      now: ctx.now,
      preferences: event.preferences,
      manual: true,
    })
    const gate = planned.gate
    const refused = [...gate.hard]
    if (gate.manual_rules_available === false) refused.push('ALL_RULES_DISABLED')
    for (const code of gate.channel_reasons) refused.push(code)
    if (refused.length) {
      ctx.effects.push({ type: 'manual_refused', reasons: [...new Set(refused)] })
      ctx.diagnostics.push({ code: 'MANUAL_REFUSED', reasons: [...new Set(refused)] })
      return
    }
    if (planned.proposal) {
      // 有合适的候选：走同一条预留 → 可见确认 → OFFERED 的路，只是不计入自动预算。
      reserve(state, planned, {
        kind: 'manual',
        channel: gate.channel,
        now: ctx.now,
        effects: ctx.effects,
        diagnostics: ctx.diagnostics,
        deps: ctx.deps,
        advice: null,
        health: event.health,
        context: event.context,
      })
      return
    }
    // 没有合适的候选：一条通用的休息邀请。它不对应任何上游介入，不发 OFFERED。
    state.seq += 1
    const token = `manual-${state.session_id || 'nosession'}-${ctx.now}-${state.seq}`
    state.manual = { token, channel: gate.channel, template_id: 'MANUAL_GENERIC', opened_at_ms: ctx.now, generation: state.generation }
    state.ack = null
    state.status = 'MANUAL'
    ctx.effects.push({ type: 'manual_show', token, channel: gate.channel })
  },

  MANUAL_CLOSE(state, event, ctx) {
    if (!state.manual) return
    hide(ctx, state.manual.token, 'USER_CLOSE')
    state.manual = null
    if (!state.offer) state.status = 'IDLE'
  },

  TOO_DISRUPTIVE(state, event, ctx) {
    state.feedback = reduceFeedback(state.feedback, event, state.policy)
  },

  SUGGESTION_SHOWN(state, event, ctx) {
    state.feedback = reduceFeedback(state.feedback, event, state.policy)
  },

  SUGGESTION_RESOLVED(state, event, ctx) {
    state.feedback = reduceFeedback(state.feedback, event, state.policy)
  },

  // 历史删除：由反馈派生的建议一并清掉。
  HISTORY_CLEAR(state, event, ctx) {
    state.feedback = reduceFeedback(state.feedback, { type: 'FEEDBACK_CLEAR' }, state.policy)
    if (event.scope === 'all') {
      state.ledger = {}
      state.first_seen = {}
    }
  },
})

/**
 * reduceScheduler：把一个事件应用到调度状态。
 * 返回 { next, effects, diagnostics }。事件不合法或被丢弃时 next 仍是传入的 state（同一引用）。
 * deps.registry 是模板词典：RECONCILE / MANUAL_OPEN 需要它来选文案，缺失时不预留。
 */
function reduceScheduler(state, event, deps = {}) {
  if (!isPlainObject(state) || !isPlainObject(event) || typeof event.type !== 'string') {
    return { next: state, effects: [], diagnostics: [{ code: 'BAD_EVENT' }] }
  }
  if (!EVENT_TYPES.includes(event.type)) {
    return { next: state, effects: [], diagnostics: [{ code: 'UNKNOWN_EVENT', event: event.type }] }
  }
  // 停止之后门是关着的：除了幂等的 STOP 与显式 resync，其余一律丢弃。
  if (state.stopped && event.type !== 'STOP' && event.type !== 'RESYNC') {
    return { next: state, effects: [], diagnostics: [{ code: 'STOPPED_EVENT_DROPPED', event: event.type }] }
  }
  if (!Number.isSafeInteger(event.now) || event.now < 0) {
    return { next: state, effects: [], diagnostics: [{ code: 'BAD_TIME', event: event.type }] }
  }
  const next = structuredClone(state)
  const ctx = { now: event.now, effects: [], diagnostics: [], deps }
  HANDLERS[event.type](next, event, ctx)
  pruneLedger(next)
  // 被丢弃的事件：状态没有变化，也没有效果。返回传入的同一个引用，诊断只随结果返回、不写进状态。
  if (ctx.effects.length === 0 && JSON.stringify(next) === JSON.stringify(state)) {
    return { next: state, effects: [], diagnostics: ctx.diagnostics }
  }
  next.diagnostics = [...next.diagnostics.slice(-(MAX_DIAGNOSTICS - ctx.diagnostics.length)), ...ctx.diagnostics].slice(-MAX_DIAGNOSTICS)
  return { next, effects: ctx.effects, diagnostics: ctx.diagnostics }
}

module.exports = {
  ACTIVE_STATUSES,
  SNOOZE_FROM,
  DISPOSE_FROM,
  EVENT_TYPES,
  createScheduler,
  reduceScheduler,
}
