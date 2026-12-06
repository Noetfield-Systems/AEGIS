# Recheck semantic alignment and temporal exchange

Source release: 7e9ee12643985a1f232aeb7e6e11983afa839306

Generated: 2026-12-06T02:50:40+00:00

Run the standalone Python 3.9+ verifier with no login, tokens or dependencies. It reads the canonical index and exact public files; checks original artifact byte hashes, fixed receipt anchors, 206 controlled matches per method, prior/current technical findings, in-toto subject digests and OSCAL bytes. This rechecks archived results and integrity; it does not run model inference or establish independent scientific labels. Original experiments: [semantic alignment](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47592952554) and [temporal exchange](https://github.com/Noetfield-Systems/AEGIS/actions/runs/47595679699). Immutable experiment source: [alignment](https://github.com/Noetfield-Systems/AEGIS/blob/4a17b9da9bdfd11a0f84e20f6e127743fa7bdf8b/scripts/compare-semantic-directive-alignment.py), [institutional journey](https://github.com/Noetfield-Systems/AEGIS/blob/756b4b17bfde2def20dd3dd569ed839dffe2b57d/scripts/institutional-source-replay.mjs).\n\n```sh\ncurl -fsS https://aegis.noetfield.com/evidence/archive/verify-temporal-semantic.py -o verify-temporal-semantic.py\npython3 verify-temporal-semantic.py\n```
