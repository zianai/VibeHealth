'use strict'
/**
 * Synthetic-only task hint port. Rejects extra keys. Never reads code, paths,
 * prompts, or IDE data. Live Coding Agent integration is out of scope.
 */

const { TASK_HINT_KINDS, TASK_HINT_KEYS, isPlainObject } = require('../policy.cjs')

function ingestTaskHint(raw) {
  if (!isPlainObject(raw)) return { ok: false, error: { code: 'HINT_NOT_OBJECT' } }
  const extra = Object.keys(raw).filter((key) => !TASK_HINT_KEYS.includes(key))
  if (extra.length) return { ok: false, error: { code: 'TASK_HINT_EXTRA_KEYS', detail: extra.join(',') } }
  if (!TASK_HINT_KINDS.includes(raw.kind)) return { ok: false, error: { code: 'BAD_TASK_HINT_KIND', detail: raw.kind } }
  return {
    ok: true,
    hint: {
      kind: raw.kind,
      source: typeof raw.source === 'string' ? raw.source : 'synthetic',
      received_mono_ms: raw.received_mono_ms,
      ttl_ms: raw.ttl_ms,
    },
  }
}

module.exports = { ingestTaskHint }
