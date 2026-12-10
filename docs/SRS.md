# SafeRoute software requirements specification

Implementation companion for the simulated Lahore university project, 8 December 2026. The requirement identifiers below follow the project's PRD. This edition describes the delivered application.

## 1. Introduction

A dispatcher needs a reachable ambulance and a receiving hospital for the same incident. The system ranks available ambulances by time to the scene, then eligible hospitals by time from the patient. The dispatcher reviews both legs and authorizes the assignment. Drivers report journey milestones, hospital operators maintain capacity and respond to arrivals, and administrators manage the service area and accounts. The classroom installation works from a local database, simulated positions and traffic, and bundled maps.

## 2. Literature review

Dijkstra's shortest-path algorithm supplies the reference for travel-time routing on the directed graph. Each open road receives a nonnegative cost in minutes. The project compares both algorithms using the same graph and weights so that a change in computing time can be distinguished from a change in the predicted journey. [Dijkstra, 1959](https://doi.org/10.1007/BF01386390)

A* uses a lower bound on the cost remaining to the goal. SafeRoute divides straight-line distance by the maximum permitted graph speed. Validating each road's length against its endpoints supports that lower bound. The classroom comparison reports expanded nodes alongside path cost and execution time. [Hart, Nilsson and Raphael, 1968](https://doi.org/10.1109/TSSC.1968.300136)

Breiman's random forests combine predictions from an ensemble of trees. SafeRoute evaluates a regression forest against the average training speed for each road class on a later time period. Whether it improves on the baseline with observed Lahore traffic remains an empirical question. [Breiman, 2001](https://doi.org/10.1023/A:1010933404324)

## 3. Specific requirements

| Requirement group | Observable behavior |
| --- | --- |
| FR-01–04 | Enforce the role and linked resource on every protected operation. |
| FR-05–12 | Register severity 1–5. Rank higher severity first and break ties by waiting time. Preview two legs. Confirm an available unit and a free bed together or return a conflict. |
| FR-13–25 | Respect directed roads and closures. Compare Dijkstra and A*. Query average observed speed over inclusive sample intervals. |
| FR-27–32 | Serve time-dependent speeds from the selected model. Use stored speeds during a prediction outage. Record which weights informed a recommendation. |
| FR-33–37 and FR-39–45 | Support driver progress, ER capacity changes and hospital decisions. Preserve the assigned ambulance on a decline. Require acceptance before transport and arrival before closure. |
| FR-46–49 | Compare network delay, loss, throughput and recovery across the four simulated scenarios. Provide a separate Packet Tracer topology for live lab observation. |
| FR-50–52 | Keep actor, time, route snapshot and override reason for a confirmed decision. Export incident history. |
| FR-53–60 | Use dispatcher-owned drafts and explicit proposal confirmation. Keep manual registration accessible during a chat error. |

The four roles use the same API and database. Retried confirmations must preserve reservation counts. Stale revisions must produce a conflict. The routing-core coverage target is 70%. The supplied load trial exercises 50 units, 20 hospitals and 100 open incidents. Optional FR-26 and FR-38 remain proposed extensions. See [acceptance evidence](ACCEPTANCE_TESTS.md).

## 4. System design

### Domain classes

```mermaid
classDiagram
  class Incident {
    id
    severity
    state
    decision
    revision
  }
  class Ambulance {
    node
    available
  }
  class Hospital {
    node
    beds
    er
  }
  class DispatchRecord {
    actor
    confirmed
    reason
    selection_data
  }
  Incident "0..*" --> "0..1" Ambulance : assigned unit
  Incident "0..*" --> "0..1" Hospital : current destination
  Incident "1" --> "0..*" DispatchRecord : decision history
```

### Use cases by actor

```mermaid
flowchart TD
  D[Dispatcher] --> P([Register and review])
  D --> C([Confirm assignment])
  A[Administrator] --> C
  A --> M([Manage resources and accounts])
  H[Hospital operator] --> R([Decide on arrival])
  H --> B([Update capacity])
  V[Driver] --> J([Report journey stage])
  V --> L([Report position or blockage])
```

### Dispatch activity

```mermaid
flowchart TD
  Q[Queued incident] --> P[Find recommendation]
  P --> E{Both legs eligible?}
  E -->|No| Q
  E -->|Yes| V[Review both legs]
  V --> C{Confirm against current state}
  C -->|Changed| P
  C -->|Valid| R[Reserve unit and bed]
  R --> H{Hospital decision}
  H -->|Decline| S[Release bed and keep unit]
  S --> P
  H -->|Accept| T[Transport and hand off]
```

### Handoff swimlanes

```mermaid
sequenceDiagram
  participant D as Dispatcher
  participant A as SafeRoute API
  participant H as Hospital
  participant V as Driver
  D->>A: Confirm reviewed plan
  A-->>H: Incoming incident and ETA
  A-->>V: Assignment and route
  V->>A: Depart and arrive at scene
  alt Destination accepts
    H->>A: Accept arrival
    V->>A: Transport and arrive
    D->>A: Close incident
  else Destination declines
    H->>A: Decline arrival
    A-->>D: Replacement destination required
    D->>A: Review and confirm replacement
  end
```

[API contract](openapi.yaml) · [Data relationships](DATABASE_SCHEMA.md) · [Role workspaces](UI_SPEC.md) · [Network lab](PACKET_TRACER.md)
