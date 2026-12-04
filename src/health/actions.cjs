'use strict'
/**
 * Health Engine 行动回执语义：一次用户自报的行动，按它明确携带的属性去匹配规则。
 *
 * 不变量：
 * - 只看用户明确确认的属性。走路不推断远眺，离屏不推断远眺，关闭提示不产生饮水。
 * - 每条规则分别给出 goal_met（true / false / null）与 opportunity_reset（true / false）。
 *   目标是否满足与「是否重新安排下一次邀请」是两件事：走 1 分钟可以重排邀请，但不等于
 *   达到了 5 分钟目标；没有报时长时目标满足与否是未知（null），不是未达成。
 * - 计时结束、跳过、关闭都不会走到这里——它们不产生行动回执。
 */

const R01 = 'R01.EYE_LOOK_AWAY'
const R02 = 'R02.MOVEMENT_BREAK'
const R03S = 'R03.WORK_BREAK_SHORT'
const R03L = 'R03.WORK_BREAK_EXTENDED'
const R04 = 'R04.HYDRATION_CHECK'
const R06 = 'R06.SLEEP_WIND_DOWN'

function param(parameters, name) {
  const entry = parameters[name]
  return entry ? entry.value_ms : null
}

function hasDuration(attributes) {
  return Number.isSafeInteger(attributes.duration_ms) && attributes.duration_ms >= 0
}

/**
 * 计算一次自报行动对每条相关规则的结果。
 * @param attributes 规范化后的属性（缺省为 null）
 * @param rules      { ruleId: { parameters } } 相关规则当前生效的参数
 * @returns { outcomes: [{ rule_id, goal_met, opportunity_reset }], facts }
 *   facts 是从属性里读出的客观事实，供测试与解释层核对。
 */
function evaluateAction(actionKind, attributes, rules) {
  const a = attributes
  const duration = hasDuration(a) ? a.duration_ms : null
  const outcomes = []
  const push = (ruleId, goalMet, reset) => outcomes.push({ rule_id: ruleId, goal_met: goalMet, opportunity_reset: reset })
  const facts = {
    walking: actionKind === 'walking',
    offscreen_confirmed: a.offscreen_confirmed === true,
    looked_far_confirmed: a.looked_far_confirmed === true,
    eye_rest_confirmed: a.eye_rest_confirmed === true,
    alternative_chosen: a.alternative_chosen === true,
    duration_ms: duration,
    volume_ml: a.volume_ml === undefined || a.volume_ml === null ? null : a.volume_ml,
  }

  // —— R01 远眺：只有独立确认远眺且时长达标才算满足；明确离屏达到机会时长可重排邀请。——
  if (rules[R01]) {
    const goal = param(rules[R01], 'goal_duration')
    const offscreenOpportunity = param(rules[R01], 'offscreen_opportunity')
    if (actionKind === 'look_away') {
      let goalMet
      if (facts.looked_far_confirmed && duration !== null) goalMet = duration >= goal
      else if (facts.looked_far_confirmed) goalMet = null // 确认看了远处，但没报时长
      else if (a.looked_far_confirmed === false) goalMet = false
      else goalMet = null
      push(R01, goalMet, goalMet === true)
    } else if (facts.offscreen_confirmed && duration !== null && duration >= offscreenOpportunity) {
      // 离屏是一次自然的机会，但它不是远眺完成。
      push(R01, null, true)
    }
  }

  // —— R02 活动：步行按时长分档；站立、伸展等只是记录实际行为，显式选择为替代行动才重排。——
  if (rules[R02]) {
    const walkingGoal = param(rules[R02], 'walking_goal')
    const shortWalk = param(rules[R02], 'short_walk_min')
    if (actionKind === 'walking') {
      if (duration === null) push(R02, null, false)
      else if (duration >= walkingGoal) push(R02, true, true)
      else if (duration >= shortWalk) push(R02, false, true) // 走了，但没到目标：重排邀请，不算达标
      else push(R02, false, false)
    } else if (actionKind === 'standing' || actionKind === 'stretching' || actionKind === 'other_movement') {
      // 替代行动不等于步行，也不宣称等效。
      push(R02, false, facts.alternative_chosen)
    }
  }

  // —— R03 短离屏 / 较长眼休息：按「离屏」与「眼休息」两个独立属性分别判断。——
  if (rules[R03S]) {
    const goalMin = param(rules[R03S], 'goal_min')
    if (facts.offscreen_confirmed && duration !== null) push(R03S, duration >= goalMin, duration >= goalMin)
  }
  if (rules[R03L]) {
    const goal = param(rules[R03L], 'goal_duration')
    const meaningful = param(rules[R03L], 'meaningful_interruption')
    if (actionKind === 'extended_eye_rest' || facts.eye_rest_confirmed) {
      if (facts.eye_rest_confirmed && duration !== null && duration >= goal) {
        // 明确的眼休息达标；它同时中断了连续工作区间。
        push(R03L, true, true)
      } else if (facts.eye_rest_confirmed) {
        push(R03L, null, duration !== null && duration >= meaningful)
      } else {
        // 报的是 extended_eye_rest，却没有确认 eye_rest_confirmed：只按离屏属性处理。
        push(R03L, null, facts.offscreen_confirmed && duration !== null && duration >= meaningful)
      }
    } else if (facts.offscreen_confirmed && duration !== null && duration >= meaningful) {
      // 明确离屏达到「有意义的中断」：重新分段，但 15 分钟眼休息没有确认。
      push(R03L, null, true)
    }
  }

  // —— R04 饮水：有效自报即重排；没报体积时体积未知，不是 0，也不是任何默认杯量。——
  if (rules[R04] && actionKind === 'drink') push(R04, true, true)

  // —— R06 睡前收尾：用户自报准备休息，只是处置掉今晚这一次，不推断入睡。——
  if (rules[R06] && actionKind === 'wind_down_preparation') push(R06, null, true)

  return { outcomes, facts }
}

module.exports = { evaluateAction, R01, R02, R03S, R03L, R04, R06 }
