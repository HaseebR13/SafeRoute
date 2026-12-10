"""Discrete-event simulation of application messages over a fictional dispatch network."""
import heapq
import json
import math
import random
from collections import defaultdict
from pathlib import Path
from statistics import mean

KINDS = ["Dispatch","RouteUpdate","Telemetry","CapacityUpdate","ACK"]
DURATION = 12_000
NAMES = {"nominal":"Normal traffic","load":"High telemetry load","failure":"Roadside unit failure","mesh":"Vehicle relay"}


def percentile(values):
    return round(sorted(values)[max(0,math.ceil(.95*len(values))-1)],2) if values else None


def run(scenario,seed):
    rng=random.Random(seed)
    links=[("Control","Core",4),("Core","RSU-A",9),("Core","RSU-B",12),("Core","Hospital",7),
           ("RSU-A","Ambulance",8),("RSU-B","Relay",9),("Relay","Ambulance",9),("RSU-A","RSU-B",9)]
    messages=[]
    for kind,src,dst,period in [
        ("Dispatch","Control","Ambulance",510),("RouteUpdate","Control","Ambulance",360),
        ("Telemetry","Ambulance","Control",6 if scenario=="load" else 120),
        ("CapacityUpdate","Hospital","Control",720),("ACK","Ambulance","Control",470)]:
        for t in range(rng.randint(0,40),DURATION,period):
            messages.append((t+rng.random()*3,kind,src,dst,rng.randint(80,488)))
    queue=defaultdict(float)
    delays=[]; hops=[]; delivered_bytes=0; drops=0; recovery=None; priority=[]; per_type=defaultdict(list)
    def advance(clock,src,dst):
        graph=defaultdict(list)
        for a,b,latency in links:
            if scenario=="failure" and clock>=6000 and "RSU-A" in (a,b): continue
            if scenario=="mesh" and {a,b}=={"RSU-A","Ambulance"}: continue
            graph[a].append((b,latency)); graph[b].append((a,latency))
        frontier=[(0,src,[])]; visited=set()
        while frontier:
            cost,node,path=heapq.heappop(frontier)
            if node in visited: continue
            if node==dst: return path
            visited.add(node)
            for other,lat in graph[node]:
                if other not in visited: heapq.heappush(frontier,(cost+lat,other,path+[(node,other,lat)]))
        return []
    events=[(start,idx,src,0) for idx,(start,_,src,_,_) in enumerate(messages)]
    heapq.heapify(events)
    while events:
        clock,idx,node,hop=heapq.heappop(events)
        start,kind,origin,dst,size=messages[idx]
        if node==dst:
            delay=clock-start
            delays.append(delay); hops.append(hop); delivered_bytes+=size; per_type[kind].append(delay)
            if kind in ("Dispatch","RouteUpdate"): priority.append(delay)
            if scenario=="failure" and start>=6000 and "Ambulance" in (origin,dst) and recovery is None: recovery=clock-6000
            continue
        path=advance(clock,node,dst)
        if not path: drops+=1; continue
        a,b,lat=path[0]
        # An in-flight packet may reach the removed node before link-state convergence.
        if scenario=="failure" and clock<6000<=clock+lat and "RSU-A" in (a,b):
            drops+=1; continue
        key=tuple(sorted((a,b))); ready=max(clock,queue[key])
        if ready-clock>110 or rng.random()<.0005:
            drops+=1; continue
        transmission = size*8/300
        queue[key]=ready+transmission
        heapq.heappush(events,(queue[key]+lat+rng.uniform(0,2),idx,b,hop+1))
    return dict(delays=delays,hops=hops,sent=len(messages),dropped=drops,bytes=delivered_bytes,
                recovery=recovery,priority=priority,per_type=per_type)


def report():
    scenarios=[]
    for code,label in NAMES.items():
        trials=[run(code,2026+n) for n in range(10)]
        delays=[d for t in trials for d in t["delays"]]
        sent=sum(t["sent"] for t in trials); lost=sum(t["dropped"] for t in trials)
        priority=[d for t in trials for d in t["priority"]]
        recovery=[t["recovery"] for t in trials if t["recovery"] is not None]
        scenarios.append(dict(name=label,code=code,trials=10,sent=sent,delivered=sent-lost,lossPct=round(100*lost/sent,2),
            meanMs=round(mean(delays),2),p95Ms=percentile(delays),priorityMeanMs=round(mean(priority),2),priorityP95Ms=percentile(priority),
            kbps=round(sum(t["bytes"] for t in trials)*8/DURATION/10,2),hops=round(mean(h for t in trials for h in t["hops"]),2),
            recoveryMs=round(mean(recovery),2) if recovery else None,recoveryP95Ms=percentile(recovery),
            messages={kind:sum(len(t["per_type"][kind]) for t in trials) for kind in KINDS}))
    return dict(source="Seeded discrete-event simulation",scenarios=scenarios)


if __name__=="__main__":
    results=report()
    Path(__file__).with_name("network_report.json").write_text(json.dumps(results,indent=2),encoding="utf8")
    for scenario in results["scenarios"]:
        print(scenario["name"],scenario["sent"],"sent,",scenario["lossPct"],"% loss")
