'use strict'
/**
 * Opportunity Planner：从上游候选里规划「此刻值得提的那一条」。
 *
 * 不变量：
 * - 候选只能来自 Health。这里不生成、不改写、不推算任何医学候选。
 * - 只看当前合格（offer_eligible）的候选；过期、未知、不合格的一律不理。
 * - 同一规则出现多个 episode 时只认上游给的当前那一个；无法判断权威时整条规则暂不展示。
 * - 返回的 first_seen 是下一份「首次看到」账本，调用方决定是否采用（手动打开不采用）。
 */

const { evaluateContextGate, evaluateCandidate } = require('./admission.cjs')
const { rankCandidates, buildBundle } = require('./merge.cjs')

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function unique(list) {
  return [...new Set(list)]
}

function summarize(gate, waiting, total) {
  if (gate.hard.length) return [...gate.hard]
  const reasons = unique(waiting.flatMap((item) => item.reasons)).filter((code) => code !== 'CANDIDATE_NOT_ELIGIBLE')
  if (reasons.length) return reasons
  return total === 0 ? ['NO_ELIGIBLE_CANDIDATES'] : ['CANDIDATE_NOT_ELIGIBLE']
}

/**
 * 规划。返回：
 *   proposal    { primary, related, candidate_ids, rule_ids, reason_codes, aged } 或 null
 *   gate        上下文闸门结果
 *   waiting     未准入候选及原因
 *   first_seen  更新后的首见账本
 *   reason_codes 没有提案时说明原因
 * manual 为 true 表示用户主动打开：跳过只约束自动展示的账本限制。
 */
function planProposal({
  health, context, mode, policy, ledger = null, firstSeen: seenBefore = {}, now = 0,
  preferences = null, manual = false, stopped = false, autoBlocked = false,
}) {
  const gate = evaluateContextGate({ health, context, mode, policy, preferences, stopped, autoBlocked, now })
  const candidates = isPlainObject(health) && Array.isArray(health.candidates) ? health.candidates : []
  const admitted = []
  const waiting = []
  const byRule = new Map()
  for (const candidate of candidates) {
    const verdict = evaluateCandidate(candidate, { gate, mode, policy, ledger, now, manual })
    if (verdict.admitted) {
      admitted.push(candidate)
      byRule.set(candidate.rule_id, (byRule.get(candidate.rule_id) || []).concat(candidate))
    } else {
      waiting.push({
        candidate_id: isPlainObject(candidate) ? candidate.id : null,
        rule_id: isPlainObject(candidate) ? candidate.rule_id : null,
        reasons: verdict.reasons,
      })
    }
  }

  // 同一规则多个 episode：上游本应只给当前那一个。出现冲突时不猜，整条规则暂不展示。
  const conflicts = []
  for (const [ruleId, list] of byRule) {
    if (list.length < 2) continue
    conflicts.push(ruleId)
    for (const candidate of list) {
      admitted.splice(admitted.indexOf(candidate), 1)
      waiting.push({ candidate_id: candidate.id, rule_id: ruleId, reasons: ['RULE_EPISODE_CONFLICT'] })
    }
  }

  // 首见账本只保留此刻仍在场的候选：会话状态有界。
  const firstSeen = {}
  for (const candidate of admitted) {
    const before = seenBefore[candidate.id]
    firstSeen[candidate.id] = Number.isSafeInteger(before) ? before : now
  }
  if (!admitted.length) return { proposal: null, gate, waiting, firstSeen, reason_codes: summarize(gate, waiting, candidates.length), conflicts }

  const ranked = rankCandidates(admitted, firstSeen, now, policy)
  const proposal = buildBundle({ primary: ranked[0], admitted: ranked, firstSeen, now, policy, preferences })
  return { proposal, gate, waiting, firstSeen, reason_codes: proposal.reason_codes, conflicts }
}

module.exports = { planProposal }
