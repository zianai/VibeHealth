# Phase04 接口与回执协议 v1
状态：草案；上游 Phase02/04-EVENT-CONTRACT.md 与 Phase03/02-EVENT-BRIDGE.md 为规范基线。真实代码接口必须核查，禁止默默改变上游语义。

## 1. Ports
HealthPort: readSnapshot() -> {revision, session_id, mode, candidates, controlsSynchronized, registryVersion}; explain(candidateId) -> verified explanation; submit(event) -> explicit accepted/rejected. ContextPort: readSnapshot() -> Phase03 ContextSnapshot + controller generation, session id, revision, current clock validity, relevant control flags. Snapshot shape is proposed adapter, not claimed upstream API. Revisions must be monotonic within session. If unavailable use tested adapter or block real integration. Both ports read current state immediately before reserving/display/ack/receipts. No local shadow medical rules. Gate uses current health + context + channel consent + review. The scheduler cannot construct a medical candidate or use unknown/false eligibility.
SharedEventWriter: owns same sequence/ID allocation as Phase03 bridge and same live reducer serialization; scheduler may request only allowed offer/receipt events, cannot independently mint seq. For session-end use upstream verified control path, no post-end receipts. Rejected event blocks auto presentation until explicit resync. No replay old events across sessions. Dedup id+payload, conflicting duplicates rejected. Source scheduler for mechanical lifecycle; user_control for explicit UI operation; user_self_report for explicit action; quality inferred/self_reported as applicable. Synthetic only in test.

## 2. Offer contract
```json
{"schema_version":1,"intervention_id":"synthetic-offer-A","session_id":"synthetic-session-A","generation":2,"health_revision":18,"context_revision":37,"kind":"automatic","candidate_ids":["R02.MOVEMENT_BREAK/synthetic-session-A/episode-1","R01.EYE_LOOK_AWAY/synthetic-session-A/episode-1"],"primary_candidate_id":"R02.MOVEMENT_BREAK/synthetic-session-A/episode-1","template_id":"MOVE_WITH_EYE","channel":"pet","reason_codes":["ELIGIBLE_CURRENT","MERGED_COMPATIBLE"],"created_monotonic_ms":1800000,"reservation_token":"synthetic-token-A","allowed_actions":["accept","snooze","skip","why"],"mode":"prototype"}
```
All values above are fixtures. Rule/version/registry/explanation references must come from approved upstream and display fields may not reveal unapproved numerical guidance. Presenter receives sanitized view only (not raw context or settings). On production bridge validate envelope and allowlist. `Presenter.reserveAndShow(view, token, gateCheck)` can decline if closed, must gate right before visible; `visibleAck` exact token/session/intervention/channel, actual shown boolean, monotonic time. `hide(token, reason)` idempotent; one channel only. Never count dispatch request or fake ack as real visible. If a display really occurs after invalidation, retract immediately, log bounded anomaly and do not write invalid upstream event. Actual UI and on-screen validation Phase05; fake presenter for Phase04 only. Reserve timer <=2s; timeout retract and do not claim shown. No retries without new valid user/episode conditions.

## 3. Scheduler lifecycle and receipts
| local event | upstream event | effect |
|---|---|---|
| RESERVE | none | one slot + generation token, freeze IDs |
| VISIBLE_ACK valid and actual shown | OFFERED {intervention_id,candidate_ids,occurrence_id?} | count automatic offer, start visible TTL |
| USER_ACCEPT | ACCEPTED {intervention_id} | no health completion |
| USER_START_TIMER | TIMER_STARTED {intervention_id,timer_id,duration_ms} | validated current action timer only |
| TIMER_ELAPSED | TIMER_FINISHED {intervention_id,timer_id} | timing only; no health action |
| USER_SNOOZE | SNOOZED {intervention_id,duration_ms} | new display opportunity, no exposure reset |
| USER_SKIP / DISMISS | SKIPPED / DISMISSED {intervention_id,scope=offer/today} | close current, no health action |
| TTL elapsed | EXPIRED {intervention_id,reason} | close, no completion |
| invalidated | CANCELLED {intervention_id,reason} if accepted upstream + legal stream | gate closed first; no stale receipt |
| USER_REPORT | ACTION_REPORTED {action_id,action_kind,attributes,intervention_id?} | explicit user assertion only; upstream decides rule effects |
| feedback | none | explicit optional session preference only; no health effect |
| user changes setting | SETTINGS_CHANGED via authoritative settings port | user-approved valid override; no model write |
Manual requests are user-originated separate flow. Manual generic presentation without an authoritative candidate never sends OFFERED (upstream requires a candidate); may route explicit permitted independent health action via tested live/control port. Do not fake an eligibility candidate or reopen closed session just to emit. Preview/test never counts as real offer or report. Distinguish `timer ended` from `action reported`; early stop cannot report elapsed as movement duration. Use current review and safety gate on explain/timer/action. A manual action assertion after a timer is separate explicit interaction; never generated by model, presenter ack or clock.

## 4. Action report example
```json
{"action_id":"synthetic-action-1","action_kind":"walking","attributes":{"duration_ms":null,"offscreen_confirmed":true},"intervention_id":"synthetic-offer-A"}
```
Unknown stays null; do not invent duration, distance, drink volume or count. Confirm separate actions only if explicit; submit one action per independent action id and do not duplicate volume/time when mapped to multiple rules. Validate allowed attributes from actual upstream. Walking+offscreen confirmation cannot imply far gaze, drinking or extended eye rest. If report rejected surface only appropriate user-facing non-blaming error, do not display as saved. User can leave without confirming. Pause or revocation blocks collection; explicit manual flow must comply with upstream consent and control-channel contract. No clinical assessment derived from feedback.

## 5. Phase05 view model draft
`CompanionView`: schema, presentation status, sanitized template id/slots, primary action, optional secondary suggestions, allowlisted buttons, timer remaining (timing only), reason summary, evidence availability, channel, non-sensitive errors. Actual values unknown -> null. No health score or diagnostic urgency. `onAction` contains typed action, token/session, action_id; stale UI callbacks dropped. Focus/quiet retract unsolicited offer, stop/lock/revoke invalidates timer and queued ops; manual privacy control always accessible. Display rationale only from HealthPort.explain; preserve review status and limitations. Phase05 must connect actual desktop shell, measure visible ack, keyboard accessibility, click-through, settings/retention and legacy migration, single startup orchestrator; not required now.
