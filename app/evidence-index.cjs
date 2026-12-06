// 科学依据页的数据：从 src/health/data/evidence.json 只取来源元数据。
// supports_claim、study_details、limitations 这些内容在临床审核完成之前不进界面——这个函数根本不读它们。

const RECORD_FIELDS = Object.freeze([
  'id', 'title', 'publisher', 'publicationYear', 'evidenceType', 'sourceCheckStatus', 'clinicalReviewStatus',
])

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function year(value) {
  return Number.isInteger(value) ? value : null
}

// 返回 { reviewStatus, registryVersion, records }；输入不是一份登记表时返回 null，界面显示空状态。
function evidenceIndex(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records)) return null
  const records = raw.records
    .filter((item) => !!item && typeof item === 'object')
    .map((item) => ({
      id: text(item.id),
      title: text(item.title),
      publisher: text(item.publisher),
      publicationYear: year(item.publication_year),
      evidenceType: text(item.evidence_type),
      sourceCheckStatus: text(item.source_check_status),
      clinicalReviewStatus: text(item.clinical_review_status),
    }))
  return {
    reviewStatus: text(raw.review_status),
    registryVersion: text(raw.registry_version),
    records,
  }
}

module.exports = { evidenceIndex, RECORD_FIELDS }
