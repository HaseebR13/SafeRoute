# Independent GitHub issue drafts

Each row can start from this release in its own branch. Owners below are proposed team members for planning. Branch names and numbers are suggestions. Verification tasks that already passed on Linux ask for a distinct environment or reproducible evidence.

| # | Title | Proposed owner | Branch | Completion check |
| ---: | --- | --- | --- | --- |
| 1 | Record normal Packet Tracer delivery | Umar | cn/normal-delivery | From the supplied topology, capture one successful dispatch-to-ambulance ping and its primary hops. |
| 2 | Capture roadside failover and restoration | Umar | cn/rsu-failover | Start from the supplied topology, disable RSU-A, record changed hops and lost probes, then restore and retest. |
| 3 | Time the dispatcher registration task | Haseeb | se/usability-trial | Observe a participant creating, reviewing and confirming a fictional case. Record elapsed time, errors and assistance. |
| 4 | Exercise the MySQL profile | Asad Ali Subhani | db/mysql-workflow | Run the workflow suite on a disposable MySQL schema. Save version, reservation conflict, scoped access and closure results. |
| 5 | Verify Linux startup on a second machine | Hisban | qa/linux-clean-start | Use the supplied ZIP on a clean student machine. Record OS, SDK, startup, sign-in, preview, confirmation and closure. |
| 6 | Extend control-center availability measurements | Umar | qa/availability-window | Agree the window and interval. Record timestamps, total rounds, failures and observed percentage. |
| 7 | Capture mobile dispatch behavior on a physical phone | Haseeb | qa/mobile-dispatch | Record the device and viewport. Register, review both legs and confirm with the navigation drawer. |
| 8 | Verify chat-outage recovery in a second browser | Hisban | qa/chat-fallback | Simulate an unavailable chat endpoint. Register through the form and find the case in the queue. |
| 9 | Audit Heroicons navigation labels | Hisban | ui/icon-accessibility | Test each role's navigation with a screen reader. Document the action name for every icon-only control. |
| 10 | Verify modal keyboard focus | Hisban | ui/modal-focus | Open registration via keyboard, navigate all fields, cancel with Escape and confirm focus returns to the opener. |
| 11 | Audit Tailwind contrast and focus states | Haseeb | ui/contrast | Record contrast ratios and focus visibility for primary, secondary, warning and disabled controls in the dispatch journey. |
| 12 | Test form errors in high-zoom layouts | Hisban | ui/form-errors-zoom | At 200% zoom, trigger invalid login, account and capacity values. Each field retains input and has readable feedback. |
| 13 | Demonstrate concurrent confirmation recovery | Asad Ali Subhani | qa/stale-preview | Two sessions preview the same final resource. Capture the conflict, fresh plan and final bed/unit counts. |
| 14 | Verify hospital decline with the driver at scene | Asad Ali Subhani | qa/decline-at-scene | Capture the released bed, retained unit and journey state, replacement acceptance and completed handoff. |
| 15 | Compare the offline map legend at phone width | Hisban | ui/mobile-map-legend | Identify three marker types, both legs and a closed direction in both map modes without external tile requests. |
| 16 | Curate a traceable Lahore facility sample | Haseeb | data/facilities | Record source, identifier, coordinates and duplicate resolution for every sampled facility. |
| 17 | Identify the provenance of ER capacity data | Haseeb | data/capacity | Deliver examples recording facility, ER state, free beds, time and whether the observation is simulated or operator-entered. |
| 18 | Validate a teacher-supplied traffic CSV | Asad Ali Subhani | ids/csv-validation | Use a standalone sample to report accepted/rejected rows, time zones, unknown road IDs and unit conversions. |
| 19 | Evaluate prediction against independent observations | Haseeb | ids/external-holdout | Choose documented independent observations, split in time, compare the forest and baseline and record row counts and metrics. |
| 20 | Benchmark CPU and GPU training | Asad Ali Subhani | ids/gpu-benchmark | On the same feature matrix and split, report memory, runtime, settings and holdout scores or a measured compatibility blocker. |
| 21 | Check a real Lahore road extract | Umar | data/road-sample | Deliver a small traceable sample and verify direction, distance units and connectivity against known segments. |
| 22 | Repeat the synthetic network load measurement | Umar | cn/telemetry-trial | Record simulator parameters and seeded runs, then compare dispatch delay and loss under normal and heavy telemetry. |
| 23 | Verify published offline assets on Windows | Hisban | qa/offline-publish | Disable outside network access after setup and demonstrate sign-in, icons, Inter font, both maps and a saved incident. |
| 24 | Trace a classroom demo to the SRS | Haseeb | docs/demo-evidence | For each selected requirement, publish the expected result, test or manual steps, dated evidence and remaining gaps. |
