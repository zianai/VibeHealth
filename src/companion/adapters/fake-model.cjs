'use strict'
/**
 * 合成模型建议端口（仅测试与仿真）。不是真实模型：不联网、没有密钥、不生成自由文本。
 *
 * 回复只能从请求里的白名单模板挑一个。行为由 mode 或 script 决定：
 *   first / last      选白名单的第一 / 最后一个模板（合法回复）
 *   next              合法回复，但 timing_hint 是 NEXT_ALLOWED_OPPORTUNITY
 *   timeout           永不返回
 *   error             抛错
 *   invalid / extra_key / oversized / wrong_request / wrong_revision / wrong_timing / wrong_rationale
 *                     各种不合法的回复
 *   late              返回一个由测试手动放行的 Promise（release() 放行）
 * script 是模式数组，按调用依次消耗；用完后回到 mode。
 */

function createFakeModel(options = {}) {
  const mode = options.mode || 'first'
  const script = Array.isArray(options.script) ? [...options.script] : []
  const calls = []
  const releases = []
  let released = 0

  function base(request, templateId) {
    return {
      schema_version: 1,
      request_id: request.request_id,
      snapshot_revision: request.snapshot_revision,
      template_id: templateId,
      timing_hint: 'NOW',
      rationale_code: 'MATCH_STYLE',
    }
  }

  return {
    synthetic: true,
    mode,
    calls() { return calls.map((call) => ({ ...call })) },
    release() {
      const resolve = releases.shift()
      released += 1
      if (resolve) resolve()
    },
    released() { return released },
    advise(request) {
      calls.push(request)
      const step = script.length ? script.shift() : mode
      const allowed = request.allowed_template_ids
      const pick = allowed[allowed.length - 1] || null
      switch (step) {
        case 'timeout': return new Promise(() => {})
        case 'error': return Promise.reject(new Error('fake model: unavailable'))
        case 'late': return new Promise((resolve) => { releases.push(() => resolve(base(request, pick))) })
        case 'last': return base(request, pick)
        case 'next': return { ...base(request, pick), timing_hint: 'NEXT_ALLOWED_OPPORTUNITY', rationale_code: 'CONTEXT_OPPORTUNITY' }
        case 'invalid': return { ...base(request, 'MADE_UP_TEMPLATE'), rationale_code: 'DEFAULT' }
        case 'extra_key': return { ...base(request, pick), note: 'extra' }
        case 'oversized': return { ...base(request, pick), rationale_code: 'X'.repeat(3000) }
        case 'wrong_request': return { ...base(request, pick), request_id: 'someone-elses-request' }
        case 'wrong_revision': return { ...base(request, pick), snapshot_revision: 'stale' }
        case 'wrong_timing': return { ...base(request, pick), timing_hint: 'LATER_TONIGHT' }
        case 'wrong_rationale': return { ...base(request, pick), rationale_code: 'BECAUSE_I_SAID_SO' }
        default: return base(request, allowed[0] || null)
      }
    },
  }
}

module.exports = { createFakeModel }
