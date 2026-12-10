# Dispatch capacity trial

On 20 November 2026, SafeRoute opened 100 incidents and assigned the first 50 in its severity/FIFO queue to 50 distinct ambulances. The other 50 remained registered. The 20 hospitals started with 77 free beds and finished with 27. Each hospital's decrease matched its own assigned case count. [Recorded JSON](evidence/dispatch-load.json)

## Reproduce the trial

Run from the project root with .NET 10 and Python 3.10 or newer.

```powershell
dotnet build backend -c Release -p:UseAppHost=false
python tests/dispatch_load.py
```

The runner prints JSON after every assertion passes and exits with an error on the first failure. To retain a new measurement, pass `--report <filename.json>`. The parent directory must already exist. The runner creates a fresh database, starts two API processes and removes the test directory afterward. Your running website can stay open.

## Workload and acceptance

1. The administrator prepares 50 available units and 20 open hospitals on the fictional Lahore graph. A fixed seed (2026) chooses reachable locations. Static road speeds keep confirmations comparable across five-minute forecast boundaries.
2. Eight dispatcher accounts submit 100 registrations in concurrent batches. Each severity appears 20 times. Once all 100 cases are open together, the test compares the complete board queue against an independent sort by severity descending, creation time ascending and ID ascending. Concurrent requests can produce a different arrival order on each run.
3. Two cases request the **same ambulance and different hospitals**. Two other cases request **different ambulances and the last bed at H-01**. Each pair previews both plans before it submits either confirmation. The two requests go to different API processes. For each race one request must succeed and the other must return HTTP 409.
4. Dispatchers work through the top 50 in batches and obtain fresh recommendations after conflicts. The test reconciles assigned cases, unique units, remaining fleet availability and every hospital's free beds against the final board. It previews each of the 50 queued cases again and requires `no_ambulance`.

This measures **100 simultaneously open cases with up to eight requests in flight**. The clients deliberately choose the highest-priority batch. Dispatchers retain the application's normal ability to review a specific incident.

## Recorded local timing

| API operation | Requests | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Register | 100 | 29.00 ms | 57.13 ms |
| Preview with available resources | 82 | 63.49 ms | 240.56 ms |
| Confirm successfully | 50 | 135.76 ms | 285.27 ms |
| Reject a stale confirmation (HTTP 409) | 32 | 96.39 ms | 287.80 ms |
| Preview with fleet exhausted | 50 | 16.12 ms | 38.61 ms |

The timed workload took 4.48 seconds on Windows with SQLite. Each sample measures the requesting client's elapsed time through response parsing. The 95th percentile uses nearest rank. The total includes registration, checks and the final previews, and excludes server startup and fixture setup. The 32 conflicts include the two deliberately forced conflicts. Timing and incidental conflicts vary with machine load and request order. [Test implementation](../tests/dispatch_load.py)
