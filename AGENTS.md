# Repository Guidelines

## Project Structure

SafeRoute simulates ambulance dispatch in Lahore. Put HTTP endpoints, authorization, and dispatch workflows in `backend/`. Keep graph algorithms and route ranking in the C# library under `routing-engine/`.

Edit React components in `frontend/src/` and HTML and Tailwind CSS in `frontend/public/`. The frontend build writes deployable assets to `backend/wwwroot/`. The SQL schema and storage adapter live in `database/`, traffic models in `ml/`, and the Packet Tracer lab in `network/`. Find verification scripts in `tests/` and the API contract in `docs/openapi.yaml`.

## Build and Run

Use the .NET 10 SDK and Python 3.10 or newer. Run commands from the repository root unless indicated.

- `.\Start-SafeRoute.ps1` builds and starts the app with SQLite at `http://127.0.0.1:5080`. On first launch, choose a password for the local admin account.
- `dotnet build backend -c Release -p:UseAppHost=false` compiles the API and routing library.
- From `frontend/`, run `npm ci` followed by `npm run build` with Node 22.12 or newer to rebuild the web assets.

## Coding Style

Use four spaces in C# and Python and two in JSX. Use PascalCase for C# types and methods and React components, camelCase for JavaScript helpers, and snake_case for Python functions and scripts. The .NET projects enable nullable reference checks and treat warnings as errors.

## Testing

- Run `dotnet run --project tests/SafeRoute.Checks -c Release` for routing assertions. On Windows, `python tests/routing_coverage.py` uses Microsoft Code Coverage Console to enforce 70% executable-line coverage for `SafeRoute.Core`.
- Run `python tests/workflow.py` for API and persistence changes. It exercises competing dispatches against temporary storage.
- Run `python tests/browser.py` for UI changes using Playwright and Chromium. Name new scenario scripts after the behavior they check, following `tests/dispatch_load.py`.

## Commits and Pull Requests

Recent commits use short, plain-language subjects such as `Add initial project structure`. Use an imperative verb and identify the affected feature. In a pull request, describe the behavior change, link any related issue, and list the checks you ran. Include a screenshot for visible console changes.

## Agent Instructions

Prefix shell commands with `rtk`, for example `rtk git status`.
