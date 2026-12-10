"""Build the SafeRoute logical workspace from the 2811 and PC parts shipped with Packet Tracer."""
import argparse
from copy import deepcopy
from ipaddress import ip_interface
from pathlib import Path
import xml.etree.ElementTree as ET
import zlib


ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "network" / "SafeRoute.pkt"
SAMPLE = Path("C:/Program Files/Cisco Packet Tracer 9.0.1/saves/01 Networking/IPv4/IP fragmentation.pkt")
POSITIONS = {"Core": (255, 205), "RSU-A": (465, 90), "RSU-B": (465, 335),
             "Relay": (670, 335), "Ambulance-GW": (720, 90),
             "Dispatch": (65, 105), "Hospital": (65, 295), "Ambulance": (925, 90)}
# Left side supplies the clock on serial links. Costs choose the direct roadside path first.
WAN = [
    ("Core", 0, "RSU-A", 0, 9), ("Core", 1, "RSU-B", 0, 12),
    ("RSU-A", 1, "RSU-B", 1, 9), ("RSU-A", 2, "Ambulance-GW", 0, 8),
    ("RSU-B", 2, "Relay", 0, 9), ("Relay", 1, "Ambulance-GW", 1, 9),
]
LAN = [("Core", 0, "Dispatch", 10), ("Core", 1, "Hospital", 20), ("Ambulance-GW", 0, "Ambulance", 30)]


def transform(data):
    # The legacy workspace format shipped in the IPv4 samples uses a framed zlib stream.
    return bytes(byte ^ ((len(data) - index) & 255) for index, byte in enumerate(data))


def read_workspace(path):
    frame = transform(path.read_bytes())
    xml = zlib.decompress(frame[4:])
    if len(xml) != int.from_bytes(frame[:4], "big"):
        raise ValueError("Workspace length mismatch")
    return ET.fromstring(xml)


def fields(element, values):
    for tag, value in values.items():
        child = element.find(tag)
        if child is None:
            child = ET.SubElement(element, tag)
        child.text = str(value) if value is not None else None


def build(sample, output):
    root = read_workspace(sample)
    devices = root.find("NETWORK/DEVICES")
    links = root.find("NETWORK/LINKS")
    prototypes = {device.findtext("ENGINE/TYPE"): device for device in devices}
    physical = {node.findtext("NAME"): node for node in root.findall("PHYSICALWORKSPACE//NODE")}
    shelf_part = {place: deepcopy(physical[place].find("CHILDREN/NODE")) for place in ("Rack", "Table")}
    for place in shelf_part:
        physical[place].find("CHILDREN").clear()
    devices.clear()
    links.clear()
    root.find("PHYSICALWORKSPACE/NOTES").clear()
    root.find("OPTIONS/RECENT_FILES").clear()
    root.find("OPTIONS").remove(root.find("OPTIONS/IPC_MANAGER"))
    root.find("OPTIONS").remove(root.find("OPTIONS/MULTIUSER"))
    fields(root.find("NETWORK"), {"DESCRIPTION": "SafeRoute dispatch, hospital and roadside relay lab"})
    fields(root.find("SCENARIOSET/SCENARIO"), {"NAME": "SafeRoute dispatch network"})

    port_data = {}
    connections = []
    def connect(left, left_port, right, right_port, left_ip, right_ip, cost=None):
        port_data[left, left_port] = (ip_interface(left_ip), cost, cost is not None)
        port_data[right, right_port] = (ip_interface(right_ip), cost, False)
        connections.append((left, left_port, right, right_port, cost))

    for index, (left, left_port, right, right_port, cost) in enumerate(WAN):
        connect(left, f"Serial1/{left_port}", right, f"Serial1/{right_port}",
                f"10.77.0.{4*index+1}/30", f"10.77.0.{4*index+2}/30", cost)
    for router, number, host, subnet in LAN:
        connect(router, f"FastEthernet0/{number}", host, "FastEthernet",
                f"10.77.{subnet}.1/24", f"10.77.{subnet}.10/24")

    names = list(POSITIONS)
    hosts = {host for _, _, host, _ in LAN}
    port_refs = {}
    device_refs = {}
    for index, (name, (x, y)) in enumerate(POSITIONS.items()):
        is_host = name in hosts
        device = deepcopy(prototypes["Pc" if is_host else "Router"])
        devices.append(device)
        engine = device.find("ENGINE")
        fields(engine, {"NAME": name, "DESCRIPTION": f"SafeRoute {name}"})
        base = 100000 + index * 100
        device_refs[name] = base
        fields(device.find("WORKSPACE/LOGICAL"), {"X": x, "Y": y, "DEV_ADDR": base, "MEM_ADDR": base+1})
        place = "Table" if is_host else "Rack"
        device.find("WORKSPACE/PHYSICAL").text = f"Intercity,Home City,Corporate Office,Main Wiring Closet,{place},{name}"
        part = deepcopy(shelf_part[place])
        fields(part, {"NAME": name, "X": 8*index, "Y": 0, "SCALED_PIXMAP_WIDTH": 0, "SCALED_PIXMAP_HEIGHT": 0})
        physical[place].find("CHILDREN").append(part)
        config = ["version 12.4", f"hostname {name}", "ip classless"]
        if not is_host:
            fields(engine, {"BUILD_IN_ADDR": f"0200.7700.{index:02X}FF"})
        else:
            host_ip = port_data[name, "FastEthernet"][0]
            fields(engine, {"GATEWAY": str(host_ip.network.network_address+1), "GATEWAYV6": None})
        for number, port in enumerate(engine.findall("MODULE//PORT")):
            if is_host:
                interface = "FastEthernet"
            elif number < 2:
                interface = f"FastEthernet0/{number}"
            else:
                interface = f"Serial1/{number-2}"
            entry = port_data.get((name, interface))
            address, cost, dce = entry or (None, None, False)
            mac = f"0200.7700.{index:02X}{number+1:02X}"
            port_refs[name, interface] = base + 10 + number
            fields(port, {"MACADDRESS": mac, "BIA": mac, "POWER": str(bool(entry)).lower(),
                          "IP": address.ip if address else None, "SUBNET": address.netmask if address else None,
                          "CLOCKRATE": 64000 if dce else 0, "IPV6_ADDRESS_AUTOCONFIG": "false",
                          "IPV6_DEFAULT_LINK_LOCAL": f"FE80::77FF:FE00:{index*256+number+1:X}",
                          "IPV6_LINK_LOCAL": f"FE80::77FF:FE00:{index*256+number+1:X}"})
            port.find("IPV6_ADDRESSES").clear()
            if not is_host:
                config.extend(["!", f"interface {interface}"])
                if address:
                    config.append(f" ip address {address.ip} {address.netmask}")
                    if cost is not None:
                        config.append(f" ip ospf cost {cost}")
                    if dce:
                        config.append(" clock rate 64000")
                    config.append(" no shutdown")
                else:
                    config.extend([" no ip address", " shutdown"])
        if not is_host:
            config.extend(["!", "router ospf 1", f" router-id 10.255.0.{index+1}",
                           " network 10.77.0.0 0.0.255.255 area 0"])
            for router, number, _, _ in LAN:
                if name == router:
                    config.append(f" passive-interface FastEthernet0/{number}")
            config.extend(["!", "end"])
            for tag in ("RUNNINGCONFIG", "STARTUPCONFIG"):
                section = engine.find(tag)
                section.clear()
                for line in config:
                    ET.SubElement(section, "LINE").text = line

    for left, lp, right, rp, cost in connections:
        link = ET.SubElement(links, "LINK")
        fields(link, {"TYPE": "eSerial" if cost else "eCopper"})
        cable = ET.SubElement(link, "CABLE")
        for tag, value in [("LENGTH", 0), ("FROM", names.index(left)), ("PORT", lp),
                           ("TO", names.index(right)), ("PORT", rp), ("FROM_DEVICE_MEM_ADDR", device_refs[left]),
                           ("TO_DEVICE_MEM_ADDR", device_refs[right]), ("FROM_PORT_MEM_ADDR", port_refs[left, lp]),
                           ("TO_PORT_MEM_ADDR", port_refs[right, rp])]:
            ET.SubElement(cable, tag).text = str(value)
        if cost:
            fields(cable, {"DCEDEV": names.index(left), "DCEPORT": lp})
        else:
            fields(cable, {"TYPE": "eCrossOver"})
    ET.indent(root)
    xml = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(transform(len(xml).to_bytes(4, "big") + zlib.compress(xml)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sample", type=Path, default=SAMPLE, help="Installed IPv4/IP fragmentation.pkt sample")
    parser.add_argument("--output", type=Path, default=LAB)
    args = parser.parse_args()
    build(args.sample, args.output)
    print(f"Wrote {args.output}")
