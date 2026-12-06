'use strict'
/**
 * 频率预算：启动冷却、两次自动流程之间的冷却、滚动窗口内的自动展示次数。
 *
 * 不变量：
 * - 纯函数。只按注入的单调时间计算，不读时钟。
 * - 记的是「真正显示出来过」的自动展示（可见确认），不是预留，也不是决策。
 * - 预算是同一进程内的账，不因会话切换、锁屏、暂停而清零；重启后才重新开始。
 * - 手动打开的介入不走这份预算，也不计入。
 */

function createBudget(now) {
  // auto_blocked：下游回绝之后的封锁，只有显式 resync 才解除。
  return { started_at_ms: now, auto_acks: [], cooldown_until_ms: null, auto_blocked: false }
}

// 落在 (now - window, now] 里的确认次数。恰好在窗口边界上的那一次已经滑出窗口。
function rollingAckCount(budget, now, windowMs) {
  const horizon = now - windowMs
  let count = 0
  for (const at of budget.auto_acks) {
    if (at > horizon && at <= now) count += 1
  }
  return count
}

function noteAutoAck(budget, now, windowMs) {
  const horizon = now - windowMs
  budget.auto_acks = budget.auto_acks.filter((at) => at > horizon)
  budget.auto_acks.push(now)
}

// 一次自动流程收尾（过期、推迟、跳过、关闭、取消）后开始冷却。
function noteFlowEnd(budget, now, cooldownMs) {
  budget.cooldown_until_ms = now + cooldownMs
}

/**
 * 此刻还能不能做自动展示。allowed 为 false 时 reason 说明原因。
 * 调用方必须在预留之前检查：预留本身不占额度，只有可见确认才占。
 */
function budgetVerdict(budget, { now, policy, autoBlocked = false }) {
  if (autoBlocked) return { allowed: false, reason: 'AUTO_BLOCKED_UNTIL_RESYNC', used: null }
  if (now - budget.started_at_ms < policy.defaults.startup_cooldown_ms) {
    return { allowed: false, reason: 'STARTUP_COOLDOWN', used: null }
  }
  if (budget.cooldown_until_ms !== null && now < budget.cooldown_until_ms) {
    return { allowed: false, reason: 'COOLDOWN', used: null }
  }
  const used = rollingAckCount(budget, now, policy.defaults.rolling_window_ms)
  if (used >= policy.defaults.max_auto_offers) return { allowed: false, reason: 'BUDGET_EXHAUSTED', used }
  return { allowed: true, reason: 'WITHIN_BUDGET', used }
}

// 空闲时最近的一个「值得再看一眼」的时刻：冷却结束、启动冷却结束。没有则为 null。
function nextBudgetWake(budget, policy) {
  const wake = []
  const startupEnd = budget.started_at_ms + policy.defaults.startup_cooldown_ms
  wake.push(startupEnd)
  if (budget.cooldown_until_ms !== null) wake.push(budget.cooldown_until_ms)
  return wake.length ? Math.min(...wake) : null
}

module.exports = { createBudget, rollingAckCount, noteAutoAck, noteFlowEnd, budgetVerdict, nextBudgetWake }
