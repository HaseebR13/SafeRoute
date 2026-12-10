# SafeRoute Packet Tracer lab

Open [SafeRoute.pkt](../network/SafeRoute.pkt) in Cisco Packet Tracer. Dispatch and Hospital each have a separate LAN connected to Core. An ambulance terminal connects to Ambulance-GW. Two roadside routers and a vehicle relay provide a second path when RSU-A goes offline.

```mermaid
flowchart TD
    D[Dispatch] --- C[Core]
    H[Hospital] --- C
    C --- A[RSU-A]
    C --- B[RSU-B]
    A --- B
    A --- G[Ambulance-GW]
    B --- R[Relay]
    R --- G
    G --- V[Ambulance]
```

The lab uses five Cisco 2811 routers with NM-4A/S serial modules and three PC-PT endpoints. Wired links represent the roadside and vehicle connections. OSPF area 0 uses explicit link costs to make the preferred path easy to demonstrate.

### Endpoint addressing

| PC | IPv4 address | Gateway | Router interface |
| --- | --- | --- | --- |
| Dispatch | 10.77.10.10/24 | 10.77.10.1 | Core FastEthernet0/0 |
| Hospital | 10.77.20.10/24 | 10.77.20.1 | Core FastEthernet0/1 |
| Ambulance | 10.77.30.10/24 | 10.77.30.1 | Ambulance-GW FastEthernet0/0 |

### Router connections

Each serial connection uses a /30 subnet. The left interface supplies the 64,000 bit/s clock. Costs apply in both directions.

| Left router and interface | IPv4 address | Right router and interface | IPv4 address | OSPF cost |
| --- | --- | --- | --- | ---: |
| Core S1/0 | 10.77.0.1 | RSU-A S1/0 | 10.77.0.2 | 9 |
| Core S1/1 | 10.77.0.5 | RSU-B S1/0 | 10.77.0.6 | 12 |
| RSU-A S1/1 | 10.77.0.9 | RSU-B S1/1 | 10.77.0.10 | 9 |
| RSU-A S1/2 | 10.77.0.13 | Ambulance-GW S1/0 | 10.77.0.14 | 8 |
| RSU-B S1/2 | 10.77.0.17 | Relay S1/0 | 10.77.0.18 | 9 |
| Relay S1/1 | 10.77.0.21 | Ambulance-GW S1/1 | 10.77.0.22 | 9 |

### Classroom walkthrough

1. Open the file in Realtime mode. In Core's CLI, enter `enable`, `show ip interface brief`, `show ip ospf neighbor` and `show ip route`. Wait for both roadside neighbors to reach FULL.
2. Open **Dispatch → Desktop → Command Prompt**. Run `ping 10.77.20.10`, `ping 10.77.30.10` and `tracert 10.77.30.10`. Repeat after ARP and OSPF settle. The expected primary router path is Core → RSU-A → Ambulance-GW. Its serial links total 17 OSPF cost units.
3. In **Simulation** mode, filter for ICMP and OSPF. Use **Add Simple PDU** from Dispatch to Ambulance and step through the events. Repeat from Hospital to Dispatch to represent a capacity message. These PDUs demonstrate reachability. Analytics uses the Python simulator for separate application-message delay and loss measurements.
4. For a roadside failure, power off RSU-A in its **Physical** tab. After convergence, repeat the ambulance ping and trace. The expected path is Core → RSU-B → Relay → Ambulance-GW, with serial cost 30. Record before/after traces and note any dropped probes during convergence.
5. Power RSU-A back on and wait for the preferred route to return. To demonstrate just the direct vehicle-link failure, shut down RSU-A Serial1/2. Repeat the trace, then restore the interface with `no shutdown`. Reopening the original file without saving changes also restores the starting topology.

### Verification record

| Check | Status on 20 November 2026 |
| --- | --- |
| Native file open | Cisco Packet Tracer 9.0.1 opened the saved file. Its window title showed the project file path. |
| Saved topology contents | Passed. The offline checker read the file, reconciled nine cabled subnets and three gateways, compared running/startup router configs and calculated the normal and both alternate paths. |
| Live packet delivery and convergence | Pending. No interactive ping, trace, neighbor table or convergence duration was recorded. |
| Application-message performance | Four scenarios measured by the separate Python simulator. [Measured results](DESIGN.md) |

On 11 December 2026, the offline checker failed to decompress the supplied `network/SafeRoute.pkt`. A separate copy regenerated from the installed Cisco IPv4 sample passed the eight-device, nine-subnet and failover-path checks. Verification of the supplied file's current contents remains open.

Run `python tests/packet_topology.py` to check the supplied file. To verify a fresh build alongside it, run `python tools/build_packet_lab.py --output .work/generated.pkt`, then `python tests/packet_topology.py .work/generated.pkt`. The builder uses the device definitions in the installed Cisco IPv4 sample `IP fragmentation.pkt`. If Packet Tracer is installed elsewhere, pass `--sample "<path to IP fragmentation.pkt>"`. Opening the delivered file only requires Packet Tracer.
