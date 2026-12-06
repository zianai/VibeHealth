'use strict'
/**
 * 合成呈现层（仅测试与仿真）。不是真实 UI。
 *
 * 行为由 ack 模式决定：
 *   auto           闸门通过后立刻回「已显示」
 *   manual         不自动回确认，由测试调用 acknowledge(token, patch)
 *   none           永不回确认（用来测确认超时）
 *   reject         回「没有显示」
 *   throw          展示时抛错（用来测回执 / 呈现失败）
 *   wrong-token / wrong-channel / wrong-session   回一份对不上号的确认
 * ackDelayMs > 0 且给了 timerPort 时，确认延迟到计时器到点才回（用来测异步展示竞争）。
 */

function createFakePresenter(options = {}) {
  const ackMode = options.ack || 'auto'
  const timerPort = options.timerPort || null
  const ackDelayMs = Number.isSafeInteger(options.ackDelayMs) ? options.ackDelayMs : 0
  const log = { reserved: [], acks: [], hidden: [], gate_checks: [], refusals: [], errors: [] }
  const visible = new Map()
  const awaiting = new Map()
  const pending = new Map()
  let onAck = null
  let nextSeq = 0

  function emit(token, view, patch) {
    const ack = {
      token,
      session_id: view.session_id,
      intervention_id: view.intervention_id,
      channel: view.channel,
      shown: true,
      ...patch,
    }
    log.acks.push({ ...ack })
    // 「显示出来了」的东西以确认里的令牌为准：控制器之后 hide 用的正是这个令牌。
    if (ack.shown === true) visible.set(ack.token, ack)
    else visible.delete(ack.token)
    if (onAck) onAck(ack)
    return ack
  }

  function deliver(token, view) {
    pending.delete(token)
    awaiting.delete(token)
    switch (ackMode) {
      case 'reject': return emit(token, view, { shown: false, reason: 'PLATFORM_GATE_CLOSED' })
      case 'wrong-token': return emit(token, view, { token: `${token}-stale` })
      case 'wrong-channel': return emit(token, view, { channel: view.channel === 'tray' ? 'pet' : 'tray' })
      case 'wrong-session': return emit(token, view, { session_id: 'not-the-current-session' })
      default: return emit(token, view, {})
    }
  }

  return {
    bind(fn) { onAck = fn },
    reserveAndShow(view, token, gateCheck) {
      nextSeq += 1
      const check = gateCheck(token)
      log.gate_checks.push({ token, seq: nextSeq, ok: check.ok, reason: check.reason || null })
      log.reserved.push({ token, seq: nextSeq, view_state: view.state, template_id: view.template_id, text: view.text, channel: view.channel })
      if (!check.ok) {
        log.refusals.push({ token, reason: check.reason })
        // 闸门在最后一刻关上：等于呈现层拒绝展示
        return emit(token, view, { shown: false, reason: check.reason })
      }
      if (ackMode === 'throw') {
        log.errors.push(token)
        throw new Error('fake presenter: display failed')
      }
      if (ackMode === 'manual') {
        awaiting.set(token, view)
        return true
      }
      if (ackMode === 'none') return true
      if (ackDelayMs > 0 && timerPort) {
        const id = timerPort.setTimeout(() => deliver(token, view), ackDelayMs)
        pending.set(token, id)
        return true
      }
      deliver(token, view)
      return true
    },
    // hide 不取消尚未送达的延迟确认：真实呈现层里，撤回之后迟到的确认仍可能到达。
    hide(token, reason) {
      log.hidden.push({ token, reason })
      visible.delete(token)
      awaiting.delete(token)
    },
    // 测试手动补一份确认（ack 模式为 manual 时使用）。patch 可改 shown / channel / session_id / monotonic_ms。
    acknowledge(token, patch = {}) {
      const view = awaiting.get(token)
      if (!view) return false
      awaiting.delete(token)
      emit(token, view, patch)
      return true
    },
    awaitingTokens() { return [...awaiting.keys()] },
    visibleTokens() { return [...visible.keys()] },
    isVisible(token) { return visible.has(token) },
    log,
  }
}

module.exports = { createFakePresenter }
