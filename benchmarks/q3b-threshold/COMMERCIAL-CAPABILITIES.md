# Commercial capability documentation and trial terms
Review date: 2026-12-05 (Vancouver). Documentation-only; not an executed commercial comparison. YES means explicit documentation of the scoped feature, NO means explicit exclusion, UNCLEAR means insufficient evidence for the exact scenario. Do not equate UNCLEAR with absence. IBM direct page retrieval failed; indexed official IBM documentation excerpts were available. Microsoft pages directly retrieved. 
Sources:
I1 https://www.ibm.com/docs/en/watsonx/saas?topic=components-regulatory-compliance-management-solution
I2 https://www.ibm.com/docs/en/watsonx/w-and-w/2.4.x?topic=solution-regulatory-compliance-management-workflows
I3 https://www.ibm.com/docs/en/watsonx/saas?topic=components-object-types
I4 https://www.ibm.com/docs/en/watsonx/saas?topic=watsonxgovernance-plans
M1 https://learn.microsoft.com/en-us/purview/compliance-manager-assessments
M2 https://learn.microsoft.com/en-us/purview/compliance-manager-improvement-actions
M3 https://learn.microsoft.com/en-us/purview/compliance-manager-create-template
M4 https://learn.microsoft.com/en-us/purview/compliance-manager-assessments-custom

| Capability | IBM | Purview |
|---|---|---|
| Map use cases/controls to regulations | YES I1,I3; RCM mapping | YES M1,M3; template/control mapping |
| Regulatory change record and workflow | YES I2,I3; rules trigger change records | YES M1; pending update acceptance/defer |
| Reassessment/control testing | YES I2,I4 at documented RCM workflow level; arbitrary native model threshold replay UNCLEAR | YES M2 for eligible actions; arbitrary native model threshold replay UNCLEAR |
| Identify exact affected AI system IDs for threshold edit | UNCLEAR I1,I2 | UNCLEAR M1,M2; control mapping updates not AI-system impact proof |
| Distinguish expired evidence vs failed control as separate assessment outcomes | UNCLEAR I2,I3 | UNCLEAR M2; manual/automatic test status does not establish expiry semantics |
| Effective-time AND knowledge-time reconstruction | UNCLEAR I2,I3 | UNCLEAR M1; export is snapshot at export, not demonstrated retrospective query |
| S01 threshold change with native model evaluation | UNCLEAR I2,I4 | UNCLEAR M1,M2 |
| S02 clause added | YES I1,I3 for mapped requirements, exact selective impact UNCLEAR | YES M3,M4 for adding controls, exact selective AI impact UNCLEAR |
| S03 clause removed | UNCLEAR I2,I3 for retirement/history semantics | UNCLEAR M1,M4 for historical retired-control reconstruction |
| S04 renumbering with semantic identity continuity | UNCLEAR I1,I3 | UNCLEAR M1,M3 |
| S05 model swap and old evidence identity mismatch | UNCLEAR I1,I4 | UNCLEAR M1,M2 |
| S06 cohort swap and old evidence identity mismatch | UNCLEAR I1,I4 | UNCLEAR M1,M2 |
| S07 evidence expiry | UNCLEAR I2,I3 | UNCLEAR M2 |
| S08 evidence revocation | UNCLEAR I2,I3 | UNCLEAR M2 |
| S09 bilingual clause equivalence/change | UNCLEAR I1,I2 | UNCLEAR M3 |
| S10 retroactive effective-date correction | UNCLEAR I2,I3 | UNCLEAR M1 |
| Microsoft-supplied automatic template updates to custom control mappings | not applicable | NO M1 explicitly excludes custom templates from those mapping updates; existing improvement-action updates can still apply |

No negative competitor exclusivity claim. No actual IBM/Purview result per scenario; NOT RUN.

## Trial-account terms and Founder decision
IBM trial entry: https://dataplatform.cloud.ibm.com/registration/stepone?context=wx&preselect_region=true . Trial signup requires terms acceptance. IBM Cloud terms https://cloud.ibm.com/docs/overview/terms-of-use?topic=overview-terms (last updated 2026-08-26) specify general Cloud Service Description, service-specific descriptions and account-country-specific base agreements; Free/Lite and Canada PayGo can differ. RCM included in Risk and Compliance plans per I4, entitlement in trial not established. Exact trial-specific service entitlement and benchmark publication terms UNCLEAR. Do not assume trial allows competitive publication. No account created, terms accepted or money spent.
Microsoft trial https://learn.microsoft.com/en-us/purview/purview-compliance-manager-assessments-trial describes premium template trial for commercially licensed Compliance Manager organizations, with authorized administrative roles; entitlement and actual agreement not verified. Universal Online Services terms https://www.microsoft.com/licensing/terms/product/ForOnlineServices/all , Competitive Benchmarking section: competitive providers waive their own competitive use/benchmark restrictions and, upon Microsoft request following disclosure, must provide replication information and access to their competing products for reciprocal tests and disclosure. This is conditional, not an unconditional publication authorization. Exact governing agreement and trial conditions must be confirmed; Sina decides whether those obligations are acceptable. No trial activated.
