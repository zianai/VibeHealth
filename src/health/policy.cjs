'use strict'
/**
 * Health Engine 策略层：设置解析、用户自定义值、适用性与安全约束。
 *
 * 原则：
 * - 所有规则默认关闭。启用只能来自用户事件（SETTINGS_CHANGED），引擎绝不自动启用。
 * - 用户自定义值只是「个人提醒偏好」，不是医学参数；超出产品范围的一律忽略并给诊断。
 * - 适用性条件逐条检查；未知（null）不算满足。限液等安全限制优先于任何邀请。
 */

const APPLICABILITY_FLAGS = ['adult_general', 'movement_appropriate', 'fluid_restriction', 'reference_conditions_confirmed']
const RULE_SETTING_KEYS = ['enabled', 'overrides', 'alternative_selected']

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// 把任意输入规范成引擎内部的设置结构。无法识别的部分丢弃并记诊断，绝不抛错。
function normalizeConfig(input, registry, diagnostics = []) {
  const source = isPlainObject(input) ? input : {}
  const rules = {}
  const rawRules = isPlainObject(source.rules) ? source.rules : {}
  // 每条已载入的规则都有一条设置，默认关闭；这样调用方不必处处判空。
  for (const id of registry.rules.keys()) {
    const value = rawRules[id]
    if (value === undefined) {
      rules[id] = { enabled: false, alternative_selected: false, overrides: {} }
      continue
    }
    if (!isPlainObject(value)) {
      diagnostics.push({ code: 'SETTINGS_BAD_RULE_ENTRY', rule_id: id })
      rules[id] = { enabled: false, alternative_selected: false, overrides: {} }
      continue
    }
    const rule = registry.rules.get(id)
    const overrides = {}
    const rawOverrides = isPlainObject(value.overrides) ? value.overrides : {}
    for (const [name, number] of Object.entries(rawOverrides)) {
      const checked = checkOverride(rule, name, number, diagnostics)
      if (checked !== null) overrides[name] = checked
    }
    rules[id] = {
      enabled: value.enabled === true,
      alternative_selected: value.alternative_selected === true,
      overrides,
    }
  }
  for (const id of Object.keys(rawRules)) {
    if (!registry.rules.has(id)) diagnostics.push({ code: 'SETTINGS_UNKNOWN_RULE', rule_id: id })
  }
  const applicability = {}
  const rawApplicability = isPlainObject(source.applicability) ? source.applicability : {}
  for (const flag of APPLICABILITY_FLAGS) {
    const value = rawApplicability[flag]
    applicability[flag] = typeof value === 'boolean' ? value : null
  }
  return {
    rules,
    applicability,
    sleep_plan: isPlainObject(source.sleep_plan) ? { ...source.sleep_plan } : null,
    work_window: source.work_window === true,
  }
}

// 用户自定义值：必须是有限数；整数单位必须为整数；有产品范围的必须落在范围内。
function checkOverride(rule, name, value, diagnostics) {
  const parameter = rule.parameterByName[name]
  const bad = () => {
    diagnostics.push({ code: 'SETTINGS_OVERRIDE_IGNORED', rule_id: rule.id, parameter: name })
    return null
  }
  if (!parameter || !Number.isFinite(value)) return bad()
  if (['min', 's', 'h'].includes(parameter.unit) && !Number.isSafeInteger(value)) return bad()
  if (parameter.product_bounds && (value < parameter.product_bounds[0] || value > parameter.product_bounds[1])) return bad()
  return value
}

// 某条规则当前生效的参数。origin 区分默认值与用户偏好。
function effectiveParameters(rule, settings) {
  const overrides = settings && settings.overrides ? settings.overrides : {}
  return Object.fromEntries(rule.parameters.map((parameter) => {
    const custom = Object.prototype.hasOwnProperty.call(overrides, parameter.name)
    const value = custom ? overrides[parameter.name] : parameter.value
    const unitMs = { min: 60000, s: 1000, h: 3600000, m: 1, 'mL/day': 1 }[parameter.unit]
    return [parameter.name, {
      value,
      unit: parameter.unit,
      value_ms: Array.isArray(value) ? null : value * unitMs,
      parameter_status: parameter.parameter_status,
      origin: custom ? 'user_preference' : 'default',
    }]
  }))
}

// 驱动这条规则到期的那个参数：工作类规则是 interval，日历规则是 lead_time。
function triggerParameterName(rule) {
  return rule.kind === 'calendar_reminder' ? 'lead_time' : 'interval'
}

/**
 * 适用性检查。返回 { unmet: [条件名], safety: boolean }。
 * safety 为真表示命中安全限制（限液），应优先于其他原因展示。
 */
function checkApplicability(rule, config, consent) {
  const flags = config.applicability
  const settings = config.rules[rule.id] || { enabled: false, alternative_selected: false }
  const unmet = []
  let safety = false
  for (const condition of rule.applicability) {
    let ok
    switch (condition) {
      case 'adult_general': ok = flags.adult_general === true; break
      case 'user_enabled':
      case 'explicit_opt_in': ok = settings.enabled === true; break
      case 'authorized_work_proxy_or_manual': ok = consent.work_proxy === true; break
      case 'movement_appropriate_or_user_selected_alternative': ok = flags.movement_appropriate === true || settings.alternative_selected === true; break
      case 'fluid_restriction_not_applicable':
        ok = flags.fluid_restriction === false
        safety = safety || flags.fluid_restriction === true
        break
      case 'reference_conditions_confirmed': ok = flags.reference_conditions_confirmed === true; break
      case 'user_defined_work_window_or_manual_session': ok = config.work_window === true; break
      case 'valid_user_sleep_plan_and_zone': ok = !!config.sleep_plan && typeof config.sleep_plan.zone === 'string'; break
      default: ok = false // 数据里出现引擎不认识的适用性条件：按不满足处理（fail closed）。
    }
    if (!ok && condition !== 'user_enabled') unmet.push(condition)
  }
  return { unmet, safety }
}

module.exports = {
  APPLICABILITY_FLAGS,
  RULE_SETTING_KEYS,
  normalizeConfig,
  checkOverride,
  effectiveParameters,
  triggerParameterName,
  checkApplicability,
}
