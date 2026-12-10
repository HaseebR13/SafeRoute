# Acceptance checks

| Requirement | Expected result | Reproducible check | Evidence |
| --- | --- | --- | --- |
| FR-01–04, role access | Driver and hospital see their linked resources. Disabled accounts lose access. | `tests/Check-Access.ps1`, `tests/workflow.py` | 41 recorded Windows access checks. December Linux SQLite workflow passed. |
| FR-05–12, case entry and priority | A valid severity 4 case is queued. Higher severity precedes lower severity and equal cases keep arrival order. | `tests/SafeRoute.Checks`, `tests/workflow.py` | December runs passed. |
| FR-05–12, reservation contention | Two confirmed requests compete for the same last bed. Exactly one succeeds and the other gets 409. | `tests/dispatch_load.py` | November capacity trial, [workload and counts](DISPATCH_LOAD.md). |
| FR-13–25, route and interval | Both algorithms return minimum travel time on open directed edges. An invalid interval is rejected. | `tests/SafeRoute.Checks`, `tests/browser.cjs` | 40 routing checks and browser interval validation passed in December. |
| FR-27–32, speed model | Admin selection is saved. Forecast failure falls back to stored speeds. | `tests/browser.cjs`, `tests/workflow.py` | Model application and fallback covered by December runs. |
| FR-33–45, handoff | A decline restores the bed and keeps the unit. Acceptance allows transport. Closure releases the unit. | `tests/workflow.py`, `tests/browser.cjs` | December workflow and multi-session handoff passed. |
| FR-46–49, communications | Analytics displays measured simulation results. Classroom evidence shows packets reach the ambulance before and after failure. | `network/network_lab.py`, `tests/packet_topology.py`, manual lab | Synthetic report and topology are supplied. Classroom packet traces remain open. |
| FR-50–52, history | A confirmed choice and reason survive restart. Exported response time reflects arrival at scene. | `tests/workflow.py` | December SQLite workflow passed. |
| FR-53–60, chat | A proposal changes state only after confirmation. Manual case registration works when chat fails. | `tests/workflow.py`, `tests/browser.cjs` | December browser run forced HTTP 503 and registered a case through the form. |
| Form validation and mobile use | Invalid account input stays editable without a POST. Negative beds and reversed intervals show field errors. Narrow workspaces fit the viewport. | `tests/browser.cjs` | Chromium 143 on Linux, December run passed. |

The December suite totals are 40 routing checks and 47 SQLite workflow checks. These counts refer to complete suites. A timed participant study, disposable MySQL run, live Packet Tracer failover and longer availability observation remain open. [Build record](BUILD_PLAN.md) · [Task list](TASKS.md)
