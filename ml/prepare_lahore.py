"""Prepare the organized Lahore archive. Run from any directory with Python 3.10+."""
import csv
import json
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"
RAW = DATA / "raw"
OUT = DATA / "preprocessed"


def records(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def write_table(path, fields, rows):
    dest = OUT / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(fields)
        writer.writerows(rows)


def traffic():
    numeric = set("origin_zone dest_zone speed_limit_kmh num_lanes is_one_way distance_km road_curvature has_signal is_construction is_weekend is_holiday congestion_multiplier".split())
    unique = {}
    counts = Counter()
    for path in sorted((RAW / "traffic").glob("*.csv")):
        for row in records(path):
            fields = list(row)
            values = tuple(Decimal(row[k]).normalize() if k in numeric else row[k].strip().lower() for k in fields)
            if not all(v.is_finite() for v in values if isinstance(v, Decimal)):
                raise ValueError(f"Invalid traffic number in {path}")
            unique.setdefault(values, None)
            counts[path.name] += 1
    write_table("traffic/congestion.csv", fields,
                ([format(v, "f") if isinstance(v, Decimal) else v for v in row] for row in unique))
    print("Traffic inputs", dict(counts), "unique rows", len(unique))


def geography():
    path = RAW / "geography"
    dest = OUT / "geography"
    dest.mkdir(parents=True, exist_ok=True)
    keys = {}
    with (dest / "nodes.csv").open("w", newline="", encoding="utf-8") as nodes, (dest / "edges.csv").open("w", newline="", encoding="utf-8") as edges:
        node_writer = csv.writer(nodes)
        edge_writer = csv.writer(edges)
        node_writer.writerow(["node_id", "latitude", "longitude", "zone_id"])
        edge_writer.writerow(["u", "v", "key", "length_m", "highway", "maxspeed_tag", "lanes_tag", "oneway", "zone_id", "geometry_wkt"])
        for _, element in ET.iterparse(path / "lahore_graph_zoned.graphml"):
            tag = element.tag.rsplit("}", 1)[-1]
            if tag == "key":
                keys[element.attrib["id"]] = element.attrib["attr.name"]
            if tag in {"node", "edge"}:
                props = {keys[d.attrib["key"]]: d.text for d in element}
                if tag == "node":
                    node_writer.writerow([element.attrib["id"], props["y"], props["x"], props.get("zone_id")])
                else:
                    edge_writer.writerow([element.attrib["source"], element.attrib["target"], element.attrib["id"],
                                          *(props.get(k) for k in ("length", "highway", "maxspeed", "lanes", "oneway", "zone_id", "geometry"))])
                element.clear()
    zones = json.loads((path / "lahore-zones.geojson").read_bytes())
    for feature in zones["features"]:
        props = feature["properties"]
        feature["properties"] = {"zone_id": props.get("zoneId") or None,
                                 "name": (props.get("name") or "").strip() or None}
    (OUT / "geography/zones.geojson").write_text(json.dumps(zones, ensure_ascii=False), encoding="utf-8")


def supporting_data():
    facilities = records(RAW / "healthcare/data-darbar-query.csv")
    keys = ["osm_type", "osm_id", "name", "amenity", "emergency", "lat", "lng"]
    write_table("healthcare/lahore_facilities.csv", keys,
                ([r[k].strip() for k in keys] for r in facilities
                 if r["district_key"].strip().lower() == "lahore" and r["lat"] and r["lng"]))
    snapshot = json.loads((RAW / "weather/data-202612711201.json").read_bytes())
    w = snapshot["current_weather"]
    offset = timezone(timedelta(seconds=snapshot["utc_offset_seconds"]))
    stamp = datetime.fromisoformat(w["time"]).replace(tzinfo=offset)
    write_table("weather/observations.csv",
                ["timestamp_utc", "latitude", "longitude", "temperature_c", "wind_kmh", "wmo_code"],
                [[stamp.astimezone(timezone.utc).isoformat(), snapshot["latitude"], snapshot["longitude"],
                  w["temperature"], w["windspeed"], w["weathercode"]]])


if __name__ == "__main__":
    traffic()
    geography()
    supporting_data()
