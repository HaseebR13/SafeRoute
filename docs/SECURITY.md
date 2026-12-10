# SafeRoute security and privacy

The local release serves simulated dispatch operations on the laptop's loopback interface. A signed-in user receives only the operations and records permitted for that account. The application stores account hashes, case records and session keys outside the web root.

## Access boundaries

| Boundary | Implemented control | Evidence |
| --- | --- | --- |
| Sign-in | ASP.NET Core Identity's password hasher salts stored credentials. New passwords have a 12–128 character limit. Login returns a generic failure for an invalid username or password. The in-process limiter allows 10 requests per source IP per minute. | `Program.cs`, `Accounts.cs`, `tests/Check-Access.ps1` |
| Session | The protected `SafeRoute.Session` cookie uses `HttpOnly`, `SameSite=Strict` and a fixed two-hour lifetime. On each authenticated request the API checks the account's active flag and revision. Account edits invalidate older sessions. | `Program.cs`, account deactivation and restart checks |
| Browser writes | POST requests require the `X-SafeRoute-Request: 1` header. The React application sends same-origin requests. Role authorization and resource checks also run on the server. API responses carry `Cache-Control: no-store`. | `Program.cs`, `Endpoints.cs`, `frontend/src/common.jsx` |
| Resource visibility | Dispatchers and admins see the operational board. Drivers see their linked unit and its assignments. Hospitals see their own capacity and notices containing case ID, severity, state, decision, revision, update time and ETA. | `Dispatch.Board`, `tests/workflow.py` |
| State changes | The server checks the actor, resource, case revision, state transition and destination decision. Confirmations recompute the plan under a database write lock. An account-scoped action key makes an accepted registration or dispatch retry-safe. | `Dispatch.cs`, competing reservation and stale revision checks |
| Chat | The local parser recognizes a bounded set of operations. The backend binds each draft and proposal to its owner. Confirmation uses the regular dispatch methods and rechecks availability. Competing confirmation and cancellation can commit one outcome. | `Assistant.cs`, `IncidentDraft.cs`, two-process proposal tests |
| Map and database inputs | Graph imports validate endpoints, coordinates, costs, duplicate IDs and the combined graph before committing. Application values are passed as SQL parameters. Table names used for role and resource selection come from implementation-defined choices. | `MapEdits.cs`, `Routing.cs`, `storage.py` |

## Data handling

- Incident registration takes a map location, a category and a priority. Use fictional incidents in chat as well. Chat history and override reasons retain the text people enter.
- The unit row stores its latest position. Telemetry audit entries record the actor, unit and time. Confirmed routing snapshots retain the chosen paths and endpoints for decision review. A route snapshot can therefore identify the starting node of a confirmed dispatch.
- Admission and assignment reserve resources in a single transaction. Confirmed selections and overrides include the actor and timestamp. Each cancellation of a pending chat proposal has its own audit entry.
- The database persists conversation and audit records across restarts. There is no scheduled retention purge in this release. The CSV report includes operational case identifiers, location IDs, timestamps and response times.
- Existing `App_Data/accounts.json` hashes can be imported on first startup. The legacy file stays on disk. Keep the database, legacy file, key directory and any backups accessible only to the intended local account or service.

## Running and distributing the application

The supplied launcher binds to `127.0.0.1`. The prediction service also binds to loopback and the database worker communicates with the API through process pipes. The loopback prediction endpoint relies on local host access. The network simulator generates separate academic measurement data.

Cookie protection keys are persisted under the configured data directory. The project configures filesystem persistence without a key encryptor. Access to the directory and its backups is therefore part of the security boundary. A hosted deployment would also need HTTPS, a protected key store and deployment-specific secrets. [Microsoft's Data Protection configuration guide](https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/configuration/overview?view=aspnetcore-10.0)

Use the first-start prompt for the local administrator. The MySQL profile takes credentials from the environment. The Compose configuration binds the database port to loopback. The release project excludes `App_Data` from build and publish inputs.

From the project root, build the Release API and run the checks below. They use temporary accounts and storage. The publish check places synthetic private files in a clean source copy and checks the build and publish outputs.

```powershell
dotnet build backend -c Release -p:UseAppHost=false
pwsh -NoProfile -File tests/Check-Access.ps1
python tests/workflow.py
python tests/publish.py
```

## Course lab data

The capacity runner starts local API processes with a newly created SQLite directory, generated test credentials and eight dispatcher accounts. The resulting report contains counts, timings, test settings and a timestamp. The native network lab contains fictional hosts and private IPv4 subnets. Packaged releases omit application data, generated session keys and local test directories.
