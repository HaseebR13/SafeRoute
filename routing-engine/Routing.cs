using System.Diagnostics;

namespace SafeRoute.Core;

public sealed record RoadNode(string Id, double Latitude, double Longitude);
public sealed record RoadEdge(string From, string To, double LengthKm, double SpeedKph, bool Blocked = false)
{
    public double Minutes => LengthKm / SpeedKph * 60;
}
public sealed record RouteResult(bool Reachable, string[] Path, double? Minutes, int NodesExpanded, double ElapsedMs, string Algorithm);

public sealed class RoadGraph
{
    public IReadOnlyDictionary<string, RoadNode> Nodes { get; }
    private readonly Dictionary<string, RoadEdge[]> outgoing;
    public double MaxSpeedKph { get; }
    public RoadGraph(IEnumerable<RoadNode> nodes, IEnumerable<RoadEdge> edges)
    {
        var nodeList = nodes.ToArray();
        if (nodeList.Length == 0 || nodeList.Any(n => string.IsNullOrWhiteSpace(n.Id) ||
            !double.IsFinite(n.Latitude) || !double.IsFinite(n.Longitude) ||
            Math.Abs(n.Latitude) > 90 || Math.Abs(n.Longitude) > 180) ||
            nodeList.Select(n => n.Id).Distinct().Count() != nodeList.Length)
            throw new ArgumentException("Graph needs unique nodes with valid coordinates.");
        var lookup = nodeList.ToDictionary(n => n.Id);
        var edgeList = edges.ToArray();
        foreach (var edge in edgeList)
        {
            if (!lookup.ContainsKey(edge.From) || !lookup.ContainsKey(edge.To) ||
                !double.IsFinite(edge.LengthKm) || edge.LengthKm < 0 ||
                !double.IsFinite(edge.SpeedKph) || edge.SpeedKph <= 0 || !double.IsFinite(edge.Minutes))
                throw new ArgumentException("Edges need existing nodes, nonnegative lengths and positive finite speeds.");
            // This invariant makes Haversine / max speed an admissible A* heuristic.
            if (edge.LengthKm < DistanceKm(lookup[edge.From], lookup[edge.To]))
                throw new ArgumentException("Road length cannot be shorter than straight-line distance.");
        }
        Nodes = new System.Collections.ObjectModel.ReadOnlyDictionary<string, RoadNode>(lookup);
        MaxSpeedKph = edgeList.Length == 0 ? 1 : edgeList.Max(e => e.SpeedKph);
        var byOrigin = edgeList.ToLookup(edge => edge.From);
        outgoing = nodeList.ToDictionary(n => n.Id, n => byOrigin[n.Id].ToArray());
    }
    public IEnumerable<RoadEdge> Outgoing(string id) => outgoing[id];
    public static double DistanceKm(RoadNode a, RoadNode b)
    {
        var lat = (b.Latitude - a.Latitude) * Math.PI / 180;
        var lon = (b.Longitude - a.Longitude) * Math.PI / 180;
        var h = Math.Pow(Math.Sin(lat / 2), 2) + Math.Cos(a.Latitude * Math.PI / 180) *
            Math.Cos(b.Latitude * Math.PI / 180) * Math.Pow(Math.Sin(lon / 2), 2);
        return 6371 * 2 * Math.Asin(Math.Sqrt(Math.Clamp(h, 0, 1)));
    }
}

public static class Router
{
    public static RouteResult Find(RoadGraph graph, string start, string goal, string algorithm = "dijkstra")
    {
        if (algorithm is not ("dijkstra" or "astar")) throw new ArgumentException("Algorithm must be dijkstra or astar.");
        if (!graph.Nodes.ContainsKey(start) || !graph.Nodes.ContainsKey(goal)) throw new ArgumentException("Unknown route node.");
        var watch = Stopwatch.StartNew();
        var frontier = new MinHeap<(string Node, double Cost)>();
        var costs = new Dictionary<string, double> { [start] = 0 };
        var parent = new Dictionary<string, string>();
        double Heuristic(string node) => algorithm == "astar" ?
            RoadGraph.DistanceKm(graph.Nodes[node], graph.Nodes[goal]) / graph.MaxSpeedKph * 60 : 0;
        frontier.Push((start, 0), Heuristic(start));
        var expanded = 0;
        while (frontier.Count > 0)
        {
            var current = frontier.Pop();
            if (current.Cost > costs[current.Node]) continue;
            expanded++;
            if (current.Node == goal)
            {
                var path = new List<string> { goal };
                while (path[^1] != start) path.Add(parent[path[^1]]);
                path.Reverse();
                return new(true, path.ToArray(), current.Cost, expanded, watch.Elapsed.TotalMilliseconds, algorithm);
            }
            foreach (var edge in graph.Outgoing(current.Node).Where(e => !e.Blocked))
            {
                var candidate = current.Cost + edge.Minutes;
                if (candidate >= costs.GetValueOrDefault(edge.To, double.PositiveInfinity)) continue;
                costs[edge.To] = candidate; parent[edge.To] = current.Node;
                frontier.Push((edge.To, candidate), candidate + Heuristic(edge.To));
            }
        }
        return new(false, [], null, expanded, watch.Elapsed.TotalMilliseconds, algorithm);
    }
}
