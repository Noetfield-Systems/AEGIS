# AEGIS — developer access / accès développeur

Source release: 7e9ee12643985a1f232aeb7e6e11983afa839306

Generated: 2026-12-06T02:50:40+00:00

Remote Streamable HTTP MCP: https://aegis.noetfield.com/mcp. No token is needed for the three public read-only synthetic tools: get_public_assurance_scenario, get_public_evidence_receipt, get_public_reassessment_queue. Current verified legacy handshake uses protocol 2025-11-25. Discover using initialize then tools/list; use Accept: application/json, text/event-stream and Content-Type: application/json. The descriptor is supplied for discovery only, not evidence of official registry listing.

- [OpenAPI](https://aegis.noetfield.com/openapi.json)
- [Server descriptor](https://aegis.noetfield.com/.well-known/server.json)
- [Public result](https://aegis.noetfield.com/api/public/demo)

FR : Le serveur MCP public est en lecture seule. Les outils renvoient uniquement les scénarios fictifs et leurs preuves; aucune opération privée authentifiée n'est exposée.
