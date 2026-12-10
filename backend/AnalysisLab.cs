using System.Globalization;
using System.Text;
using SafeRoute.Core;

namespace SafeRoute.Api;

public static class AnalysisLab
{
    public static object Benchmark(int size)
    {
        if (size is not (225 or 2500 or 10000)) throw new ArgumentException("Choose 225, 2500 or 10000 nodes.");
        int side = (int)Math.Sqrt(size);
        var nodes = Enumerable.Range(0, size).Select(i => new RoadNode(i.ToString(), 31.5 + (i / side) * .0009, 74.3 + (i % side) * .001)).ToArray();
        var edges = new List<RoadEdge>();
        void Pair(int first, int second)
        {
            double length = RoadGraph.DistanceKm(nodes[first], nodes[second]) * 1.12 + .01;
            double speed = 24 + (first % 4) * 6;
            edges.Add(new(nodes[first].Id, nodes[second].Id, length, speed)); edges.Add(new(nodes[second].Id, nodes[first].Id, length, speed));
        }
        for (int i = 0; i < size; i++)
        {
            if (i % side < side - 1) Pair(i, i + 1);
            if (i + side < size) Pair(i, i + side);
        }
        var graph = new RoadGraph(nodes, edges);
        var results = new List<object>();
        foreach (string algorithm in new[] { "dijkstra", "astar" })
        {
            Router.Find(graph, "0", nodes[^1].Id, algorithm);
            var runs = Enumerable.Range(0, 7).Select(_ => Router.Find(graph, "0", nodes[^1].Id, algorithm)).OrderBy(r => r.ElapsedMs).ToArray();
            var median = runs[3];
            results.Add(new { algorithm, nodes = median.NodesExpanded, minutes = median.Minutes, medianMs = median.ElapsedMs, p95Ms = runs[^1].ElapsedMs });
        }
        return new { size, edges = edges.Count, runs = 7, from = "0", to = nodes[^1].Id, results };
    }
    public static string History(Database db)
    {
        var output = new StringBuilder("Incident,Location,Type,Severity,State,Ambulance,Hospital,Created UTC,Assigned UTC,At scene UTC,Response minutes\r\n");
        foreach (var item in db.Query("SELECT * FROM incidents ORDER BY created").Select(CaseFile.From))
        {
            string response = item.AtScene == null ? "" : (DateTimeOffset.Parse(item.AtScene) - DateTimeOffset.Parse(item.Created)).TotalMinutes.ToString("F2", CultureInfo.InvariantCulture);
            // All exported text is from enumerations, immutable generated IDs, or validated map node IDs.
            output.AppendLine(string.Join(",", new[] { item.Id, item.Node, item.Kind, item.Severity.ToString(), item.State, item.UnitId, item.HospitalId, item.Created, item.Assigned, item.AtScene, response }));
        }
        return output.ToString();
    }
}
