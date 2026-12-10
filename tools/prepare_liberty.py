"""Package the directed Liberty Market corridor from the supplied OSM exports."""
import csv
import json
import math
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/preprocessed"
CENTER = (31.5105, 74.3430)
SPEEDS = {"primary": 36, "secondary": 30, "tertiary": 26, "service": 16}


def rows(name):
    with (SOURCE / name).open(encoding="utf8", newline="") as file:
        yield from csv.DictReader(file)


def distance(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 95)


def reachable(start, adjacency):
    seen = {start}
    stack = [start]
    while stack:
        for dest in adjacency[stack.pop()]:
            if dest not in seen:
                seen.add(dest)
                stack.append(dest)
    return seen


def main():
    points = {}
    for row in rows("geography/nodes.csv"):
        point = float(row["latitude"]), float(row["longitude"])
        if distance(point, CENTER) <= 1.55:
            points[row["node_id"]] = point
    forward, reverse = defaultdict(set), defaultdict(set)
    roads = {}
    for row in rows("geography/edges.csv"):
        u, v = row["u"], row["v"]
        if u == v or u not in points or v not in points:
            continue
        limit = row["maxspeed_tag"]
        kph = float(limit) if limit.isdigit() and 0 < int(limit) <= 120 else SPEEDS.get(row["highway"], 22)
        km = float(row["length_m"]) / 1000
        # The dispatch schema has one edge per ordered pair. Keep the fastest.
        prior = roads.get((u, v))
        if prior and prior["lengthKm"] / prior["speedKph"] <= km / kph:
            continue
        shape = []
        wkt = row["geometry_wkt"]
        if wkt.startswith("LINESTRING ("):
            for pair in wkt[12:-1].split(","):
                lon, lat = map(float, pair.split())
                shape.append([lat, lon])
            if distance(shape[-1], points[u]) < distance(shape[0], points[u]):
                shape.reverse()
        roads[u, v] = dict(lengthKm=km, speedKph=kph, shape=shape or None)
        forward[u].add(v)
        reverse[v].add(u)
    anchor = min(forward, key=lambda n: distance(points[n], CENTER))
    component = reachable(anchor, forward) & reachable(anchor, reverse)
    if len(component) < 50:
        raise ValueError("Liberty Market anchor has insufficient two-way reachability")
    ids = {n: "osm-" + n for n in component}
    ids[anchor] = "incident"
    labels = {anchor: "Liberty Market"}
    def snap(point):
        return min(sorted(component), key=lambda n: distance(points[n], point))
    facilities = []
    for h in rows("healthcare/lahore_facilities.csv"):
        if h["name"] in {"Fazal Cardiac Hospital", "United Christian Hospital", "Hijaz Hospital Lahore"}:
            point = float(h["lat"]), float(h["lng"])
            node = snap(point)
            facilities.append(dict(label=h["name"], node=ids[node], snapMetres=round(distance(points[node], point)*1000)))
            labels[node] = h["name"] + " access"
    if len(facilities) != 3:
        raise ValueError("Expected three corridor facilities")
    sites = [dict(id=ids[n], label=labels.get(n, "Junction " + n), latitude=points[n][0], longitude=points[n][1]) for n in sorted(component)]
    edges = [dict(**r, **{"from": ids[u], "to": ids[v]}) for (u,v),r in sorted(roads.items()) if u in component and v in component]
    units = [ids[snap(p)] for p in [(31.505,74.337), (31.516,74.349), (31.508,74.354)]]
    target = ROOT / "data/liberty-market.json"
    target.write_text(json.dumps(dict(sites=sites, roads=edges, hospitals=facilities, unitNodes=units), separators=(",", ":")), encoding="utf8")
    print(len(sites), "nodes;", len(edges), "directed roads;", facilities)


if __name__ == "__main__":
    main()
