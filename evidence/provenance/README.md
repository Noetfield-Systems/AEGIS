# Verify the signed technical manifest

Source release: 7e9ee12643985a1f232aeb7e6e11983afa839306

Generated: 2026-12-06T02:50:40+00:00

The original GitHub/Sigstore bundle binds the exact technical-evidence-v1.json bytes to the AEGIS main proof-verification workflow. The verification receipt records Rekor transparency-log timestamp 2026-12-06T00:53:25Z. This is independent trust infrastructure for byte and workflow provenance, not independent scientific validation.

- [Signed bundle](https://aegis.noetfield.com/evidence/provenance/technical-evidence.sigstore.json)
- [Original verification receipt](https://aegis.noetfield.com/evidence/provenance/verification.json)
- [Provenance metadata](https://aegis.noetfield.com/evidence/provenance/manifest.json)
- [Technical manifest](https://aegis.noetfield.com/technical-evidence-v1.json)

With GitHub CLI and access to Sigstore trust roots, download the bundle and manifest and run:

    gh attestation verify technical-evidence-v1.json --bundle technical-evidence.sigstore.json --repo Noetfield-Systems/AEGIS --signer-workflow Noetfield-Systems/AEGIS/.github/workflows/public-proof-verification.yml

The signed historical manifest is not a signature of every later public asset or of independent legal conclusions.
