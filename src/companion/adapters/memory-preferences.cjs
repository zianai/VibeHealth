'use strict'
/**
 * 内存偏好端口（仅会话内；本期唯一的实现）。不写磁盘、不联网。
 *
 * 不变量：
 * - 记录分「显式设置」与「建议」两种来源；建议只有用户确认（reviewAndSave(id, true)）才算生效。
 * - export() 只有在单独授予持久化授权后才返回记录，否则返回 null。授权默认关闭。
 * - clear('derived') 只清建议；clear('all') 清全部；clear('history') 同 derived（历史删除时连带清掉派生建议）。
 */

function createMemoryPreferences() {
  const records = new Map()
  let persistenceOptIn = false
  const copy = (record) => ({ ...record })
  return {
    get() { return [...records.values()].map(copy) },
    // 用户显式的选择：直接生效。
    set(record) { records.set(record.id, { ...copy(record), source: 'explicit', status: 'confirmed' }) },
    propose(record) {
      records.set(record.id, { ...copy(record), source: record.source === 'explicit' ? 'explicit' : 'suggestion', status: 'proposed' })
    },
    reviewAndSave(id, accept) {
      const record = records.get(id)
      if (!record) return false
      record.status = accept === true ? 'confirmed' : 'rejected'
      return true
    },
    clear(scope = 'derived') {
      if (scope === 'all') {
        records.clear()
        return
      }
      for (const [id, record] of records) {
        if (record.source === 'suggestion') records.delete(id)
      }
    },
    // 没有单独授权就不导出任何东西。
    export() { return persistenceOptIn ? this.get() : null },
    // 模拟用户单独给出的持久化授权。
    enablePersistence(accept) { persistenceOptIn = accept === true },
    persistenceOptIn() { return persistenceOptIn },
    size() { return records.size },
  }
}

module.exports = { createMemoryPreferences }
