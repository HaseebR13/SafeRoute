# SafeRoute product requirements

SafeRoute helps a dispatcher answer two questions for each incident. Which available ambulance can reach the scene first? Which reachable hospital has an open emergency department and a free bed? The dispatcher reviews both legs and confirms the assignment. The driver and hospital then work from that same incident until handoff.

The semester release runs as one full-stack website. It persists user decisions, reservations and case history in a relational database. The supplied Lahore road network, speeds, positions and starting bed counts are simulated. The product baseline is chapters 3 and 4 of the project SRS.

## Who uses it

| Actor | Task | Observable result |
| --- | --- | --- |
| Dispatcher | Register a location, incident type and severity. Compare routes and choose resources. | The queue orders cases by severity, with the longest wait first at equal severity. Confirming a plan reserves one unit and one bed. |
| Driver | Acknowledge a linked assignment, report position or a blockage and record journey milestones. | Dispatch can see the latest position and state. The driver receives the updated route. |
| Hospital operator | Maintain free beds and ER availability. Review incoming severity and ETA. | Acceptance enables transport. A decline returns the reserved bed and sends the case back to dispatch for a destination. |
| Administrator | Manage accounts, resource links, map data, fleet availability and the traffic model. | The operating graph and role workspaces reflect accepted changes. The audit log records the actor and action. |

## Release acceptance

| SRS requirements | Acceptance scenario | Where to verify |
| --- | --- | --- |
| FR-01–04 | Sign in as each role. A driver sees the linked ambulance, a hospital sees its own notices, and deactivating an account ends access on its next request. | `tests/Check-Access.ps1`, `tests/workflow.py` |
| FR-05–12 | Register at Liberty Market, preview both legs, then confirm. Two dispatchers competing for the same ambulance can produce only one reservation. A queued, unreachable incident remains available for review. | `tests/workflow.py`, `tests/browser.cjs` |
| FR-13–25 | Compare Dijkstra and A* on the same directed graph, close a road, import a graph change and query mean speed for a sample interval. An invalid graph import rolls back. | `tests/SafeRoute.Checks`, `tests/workflow.py`, Analytics |
| FR-27–32 | Compare a historical mean and Random Forest on a chronological holdout. Changing the model updates routing weights. The static-speed fallback keeps routing available during a prediction outage. | `ml/train.py`, Analytics, `tests/workflow.py` |
| FR-33–37, FR-39–45 | Drive a case from acknowledgement through arrival. Have a hospital decline, review an alternate destination and complete a handoff. Closing the case releases the unit and consumes the admitted patient's reserved bed. | Hospital desk, driver console, `tests/workflow.py`, `tests/browser.cjs` |
| FR-46–49 | Inspect delay, packet loss, delivery and recovery across normal load, heavy telemetry, roadside failure and vehicle relay. Each scenario has ten seeded simulator runs. | `network/network_lab.py`, Analytics |
| FR-50–52 | Reopen the incident to see the confirmed choices and override reasons. Export history and compare registration and at-scene timestamps with the response time. | Incidents, Administration, `tests/workflow.py` |
| FR-53–60 | Resolve an ambiguous draft over several messages. Review, confirm or cancel a proposal. An unavailable named unit requires a fresh review. Dispatcher registration stays available if chat fails. | Assistant, `tests/workflow.py`, `tests/browser.cjs` |

Optional traffic-management suggestions (FR-26) and ER-load forecasting (FR-38) remain future work.

## Decisions that affect dispatch

- Severity runs from 1 to 5. Five is highest. A recommendation chooses by travel time within the eligible set.
- Free beds exclude existing reservations. Previewing or cancelling a chat proposal leaves the fleet and bed counts untouched.
- A hospital decline preserves the ambulance and journey state. The dispatcher confirms a replacement. The next hospital must accept before transport or handoff can proceed.
- An incomplete chat draft belongs to its dispatcher. A reply can supply just the missing location, type or severity. Starting a new draft clears the previous fields. A complete draft becomes a proposal that expires after 15 minutes.
- A route explanation uses the recorded selection, including the weights and available beds at that time. A new preview uses current conditions.

## Course evidence and remaining targets

**SE** is demonstrated by the role boundaries, incident lifecycle, audit and multi-user workflows. **DSA** is demonstrated by the routing comparison, stable min-heap and interval queries. **IDS** is demonstrated by the chronological model evaluation. **CN** is demonstrated by the four network scenarios. The recorded model and network measurements are in [the design measurements](DESIGN.md).

The SQLite capacity trial passed with 50 ambulances, 20 hospitals and 100 simultaneously open incidents across eight dispatcher sessions. Both targeted conflicts admitted exactly one reservation. The test method and reproducible evidence are in [Dispatch load](DISPATCH_LOAD.md).

The [routing-core coverage trial](ROUTING_COVERAGE.md) met the NFR-10 target of 70% with 158 of 158 instrumented lines covered.

The CN lab includes a native Packet Tracer topology for the dispatch, hospital and ambulance networks. Live packet delivery and convergence in Packet Tracer are pending. The SRS also calls for a timed dispatcher usability trial and a longer-term control-center uptime measurement. A [one-minute local trial](AVAILABILITY.md) passed all 13 rounds. See [remaining work](TASKS.md).
