# SafeRoute TILL NOW

> Historical project snapshot, written before the frontend migration. See [current UI](UI_SPEC.md) and [verification record](BUILD_PLAN.md) for the updated implementation.

**Smart Ambulance & Emergency Response System**  
University of Engineering and Technology, Lahore · Data Science · Semester 3  
Project snapshot · 8 December 2026, Pakistan time

SafeRoute helps a dispatcher answer two questions during an emergency in Lahore. **Which available ambulance can reach the patient soonest? Which reachable hospital can receive the patient?** The website combines estimated driving time, road closures, ambulance availability, emergency-department status and free beds. A dispatcher sees both legs of the trip and confirms the choice. A driver and a hospital operator then use the same case through handoff.

We built it because distance alone gives the dispatcher an incomplete answer. A nearby unit may be busy. A short road may be slow. An emergency department may be open but have zero free beds. Bringing those facts onto one screen makes the decision easier to explain, and recording it makes the case possible to review later.

| Project status | What we can demonstrate |
| --- | --- |
| Working full-stack website | Sign in under four roles, register a case, compare routes, reserve a unit and a bed together, accept or decline the destination, record driver milestones and close the case. Decisions survive a restart. |
| Data behind the demo | The supplied Lahore service area, road speeds, ambulance positions and starting hospital capacities are simulated. A user’s changes to those records are saved in the local database. |
| Current visual implementation | React 19, Lucide icons, a shared CSS stylesheet, an interactive street diagram and a Leaflet geographic view. The maps run offline. |
| Requested visual direction | Tailwind CSS for layout and styling, Heroicons for iconography, HeroUI for candidate interface components, Formik for form state and Yup for field validation. These are design and implementation targets. |
| Next milestone | Carry the visual brief through the main dispatch journey, evaluate the model with independently sourced data, and finish the remaining networking, usability, browser and portability checks. |

**Reading guide** · [Screen walkthrough](#screen-walkthrough) · [Map legend](#how-to-read-the-map) · [Visual design brief](#visual-design-brief) · [Worked dispatch](#a-dispatch-at-liberty-market) · [Architecture](#how-the-website-fits-together) · [Traffic model](#traffic-data-and-machine-learning) · [Test evidence](#what-we-have-verified) · [Next work](#what-we-do-next) · [GitHub issue drafts](#github-issue-drafts) · [Run the project](#run-the-project)

## Screen walkthrough

### Sign-in and navigation

The desktop sign-in page has two panels. A dark street illustration on the left draws a mint route from **AMB-01** to **West Medical Centre**. The right panel contains the username, password, show-password control and sign-in action. The picture introduces the idea of a journey. The interactive operations map opens after sign-in and uses the current workspace data.

Inside the application, a dark sidebar identifies the current workspace. A light top bar shows the page, a **Simulated data** label and, where space permits, the time in Pakistan. Dispatchers can open Overview, Incidents, Fleet, Hospitals, Analytics and Assistant. Administrators also get Administration. Drivers land in their linked ambulance’s console. Hospital operators land in their own facility’s desk. The backend enforces these same role boundaries on requests.

### What the dispatcher sees

| Screen or area | What appears | How the dispatcher uses it |
| --- | --- | --- |
| **Dispatch overview** | Four counts for queued incidents, active responses, available ambulances and free beds across open ERs. Below them are the operations map, fleet status, priority queue and recent activity. | Start with what is waiting and which resources are free. Open a case for its specific route. The overview map can show the first active response. |
| **Incidents** | Open, Queue, History and All tabs. Search matches the case ID, type, location or state. Rows show the incident ID, type, priority and location. The full list also shows status. | Choose Queue to see dispatch order. Follow an ID to review the case. The History download exports a CSV. |
| **Register incident** | A dialog asks for a mapped location, incident type and severity from 1 to 5. The selected severity is highlighted. A location chosen from the map can prefill the form. | Register creates a case in the queue. The separate recommendation and confirmation controls handle resource assignment. |
| **Incident details** | The case ID, type, site, registration time, priority and state sit above a map and recommendation panel. The panel names the ambulance, destination and hospital decision. | Use **Find recommendation**, read both leg times, compare algorithms, then choose **Confirm dispatch**. A manual selection can require an override reason, which is saved with the decision. |
| **Fleet and Hospitals** | Fleet records identify each unit, position and availability. Hospital records show ER status and free beds. | Investigate why a nearby unit or facility was ineligible. An open ER with zero free beds cannot receive a new reservation. |
| **Assistant** | A conversation view shows supported prompts, follow-up questions and proposals. The proposal has explicit confirm and cancel actions. | Ask for the queue, beds or an explanation. Review a draft inside the conversation or use **Open incident form** if chat is unavailable. |
| **Analytics** | Model-error bars and a metric table, an observed-speed interval form, network measurements and an interactive routing benchmark. | Compare prediction errors in km/h, road travel times in minutes, algorithm execution in milliseconds and network packet delays in milliseconds. Each measures a different part of the project. |

### What the other workspaces show

| Workspace | Information on screen | Main action and visible outcome |
| --- | --- | --- |
| **Ambulance driver** | Linked unit ID, last reported location and time, current case, destination decision, map and next permitted journey step. An unassigned driver sees an empty assignment panel. | Acknowledge and depart, mark arrival at the scene, start transport after acceptance, then mark arrival at the hospital. Send a manual location, simulate updates every two seconds or report a blocked road on the route. |
| **Hospital operator** | Facility name, ER open/closed status, free-bed form and incoming cases with case ID, severity, ETA and status. | Accept or decline an incoming case and update capacity. A decline restores the reserved bed and tells dispatch to select a new destination. A capacity edit also checks the last-update timestamp so an older form cannot overwrite a newer count. |
| **Administrator** | Accounts and their resource links, fleet and hospital management, directed roads, graph import, traffic model selection and an activity log. | Link a driver to a unit, edit a facility, close one direction of a road or switch the speed model. Accepted changes affect the operational data and appear in the audit history. |

The website refreshes the visible board approximately every 2.5 seconds and refreshes when the browser regains focus. A graph revision triggers a map reload. The two-second driver simulator produces position updates. These are distinct timings. A parked ambulance can therefore remain at the same location across several board refreshes.

## How to read the map

Both map modes use the same graph, positions and route results. **Street diagram** is the default. It draws a schematic network on a canvas, with district labels, roads and selectable markers. It supports pan, zoom, fit-to-network and keyboard controls. **Geographic map** uses Leaflet to plot the simulated sites at their stored coordinates. It draws its roads and blocks locally, can display a marker label, and lets dispatch start registration near a mapped site.

| Mark on the map | Meaning | Detail to check |
| --- | --- | --- |
| Blue **U** pin | Ambulance at its latest reported node | Select the pin to identify the unit. The street diagram mutes the color of unavailable units. The fleet list gives availability in words. |
| Teal **+** pin | Hospital | Open its resource record to check ER status and free beds. The symbol identifies the facility even when it is full. |
| Orange **!** pin | Incident location | Open incidents appear on the map. The case list supplies the explicit priority, such as **P4**. |
| Blue line with a white edge | Ambulance to patient | Read the **Unit → incident** time to estimate pickup. |
| Green/teal line with a white edge | Patient to hospital | Read the **Incident → hospital** time to estimate onward travel. |
| Dashed red road segment | A blocked direction on the graph | The router excludes that edge. A closure of the reverse direction is a separate change. |
| Broader pale road and narrower local road | Different stored road-speed classes | Use the weight source and time next to the recommendation to understand the speed estimate applied to the route. |

The case view places two ETA values beside a comparison table with **Algorithm**, **Total ETA**, **Nodes** and **Time**. Total ETA adds the driving minutes for both legs. The Nodes column counts the graph locations expanded during the two searches. The Time column measures the computer’s search work. A result of 8 minutes and 0.4 ms would describe an eight-minute journey that took the computer 0.4 milliseconds to calculate. Those numbers are illustrative.

## Visual design brief

### Styling, components and iconography

The project text and the running application represent two stages of the interface. This table gives a designer or developer the starting point for each part of the requested visual stack.

| Part of the interface | In the project today | Intended design work |
| --- | --- | --- |
| **Layout and styling** | `frontend/public/style.css` defines the shell, grids, cards, tables, dialogs, controls, status colors and responsive breakpoints. esbuild bundles React and the Leaflet styles. | Use **Tailwind CSS** for consistent spacing, grid layouts, typography, colors and focus states. Give meanings such as pickup route, hospital route, blockage and primary action their own reusable color names. |
| **Icons** | `lucide-react` supplies line icons such as `Ambulance`, `Hospital`, `ClipboardList`, `MessageSquare` and `BarChart3`. Map pins use short symbols for legibility at small sizes. | Use **Heroicons** for navigation and actions, paired with visible words where a decision has consequences. Keep the three map symbols legible at map scale. |
| **Component library** | React components such as `Card`, `Button`, `Dialog`, `Field`, `Pill` and `Empty` define the shared controls. The dialog uses the browser’s native modal element. | The TXT names **Hero UI**, interpreted here as **HeroUI** for reusable UI components. Heroicons supplies the requested pictograms. The TXT also mentions Material UI, whose intended component role is still open. |
| **Typography** | The CSS requests **Inter**, then **Segoe UI**, the system UI font and a generic sans serif. IDs and compact labels use monospace styling in places. | Keep case IDs, timestamps, units and decimal values readable at a glance. Align comparable ETA and metric values. Material UI is a component-library reference in the notes, separate from the font fallback list. |
| **Forms and validation** | React state, native inputs and backend checks handle registration, capacity, resource selection and sign-in. | Use **Formik** to track values, touched fields and submission state. Use **Yup** for field rules and readable errors. The C# API continues to decide availability, permissions and whether a confirmation is still current. |
| **Maps and charts** | Leaflet and canvas draw the maps. Analytics uses HTML tables and CSS bars with printed values. | Preserve the source, unit and time next to each chart. A shorter RMSE bar means lower error. Pair each route color with its written leg name so the display stays understandable in a screenshot or printout. |

**Suggested Heroicons mapping.** These names illustrate the proposed icon vocabulary. Several symbols intentionally retain a text label, so a vehicle glyph can say **Ambulance fleet** and a building glyph can say **Hospitals**.

| UI action or destination | Proposed Heroicon | Words shown with it |
| --- | --- | --- |
| Open the queue | `QueueListIcon` | Incident queue |
| Register a case | `PlusIcon` | New incident |
| Locate a scene | `MapPinIcon` | Incident location |
| Open the fleet or hospital directory | `TruckIcon` / `BuildingOffice2Icon` | Ambulance fleet / Hospitals |
| Inspect a route | `MapIcon` | Find recommendation |
| Confirm a reservation | `CheckCircleIcon` | Confirm dispatch |
| Flag an unavailable destination | `ExclamationTriangleIcon` | Hospital declined. Review destination. |
| Read model or network results | `ChartBarIcon` | Analytics |
| Open the dispatcher conversation | `ChatBubbleLeftRightIcon` | Assistant |

### Color, layout and interaction

| Current design value | Where people see it | What to preserve in the Tailwind version |
| --- | --- | --- |
| Navigation `#112F38`, page background `#F4F7F7`, white panels | Dark sidebar alongside a light operational workspace | Keep navigation distinct from the working surface. Use the strongest emphasis for the next action and the case being reviewed. |
| Primary teal `#087668`, text `#18333B`, muted text `#60737B`, borders `#DCE5E6` | Buttons, headings, timestamps, separators and card outlines | Keep body text and operational figures easy to read. Preserve visible focus rings on controls. |
| Geographic pickup `#2768BA` and hospital leg `#0C8A74` | The two route lines over the map | Keep a white edge around the paths and the written blue-to-scene / green-to-hospital legend alongside them. |
| Pale severity backgrounds with visible **P1–P5** text | Queue rows and case header | P4 and P5 share a warm color in the current build. The digit communicates their different priorities. |
| Amber warnings, warm-red errors, green/gray state pills | Destination declined, failed request, ER status or fleet availability | Say which resource changed and what action is possible. Retain typed input when a recoverable validation error occurs. |

**Desktop layout.** Put the map beside the task it supports. On Overview that is fleet status. On incident details it is the recommendation and confirmation panel. Keep the case ID and severity above both. For a route review, the user needs to read the two leg times and destination decision before pressing Confirm.

**Mobile layout.** The current shell switches to slide-out navigation at 850 px and below. At 650 px and below, the four summary cards form two columns and the map and detail panels stack. The full automated mobile check is pending. For the driver view, the design priority is a readable destination and one prominent next milestone. For the hospital view, keep free beds and the incoming-case decision reachable without navigating across a wide table.

**Form example.** In the requested registration form, Formik would hold the location, kind and severity. Yup would flag a missing location or a severity outside 1–5 next to the field. Submitting a valid form creates a registered case. If another dispatcher later reserves the suggested ambulance, that is a new server-side conflict. The appropriate next action is to review a fresh plan, while retaining the case the dispatcher already entered.

**How missing information should look.** An empty queue can say **Queue is clear**. A queued case with no reachable hospital needs a reason beside the recommendation panel. An unanswered hospital notice should show that acceptance is pending. An unmeasured response time stays empty in the CSV until the driver records arrival at the scene. A zero in any of those places would tell the reader something different.

Frontend references · [Dependencies](../frontend/package.json) · [Shared styles](../frontend/public/style.css) · [App shell](../frontend/src/main.jsx) · [Street diagram](../frontend/src/Map.jsx) · [Geographic map](../frontend/src/GeoMap.jsx) · [Interface and feature notes](https://chatgpt.com/library?file_id=libfile_4e44c75e4830819195bf0be4a61abb11&account_id=personal)

## A dispatch at Liberty Market

The small routing fixture provides a worked example with fixed speeds. It is also the basis of the first classroom checks. **AMB-01** starts at the depot. **H-01** is reachable in two minutes from the scene but has zero free beds. **H-02** has four free beds and is reachable in three minutes. In the full website, the corresponding facilities are **East Emergency Centre** and **West Medical Centre**. The default traffic model can produce different ETAs over the day.

```mermaid
flowchart TD
    D["AMB-01 at depot"] -->|"2 min"| J["Main Boulevard junction"]
    J -->|"3 min"| I["Patient at Liberty Market"]
    D -->|"9 min direct"| I
    I -->|"2 min"| E["H-01 · 0 beds"]
    I -->|"3 min"| W["H-02 · 4 beds"]
```

The planner picks the **five-minute** trip through the junction, then the **three-minute** trip to H-02. The eight minutes cover driving only. They exclude time spent waiting in the incident queue, treating a patient at the scene or completing handoff. Here is what happens to the same case in the full workflow.

| Step | Who acts | What changes |
| --- | --- | --- |
| 1. Register | Dispatcher | Enter Liberty Market, Road collision and severity 4. The case receives an ID and joins the queue. Higher severity comes first. Within the same severity, the longest-waiting case comes first. |
| 2. Preview | Dispatcher and routing engine | Compare reachable available units, reachable hospitals with an open ER and a free bed, both route legs, and Dijkstra/A* measurements. At this point AMB-01 is still free and H-02 still has four beds. |
| 3. Confirm | Dispatcher and API | The server rechecks the case revision, resources and route. One transaction assigns AMB-01, reduces H-02’s free beds from four to three and saves the selection and actor. |
| 4. Respond | Hospital operator and driver | The hospital sees the incoming notice and ETA. The driver can depart and mark arrival at the scene. The hospital must accept before transport can start. |
| 5. Handle a decline | Hospital operator and dispatcher | If H-02 declines before handoff, its bed returns to the free pool. AMB-01 stays with the case. The dispatcher reviews an eligible replacement, confirms it and waits for the new hospital’s acceptance. |
| 6. Complete | Driver and dispatcher | The driver records transport and arrival at the hospital. Dispatch closes the case. The unit becomes available. On the accepted path H-02 stays at three free beds because the patient used the reserved bed. |

**Two different states are tracked.** The journey progresses through `Registered`, `Assigned`, `EnRoute`, `AtScene`, `Transporting`, `HospitalArrived` and `Closed`, with cancellation where permitted. The destination separately moves through waiting for a decision, accepted or requiring reselection. That separation lets a hospital decline without sending a driver who already reached the patient back to the depot.

**A case can remain open without an assignment.** If there is no reachable ambulance, or every reachable hospital is closed, full or already declined, the attempt stops at review. The stored incident remains available. The isolated crossing in the supplied map demonstrates the no-route case.

### Dispatcher assistant

The assistant is a local C# intent parser backed by application records. It supports a defined set of messages and uses the same registration and dispatch operations as the forms. It runs without an external AI key.

| Try this | Expected behavior |
| --- | --- |
| `Show queue` or `Hospital beds` | Reads current operational records visible to the dispatcher. |
| `Draft road collision at Liberty Market severity 2 or 4`, then `4` | Asks the dispatcher to resolve the ambiguous severity, remembers the draft and presents a proposal for review. |
| `Assign AMB-03 to SR-0001 with destination H-03` | Proposes the specified selection for an existing eligible case. Substitute IDs from the open workspace. Availability is checked again on confirmation. |
| `Explain route SR-0001` | Explains a recorded decision for a case with a confirmed dispatch. The stored snapshot preserves what was known when the choice was made. |

Drafts and proposals belong to the signed-in dispatcher. A completed proposal expires after 15 minutes. Cancelling the proposal leaves the resources available. The assistant’s recent conversation survives a restart. The form remains a separate way to register a case when chat fails.

## How the website fits together

```mermaid
flowchart TD
    UI["React role workspaces"] --> API["ASP.NET Core API"]
    API --> C["C# dispatch and routing"]
    API --> A["Local dispatcher assistant"]
    A --> C
    C --> P["Python traffic predictions"]
    C --> S["Python database worker"]
    S --> DB["SQLite or MySQL"]
    L["Python network simulator"] --> R["Saved network measurements"]
    R --> API
```

| Layer | Implementation and responsibility |
| --- | --- |
| Browser | React 19 and JSX render the screens. Node.js, npm and esbuild are frontend development tools. Built assets ship under the API web root, so the local demo can start without a frontend development server. |
| Application API | C# with ASP.NET Core on .NET 10 handles sign-in, roles, validation, the incident lifecycle, reservations, graph edits, audit history and the dispatcher assistant. The browser uses same-origin JSON requests. |
| Routing engine | `SafeRoute.Core` owns the directed graph, Dijkstra, A*, stable binary min-heap and segment tree. C# dispatch logic supplies the current graph and eligible resources. |
| Traffic service | A local Python process receives requests over loopback. It returns speeds for the applicable time slot and road class. C# converts them to travel times. A forecast outage triggers stored-speed fallback and a later retry. |
| Storage | The API sends commands to a Python database worker over process pipes. **SQLite** is the tested local default. A **MySQL** provider, transfer utility and Compose profile exist. End-to-end MySQL verification remains open. Microsoft SQL Server/SSMS came up during setup discussions. The supplied database profiles are SQLite and MySQL. |
| Networks lab | A Python discrete-event simulator generates a report consumed by Analytics. The separate Cisco Packet Tracer file models device connections, packet delivery and failover for classroom work. |

### Important API operations

| User action | Interface |
| --- | --- |
| Sign in, check session, sign out | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` |
| Load the scoped board and graph | `GET /api/board` and `GET /api/map` |
| Register and review | `POST /api/incidents` with location node, kind, severity and action key, then `GET /api/incidents/{id}/plan` |
| Confirm and inspect the selection | `POST /api/incidents/{id}/confirm` with the preview token, revision and action key, then `GET /api/incidents/{id}/dispatches` for the decision history |
| Report progress or a blockage | `POST /api/driver/position`, `POST /api/incidents/{id}/state` and `POST /api/roads` |
| Respond to an arrival or update capacity | `POST /api/incidents/{id}/decision` and `POST /api/hospitals/{id}/capacity` |
| Use the assistant | `GET /api/chat`, `POST /api/chat`, `POST /api/chat/{id}/confirm` and `POST /api/chat/{id}/cancel` |
| Inspect evidence and export | `GET /api/analytics`, `GET /api/analytics/interval`, `GET /api/analytics/benchmark` and `GET /api/reports/incidents.csv` |

### What the database remembers

Sites and directed roads describe the service area. Units store their current node and availability. Hospitals store their site, free beds, ER state and update time. An incident links its assigned unit and destination to its lifecycle state, hospital decision, timestamps and revision. `declined` records facilities that rejected that case. Observations store the speed series used in Analytics.

`dispatch_records` preserves each confirmed choice, its route information, the selecting account and any override reason. `audit_log` records actions. `receipts` makes repeated requests with the same action key safe to retry for the same account. Chat drafts, conversation lines and proposals have dedicated storage. The unit retains its latest location. Historical dispatch snapshots can retain a route’s starting node, but telemetry audit entries alone cannot reconstruct a complete GPS track.

### What protects a dispatch

Password hashes and a protected two-hour session cookie support local sign-in. The server checks whether the account is active and whether its role and resource link permit the requested action. A driver is scoped to their linked unit. A hospital sees notices and capacity for its own facility. Incident registration asks for the mapped location, category and severity. The operator’s login identifies the person who acted. Free-text chat and override reasons persist, so the classroom walkthrough uses fictional case details.

When a dispatcher confirms, the API checks the preview token and incident revision and recomputes the plan inside a database write transaction. If two dispatchers try to take the same last bed, one can commit and the other receives an HTTP 409 conflict and must review a fresh plan. Closing a case records the handoff. The history export measures response time from registration to the first recorded arrival at the scene. That measured interval and a model’s predicted driving ETA answer different questions.

Architecture and data references · [Application architecture](ARCHITECTURE.md) · [HTTP and transaction design](DESIGN.md) · [Relational schema](../database/schema/001_schema.sql) · [Role and data boundaries](SECURITY.md)

## Routing and data structures

The supplied map contains **231 sites**. A 15 × 15 grid contributes 225, alongside six named demonstration nodes including an isolated crossing. The seeded city starts with four ambulances and four hospitals. These are the normal demo fixtures. The larger 50-ambulance trial uses a separate test database.

| Concept | How SafeRoute uses it |
| --- | --- |
| Directed weighted graph | Junctions and landmarks are nodes. A road edge has an origin, destination, length, speed and closure flag. To travel both ways, the graph needs both directed edges. |
| Edge cost | `minutes = 60 × length_km / speed_kmh`. A 2 km segment costs 3 minutes at 40 km/h and 6 minutes at 20 km/h. A blocked edge is excluded. A slower predicted speed can make a different path preferable. |
| Dijkstra | Explores reachable nodes in order of the smallest accumulated travel time. The minimum-cost path provides a reference for the A* comparison. |
| A* | Uses accumulated travel time plus a lower bound on remaining time. SafeRoute derives the bound from straight-line geographic distance and the graph’s maximum speed. Graph validation checks that an edge is long enough for its endpoints. |
| Stable min-heap | Selects the next priority item without sorting the entire set after every insertion. In the incident queue, severity 5 comes first. Registration time, then case ID, make ties reproducible. Priority queues also support shortest-path search and unit selection. |
| Segment tree | Stores sums over blocks of observed speeds. An inclusive interval query combines the relevant blocks and divides by its sample count. For example, samples 0–47 cover 48 half-hour observations for one road. This lets Analytics query a range in logarithmic time after the tree has been built. |

A recommendation first finds the reachable available unit with the quickest pickup. It then ranks reachable eligible hospitals by travel time from the scene. The two searches answer different operational questions. Equal travel-time candidates have deterministic ID tie breaks. A dispatcher may select an alternative when the rules allow and record a reason. Both algorithms are compared on the same graph and weights. The Analytics benchmark also runs comparable queries on generated graphs of **225, 2,500 and 10,000 nodes**, displaying path cost, nodes expanded and median execution time over seven warm runs.

## Traffic data and machine learning

**What the model learns.** The supervised target is **road speed in km/h**. In the current generator, time of day affects the simulated vehicle count, which in turn affects simulated speed. The predictors use cyclical time of day (sine and cosine), a weekend indicator and the road’s speed class. The CSV also records vehicle count. The forest can therefore predict speed using the time and road class available at dispatch.

| Training detail | Bundled result |
| --- | --- |
| Source | `train.py` generates **4,032 synthetic observations** from six directed roads, 48 half-hour slots per day and 14 days. The source field is `simulated`. |
| CSV fields | `segment`, `sample`, `timestamp`, `vehicle_count`, `speed` and `source`. Road speed classes come from the training road definitions. |
| Train/test split | The first 11 days provide 3,168 training rows. The last three days provide 864 holdout rows. Later observations evaluate a model fitted on earlier observations. |
| Baseline | Mean training speed for the road’s speed class. This gives the forest a simple benchmark to beat. |
| Random Forest | Several regression trees learn different splits from sampled training records and features. Their averaged predictions estimate speed. The saved results use the bundled Python regression forest. The training script also has a scikit-learn path. |
| Runtime | Model `lahore-sim-v1` stores predicted speeds in weekday/weekend five-minute lookup slots. The traffic worker serves these tables. C# caches the graph by revision, model and time slot, and can retry after a static fallback. |

| Model | MAE, km/h | RMSE, km/h | R² |
| --- | ---: | ---: | ---: |
| Historical mean | 3.157 | 3.974 | 0.8026 |
| Bundled Random Forest | 1.500 | 1.901 | 0.9548 |

**How to read these scores.** On the synthetic holdout, the forest’s speed estimates were off by 1.500 km/h on average in absolute terms. RMSE emphasizes larger errors. R² measures how much variation the predictions explain relative to a mean-only reference. These numbers support a comparison on the supplied dataset. A claim about actual Lahore traffic requires a separate evaluation on observed speeds.

**If prediction fails.** C# can calculate route costs from stored road speeds, label the weight source as a static fallback and retry prediction. A dispatcher can still obtain a route. A new preview uses current weights. A request to explain an existing confirmed dispatch uses its recorded selection.

### Moving to real Lahore data

| Data needed | What we have or have discussed | Next usable deliverable |
| --- | --- | --- |
| Hospital identities and locations | The running app has four simulated facilities. We discussed filtering the `healthsites_osm_2019` directory on Darbar/Adaad for Lahore records. | A reviewed list with source, original ID, name, coordinates, place-match rule, duplicates resolved and date checked. Connect each accepted facility to a graph node. |
| Hospital capacity | Starting beds and ER states are simulated. The hospital operator can change the values in the local app. The directory describes facility locations. Current free beds need an operational source. | Maintain a separate timestamped operational feed or manual update process. Label any generated capacity in the demonstration. |
| Road network | The current graph is synthetic. Earlier planning considered an OpenStreetMap Lahore extract through OSMnx and traffic simulation through SUMO. | Document the area covered, road direction, distance units and closures. Compare several known routes and label simulated observations generated on a real map. |
| Observed traffic speeds | Public sensor datasets such as METR-LA or PEMS-BAY were discussed as possible benchmarks. They would describe their own cities. | Obtain timestamped, geographically identified readings with units and provenance. Check duplicates and missing speeds, then evaluate each dataset under its own location label. |
| Teacher-supplied data | The current training script generates its own data. A general upload-and-train workflow is a next step. | Agree on a CSV schema, map the columns to known segments and time zones, validate rows and reserve a chronological holdout. Report row counts, rejected rows, MAE, RMSE and R² for both models. |
| GPU training | We discussed NVIDIA RAPIDS **cuML** on the RTX 3050 with 6 GB VRAM. The saved model and results above are from the existing CPU workflow. | Benchmark the same features and time split on CPU and GPU. Record peak memory, dataset shape, training time, model settings and scores. Measure capacity for the actual feature matrix before quoting a row limit. |

Data references · [Training source](../ml/train.py) · [Synthetic observations](../ml/traffic.csv) · [Bundled model and scores](../ml/traffic_model.json) · [Prediction service](../ml/prediction.py)

## Computer Networks lab

There are two demonstrations to give in the CN evaluation. **On the website**, Analytics displays measurements from a Python discrete-event network simulation. **In Packet Tracer**, the class can inspect how packets move between the dispatch center, hospital and ambulance when a roadside router goes offline. The driving route is a sequence of roads. A packet path is a sequence of network hops.

The Python simulator sends five message types — Dispatch, RouteUpdate, Telemetry, CapacityUpdate and ACK. Ten seeded trials run for each of four scenarios. Dispatch/update delay uses those two time-sensitive message types. The packet-loss percentage includes all message types.

| Simulated scenario | Mean dispatch/update delay | 95th percentile delay | Packet loss |
| --- | ---: | ---: | ---: |
| Normal load | 48.76 ms | 63.20 ms | 0.10% |
| High telemetry load | 264.96 ms | 361.48 ms | 24.94% |
| Roadside unit failure | 59.75 ms | 87.62 ms | 0.10% |
| Vehicle relay | 70.62 ms | 89.65 ms | 0.10% |

High telemetry load produced the largest delays and losses in these runs. The roadside-failure scenario took **97.93 ms on average** to recover in the Python simulation. Analytics also shows throughput and hop counts. Packet Tracer convergence time still needs to be observed separately.

### Packet Tracer topology

```mermaid
flowchart TD
    D["Dispatch PC"] --- C["Core router"]
    H["Hospital PC"] --- C
    C --- A["RSU-A"]
    C --- B["RSU-B"]
    A --- B
    A --- G["Ambulance gateway"]
    B --- R["Vehicle relay"]
    R --- G
    G --- V["Ambulance PC"]
```

Five routers and three endpoint PCs form the lab. The dispatch, hospital and ambulance PCs use separate LANs. OSPF area 0 and configured link costs give the ambulance network a preferred path through RSU-A and an alternative through RSU-B and the vehicle relay. The saved topology passed its structural checks and opened in Packet Tracer 9.0.1. For the remaining classroom evidence, capture a successful delivery, trace the hops before and after disabling RSU-A, and restore the topology. The expected serial cost changes from 17 to 30.

Network references · [Native Packet Tracer file](../network/SafeRoute.pkt) · [Addressing, expected paths and lab walkthrough](PACKET_TRACER.md) · [Network simulator](../network/network_lab.py) · [Measured scenario data](../network/network_report.json)

## How the four courses connect

| Course | What our work demonstrates | What to show during evaluation |
| --- | --- | --- |
| **Software Engineering** | Requirements, actors, use cases, state transitions, role boundaries, exceptions, audit history and acceptance criteria. | Register a case, have the hospital decline, recover to a new destination and inspect the recorded decisions. |
| **Data Structures and Algorithms** | C# directed graphs, travel-time weights, Dijkstra, A*, stable min-heaps and segment-tree interval queries. | Compare the same route under both algorithms, close a road, then run a speed query over a chosen interval. |
| **Introduction to Data Science** | A speed prediction target, a chronological split, an average baseline, a Random Forest and forecast fallback. | Explain one row of traffic data, interpret both models’ errors and show how a lower speed changes a road’s travel time. |
| **Computer Networks** | The application exchanges HTTP/JSON messages. The separate CN lab studies telemetry load, routing redundancy, packet loss and recovery. | Explain one simulated delay measurement, then show primary and failover paths in Packet Tracer when the live lab evidence has been recorded. |

The four SRS chapters are **Introduction**, **Literature Review**, **Specific Requirements** and **System Design**. Chapter 1 defines the dispatch problem and project scope. Chapter 2 relates prior work on ambulance routing, hospital choice, traffic prediction and communications to the design. Chapter 3 specifies the roles, use cases, functional and non-functional requirements, data requirements and network scenarios.

Chapter 4 contains two class views, a use case diagram, an activity diagram and a swimlane diagram. The **domain class view** shows the incident’s relationship to its creator, assigned ambulance, destination, route results and audit events. The **service class view** shows dependencies such as the routing engine using the graph and heap. Its dashed arrows indicate a service using another component. The **use case diagram** connects the four human actors to their goals. The **activity diagram** follows branches such as an unavailable hospital. The **swimlane diagram** assigns those steps to the dispatcher, chatbot/API, routing/ML services, driver and hospital operator.

The SRS lists Muhammad Haseeb, Asad Ali Subhani, Hisban and Umar as the project team. System design and software engineering are supervised by Ma’am Hijab Zehra. [SafeRoute SRS, chapters 1–4](https://chatgpt.com/library?file_id=libfile_f338214581bc8191862a3361869106cb&account_id=personal)

## What we have verified

These are **recorded local results from 19–20 November 2026**. Each result has a scope and environment. The routing-core coverage, the full dispatch workload and the packet simulation measure different things.

| Area | Recorded result | What that establishes |
| --- | --- | --- |
| Routing correctness | The original suite passed 22 checks, including 6,144 independent shortest-path comparisons. The expanded suite passed 40 checks. | Both algorithms were checked against an independent shortest-path calculation, including unreachable cases, closures, directed roads, ties and invalid input. |
| Routing-core coverage | 158/158 instrumented lines and 140/140 branches in `SafeRoute.Core`. The SRS coverage target for this module is 70%. | The expanded run exercised every instrumented line and branch in that assembly. API, frontend and Python coverage are separate questions. |
| Authentication and role access | 41 access checks passed on Windows. | Sign-in, scoped access and account controls were exercised against the local application. |
| Dispatch workflow | 47 SQLite workflow checks passed. The recorded interactive walkthrough also covered chat, acceptance, driver handoff, closure and manual registration after a chat error. | Multi-role actions, conflicts, proposal handling and restart persistence worked under the documented conditions. The automated mobile and mocked chat-outage browser checks remain open. |
| Capacity and concurrency | Two API processes, eight dispatcher sessions, 50 ambulances, 20 facilities and 100 simultaneously open cases. Fifty were assigned, fifty stayed queued. Free beds went from 77 to 27. | Each assigned case consumed one distinct ambulance and one bed. In the deliberate last-unit and last-bed conflicts, one confirmation committed and the other returned HTTP 409. |
| Local dispatch timings | The measured SQLite workload took 4.48 seconds. The 95th-percentile preview with resources available was 240.56 ms. Successful confirmation was 285.27 ms at the 95th percentile. | These are client-observed operation times for the specified workload and machine. They are distinct from driving ETAs. |
| Availability sample | All 13 rounds passed over about one minute. Each round checked the homepage, API identity and health endpoint, for 39 successful responses. | The local entry points responded throughout that sample. A longer observation window is still needed. |
| Packaging and lab assets | The recorded Release build completed with zero warnings and errors. The clean publish check retained required web assets and excluded private runtime data. The native topology opened and passed structural checks. | There is an offline laptop demonstration and a separately inspectable network lab. Live packet delivery and failover evidence remain open. |

Evidence · [Dated build record](BUILD_PLAN.md) · [Coverage report](ROUTING_COVERAGE.md) · [Dispatch load trial](DISPATCH_LOAD.md) · [Availability trial](AVAILABILITY.md) · [Raw evidence](evidence/)

## What we do next

1. **Finish one visual journey end to end.** Use the dispatcher sequence **Overview → Register incident → Review two routes → Confirm dispatch**. Carry the selected design tokens, Heroicons, form feedback and mobile layout through this sequence. Demonstrate success, a newly unavailable resource and a hospital decline. This gives the rest of the screens a tested design to follow.
2. **Prepare data we can explain to the teacher.** Keep hospital identity, capacity, road geometry and observed speed in separate datasets with provenance, units and timestamps. Add the external CSV evaluation workflow. Repeat the baseline/forest comparison on held-out observations and record the exact dataset used.
3. **Collect the missing evaluation evidence.** Run the timed dispatcher task, finish the automated mobile and chat-outage checks, and capture packet delivery and failover in Packet Tracer. Record who or what was tested, the environment, the date and the outcome.
4. **Verify additional environments.** Run the dispatch workflow against a disposable MySQL schema, perform a Linux startup and dispatch, and observe availability for longer. Keep these results alongside the existing Windows/SQLite measurements.

**Later ideas discussed.** The PRD leaves traffic-management suggestions (FR-26) and ER-load forecasting (FR-38) as optional future features. Earlier notes also explored uncertainty-aware routing, scenario replay on a Lahore map, richer traffic features and prediction horizons, multi-ambulance assignment, route explanations with model-feature attribution, and multilingual or voice-assisted chat. A dark map-first control-room theme and a collapsible chat drawer were design explorations. They are candidates for future evaluation. The current release uses the screens and local assistant described above. [Earlier planning notes](https://chatgpt.com/library?file_id=libfile_1af5e8679dd08191b2b02e4fd8336b93&account_id=personal)

### Specification files

| Available now | Purpose |
| --- | --- |
| [PRD](PRD.md) and [Architecture](ARCHITECTURE.md) | Product scope, users, release scenarios, component boundaries and data ownership. |
| [Design](DESIGN.md) and [Security](SECURITY.md) | Transactions, hospital decisions, endpoints, privacy, role checks and local deployment boundaries. |
| [Setup](SETUP.md), [Build record](BUILD_PLAN.md) and [Tasks](TASKS.md) | Run the project, find dated evidence and see which checks are still pending. |
| [Packet Tracer lab](PACKET_TRACER.md), [Coverage](ROUTING_COVERAGE.md), [Capacity](DISPATCH_LOAD.md) and [Availability](AVAILABILITY.md) | Reproduce each course demonstration or measurement. |

The TXT also proposes **`docs/UI_SPEC.md`** for screen and state contracts, **`docs/openapi.yaml`** for request/response examples, **`docs/DATABASE_SCHEMA.md`** for relationships and reservation accounting, **`docs/DATA_MODEL_SPEC.md`** for data provenance and the teacher’s evaluation format, and **`docs/ACCEPTANCE_TESTS.md`** for the SRS-to-test mapping. These are candidate deliverables. The table links to the documents already in the project.

## GitHub issue drafts

The TXT asks for 20–25 issues with one branch per issue. Below are **24 suggested issues**. Each describes a unit of work that can start from the current project, a fixture, or a self-contained design example. The numbers are local to this README. A branch name and a completion check are provided so the team can create and assign the tickets later.

| # | Issue | Suggested branch | Done when |
| ---: | --- | --- | --- |
| 1 | Define the Tailwind visual tokens | `ui/tailwind-tokens` | A sample card, button and status pill use named colors and spacing, include a visible focus state and build locally. |
| 2 | Map navigation to Heroicons | `ui/heroicons-navigation` | Each navigation destination has a documented icon and an accessible name. Ambulance, hospital and incident remain distinguishable. |
| 3 | Evaluate HeroUI shared components | `ui/heroui-controls` | A standalone dialog and select are compared with the existing controls for keyboard use, focus return and consistency. The component choice is recorded. |
| 4 | Define the incident form in Formik and Yup | `ui/incident-form` | A form fixture accepts a known site, incident type and severity 1–5, flags missing or invalid fields and produces the existing registration payload. |
| 5 | Improve the map legend | `ui/map-legend` | Both map modes label each pin type, each transport leg and the closed-road pattern. The legend remains readable at phone width. |
| 6 | Make route comparison easier to interpret | `ui/route-comparison` | A user can identify pickup minutes, onward minutes, expanded nodes and compute milliseconds from one comparison, including the weight source and time. |
| 7 | Clarify operator recovery messages | `ui/dispatch-recovery` | Existing responses for no ambulance, no hospital and stale confirmation each have a distinct explanation and a valid next action. |
| 8 | Review the driver console on a phone | `ui/driver-phone` | A narrow-screen walkthrough demonstrates assignment, destination decision, the next journey action and the empty state. |
| 9 | Clarify reserved versus free hospital beds | `ui/hospital-capacity` | The capacity control and a worked decline example use unambiguous wording. An operator can explain when the count decreases and when it is restored. |
| 10 | Verify mobile dispatcher navigation | `test/mobile-dispatch` | Automated evidence covers opening navigation, reaching incident details and using the primary controls at a narrow viewport. |
| 11 | Verify registration during a chat outage | `test/chat-outage` | With chat forced to fail, the browser test opens the regular form, registers a case and finds it in the queue. |
| 12 | Run the timed dispatcher usability trial | `se/dispatcher-usability` | A participant registers, previews and confirms a fictional case. The record includes elapsed time, errors, assistance and completion. |
| 13 | Curate the Lahore facility directory | `data/lahore-facilities` | A sample includes source identifiers, coordinates, city selection criteria and duplicate handling. Every retained facility can be traced to its source. |
| 14 | Specify hospital capacity provenance | `data/capacity-provenance` | A sample schema identifies the facility, free beds, ER status, timestamp and whether the record was observed, operator-entered or simulated. |
| 15 | Define an external traffic CSV contract | `ids/traffic-csv-contract` | Example valid and invalid rows specify time zone, segment, speed and units, with a rule for unknown segments and missing observations. |
| 16 | Create an independent holdout evaluation | `ids/holdout-evaluation` | A standalone fixture demonstrates a time-ordered split and produces both baseline and forest metrics, including row counts and date ranges. |
| 17 | Benchmark cuML on the project laptop | `ids/cuml-benchmark` | A reproducible CPU/GPU comparison reports feature shape, memory use, training time and scores on the same split, or records an observed compatibility blocker. |
| 18 | Check a real road-network extract | `data/lahore-road-sample` | A small traceable Lahore extract preserves one-way direction and distance units and can be compared with known sample connections. |
| 19 | Record normal packet delivery | `cn/packet-delivery` | The original Packet Tracer file produces a saved result for a dispatch-to-ambulance ping/PDU and the primary hops. |
| 20 | Record roadside failover and recovery | `cn/rsu-failover` | From the supplied topology, save traces before failure, during recovery and after restoration, including any lost probes. |
| 21 | Validate the MySQL profile | `test/mysql-workflow` | A disposable schema passes the documented dispatch flow, including a competing reservation, scoped role access and case closure. |
| 22 | Verify Linux startup and dispatch | `test/linux-startup` | Record prerequisites and demonstrate sign-in, a preview, confirmation and closure on Linux. |
| 23 | Extend the availability observation | `test/availability-window` | An agreed observation period has timestamps, interval, total rounds, failures and observed availability. |
| 24 | Map acceptance criteria to evidence | `docs/acceptance-matrix` | Each selected SRS requirement points to a test, an expected result and a dated outcome or explicitly pending evidence. |

## Run the project

From the project root on Windows, use the **.NET 10 SDK** and **Python 3.10 or newer**. Start the local application in PowerShell.

```powershell
.\Start-SafeRoute.ps1
```

Open `http://127.0.0.1:5080`. On a fresh installation, follow the first-start administrator password prompt. For a multi-role demo, create a dispatcher, a driver linked to AMB-01 and a hospital operator linked to H-02. Use separate browser profiles or sign out between roles. If an older instance already occupies the default port, start the current project with `.\Start-SafeRoute.ps1 -Port 5081` and open that port instead.

The built frontend and traffic tables ship with the project. For frontend development, run `npm install` and `npm run build` from `frontend/` after editing. For a routing check from the project root, run `dotnet run --project tests/SafeRoute.Checks -c Release`. The setup guide contains the commands for the remaining suites and optional database profile.

| Project path | What to find there |
| --- | --- |
| `frontend/src/` | React shell, shared controls, street and geographic maps, incident screens, operator workspaces, chat, administration and analytics. |
| `frontend/public/` and `frontend/build.mjs` | Editable HTML, shared CSS and the frontend build script. |
| `backend/` and `backend/wwwroot/` | C# application logic and built assets served to the browser. |
| `ml/`, `network/` and `database/` | Python workers, training code, synthetic CSV, model artifact, SQL schema and network simulator. |
| `routing-engine/` | Graph, search algorithms, priority heap, interval tree and reference dispatch fixture. |
| `network/` | Native `SafeRoute.pkt` classroom topology. |
| `tests/` and `tools/` | Routing, workflow, access, load, topology, packaging and browser checks, plus availability and database utilities. |
| `docs/` and `docs/evidence/` | Project specifications, this status README, test reports and underlying evidence. |

Quick references · [Project entry point](../README.md) · [Setup and full dispatch walkthrough](SETUP.md) · [Documentation index](README.md) · [Current task list](TASKS.md)
