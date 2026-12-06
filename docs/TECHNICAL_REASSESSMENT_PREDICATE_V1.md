# AEGIS technical reassessment predicate v1

The custom predicate URI is this document. An in-toto Statement v1 binds the exact UTF-8 bytes of prior.json and current.json (including trailing newline) with SHA-256 subject digests. The predicate compares the same valid date at two caller-supplied knowledge cutoffs using native bitemporal reconstruction. No signature or timestamp attestation is implied. The supplied artifacts are private by default.

Dispositions: NEW_REVIEW_REQUIRED, REMOVED_REVIEW_REQUIRED, REASSESSMENT_REQUIRED (semantic fields changed), UNRESOLVED_REVIEW_REQUIRED (unchanged but evidence unavailable or authority revoked), RETAIN_TECHNICAL_RESULT (same scoped technical fields, not an approval). Changes to receipt chaining alone are not substantive changes. No legal clearance is implied. This is inspired by VEX impact triage, **not** OpenVEX or a vulnerability statement.

Native authenticated mode `technical-impact-export` takes observations, validOn, previousKnownAt, knownAt, optional context. Its response includes an unsigned statement and exact subject artifact strings. Verify subject bytes separately and use an authorized external signing flow if needed.

Native authenticated mode `oscal-observation-export` takes a bitemporal query, explicit caller-supplied assessmentPlanHref, controlMapping (array of aegisControlId/oscalControlId), and collectedAt (canonical UTC time). Returns OSCAL v1.2.3 assessment-results observation document, without regulatory findings, formal approval or imported plan validation. Caller must independently verify plan/control mapping, timestamp and references. The qualification workflow pins and validates against the published NIST JSON schema; schema validity is not semantic conformance or external customer acceptance.

References: https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md ; https://pages.nist.gov/OSCAL/documentation/schema/assessment-results-layer/assessment-results/ .
