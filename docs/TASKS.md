# SafeRoute project tasks

Updated 8 December 2026. Completed work and measurements are recorded in the [implementation record](BUILD_PLAN.md).

| Status | Task | Completion evidence |
| --- | --- | --- |
| Passed locally | Verify 50 ambulances, 20 facilities and 100 open incidents | [Workload, assertions and measured timings](DISPATCH_LOAD.md) |
| Built and opened | Create the native Packet Tracer dispatch network | [Workspace and addressing table](PACKET_TRACER.md). Structural checks passed. |
| Deferred | Record packet delivery and failover in Packet Tracer | Capture a successful dispatch-to-ambulance ping and the hop sequence before/after disabling RSU-A. Restore the original topology. |
| Open for SE | Run the SRS dispatcher usability trial | Time a participant registering, reviewing and assigning an incident. Record completion, errors and duration. |
| Passed locally | Measure routing-core test coverage (NFR-10) | [40 checks passed, 158/158 lines and 140/140 branches covered](ROUTING_COVERAGE.md). The SRS target is 70%. |
| Measured locally | Observe control-center availability | [13 of 13 rounds passed in one minute](AVAILABILITY.md). Longer-term uptime remains open. |
| Passed on Linux | Verify Linux startup and dispatch | Release build, SQLite workflow and Chromium handoff passed. See the December build record. |
| Open for portability | Verify MySQL | Run the documented workflow against a disposable MySQL schema. |
| Passed on Linux | Mobile layout and chat outage | Chromium exercised the dispatch overview, mobile role workspaces, and manual registration with chat returning HTTP 503. |

Optional future features in the PRD include traffic-management suggestions and ER-load forecasting. The existing [SRS acceptance scenarios](PRD.md) remain the reference for release scope.
