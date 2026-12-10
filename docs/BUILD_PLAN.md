# SafeRoute implementation record

The functional baseline is the project SRS, chapters 3 and 4. The application implements the four role workspaces using C#, React, a Python prediction service and a relational database. See the [setup guide](SETUP.md) for the end-to-end walkthrough.

The [product requirements](PRD.md) map release behavior to the SRS. The [design](DESIGN.md) covers the API, reservation transaction and course measurements. The [security notes](SECURITY.md) describe access boundaries and private runtime data.

| SRS area | Implementation and verification |
| --- | --- |
| FR-01–04 · Access | Cookie login, hashed passwords, role and resource scoping, account updates, deactivation and session invalidation. The access and workflow checks cover these boundaries. |
| FR-05–12 · Dispatch | Registration, severity/FIFO heap, lifecycle, cancellation, reservations, explicit confirmation and audited overrides. Two API processes compete for the same unit in the workflow test. |
| FR-13–22 · Roads and routing | Directed graph, validated costs, traffic weights, closure handling, Dijkstra/A*, recorded route comparisons and a 10,000-node benchmark. Admins can update directed road availability. |
| FR-23–32 · Traffic | Synthetic traffic observations, segment-tree averages, time-ordered model evaluation, five-minute predictions, model selection and static fallback. Analytics presents measured outcomes. |
| FR-33–45 · Hospital, driver and map | Scoped arrivals and capacity, confirmation after rejection, driver status and simulated telemetry, blockages, offline maps and two-leg route comparisons. |
| FR-46–49 · Network evaluation | Dashboard results for four scenarios and five application message types from a reproducible discrete-event simulator. |
| FR-50–60 · History and assistant | Timestamped activity, stored dispatch decisions, response-time CSV, scoped chat, draft clarification, confirmed proposals and retry protection. |
 
## Operating choices and limits

- Severity 5 has highest priority. Equal severity uses registration time and a stable tie break.
- Lahore is the geographic setting. Roads, positions, hospital availability and traffic samples are synthetic. No patient identity or clinical record is needed.
- SQLite runs immediately on this machine. MySQL has a provider, schema, provisioning configuration, transfer utility and separate test profile. Verification against a live MySQL instance requires that instance and a project database account.
- The browser assistant executes a defined set of dispatch operations. It uses the application database for facts and every mutation requires the regular form or proposal confirmation.
- The implemented network simulator produces quantitative evidence. The accompanying native Packet Tracer lab has its own verification record. Field measurements, Linux verification, production availability and public deployment remain open.
- Historical fleet telemetry events record the unit and timestamp without retaining a coordinate history. Only the latest reported node is persisted on the unit.

## Verification on 19 November 2026

| Check | Result on Windows |
| --- | --- |
| Release and packaging | React rebuilt. The .NET Release build completed with zero warnings and errors. The clean publish test retained required assets and excluded synthetic private data. |
| Routing | 22 checks passed, including 6,144 comparisons against an independent shortest-path oracle. |
| Authentication and roles | 41 access checks passed. |
| SQLite workflows | 47 checks passed, including two-server reservation and proposal races, stale resource selection, resumed clarifications, legacy draft text and restart persistence. |
| Browser walkthrough | Using disposable accounts, verified a multi-turn dispatch with a named unit and destination, hospital acceptance, driver handoff, case closure, proposal cancellation and manual registration after a chat error. |
| IDS and CN artifacts | Regenerated the bundled model tables, traffic records and holdout scores from the seeded inputs. Recomputed all four network scenarios over 40 trials and matched the bundled report. |

The separate Playwright runner includes mobile layout and a mocked chat-service outage. Its headless Chromium process encountered a Windows permission error in this run. The interactive walkthrough above used the live application and a separate test database.


## Verification on 20 November 2026

| Deliverable | Recorded outcome |
| --- | --- |
| Semester dispatch capacity | Eight dispatcher sessions across two APIs registered 100 concurrent open incidents with 50 units and 20 hospitals. The first 50 in severity/FIFO order were assigned. The remaining 50 stayed queued. Of 77 free beds, 27 remained. Each targeted shared-unit and single-bed race produced one commit and one HTTP 409. |
| Local timing | The measured workload took 4.48 s. The 95th percentile for a resource-selection preview was 240.56 ms and for a successful confirmation was 285.27 ms. See [method and report](DISPATCH_LOAD.md). |
| CN topology | Created [SafeRoute.pkt](../network/SafeRoute.pkt). Cisco Packet Tracer 9.0.1 opened the file. The saved topology check passed for eight devices, nine subnets, three gateways and both modeled failover paths. Live ICMP and OSPF convergence observations remain pending. [Lab walkthrough](PACKET_TRACER.md) |
| Regression checks | The Release API build completed with zero warnings and errors. All 47 SQLite workflow checks and all 22 routing checks passed, including 6,144 shortest-path oracle comparisons. |

The [documentation index](README.md) identifies the maintained documents. [Tasks](TASKS.md) tracks outstanding measurements and course evidence.

## Local availability and folder organization

On 20 November 2026, 13 of 13 rounds passed against the full-stack instance. The website, health endpoint and API identity returned the expected content in all 39 requests. [Trial and raw evidence](AVAILABILITY.md)

Project documents and evidence are under `docs/`. The Packet Tracer workspace is in `network/`. Editable frontend files are under `frontend/src/` and `frontend/public/`. The frontend build copies the static HTML and application CSS into the API web root alongside the compiled React assets.

After the reorganization, the frontend rebuilt, all 47 SQLite workflow checks and 22 routing checks passed, and a clean Release publish retained all required frontend assets.

## Routing coverage on 20 November 2026

The original 22-check suite covered 137/158 lines and 107/140 branches of SafeRoute.Core. Eighteen additional checks brought both metrics to 100%. All 40 checks passed in the instrumented Debug run and in an independent Release run. NFR-10 calls for at least 70% unit-test coverage of this module. [Method and coverage evidence](ROUTING_COVERAGE.md)

## Interface migration and Linux verification, 8 December 2026

A clean npm install from the lockfile and the production frontend build succeeded. The Release build used .NET SDK 10.0.404 on Linux. The routing suite passed all 40 checks and SQLite passed all 47 workflow checks. Chromium 143 and Playwright exercised one dispatch across independent admin, driver and hospital sessions. The browser checked invalid account input without a network write, rejected negative bed counts and reversed speed intervals, saved the static model, completed administration and chat actions, registered manually during a simulated HTTP 503 and checked mobile layout. The run finished with zero uncaught browser errors. The OpenAPI example was separately replayed against an isolated SQLite database through closure.

## Transfer to the repository module layout

The API builds from `backend/` and references `routing-engine/`. MSBuild stages the database, ML and network runtime files under the service directory used by the application. The database first-start check runs directly from `database/`. Release build, clean publish, routing, SQLite workflow and Chromium handoff checks passed on Linux with this layout. The supplied Packet Tracer file was copied byte-for-byte. The topology verifier could not decode its format in this run.
