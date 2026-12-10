# SafeRoute setup and walkthrough

SafeRoute is a full-stack ambulance dispatch website. The React console, ASP.NET Core API, relational database and Python traffic service run together on a laptop. The supplied Lahore service area, traffic observations and resource capacities are simulated. Incident registration, reservations, account permissions and status changes are persisted.

## Run on Windows

Start with the [documentation index](README.md) for requirements, architecture, design, security, course labs and remaining tasks.

From the project root in PowerShell:

```powershell
.\Start-SafeRoute.ps1
```

Open **http://127.0.0.1:5080**. Keep the terminal open while using the site. On a fresh installation choose a password of 12–128 characters and sign in as `admin`. On an existing installation use your previous username and password. The first database startup imports the password hashes from the earlier `App_Data/accounts.json` file in one transaction. Older driver and hospital accounts can be linked to their resources in Administration.

Prerequisites are the .NET 10 SDK and Python 3.10 or newer on PATH. SQLite and the supplied prediction service use Python's standard library. The built React application, Leaflet map assets and trained model ship in the project. Starting the website requires no npm installation, Python package download, external map provider or API key. Use `-Port 5081` for a different port. To select a specific Python installation, set `SAFEROUTE_PYTHON` to its executable path.

On Linux, set `SAFEROUTE_PYTHON=python3`, choose a first-start `SAFEROUTE_ADMIN_PASSWORD`, then run `dotnet run -c Release --project backend -- --urls http://127.0.0.1:5080`. Keep credentials in local environment variables or a secret manager.

If port 5080 is already serving the earlier read-only milestone, use `.\Start-SafeRoute.ps1 -Port 5081` and open **http://127.0.0.1:5081**. The full application's `/api` response includes `"version": "1.0"`. Sign in with the account from the same SafeRoute data directory.

## Reuse an existing local demo database

This source distribution starts with fresh simulated resources by default. To use the accounts and incidents from an earlier copy, stop that running instance and back up its `backend/App_Data` directory. Set `SAFEROUTE_DATA_DIR` to the absolute path of that directory before starting the updated launcher. Keep that database and its key directory together.

## Walk through a dispatch

1. In **Administration → Add account**, create a Dispatcher account, a Driver linked to **AMB-01**, and a Hospital account linked to **H-02**. The initial administrator can also operate the dispatch console. Use separate browser profiles or sign out between roles.
2. In **Overview → New incident**, choose **Liberty Market**, **Road collision** and a severity. **5 is the highest priority**. Incidents with equal severity are ordered by waiting time.
3. Open the incident, select **Find recommendation**, inspect both route legs and the Dijkstra/A* comparison, then choose **Confirm dispatch**. With untouched starting resources the recommendation is AMB-01 and West Medical Centre. Traffic predictions change the ETA throughout the day.
4. In the hospital account, select **Accept arrival**. In the driver account, **Acknowledge and depart**, **Arrive at scene**, **Start transport**, then **Arrive at hospital**. The driver can send a manual location, simulate position updates every two seconds or report a road blockage.
5. In the dispatch console, **Close incident**. The ambulance becomes available again. The admitted patient consumes the reserved bed. Export the incident list with **Incidents → History** (the download button).

To test the alternative flow, decline the arrival before hospital handoff. SafeRoute restores that bed, keeps the assigned ambulance and marks the incident as needing a new destination. A dispatcher reviews and confirms the replacement. Selecting the isolated crossing demonstrates an incident that must stay queued.

## What each role can do

| Role | Workspace |
| --- | --- |
| Dispatcher | Register, prioritize and cancel incidents. Compare routes, confirm assignments, justify overrides, inspect live resources, use chat and export history. |
| Driver | View only the linked unit and its assignments, acknowledge orders, update journey states and positions, and report a blocked route segment. |
| Hospital | View its own incoming notices with ID, severity, ETA and status. Accept or decline arrivals and update free beds and ER availability. |
| Admin | Operate dispatch, create/edit/deactivate accounts, link resources, manage fleet availability, add units/facilities, open or close roads, select a traffic model and inspect audit records. |

The map offers a street diagram and a Leaflet geographic view. Both draw the application’s actual routing graph and work offline. Available capacity means beds **excluding existing reservations**. A route preview has no reservation effect. On confirmation the backend checks the selected journey inside the write transaction. Duplicate confirmation IDs are safe to retry. Each confirmation records a snapshot of the choice, route costs and actor for later review.

## Database profiles

The default profile uses **SQLite** at `backend/App_Data/saferoute.db`. The API creates the schema and initial resources automatically. The database contains accounts, road nodes and edges, units, hospitals, incidents, dispatch decisions, observations, chat proposals, receipts and audit history. Set `SAFEROUTE_DATA_DIR` to an absolute path to change the data and cookie-key directory. Keep this directory private.

The **MySQL** profile uses MySQL Connector/Python and the same C# application endpoints. Supply an existing empty MySQL database, or run the included MySQL 8.4 Compose service if Docker is available. Microsoft SQL Server and SQL Server Management Studio use a different database engine.

For an existing MySQL server, set the host, port, database and project user in the shell. The project account needs permission to create the tables on first startup and read/write application records.

```powershell
python -m pip install -r database/requirements-mysql.txt
$env:SAFEROUTE_MYSQL_HOST = '127.0.0.1'
$env:SAFEROUTE_MYSQL_PORT = '3306'
$env:SAFEROUTE_MYSQL_DATABASE = 'saferoute'
$env:SAFEROUTE_MYSQL_USER = 'saferoute'
$env:SAFEROUTE_MYSQL_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'MySQL project password' -AsSecureString)).Password
.\Start-SafeRoute.ps1 -Database mysql
```

For the Compose option, use the same environment settings, set a separate root password and start the database **before** launching SafeRoute:

```powershell
$env:SAFEROUTE_MYSQL_ROOT_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'MySQL root password' -AsSecureString)).Password
docker compose up -d --wait mysql
```

For an existing SQLite workspace, stop the application, select a fresh empty MySQL database and run `python tools/copy_to_mysql.py backend/App_Data/saferoute.db` **before** the first MySQL launch. The utility copies all identified tables in one transaction and verifies row counts. It refuses a populated target. Switching the profile by itself opens the selected database.

## Traffic, routing and networks

- The service area has 231 graph nodes, including an intentionally isolated crossing. C# implements directed travel-time routing with Dijkstra, A*, a stable binary min-heap and a Haversine heuristic. New weights or closures refresh assigned routes. The analytics page benchmarks identical queries at 225, 2,500 and 10,000 nodes.
- `train.py` generates 4,032 labeled, synthetic speed observations for six directed roads. The first 11 simulated days train the historical-mean baseline and a Random Forest. The final three days provide the chronological holdout. The bundled model uses bootstrap regression trees implemented in Python. Installing `requirements-training.txt` before retraining selects scikit-learn’s RandomForestRegressor. Rebuild the API after regenerating the model.
- `prediction.py` serves predicted speeds to C# over loopback. Weights follow five-minute Lahore time slots. If inference fails, routing uses static speeds and retries. Administration can select the baseline, forest or static model.
- A C# segment tree computes the mean observed speed over a chosen sample interval. Analytics displays the model scores and measured results of a Python discrete-event network simulation. Four scenarios each run ten seeded trials with Dispatch, RouteUpdate, Telemetry, CapacityUpdate and ACK messages. The supplied measurements come from that simulator. The [Packet Tracer lab](PACKET_TRACER.md) includes the native workspace, addressing table and failover walkthrough.
- The dispatcher assistant uses a local intent parser. Try “Draft road collision at Liberty Market severity 4”, “Hospital beds”, “Show queue” and “Explain route SR-0001”. Chat proposals expire after 15 minutes and require confirmation through the same authorization and transaction paths as the forms.

For a multi-turn example, send **Draft road collision at Liberty Market severity 2 or 4**. The assistant asks for one severity. Reply **4** to review the completed proposal, then choose **Confirm proposal** or **Cancel proposal**. To request specific resources, use **Assign AMB-03 to SR-0001 with destination H-03**, substituting an open case and available resources. If a chat request fails, **Open incident form** takes you directly to manual registration.

## Build and verify

To measure the routing core against its SRS coverage target, use the [coverage runner and instructions](ROUTING_COVERAGE.md).

```powershell
dotnet build backend -c Release -p:UseAppHost=false
dotnet run --project tests/SafeRoute.Checks -c Release
pwsh -NoProfile -File tests/Check-Access.ps1
python tests/workflow.py
python tests/dispatch_load.py
python tests/packet_topology.py
python tests/publish.py
```

To check a running full-stack instance, follow the [availability trial](AVAILABILITY.md).

The workflow suite uses a temporary database and two independently running API processes. It checks competing reservations, role boundaries, invalid transitions, declined arrivals, confirmed chat actions, restart persistence, routing fallback and database integrity. To run it against an available MySQL server use `python tests/workflow.py --mysql` with a test account allowed to create and drop disposable schemas.

The browser acceptance runner is `python tests/browser.py`. It uses a separate Chromium profile and the Playwright Node module. Set `SAFEROUTE_PLAYWRIGHT` to the module path if it is outside the normal Node resolution path. Set `SAFEROUTE_CHROME` if Chromium is in a custom location.

For frontend development use Node 22.12 or newer. Run `npm ci` and `npm run build` in `frontend/`. Edit the JSX in `frontend/src` and the HTML and Tailwind stylesheet in `frontend/public`. The build bundles React, Heroicons, HeroUI, Formik, Yup and Leaflet, compiles Tailwind, and copies the Inter font and entry page to `backend/wwwroot/`. The prebuilt website runs offline. Third-party licenses are in `frontend/THIRD_PARTY_NOTICES.txt`.

| Directory | Owns |
| --- | --- |
| `frontend/src` | React role workspaces, map, forms and analytics views |
| `backend` | HTTP endpoints, authorization, database transactions and dispatch workflow |
| `database/`, `ml/`, `network/` | Schema, SQLite/MySQL adapter, traffic data, model and network simulator |
| `routing-engine` | Graph algorithms, min-heap, route ranking and segment tree |
| `tests` | Routing, access, workflow, browser, capacity and saved topology checks |
| `network` | Native Packet Tracer lab |
| `doc` | Project documents, lab instructions and measurement evidence |

Runtime data and private credentials stay out of the distributable project. The local URL serves this laptop. Live emergency-service integrations and a public deployment require their own data sources, credentials and hosting.
