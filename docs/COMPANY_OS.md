# AEGIS Venture Company OS v1.0 — supervised autonomy contract

**Canonical chain:** Founder -> Sina Founder OS (portfolio goals, priorities, budgets, policy) -> existing Company OS (venture manager & work queue) -> Paperclip/Agent Fabric specialized workers -> existing Runway execution -> independent verification -> GitHub PR/CI -> existing Founder OS Cloudflare release -> Receipt -> Founder/Company Floor.

AEGIS Company OS is a **tenant/context** of the existing multi-venture operating system, not another runtime implementation and not a legally separate company. Its scoped repository is Noetfield-Systems/AEGIS. No unauthorized access to secrets, contracts or other company tenants.

## P0 — ISC application research-only hold
AEGIS is in its active ISC application stage and is not priced or offered for sale. This venture-specific rule overrides generic portfolio sales-by-default and paid-pilot instructions for AEGIS only: do not generate or send sales outreach, prices, quotes, proposals, SOWs, invoices, paid-pilot invitations, subscriptions, licences, deposits, checkout or payment links. Permitted external activity is limited to the public synthetic demonstration, published technical evidence, complimentary no-obligation guided research evaluations, independent review and documented feedback. No confidential/private ISC material may be requested through the public path. Reconsider commercialization only after the application stage concludes and a separate Founder decision is recorded. Other Noetfield ventures and their authorized commercial activity remain unaffected.

## Team registry — roles, not staffed human commitments
General Manager: prioritize ISC application readiness, technical evidence and research feedback while the ISC application is active. Product/Design Lead: EN/FR UX and usability; Engineering Lead: code, API, tests, source packaging; AI Assurance Scientist: native metrics and experimental design; Policy SME: source mapping and amendments; Research Engagement Lead: research participant interviews, complimentary guided evaluations and structured feedback only; QA/Independent Verifier: acceptance/negative tests and receipts; Operations/Finance: runway and collected revenue only from reconciled evidence. AEGIS commercial sales and pricing remain on hold.

## WorkPacket schema
id, venture_id='aegis', company_os_id, objective, source_issue_url, owner_role, priority, dependencies, acceptance_criteria[], work_scope[], due_at, budget_limit, auth_scope, evidence_requirements[], target_environment, created_at.
WorkReceipt schema: workpacket_id, source_commit, pr_url, ci_run_url, test_results, verifier_id, verifier_verdict, deployment_id, health_url, evidence_refs[], actual_cost, next_action, blocker, timestamp, signature_ref.

## Daily cycle
1. Read current GitHub state, production health and evidence ledger (with authenticated API only); label each field observed vs assumed.
2. Pick one P0/P1 unblocked issue. Prioritize customer proof, critical ISC gaps and actual implementation before cosmetic backlog.
3. Dispatch to appropriate role with resource budget and acceptance tests.
4. Implement in a scoped branch/PR, run unit/integration/accessibility/i18n/negative tests.
5. Independent QA reads source/results; release via the existing Founder OS Cloudflare workflow; verify canonical URL and state; write receipt; sync to Sina OS.
6. If blocked, log exact cause, alternative owner and next timestamp. Do not infer autonomous success from a schedule or an issue alone.

## Current integration status
Automated context + task specification can be stored here. On 2026-11-13 Railway Automations is unavailable on this connected account. Existing Sina OS dispatch endpoint/auth was not furnished or verified. Thus **autonomous multi-agent coding is not yet wired or proven**. Repository CI/daily operations provide deterministic tracking; they are not equivalent to an AI coding loop.

## AEGIS v3.2 work and evidence continuity (19 Nov 2026)
The single-source design contract is [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). AEGIS public and private website surfaces are EN/FR only; internal Founder communications and planning notes can remain Persian without introducing Persian website routes. The execution of security remediation and officer evidence conversion is tracked in [PR #24](https://github.com/Noetfield-Systems/AEGIS/pull/24) and [Issue #23](https://github.com/Noetfield-Systems/AEGIS/issues/23). Generated Officer Evidence Packs contain actual bounded synthetic computations but **no** independent reviewer, federal applicability approval, TRL5 evidence or commercial receipts. Worker scheduling is not proof of autonomous coding; actual work requires its own GitHub+CI+production receipt.

## Current deployment authority — 6 Dec 2026
Cloudflare is the canonical production target for AEGIS, including the ISC Readiness Studio. Reuse `aegis-public`, `aegis-private-runtime`, the existing Durable Object and the central Founder OS release workflow with its existing GitHub secret references. Never print or copy the master token or recreate the retired Railway service from historical receipts. Railway project inspection returned zero services; old health URL returned 404. Canonical home, login, tour and public demo API returned 200; canonical `/api/health` returned 404. Private authenticated state and browser interactivity were not retested in this review. Continue migration issue #839 and ISC workstream #834; preserve private R2 archives, evidence hashes, existing bindings and application records. Historical Railway evidence remains historical. Cloudflare hosting alone does not establish Canadian sovereign execution or ISC TRL.
