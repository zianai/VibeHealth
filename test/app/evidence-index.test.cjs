const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { evidenceIndex, RECORD_FIELDS } = require('../../app/evidence-index.cjs')

const evidenceFile = path.join(__dirname, '..', '..', 'src', 'health', 'data', 'evidence.json')
const raw = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'))

const WITHHELD_FIELDS = [
  'supports_claim', 'study_details', 'limitations', 'population', 'locator', 'certainty_if_reported',
  'source_url', 'access_scope', 'source_checked_at', 'version', 'notes',
]

test('[UI21] the index is built from the real evidence registry', () => {
  const index = evidenceIndex(raw)
  assert.equal(index.reviewStatus, 'clinical_review_pending')
  assert.equal(index.registryVersion, raw.registry_version)
  assert.equal(index.records.length, raw.records.length)
  assert.ok(index.records.length >= 10)
  assert.deepEqual(Object.keys(index.records[0]), [...RECORD_FIELDS])
})

test('[UI22][UI23] no withheld claim, number or limitation reaches the UI payload', () => {
  const index = evidenceIndex(raw)
  const payload = JSON.stringify(index)
  for (const field of WITHHELD_FIELDS) {
    assert.equal(payload.includes(`"${field}"`), false, `${field} leaked`)
  }
  for (const record of raw.records) {
    if (record.supports_claim) assert.equal(payload.includes(record.supports_claim), false, `${record.id} claim leaked`)
    for (const value of Object.values(record.study_details || {})) {
      if (typeof value === 'string' && value.length > 3) assert.equal(payload.includes(value), false, `${record.id} study detail leaked`)
    }
  }
  // 登记表里真实出现过的结论性数字，一个都不该出现在界面数据里
  // （「20-20-20」会出现在 E03 的标题里，标题是允许展示的元数据，所以不在下面的清单里）
  for (const fragment of ['20英尺', '每20分钟', '1700', '1500', '15分钟', '30分钟', 'iAUC', '透析']) {
    assert.equal(payload.includes(fragment), false, fragment)
  }
})

test('[UI22] every record keeps its own review state; source_checked is not turned into clinical approval', () => {
  const index = evidenceIndex(raw)
  for (const record of index.records) {
    assert.equal(record.clinicalReviewStatus, 'pending')
    assert.equal(record.sourceCheckStatus, 'source_checked')
    assert.ok(record.id && record.title && record.publisher, record.id)
    assert.ok(record.evidenceType, record.id)
  }
  assert.equal(index.reviewStatus, 'clinical_review_pending')
  assert.equal(JSON.stringify(index).includes('approved'), false)
})

test('[UI21] the index maps the registry fields one to one', () => {
  const index = evidenceIndex(raw)
  index.records.forEach((record, at) => {
    const source = raw.records[at]
    assert.equal(record.id, source.id)
    assert.equal(record.title, source.title)
    assert.equal(record.publisher, source.publisher)
    assert.equal(record.publicationYear, source.publication_year ?? null)
    assert.equal(record.evidenceType, source.evidence_type)
  })
})

test('[UI21] malformed input yields null so the page can show an explanatory empty state', () => {
  for (const bad of [null, undefined, 'text', 42, [], {}, { records: 'E01' }, { records: null }]) {
    assert.equal(evidenceIndex(bad), null, String(bad))
  }
})

test('[UI21] odd records are reduced to safe strings instead of crashing', () => {
  const index = evidenceIndex({
    review_status: 7,
    records: [null, 'x', { id: 3, title: ' 标题 ', publication_year: '2023', study_details: { n: 99 } }],
  })
  assert.equal(index.reviewStatus, '')
  assert.equal(index.records.length, 1)
  assert.deepEqual(index.records[0], {
    id: '', title: '标题', publisher: '', publicationYear: null, evidenceType: '', sourceCheckStatus: '', clinicalReviewStatus: '',
  })
})
