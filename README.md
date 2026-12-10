# SafeRoute

SafeRoute is a full-stack ambulance dispatch website for a simulated Lahore service area. From the project root, start it in PowerShell with `.\Start-SafeRoute.ps1`. The default address is http://127.0.0.1:5080. If that port is serving the earlier read-only milestone, use `.\Start-SafeRoute.ps1 -Port 5081`.

[Setup and dispatch walkthrough](docs/SETUP.md) · [Documentation index](docs/README.md) · [Project tasks](docs/TASKS.md)

| Folder | Contents |
| --- | --- |
| `docs/` | Product requirements, design, architecture, security, setup, build history and measurement evidence |
| `frontend/` | Editable React components, HTML, CSS, dependencies and frontend build script |
| `backend/` and `routing-engine/` | ASP.NET Core API, built web assets and C# routing library |
| `ml/` and `database/` | Traffic training, predictions, SQL schema and database workers |
| `network/` | The [Cisco Packet Tracer topology](network/SafeRoute.pkt) |
| `tests/` | Routing, workflow, capacity, packaging, browser and topology checks |
| `tools/` | Availability probe, database transfer and topology build utilities |

The largest raw Lahore road exports in `data/raw/` use Git LFS. Run `git lfs pull` after cloning if you need those source files. The packaged Liberty Market map is included directly in Git.

## Updated interface

### Liberty Market dispatch and replay

Run ` .\Start-SafeRoute.ps1 -Liberty ` to open the corridor workspace on port 5081. It has its own SQLite database and first-start admin password. Register an incident at Liberty Market, preview the assignment, then select another available unit and preview again to compare the remaining four-minute fleet coverage.

The offline corridor uses the supplied OpenStreetMap road export (© OpenStreetMap contributors, ODbL). It contains the mutually reachable directed streets within a 1.55 km node radius around the market. The three hospital locations are snapped to nearby street nodes, 10–65 m from the supplied coordinates. Entrances and emergency capabilities are unverified. Ambulance staging, ER status and beds are scenario inputs. Travel times use speed tags where available and assumed road-class speeds elsewhere. To regenerate the packaged extract from the local preprocessed tables, run `python tools/prepare_liberty.py`.

In **Analytics → Dispatch strategy replay**, choose quiet or burst calls. Each strategy starts from an independent copy of the same available units, hospital capacity, closures and speed snapshot. Ten FIFO calls use the same locations. The coverage strategy uses remaining coverage to choose among units within one minute of the fastest pickup. Coverage counts representative junctions (one per occupied cell of a 5 × 5 grid). Inspect the median and 90th-percentile time to scene alongside queued and unserved counts. Response times include waiting and exclude unserved calls. Replay advances a simulated clock and does not reserve resources in the operational database.

The offline build includes Heroicons, HeroUI buttons, Tailwind CSS, a bundled Inter font and Formik forms with Yup validation. Run the existing PowerShell launcher for a local demonstration. To rebuild the frontend, run `npm ci` followed by `npm run build` from `frontend/`.

[Role workspaces and form rules](docs/UI_SPEC.md) · [Software requirements](docs/SRS.md) · [API contract](docs/openapi.yaml) · [Independent issue drafts](docs/GITHUB_ISSUES.md)
