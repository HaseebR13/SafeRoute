# Routing-core unit-test coverage

SafeRoute met the 70% routing-core unit-test coverage target in SRS chapter 3, NFR-10 (page 39 of SafeRoute_Complete.docx). The project uses the collector's executable-line coverage for that target and reports branch coverage separately.

## Results on 20 November 2026

| Core test run | Checks passed | Covered lines | Covered branches |
| --- | ---: | ---: | ---: |
| Original suite | 22 | 137 / 158 (86.71%) | 107 / 140 (76.43%) |
| Expanded suite | 40 | 158 / 158 (100%) | 140 / 140 (100%) |

Both runs used the same production sources, Microsoft Code Coverage Console 18.11.0.0, Windows x64, .NET 10 and a Debug build with symbols. The collector included only `SafeRoute.Core.dll`, which contains Routing, MinHeap, Recommendation, SpeedIntervals and DemoData. The percentages use the assembly totals reported in Cobertura XML. Compiled methods can share source lines. The API, frontend, Python services and test executable are outside this measurement.

[Original coverage report](evidence/routing-coverage-baseline.xml) · [Expanded coverage report](evidence/routing-coverage.xml)

## What the new checks exercise

| Component | Behavior verified |
| --- | --- |
| Speed interval segment tree | All 15 inclusive intervals in a five-observation series match independently computed arithmetic means. A length of five exercises padding in the tree. Empty, reversed and out-of-range queries are rejected. The original suite exercised none of this file's 20 distinct executable source lines. |
| Graph and A* | Empty graphs, repeated or blank IDs, nonfinite coordinates and coordinates outside geographic limits are rejected. A graph with valid extreme coordinates and no roads returns an unreachable destination. |
| Stable priority heap | A nonfinite insertion priority is rejected. Popping an empty heap raises the expected exception. |
| Dispatch planner | Invalid incident locations and algorithms are rejected. Under A*, equally fast eligible ambulances and hospitals are ordered by ID even when supplied in reverse order. |

Both runs also include 6,144 comparisons between Dijkstra or A* and an independent Floyd–Warshall shortest-path calculation. Coverage measures execution. The assertions and oracle comparisons check behavior. The expanded suite passed independently in Release mode.

## Repeat the measurement

From the project root on Windows, with Python, the .NET 10 SDK and Microsoft Code Coverage Console installed:

```powershell
python tests/routing_coverage.py
```

The runner locates the collector on PATH or through Visual Studio Installer. For a custom installation, pass `--collector "C:\path\to\Microsoft.CodeCoverage.Console.exe"`. It builds the Debug checks, runs them under the collector, requires a passing suite and verifies that the report contains only the core assembly. A result below 70% line coverage returns a failing exit status.

The default output is `.work/routing-coverage.xml`. To refresh the recorded final evidence after an intentional rerun, use the following command. The baseline is retained for comparison.

```powershell
python tests/routing_coverage.py --output docs/evidence/routing-coverage.xml
```
