# Dispatch database

The schema in `database/schema/001_schema.sql` is shared by the SQLite and MySQL providers. Each directed road uses an origin and destination site as its composite key. A unit and a hospital each refer to their current site. An incident can exist with no assigned resources.

```mermaid
erDiagram
  sites ||--o{ units : locates
  sites ||--o{ hospitals : locates
  sites ||--o{ incidents : locates
  units o|--o{ incidents : serves
  hospitals o|--o{ incidents : receives
  incidents ||--o{ dispatch_records : records
  incidents ||--o{ declined : excludes
  hospitals ||--o{ declined : declines
```

| Operation | Unit | Destination and free beds | Incident and history |
| --- | --- | --- | --- |
| Register or preview | Available | Unchanged | Registration creates a queued case. Preview computes a selection token bound to the revision, resources, route costs and model. |
| Confirm | Mark assigned | Subtract one bed | Recompute under the write lock. Save the route snapshot, actor, reason, audit entry and action receipt. |
| Hospital declines | Remains assigned | Restore one bed | Add the incident/hospital pair to `declined`, clear the destination and set decision to `Reselect`. |
| Confirm replacement | Retain the assigned unit in the standard reselection flow | Subtract one bed from the new facility | Add a new decision revision and set the destination to awaiting response. |
| Close after handoff | Release | Keep the bed consumed | Set the state to closed. The patient has used the reserved bed. |
| Cancel before closure | Release any assignment | Restore an outstanding reservation | Record cancellation and the actor. |

An active reservation is represented by the incident's resource references, decision, unit availability and hospital bed count. `dispatch_records` stores previous confirmations. `receipts` uses the acting account and action key as its primary key. SQLite uses a write transaction and MySQL serializes application writes through `app_lock`. A stale revision, occupied unit or changed selection can result in HTTP 409.

Accounts carry a role and optional linked resource. Chat history, pending proposals, cancellations and incomplete drafts are stored separately. Observations use a series and sample index. Settings store the selected model and graph revision.
