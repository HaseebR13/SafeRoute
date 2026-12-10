# SafeRoute architecture

The browser sends same-origin JSON requests to ASP.NET Core. C# owns authorization, incident state and routing. The API starts two local Python processes. One executes database commands. The other supplies traffic weights. The frontend and prediction tables ship with the application so a laptop can run a dispatch offline.

```mermaid
flowchart TD
    Web["React role workspaces"] --> API["ASP.NET Core API"]
    API --> Dispatch["Dispatch and confirmation"]
    API --> Chat["Dispatcher assistant"]
    Chat --> Dispatch
    Dispatch --> Router["C# routing engine"]
    RouterInput["Traffic weights"] --> Router
    Predictor["Python prediction service"] --> RouterInput
    Dispatch --> Store["Database adapter"]
    Chat --> Store
    Store --> SQLite["SQLite"]
    Store --> MySQL["MySQL"]
```

## Component and data ownership

| Component | Responsibilities and data |
| --- | --- |
| `frontend/src` | Role navigation, registration and confirmation forms, hospital decisions, driver updates, chat and analytics. The visible workspace polls the board every 2.5 seconds and refreshes on focus. The map reloads after a graph revision. Times display in Pakistan time. |
| `SafeRoute.Api/Dispatch.cs` and `DispatchModels.cs` | Incident lifecycle, unit and bed reservations, current routes and confirmed route snapshots. History retains the original selection if road weights subsequently change. |
| `SafeRoute.Core` | Directed adjacency lists, a binary min-heap, Dijkstra, A* and a segment tree. Edge cost in minutes is `60 × length_km / speed_kph`. A* divides Haversine distance by the graph's maximum speed. Graph validation prevents a road from being shorter than the distance between its endpoints. |
| `SafeRoute.Api/Traffic.cs` and `ml/prediction.py` | Five-minute forecast slots, a predictor on an ephemeral loopback port, a cache keyed by graph revision, model and slot, and static-speed fallback with retry. Model input uses Lahore local time. |
| `SafeRoute.Api/Assistant.cs` and `IncidentDraft.cs` | Local intent parsing, dispatcher-owned draft fields, history, 15-minute proposals and final decisions. Both the form and chat call the same registration and assignment methods. |
| `SafeRoute.Api/Database.cs` and `database/storage.py` | A line-delimited JSON pipe between C# and the Python database worker. The shared SQL schema holds accounts, graph data, operational records, observations, receipts and audit entries. |
| `SafeRoute.Api/MapEdits.cs` | Atomic incremental imports of up to 200 locations and directed roads. The full resulting graph is validated before saving, including existing roads attached to changed locations. |

## Evaluation environments

The capacity runner starts two Release API processes on different loopback ports. Each process has its own database connection and both use one temporary SQLite database. Eight dispatcher accounts exercise the same API as the browser. [Dispatch load](DISPATCH_LOAD.md)

The Packet Tracer workspace models links between control, hospitals and roadside equipment. The Python discrete-event simulator produces the timing and loss values in Analytics. The application uses its local HTTP and database connections during both a normal demo and the load trial. [Network lab](PACKET_TRACER.md)

## Frontend build

React workspaces share Heroicons and a HeroUI button. Formik owns input, touched and submission state. Yup schemas validate the field values against the current site, role, or range. Domain permissions, transactions and conflict detection run in C#. The esbuild and Tailwind builds produce local assets for the API web root.
