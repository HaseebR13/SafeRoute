"""Exercise corridor dispatch and compare policies using an isolated SQLite snapshot."""
import tempfile
from workflow import Client, action, check, server


def resources(client):
    board = client.request("/board")
    return board["units"], board["hospitals"], board["queue"]


with tempfile.TemporaryDirectory() as directory, server(directory, "sqlite", {"SAFEROUTE_AREA": "liberty"}) as url:
    client = Client(url)
    client.login("admin")
    street_map = client.request("/map")
    check(len(street_map["sites"]) == 898 and len(street_map["roads"]) == 2125, "packaged Liberty Market graph")
    case = client.request("/incidents", dict(node="incident", kind="Road collision", severity=4, actionKey=action()))
    path = "/incidents/" + case["id"]
    preview = client.request(path + "/plan")
    check(preview["status"] == "ready_for_confirmation" and preview["dijkstra"]["toHospital"]["reachable"], "reachable two-leg plan")
    before = resources(client)
    for unit in before[0]:
        impact = client.request(path + "/plan?unitId=" + unit["id"])["coverage"]
        check(0 <= impact["after"] <= impact["before"] <= impact["total"], "coverage bounds for " + unit["id"])
    for pattern in ("quiet", "burst"):
        replay = client.request("/analytics/dispatch-replay?scenario=" + pattern)
        results = replay["results"]
        check(len(results) == 3 and all(r["served"] + r["unserved"] == 10 for r in results), "ten calls under every policy")
        schedule = lambda r: [(c["site"], c["reported"]) for c in r["outcomes"]]
        check(all(schedule(r) == schedule(results[0]) for r in results), "identical call schedule")
        check(results == client.request("/analytics/dispatch-replay?scenario=" + pattern)["results"], "reproducible results")
        for r in results:
            print(pattern, r["policy"], "median", round(r["median"], 2), "p90", round(r["p90"], 2), "unserved", r["unserved"])
    check(resources(client) == before, "preview and replay leave operational resources untouched")
    client.request(path + "/confirm", dict(token=preview["token"], revision=case["revision"], actionKey=action()))
    check(resources(client) != before, "confirmed plan reserves operational resources")
