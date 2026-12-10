"""Inspect the saved Packet Tracer file and check addressing, OSPF costs and alternate paths."""
import heapq
from ipaddress import IPv4Address, ip_interface
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build_packet_lab import LAB, read_workspace


def check(ok, label):
    if not ok:
        raise AssertionError(label)


def route(graph, disabled=(), failed_link=None):
    paths = [(0, ["Core"])]
    while paths:
        cost, path = heapq.heappop(paths)
        if path[-1] == "Ambulance-GW":
            return cost, path
        for peer, weight in graph[path[-1]].items():
            if peer not in path and peer not in disabled and {path[-1], peer} != failed_link:
                heapq.heappush(paths, (cost + weight, path + [peer]))
    raise AssertionError("Ambulance gateway unreachable")


def verify(path):
    root = read_workspace(path)
    devices = root.findall("NETWORK/DEVICES/DEVICE")
    names = [d.findtext("ENGINE/NAME") for d in devices]
    hosts = {"Dispatch", "Hospital", "Ambulance"}
    routers = {"Core", "RSU-A", "RSU-B", "Relay", "Ambulance-GW"}
    check(len(names) == 8 and set(names) == hosts | routers, "Device inventory")
    graph = {name: {} for name in routers}
    ports = {}
    gateways = {}
    router_ids = set()
    addresses = set()
    for name, device in zip(names, devices):
        engine = device.find("ENGINE")
        if name in routers:
            running = [line.text for line in engine.findall("RUNNINGCONFIG/LINE")]
            check(running == [line.text for line in engine.findall("STARTUPCONFIG/LINE")], f"{name} saved config")
            check(f"hostname {name}" in running and "router ospf 1" in running
                  and " network 10.77.0.0 0.0.255.255 area 0" in running, f"{name} OSPF")
            router_ids.add(next(line for line in running if line.startswith(" router-id ")))
        for i, port in enumerate(engine.findall("MODULE//PORT")):
            if port.findtext("POWER") != "true":
                continue
            address = ip_interface(port.findtext("IP") + "/" + port.findtext("SUBNET"))
            check(address.ip not in addresses, f"Duplicate address {address.ip}")
            addresses.add(address.ip)
            if name in hosts:
                label = "FastEthernet"
                gateways[name] = IPv4Address(engine.findtext("GATEWAY"))
                cost = None
            else:
                label = f"FastEthernet0/{i}" if i < 2 else f"Serial1/{i-2}"
                start = running.index(f"interface {label}") + 1
                section = running[start:running.index("!", start)]
                check(f" ip address {address.ip} {address.netmask}" in section and " no shutdown" in section, f"{name} {label}")
                cost = next((int(line.split()[-1]) for line in section if line.startswith(" ip ospf cost ")), None)
            ports[name, label] = address, cost, int(port.findtext("CLOCKRATE"))
    check(len(router_ids) == 5, "Distinct OSPF router IDs")
    used = set()
    networks = set()
    for cable in root.findall("NETWORK/LINKS/LINK/CABLE"):
        left, right = (int(cable.findtext(tag)) for tag in ("FROM", "TO"))
        a, b = names[left], names[right]
        lp, rp = [port.text for port in cable.findall("PORT")]
        check((a, lp) not in used and (b, rp) not in used, "Port wired twice")
        used.update(((a, lp), (b, rp)))
        for index, tag in ((left, "FROM"), (right, "TO")):
            check(cable.findtext(tag + "_DEVICE_MEM_ADDR") == devices[index].findtext("WORKSPACE/LOGICAL/DEV_ADDR"), "Cable device reference")
        left_ip, left_cost, clock = ports[a, lp]
        right_ip, right_cost, _ = ports[b, rp]
        check(left_ip.network == right_ip.network and left_ip.network not in networks, "Link subnet")
        networks.add(left_ip.network)
        if b in hosts:
            check(gateways[b] == left_ip.ip and cable.findtext("TYPE") == "eCrossOver", f"{b} gateway and cable")
        else:
            check(left_cost and left_cost == right_cost and clock == 64000 and
                  cable.findtext("DCEDEV") == str(left) and cable.findtext("DCEPORT") == lp, "Serial cost and clock")
            graph[a][b] = graph[b][a] = left_cost
    check(len(networks) == 9 and used == set(ports), "All active ports cabled")
    primary = ["Core", "RSU-A", "Ambulance-GW"]
    relay = ["Core", "RSU-B", "Relay", "Ambulance-GW"]
    check(route(graph) == (17, primary), "Normal path")
    check(route(graph, disabled={"RSU-A"}) == (30, relay), "Roadside router failure")
    check(route(graph, failed_link={"RSU-A", "Ambulance-GW"}) == (30, relay), "Relay path")
    print("PASS: 8 devices, 9 subnets, 3 gateways, saved OSPF configuration, primary path and both failover paths")


if __name__ == "__main__":
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else LAB)
