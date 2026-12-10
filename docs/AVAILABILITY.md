# Control-center availability trial

On 20 November 2026, all 13 scheduled rounds passed on the local full-stack instance at `http://127.0.0.1:5081`. The observation lasted 60.225 seconds, from 16:24:25 to 16:25:26 Pakistan time. Each round sent three public HTTP requests, for 39 successful responses. [Raw observations](evidence/control-center-availability.json)

## What a successful round means

| Request | Required result |
| --- | --- |
| `GET /health` | HTTP 200 with SafeRoute application identity and status `ok` |
| `GET /api` | HTTP 200 identifying SafeRoute version 1.0 |
| `GET /` | HTTP 200 with the SafeRoute page title and the console script reference |

The runner sends all three requests together every five seconds with a two-second timeout per request. It records UTC timestamps, status, elapsed milliseconds and any failure. Sample availability is the number of passing rounds divided by all rounds. Outages between probes can be missed. The result covers the local website entry points during this minute. Sign-in, database writes and multi-role dispatch have separate workflow tests. Longer-term uptime remains unmeasured.

## Repeat the measurement

Run the website first. From the project root, use Node.js 18 or newer and the actual listening port.

```powershell
node tools/check-availability.mjs http://127.0.0.1:5081
```

To save a separate run, pass an output path, number of rounds and interval in milliseconds. The destination directory must exist.

```powershell
node tools/check-availability.mjs http://127.0.0.1:5081 docs/evidence/availability-repeat.json 13 5000
```

The command exits with 0 when all rounds pass, 1 when a probe fails and 2 for an invocation or output error. As a negative check, one round against the earlier read-only milestone on port 5080 failed the application identity and version checks even though its endpoints returned HTTP 200.
