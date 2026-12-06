'use strict'
/**
 * Companion Agent 公开接口（Phase 04）。
 *
 * 纯逻辑：不依赖 Electron、DOM、网络、大模型、真实用户数据。桌宠的运行入口
 * （electron/main.cjs、src/scheduler.cjs）不接入这里——那是 Phase 05 的事，届时也只能有一套真实调度器。
 *
 * 数据种子（策略、模板）只在这个文件里读入一次；核心模块不碰文件系统。
 *
 *   const seeds = companion.loadSeeds()                       // { ok, policy, templates }
 *   const writer = companion.createSharedEventWriter({ registry, clock, idFactory })
 *   const controller = companion.createCompanionController({
 *     healthPort: companion.createHealthPortAdapter(writer),
 *     contextPort: companion.createContextPortAdapter({ read: () => ctx.snapshot(), clock }),
 *     presenter, timerPort, clock, idFactory,
 *     policy: seeds.policy, templates: seeds.templates, mode,
 *   })
 *
 * 合成适配器（fake-presenter / fake-model / memory-preferences）只供测试与仿真，
 * 不从这里导出：按路径单独 require，免得被误接进真实运行路径。
 */

const policySeed = require('./data/scheduler-policy.json')
const templateSeed = require('./data/templates.json')
const policy = require('./policy.cjs')
const templates = require('./templates.cjs')

/**
 * 载入并校验两份种子。任何一份不合格都整体失败（fail closed）。
 * 自定义种子只应来自测试；真实运行用仓库里的那两份。
 */
function loadSeeds({ policyOverrides = null, policySeed: customPolicy = null, templateSeed: customTemplates = null } = {}) {
  const policyCheck = policy.resolvePolicy(structuredClone(customPolicy || policySeed), policyOverrides)
  if (!policyCheck.ok) return policyCheck
  const templateCheck = templates.createTemplateRegistry(customTemplates || templateSeed)
  if (!templateCheck.ok) return templateCheck
  return { ok: true, policy: policyCheck.policy, templates: templateCheck.registry }
}

module.exports = {
  SEEDS: Object.freeze({ schedulerPolicy: policySeed, templates: templateSeed }),
  loadSeeds,
  ...policy,
  ...require('./budget.cjs'),
  ...require('./admission.cjs'),
  ...require('./merge.cjs'),
  ...require('./planner.cjs'),
  ...templates,
  ...require('./preferences.cjs'),
  ...require('./feedback.cjs'),
  ...require('./model-advice.cjs'),
  ...require('./reducer.cjs'),
  ...require('./bridge.cjs'),
  ...require('./controller.cjs'),
}
