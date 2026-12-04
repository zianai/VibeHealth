'use strict'
/**
 * Fake OS adapter for synthetic tests. Never talks to a real operating system.
 */

function createFakeAdapter({ scheduler } = {}) {
  let running = false
  let generation = 0
  let onSample = null
  let onEvent = null
  let pollCalls = 0
  let listeners = 0
  let timers = 0
  let timerId = null
  let pollMs = 5000
  let queued = []
  const history = []

  function clearTimer() {
    if (timerId !== null && scheduler && scheduler.clearTimeout) {
      scheduler.clearTimeout(timerId)
      timerId = null
      timers = Math.max(0, timers - 1)
    }
  }

  const adapter = {
    platform: 'fake',
    start(opts) {
      adapter.stop()
      running = true
      generation = opts.generation
      onSample = opts.onSample
      onEvent = opts.onEvent
      pollMs = opts.pollMs || 5000
      listeners = 1
      if (scheduler && scheduler.setTimeout) {
        const gen = generation
        const tick = () => {
          if (!running || gen !== generation) return
          adapter.poll()
          timerId = scheduler.setTimeout(tick, pollMs)
        }
        timerId = scheduler.setTimeout(tick, pollMs)
        timers += 1
      }
    },
    stop() {
      running = false
      onSample = null
      onEvent = null
      listeners = 0
      clearTimer()
      queued = []
    },
    poll() {
      if (!running) return
      pollCalls += 1
    },
    injectSample(sample) {
      history.push({ type: 'sample', sample })
      if (!running) return { delivered: false, reason: 'stopped' }
      if (sample.generation !== undefined && sample.generation !== generation) {
        return { delivered: false, reason: 'fenced' }
      }
      if (typeof onSample === 'function') onSample({ ...sample, kind: 'os_sample', generation })
      return { delivered: true }
    },
    injectEvent(event) {
      history.push({ type: 'event', event })
      if (!running) return { delivered: false, reason: 'stopped' }
      if (event.generation !== undefined && event.generation !== generation) {
        return { delivered: false, reason: 'fenced' }
      }
      if (typeof onEvent === 'function') onEvent({ ...event, generation })
      return { delivered: true }
    },
    queue(sample) {
      queued.push(sample)
    },
    flushQueued() {
      const items = queued.slice()
      queued = []
      const results = []
      for (const item of items) results.push(adapter.injectSample(item))
      return results
    },
    stats() {
      return {
        pollCalls,
        listeners,
        timers: timerId !== null ? 1 : 0,
        running,
        generation,
        queued: queued.length,
      }
    },
    resetStats() {
      pollCalls = 0
    },
  }
  return adapter
}

module.exports = { createFakeAdapter }
