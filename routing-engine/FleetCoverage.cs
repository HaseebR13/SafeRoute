namespace SafeRoute.Core;

public sealed record CoverageCount(int Before, int After, int Total, double ThresholdMinutes, string[] LostSites);

// One fixed representative per occupied geographic cell gives dense streets no extra votes.
public sealed class FleetCoverage
{
    public const double Threshold = 4;
    private readonly RoadGraph graph;
    private readonly Dictionary<string, Dictionary<string, double>> costs = [];
    public RoadNode[] Samples { get; }

    public FleetCoverage(RoadGraph graph)
    {
        this.graph = graph;
        var nodes = graph.Nodes.Values.ToArray();
        double south = nodes.Min(n => n.Latitude), west = nodes.Min(n => n.Longitude);
        double height = Math.Max(1e-9, nodes.Max(n => n.Latitude) - south) / 5;
        double width = Math.Max(1e-9, nodes.Max(n => n.Longitude) - west) / 5;
        var cells = nodes.GroupBy(n => (Y: Math.Min(4, (int)((n.Latitude - south) / height)),
                                        X: Math.Min(4, (int)((n.Longitude - west) / width))));
        Samples = cells.OrderBy(g => g.Key.Y).ThenBy(g => g.Key.X).Select(g =>
        {
            var center = new RoadNode("", south + (g.Key.Y + .5) * height, west + (g.Key.X + .5) * width);
            return g.OrderBy(n => RoadGraph.DistanceKm(n, center)).ThenBy(n => n.Id, StringComparer.Ordinal).First();
        }).ToArray();
    }

    public double Minutes(string from, string to)
    {
        if (!costs.TryGetValue(from, out var times))
        {
            times = new() { [from] = 0 };
            var frontier = new PriorityQueue<string, double>();
            frontier.Enqueue(from, 0);
            while (frontier.TryDequeue(out var node, out double elapsed))
            {
                if (elapsed > times[node]) continue;
                foreach (var edge in graph.Outgoing(node))
                {
                    double next = elapsed + edge.Minutes;
                    if (edge.Blocked || next >= times.GetValueOrDefault(edge.To, double.PositiveInfinity)) continue;
                    times[edge.To] = next;
                    frontier.Enqueue(edge.To, next);
                }
            }
            costs[from] = times;
        }
        return times.GetValueOrDefault(to, double.PositiveInfinity);
    }

    public string[] CoveredSites(IEnumerable<string> positions)
    {
        var starts = positions.Distinct().ToArray();
        return Samples.Where(s => starts.Any(n => Minutes(n, s.Id) <= Threshold)).Select(s => s.Id).ToArray();
    }

    public int Count(IEnumerable<string> positions) => CoveredSites(positions).Length;
}
