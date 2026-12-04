# AEGIS — TRL & Independent Scientific Evidence Dossier v3.2

**Date:** 19 Nov 2026 · **Classification:** in-progress self-assessed experimental dossier · **Not a TRL certificate**.

## Proposed integrated technology

AEGIS combines source-cited policy obligation references, a versioned control-impact compiler, first-party data/classifier/output measurements, historical assessment replay, governed lifecycle actions, operator review journal, and evidence receipts. The experimental path runs in one Node 22 service on Railway. The public and private demos use **synthetic** input; the deployed service is not a representative Government of Canada operational environment.

## Technical method actually executable

Run `node scripts/officer-evidence-pack.mjs` twice and compare bytes. `test/officer-evidence-pack.test.mjs` asserts all essential-outcome claims remain partial; `test/security-remediation.test.mjs` covers logout revocation, lockouts and CSV formulas; `test/server.integration.test.mjs` covers authentication, bounded native evaluation, export, source and finding provenance. Save CI commit SHA, job logs, Node version, schema, exact fixture digests, tool versions, invalid cases and report/receipt artifacts for each execution.

## Experimental observations (not population performance)

| Experiment | Existing synthetic observation | Scientific limitation |
| --- | --- | --- |
| Impact selection | 8 labelled cases, TP=3, FP=1, TN=3, FN=1; precision = recall = 0.75 | Labels deliberately synthetic and not independently audited; small correlated sample |
| Integrated replay | Changed controls 2; impacted systems 1; original assessment replayed 1; changed technical findings 2 | Controlled fixed fixtures, not real federal applicability |
| Lifecycle | A completed assessment replay plus distinct in-progress/planned reassessment handling | Technical planning not an authorized real-world case workflow |
| Review journal | Hash-linked comments under one authenticated administrator | No per-person independent reviewer identity or external signature |
| Security | New revocable session model, scoped rate guard, CSV hardening, negative tests | Single-instance implementation; not multitenant enterprise IAM, penetration test or recovery proof |
| Deployment | GitHub CI + Railway app/volume + web demo | Railway `sfo` is **not** proof of Canadian data residency, Canadian federal authorization, or representative pilot |

## Evidence required for a defensible current TRL claim

1. **Use context:** identify a representative organization, its AI inventory, intended decision consequence, its access policies and named environment operator.
2. **Authoritative policy:** archive complete source text/PDF, effective date and section identifiers; independent policy expert must sign exact applicability and controls.
3. **Independently labelled impact dataset:** freeze case IDs, input sources and blind expert labels; register protocol before reviewing predictions. Include negative/edge cases, class imbalance and false-negative cost.
4. **Manual baseline:** run the same inputs and output contract manually with time/quality logs, blinded to AEGIS predictions. Disclose all failed and excluded cases. Any competitor comparison requires permission and equivalent scope.
5. **Statistical reporting:** report TP/FP/TN/FN, precision, recall, specificity, Wilson uncertainty with independence caveat, per-case latency, system/resource consumption and variance across scenarios.
6. **Distinct authorized reviewer:** independently authenticated reviewer decision and exact binding to source/input/metric receipts; test tamper and revoked credential cases.
7. **Data controls:** distinct tenants, negative authorization tests, retention/deletion, encrypted backups and an actual restore rehearsal; choose a suitable private or Canadian deployment for the actual requirements.
8. **Validation:** named people/title/date, independent rerun log, code SHA, host and dependency versions, replay receipts and a clearly stated environment fidelity justification.

## Claim matrix (current)

- TRL5 formally/independently substantiated: **NO**.
- E1–E6 fully verified: **0/6**; implementation is **partial on every essential outcome**.
- Independently signed expert mappings: **none verified**.
- External labelled truth set and blind review: **none verified**.
- State-of-the-art superiority (Q3b): **not measured**.
- Actual partner/site, contract authorization and real client pilot: **not verified**.

**Use in Q2/Q3:** This dossier supports honest reporting of completed R&D and a clear research-validation plan. It does not authorize stating TRL5, guaranteed eligibility or superiority over IBM/Credo/Microsoft/ModelOp. The Founder should verify any formal programme interpretation against official amendments before submission.


## 2026-12-04 qualification update — supersedes the November baseline for completed capabilities

Official [ISC TRL scale](https://ised-isde.canada.ca/site/innovative-solutions-canada/en/isc-technology-readiness-level-scale) distinguishes component-level integration/validation in simulation (TRL5) from a near-target system prototype demonstrated in simulation (TRL6). The [SSC challenge](https://www.ised-isde.canada.ca/site/innovative-solutions-canada/en/artificial-intelligence-ai-decision-making-process-visibility-traceability-and-compliance-governance) accepts TRL5–9 and requests methods, objectives, data, validation environment and performer roles. CanadaBuys solicitation and amendments prevail. Actual government field operation is not required at TRL6; the key issue is representative near-target functionality and stress conditions.

**Engineering self-assessment, not a certificate:** defensible TRL5 for the proposed integrated assurance technology, with stronger TRL6 evidence for the bounded institutional prototype. Do not assert full-scope TRL6 without substantiating near-target representativeness across essential outcomes. No optional technical improvement is a mandatory submission prerequisite.

| Qualification dimension | Executed evidence | Boundary |
|---|---|---|
| E1 continuous alignment | Preserved official old/current directive and public register captures; candidate interpretation, affected systems, historical native reevaluation, revocation | Expert applicability and semantic/effective-date adjudication incomplete |
| E2 interoperability | Real GitHub REST evidence and PROV-O readback; actual trained scikit-learn model exchanged as ONNX, separate ONNX Runtime execution; authenticated AEGIS native reassessment and provenance export | Public Iris, not government decision context; no Canadian sovereign service or independently attested external organization |
| E3 governance data access | Tenant RBAC, frozen authorization 8/8, runtime startup qualification 18/18, persistent SQLite volume recovery | Named simulated roles, not actual departmental SSO; residency/retention/deletion coverage requires full target validation |
| E4 versioned assessments | Source-bound mappings, five-state controlled findings, preserved historical receipts; 12/12 frozen controlled cases | Internally frozen constructed labels, not independent legal labels for all instruments |
| E5 oversight | Assignment, failed native result, escalation, reassignment, correction, authorized closure, bilingual report and abrupt restart readback | Simulated named roles, caller-supplied evidence refresh not externally attested |
| E6 native risks | Actual classifier/calibration, data/output metrics; 216 paired optimized workload observations, 72/72 full-recomputation wins, 9/72 incremental wins | Constructed workloads; no commercial comparator superiority or actual human time savings |

### Reproducible configuration and release receipts

- Institutional source-linked + remediation + external operational demonstration: merged main 6ff06a7fa0667e123d2b60a189df92bcb02c7775; isolated Node 22 service, SQLite in temporary DATA_DIR, loopback HTTP, named analyst/reviewer/viewer credentials, distinct tenants, actual archived/current official source bytes, four public inventory contexts, hypothetical threshold, abrupt SIGKILL and restart; 12 stages. [Raw evidence](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47436014940/artifacts/15894392649). External operational receipt sha256:b7e06ebdfed6382d5b0c25ea47c071fe14766a873aac707f8f46a6f6c5842246. Actual production startup 18/18 and frozen auth 8/8 at Railway deployment 3822c0aa-8df5-442c-8f9b-38560628b631. Canonical public Worker was not synchronized at last owner readback; do not claim public release qualification.
- Mainstream ML exchange: PR73 merged 214ee0ad714a6b7266c81865a70dbb36940062b5; qualified branch 1fbac24f0c9685afc662d2d891e593a09b0c3f84; Python 3.11.18, scikit-learn 1.6.1, ONNX 1.17.0, skl2onnx 1.19.1, ONNX Runtime 1.22.1 CPU, Node 22, 150 public Iris observations, stratified 105 training / 45 holdout, exact label agreement 45/45, max probability difference 1.0681772771858888e-7. Native accuracy 0.60, recall 0.20, Brier 0.197859; NOT_MET under both simulated thresholds 0.70 and 0.90, revoked UNABLE_TO_DETERMINE. [Raw model, dataset, output and reconstruction receipts](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47438570447/artifacts/15896408278). Receipt sha256:4ecdd32eb9d8140118959fa78c4bdfd378841c19e2e32de71ab3ee92f25f433a. No independent organization or government operation.
- Practitioner study: [protocol](PRACTITIONER_VALIDATION_PROTOCOL.md); [frozen packet](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47438570447/artifacts/15896313650); 12 prior controlled cases, 3 exact public AIA source files, two counterbalanced groups, identical response contract, actual participant active time captured by monotonic timer, separate reviewer scoring. Packet sha256:435a1027abd66ee50e7958ac823b0d925f8e912f4444e87fd645592ed2ea7802; reference sha256:d650e0679b2ed94e29e2c432c11800547c1c195ca44ffdc1a51f9e339086045b. Zero participant observations; no independent human productivity or legal interpretation claim.

Targeted remaining work: authorized Canadian sovereign model endpoint or customer-approved Canadian-hosted portable runtime, verified location/control, actual model and output identity, representative task labels and external readback; independent expert source/applicability cases; consenting practitioner sessions; complete canonical public release through existing authorized owner. These are advancement activities, not invented ISC eligibility gates.
