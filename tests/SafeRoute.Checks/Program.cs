using SafeRoute.Core;

var passed = 0;
void Check(bool condition, string name)
{
    if (!condition) throw new Exception("FAILED: " + name);
    Console.WriteLine("PASS: " + name); passed++;
}
void Reject(Action action, string name)
{
    try { action(); } catch (ArgumentException) { Check(true, name); return; }
    throw new Exception("FAILED: " + name);
}
var graph = DemoData.Graph();
foreach (var algorithm in new[] { "dijkstra", "astar" })
{
    var route = Router.Find(graph, "depot", "incident", algorithm);
    Check(route.Reachable && route.Path.SequenceEqual(new[] { "depot", "junction", "incident" }) && Math.Abs(route.Minutes!.Value - 5) < 1e-9, algorithm + " finds expected 5-minute route");
    Check(!Router.Find(graph, "depot", "isolated", algorithm).Reachable, algorithm + " unreachable target");
    Check(Router.Find(graph, "depot", "depot", algorithm).Minutes == 0, algorithm + " same start/end");
    var blocked = new RoadGraph(DemoData.Nodes, DemoData.Edges.Select(e => e.From == "junction" ? e with { Blocked = true } : e));
    Check(Router.Find(blocked, "depot", "incident", algorithm).Minutes == 9, algorithm + " avoids blocked road");
}
Check(!Router.Find(graph, "hospital-east", "incident").Reachable, "directed edges are not automatically reversible");
var recommendation = DispatchPlanner.Recommend(graph, "incident", DemoData.Ambulances, DemoData.Hospitals);
Check(recommendation.HospitalId == "H-02" && recommendation.AmbulanceId == "AMB-01", "skips closer full hospital and unavailable ambulance");
Check(DispatchPlanner.Recommend(graph, "incident", [], DemoData.Hospitals).Status == "no_ambulance", "no ambulance fallback");
Check(DispatchPlanner.Recommend(graph, "incident", DemoData.Ambulances, []).Status == "no_hospital", "no hospital fallback");
Check(DispatchPlanner.Recommend(graph, "incident", DemoData.Ambulances, DemoData.Hospitals.Select(h => h with { ErOpen = false })).Status == "no_hospital", "closed ER excluded");
Reject(() => new RoadGraph(DemoData.Nodes, [new("depot", "missing", 1, 30)]), "reject missing endpoint");
Reject(() => new RoadGraph(DemoData.Nodes, [new("depot", "incident", -1, 30)]), "reject negative length");
Reject(() => new RoadGraph(DemoData.Nodes, [new("depot", "incident", 3, 0)]), "reject zero speed");
Reject(() => new RoadGraph(DemoData.Nodes, [new("depot", "incident", double.NaN, 30)]), "reject nonfinite weight");
Reject(() => new RoadGraph(DemoData.Nodes, [new("depot", "incident", 0.01, 30)]), "reject inadmissible geometry");
Reject(() => Router.Find(graph, "missing", "incident"), "reject unknown node");
Reject(() => Router.Find(graph, "depot", "incident", "other"), "reject unknown algorithm");
var heap = new MinHeap<string>(); heap.Push("first", 1); heap.Push("last", 8); heap.Push("second", 1);
Check(heap.Pop() == "first" && heap.Pop() == "second" && heap.Pop() == "last", "heap ordering and stable ties");
Reject(() => heap.Push("invalid", double.PositiveInfinity), "heap rejects nonfinite priority");
try
{
    heap.Pop();
    throw new Exception("FAILED: empty heap accepted a pop");
}
catch (InvalidOperationException) { Check(heap.Count == 0, "popping an empty heap leaves it empty"); }

Reject(() => new RoadGraph([], []), "reject empty graph");
Reject(() => new RoadGraph([new("a", 0, 0), new("a", 1, 1)], []), "reject duplicate node IDs");
Reject(() => new RoadGraph([new(" ", 0, 0)], []), "reject blank node ID");
Reject(() => new RoadGraph([new("a", double.NaN, 0)], []), "reject nonfinite latitude");
Reject(() => new RoadGraph([new("a", 0, double.PositiveInfinity)], []), "reject nonfinite longitude");
Reject(() => new RoadGraph([new("a", -91, 0)], []), "reject latitude outside its bounds");
Reject(() => new RoadGraph([new("a", 0, 181)], []), "reject longitude outside its bounds");
var disconnected = new RoadGraph([new("a", 90, -180), new("b", -90, 180)], []);
Check(!Router.Find(disconnected, "a", "b", "astar").Reachable, "A* handles an edgeless graph at coordinate limits");
Reject(() => DispatchPlanner.Recommend(graph, "missing", [], []), "planner rejects unknown incident location");
Reject(() => DispatchPlanner.Recommend(graph, "incident", [], [], "other"), "planner rejects unknown algorithm");
var tied = DispatchPlanner.Recommend(graph, "incident",
    [new("B", "depot", true), new("A", "depot", true)],
    [new("Y", "West", "hospital-west", 1, true), new("X", "West Annex", "hospital-west", 1, true)], "astar");
Check(tied.Status == "ready_for_confirmation" && tied.AmbulanceId == "A" && tied.HospitalId == "X",
    "A* planner resolves equal travel times by resource ID");

double[] observations = [18.5, 44, 29.5, 60, 12];
var intervals = new SpeedIntervals(observations);
for (var first = 0; first < observations.Length; first++)
    for (var last = first; last < observations.Length; last++)
    {
        var expectedMean = observations[first..(last + 1)].Average();
        if (Math.Abs(intervals.Mean(first, last) - expectedMean) > 1e-9)
            throw new Exception($"Wrong mean for interval [{first}, {last}]");
    }
Check(intervals.Count == observations.Length, "all 15 inclusive speed ranges match direct means on a five-sample series");
Reject(() => intervals.Mean(-1, 0), "reject negative range start");
Reject(() => intervals.Mean(3, 2), "reject reversed speed range");
Reject(() => intervals.Mean(0, intervals.Count), "reject range extending past last sample");
Reject(() => new SpeedIntervals([]).Mean(0, 0), "empty speed series has no valid range");

var random = new Random(71);
// Independent Floyd-Warshall oracle checks both algorithms on directed random graphs.
for (var trial = 0; trial < 12; trial++)
{
    const int n = 16;
    var nodes = Enumerable.Range(0, n).Select(i => new RoadNode(i.ToString(), 31.5 + i * .001, 74.3)).ToArray();
    var edges = new List<RoadEdge>(); var expected = new double[n,n];
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++)
    {
        expected[i,j] = i == j ? 0 : double.PositiveInfinity;
        if (i == j || random.NextDouble() > .2) continue;
        var edge = new RoadEdge(i.ToString(), j.ToString(), RoadGraph.DistanceKm(nodes[i], nodes[j]) + random.NextDouble(), 15 + random.Next(45));
        edges.Add(edge); expected[i,j] = edge.Minutes;
    }
    for (var k=0;k<n;k++) for (var i=0;i<n;i++) for (var j=0;j<n;j++) expected[i,j] = Math.Min(expected[i,j], expected[i,k] + expected[k,j]);
    var generated = new RoadGraph(nodes, edges);
    for (var i=0;i<n;i++) for (var j=0;j<n;j++) foreach (var algorithm in new[] { "dijkstra", "astar" })
    {
        var result = Router.Find(generated, i.ToString(), j.ToString(), algorithm);
        if (result.Reachable != double.IsFinite(expected[i,j]) || (result.Reachable && Math.Abs(result.Minutes!.Value - expected[i,j]) > 1e-8))
            throw new Exception($"Oracle mismatch trial {trial}, {i}->{j}, {algorithm}");
    }
}
Check(true, "6144 random graph queries match independent shortest-path oracle");
Console.WriteLine($"\n{passed} checks passed. Demo: AMB-01 -> incident (5 min) -> H-02 (3 min). No resources reserved.");
