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

## November baseline — historical proposed validation plan (superseded where demonstrated below)

1. **Use context:** identify a representative organization, its AI inventory, intended decision consequence, its access policies and named environment operator.
2. **Authoritative policy:** archive complete source text/PDF, effective date and section identifiers; independent policy expert must sign exact applicability and controls.
3. **Independently labelled impact dataset:** freeze case IDs, input sources and blind expert labels; register protocol before reviewing predictions. Include negative/edge cases, class imbalance and false-negative cost.
4. **Manual baseline:** run the same inputs and output contract manually with time/quality logs, blinded to AEGIS predictions. Disclose all failed and excluded cases. Any competitor comparison requires permission and equivalent scope.
5. **Statistical reporting:** report TP/FP/TN/FN, precision, recall, specificity, Wilson uncertainty with independence caveat, per-case latency, system/resource consumption and variance across scenarios.
6. **Distinct authorized reviewer:** independently authenticated reviewer decision and exact binding to source/input/metric receipts; test tamper and revoked credential cases.
7. **Data controls:** distinct tenants, negative authorization tests, retention/deletion, encrypted backups and an actual restore rehearsal; choose a suitable private or Canadian deployment for the actual requirements.
8. **Validation:** named people/title/date, independent rerun log, code SHA, host and dependency versions, replay receipts and a clearly stated environment fidelity justification.

## Claim matrix (historical November baseline — not current qualification)

- TRL5 formally/independently substantiated: **NO**.
- E1–E6 fully verified: **0/6**; implementation is **partial on every essential outcome**.
- Independently signed expert mappings: **none verified**.
- External labelled truth set and blind review: **none verified**.
- State-of-the-art superiority (Q3b): **not measured**.
- Actual partner/site, contract authorization and real client pilot: **not verified**.

**Historical November Q2/Q3 guidance (superseded by December qualification below):** This dossier supported reporting of completed R&D and a research-validation plan. It does not authorize stating TRL5, guaranteed eligibility or superiority over IBM/Credo/Microsoft/ModelOp. The Founder should verify any formal programme interpretation against official amendments before submission.


## 2026-12-04 qualification update — supersedes the November baseline for completed capabilities

Official [ISC TRL scale](https://ised-isde.canada.ca/site/innovative-solutions-canada/en/isc-technology-readiness-level-scale) distinguishes component-level integration/validation in simulation (TRL5) from a near-target system prototype demonstrated in simulation (TRL6). The [SSC challenge](https://www.ised-isde.canada.ca/site/innovative-solutions-canada/en/artificial-intelligence-ai-decision-making-process-visibility-traceability-and-compliance-governance) accepts TRL5–9 and requests methods, objectives, data, validation environment and performer roles. CanadaBuys solicitation and amendments prevail. Actual government field operation is not required at TRL6; the key issue is representative near-target functionality and stress conditions.

**Engineering self-assessment, not a certificate:** defensible TRL5 for the proposed integrated assurance technology, with stronger TRL6 evidence for the bounded institutional prototype. Do not assert full-scope TRL6 without substantiating near-target representativeness across essential outcomes. No optional technical improvement is a mandatory submission prerequisite.

| Qualification dimension | Executed evidence | Boundary |
|---|---|---|
| E1 continuous alignment | Preserved official old/current directive and public register captures; candidate interpretation, affected systems, historical native reevaluation, revocation | Expert applicability and semantic/effective-date adjudication incomplete |
| E2 interoperability | Real GitHub REST evidence and PROV-O readback; actual trained scikit-learn model exchanged as ONNX, separate ONNX Runtime execution; authenticated AEGIS native reassessment and provenance export | Public Iris, not government decision context; no Canadian sovereign service or independently attested external organization |
| E3 governance data access | Tenant RBAC, frozen authorization 8/8, runtime startup qualification 18/18, persistent SQLite volume recovery | Named simulated roles, not actual departmental SSO; PR75 delegated journal retention and isolated expiry deletion demonstrated; comprehensive backup/log erasure and residency unverified |
| E4 versioned assessments | Source-bound mappings, five-state controlled findings, preserved historical receipts; 12/12 frozen controlled cases; PR75 five-source authority handling with two simulated approvals and three contextual abstentions | Internally frozen constructed labels, not independent legal labels for all instruments |
| E5 oversight | Assignment, failed native result, escalation, reassignment, correction, authorized closure, bilingual report and abrupt restart readback | Simulated named roles, caller-supplied evidence refresh not externally attested |
| E6 native risks | Actual classifier/calibration, data/output metrics; 216 optimized timed measurements (72 matched triplets), 72/72 full-recomputation wins, 9/72 incremental wins | Constructed workloads; no commercial comparator superiority or actual human time savings |

### Reproducible configuration and release receipts

- Institutional source-linked + remediation + external operational demonstration: merged main 6ff06a7fa0667e123d2b60a189df92bcb02c7775; isolated Node 22 service, SQLite in temporary DATA_DIR, loopback HTTP, named analyst/reviewer/viewer credentials, distinct tenants, actual archived/current official source bytes, four public inventory contexts, hypothetical threshold, abrupt SIGKILL and restart; 12 stages. [Raw evidence](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47436014940/artifacts/15894392649). External operational receipt sha256:b7e06ebdfed6382d5b0c25ea47c071fe14766a873aac707f8f46a6f6c5842246. Actual production startup 18/18 and frozen auth 8/8 at Railway deployment 3822c0aa-8df5-442c-8f9b-38560628b631. Canonical public Worker was not synchronized at last owner readback; do not claim public release qualification.
- Mainstream ML exchange: PR73 merged 214ee0ad714a6b7266c81865a70dbb36940062b5; qualified branch 1fbac24f0c9685afc662d2d891e593a09b0c3f84; Python 3.11.18, scikit-learn 1.6.1, ONNX 1.17.0, skl2onnx 1.19.1, ONNX Runtime 1.22.1 CPU, Node 22, 150 public non-federal Iris observations, stratified 105 training / 45 holdout, exact label agreement 45/45, max probability difference 1.0681772771858888e-7. Evaluated model accuracy 0.60, recall 0.20, Brier 0.197859 (not AEGIS accuracy); NOT_MET under both simulated thresholds 0.70 and 0.90, revoked UNABLE_TO_DETERMINE. [Raw model, dataset, output and reconstruction receipts](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47438570447/artifacts/15896408278). Receipt sha256:4ecdd32eb9d8140118959fa78c4bdfd378841c19e2e32de71ab3ee92f25f433a. No independent organization or government operation.
- Practitioner study: [protocol](PRACTITIONER_VALIDATION_PROTOCOL.md); [frozen packet](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47438570447/artifacts/15896313650); 12 prior controlled cases, 3 exact public AIA source files, two counterbalanced groups, identical response contract, actual participant active time captured by monotonic timer, separate reviewer scoring. Packet sha256:435a1027abd66ee50e7958ac823b0d925f8e912f4444e87fd645592ed2ea7802; reference sha256:d650e0679b2ed94e29e2c432c11800547c1c195ca44ffdc1a51f9e339086045b. Zero participant observations; no independent human productivity or legal interpretation claim.

Targeted remaining work: authorized Canadian sovereign model endpoint or customer-approved Canadian-hosted portable runtime, verified location/control, actual model and output identity, representative task labels and external readback; independent expert source/applicability cases; consenting practitioner sessions; complete canonical public release through existing authorized owner. These are advancement activities, not invented ISC eligibility gates.

## December 4 — PR75/76 qualification closeout

- PR75 merged at 5c14cf403f0152580808364569afa61bc214a680. [Institutional qualification](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47441688164) completed 14 stages in the existing isolated environment. Receipt sha256:fc1e5045db8982d9e17c2d6ca8db91ac33ce63b855a8feec8d4d363e69475f4b. Policy on Service and Digital and Directive on Automated Decision-Making: named simulated reviewer technical approvals; AIA, AI Strategy and AI Ethics contextual sources: abstention. All five legal applicability states UNDETERMINED. These are captured-source tests, not complete legal coverage or independent expert labels.
- Organization-delegated explicit whole-journal retention: export hash and policy revision validated, unauthorized viewer and other-tenant export denied, legal hold and unexpired deletion denied. Actual expired-journal deletion verified separately in isolated SQLite. No production data deleted; no backup/log erasure or Canadian residency demonstrated.
- PR68 and PR70 together comprise 432 timed measurements, two grids of 216; constructed inputs, 12 conditions per grid, six matched triplets per condition. They are not independent real-world systems. PR70: 72/72 wins against full recomputation, 47.3–52.2% lower condition-median elapsed time; 9/72 wins against matched incremental but 0.37–6.53% higher condition medians. Cross-run CPU environments differ; no controlled causal estimate of improvement. Earlier slower 412-record comparison and all negative findings retained.
- Exact-main PR76 commit 3671fa1ba0f4b3fc1003eb81c1160f5e3a1e9572, [run 47447156488](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47447156488): 169 core + 4 additional tests passed. Signed-out canonical public manifest comparison failed; PR76 static presentation does not alter maturity. This deployment defect is not an ISC TRL requirement.
- TRL5 remains the supported self-assessment for the full proposed innovation; near-target bounded prototype evidence is substantial but sovereign AI exchange and relevant-scope representativeness remain unestablished. Do not delay an otherwise eligible submission for optional TRL6, independent practitioner observations or public synchronization. Existing frozen practitioner protocol is ready; no actual participant outcomes established.

## PR78 — actual external model identity refresh and release qualification

Merged main fc36a1618ba2e6eeca2301a7f24aafcfeb51f921; final qualified branch b69edb6f969ab7d12e6a4965f1484279f3e447af. [Exact final branch external exchange](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47452974791), [raw artifact](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47452974791/artifacts/15903801107). Independently reconstructed receipt sha256:3b5948a6a047e81bee4ca670daffc150cc1ff714748ac64fbacacef728e891e7. Actual distinct trained logistic model, same non-federal public Iris original holdout (45 rows), derived subset (30 rows), not independent dataset. Model accuracies 0.60 / 0.555556 / 0.833333; all below simulated .90 control threshold. Seven lifecycle events: original NOT_MET, stale replacement UNABLE_TO_DETERMINE, refreshed replacement NOT_MET, stale cohort UNABLE_TO_DETERMINE, refreshed cohort NOT_MET, revoked UNABLE_TO_DETERMINE, restored NOT_MET. Actual digest binding and separate-process replay, three stale/revoked findings fail closed. These are evaluated-model metrics, not AEGIS accuracy or independent human/competitive performance. No verified Canadian sovereign model hosting or TRL7 operational external organization.

[Final branch core and browser verification](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47452974750) passed 173 core + 4 additional tests and EN/FR Chromium; all five branch workflows successful. Railway deployment 9d943574-6b36-480f-ae2e-26fa44549db8 SUCCESS exact merged main, startup 18/18 and authorization 8/8. [Exact-main verification](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47455743695) passed 173+4 and Chromium, failed signed-out public canonical manifest comparison only. Preserve limitation until public owner synchronizes. Full-scope TRL5 self-assessment remains supported; pursue TRL6 and actual TRL7 demonstration immediately and concurrently with application completion. No optional gate; no practitioner outcomes or official submission receipt established.

## December 5 — integrated model lifecycle and public release reconciliation (PR80–83)

- PR80 merged at 4d371622472eb652b83f529150f3e4819af0d9fe. [Exact branch institutional qualification](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47460757988) succeeded at b7d49ccfc42f88fe25a6a7f95686d072c5827f49; [raw artifact](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47460757988/artifacts/15907285449). Sixteen stages in one simulated institutional tenant reuse the frozen PR73/78 model/data/output artifacts and independently reconstruct native reassessment, all seven model identity lifecycle events, and post-restart readback. Institutional log records 81 candidate changed clauses (not adjudicated obligations), one changed technical control, four constructed affected systems, two reexecuted historical assessments, two pending active/planned assessments, one changed technical finding, human review outstanding and regulatory status UNABLE_TO_DETERMINE. External model integration receipt sha256:df6071cda7e0261a9f03faa9cff443fee8823d502b0aaf6c19fcd14590d8dce4. No fresh external inference benchmark or independent human observation; receipt explicitly records trl6Established=false.
- PR81–83 extend the existing runtime with portable SQLite Durable Object persistence, bounded source export and hash-bound migration readback. This is engineering support for portability, not proof of production cutover, Canadian residency or a separate competitive advance.
- [Exact-main PR83 verification](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47478912423) at 60dac0625f76ecfcd0098ec1cc220489dff11364 succeeded: 175 core + 4 additional tests, 12 public HTTP assets, six browser journeys, public manifest and technical evidence equality with source. This supersedes the historical canonical manifest mismatch. The signed-out receipt expressly states deployed_commit_verified=false and customer_submission_attempted=false; no private runtime or payment acceptance inferred.
- Current full-scope engineering self-assessment remains TRL5; the bounded near-target simulation is stronger, not a certificate. Continue full-scope TRL6 and operational TRL7 qualification; neither an optional maturity upgrade, sovereign endpoint nor practitioner results are an additional submission prerequisite. No procurement score, government acceptance or submission receipt is claimed.
