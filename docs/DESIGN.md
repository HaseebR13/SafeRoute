# SafeRoute system design

See [architecture](ARCHITECTURE.md) for the component diagram and data ownership.

## One confirmed dispatch

1. **Register.** The API validates the site, type and severity and inserts the incident. A stable min-heap orders registered incidents by decreasing severity and then by creation time. An action key identifies retries from the same account.
2. **Preview.** C# finds the reachable available unit with the shortest pickup time. From the scene it ranks reachable hospitals by travel time, filtering for open ERs, capacity and any previous decline. Both algorithms run on the same weights. The response includes the node paths, minutes, nodes expanded and elapsed time.
3. **Confirm.** The server checks the incident revision and recomputes the plan inside a write transaction. The confirmation token binds the case, revision, unit, hospital, route paths, costs and model. One commit records the reservation, decision snapshot, receipt and audit event. A conflicting request gets HTTP 409.
4. **Travel.** The driver progresses through Assigned, EnRoute, AtScene, Transporting and HospitalArrived. The operational state and hospital decision are separate. If the hospital declines, the system releases its bed, keeps the unit and records that facility as declined for this incident. Dispatch confirms the replacement.
5. **Close.** Dispatch closes an arrived case. The unit becomes available. The bed count already reflects the admission. The history CSV calculates response minutes from registration to first arrival at the scene and leaves the value empty until the driver records that milestone.

SQLite serializes writers using `BEGIN IMMEDIATE`. With MySQL, every application writer takes the same row lock in `app_lock` before reading the resources it will change. The two-server workflow test exercises independent connections. The incident revision detects edits to the case while the token detects material changes to a candidate route.

## HTTP interfaces

Routes below are relative to `/api`. Writes use JSON and the `X-SafeRoute-Request: 1` header.

| Purpose | Endpoint and fields |
| --- | --- |
| Session | `POST /auth/login` takes a username and password. `GET /auth/me` returns the scoped account. `POST /auth/logout` ends the browser session. |
| Live board and map | `GET /board` returns the resources and cases visible to the account. `GET /map` returns static map geometry, road speeds and closures. |
| Register and select | `POST /incidents` takes `node`, `kind`, `severity` and `actionKey`. `GET /incidents/{id}/plan` accepts optional `unitId` and `hospitalId`. |
| Commit and inspect | `POST /incidents/{id}/confirm` takes the token, case revision, action key and any manual selection and reason. `GET /incidents/{id}/dispatches` returns saved decisions. |
| Driver and hospital | `POST /driver/position`, `POST /incidents/{id}/state`, `POST /incidents/{id}/decision` and `POST /hospitals/{id}/capacity` apply role and resource checks. |
| Chat | `GET /chat` returns the owner's latest 40 conversation lines. `POST /chat` accepts `text`. `POST /chat/{proposalId}/confirm` and `/cancel` resolve a pending proposal. |
| Analytics and administration | `GET /analytics`, `GET /analytics/interval`, `GET /analytics/benchmark` and `GET /reports/incidents.csv` serve measurements and history. Admin endpoints under `/admin` manage users, resources, graph imports and model selection. |

## What the course measurements mean

**Traffic prediction.** Six directed roads provide 4,032 synthetic half-hour observations. The first 3,168 train the models. The final 864 form the holdout. At runtime the service looks up a weekday or weekend speed for a five-minute slot and road speed class. The bundled model is version `lahore-sim-v1`.

| Model | MAE (km/h) | RMSE (km/h) | R² |
| --- | ---: | ---: | ---: |
| Historical mean by speed class | 3.157 | 3.974 | 0.8026 |
| Bundled Random Forest | 1.500 | 1.901 | 0.9548 |

**Network simulation.** The simulator sends Dispatch, RouteUpdate, Telemetry, CapacityUpdate and ACK messages. Each row pools ten seeded trials. Delay below covers Dispatch and RouteUpdate messages. Loss covers all messages. In the failure scenario a roadside unit goes down six seconds into the run.

| Scenario | Mean dispatch/update delay | 95th percentile | Packet loss |
| --- | ---: | ---: | ---: |
| Normal load | 48.76 ms | 63.20 ms | 0.10% |
| High telemetry load | 264.96 ms | 361.48 ms | 24.94% |
| Roadside unit failure | 59.75 ms | 87.62 ms | 0.10% |
| Vehicle relay | 70.62 ms | 89.65 ms | 0.10% |

Average simulated recovery after roadside failure was 97.93 ms. Heavy telemetry shows the effect of queueing and drops. These numbers describe the simulator. The dashboard's all-message delay column includes the other three message types as well.

**Routing.** Analytics warms each algorithm, then times seven runs of the same query on a selected graph of 225, 2,500 or 10,000 nodes. Median time, 95th percentile, route cost and nodes expanded are computed on the running machine.

**Capacity and network topology.** [Dispatch load](DISPATCH_LOAD.md) records API-level timing, measurement scope and reservation invariants. [Packet Tracer](PACKET_TRACER.md) maps the simulator's network roles to devices, links and interface addresses.
