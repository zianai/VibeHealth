'use strict'
/**
 * 排序与合并：从已准入的候选里选主行动，把兼容的到期候选并进同一条介入。
 *
 * 不变量：
 * - 只合并「此刻已经到期、且到期时间相差不超过合并窗口」的候选。不推算未来到期，也不等待。
 * - 一条介入最多一个主行动加两个附加行动；候选 ID 稳定排序后冻结。
 * - 睡前计划（日历规则）独占，不和任何规则合并。
 * - 饮水默认独立；只有用户明确选择后，才作为「不带动量」的附加提示挂到活动 / 离屏休息上，从不挂到睡前计划上。
 * - 纯函数。到期时间来自上游候选自带的 due_at_utc，缺失时按不可合并处理。
 */

// 饮水提示可以附着的两类主行动：起身活动、离屏休息。
const ATTACH_HOST_ACTIONS = Object.freeze(['gentle_movement', 'offscreen_break'])

function dueMs(candidate) {
  const ms = typeof candidate.due_at_utc === 'string' ? Date.parse(candidate.due_at_utc) : NaN
  return Number.isSafeInteger(ms) ? ms : null
}

function priorityIndex(ruleId, policy) {
  const index = policy.priority_order.indexOf(ruleId)
  return index === -1 ? policy.priority_order.length : index
}

function isCalendar(candidate) {
  return candidate.kind === 'calendar_reminder'
}

function isHydration(candidate) {
  return candidate.merge_family === 'hydration'
}

function hasWaitedLongEnough(candidate, firstSeen, now, agingMs) {
  const since = firstSeen[candidate.id]
  return !isCalendar(candidate) && Number.isSafeInteger(since) && now - since >= agingMs
}

function withinMergeWindow(a, b, windowMs) {
  const dueA = dueMs(a)
  const dueB = dueMs(b)
  if (dueA === null || dueB === null) return false
  return Math.abs(dueA - dueB) <= windowMs
}

/**
 * 全序排序，返回新数组：
 *   1. 日历规则（窗口内的睡前计划）最先；
 *   2. 其余里等待已满 aging_ms 的最先，其中最早开始等待的优先（防饥饿）；
 *   3. 再次按固定优先级；
 *   4. 同级先到期者先；最后按规则 ID、候选 ID，保证稳定且确定。
 */
function rankCandidates(candidates, firstSeen, now, policy) {
  const agingMs = policy.defaults.aging_ms
  return candidates.slice().sort((a, b) => {
    const groupA = isCalendar(a) ? 0 : 1
    const groupB = isCalendar(b) ? 0 : 1
    if (groupA !== groupB) return groupA - groupB
    const agedA = hasWaitedLongEnough(a, firstSeen, now, agingMs) ? 0 : 1
    const agedB = hasWaitedLongEnough(b, firstSeen, now, agingMs) ? 0 : 1
    if (agedA !== agedB) return agedA - agedB
    if (agedA === 0) {
      const byAge = firstSeen[a.id] - firstSeen[b.id]
      if (byAge !== 0) return byAge
    }
    const byPriority = priorityIndex(a.rule_id, policy) - priorityIndex(b.rule_id, policy)
    if (byPriority !== 0) return byPriority
    const bySeen = firstSeen[a.id] - firstSeen[b.id]
    if (bySeen !== 0) return bySeen
    if (a.rule_id !== b.rule_id) return a.rule_id < b.rule_id ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

// 附加候选能不能和主行动并成一条介入。
function mergeableWith(primary, other, { policy, optIn }) {
  const breaks = policy.compatible_break_rules
  const primaryIsBreak = breaks.includes(primary.rule_id)
  const otherIsBreak = breaks.includes(other.rule_id)
  if (primaryIsBreak && otherIsBreak) return withinMergeWindow(primary, other, policy.defaults.merge_window_ms)
  if (isHydration(other) && optIn && primaryIsBreak && ATTACH_HOST_ACTIONS.includes(primary.proposal_action)) {
    return withinMergeWindow(primary, other, policy.defaults.merge_window_ms)
  }
  return false
}

/**
 * 给定主行动与全部已准入候选，组装一条介入。
 * 返回 { primary, related, candidate_ids, rule_ids, reason_codes, aged }。
 */
function buildBundle({ primary, admitted, firstSeen, now, policy, preferences = null }) {
  const max = Math.min(policy.defaults.max_candidates_per_offer, 3)
  const primaryStandalone = isCalendar(primary) || policy.standalone_rules.includes(primary.rule_id)
  const optIn = policy.defaults.hydration_merge_opt_in === true
    || !!(preferences && preferences.hydration_merge_opt_in === true)
  const aged = hasWaitedLongEnough(primary, firstSeen, now, policy.defaults.aging_ms)
  const related = []
  if (!primaryStandalone && max > 1) {
    const others = admitted
      .filter((candidate) => candidate.id !== primary.id && !isCalendar(candidate))
      .sort((a, b) => {
        const byPriority = priorityIndex(a.rule_id, policy) - priorityIndex(b.rule_id, policy)
        if (byPriority !== 0) return byPriority
        const dueA = dueMs(a)
        const dueB = dueMs(b)
        if (dueA !== dueB) return (dueA === null ? Infinity : dueA) - (dueB === null ? Infinity : dueB)
        return a.id < b.id ? -1 : 1
      })
    for (const other of others) {
      if (related.length >= max - 1) break
      if (mergeableWith(primary, other, { policy, optIn })) related.push(other)
    }
  }
  const members = [primary, ...related]
  const reason_codes = ['ELIGIBLE_CURRENT']
  if (related.length) {
    reason_codes.push(related.some(isHydration) ? 'HYDRATION_OPT_IN' : 'MERGED_COMPATIBLE')
  }
  if (aged) reason_codes.push('AGING_PROMOTED')
  return {
    primary,
    related,
    candidate_ids: Object.freeze(members.map((candidate) => candidate.id).sort()),
    rule_ids: members.map((candidate) => candidate.rule_id),
    reason_codes,
    aged,
  }
}

// 一束候选的身份：排序后的候选 ID。模型建议、预留、回执都按它对账。
function bundleKey(candidateIds) {
  return [...candidateIds].sort().join('|')
}

module.exports = { ATTACH_HOST_ACTIONS, dueMs, priorityIndex, rankCandidates, buildBundle, bundleKey, withinMergeWindow }
