'use strict'
/**
 * 「太打扰了」反馈。
 *
 * 不变量：
 * - 只有用户明确的反馈才算证据。跳过、关闭、过期、无响应、计时结束都不算，也没有事件入口。
 * - 同一会话里累计到阈值后，最多生成一条建议，并且每会话最多给出一次，只在用户自己打开设置时出现。
 * - 建议只是建议：用户确认之前不生效，更不会自动改任何规则。
 * - 纯 reducer：不修改传入状态。
 */

function createFeedbackState() {
  return { too_disruptive: 0, by_rule: {}, suggestions_shown: 0, suggestion: null }
}

function mostReported(byRule) {
  let top = null
  let topCount = 0
  for (const ruleId of Object.keys(byRule).sort()) {
    if (byRule[ruleId] > topCount) {
      top = ruleId
      topCount = byRule[ruleId]
    }
  }
  return top
}

function reduceFeedback(state, event, policy) {
  if (!state) return createFeedbackState()
  switch (event.type) {
    case 'TOO_DISRUPTIVE': {
      const next = structuredClone(state)
      next.too_disruptive += 1
      if (typeof event.rule_id === 'string' && event.rule_id) {
        next.by_rule[event.rule_id] = (next.by_rule[event.rule_id] || 0) + 1
      }
      const threshold = policy.defaults.preference_feedback_threshold
      const limit = policy.defaults.max_preference_suggestions_per_session
      if (!next.suggestion && next.suggestions_shown < limit && next.too_disruptive >= threshold) {
        // 建议落在被反馈最多的那条规则上；没有具体规则可指时不出建议。
        const target = mostReported(next.by_rule)
        if (target) {
          next.suggestion = {
            id: `suggestion-${next.too_disruptive}`,
            kind: 'lengthen_interval',
            rule_id: target,
            created_at_ms: Number.isSafeInteger(event.now) ? event.now : null,
            feedback_count: next.too_disruptive,
          }
        }
      }
      return next
    }
    case 'SUGGESTION_SHOWN': {
      const next = structuredClone(state)
      next.suggestions_shown += 1
      return next
    }
    case 'SUGGESTION_RESOLVED': {
      if (!state.suggestion) return state
      const next = structuredClone(state)
      next.suggestion = null
      return next
    }
    case 'FEEDBACK_CLEAR':
      return createFeedbackState()
    default:
      return state
  }
}

module.exports = { createFeedbackState, reduceFeedback }
