# Operator interface

React 19 renders the role workspaces. The shared button uses HeroUI. Navigation and action symbols come from Heroicons. Tailwind compiles the layout and control styles. Inter is bundled for offline use, with Roboto and system fallbacks. Formik tracks form state and Yup checks it before submission. Each field error is announced and linked to its control. The API rechecks permissions, availability and record versions.

| Role | Screens and primary controls | Recovery |
| --- | --- | --- |
| Dispatcher | Overview, Incidents, Fleet, Hospitals, Analytics and Assistant. Register a location, type and severity, inspect both legs and confirm. | An unreachable unit or hospital leaves the case queued. Reopen the plan when resources change. A conflict requires a fresh preview. Manual registration remains available during a chat error. |
| Driver | Assigned unit, route, next journey step, manual position, simulated position and blocked-segment report. | An unlinked driver sees how to request a link. Transport waits for hospital acceptance. An unreachable leg requires route review. |
| Hospital | Incoming notices, accept/decline and free-bed/ER form. | A decline returns the reserved bed. A stale capacity form can load the latest count before another edit. |
| Administrator | Dispatch screens plus accounts, resource creation, directed roads, graph import and model selection. | Role changes clear the old role's resource choice. Invalid account input remains editable. |

The street diagram and geographic map use the same graph. Blue U pins identify units, teal plus pins identify hospitals and orange exclamation pins identify incidents. A blue route leads to the scene, a green route leads to the hospital and a dashed red segment is closed. Route review reports driving minutes, expanded nodes and algorithm compute milliseconds. The mobile shell uses a navigation drawer.

The most important field rules are a mapped incident location, a supported emergency type, severity 1–5, whole free beds from 0–1,000 and a 3–200-character reason when the dispatch operation requires an override. Current-resource conflicts are displayed after submission. A valid preview alone leaves both resources available.
