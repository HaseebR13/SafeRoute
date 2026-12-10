"""Exercise the semester dispatch capacity target through two local API processes."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import contextlib
import datetime
import json
import math
from pathlib import Path
import platform
import random
import shutil
import statistics
import tempfile
import time
from urllib.parse import urlencode

from workflow import Client, DLL, PASS, action, server


@contextlib.contextmanager
def isolated_servers():
    directory = Path(tempfile.gettempdir()).resolve() / ("saferoute-load-" + action())
    directory.mkdir()
    try:
        with contextlib.ExitStack() as stack:
            yield [stack.enter_context(server(str(directory), "sqlite")) for _ in range(2)]
    finally:
        for attempt in range(10):
            try:
                shutil.rmtree(directory)
                break
            except PermissionError:
                if attempt == 9:
                    raise
                time.sleep(.2)


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def setup(admin, clients, rng, sites):
    board = admin.request("/board")
    require(not board["incidents"], "Expected an empty test database")
    admin.request("/admin/model", {"model": "static"})
    for unit in board["units"]:
        if not unit["available"]:
            admin.request(f"/admin/units/{unit['id']}/availability", {"available": True})
    for index in range(len(board["units"]), 50):
        admin.request("/admin/resources/units", {"label": f"Test ambulance {index+1}", "node": rng.choice(sites)})
    for hospital in board["hospitals"]:
        beds = 1 if hospital["id"] == "H-01" else 4
        admin.request(f"/hospitals/{hospital['id']}/capacity", {"beds": beds, "er": True, "updated": hospital["updated"]})
    for index in range(len(board["hospitals"]), 20):
        admin.request("/admin/resources/hospitals", {"label": f"Test hospital {index+1}", "node": rng.choice(sites), "beds": 4})
    for index, client in enumerate(clients):
        name = f"load-desk-{index+1}"
        admin.request("/admin/users", {"username": name, "role": "Dispatcher", "password": PASS})
        client.login(name)


def run(addresses):
    admin = Client(addresses[0])
    admin.login("admin")
    clients = [Client(addresses[i % len(addresses)]) for i in range(8)]
    rng = random.Random(2026)
    sites = sorted(site["id"] for site in admin.request("/map")["sites"] if site["id"] != "isolated")
    setup(admin, clients, rng, sites)
    registrations = [{"node": rng.choice(sites), "severity": i % 5 + 1, "kind": "Road collision", "actionKey": action()}
                     for i in range(100)]
    samples = defaultdict(list)

    def timed(client, path, data=None):
        start = time.perf_counter()
        code, result = client.request(path, data, status=None)
        return code, result, (time.perf_counter() - start) * 1000

    with ThreadPoolExecutor(len(clients)) as pool:
        def wave(path, jobs, metric, allow=(200,)):
            futures = [pool.submit(timed, client, endpoint, body) for client, endpoint, body in jobs]
            results = []
            for future in futures:
                code, value, elapsed = future.result()
                require(code in allow, f"{path} returned {code}: {str(value)[:200]}")
                samples[f"{metric} HTTP {code}"].append(elapsed)
                results.append((code, value))
            return results

        def dispatch(items, choices):
            jobs = []
            for client, item, options in zip(clients, items, choices):
                query = "?" + urlencode(options) if options else ""
                jobs.append((client, f"/incidents/{item['id']}/plan{query}", None))
            previews = wave("preview", jobs, "Preview")
            confirm_jobs = []
            for client, item, options, (_, plan) in zip(clients, items, choices, previews):
                require(plan["status"] == "ready_for_confirmation", f"Unexpected preview for {item['id']}: {plan['status']}")
                for key, value in options.items():
                    require(plan[key] == value, f"Preview did not select {key}={value}")
                body = dict(token=plan["token"], revision=item["revision"], actionKey=action(), **options)
                if options:
                    body["reason"] = "Test simultaneous resource requests"
                confirm_jobs.append((client, f"/incidents/{item['id']}/confirm", body))
            return wave("confirmation", confirm_jobs, "Confirm", (200, 409))

        started = time.perf_counter()
        for start in range(0, 100, len(clients)):
            wave("registration", [(c, "/incidents", body) for c, body in zip(clients, registrations[start:])], "Register")
        board = admin.request("/board")
        ordered = sorted(board["incidents"], key=lambda i: (-i["severity"], i["created"], i["id"]))
        ids = [i["id"] for i in ordered]
        require(len(set(ids)) == 100 and board["queue"] == ids, "Initial severity/FIFO queue mismatch")
        require(len(board["units"]) == 50 and all(u["available"] for u in board["units"]), "Initial fleet mismatch")
        beds = {h["id"]: h["beds"] for h in board["hospitals"]}
        require(len(beds) == 20 and beds["H-01"] == 1, "Initial hospital capacity mismatch")

        # Change only the contested resource in each pair. Both plans are obtained before either commit.
        races = [
            [{"unitId": "AMB-01", "hospitalId": h} for h in ("H-02", "H-03")],
            [{"unitId": u, "hospitalId": "H-01"} for u in ("AMB-02", "AMB-03")],
        ]
        winners = set()
        for index, choices in enumerate(races):
            pair = ordered[2*index:2*index+2]
            outcomes = dispatch(pair, choices)
            require(sorted(code for code, _ in outcomes) == [200, 409], "Resource race did not yield exactly one winner")
            winners.update(value["id"] for code, value in outcomes if code == 200)
        pending = [i for i in ordered[:50] if i["id"] not in winners]
        while pending:
            batch = pending[:len(clients)]
            outcomes = dispatch(batch, [{} for _ in batch])
            successful = {value["id"] for code, value in outcomes if code == 200}
            require(successful, "No confirmation in the wave made progress")
            pending = [i for i in pending if i["id"] not in successful]

        final = admin.request("/board")
        assigned = [i for i in final["incidents"] if i["state"] == "Assigned"]
        require(len(final["incidents"]) == 100 and {i["id"] for i in assigned} == set(ids[:50]), "Assigned cases differ from the first 50")
        require(final["queue"] == ids[50:], "Remaining queue differs from the final 50")
        require(len({i["unitId"] for i in assigned}) == 50 and all(not u["available"] for u in final["units"]), "Ambulance reservation mismatch")
        occupied = Counter(i["hospitalId"] for i in assigned)
        for hospital in final["hospitals"]:
            remaining = hospital["beds"]
            require(remaining >= 0 and remaining == beds[hospital["id"]] - occupied[hospital["id"]], "Hospital reservation mismatch")
        require(occupied["H-01"] == 1, "Last bed was not reserved exactly once")
        for start in range(50, 100, len(clients)):
            jobs = [(c, f"/incidents/{item}/plan", None) for c, item in zip(clients, ids[start:])]
            for _, plan in wave("exhausted preview", jobs, "Preview (fleet exhausted)"):
                require(plan["status"] == "no_ambulance", "Queued case should report exhausted fleet")
    elapsed = time.perf_counter() - started
    def summary(values):
        return {"requests": len(values), "median_ms": round(statistics.median(values), 2),
                "p95_ms": round(sorted(values)[math.ceil(.95*len(values))-1], 2)}
    return {"verified_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "platform": platform.system(), "database": "SQLite", "model": "static", "fixture_seed": 2026,
            "api_processes": len(addresses), "dispatcher_sessions": len(clients), "incidents": len(ids),
            "ambulances": len(final["units"]), "hospitals": len(beds), "assigned": len(assigned), "queued": len(final["queue"]),
            "initial_beds": sum(beds.values()), "remaining_beds": sum(h["beds"] for h in final["hospitals"]),
            "shared_unit_race": [200, 409], "last_bed_race": [200, 409],
            "workload_seconds": round(elapsed, 2), "latency": {key: summary(values) for key, values in samples.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="Write the successful run as JSON")
    args = parser.parse_args()
    if not DLL.is_file():
        raise SystemExit("Build backend in Release first.")
    with isolated_servers() as addresses:
        result = run(addresses)
    output = json.dumps(result, indent=2)
    if args.report:
        args.report.write_text(output + "\n", encoding="utf8")
    print(output)
